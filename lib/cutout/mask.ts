export type Point = [number, number];

const SOLID = 200;

function bounds(
  mask: Uint8Array,
  w: number,
  h: number,
  min: number,
): { x0: number; y0: number; x1: number; y1: number } | null {
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (mask[y * w + x] > min) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
}

/** The solid pixel nearest each bbox quadrant centre, among pixels where `ok(i)` holds. */
function quadrantPoints(
  b: { x0: number; y0: number; x1: number; y1: number },
  w: number,
  ok: (i: number) => boolean,
): Point[] {
  const bw = b.x1 - b.x0;
  const bh = b.y1 - b.y0;
  const targets: Point[] = [];
  for (const fy of [0.25, 0.75]) {
    for (const fx of [0.3, 0.7]) {
      targets.push([b.x0 + fx * bw, b.y0 + fy * bh]);
    }
  }
  const points: Point[] = [];
  for (const [tx, ty] of targets) {
    let best = -1;
    let bestD = Infinity;
    for (let y = b.y0; y <= b.y1; y++) {
      for (let x = b.x0; x <= b.x1; x++) {
        if (!ok(y * w + x)) continue;
        const d = (x - tx) ** 2 + (y - ty) ** 2;
        if (d < bestD) {
          bestD = d;
          best = y * w + x;
        }
      }
    }
    if (best < 0) continue;
    const p: Point = [best % w, Math.floor(best / w)];
    if (!points.some(([px, py]) => px === p[0] && py === p[1])) points.push(p);
  }
  return points;
}

/** Up to 4 prompt points: the solid pixel nearest each bbox quadrant centre. */
export function pickPoints(alpha: Uint8Array, w: number, h: number): Point[] {
  const b = bounds(alpha, w, h, SOLID);
  if (!b) return [];
  return quadrantPoints(b, w, (i) => alpha[i] > SOLID);
}

function redmean(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  const rm = (r1 + r2) / 2;
  return Math.sqrt(((2 + rm / 256) * (r1 - r2) ** 2 + 4 * (g1 - g2) ** 2 + (2 + (255 - rm) / 256) * (b1 - b2) ** 2) / 3);
}

// Brightness (r+g+b) below which hue is noise: there pixels compare by plain distance instead.
const DARK_LOW = 60;
const DARK_HIGH = 120;

/**
 * Color distance that ignores lighting: both colors are scaled to the same brightness first, so a
 * shadowed and a sunlit patch of the same white sheet count as the same color. Near-black colors
 * have no reliable hue, so between DARK_HIGH and DARK_LOW brightness this blends into the plain
 * (unscaled) distance. "Redmean" weighting, RGB scale (0-~255).
 */
export function colorDistance(r: number, g: number, b: number, bg: [number, number, number]): number {
  const s1 = r + g + b;
  const s2 = bg[0] + bg[1] + bg[2];
  const plain = redmean(r, g, b, bg[0], bg[1], bg[2]);
  const lit = Math.min(1, Math.max(0, (Math.min(s1, s2) - DARK_LOW) / (DARK_HIGH - DARK_LOW)));
  if (lit === 0) return plain;
  const k1 = 384 / s1, k2 = 384 / s2;
  const chroma = redmean(r * k1, g * k1, b * k1, bg[0] * k2, bg[1] * k2, bg[2] * k2);
  return lit * chroma + (1 - lit) * plain;
}

/** Background color: per-channel median of a `ring`-px border of an RGBA image. */
export function backgroundColor(px: Uint8ClampedArray, w: number, h: number, ring = 4): [number, number, number] {
  const ch: number[][] = [[], [], []];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x >= ring && x < w - ring && y >= ring && y < h - ring) continue;
      const i = (y * w + x) * 4;
      ch[0].push(px[i]);
      ch[1].push(px[i + 1]);
      ch[2].push(px[i + 2]);
    }
  }
  return ch.map((c) => {
    if (!c.length) return 0;
    c.sort((a, b) => a - b);
    return c[c.length >> 1];
  }) as [number, number, number];
}

/** Pixel classes from `garmentPixels`. */
export const GARMENT = 1;
export const BACKGROUND_LIKE = 2;

/**
 * Splits the solid pixels of `alpha` into garment-like (color more than `t` from the background) and
 * background-like (bed or floor that ormbg wrongly kept). Other pixels are 0.
 */
