import { describe, expect, it } from "vitest";
import { combine, cropBox, keepLargePieces, pickPoints } from "./mask";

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
    // inverted V: legs spread downward, gap in the middle
    fillRect(a, 2, 2, 17, 6, 255);
    fillRect(a, 2, 7, 7, 17, 255);
    fillRect(a, 12, 7, 17, 17, 255);
    const pts = pickPoints(a, W, H);
    expect(pts.length).toBeGreaterThan(0);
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
