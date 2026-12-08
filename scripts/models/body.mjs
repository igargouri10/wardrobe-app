// Builds the two mannequin bodies from the MakeHuman hm08 base mesh and its CC0 macro targets,
// the way MakeHuman's own macro sliders do: gender 0 or 1, age 25 ("young" weight 1),
// average muscle and weight, and the three ethnic targets at 1/3 each.
import {
  applyTarget, ballSmooth, boundaryLoops, groupCentroid, lerp, parseObj, parseTarget, scale, smoothstep, sub, targetDeltas,
  vget,
} from "./mesh.mjs";
import { source } from "./sources.mjs";

const DM_TO_M = 0.1; // MakeHuman units are decimetres

export const SHAPE_KEYS = ["bust-incr", "bust-decr", "waist-incr", "waist-decr", "hips-incr", "hips-decr"];

const JOINTS = {
  head: "joint-head", head2: "joint-head-2", neck: "joint-neck", jaw: "joint-jaw", pelvis: "joint-pelvis",
  lEye: "joint-l-eye", rEye: "joint-r-eye", mouth: "joint-mouth",
  lClavicle: "joint-l-clavicle", rClavicle: "joint-r-clavicle",
  lShoulder: "joint-l-shoulder", rShoulder: "joint-r-shoulder",
  lElbow: "joint-l-elbow", rElbow: "joint-r-elbow", lHand: "joint-l-hand", rHand: "joint-r-hand",
  lHip: "joint-l-upper-leg", rHip: "joint-r-upper-leg", lKnee: "joint-l-knee", rKnee: "joint-r-knee",
  lAnkle: "joint-l-ankle", rAnkle: "joint-r-ankle", lFoot1: "joint-l-foot-1", rFoot1: "joint-r-foot-1",
  lFoot2: "joint-l-foot-2", rFoot2: "joint-r-foot-2", spine1: "joint-spine-1", spine3: "joint-spine-3",
};

export async function loadBase() {
  const obj = parseObj(await source("3dobjs/base.obj"));
  const targets = {};
  for (const sex of ["female", "male"]) {
    targets[sex] = [];
    for (const eth of ["caucasian", "african", "asian"]) {
      targets[sex].push(parseTarget(await source(`targets/macrodetails/${eth}-${sex}-young.target`)));
    }
    targets[sex].push(parseTarget(await source(`targets/macrodetails/universal-${sex}-young-averagemuscle-averageweight.target`)));
  }
  const keys = {};
  for (const k of SHAPE_KEYS) {
    const [m, dir] = k.split("-");
    keys[k] = parseTarget(await source(`targets/measure/measure-${m}-circ-${dir}.target`));
  }
  return { obj, targets, keys };
}

/**
 * Replaces the modelled head with a smooth egg head, the usual shop-mannequin look: no eyes, nose,
 * mouth or ears. The body is cut across the neck below the chin, and the egg is lofted from that
 * neck ring. The egg's size and centre come from the original head, so proportions are kept.
 * Smoothing the modelled face (fairing) was tried first; the mouth and eye-socket cavities left
 * folds that smoothing could not remove.
 */
function eggHead(pos, faces, joints) {
  const cutY = joints.neck[1] + 0.3 * (joints.jaw[1] - joints.neck[1]);
  const isAbove = (v) => pos[v * 3 + 1] > cutY;
  const all = faces.filter((f) => f.g === "body");
  // Original head extent, from the vertices above the cut.
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const f of all) for (const v of f.v) if (isAbove(v)) for (let k = 0; k < 3; k++) {
    lo[k] = Math.min(lo[k], pos[v * 3 + k]);
    hi[k] = Math.max(hi[k], pos[v * 3 + k]);
  }
  const kept = all.filter((f) => !f.v.some(isAbove));
  const loops = boundaryLoops(kept);
  if (loops.length !== 1) throw new Error(`neck cut gave ${loops.length} loops`);
  const ring = loops[0];

  const out = [...pos];
  for (const v of ring) out[v * 3 + 1] = cutY; // flatten the jagged cut
  const r = [(hi[0] - lo[0]) / 2 * 0.92, (hi[1] - cutY) / 2 * 1.04, (hi[2] - lo[2]) / 2 * 0.92];
  const c = [joints.head[0], hi[1] - r[1], (hi[2] + lo[2]) / 2 + 0.03];
  // The egg: narrower toward the chin, fuller at the crown.
  const egg = (theta, phi) => {
    const y = Math.cos(phi);
    const taper = 0.86 + 0.14 * (y + 1) / 2;
    return [c[0] + r[0] * taper * Math.sin(phi) * Math.sin(theta), c[1] + r[1] * y, c[2] + r[2] * taper * Math.sin(phi) * Math.cos(theta)];
  };
  const ROWS = 28;
  const PHI0 = (150 * Math.PI) / 180; // where the egg meets the neck, from the crown
  const added = [];
  const push = (p) => {
    const id = out.length / 3;
    out.push(p[0], p[1], p[2]);
    added.push(id);
    return id;
  };
  const neckC = [0, 0];
  for (const v of ring) {
    neckC[0] += pos[v * 3] / ring.length;
    neckC[1] += pos[v * 3 + 2] / ring.length;
  }
  let prev = ring;
  const newFaces = [];
  for (let row = 1; row < ROWS; row++) {
    const s = row / ROWS;
    const phi = PHI0 * (1 - s);
    const blend = smoothstep(0, 0.3, s);
    const cur = ring.map((v) => {
      const p = vget(out, v);
      const theta = Math.atan2(p[0] - neckC[0], p[2] - neckC[1]);
      const e = egg(theta, phi);
      // Below the blend the surface is the neck rising straight up; above it, the egg.
      const neck = [p[0], cutY + (c[1] + r[1] * Math.cos(PHI0) - cutY) * Math.min(1, s / 0.3) + 0.0, p[2]];
      return push([neck[0] + (e[0] - neck[0]) * blend, neck[1] + (e[1] - neck[1]) * blend, neck[2] + (e[2] - neck[2]) * blend]);
    });
    for (let k = 0; k < ring.length; k++) {
      const k1 = (k + 1) % ring.length;
      newFaces.push({ v: [prev[k1], prev[k], cur[k], cur[k1]], t: [-1, -1, -1, -1], g: "head" });
    }
    prev = cur;
  }
  const top = push(egg(0, 0));
  for (let k = 0; k < ring.length; k++) newFaces.push({ v: [prev[(k + 1) % ring.length], prev[k], top], t: [-1, -1, -1], g: "head" });
  // A loop runs with its faces' winding, so new faces cross each loop edge the other way.
  // Maps a point of the original head onto the egg (the original head's box onto the egg's), so
  // clothes bound to head vertices (hats) sit on the egg. Fades in above the neck cut.
  const box = [(hi[0] + lo[0]) / 2, (hi[1] + cutY) / 2, (hi[2] + lo[2]) / 2];
  const half = [(hi[0] - lo[0]) / 2, (hi[1] - cutY) / 2, (hi[2] - lo[2]) / 2];
  const toEgg = (p) => {
    const w = smoothstep(cutY, cutY + 0.25 * (hi[1] - cutY), p[1]);
    return p.map((x, k) => x + (c[k] + ((x - box[k]) / half[k]) * r[k] - x) * w);
  };
  return { pos: Float64Array.from(out), faces: [...kept, ...newFaces], added, toEgg };
}

