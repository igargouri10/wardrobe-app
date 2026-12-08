// Garment meshes as shells of the body (spec §6): body faces chosen by limb and height bands,
// pushed out along the body normals, with a rim folding each open edge back to the body.
// Distances are in metres. Bands are set from MakeHuman's joint markers, so they fit both bodies.
import {
  add, ballSmooth, boundaryLoops, dot, len, lerp, neighbours, norm, scale, smoothField, smoothstep, sub, vertexNormals, vget,
} from "./mesh.mjs";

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

/** Height where the legs part: the lowest vertex on the midline between the thighs. */
function crotchY(body, used) {
  let y = Infinity;
  for (const v of used) {
    const p = vget(body.pos, v);
    if (Math.abs(p[0]) < 0.006 && p[1] > body.joints.lKnee[1] && p[1] < body.joints.pelvis[1]) y = Math.min(y, p[1]);
  }
  return y;
}

/** Body normals, lightly smoothed so offsets do not pinch at creases. Helper meshes included. */
function smoothNormals(body, pos = body.pos) {
  const faces = [...body.faces, ...body.helperFaces];
  const n = pos.length / 3;
  const smoothed = smoothField(vertexNormals(pos, faces), neighbours(n, faces), new Float64Array(n).fill(1), 4);
  for (let i = 0; i < n; i++) smoothed.set(norm(vget(smoothed, i)), i * 3);
  return smoothed;
}

/** Context every garment rule reads: joints, part labels and the derived band heights. */
export function garmentContext(body) {
  const used = new Set();
  for (const f of body.faces) for (const v of f.v) used.add(v);
  const smoothBody = ballSmooth(body.pos, body.faces, 0.025);
  const J = body.joints;
  const crotch = crotchY(body, used);
  const jeansTop = J.pelvis[1] + 0.06;
  return {
    body,
    used,
    J,
    parts: bodyParts(body),
    normals: smoothNormals(body),
    // Cloth does not follow small surface detail (nipples, navel, collarbones): tops are shelled
    // from a smoothed copy of the body.
    smoothBody,
    smoothBodyNormals: smoothNormals(body, smoothBody),
    crotch,
    jeansTop,
    beltY: jeansTop - 0.02,
    hem: Math.max(J.pelvis[1] - 0.05, crotch + 0.04),
  };
}

// --- Shell construction -----------------------------------------------------------------------

/**
 * A shell: body faces whose every vertex passes `include`, each vertex pushed out by `offset(v)`
 * from `base` (the body, or for tops a smoothed copy of it) along `normals`.
 * Open edges get a rim back to 1 mm off the body, so the garment has a visible edge thickness.
 * Returns { pos, faces, src, loops }: src maps each shell vertex to its body vertex (for UVs and shape
 * keys), and loops are the open edges as shell vertex indices.
 */
function shell(ctx, include, offset, { faces = ctx.body.faces, smooth = 16, base = ctx.body.pos, normals = ctx.normals } = {}) {
  const chosen = faces.filter((f) => f.v.every(include));
  const remap = new Map();
  const pos = [];
  const src = [];
  const nrm = (v) => vget(normals, v);
  const vert = (v, d) => {
    const p = add(vget(base, v), scale(nrm(v), d));
    pos.push(...p);
    src.push(v);
    return src.length - 1;
  };
  for (const f of chosen) for (const v of f.v) if (!remap.has(v)) remap.set(v, vert(v, offset(v)));
  const out = chosen.map((f) => ({ v: f.v.map((v) => remap.get(v)), t: f.t }));
  // Smooth the shell so it bridges small hollows (navel, cleavage, between the shoulder blades) the way
  // cloth does.
  const m = src.length;
  if (smooth) {
    const sm = smoothField(Float64Array.from(pos), neighbours(m, out), new Float64Array(m).fill(0.5), smooth);
    pos.splice(0, sm.length, ...sm);
  }
  const loops = boundaryLoops(chosen);
  // Straighten the open edges: a cut through quads leaves a saw-tooth, so smooth each loop along itself.
  for (const loop of loops) {
    const ids = loop.map((v) => remap.get(v));
    for (let it = 0; it < 12; it++) {
      const cur = ids.map((i) => vget(pos, i));
      ids.forEach((i, k) => {
        const a = cur[(k + ids.length - 1) % ids.length];
        const b = cur[(k + 1) % ids.length];
        pos.splice(i * 3, 3, ...lerp(cur[k], scale(add(a, b), 0.5), 0.5));
      });
    }
  }
  // Smoothing shrinks: push any vertex that sank back out to at least 85 % of its offset.
  for (let i = 0; i < m; i++) {
    const v = src[i];
    const n = nrm(v);
    const p = vget(pos, i);
    const d = dot(sub(p, vget(base, v)), n);
    const min = 0.85 * offset(v);
    if (d < min) pos.splice(i * 3, 3, ...add(p, scale(n, min - d)));
  }
  // Rim: each edge vertex folds back toward the body, along its normal, to 1 mm off the surface.
  const inner = new Map();
  const fold = (v) => {
    const o = vget(pos, remap.get(v));
    const n = nrm(v);
    const d = dot(sub(o, vget(base, v)), n);
    pos.push(...add(o, scale(n, 0.001 - d)));
    src.push(v);
    return src.length - 1;
  };
  for (const loop of loops) {
    for (let k = 0; k < loop.length; k++) {
      const a = loop[k];
      const b = loop[(k + 1) % loop.length];
      for (const v of [a, b]) if (!inner.has(v)) inner.set(v, fold(v));
      out.push({ v: [remap.get(b), remap.get(a), inner.get(a), inner.get(b)], t: [-1, -1, -1, -1] });
    }
  }
  return { pos, faces: out, src, loops: loops.map((l) => l.map((v) => remap.get(v))) };
}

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

