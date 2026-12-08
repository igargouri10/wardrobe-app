// Builds public/models: the two mannequin bodies and every garment mesh fitted to each, plus
// manifest.json. Run with `node scripts/models/build.mjs`. Source files are downloaded once into
// scripts/models/.cache from the pinned MakeHuman commit (see sources.mjs). See README.md.
import { mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Document, Logger, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { meshopt } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import { SHAPE_KEYS, buildBody, loadBase } from "./body.mjs";
import { GARMENTS, garmentContext } from "./garments.mjs";
import { vertexNormals, vget } from "./mesh.mjs";
import { BASE_URL, COMMIT, FILES } from "./sources.mjs";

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
  for (const d of flat.morph) prim.addTarget(doc.createPrimitiveTarget().setAttribute("POSITION", acc("VEC3", new Float32Array(d))));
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

/** LICENSES.md: where every GLB comes from and under what terms. */
function licences(glbs) {
  return `# 3D model licences

Every file in this folder was generated by \`scripts/models/build.mjs\` (see \`scripts/models/README.md\`)
from the MakeHuman base mesh and targets listed below. Nothing else went into them.

## Source

- Project: MakeHuman, by the MakeHuman Team (makehumancommunity.org)
- Repository: https://github.com/makehumancommunity/makehuman
- Commit: \`${COMMIT}\`
- Files (under \`${BASE_URL}\`), with their SHA-256:
${Object.entries(FILES).map(([f, sha]) => `  - \`${f}\` (\`${sha}\`)`).join("\n")}

## Licence: CC0 1.0 Universal

The MakeHuman repository's \`LICENSE.md\`, section C, "The license for the bundled assets", at that commit:

> The assets are defined as any data contributing to the graphical output of
> MakeHuman. This includes:
>
> * The base mesh and proxies
> * Targets and modifiers
> * Textures
> * Clothes (any MHCLO-based asset)
> * Poses and expressions
>
> These assets have been released under CC0 1.0 Universal. In summary this means
> that to the fullest extent possible, it is the intention of the MakeHuman
> project that anyone can do whatever they want with it.

The full legal text is \`LICENSE.ASSETS.md\` in the same repository. Each target file also carries
the header "This asset was explicitly released as CC0 in september 2020."

The meshes here are derived works: the body shapes are MakeHuman's own macro blend, the modelled
head is replaced by a generated egg head, and the garments are generated shells of the body (the
skirt and dress use MakeHuman's \`helper-skirt\` mesh). They are released under CC0 1.0 as well.
No attribution is required; this file records the source anyway.

## Files

${glbs.map((f) => `- \`${f}\`: CC0 1.0, derived from the MakeHuman sources above`).join("\n")}
`;
}

async function main() {
  await MeshoptEncoder.ready;
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  const base = await loadBase();
  // First UV of each base-mesh vertex, for vertices that a face corner does not give one (rims).
  const firstVt = new Map();
  for (const f of base.obj.faces) f.v.forEach((v, k) => { if (f.t[k] >= 0 && !firstVt.has(v)) firstVt.set(v, f.t[k]); });

  const manifest = { bodies: {}, meshes: {} };
  const panels = {};
  for (const sex of ["male", "female"]) {
    const body = buildBody(base, sex);
    const keyDelta = (k) => (v) => (v >= 0 ? vget(body.keys[k], v) : [0, 0, 0]);
    const bodyFile = `body-${sex}.glb`;
    await writeGlb(bodyFile, flatten({ pos: body.pos, faces: body.faces }, { deltas: SHAPE_KEYS.map(keyDelta) }), {
      color: BODY_COLOR, doubleSided: false, targetNames: SHAPE_KEYS,
    });
    manifest.bodies[sex] = { file: bodyFile, heightM: +body.heightM.toFixed(4), shapeKeys: SHAPE_KEYS };

    const ctx = garmentContext(body);
    for (const [id, make] of Object.entries(GARMENTS)) {
      const g = make(ctx);
      const { uv1, panel } = projection(id, g);
      const uvAt = (vt) => [base.obj.uv[vt * 2], 1 - base.obj.uv[vt * 2 + 1]]; // OBJ v is bottom-up
      const uv0 = (i, vt) => {
        if (vt >= 0) return uvAt(vt);
        const s = g.src[i];
        return s >= 0 && firstVt.has(s) ? uvAt(firstVt.get(s)) : uv1(vget(g.pos, i));
      };
      // Garments carry the body's shape keys, unless no key moves them (the cap and shoes: the head
      // and feet do not change with bust, waist or hips).
      const moves = g.src.some((v) => v >= 0 && SHAPE_KEYS.some((k) => vget(body.keys[k], v).some((x) => x !== 0)));
      const deltas = moves ? SHAPE_KEYS.map((k) => (i) => keyDelta(k)(g.src[i])) : null;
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
  const glbs = readdirSync(OUT).filter((f) => f.endsWith(".glb")).sort();
  writeFileSync(join(OUT, "LICENSES.md"), licences(glbs));

  let total = 0;
  for (const f of readdirSync(OUT).filter((f) => f.endsWith(".glb")).sort()) {
    const size = statSync(join(OUT, f)).size;
    total += size;
    console.log(`${f.padEnd(22)} ${(size / 1024).toFixed(1).padStart(7)} KB`);
  }
  console.log(`total ${(total / 1024 / 1024).toFixed(2)} MB`);
}

await main();
