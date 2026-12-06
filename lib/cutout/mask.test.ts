import { describe, expect, it } from "vitest";
import { backgroundColor, combine, cropBox, keepLargePieces, pickMask, pickPoints, pickPrompts } from "./mask";

const W = 20;
const H = 20;

function blank(): Uint8Array {
  return new Uint8Array(W * H);
}

function fillRect(
  m: Uint8Array,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  v = 1,
): void {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) m[y * W + x] = v;
}

describe("pickPoints", () => {
  it("returns [] for an empty mask", () => {
    expect(pickPoints(blank(), W, H)).toEqual([]);
  });

  it("puts 4 points inside a filled square", () => {
    const a = blank();
    fillRect(a, 4, 4, 15, 15, 255);
    const pts = pickPoints(a, W, H);
    expect(pts.length).toBe(4);
    for (const [x, y] of pts) expect(a[y * W + x]).toBeGreaterThan(200);
  });

  it("avoids the hole between trouser legs", () => {
    const a = blank();
    // narrow legs joined by a 2px bridge: quadrant targets (x 6.5/13.5) fall in the gap
    fillRect(a, 2, 2, 17, 3, 255);
    fillRect(a, 2, 4, 4, 17, 255);
    fillRect(a, 15, 4, 17, 17, 255);
    const pts = pickPoints(a, W, H);
    expect(pts.length).toBe(4);
    for (const [x, y] of pts) expect(a[y * W + x]).toBeGreaterThan(200);
  });
});

describe("combine", () => {
  it("keeps only pixels both masks agree on", () => {
    const sam = Uint8Array.from([1, 1, 0, 0]);
    const alpha = Uint8Array.from([255, 50, 255, 0]);
    const samCopy = sam.slice();
    const out = combine(sam, alpha);
    expect(Array.from(out)).toEqual([1, 0, 0, 0]);
    expect(sam).toEqual(samCopy);
  });
});

describe("keepLargePieces", () => {
  it("drops a 3-pixel speck and keeps two equal shoes", () => {
    const m = blank();
    fillRect(m, 1, 10, 4, 13); // shoe 1, 16 px
    fillRect(m, 12, 10, 15, 13); // shoe 2, 16 px
    fillRect(m, 8, 1, 10, 1); // speck, 3 px
    const before = m.slice();
    const { mask, pieces } = keepLargePieces(m, W, H);
    expect(pieces).toBe(2);
    for (let x = 8; x <= 10; x++) expect(mask[1 * W + x]).toBe(0);
    expect(mask[10 * W + 1]).toBe(1);
    expect(mask[10 * W + 12]).toBe(1);
    expect(m).toEqual(before);
  });

  it("does not wrap across rows", () => {
    const m = blank();
    m[5 * W + (W - 1)] = 1;
    m[6 * W + 0] = 1;
    expect(keepLargePieces(m, W, H).pieces).toBe(2);
  });

  it("treats diagonal-only contact as separate pieces", () => {
    const m = blank();
    m[5 * W + 5] = 1;
    m[6 * W + 6] = 1;
    expect(keepLargePieces(m, W, H).pieces).toBe(2);
  });

  it("keeps a piece exactly at ratio x largest", () => {
    const m = blank();
    fillRect(m, 0, 0, 3, 3); // 16
    fillRect(m, 10, 10, 11, 11); // 4 = 0.25 * 16
    const { mask, pieces } = keepLargePieces(m, W, H);
    expect(pieces).toBe(2);
    expect(mask[10 * W + 10]).toBe(1);
  });

  it("handles a full 640x640 mask", () => {
    const n = 640;
    const m = new Uint8Array(n * n).fill(1);
    expect(keepLargePieces(m, n, n).pieces).toBe(1);
  });

  it("handles a checkerboard with many components", () => {
    const n = 640;
    const m = new Uint8Array(n * n);
    for (let i = 0; i < m.length; i++) m[i] = ((i % n) + Math.floor(i / n)) % 2;
    expect(keepLargePieces(m, n, n).pieces).toBe((n * n) / 2);
  });

  it("on an empty mask returns pieces 0", () => {
    const { mask, pieces } = keepLargePieces(blank(), W, H);
    expect(pieces).toBe(0);
    expect(mask.length).toBe(W * H);
  });
});

