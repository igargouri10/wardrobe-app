import { describe, expect, it } from "vitest";
import type { Item } from "../model";
import { canProject, frontFit, patternCanvasSpec, sampleCentreColor } from "./texture";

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
