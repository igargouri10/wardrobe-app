import { describe, expect, it } from "vitest";
import type { Item } from "../model";
import { alphaBounds, canProject, pairSplit, frontFit, patternCanvasSpec, flattenTile, quietSwatchRect, sampleCentreColor, seamlessTile, stretchFit, swatchRect } from "./texture";

const item = (p: Partial<Item>) => p as Item;

describe("frontFit", () => {
  it("tall photo in a square panel: pillarboxed horizontally", () => {
    // uv' = uv * repeat + offset. Photo covers u in [0.25, 0.75].
    const { repeat, offset } = frontFit(400, 800, 1, 1);
    expect(repeat).toEqual([2, 1]);
    expect(offset).toEqual([-0.5, 0]);
    expect(0.25 * repeat[0] + offset[0]).toBeCloseTo(0);
    expect(0.75 * repeat[0] + offset[0]).toBeCloseTo(1);
  });
  it("wide photo in a square panel: letterboxed vertically", () => {
    const { repeat, offset } = frontFit(800, 400, 1, 1);
    expect(repeat).toEqual([1, 2]);
    expect(offset).toEqual([0, -0.5]);
  });
  it("matching aspect fills the panel", () => {
    expect(frontFit(200, 400, 1, 2)).toEqual({ repeat: [1, 1], offset: [0, 0] });
  });
  it("accounts for panel aspect", () => {
    const { repeat, offset } = frontFit(100, 100, 2, 1); // wide panel, square photo
    expect(repeat[0]).toBeCloseTo(2);
    expect(offset[0]).toBeCloseTo(-0.5);
    expect(repeat[1]).toBeCloseTo(1);
  });
});

describe("canProject", () => {
  it("false for uploads", () => expect(canProject(item({ photo: "data:image/jpeg;base64,xx", photoSource: "upload" }))).toBe(false));
  it("false without photo", () => expect(canProject(item({}))).toBe(false));
  it("true for cut-out data URL", () => expect(canProject(item({ photo: "data:image/webp;base64,xx", photoSource: "cutout" }))).toBe(true));
  it("true for sample path", () => expect(canProject(item({ photo: "/sample/lee-jeans.webp" }))).toBe(true));
});

describe("patternCanvasSpec", () => {
  const stub = () => {
    const calls: string[] = [];
    const rects: number[][] = [];
    const ctx = new Proxy({}, {
      get: (_t, name: string) =>
        name === "fillStyle" || name === "strokeStyle"
          ? ""
          : (...a: number[]) => { calls.push(name); if (name === "fillRect") rects.push(a); },
      set: () => true,
    }) as unknown as CanvasRenderingContext2D;
    return { ctx, calls, rects };
  };
  const run = (p: Item["pattern"]) => {
    const s = stub();
    const spec = patternCanvasSpec(p, "#336699");
    spec.draw(s.ctx);
    return { spec, rects: s.rects, calls: s.calls.filter((c) => c === "fillRect").length };
  };
  it("uses a 256 tile", () => expect(run("plain").spec.size).toBe(256));
  it("plain fills once", () => expect(run("plain").calls).toBe(1));
  it("striped draws multiple stripes", () => expect(run("striped").calls).toBeGreaterThan(2));
  it("checked differs from striped", () => expect(run("checked").calls).not.toBe(run("striped").calls));
  it("graphic and print add speckle", () => {
    expect(run("graphic").calls).toBeGreaterThan(1);
    expect(run("print").calls).toBeGreaterThan(1);
  });
  it.each(["graphic", "print"] as const)("%s speckle coordinates are well spread", (p) => {
    const specks = run(p).rects.slice(1); // first rect is the base fill
    expect(new Set(specks.map((r) => r[0])).size).toBeGreaterThan(30);
    expect(new Set(specks.map((r) => r[1])).size).toBeGreaterThan(30);
  });
});

describe("sampleCentreColor", () => {
  it("red centre, white border gives red", () => {
    const w = 20, h = 20, px = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, centre = x >= 5 && x < 15 && y >= 5 && y < 15;
      px.set(centre ? [220, 20, 20, 255] : [255, 255, 255, 255], i);
    }
    expect(sampleCentreColor(px, w, h)).toBe("red");
  });
});