describe("cropBox", () => {
  it("pads by 4% and clamps to the image", () => {
    const m = blank();
    fillRect(m, 0, 5, 9, 14); // 10x10 at left edge
    // pad = round(10 * 0.04) = 0 -> use bigger pad to see it
    expect(cropBox(m, W, H, 0.3)).toEqual({ x: 0, y: 2, w: 13, h: 16 });
    const big = blank();
    fillRect(big, 2, 2, 17, 17); // 16x16, pad = round(0.64) = 1
    expect(cropBox(big, W, H)).toEqual({ x: 1, y: 1, w: 18, h: 18 });
  });

  it("returns null for an empty mask", () => {
    expect(cropBox(blank(), W, H)).toBeNull();
  });
});

describe("background-aware prompts", () => {
  // 40x40 RGBA: white bed everywhere, a blue inverted V (two legs joined at the top), and an alpha
  // mask that also covers the white gap between the legs, as ormbg does when it leaks onto the bed.
  const S = 40;
  function scene(garment: [number, number, number]) {
    const px = new Uint8ClampedArray(S * S * 4).fill(255);
    const alpha = new Uint8Array(S * S);
    const isGarment = new Uint8Array(S * S);
    for (let y = 5; y < 35; y++) {
      for (let x = 5; x < 35; x++) {
        alpha[y * S + x] = 255; // leak: the whole bbox, gap included
        const leftLeg = x >= 5 + (y - 5) * 0.3 && x < 15 + (y - 5) * 0.1;
        const rightLeg = x < 35 - (y - 5) * 0.3 && x >= 25 - (y - 5) * 0.1;
        const waist = y < 12;
        if (waist || leftLeg || rightLeg) {
          isGarment[y * S + x] = 1;
          px.set([...garment, 255], (y * S + x) * 4);
        }
      }
    }
    return { px, alpha, isGarment };
  }

  it("backgroundColor is the median of the border ring", () => {
    const { px } = scene([30, 60, 160]);
    expect(backgroundColor(px, S, S)).toEqual([255, 255, 255]);
  });

  it("blue inverted V on white: positives only on blue, a negative in the gap", () => {
    const { px, alpha, isGarment } = scene([30, 60, 160]);
    const { points, labels, guided } = pickPrompts(alpha, px, S, S, backgroundColor(px, S, S), 25);
    expect(guided).toBe(true);
    const pos = points.filter((_, i) => labels[i] === 1);
    const neg = points.filter((_, i) => labels[i] === 0);
    expect(pos.length).toBeGreaterThanOrEqual(2);
    for (const [x, y] of pos) expect(isGarment[y * S + x]).toBe(1);
    expect(neg.length).toBeGreaterThanOrEqual(1);
    for (const [x, y] of neg) {
      expect(isGarment[y * S + x]).toBe(0);
      expect(y).toBeGreaterThan(12); // below the waist, between the legs
    }
  });

  it("white on white falls back to alpha-only picking", () => {
    const { px, alpha } = scene([250, 250, 250]);
    const { points, labels, guided } = pickPrompts(alpha, px, S, S, backgroundColor(px, S, S), 25);
    expect(guided).toBe(false);
    expect(points).toEqual(pickPoints(alpha, S, S));
    expect(labels.every((l) => l === 1)).toBe(true);
  });
});

describe("pickMask", () => {
  it("prefers the mask that keeps garment pixels and drops background-like ones", () => {
    const alpha = new Uint8Array([255, 255, 255, 255]);
    const cls = new Uint8Array([1, 1, 2, 2]); // garment, garment, bed, bed
    const withBed = new Uint8Array([1, 1, 1, 1]);
    const clean = new Uint8Array([1, 1, 0, 0]);
    const tooSmall = new Uint8Array([1, 0, 0, 0]);
    expect(pickMask([withBed, clean, tooSmall], alpha, cls)).toBe(1);
  });
});
