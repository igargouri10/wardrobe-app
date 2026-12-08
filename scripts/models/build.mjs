// Builds public/models: the two mannequin bodies and every garment mesh fitted to each, plus
// manifest.json and LICENSES.md. Run with `node scripts/models/build.mjs`. Sources are downloaded once
// into scripts/models/.cache, pinned by commit or SHA-256 (see sources.mjs). See README.md.
import { existsSync, mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Document, Logger, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { meshopt } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import { SHAPE_KEYS, buildBody, loadBase } from "./body.mjs";
import { checkLicence, licencesMd } from "./licences.mjs";
import { vertexNormals, vget } from "./mesh.mjs";
import { pack } from "./sources.mjs";
import { WARDROBE, assetFiles, wardrobeMesh } from "./wardrobe.mjs";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "../../public/models");

const BODY_COLOR = [0.91, 0.89, 0.85, 1]; // plain off-white matte (spec §5)
const GARMENT_COLOR = [1, 1, 1, 1]; // tinted at runtime

/** Polygons to triangles (fan). */
function triangles(faces) {
  const out = [];
  for (const f of faces) for (let k = 1; k + 1 < f.v.length; k++) out.push([0, k, k + 1].map((c) => ({ v: f.v[c], t: f.t[c] })));
  return out;
}

/**
 * Turns a polygon mesh into flat glTF vertex arrays. Vertices are split where UV0 has a seam
 * (same position, different texture coordinate). Normals are computed on the welded mesh, so seams
 * stay smooth. `uv0(vertex, vt)` and `uv1(position)` give the texture coordinates; null skips them.
 */
function flatten(mesh, { uv0, uv1, deltas }) {
  const normals = vertexNormals(Float64Array.from(mesh.pos), mesh.faces);
  const key = new Map();
  const position = [], normal = [], tex0 = [], tex1 = [], index = [];
  const morph = deltas ? deltas.map(() => []) : [];
  for (const tri of triangles(mesh.faces)) {
    for (const c of tri) {
      const k = uv0 ? `${c.v}/${c.t}` : `${c.v}`;
      let i = key.get(k);
      if (i === undefined) {
        i = position.length / 3;
        key.set(k, i);
        const p = vget(mesh.pos, c.v);
        position.push(...p);
        normal.push(...vget(normals, c.v));
        if (uv0) tex0.push(...uv0(c.v, c.t));
        if (uv1) tex1.push(...uv1(p));
        if (deltas) deltas.forEach((d, j) => morph[j].push(...d(c.v)));
      }
      index.push(i);
    }
  }
  return { position, normal, tex0, tex1, index, morph };
}

async function writeGlb(file, flat, { color, doubleSided, targetNames }) {
  const doc = new Document().setLogger(new Logger(Logger.Verbosity.WARN));
  const buffer = doc.createBuffer();
  const acc = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const prim = doc.createPrimitive()
    .setAttribute("POSITION", acc("VEC3", new Float32Array(flat.position)))
    .setAttribute("NORMAL", acc("VEC3", new Float32Array(flat.normal)))
    .setIndices(acc("SCALAR", new Uint32Array(flat.index)))
    .setMaterial(doc.createMaterial("mannequin").setBaseColorFactor(color).setRoughnessFactor(0.9).setMetallicFactor(0).setDoubleSided(doubleSided));
  if (flat.tex0.length) prim.setAttribute("TEXCOORD_0", acc("VEC2", new Float32Array(flat.tex0)));
  if (flat.tex1.length) prim.setAttribute("TEXCOORD_1", acc("VEC2", new Float32Array(flat.tex1)));
  // The writer takes extras.targetNames from the targets' own names, so each target must carry its shape key.
  flat.morph.forEach((d, i) => prim.addTarget(doc.createPrimitiveTarget(targetNames[i]).setAttribute("POSITION", acc("VEC3", new Float32Array(d)))));
  const mesh = doc.createMesh(file.replace(/\.glb$/, "")).addPrimitive(prim);
  if (targetNames.length) {
    mesh.setWeights(targetNames.map(() => 0));
    mesh.setExtras({ targetNames });
  }
  doc.createScene().addChild(doc.createNode(mesh.getName()).setMesh(mesh));
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });
  writeFileSync(join(OUT, file), await io.writeBinary(doc));
}

/** Bounding box of a flat position array. */
function bounds(position) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < position.length; i += 3) for (let k = 0; k < 3; k++) {
    lo[k] = Math.min(lo[k], position[i + k]);
    hi[k] = Math.max(hi[k], position[i + k]);
  }
  return { lo, hi };
}

const SHOES = new Set(["sneaker", "boot", "loafer"]);

/**
 * UV1, the photo projection (spec §7). Garments: planar front projection, x and y normalised to the
 * front bounding box, v = 0 at the top. Shoes: a side projection of each shoe, u = 0 at the heel and
 * 1 at the toe, so the photo lands on the outer side of both feet.
 */
function projection(id, mesh) {
  const { lo, hi } = bounds(mesh.pos);
  if (SHOES.has(id)) {
    const zlo = lo[2], d = hi[2] - lo[2], h = hi[1] - lo[1];
    return { uv1: (p) => [(p[2] - zlo) / d, (hi[1] - p[1]) / h], panel: { w: d, h } };
  }
  const w = hi[0] - lo[0], h = hi[1] - lo[1];
  return { uv1: (p) => [(p[0] - lo[0]) / w, (hi[1] - p[1]) / h], panel: { w, h } };
}