export function garmentPixels(
  alpha: Uint8Array,
  px: Uint8ClampedArray,
  w: number,
  h: number,
  bg: [number, number, number],
  t: number,
): Uint8Array {
  const cls = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (alpha[i] <= SOLID) continue;
    cls[i] = colorDistance(px[i * 4], px[i * 4 + 1], px[i * 4 + 2], bg) > t ? GARMENT : BACKGROUND_LIKE;
  }
  return cls;
}

/**
 * SAM prompts that keep off the background (ruling R8).
 * Positives: the quadrant rule over the bbox of the garment-like pixels, among those pixels.
 * Negatives (up to `negatives`): background-like pixels nearest the bbox centre, e.g. the gap
 * between trouser legs. `guided` is false when color can't separate garment from background (fewer
 * than `minShare` of the solid pixels are garment-like, or fewer than 2 positives): then the points
 * are `pickPoints`' alpha-only ones.
 */
export function pickPrompts(
  alpha: Uint8Array,
  px: Uint8ClampedArray,
  w: number,
  h: number,
  bg: [number, number, number],
  t: number,
  negatives = 2,
  minShare = 0.2,
): { points: Point[]; labels: (0 | 1)[]; guided: boolean } {
  const b = bounds(alpha, w, h, SOLID);
  if (!b) return { points: [], labels: [], guided: false };
  const fallback = () => {
    const points = quadrantPoints(b, w, (i) => alpha[i] > SOLID);
    return { points, labels: points.map(() => 1 as const), guided: false };
  };
  const cls = garmentPixels(alpha, px, w, h, bg, t);
  let solid = 0;
  let garment = 0;
  for (let i = 0; i < cls.length; i++) {
    if (cls[i]) solid++;
    if (cls[i] === GARMENT) garment++;
  }
  if (garment < minShare * solid) return fallback();
  const isGarment = (i: number) => cls[i] === GARMENT;
  const pos = quadrantPoints(bounds(cls.map((c) => (c === GARMENT ? 1 : 0)), w, h, 0)!, w, isGarment);
  if (pos.length < 2) return fallback();
  const cx = (b.x0 + b.x1) / 2;
  const cy = (b.y0 + b.y1) / 2;
  const minGap = 0.1 * Math.min(b.x1 - b.x0, b.y1 - b.y0);
  const cand: [number, number, number][] = [];
  if (negatives > 0) {
    for (let y = b.y0; y <= b.y1; y++) {
      for (let x = b.x0; x <= b.x1; x++) {
        if (cls[y * w + x] === BACKGROUND_LIKE) cand.push([(x - cx) ** 2 + (y - cy) ** 2, x, y]);
      }
    }
    cand.sort((p, q) => p[0] - q[0]);
  }
  const neg: Point[] = [];
  for (const [, x, y] of cand) {
    if (neg.length >= negatives) break;
    if (neg.every(([nx, ny]) => Math.hypot(nx - x, ny - y) >= minGap)) neg.push([x, y]);
  }
  return {
    points: [...pos, ...neg],
    labels: [...pos.map(() => 1 as const), ...neg.map(() => 0 as const)],
    guided: true,
  };
}

/**
 * Index of the candidate SAM mask that best agrees with the colors: garment-like pixels it keeps
 * minus background-like pixels it keeps (counting only where alpha > `threshold`, as `combine` does).
 */
export function pickMask(masks: Uint8Array[], alpha: Uint8Array, cls: Uint8Array, threshold = 100): number {
  let best = 0;
  let bestScore = -Infinity;
  masks.forEach((m, k) => {
    let score = 0;
    for (let i = 0; i < m.length; i++) {
      if (!m[i] || alpha[i] <= threshold) continue;
      if (cls[i] === GARMENT) score++;
      else if (cls[i] === BACKGROUND_LIKE) score--;
    }
    if (score > bestScore) {
      bestScore = score;
      best = k;
    }
  });
  return best;
}

/** Pixels where SAM says 1 and alpha exceeds the threshold. Returns a new mask. */
export function combine(
  sam: Uint8Array,
  alpha: Uint8Array,
  threshold = 100,
): Uint8Array {
  const out = new Uint8Array(sam.length);
  for (let i = 0; i < sam.length; i++) {
    out[i] = sam[i] && alpha[i] > threshold ? 1 : 0;
  }
  return out;
}

