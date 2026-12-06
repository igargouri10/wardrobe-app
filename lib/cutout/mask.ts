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

/** Up to 4 prompt points: the solid pixel nearest each bbox quadrant centre. */
export function pickPoints(alpha: Uint8Array, w: number, h: number): Point[] {
  const b = bounds(alpha, w, h, SOLID);
  if (!b) return [];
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
        if (alpha[y * w + x] <= SOLID) continue;
        const d = (x - tx) ** 2 + (y - ty) ** 2;
        if (d < bestD) {
          bestD = d;
          best = y * w + x;
        }
      }
    }
    const p: Point = [best % w, Math.floor(best / w)];
    if (!points.some(([px, py]) => px === p[0] && py === p[1])) points.push(p);
  }
  return points;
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