// --- Rules ------------------------------------------------------------------------------------

const part = (ctx, v) => ctx.parts[v];
const P = (ctx, v) => vget(ctx.body.pos, v);

/** Crew neckline: higher at the back of the neck than at the front. */
function belowNeckline(ctx, v, frontDrop, backDrop, width = 0.085) {
  const { J } = ctx;
  const p = P(ctx, v);
  if (ctx.body.headVerts.has(v)) return false;
  if (p[1] < J.neck[1] && Math.hypot(p[0] - J.neck[0], p[2] - J.neck[2]) > width) return true; // shoulders
  const front = smoothstep(J.neck[2] - 0.03, J.neck[2] + 0.06, p[2]);
  const y = J.neck[1] - backDrop - (frontDrop - backDrop) * front;
  return p[1] < y;
}

/** Torso and arms down to `sleeve`: "short" (upper arm), "long" (to the wrist) or "none". */
function topRegion(ctx, v, { sleeve, hem, frontDrop, backDrop }) {
  const pt = part(ctx, v);
  const y = P(ctx, v)[1];
  if (y < hem) return false;
  switch (pt.part) {
    case "torso": case "clavicle": case "thigh": return belowNeckline(ctx, v, frontDrop, backDrop);
    case "neck": return belowNeckline(ctx, v, frontDrop, backDrop);
    case "upperArm": return sleeve === "short" ? pt.t < 0.45 : sleeve === "long";
    case "forearm": return sleeve === "long" && pt.t < 0.93;
    default: return false;
  }
}

/** Extra looseness toward the cuff of a sleeve. */
function sleeveFlare(ctx, v, amount) {
  const pt = part(ctx, v);
  if (pt.part === "upperArm") return amount * 0.4 * smoothstep(0.1, 1, pt.t);
  if (pt.part === "forearm") return amount * (0.4 + 0.6 * smoothstep(0, 1, pt.t));
  return 0;
}

function top(ctx, opts, extra = () => 0) {
  return shell(ctx, (v) => topRegion(ctx, v, opts), (v) => opts.offset + sleeveFlare(ctx, v, opts.flare ?? 0.006) + extra(v), { base: ctx.smoothBody, normals: ctx.smoothBodyNormals });
}

function legs(ctx, { to, offset, flare }) {
  const { J } = ctx;
  return shell(
    ctx,
    (v) => {
      const pt = part(ctx, v);
      const y = P(ctx, v)[1];
      if (y > ctx.jeansTop) return false;
      if (pt.part === "torso") return true;
      if (pt.part === "thigh") return to.part !== "thigh" || pt.t < to.t;
      if (pt.part === "shin") return to.part === "shin" && pt.t < to.t;
      return false;
    },
    (v) => {
      const y = P(ctx, v)[1];
      const hemY = to.part === "shin" ? lerp(J.lKnee, J.lAnkle, to.t)[1] : lerp(J.lHip, J.lKnee, to.t)[1];
      return offset + flare * smoothstep(J.lHip[1], hemY, y);
    },
  );
}

