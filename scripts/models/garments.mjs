// Code-built garment parts, for what the CC0 clothes packs do not have: the belt, and the hood of
// the hoodie (see clothes.mjs for the fitted MakeHuman clothes). Distances are in metres.
import { add, dot, len, lerp, norm, scale, smoothstep, sub, vget } from "./mesh.mjs";

// --- Body parts -------------------------------------------------------------------------------

/**
 * Labels each body vertex with the limb it belongs to and its position t (0 at the start joint,
 * 1 at the end joint) along that limb. A vertex goes to the bone with the smallest distance relative
 * to the limb's thickness, so the side of the ribcage stays torso even where an A-pose arm is nearer.
 */
function bodyParts(body) {
  const J = body.joints;
  const bones = [
    { part: "torso", a: J.pelvis, b: J.spine1, r: 0.12 },
    { part: "torso", a: J.spine1, b: J.neck, r: 0.12 },
    { part: "neck", a: J.neck, b: J.head, r: 0.05 },
    { part: "head", a: J.head, b: J.head2, r: 0.08 },
  ];
  for (const s of ["l", "r"]) {
    const j = (n) => J[s + n];
    const handEnd = add(j("Hand"), scale(sub(j("Hand"), j("Elbow")), 0.35));
    bones.push(
      { part: "clavicle", side: s, a: j("Clavicle"), b: j("Shoulder"), r: 0.06 },
      { part: "upperArm", side: s, a: j("Shoulder"), b: j("Elbow"), r: 0.045 },
      { part: "forearm", side: s, a: j("Elbow"), b: j("Hand"), r: 0.035 },
      { part: "hand", side: s, a: j("Hand"), b: handEnd, r: 0.03 },
      { part: "thigh", side: s, a: j("Hip"), b: j("Knee"), r: 0.075 },
      { part: "shin", side: s, a: j("Knee"), b: j("Ankle"), r: 0.05 },
      { part: "foot", side: s, a: j("Ankle"), b: j("Foot2"), r: 0.04 },
    );
  }
  const n = body.pos.length / 3;
  const parts = new Array(n);
  for (let i = 0; i < n; i++) {
    const p = vget(body.pos, i);
    let best = null;
    for (const bone of bones) {
      const ab = sub(bone.b, bone.a);
      const tRaw = dot(sub(p, bone.a), ab) / dot(ab, ab);
      const t = Math.min(1, Math.max(0, tRaw));
      const d = len(sub(p, lerp(bone.a, bone.b, t))) / bone.r;
      if (!best || d < best.d) best = { d, part: bone.part, side: bone.side, t: tRaw };
    }
    parts[i] = best;
  }
  // The torso's two bones share one t from pelvis (0) to neck (1).
  for (let i = 0; i < n; i++) if (parts[i].part === "torso") {
    const y = body.pos[i * 3 + 1];
    parts[i].t = (y - J.pelvis[1]) / (J.neck[1] - J.pelvis[1]);
  }
  return parts;
}

/** What the belt reads: the body, its joints, its part labels and the belt height. */
export function garmentContext(body) {
  const used = new Set();
  for (const f of body.faces) for (const v of f.v) used.add(v);
  return { body, used, J: body.joints, parts: bodyParts(body), beltY: body.joints.pelvis[1] + 0.04 };
}

const part = (ctx, v) => ctx.parts[v];
const P = (ctx, v) => vget(ctx.body.pos, v);

/** Joins shells (and extra parts) into one mesh. */
function merge(...meshes) {
  const pos = [];
  const faces = [];
  const src = [];
  for (const m of meshes) {
    const base = src.length;
    pos.push(...m.pos);
    src.push(...m.src);
    for (const f of m.faces) faces.push({ v: f.v.map((v) => v + base), t: f.t });
  }
  return { pos, faces, src };
}

/** A closed box (buckle), with no body source vertex. */
function box(centre, half, axes) {
  const [ax, ay, az] = axes;
  const corner = (sx, sy, sz) => add(centre, add(scale(ax, sx * half[0]), add(scale(ay, sy * half[1]), scale(az, sz * half[2]))));
  const pos = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) pos.push(...corner(sx, sy, sz));
  const q = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]];
  return { pos, faces: q.map((v) => ({ v, t: [-1, -1, -1, -1] })), src: Array(8).fill(-1) };
}

/**
 * Belt: a band lofted around the waist cross-section at beltY, outside the top (spec §6 puts the
 * belt over the top), with a buckle at the front. A shell would be only a row or two of body quads
 * this narrow, so the band is built from the body's outline instead. `outset` (metres, one per
 * direction round the waist, BELT_SEGMENTS of them) widens it to clear the clothes under it.
 */
export const BELT_SEGMENTS = 64;