/** w×h RGBA, opaque (alpha 255) inside the rect [x0, x1) × [y0, y1), transparent elsewhere. */
const box = (w: number, h: number, x0: number, y0: number, x1: number, y1: number, alphaIn = 255) => {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (x >= x0 && x < x1 && y >= y0 && y < y1) px.set([10, 20, 30, alphaIn], (y * w + x) * 4);
  }
  return px;
};

describe("alphaBounds", () => {
  it("bounding box of pixels with alpha >= 128", () => {
    expect(alphaBounds(box(20, 10, 3, 2, 15, 9), 20, 10)).toEqual({ x: 3, y: 2, w: 12, h: 7 });
  });
  it("ignores faint pixels (alpha < 128)", () => {
    const px = box(20, 10, 3, 2, 15, 9);
    px[(0 * 20 + 0) * 4 + 3] = 127;
    expect(alphaBounds(px, 20, 10)).toEqual({ x: 3, y: 2, w: 12, h: 7 });
  });
  it("null when nothing is opaque", () => {
    expect(alphaBounds(box(8, 8, 0, 0, 8, 8, 100), 8, 8)).toBeNull();
  });
});

describe("swatchRect", () => {
  it("a square of about 25% of the short side, centred when the centre is opaque", () => {
    expect(swatchRect(box(40, 80, 0, 0, 40, 80), 40, 80)).toEqual({ x: 15, y: 35, size: 10 });
  });
  it("shifts off a transparent centre onto opaque pixels", () => {
    // Opaque band at the top only: the centre (y 35..45) is empty.
    const r = swatchRect(box(40, 80, 0, 0, 40, 20), 40, 80);
    expect(r.size).toBe(10);
    expect(r.y + r.size).toBeLessThanOrEqual(20);
  });
  it("shrinks when no 25% square fits inside the opaque area", () => {
    // A 6-px opaque strip in an 80×80 image: 25% (20 px) never fits; 10% (8 px) does not either,
    // so the most opaque 8-px square is used.
    const r = swatchRect(box(80, 80, 0, 37, 80, 43), 80, 80);
    expect(r.size).toBe(8);
    // A 17-px strip fits the 15% (12 px) square fully.
    const r2 = swatchRect(box(80, 80, 0, 30, 80, 47), 80, 80);
    expect(r2.size).toBe(12);
    expect(r2.y).toBeGreaterThanOrEqual(30);
    expect(r2.y + r2.size).toBeLessThanOrEqual(47);
  });
});

describe("stretchFit", () => {
  it("stretches up to 1.3x to close the aspect gap, then fills", () => {
    // Photo 1:1, panel 1.2:1: a 1.2x stretch closes the gap, no letterbox.
    expect(stretchFit(100, 100, 1.2, 1)).toEqual({ repeat: [1, 1], offset: [0, 0] });
    expect(stretchFit(100, 100, 1, 1.2)).toEqual({ repeat: [1, 1], offset: [0, 0] });
  });
  it("matching aspect gives no letterbox", () => {
    expect(stretchFit(200, 400, 1, 2)).toEqual({ repeat: [1, 1], offset: [0, 0] });
  });
  it("caps the stretch at 1.3 and contains the rest", () => {
    // Photo 1:1, panel 2:1: stretched to 1.3:1, then pillarboxed: repeat u = 2 / 1.3.
    const { repeat, offset } = stretchFit(100, 100, 2, 1);
    expect(repeat[0]).toBeCloseTo(2 / 1.3);
    expect(repeat[1]).toBe(1);
    expect(offset[0]).toBeCloseTo((1 - 2 / 1.3) / 2);
    const tall = stretchFit(100, 100, 1, 2);
    expect(tall.repeat[1]).toBeCloseTo(2 / 1.3);
    expect(tall.repeat[0]).toBe(1);
  });
});

/** An opaque w×h image whose grey level is f(x, y). */
const grey = (w: number, h: number, f: (x: number, y: number) => number) => {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.set([f(x, y), f(x, y), f(x, y), 255], (y * w + x) * 4);
  return px;
};

