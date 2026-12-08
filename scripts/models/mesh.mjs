// Geometry helpers for the try-on model build: OBJ and MakeHuman target parsing, and the mesh
// operations the body and garment shells need. Positions are flat Float64Arrays (x, y, z per vertex).

/** Parses a Wavefront OBJ: positions, UVs, and polygon faces with their group name. */
export function parseObj(text) {
  const pos = [];
  const uv = [];
  const faces = [];
  let group = "";
  for (const line of text.split("\n")) {
    const p = line.trim().split(/\s+/);
    if (p[0] === "v") pos.push(+p[1], +p[2], +p[3]);
    else if (p[0] === "vt") uv.push(+p[1], +p[2]);
    else if (p[0] === "g") group = p[1];
    else if (p[0] === "f") {
      const corners = p.slice(1).map((c) => c.split("/"));
      faces.push({
        v: corners.map((c) => +c[0] - 1),
        t: corners.map((c) => (c[1] ? +c[1] - 1 : -1)),
        g: group,
      });
    }
  }
  return { pos: Float64Array.from(pos), uv: Float32Array.from(uv), faces };
}

/** Parses a MakeHuman .target file: lines of "vertexIndex dx dy dz". */
export function parseTarget(text) {
  const idx = [];
  const d = [];
  for (const line of text.split("\n")) {
    if (!line || line.startsWith("#")) continue;
    const p = line.trim().split(/\s+/);
    if (p.length < 4) continue;
    idx.push(+p[0]);
    d.push(+p[1], +p[2], +p[3]);
  }
  return { idx: Int32Array.from(idx), d: Float64Array.from(d) };
}

/** Adds weight × target to pos, in place. */
export function applyTarget(pos, target, weight) {
  for (let k = 0; k < target.idx.length; k++) {
    const i = target.idx[k] * 3;
    pos[i] += weight * target.d[k * 3];
    pos[i + 1] += weight * target.d[k * 3 + 1];
    pos[i + 2] += weight * target.d[k * 3 + 2];
  }
}

/** Dense per-vertex delta array from a target (for morph targets). */
export function targetDeltas(target, vertexCount, scale) {
  const out = new Float64Array(vertexCount * 3);
  applyTarget(out, target, scale);
  return out;
}

export const vget = (pos, i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const clamp01 = (x) => Math.min(1, Math.max(0, x));
export const smoothstep = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

/** Centroid of the vertices used by a group's faces (MakeHuman joint cubes). */
export function groupCentroid(pos, faces, group) {
  const used = new Set();
  for (const f of faces) if (f.g === group) for (const v of f.v) used.add(v);
  if (!used.size) throw new Error(`no group ${group}`);
  let c = [0, 0, 0];
  for (const v of used) c = add(c, vget(pos, v));
  return scale(c, 1 / used.size);
}

/** Vertex neighbour sets from polygon edges. */
export function neighbours(vertexCount, faces) {
  const nb = Array.from({ length: vertexCount }, () => new Set());
  for (const f of faces) {
    for (let k = 0; k < f.v.length; k++) {
      const a = f.v[k];
      const b = f.v[(k + 1) % f.v.length];
      nb[a].add(b);
      nb[b].add(a);
    }
  }
  return nb.map((s) => [...s]);
}

/** Area-weighted vertex normals. */
export function vertexNormals(pos, faces) {
  const n = new Float64Array(pos.length);
  for (const f of faces) {
    const p0 = vget(pos, f.v[0]);
    for (let k = 1; k + 1 < f.v.length; k++) {
      const c = cross(sub(vget(pos, f.v[k]), p0), sub(vget(pos, f.v[k + 1]), p0));
      for (const v of [f.v[0], f.v[k], f.v[k + 1]]) {
        n[v * 3] += c[0];
        n[v * 3 + 1] += c[1];
        n[v * 3 + 2] += c[2];
      }
    }
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
    n[i] /= l;
    n[i + 1] /= l;
    n[i + 2] /= l;
  }
  return n;
}

/** Laplacian smoothing of a per-vertex vector field, each vertex moved by its own weight (0..1). */
export function smoothField(field, nb, weight, iterations) {
  let cur = Float64Array.from(field);
  for (let it = 0; it < iterations; it++) {
    const next = Float64Array.from(cur);
    for (let i = 0; i < nb.length; i++) {
      const w = weight[i];
      if (!w || !nb[i].length) continue;
      let ax = 0, ay = 0, az = 0;
      for (const j of nb[i]) {
        ax += cur[j * 3];
        ay += cur[j * 3 + 1];
        az += cur[j * 3 + 2];
      }
      const m = 1 / nb[i].length;
      next[i * 3] += w * (ax * m - cur[i * 3]);
      next[i * 3 + 1] += w * (ay * m - cur[i * 3 + 1]);
      next[i * 3 + 2] += w * (az * m - cur[i * 3 + 2]);
    }
    cur = next;
  }
  return cur;
}

/**
 * Geometric smoothing: each vertex moves to the area-weighted mean of the vertices within radius r
 * that face the same way (normals within 60°). Unlike edge-based smoothing it ignores how densely a
 * region is meshed, so small but finely modelled detail (nipples, navel) goes as well as coarse
 * detail. Only vertices of `faces` move or count.
 */
export function ballSmooth(pos, faces, r) {
  const out = Float64Array.from(pos);
  const normals = vertexNormals(pos, faces);
  const area = new Float64Array(pos.length / 3);
  const verts = new Set();
  for (const f of faces) {
    const p0 = vget(pos, f.v[0]);
    let a = 0;
    for (let k = 1; k + 1 < f.v.length; k++) a += len(cross(sub(vget(pos, f.v[k]), p0), sub(vget(pos, f.v[k + 1]), p0))) / 2;
    for (const v of f.v) {
      area[v] += a / f.v.length;
      verts.add(v);
    }
  }
  const list = [...verts];
  const cell = (p) => p.map((x) => Math.floor(x / r)).join(",");
  const grid = new Map();
  for (const v of list) {
    const k = cell(vget(pos, v));
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(v);
  }
  for (const v of list) {
    const p = vget(pos, v);
    const n = vget(normals, v);
    const c = p.map((x) => Math.floor(x / r));
    let sum = [0, 0, 0], weight = 0;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      for (const w of grid.get(`${c[0] + dx},${c[1] + dy},${c[2] + dz}`) ?? []) {
        const q = vget(pos, w);
        if (len(sub(q, p)) > r || dot(vget(normals, w), n) < 0.5) continue;
        sum = add(sum, scale(q, area[w]));
        weight += area[w];
      }
    }
    out.set(scale(sum, 1 / weight), v * 3);
  }
  return out;
}

/** Boundary loops of a polygon set, as ordered vertex lists. */
export function boundaryLoops(faces) {
  const edges = new Map();
  for (const f of faces) {
    for (let k = 0; k < f.v.length; k++) {
      const a = f.v[k];
      const b = f.v[(k + 1) % f.v.length];
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      const e = edges.get(key);
      if (e) e.count++;
      else edges.set(key, { a, b, count: 1 });
    }
  }
  const next = new Map();
  for (const e of edges.values()) if (e.count === 1) next.set(e.a, e.b);
  const loops = [];
  const seen = new Set();
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    const loop = [];
    let v = start;
    while (v !== undefined && !seen.has(v)) {
      seen.add(v);
      loop.push(v);
      v = next.get(v);
    }
    loops.push(loop);
  }
  return loops;
}
