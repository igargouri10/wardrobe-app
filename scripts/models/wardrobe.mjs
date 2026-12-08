// Which CC0 MakeHuman clothes asset each try-on mesh is made from, and how it is cut and layered.
// Assets were chosen to hang loose rather than cling, and the tee has a normal crew neck.
// Licences are checked on every build (see licences.mjs); an asset that is not CC0 or CC-BY stops it.
import { BELT_SEGMENTS, belt, garmentContext, hood } from "./garments.mjs";
import { clearBody, clearance, components, fitClothes, parseMhclo, subset, topLoop } from "./clothes.mjs";
import { pack } from "./sources.mjs";

const SYSTEM = "makehuman_system_assets";

const TROUSERS = ["jeans", "shorts"];
const BOTTOMS = [...TROUSERS, "skirt"];
const INNER = ["tee", "shirt"];

/**
 * MeshId -> source. `pieces` picks connected pieces of the asset by size rank (largest first), for
 * the system suits, which hold a top and trousers in one file. `cut(joints)` is a height: the fitted
 * mesh is cut there and its new hem levelled. `gap` is how far outside the body every vertex must
 * sit (metres). `label` is the name shown in LICENSES.md when the upstream asset id should not be the heading. `over` lists the MeshIds a layer is worn over: it is kept outside all of them, so
 * tops hang over the trousers' waistbands, tuck into the skirt, and the jacket goes over any other top.
 */
export const WARDROBE = {
  tee: { pack: SYSTEM, asset: "male_casualsuit04", pieces: [1], gap: 0.008, over: TROUSERS },
  shirt: { pack: SYSTEM, asset: "male_casualsuit03", pieces: [0], gap: 0.008, over: TROUSERS },
  sweater: { pack: "shirts01", asset: "toigo_fisherman_sweater", gap: 0.011, over: [...INNER, ...TROUSERS] },
  hoodie: { pack: SYSTEM, asset: "male_casualsuit02", pieces: [0], gap: 0.011, hood: true, over: [...INNER, ...TROUSERS] },
  // The jacket without the shirt front it is modelled over (piece 2); piece 3 is the lapels. It goes
  // over any other top.
  jacket: { pack: SYSTEM, asset: "male_casualsuit05", pieces: [0, 3], gap: 0.018, over: [...INNER, "sweater", "hoodie", ...BOTTOMS] },
  jeans: { pack: "pants01", asset: "toigo_wool_pants", gap: 0.004 },
  // The same trousers cut a hand above the knee.
  shorts: { pack: "pants01", asset: "toigo_wool_pants", gap: 0.004, cut: (J) => J.lKnee[1] + 0.1 },
  dress: { pack: "dress01", asset: "toigo_shift_dress", gap: 0.006 },
  // The long full skirt cut just below the knee. Tops tuck into it: its gathered waist and flare
  // would poke through a top worn over it.
  skirt: { pack: "skirts01", asset: "toigo_long_full_skirt", gap: 0.004, cut: (J) => J.lKnee[1] - 0.04, over: [...INNER, "sweater", "hoodie"] },
  // The system shoes come with socks (pieces 2 and 3); only the shoes are kept.
  sneaker: { pack: SYSTEM, asset: "shoes01", pieces: [0, 1], gap: 0.003 },
  boot: { pack: "shoes01", asset: "toigo_ankle_boots_male", gap: 0.003 },
  loafer: { pack: SYSTEM, asset: "shoes02", pieces: [0, 1], gap: 0.003 },
  cap: { pack: "hats01", asset: "toigo_maga_hat", label: "Baseball cap", gap: 0.004 },
  // No CC0 belt asset: a band built from the waist outline (garments.mjs), over the tops and
  // waistbands, under the jacket.
  belt: { code: true, gap: 0.012, over: [...INNER, "sweater", "hoodie", ...BOTTOMS] },
};

/** The .mhclo text and the parsed file of an asset. */
export async function assetFiles(packName, asset) {
  const read = await pack(packName);
  const text = read(`clothes/${asset}/${asset}.mhclo`);
  const mhclo = parseMhclo(text);
  return { text, mhclo, obj: read(`clothes/${asset}/${mhclo.header.obj_file}`) };
}