/** MakeHuman's skirt helper (already fitted to the hips), cut at hemY and flared toward the hem. */
function skirtFrom(ctx, hemY, offset, flare) {
  const { body } = ctx;
  const helper = body.helperFaces.filter((f) => f.g === "helper-skirt");
  // The helper stands off the waist; draw its top few centimetres in onto the body so the waistband closes.
  const verts = new Set(helper.flatMap((f) => f.v));
  const torso = [...ctx.used].filter((v) => ["torso", "thigh"].includes(ctx.parts[v].part));
  const base = Float64Array.from(body.pos);
  for (const v of verts) {
    const p = vget(body.pos, v);
    const w = smoothstep(ctx.J.lHip[1] - 0.02, ctx.J.lHip[1] + 0.06, p[1]);
    if (!w) continue;
    // Nearest body vertex at the same height, so the waistband moves in, not up or down.
    let best = null, bd = Infinity;
    for (const b of torso) {
      const q = vget(body.pos, b);
      if (Math.abs(q[1] - p[1]) > 0.012) continue;
      const d = Math.hypot(q[0] - p[0], q[2] - p[2]);
      if (d < bd) { bd = d; best = b; }
    }
    if (best === null) continue;
    const onBody = add(vget(body.pos, best), scale(vget(ctx.normals, best), 0.004));
    onBody[1] = p[1];
    base.set(lerp(p, onBody, w), v * 3);
  }
  const hipY = ctx.J.lHip[1];
  return shell(ctx, (v) => P(ctx, v)[1] > hemY, (v) => offset + flare * smoothstep(hipY, hemY, P(ctx, v)[1]), { faces: helper, base });
}

/**
 * Shoes: a shell of the foot up to the ankle (or up the shin for a boot), cut across the ball of
 * the foot. Toes are not shelled: each foot gets a lofted toe box from that cut to a rounded tip,
 * flat underneath.
 */
function shoe(ctx, { top, offset }) {
  const { J } = ctx;
  const cutZ = Math.max(J.lFoot1[2], J.rFoot1[2]) - 0.025;
  // The collar: `top` above the ankle at the heel, rising 3 cm toward the instep.
  const inShoe = (v) => {
    const p = P(ctx, v);
    const pt = part(ctx, v).part;
    if (p[2] > cutZ || (pt !== "foot" && pt !== "shin")) return false;
    return p[1] < J.lAnkle[1] + top + 0.03 * smoothstep(J.lAnkle[2], cutZ, p[2]);
  };
  const s = shell(ctx, inShoe, (v) => (vget(ctx.normals, v)[1] < -0.5 ? 0.003 : offset));
  const pos = [...s.pos];
  const src = [...s.src];
  const faces = [...s.faces];
  // The toe cuts are the open edges that reach down to the sole; the others are the ankle openings.
  const lowY = (l) => l.reduce((m, i) => Math.min(m, pos[i * 3 + 1]), Infinity);
  for (const ring of s.loops.filter((l) => lowY(l) < J.lAnkle[1] / 2)) {
    let c = [0, 0, 0];
    for (const i of ring) c = add(c, vget(pos, i));
    c = scale(c, 1 / ring.length);
    let sole = Infinity;
    for (const i of ring) sole = Math.min(sole, pos[i * 3 + 1]);
    // Toe tip: the furthest-forward body vertex of this foot, plus the shoe's offset.
    let tipZ = -Infinity;
    for (const v of ctx.used) {
      const p = P(ctx, v);
      if (part(ctx, v).part === "foot" && Math.sign(p[0]) === Math.sign(c[0])) tipZ = Math.max(tipZ, p[2]);
    }
    const reach = tipZ + offset + 0.004 - c[2];
    const ROWS = 8;
    let prev = ring;
    for (let row = 1; row <= ROWS; row++) {
      const t = row / (ROWS + 1);
      const shrink = Math.sqrt(1 - t * t); // a rounded (elliptical) tip
      const cur = ring.map((i) => {
        const p = vget(pos, i);
        const x = c[0] + (p[0] - c[0]) * 1.14 * (0.55 + 0.45 * shrink);
        const y = sole + (p[1] - sole) * (0.45 + 0.55 * shrink);
        pos.push(x, y, p[2] + reach * t);
        src.push(s.src[i]);
        return src.length - 1;
      });
      for (let k = 0; k < ring.length; k++) {
        const k1 = (k + 1) % ring.length;
        faces.push({ v: [prev[k1], prev[k], cur[k], cur[k1]], t: [-1, -1, -1, -1] });
      }
      prev = cur;
    }
    let tip = [0, 0, 0];
    for (const i of prev) tip = add(tip, vget(pos, i));
    tip = scale(tip, 1 / prev.length);
    tip[2] = c[2] + reach;
    pos.push(...tip);
    src.push(s.src[ring[0]]);
    const ti = src.length - 1;
    for (let k = 0; k < ring.length; k++) faces.push({ v: [prev[(k + 1) % ring.length], prev[k], ti], t: [-1, -1, -1] });
  }
  return { pos, faces, src, loops: s.loops };
}