/** Drop 4-connected components smaller than ratio x the largest. Returns a new mask. */
export function keepLargePieces(
  mask: Uint8Array,
  w: number,
  h: number,
  ratio = 0.25,
): { mask: Uint8Array; pieces: number } {
  const labels = new Int32Array(mask.length); // 0 = unlabelled
  const sizes: number[] = [0];
  const stack: number[] = [];
  const visit = (n: number, label: number): void => {
    if (mask[n] && !labels[n]) {
      labels[n] = label;
      stack.push(n);
    }
  };
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || labels[start]) continue;
    const label = sizes.length;
    let size = 0;
    labels[start] = label;
    stack.push(start);
    while (stack.length) {
      const i = stack.pop() as number;
      size++;
      const x = i % w;
      const y = (i - x) / w;
      if (x > 0) visit(i - 1, label);
      if (x < w - 1) visit(i + 1, label);
      if (y > 0) visit(i - w, label);
      if (y < h - 1) visit(i + w, label);
    }
    sizes.push(size);
  }
  const out = new Uint8Array(mask.length);
  let largest = 0;
  for (let k = 1; k < sizes.length; k++) if (sizes[k] > largest) largest = sizes[k];
  if (largest === 0) return { mask: out, pieces: 0 };
  let pieces = 0;
  for (let k = 1; k < sizes.length; k++) if (sizes[k] >= ratio * largest) pieces++;
  for (let i = 0; i < mask.length; i++) {
    const l = labels[i];
    if (l && sizes[l] >= ratio * largest) out[i] = 1;
  }
  return { mask: out, pieces };
}

/** Padded bbox of the mask; pad is a fraction of the longer bbox side. Null if empty. */
export function cropBox(
  mask: Uint8Array,
  w: number,
  h: number,
  pad = 0.04,
): { x: number; y: number; w: number; h: number } | null {
  const b = bounds(mask, w, h, 0);
  if (!b) return null;
  const p = Math.round(Math.max(b.x1 - b.x0 + 1, b.y1 - b.y0 + 1) * pad);
  const x0 = Math.max(0, b.x0 - p);
  const y0 = Math.max(0, b.y0 - p);
  const x1 = Math.min(w - 1, b.x1 + p);
  const y1 = Math.min(h - 1, b.y1 + p);
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** A touch-up tap: x and y are fractions (0-1) of the whole photo. */
export type Tap = { x: number; y: number; positive: boolean };

/**
 * Prompts for a touch-up: the point set that produced the cut the user is looking at, then the taps
 * (converted to pixels, label 1 for "garment", 0 for "background").
 */
export function touchUpPrompts(
  base: { points: Point[]; labels: (0 | 1)[] },
  taps: Tap[],
  w: number,
  h: number,
): { points: Point[]; labels: (0 | 1)[] } {
  const tapPoints = taps.map((t): Point => [Math.round(t.x * (w - 1)), Math.round(t.y * (h - 1))]);
  return {
    points: [...base.points, ...tapPoints],
    labels: [...base.labels, ...taps.map((t) => (t.positive ? (1 as const) : (0 as const)))],
  };
}

/**
 * Which SAM proposal to show after a touch-up. Only proposals that honour every tap qualify (keep
 * each positive tap, drop each negative one); if none do, all qualify. Among them: the `pickMask`
 * winner when color guided the first cut (`cls` given), so a tap can't bring the bed back; otherwise
 * the best IoU score, as in the first cut.
 */
export function chooseProposal(
  masks: Uint8Array[],
  scores: ArrayLike<number>,
  alpha: Uint8Array,
  cls: Uint8Array | null,
  positives: Point[],
  negatives: Point[],
  w: number,
): number {
  const honours = (m: Uint8Array) =>
    positives.every(([x, y]) => m[y * w + x] === 1) && negatives.every(([x, y]) => m[y * w + x] !== 1);
  let pool = masks.map((_, k) => k).filter((k) => honours(masks[k]));
  if (!pool.length) pool = masks.map((_, k) => k);
  if (cls) return pool[pickMask(pool.map((k) => masks[k]), alpha, cls)];
  return pool.reduce((best, k) => (scores[k] > scores[best] ? k : best), pool[0]);
}
