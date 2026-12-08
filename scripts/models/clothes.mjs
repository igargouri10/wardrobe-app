// MakeHuman clothes (.mhclo + .obj) fitted to a built body, in Node.
//
// Each clothes vertex is bound to three body vertices: its position is the weighted sum of theirs
// plus an offset, scaled per axis by how far apart two reference body vertices are now compared with
// the base mesh (MakeHuman's proxy fitting, proxy.py). The body's shape keys carry through the same
// weights, so the clothes follow the body when the same morph weights are set on both.
import { boundaryLoops, dot, parseObj, sub, vertexNormals, vget } from "./mesh.mjs";

/** Parses a .mhclo file: header fields, per-axis scale references and the vertex bindings. */
export function parseMhclo(text) {
  const header = {};
  const scale = {};
  const refs = [];
  // Numbers after "verts" are bindings, until another numeric section starts; keyword lines such as
  // "material" may sit between "verts" and its numbers.
  let section = null;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#")) {
      const m = line.match(/^#\s*(author|license|homepage)\s+(.*)$/i);
      if (m) header[m[1].toLowerCase()] = m[2].trim();
      continue;
    }
    const w = line.split(/\s+/);
    if (/^[-0-9]/.test(w[0])) {
      if (section !== "verts") continue; // delete_verts and other numeric sections
      const n = w.map(Number);
      if (n.length === 1) refs.push({ v: [n[0], n[0], n[0]], w: [1, 0, 0], d: [0, 0, 0] });
      else refs.push({ v: n.slice(0, 3), w: n.slice(3, 6), d: n.slice(6, 9) });
      continue;
    }
    if (w[0] === "verts") section = "verts";
    else if (/^(delete_verts|weights|offsets)$/.test(w[0])) section = w[0];
    else if (/^[xyz]_scale$/.test(w[0])) scale[w[0][0]] = { a: +w[1], b: +w[2], den: +w[3] };
    else if (!(w[0] in header)) header[w[0]] = w.slice(1).join(" ");
  }
  return { header, scale, refs };
}

/**
 * Fits clothes to a body. body.fitPos holds the body's vertex positions in metres (every base-mesh
 * vertex, helpers included); body.keys its shape-key deltas. Returns the clothes mesh in metres
 * with its own UVs, and one delta array per shape key.
 */
export function fitClothes(body, mhclo, objText) {
  const obj = parseObj(objText);
  const n = obj.pos.length / 3;
  if (n !== mhclo.refs.length) throw new Error(`${mhclo.header.name}: ${n} vertices, ${mhclo.refs.length} bindings`);
  const P = body.fitPos;
  // MakeHuman's scale references are in base-mesh units (dm); positions here are metres.
  const s = ["x", "y", "z"].map((axis, k) => {
    const r = mhclo.scale[axis];
    return r ? Math.abs(P[r.a * 3 + k] - P[r.b * 3 + k]) / r.den : 0.1;
  });
  const pos = new Float64Array(n * 3);
  const keys = Object.fromEntries(Object.keys(body.keys).map((k) => [k, new Float64Array(n * 3)]));
  mhclo.refs.forEach((ref, i) => {
    for (let k = 0; k < 3; k++) {
      let x = ref.d[k] * s[k];
      for (let j = 0; j < 3; j++) x += ref.w[j] * P[ref.v[j] * 3 + k];
      pos[i * 3 + k] = x;
    }
    for (const [name, d] of Object.entries(body.keys)) {
      for (let k = 0; k < 3; k++) {
        let x = 0;
        for (let j = 0; j < 3; j++) x += ref.w[j] * d[ref.v[j] * 3 + k];
        keys[name][i * 3 + k] = x;
      }
    }
  });
  return { pos, faces: obj.faces, uv: obj.uv, keys };
}

/** Keeps the faces whose every vertex passes `keep(position, index)`, and drops vertices no face uses. */
export function subset(mesh, keep) {
  const n = mesh.pos.length / 3;
  const ok = Array.from({ length: n }, (_, i) => keep(vget(mesh.pos, i), i));
  const faces = mesh.faces.filter((f) => f.v.every((v) => ok[v]));
  const used = [...new Set(faces.flatMap((f) => f.v))].sort((a, b) => a - b);
  const remap = new Map(used.map((v, i) => [v, i]));
  const pick = (arr) => {
    const out = new Float64Array(used.length * 3);
    used.forEach((v, i) => out.set(arr.subarray(v * 3, v * 3 + 3), i * 3));
    return out;
  };
  return {
    pos: pick(mesh.pos),
    faces: faces.map((f) => ({ ...f, v: f.v.map((v) => remap.get(v)) })),
    uv: mesh.uv,
    keys: Object.fromEntries(Object.entries(mesh.keys).map(([k, d]) => [k, pick(d)])),
  };
}