/** The files this build writes, so a rebuild replaces them and leaves anything else in public/models. */
const BODIES = ["male", "female"];
const outputs = () => [
  ...BODIES.map((sex) => `body-${sex}.glb`),
  ...Object.keys(WARDROBE).flatMap((id) => BODIES.map((sex) => `${id}-${sex}.glb`)),
  "manifest.json",
  "LICENSES.md",
];

/** Licence of every clothes asset, checked against its pack's json and its .mhclo (see licences.mjs). */
async function assetLicences() {
  const byAsset = new Map();
  for (const [id, spec] of Object.entries(WARDROBE)) {
    if (spec.code) continue;
    const key = `${spec.pack}/${spec.asset}`;
    if (!byAsset.has(key)) {
      const meta = JSON.parse((await pack(spec.pack))(`packs/${spec.pack}.json`))[spec.asset];
      const { text, mhclo } = await assetFiles(spec.pack, spec.asset);
      byAsset.set(key, { pack: spec.pack, asset: spec.asset, label: spec.label, ids: [], ...checkLicence(spec.pack, spec.asset, meta, text, mhclo.header) });
    }
    byAsset.get(key).ids.push(id);
  }
  return [...byAsset.values()];
}

async function main() {
  await MeshoptEncoder.ready;
  mkdirSync(OUT, { recursive: true });
  for (const f of outputs()) if (existsSync(join(OUT, f))) rmSync(join(OUT, f));
  const assets = await assetLicences();
  const base = await loadBase();

  const manifest = { bodies: {}, meshes: {} };
  const panels = {};
  for (const sex of BODIES) {
    const body = buildBody(base, sex);
    const keyDelta = (k) => (v) => (v >= 0 ? vget(body.keys[k], v) : [0, 0, 0]);
    const bodyFile = `body-${sex}.glb`;
    await writeGlb(bodyFile, flatten({ pos: body.pos, faces: body.faces }, { deltas: SHAPE_KEYS.map(keyDelta) }), {
      color: BODY_COLOR, doubleSided: false, targetNames: SHAPE_KEYS,
    });
    manifest.bodies[sex] = { file: bodyFile, heightM: +body.heightM.toFixed(4), shapeKeys: SHAPE_KEYS };

    for (const id of Object.keys(WARDROBE)) {
      const g = await wardrobeMesh(id, body);
      const { uv1, panel } = projection(id, g);
      // UV0 from the asset's .obj (v is bottom-up there); code-built parts fall back to the projection.
      const uv0 = (i, vt) => (vt >= 0 ? [g.uv[vt * 2], 1 - g.uv[vt * 2 + 1]] : uv1(vget(g.pos, i)));
      // Garments carry the body's shape keys, unless no key moves them (the cap and shoes: the head
      // and feet do not change with bust, waist or hips).
      const moves = SHAPE_KEYS.some((k) => g.keys[k].some((x) => Math.abs(x) > 1e-6));
      const deltas = moves ? SHAPE_KEYS.map((k) => (i) => vget(g.keys[k], i)) : null;
      const file = `${id}-${sex}.glb`;
      await writeGlb(file, flatten(g, { uv0, uv1, deltas }), { color: GARMENT_COLOR, doubleSided: true, targetNames: moves ? SHAPE_KEYS : [] });
      (manifest.meshes[id] ??= {})[sex] = file;
      (panels[id] ??= []).push(panel);
    }
  }
  // One panel per mesh (the manifest's shape): the mean of the two bodies. Only its aspect matters to frontFit.
  for (const [id, list] of Object.entries(panels)) {
    const mean = (k) => +(list.reduce((s, p) => s + p[k], 0) / list.length).toFixed(4);
    manifest.meshes[id].frontPanel = { w: mean("w"), h: mean("h") };
  }
  writeFileSync(join(OUT, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");

  const files = [
    ...BODIES.map((sex) => ({ file: `body-${sex}.glb`, licence: "CC0 1.0", from: "the MakeHuman base mesh and targets" })),
    ...Object.keys(WARDROBE).flatMap((id) => BODIES.map((sex) => {
      const a = assets.find((x) => x.ids.includes(id));
      return a
        ? { file: `${id}-${sex}.glb`, licence: a.licence, from: `${a.asset} (${a.pack}) by ${a.author}, fitted to body-${sex}` }
        : { file: `${id}-${sex}.glb`, licence: "CC0 1.0", from: `code-built from body-${sex}` };
    })),
  ].sort((a, b) => a.file.localeCompare(b.file));
  const code = [
    { what: "The belt (`belt-*.glb`): a band lofted round the waist, with a buckle; no CC0 belt asset exists in the packs" },
    { what: "The hood of the hoodie (`hoodie-*.glb`): a tube lofted along the neckline of the hoodie's top" },
  ];
  writeFileSync(join(OUT, "LICENSES.md"), licencesMd({ assets, code, files }));

  let total = 0;
  for (const f of outputs().filter((f) => f.endsWith(".glb")).sort()) {
    const size = statSync(join(OUT, f)).size;
    total += size;
    console.log(`${f.padEnd(22)} ${(size / 1024).toFixed(1).padStart(7)} KB`);
  }
  console.log(`total ${(total / 1024 / 1024).toFixed(2)} MB`);
}

await main();
