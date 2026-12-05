import { describe, expect, it } from "vitest";
import { BACKDROPS, HERO_TILES, contrast, luminance } from "./garments";

describe("contrast", () => {
  it("matches WCAG reference values", () => {
    expect(contrast("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(contrast("#777777", "#FFFFFF")).toBeCloseTo(4.48, 2);
    expect(contrast("#123456", "#123456")).toBe(1);
  });
  it("rejects malformed colors", () => {
    expect(() => luminance("blue")).toThrow();
  });
});

describe("hero tiles", () => {
  it("has one tile per letter of WARDROBE", () => {
    expect(HERO_TILES).toHaveLength("WARDROBE".length);
  });
  it("keeps every garment visible on its backdrop (non-text contrast >= 1.5:1)", () => {
    for (const t of HERO_TILES) {
      expect(contrast(t.colorHex, BACKDROPS[t.backdrop]), `${t.colorName} ${t.kind} on ${t.backdrop}`).toBeGreaterThanOrEqual(1.5);
    }
  });
});