function cap(ctx) {
  const { body } = ctx;
  let lo = Infinity, hi = -Infinity, zf = -Infinity, zb = Infinity;
  for (const v of body.headVerts) {
    const p = P(ctx, v);
    lo = Math.min(lo, p[1]);
    hi = Math.max(hi, p[1]);
    zf = Math.max(zf, p[2]);
    zb = Math.min(zb, p[2]);
  }
  const h = hi - lo;
  const lineY = (z) => lerp([0, hi - 0.42 * h, 0], [0, hi - 0.58 * h, 0], smoothstep(zf, zb, z))[1];
  const crown = shell(ctx, (v) => body.headVerts.has(v) && P(ctx, v)[1] > lineY(P(ctx, v)[2]), () => 0.006);
  // Brim: from the front half of the crown's lower edge, out and slightly down.
  const loop = crown.loops[0];
  const centre = [0, lineY(0), (zf + zb) / 2];
  const pos = [...crown.pos];
  const src = [...crown.src];
  const faces = [...crown.faces];
  const outer = loop.map((i) => {
    const p = vget(crown.pos, i);
    const d = norm([p[0] - centre[0], 0, p[2] - centre[2]]);
    const front = Math.max(0, d[2]);
    const reach = 0.07 * Math.pow(front, 1.5);
    pos.push(p[0] + d[0] * reach, p[1] - 0.012 * front, p[2] + d[2] * reach);
    src.push(-1);
    return src.length - 1;
  });
  // The underside: the same strip 3 mm lower, facing down, with its own vertices so the two sides
  // keep separate normals; plus the brim's front edge.
  const below = (ids) => ids.map((i) => {
    const p = vget(pos, i);
    pos.push(p[0], p[1] - 0.003, p[2]);
    src.push(src[i]);
    return src.length - 1;
  });
  const loopB = below(loop);
  const outerB = below(outer);
  for (let k = 0; k < loop.length; k++) {
    const k1 = (k + 1) % loop.length;
    const a = vget(pos, outer[k]), b = vget(pos, loop[k]);
    if (len(sub(a, b)) < 0.003) continue; // no brim at the back
    faces.push({ v: [loop[k1], loop[k], outer[k], outer[k1]], t: [-1, -1, -1, -1] });
    faces.push({ v: [outerB[k1], outerB[k], loopB[k], loopB[k1]], t: [-1, -1, -1, -1] });
    faces.push({ v: [outer[k1], outer[k], outerB[k], outerB[k1]], t: [-1, -1, -1, -1] });
  }
  return { pos, faces, src };
}

/**
 * Belt: a band lofted around the waist cross-section at beltY, outside the top (spec §6 puts the
 * belt over the top), with a buckle at the front. A shell would be only a row or two of body quads
 * this narrow, so the band is built from the body's outline instead.
 */