/**
 * The mesh for one MeshId on one body: { pos, faces, uv, keys } in metres, with UV0 from the asset
 * (faces' t index into uv; -1 where the part is code-built) and one delta array per shape key.
 * `bare` leaves out code-built extras (the hood), for layering: a jacket goes over the hoodie's body
 * and leaves the hood lying over its collar.
 */
export async function wardrobeMesh(id, body, { bare = false } = {}) {
  const spec = WARDROBE[id];
  const under = [];
  for (const u of spec.over ?? []) under.push(await layer(u, body));
  let mesh;
  if (spec.code) mesh = beltOver(body, spec.gap, under);
  else {
    const { mhclo, obj } = await assetFiles(spec.pack, spec.asset);
    mesh = fitClothes(body, mhclo, obj);
    if (spec.pieces) {
      const all = components(mesh);
      const keep = new Set(spec.pieces.flatMap((k) => [...all[k]]));
      mesh = subset(mesh, (_, i) => keep.has(i));
    }
    if (spec.cut) mesh = cutBelow(mesh, spec.cut(body.joints));
  }
  if (!spec.code) clearBody(mesh, body, spec.gap, under);
  if (spec.hood && !bare) mesh = merge(mesh, hood(mesh, topLoop(mesh), body.joints.neck));
  return mesh;
}

// Bare meshes of the layers others are worn over, built once per body.
const layers = new WeakMap();
function layer(id, body) {
  if (!layers.has(body)) layers.set(body, new Map());
  const cache = layers.get(body);
  if (!cache.has(id)) cache.set(id, wardrobeMesh(id, body, { bare: true }));
  return cache.get(id);
}

/**
 * Cuts a mesh at height y: drops the faces wholly below it and lifts the vertices still below it
 * (those of faces that cross y) up to y, so the new hem is level.
 */
function cutBelow(mesh, y) {
  const above = (v) => mesh.pos[v * 3 + 1] > y;
  const kept = new Set(mesh.faces.flatMap((f) => (f.v.some(above) ? f.v : [])));
  const out = subset(mesh, (_, i) => kept.has(i));
  for (let i = 1; i < out.pos.length; i += 3) out.pos[i] = Math.max(out.pos[i], y);
  return out;
}

/**
 * The belt, widened round the waist to clear the clothes under it: per direction, the most any of its
 * vertices there must move out, smoothed round the loop so the band stays even.
 */
function beltOver(body, gap, under) {
  const ctx = garmentContext(body);
  const plain = codeBuilt(belt(ctx), body);
  const { push } = clearance(plain, body, gap, under);
  const SEG = BELT_SEGMENTS;
  let outset = Array.from({ length: SEG }, (_, k) => Math.max(...[0, 1, 2, 3].map((ring) => push[ring * SEG + k])));
  for (let it = 0; it < 4; it++) outset = outset.map((_, k) => Math.max(outset[k], (outset[(k + SEG - 1) % SEG] + outset[(k + 1) % SEG]) / 2));
  for (let it = 0; it < 3; it++) outset = outset.map((_, k) => (outset[(k + SEG - 1) % SEG] + 2 * outset[k] + outset[(k + 1) % SEG]) / 4);
  return codeBuilt(belt(ctx, outset), body);
}

/** A code-built part ({ pos, faces, src }: src is the body vertex each vertex moves with). */
function codeBuilt(part, body) {
  const n = part.src.length;
  const keys = Object.fromEntries(Object.entries(body.keys).map(([k, d]) => {
    const out = new Float64Array(n * 3);
    part.src.forEach((v, i) => { if (v >= 0) out.set(d.subarray(v * 3, v * 3 + 3), i * 3); });
    return [k, out];
  }));
  return { pos: Float64Array.from(part.pos), faces: part.faces, uv: new Float32Array(0), keys };
}

/** Joins two meshes; the second one's faces have no UV0 (t = -1). */
function merge(a, b) {
  const n = a.pos.length / 3;
  const cat = (x, y) => {
    const out = new Float64Array(x.length + y.length);
    out.set(x);
    out.set(y, x.length);
    return out;
  };
  return {
    pos: cat(a.pos, b.pos),
    faces: [...a.faces, ...b.faces.map((f) => ({ ...f, v: f.v.map((v) => v + n) }))],
    uv: a.uv,
    keys: Object.fromEntries(Object.keys(a.keys).map((k) => [k, cat(a.keys[k], b.keys[k])])),
  };
}