/**
 * A shop mannequin has no nipples or navel: smooth the front of the torso (radius 2.5 cm), fading
 * out toward the arms, neck and hips. In place, in metres.
 */
function smoothFront(pos, faces, J) {
  const used = new Set(faces.flatMap((f) => f.v));
  const smoothed = ballSmooth(pos, faces, 0.025);
  for (const v of used) {
    const p = vget(pos, v);
    const w = smoothstep(0, 0.03, p[2] - J.spine1[2])
      * (1 - smoothstep(0.1, 0.15, Math.abs(p[0])))
      * smoothstep(J.pelvis[1], J.pelvis[1] + 0.06, p[1])
      * (1 - smoothstep(J.neck[1] - 0.12, J.neck[1] - 0.06, p[1]));
    if (w > 0) pos.set(lerp(p, vget(smoothed, v), w), v * 3);
  }
}

export function buildBody(base, sex) {
  const pos = Float64Array.from(base.obj.pos);
  // The universal "average" target is empty for a young adult; the ethnic targets carry the shape.
  for (const t of base.targets[sex]) applyTarget(pos, t, 1 / 3);
  const joints = {};
  for (const [k, g] of Object.entries(JOINTS)) joints[k] = groupCentroid(pos, base.obj.faces, g);
  const head = eggHead(pos, base.obj.faces, joints);

  // Metres, feet on y = 0, centred on the pelvis in x and z.
  let minY = Infinity, maxY = -Infinity;
  for (const f of head.faces) for (const v of f.v) {
    minY = Math.min(minY, head.pos[v * 3 + 1]);
    maxY = Math.max(maxY, head.pos[v * 3 + 1]);
  }
  const origin = [joints.pelvis[0], minY, joints.pelvis[2]];
  const toM = (p) => scale(sub(p, origin), DM_TO_M);
  const out = new Float64Array(head.pos.length);
  for (let i = 0; i < out.length / 3; i++) out.set(toM(vget(head.pos, i)), i * 3);

  const jm = Object.fromEntries(Object.entries(joints).map(([k, p]) => [k, toM(p)]));
  smoothFront(out, head.faces, jm);
  // Positions clothes are fitted to: the body as built, with the original head's vertices (which
  // hats are bound to, helpers included) mapped onto the egg head.
  const fitPos = Float64Array.from(out);
  for (let i = 0; i < pos.length / 3; i++) {
    const p = vget(pos, i);
    const e = head.toEgg(p);
    if (e[1] !== p[1] || e[0] !== p[0] || e[2] !== p[2]) fitPos.set(toM(e), i * 3);
  }

  const keys = {};
  for (const k of SHAPE_KEYS) keys[k] = targetDeltas(base.keys[k], out.length / 3, DM_TO_M);
  return {
    sex,
    pos: out, // every base-mesh vertex (helpers included), then the egg-head vertices
    fitPos,
    faces: head.faces, // the visible body: body group without the modelled head, plus the egg head
    helperFaces: base.obj.faces.filter((f) => f.g.startsWith("helper-")),
    headVerts: new Set(head.added),
    uv: base.obj.uv,
    joints: jm,
    heightM: (maxY - minY) * DM_TO_M,
    keys,
  };
}