function belt(ctx) {
  const SEG = 64, H = 0.0175, OUT = 0.016, THICK = 0.004;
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
 * A hood lying down: a tube lofted along the back and sides of the hoodie's neckline, thick and
 * hanging low at the back, tapering to nothing toward the front. Each cross-section is an ellipse in
 * the plane of the outward direction and the vertical.
 */
function hood(ctx, top) {
  const { J } = ctx;
  const meanY = (l) => l.reduce((m, i) => m + top.pos[i * 3 + 1], 0) / l.length;
  const neckline = top.loops.reduce((a, b) => (meanY(a) > meanY(b) ? a : b));
  const SEC = 12;
  const pos = [];
  const src = [];
  const rings = neckline.map((i) => {
    const p = vget(top.pos, i);
    const d = norm([p[0] - J.neck[0], 0, p[2] - J.neck[2]]);
    const back = smoothstep(-0.3, 0.9, -d[2]); // 1 at the back of the neck, 0 at the front
    const t = 0.004 + 0.05 * back; // depth out from the neckline
    const h = 0.004 + 0.12 * back; // height: the hood's fabric hangs down the back
    const c = [p[0] + d[0] * t, p[1] - 0.55 * h, p[2] + d[2] * t];
    return Array.from({ length: SEC }, (_, k) => {
      const a = (k / SEC) * 2 * Math.PI;
      pos.push(c[0] + d[0] * t * Math.cos(a), c[1] + h * Math.sin(a), c[2] + d[2] * t * Math.cos(a));
      src.push(top.src[i]);
      return src.length - 1;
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
  return { pos, faces, src };
}

/** Every garment, as a function of the body context. */
export const GARMENTS = {
  tee: (c) => top(c, { sleeve: "short", hem: c.hem, frontDrop: 0.075, backDrop: 0.005, offset: 0.007 }),
  shirt: (c) => {
    // A stand collar: the neck band above a crew neckline, cut higher and pushed out further.
    const collar = (v) => (belowNeckline(c, v, 0.06, -0.01) ? 0 : 1);
    return top(c, { sleeve: "long", hem: c.hem - 0.02, frontDrop: 0.025, backDrop: -0.045, offset: 0.008 }, (v) => 0.004 * collar(v));
  },
  sweater: (c) => top(c, { sleeve: "long", hem: c.hem - 0.01, frontDrop: 0.045, backDrop: -0.005, offset: 0.011 }, (v) => {
    const pt = part(c, v);
    const y = P(c, v)[1];
    const rib = pt.part === "forearm" ? smoothstep(0.78, 0.86, pt.t) : smoothstep(c.hem + 0.05, c.hem + 0.03, y);
    return -0.004 * rib; // ribbed cuffs and hem sit closer
  }),
  hoodie: (c) => {
    const pouchTop = c.hem + 0.17;
    const body = top(c, { sleeve: "long", hem: c.hem - 0.01, frontDrop: 0.03, backDrop: -0.04, offset: 0.013 }, (v) => {
      const p = P(c, v);
      return p[2] > 0 && Math.abs(p[0]) < 0.1 && p[1] > c.hem + 0.03 && p[1] < pouchTop ? 0.006 : 0; // front pouch
    });
    return merge(body, hood(c, body));
  },
  jacket: (c) => {
    const { J } = c;
    const vBottom = J.spine1[1] - 0.1;
    const neckY = J.neck[1] - 0.05;
    return shell(c, (v) => {
      const p = P(c, v);
      if (!topRegion(c, v, { sleeve: "long", hem: c.crotch + 0.03, frontDrop: 0.03, backDrop: -0.025 })) return false;
      // Open front: a narrow gap from the hem up to mid-chest, widening into a V between the lapels.
      if (p[2] > 0.02) {
        const half = 0.012 + 0.063 * smoothstep(vBottom, neckY, p[1]);
        if (Math.abs(p[0]) < half) return false;
      }
      return true;
    }, (v) => 0.016 + sleeveFlare(c, v, 0.008));
  },
  jeans: (c) => legs(c, { to: { part: "shin", t: 0.95 }, offset: 0.004, flare: 0.006 }),
  shorts: (c) => legs(c, { to: { part: "thigh", t: 0.72 }, offset: 0.006, flare: 0.012 }),
  skirt: (c) => skirtFrom(c, c.J.lKnee[1] + 0.07, 0.006, 0.02),
  dress: (c) => {
    const { J } = c;
    const skirt = skirtFrom(c, lerp(J.lKnee, J.lAnkle, 0.4)[1], 0.008, 0.04);
    // The bodice runs down inside the skirt's waistband, below its lowest point.
    const meanY = (l) => l.reduce((m, i) => m + skirt.pos[i * 3 + 1], 0) / l.length;
    const band = skirt.loops.reduce((a, b) => (meanY(a) > meanY(b) ? a : b));
    const waist = band.reduce((m, i) => Math.min(m, skirt.pos[i * 3 + 1]), Infinity);
    const bodice = top(c, { sleeve: "none", hem: waist - 0.05, frontDrop: 0.1, backDrop: 0.03, offset: 0.006 });
    return merge(bodice, skirt);
  },
  sneaker: (c) => shoe(c, { top: 0.01, offset: 0.009 }),
  boot: (c) => shoe(c, { top: 0.15, offset: 0.011 }),
  loafer: (c) => shoe(c, { top: -0.025, offset: 0.006 }),
  cap,
  belt,
};