export function belt(ctx, outset = null) {
  const SEG = BELT_SEGMENTS, H = 0.0175, OUT = 0.016, THICK = 0.004;
  // Waist outline: the outermost torso vertex near beltY in each direction, smoothed round the loop.
  // Each direction also keeps the body vertex that set it, so the belt follows the shape keys.
  const r = new Float64Array(SEG);
  const from = new Array(SEG).fill(-1);
  for (const v of ctx.used) {
    const pt = part(ctx, v).part;
    const p = P(ctx, v);
    if ((pt !== "torso" && pt !== "thigh") || Math.abs(p[1] - ctx.beltY) > 0.012) continue;
    const a = Math.round(((Math.atan2(p[0], p[2]) / (2 * Math.PI)) * SEG + SEG) % SEG) % SEG;
    const d = Math.hypot(p[0], p[2]);
    if (d > r[a]) {
      r[a] = d;
      from[a] = v;
    }
  }
  for (let k = 0; k < SEG; k++) if (!r[k]) {
    r[k] = (r[(k + SEG - 1) % SEG] + r[(k + 1) % SEG]) / 2;
    from[k] = from[(k + SEG - 1) % SEG] >= 0 ? from[(k + SEG - 1) % SEG] : from[(k + 1) % SEG];
  }
  let rs = r;
  for (let it = 0; it < 3; it++) rs = rs.map((_, k) => (rs[(k + SEG - 1) % SEG] + 2 * rs[k] + rs[(k + 1) % SEG]) / 4);
  if (outset) rs = rs.map((x, k) => x + outset[k]);
  const pos = [];
  const src = [];
  const ring = (dr, y) => Array.from({ length: SEG }, (_, k) => {
    const a = (k / SEG) * 2 * Math.PI;
    pos.push(Math.sin(a) * (rs[k] + dr), y, Math.cos(a) * (rs[k] + dr));
    src.push(from[k]);
    return src.length - 1;
  });
  const y0 = ctx.beltY - H, y1 = ctx.beltY + H;
  const oLo = ring(OUT, y0), oHi = ring(OUT, y1), iLo = ring(OUT - THICK, y0), iHi = ring(OUT - THICK, y1);
  const faces = [];
  for (let k = 0; k < SEG; k++) {
    const k1 = (k + 1) % SEG;
    faces.push({ v: [oLo[k], oLo[k1], oHi[k1], oHi[k]], t: [-1, -1, -1, -1] }); // outside
    faces.push({ v: [oHi[k], oHi[k1], iHi[k1], iHi[k]], t: [-1, -1, -1, -1] }); // top edge
    faces.push({ v: [iLo[k1], iLo[k], oLo[k], oLo[k1]], t: [-1, -1, -1, -1] }); // bottom edge
  }
  const zFront = rs[0] + OUT;
  const buckle = box([0, ctx.beltY, zFront + 0.002], [0.025, 0.02, 0.004], [[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
  buckle.src.fill(from[0]); // the buckle moves with the front of the waist
  return merge({ pos, faces, src }, buckle);
}

/**
 * A hood lying down, for a top without one: a tube lofted along the back and sides of the top's
 * neckline (`loop`, vertex indices of `top`), thick and hanging low at the back, tapering to nothing
 * toward the front. Each cross-section is an ellipse in the plane of the outward direction and the
 * vertical. Every ring moves with its neckline vertex under the shape keys.
 */
export function hood(top, loop, neck) {
  const SEC = 12;
  const pos = [];
  const from = [];
  const rings = loop.map((i) => {
    const p = vget(top.pos, i);
    const d = norm([p[0] - neck[0], 0, p[2] - neck[2]]);
    const back = smoothstep(-0.3, 0.9, -d[2]); // 1 at the back of the neck, 0 at the front
    const t = 0.004 + 0.05 * back; // depth out from the neckline
    const h = 0.004 + 0.12 * back; // height: the hood's fabric hangs down the back
    const c = [p[0] + d[0] * t, p[1] - 0.55 * h, p[2] + d[2] * t];
    return Array.from({ length: SEC }, (_, k) => {
      const a = (k / SEC) * 2 * Math.PI;
      pos.push(c[0] + d[0] * t * Math.cos(a), c[1] + h * Math.sin(a), c[2] + d[2] * t * Math.cos(a));
      from.push(i);
      return from.length - 1;
    });
  });
  const faces = [];
  for (let j = 0; j < rings.length; j++) {
    const r0 = rings[j], r1 = rings[(j + 1) % rings.length];
    for (let k = 0; k < SEC; k++) {
      const k1 = (k + 1) % SEC;
      faces.push({ v: [r0[k], r1[k], r1[k1], r0[k1]], t: [-1, -1, -1, -1] });
    }
  }
  const keys = Object.fromEntries(Object.entries(top.keys).map(([k, d]) => {
    const out = new Float64Array(from.length * 3);
    from.forEach((i, j) => out.set(d.subarray(i * 3, i * 3 + 3), j * 3));
    return [k, out];
  }));
  return { pos: Float64Array.from(pos), faces, uv: new Float32Array(0), keys };
}