/** Connected pieces of a mesh as sets of vertex indices, largest first (ties: lowest vertex first). */
export function components(mesh) {
  const n = mesh.pos.length / 3;
  const parent = Int32Array.from({ length: n }, (_, i) => i);
  const find = (x) => {
    while (parent[x] !== x) x = parent[x] = parent[parent[x]];
    return x;
  };
  for (const f of mesh.faces) for (const v of f.v) parent[find(v)] = find(f.v[0]);
  const groups = new Map();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(i);
  }
  return [...groups.values()].sort((a, b) => b.length - a.length || a[0] - b[0]).map((g) => new Set(g));
}

/** Nearest visible body vertex to a point, via a uniform grid (cells of 2 cm). Cached per body. */
const indexes = new WeakMap();
function bodyIndex(body) {
  if (indexes.has(body)) return indexes.get(body);
  const CELL = 0.02;
  const grid = new Map();
  const cellOf = (p) => p.map((x) => Math.floor(x / CELL));
  const keyOf = (c) => `${c[0]},${c[1]},${c[2]}`;
  const used = [...new Set(body.faces.flatMap((f) => f.v))].sort((a, b) => a - b);
  for (const v of used) {
    const k = keyOf(cellOf(vget(body.pos, v)));
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(v);
  }
  /** Body vertices in the 3x3x3 cells around p. */
  const near = (p) => {
    const c = cellOf(p);
    const out = [];
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const list = grid.get(keyOf([c[0] + dx, c[1] + dy, c[2] + dz]));
      if (list) out.push(...list);
    }
    return out;
  };
  const nearest = (p) => {
    let best = -1, bestD = Infinity;
    for (const v of near(p)) {
      const q = sub(p, vget(body.pos, v));
      const d = dot(q, q);
      if (d < bestD) [best, bestD] = [v, d];
    }
    return best;
  };
  const normals = vertexNormals(body.pos, body.faces);
  /** How far p sits outside the body at body vertex v, along its normal. */
  const outside = (p, v) => dot(sub(p, vget(body.pos, v)), vget(normals, v));
  const index = { used, near, nearest, normals, outside };
  indexes.set(body, index);
  return index;
}

/**
 * How far out the given clothes reach from the body, per body vertex: the most any of their
 * vertices sits outside it (up to `cap`), spread to body vertices within 3 cm.
 */
function envelope(body, meshes, cap = 0.07) {
  const { used, near, nearest, outside } = bodyIndex(body);
  const reach = new Map();
  for (const m of meshes) for (let i = 0; i < m.pos.length / 3; i++) {
    const p = vget(m.pos, i);
    const v = nearest(p);
    if (v < 0) continue;
    const d = Math.min(outside(p, v), cap);
    if (d > (reach.get(v) ?? 0)) reach.set(v, d);
  }
  const spread = new Map();
  for (const v of used) {
    const p = vget(body.pos, v);
    let r = 0;
    for (const w of near(p)) {
      const q = sub(vget(body.pos, w), p);
      if (dot(q, q) < 0.0009) r = Math.max(r, reach.get(w) ?? 0);
    }
    if (r > 0) spread.set(v, r);
  }
  return spread;
}

/**
 * How far each vertex of `mesh` must move out (along the normal of the nearest visible body vertex)
 * to sit at least `gap` metres outside the body, and 7 mm outside the furthest of the clothes in
 * `under` (the layers it is worn over). Capped at `maxPush`. Returns { push, dir } per vertex.
 */
export function clearance(mesh, body, gap, under = [], maxPush = 0.08) {
  const { nearest, normals, outside } = bodyIndex(body);
  const env = under.length ? envelope(body, under) : new Map();
  const n = mesh.pos.length / 3;
  const push = new Float64Array(n);
  const dir = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) {
    const p = vget(mesh.pos, i);
    const v = nearest(p);
    if (v < 0) continue;
    const want = Math.max(gap, (env.get(v) ?? 0) + 0.007);
    push[i] = Math.min(Math.max(want - outside(p, v), 0), maxPush);
    dir.set(vget(normals, v), i * 3);
  }
  return { push, dir };
}

/**
 * Pushes clothes out of the body (see clearance): clothes drawn for another figure poke through in
 * places, and an outer layer must stay outside the ones under it. In place.
 */
export function clearBody(mesh, body, gap, under = []) {
  const { push, dir } = clearance(mesh, body, gap, under);
  for (let i = 0; i < mesh.pos.length; i++) mesh.pos[i] += dir[i] * push[Math.floor(i / 3)];
}

/** The open edge of a mesh with the highest mean height (a top's neckline), as vertex indices. */
export function topLoop(mesh) {
  const meanY = (l) => l.reduce((m, i) => m + mesh.pos[i * 3 + 1], 0) / l.length;
  return boundaryLoops(mesh.faces).reduce((a, b) => (meanY(a) > meanY(b) ? a : b));
}