describe("quietSwatchRect", () => {
  it("avoids a busy centre and picks the flat corner", () => {
    // Flat 100 everywhere, but a high-contrast stripe pattern in the middle where the centre swatch would sit.
    const px = grey(80, 80, (x, y) => (x > 25 && x < 55 && y > 25 && y < 55 ? (x % 2 ? 0 : 255) : 100));
    const r = quietSwatchRect(px, 80, 80);
    expect(r.size).toBe(10);
    const busy = r.x + r.size > 26 && r.x < 55 && r.y + r.size > 26 && r.y < 55;
    expect(busy).toBe(false);
  });
  it("keeps to opaque squares", () => {
    const px = grey(60, 60, () => 120);
    for (let y = 0; y < 60; y++) for (let x = 0; x < 30; x++) px[(y * 60 + x) * 4 + 3] = 0; // left half cut away
    const r = quietSwatchRect(px, 60, 60);
    expect(r.x).toBeGreaterThanOrEqual(30);
  });
  it("falls back to swatchRect when nothing is fully opaque", () => {
    const px = new Uint8ClampedArray(40 * 40 * 4); // all transparent
    expect(quietSwatchRect(px, 40, 40)).toEqual(swatchRect(px, 40, 40));
  });
});

describe("seamlessTile", () => {
  it("returns a (size - blend) square whose opposite edges are continuous", () => {
    const src = 40, blend = 8;
    const px = grey(src, src, (x, y) => (x * 6 + y * 3) % 256); // a ramp that jumps at the wrap
    const { size, data } = seamlessTile(px, src, blend);
    expect(size).toBe(32);
    const at = (x: number, y: number) => data[(y * size + x) * 4];
    // Step across the wrap (last column to first) is no larger than a step inside the tile.
    for (let y = 0; y < size; y += 5) expect(Math.abs(at(0, y) - at(size - 1, y))).toBeLessThanOrEqual(8);
    for (let x = 0; x < size; x += 5) expect(Math.abs(at(x, 0) - at(x, size - 1))).toBeLessThanOrEqual(8);
  });
  it("leaves a flat colour flat", () => {
    const { data } = seamlessTile(grey(20, 20, () => 77), 20, 4);
    expect(new Set(Array.from(data.filter((_, i) => i % 4 === 0)))).toEqual(new Set([77]));
  });
});

describe("flattenTile", () => {
  const size = 24;
  const range = (d: Uint8ClampedArray) => {
    const v = Array.from(d.filter((_, i) => i % 4 === 0));
    return Math.max(...v) - Math.min(...v);
  };
  it("takes out a slow blotch and keeps the mean colour", () => {
    // One broad bump across the tile (wraps cleanly) on top of a fine speckle.
    const px = grey(size, size, (x, y) => 120 + 60 * Math.sin((2 * Math.PI * x) / size) * Math.sin((2 * Math.PI * y) / size) + ((x * 7 + y * 13) % 5));
    const out = flattenTile(px, size, 4);
    expect(range(out)).toBeLessThan(range(px) / 2);
    const mean = (d: Uint8ClampedArray) => Array.from(d.filter((_, i) => i % 4 === 0)).reduce((a, b) => a + b, 0) / (size * size);
    expect(Math.abs(mean(out) - mean(px))).toBeLessThan(2);
  });
  it("leaves a flat tile flat, and keeps alpha", () => {
    const out = flattenTile(grey(size, size, () => 90), size, size);
    expect(new Set(Array.from(out.filter((_, i) => i % 4 === 0)))).toEqual(new Set([90]));
    expect(out[3]).toBe(255);
  });
});

describe("pairSplit", () => {
  // rows: [opaque fraction] built from a list of per-row opaque pixel counts out of w = 10
  const img = (rows: number[]) => {
    const px = new Uint8ClampedArray(rows.length * 10 * 4);
    rows.forEach((n, y) => { for (let x = 0; x < n; x++) px[(y * 10 + x) * 4 + 3] = 255; });
    return px;
  };
  it("finds the empty band between two shoes", () => {
    const rows = [...Array(10).fill(9), 0, 0, ...Array(8).fill(9)];
    expect(pairSplit(img(rows), 10, rows.length)).toEqual({ topEnd: 10, bottomStart: 12 });
  });
  it("tolerates a few stray pixels in the gap", () => {
    const rows = [...Array(10).fill(9), 1, 0, ...Array(8).fill(9)];
    expect(pairSplit(img(rows), 10, rows.length)).toEqual({ topEnd: 10, bottomStart: 12 });
  });
  it("returns null for a single shoe", () => {
    const rows = Array(20).fill(8);
    expect(pairSplit(img(rows), 10, rows.length)).toBeNull();
  });
  it("returns null when a gap leaves a shoe under a quarter of the height", () => {
    const rows = [...Array(3).fill(9), 0, 0, ...Array(15).fill(9)];
    expect(pairSplit(img(rows), 10, rows.length)).toBeNull();
  });
});
