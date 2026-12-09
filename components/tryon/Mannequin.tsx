"use client";

import { Component, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { Box3, DoubleSide, Mesh, Vector3, MeshStandardMaterial, Object3D, PerspectiveCamera, Texture, Vector2, Vector4 } from "three";
import type { Line, Profile } from "@/lib/model";
import type { Slot } from "@/lib/occasions";
import { customShoeFor, SHOE_LENGTH_M } from "@/lib/tryon/custom";
import { meshFor, type BodyId, type MeshId, type MeshManifest } from "@/lib/tryon/meshes";
import { shapeWeights, type ShapeKey } from "@/lib/tryon/shape";
import { wornLabel, type TryOnState } from "@/lib/tryon/state";
import { stretchFit } from "@/lib/tryon/texture";
import manifestJson from "@/public/models/manifest.json";
import { lookOf, useGarmentTexture, type GarmentLook, type Photo } from "./useGarmentTexture";

const manifest = manifestJson as MeshManifest;
const MODELS = "/models/";

// Spec §6 layering, bottom first. Each layer draws after and is pulled toward the camera more than the one below.
const LAYER: Partial<Record<Slot, number>> = { bottom: 1, top: 2, dress: 2, outer: 3, shoes: 4, accessory: 5 };
// Only these carry the photo projection; bottoms wear the photo as a fabric swatch only.
// Garments take it on their front; shoes on both sides (UV1 is a side projection, heel to toe).
const PROJECTED: MeshId[] = ["tee", "shirt", "sweater", "hoodie", "jacket", "dress", "sneaker", "boot", "loafer"];
const SHOE_MESHES: MeshId[] = ["sneaker", "boot", "loafer"];

// Depth pull per layer, in metres along the view ray: more than the gap between a layer's folded rim and
// the shell below it (rims sit 1 mm off the body, bottoms 4 mm), so an upper layer always wins at the hem.
// Moving along the view ray changes depth only, never the screen position. polygonOffset covers the rest.
const LAYER_DEPTH_M = 0.004;

// Jeans end just above the shoe, so the whole shoe shows and no shoe is hidden or poking out beneath a hem.
const HEM_ABOVE_SHOE_M = 0.02;
const CLIP_BOTTOMS: MeshId[] = ["jeans"];

const FOV = 30;
const DEG_PER_PX = 0.5;

const bodyOf = (line: Line): BodyId => (line === "womenswear" ? "female" : "male");

/** The single mesh of a generated GLB, cloned with its node transform baked into a fixed matrix. */
function cloneMesh(scene: Object3D): Mesh {
  scene.updateMatrixWorld(true);
  let src: Mesh | undefined;
  scene.traverse((o) => { if (!src && (o as Mesh).isMesh) src = o as Mesh; });
  if (!src) throw new Error("GLB has no mesh");
  const mesh = src.clone();
  mesh.matrixAutoUpdate = false;
  mesh.matrix.copy(src.matrixWorld);
  return mesh;
}

function setShape(mesh: Mesh, weights: Record<ShapeKey, number>) {
  const dict = mesh.morphTargetDictionary, inf = mesh.morphTargetInfluences;
  if (!dict || !inf) return;
  for (const [key, w] of Object.entries(weights)) if (key in dict) inf[dict[key]] = w;
}

type PhotoUniforms = {
  photoMap: { value: Texture | null };
  photoRepeat: { value: Vector2 };
  photoOffset: { value: Vector2 };
  photoRepeat2: { value: Vector2 }; // the lower shoe of a pair photo (shoes only)
  photoOffset2: { value: Vector2 };
  photoBands: { value: Vector4 }; // upper shoe y0, height, lower shoe y0, height, as fractions of the photo; height 0 = one photo for all
  hemY: { value: number }; // jeans only: fragments below this height are dropped
  photoMode: { value: number }; // 0 none, 1 front (normal.z > 0), 2 sides (shoes)
  layerDepth: { value: number };
};

/**
 * Base material: the fabric (photo swatch or pattern tile) on UV0. On tops the cut-out photo is laid over it on UV1 (the planar projection),
 * only on faces turned toward the projection, and only inside the fitted photo rectangle (outside stays base).
 */
function garmentMaterial(layer: number): { material: MeshStandardMaterial; uniforms: PhotoUniforms } {
  const uniforms: PhotoUniforms = {
    hemY: { value: 0 },
    photoMap: { value: null },
    photoRepeat: { value: new Vector2(1, 1) },
    photoOffset: { value: new Vector2(0, 0) },
    photoRepeat2: { value: new Vector2(1, 1) },
    photoOffset2: { value: new Vector2(0, 0) },
    photoBands: { value: new Vector4(0, 0, 0, 0) },
    photoMode: { value: 0 },
    layerDepth: { value: layer * LAYER_DEPTH_M },
  };
  const material = new MeshStandardMaterial({
    roughness: 0.9,
    metalness: 0,
    side: DoubleSide, // garments are open shells
    polygonOffset: true,
    polygonOffsetFactor: -layer,
    polygonOffsetUnits: -layer,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
#ifndef USE_UV1
attribute vec2 uv1;
#endif
uniform int photoMode;
uniform float layerDepth;
varying vec2 vPhotoUv;
varying float vPhotoFacing;
varying float vFoot;
varying float vWorldY;`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
vPhotoUv = uv1;
vFoot = position.x > 0.0 ? 1.0 : 0.0;
vPhotoFacing = objectNormal.z;
if (photoMode == 2) {
  // Shoe: the photo goes on the faces turned sideways. The +x side is seen toe-left, so mirror it there.
  vPhotoUv.x = objectNormal.x > 0.0 ? 1.0 - uv1.x : uv1.x;
  vPhotoFacing = abs(objectNormal.x);
}`)
      .replace("#include <project_vertex>", `#include <project_vertex>
vWorldY = (modelMatrix * vec4(transformed, 1.0)).y;
gl_Position = projectionMatrix * vec4(mvPosition.xyz + normalize(-mvPosition.xyz) * layerDepth, 1.0);`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
uniform sampler2D photoMap;
uniform vec2 photoRepeat;
uniform vec2 photoOffset;
uniform vec2 photoRepeat2;
uniform vec2 photoOffset2;
uniform vec4 photoBands;
uniform float hemY;
uniform int photoMode;
varying vec2 vPhotoUv;
varying float vPhotoFacing;
varying float vFoot;
varying float vWorldY;`)
      .replace("#include <map_fragment>", `#include <map_fragment>
if (hemY > 0.0 && vWorldY < hemY) discard;
if (photoMode > 0) {
  vec2 rep = photoRepeat;
  vec2 off = photoOffset;
  float y0 = 0.0;
  float yl = 1.0;
  if (photoMode == 2 && photoBands.y > 0.0) {
    // A pair photo: one shoe of it on each foot.
    if (vFoot > 0.5) { y0 = photoBands.x; yl = photoBands.y; }
    else { rep = photoRepeat2; off = photoOffset2; y0 = photoBands.z; yl = photoBands.w; }
  }
  vec2 p = vPhotoUv * rep + off;
  if (all(greaterThanEqual(p, vec2(0.0))) && all(lessThanEqual(p, vec2(1.0)))) {
    vec4 c = texture2D(photoMap, vec2(p.x, y0 + p.y * yl));
    diffuseColor.rgb = mix(diffuseColor.rgb, c.rgb, smoothstep(0.35, 0.65, c.a) * smoothstep(0.0, 0.2, vPhotoFacing));
  }
}`);
  };
  material.customProgramCacheKey = () => "tryon-garment";
  return { material, uniforms };
}

const setHem = (uniforms: PhotoUniforms, y: number) => { uniforms.hemY.value = y; };

function applyLook(
  material: MeshStandardMaterial, uniforms: PhotoUniforms, id: MeshId,
  base: Texture, photo: Photo | null,
) {
  material.map = base;
  material.needsUpdate = true;
  if (!photo || !PROJECTED.includes(id)) {
    uniforms.photoMap.value = null;
    uniforms.photoMode.value = 0;
    return;
  }
  const panel = manifest.meshes[id].frontPanel;
  const shoe = SHOE_MESHES.includes(id);
  uniforms.photoMap.value = photo.texture;
  uniforms.photoBands.value.set(0, 0, 0, 0);
  if (shoe && photo.pair) {
    const { top, bottom } = photo.pair;
    const fit = (r: [number, number]) => stretchFit(photo.width, r[1] - r[0], panel.w, panel.h);
    const a = fit(top), b = fit(bottom);
    uniforms.photoRepeat.value.set(...a.repeat);
    uniforms.photoOffset.value.set(...a.offset);
    uniforms.photoRepeat2.value.set(...b.repeat);
    uniforms.photoOffset2.value.set(...b.offset);
    uniforms.photoBands.value.set(top[0] / photo.height, (top[1] - top[0]) / photo.height, bottom[0] / photo.height, (bottom[1] - bottom[0]) / photo.height);
  } else {
    const { repeat, offset } = stretchFit(photo.width, photo.height, panel.w, panel.h);
    uniforms.photoRepeat.value.set(...repeat);
    uniforms.photoOffset.value.set(...offset);
  }
  uniforms.photoMode.value = shoe ? 2 : 1;
}

function Body({ body, weights }: { body: BodyId; weights: Record<ShapeKey, number> }) {
  const gltf = useGLTF(MODELS + manifest.bodies[body].file, false, true);
  const mesh = useMemo(() => cloneMesh(gltf.scene), [gltf.scene]);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => { setShape(mesh, weights); invalidate(); }, [mesh, weights, invalidate]);
  return <primitive object={mesh} />;
}

function Garment({ id, body, look, layer, weights, hemY, onShoeTop }: {
  id: MeshId; body: BodyId; look: GarmentLook; layer: number; weights: Record<ShapeKey, number>;
  hemY: number; // jeans: cut below this height (metres); 0 = no cut
  onShoeTop: (y: number) => void; // shoes report the height of their top
}) {
  const file = manifest.meshes[id][body]!;
  const gltf = useGLTF(MODELS + file, false, true);
  const { base, photo } = useGarmentTexture(look);
  const invalidate = useThree((s) => s.invalidate);

  const { mesh, material, uniforms } = useMemo(() => {
    const mesh = cloneMesh(gltf.scene);
    const { material, uniforms } = garmentMaterial(layer);
    mesh.material = material;
    mesh.renderOrder = layer;
    return { mesh, material, uniforms };
  }, [gltf.scene, layer]);
  useEffect(() => () => material.dispose(), [material]);

  useLayoutEffect(() => { setShape(mesh, weights); invalidate(); }, [mesh, weights, invalidate]);

  useLayoutEffect(() => {
    if (!SHOE_MESHES.includes(id)) return;
    mesh.geometry.computeBoundingBox();
    onShoeTop(mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrix).max.y + HEM_ABOVE_SHOE_M);
  }, [mesh, id, onShoeTop]);

  useLayoutEffect(() => {
    setHem(uniforms, CLIP_BOTTOMS.includes(id) ? hemY : 0);
    invalidate();
  }, [uniforms, id, hemY, invalidate]);

  useLayoutEffect(() => {
    applyLook(material, uniforms, id, base, photo);
    invalidate();
  }, [material, uniforms, base, photo, id, invalidate]);

  return <primitive object={mesh} />;
}

type Foot = { cx: number; cz: number; minY: number; len: number };

/** Where each foot of the generic shoe mesh stands: x centre, z centre, floor height and length. Left = +x. */
function footFrames(mesh: Mesh): { left: Foot; right: Foot } {
  const pos = mesh.geometry.getAttribute("position");
  const v = new Vector3();
  const box = () => ({ x0: Infinity, x1: -Infinity, y0: Infinity, z0: Infinity, z1: -Infinity });
  const b = { left: box(), right: box() };
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrix);
    const f = v.x > 0 ? b.left : b.right;
    f.x0 = Math.min(f.x0, v.x); f.x1 = Math.max(f.x1, v.x);
    f.y0 = Math.min(f.y0, v.y);
    f.z0 = Math.min(f.z0, v.z); f.z1 = Math.max(f.z1, v.z);
  }
  const foot = (f: ReturnType<typeof box>): Foot => ({ cx: (f.x0 + f.x1) / 2, cz: (f.z0 + f.z1) / 2, minY: f.y0, len: f.z1 - f.z0 });
  return { left: foot(b.left), right: foot(b.right) };
}

/**
 * A photographed shoe's own model on both feet: a right shoe (toe +Z, sole at y = 0, SHOE_LENGTH_M long) on the
 * character's right foot (-x), mirrored on the left. Sized to the generic shoe's length so it fits the body.
 */
function CustomShoes({ file, body, onShoeTop }: { file: string; body: BodyId; onShoeTop: (y: number) => void }) {
  const generic = useGLTF(MODELS + manifest.meshes.sneaker[body]!, false, true);
  const custom = useGLTF(MODELS + file, false, true);
  const invalidate = useThree((s) => s.invalidate);
  const feet = useMemo(() => footFrames(cloneMesh(generic.scene)), [generic.scene]);
  const scale = ((feet.left.len + feet.right.len) / 2) / SHOE_LENGTH_M;
  const [right, left] = useMemo(() => [custom.scene.clone(true), custom.scene.clone(true)], [custom.scene]);
  useLayoutEffect(() => {
    const top = new Box3().setFromObject(custom.scene).max.y;
    onShoeTop(feet.right.minY + top * scale + HEM_ABOVE_SHOE_M);
    invalidate();
  }, [custom.scene, feet, scale, onShoeTop, invalidate]);
  return (
    <>
      <group position={[feet.right.cx, feet.right.minY, feet.right.cz]} scale={scale}><primitive object={right} /></group>
      <group position={[feet.left.cx, feet.left.minY, feet.left.cz]} scale={[-scale, scale, scale]}><primitive object={left} /></group>
    </>
  );
}

/** Keeps the whole figure in view, head to toe, whatever the canvas shape. */
function Framing({ heightM }: { heightM: number }) {
  const get = useThree((s) => s.get);
  const { width, height } = useThree((s) => s.size);
  useLayoutEffect(() => {
    const { camera, invalidate } = get();
    if (!(camera instanceof PerspectiveCamera)) return;
    const t = Math.tan(((FOV / 2) * Math.PI) / 180);
    const aspect = width / Math.max(1, height);
    const dist = Math.max((heightM * 0.56) / t, (heightM * 0.36) / (t * aspect)); // A-pose span is about 0.6 × height
    camera.fov = FOV;
    camera.position.set(0, heightM / 2, dist);
    camera.lookAt(0, heightM / 2, 0);
    camera.near = dist / 10;
    camera.far = dist * 10;
    camera.updateProjectionMatrix();
    invalidate();
  }, [get, width, height, heightM]);
  return null;
}

class LoadBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onError(); }
  render() { return this.state.failed ? null : this.props.children; }
}

/**
 * The 3D mannequin wearing `state.worn` (spec §5–7). Loaded with next/dynamic (ssr: false) on /try-on only.
 * Rotation is controlled: drag reports the new angle in degrees through `onRotate`; there is no auto-spin.
 */
export default function Mannequin({ state, line, profile, rotation, onRotate, onError }: {
  state: TryOnState;
  line: Line;
  profile: Profile;
  rotation: number;
  onRotate: (deg: number) => void;
  onError: () => void;
}) {
  const body = bodyOf(line);
  const scale = profile.heightCm ? profile.heightCm / (manifest.bodies[body].heightM * 100) : 1;
  const weights = useMemo(
    () => shapeWeights(line, profile),
    [line, profile.chestCm, profile.waistCm, profile.hipsCm], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const garments = (Object.entries(state.worn) as [Slot, NonNullable<TryOnState["worn"][Slot]>][]).flatMap(([slot, piece]) => {
    const look = lookOf(piece);
    const id = meshFor(look.type);
    const layer = LAYER[slot];
    if (!id || !layer || !manifest.meshes[id][body]) return [];
    return [{ slot, id, look, layer, custom: slot === "shoes" ? customShoeFor(look.photo) : null }];
  });

  const [shoeTop, setShoeTop] = useState(0);
  const hemY = garments.some((g) => SHOE_MESHES.includes(g.id)) ? shoeTop : 0;

  const drag = useRef<{ x: number; start: number } | null>(null);

  return (
    <Canvas
      role="img"
      aria-label={wornLabel(state)}
      frameloop="demand"
      dpr={[1, 2]}
      camera={{ fov: FOV }}
      style={{ touchAction: "pan-y", cursor: "grab" }}
      onPointerDown={(e) => {
        drag.current = { x: e.clientX, start: rotation };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        const deg = drag.current.start + (e.clientX - drag.current.x) * DEG_PER_PX;
        onRotate(((deg % 360) + 360) % 360);
      }}
      onPointerUp={() => { drag.current = null; }}
      onPointerCancel={() => { drag.current = null; }}
    >
      <hemisphereLight args={["#ffffff", "#b8b2a8", 1.6]} />
      <directionalLight position={[1.5, 3, 4]} intensity={1.6} />
      <directionalLight position={[-2, 2, -3]} intensity={0.6} />
      <Framing heightM={manifest.bodies[body].heightM * scale} />
      <LoadBoundary onError={onError}>
        <Suspense fallback={null}>
          <group scale={scale} rotation-y={(rotation * Math.PI) / 180}>
            <Body body={body} weights={weights} />
            {garments.map((g) => (
              // Each garment suspends on its own, so changing one never blanks the rest.
              <Suspense key={`${g.slot}:${g.id}:${g.custom ?? ""}`} fallback={null}>
                {g.custom ? <CustomShoes file={g.custom} body={body} onShoeTop={setShoeTop} /> : <Garment id={g.id} body={body} look={g.look} layer={g.layer} weights={weights} hemY={hemY} onShoeTop={setShoeTop} />}
              </Suspense>
            ))}
          </group>
        </Suspense>
      </LoadBoundary>
    </Canvas>
  );
}
