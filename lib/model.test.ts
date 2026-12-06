import { describe, expect, it } from "vitest";
import { itemName, itemSchema, itemSizeLine, profileSchema, TYPES, COLORS, CATEGORIES } from "./model";
import { sampleWardrobe } from "./sample";
import { pickBackdrop, contrast, BACKDROPS, GARMENT_PATHS } from "./garments";

describe("sample wardrobe", () => {
  const items = sampleWardrobe(new Date("2026-12-05T12:00:00Z"));
  it("has 16 valid items (14 photo cut-outs, 2 illustrated examples) across every category", () => {
    expect(items).toHaveLength(16);
    for (const i of items) expect(itemSchema.safeParse(i).success, i.id).toBe(true);
    // dress has no sample piece yet
    for (const c of CATEGORIES.filter((c) => c.value !== "dress")) expect(items.some((i) => i.category === c.value)).toBe(true);
  });
  it("uses unique ids", () => {
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
  });
});

describe("item rules", () => {
  const base = sampleWardrobe().find((i) => i.photo === "/sample/lee-jeans.webp")!; // indigo jeans
  it("names and sizes items the way people say them", () => {
    expect(itemName(base)).toBe("Indigo denim jeans");
    expect(itemSizeLine(base)).toBe("30W × 30L · straight fit"); // sample sizes are the author's: 30W x 30L
  });
  it("rejects a type from another category", () => {
    expect(itemSchema.safeParse({ ...base, category: "top" }).success).toBe(false);
  });
  it("rejects implausible sizes and empty labels", () => {
    expect(itemSchema.safeParse({ ...base, waistIn: 12 }).success).toBe(false);
    expect(itemSchema.safeParse({ ...base, sizeLabel: "  " }).success).toBe(false);
    expect(itemSchema.safeParse({ ...base, formality: 6 }).success).toBe(false);
  });
  it("accepts a webp cut-out photo", () => {
    expect(itemSchema.safeParse({ ...base, photo: "data:image/webp;base64,AAAA" }).success).toBe(true);
  });
  it("accepts a sample photo path", () => {
    expect(itemSchema.safeParse({ ...base, photo: "/sample/white-tee.webp" }).success).toBe(true);
  });
  it("rejects other photo urls", () => {
    expect(itemSchema.safeParse({ ...base, photo: "https://x.com/a.webp" }).success).toBe(false);
  });
  it("dress type belongs to dress category", () => {
    expect(itemSchema.safeParse({ ...base, category: "dress", type: "dress" }).success).toBe(true);
    expect(itemSchema.safeParse({ ...base, category: "top", type: "dress" }).success).toBe(false);
  });
  it("every type has a garment kind", () => {
    expect(TYPES.every((t) => typeof t.kind === "string")).toBe(true);
  });
  it("has a garment drawing for every type", () => {
    for (const t of TYPES) expect(GARMENT_PATHS[t.kind], t.value).toBeTruthy();
  });
});

describe("profile rules", () => {
  it("defaults to US units and regular fit", () => {
    expect(profileSchema.parse({})).toEqual({ unitSystem: "us", fitPreference: "regular", outfitsFor: "both" });
  });
  it("profile defaults outfitsFor to both", () => {
    expect(profileSchema.parse({}).outfitsFor).toBe("both");
  });
  it("rejects out-of-range measurements", () => {
    expect(profileSchema.safeParse({ waistCm: 20 }).success).toBe(false);
    expect(profileSchema.safeParse({ waistCm: 81 }).success).toBe(true);
  });
});

describe("pickBackdrop", () => {
  it("keeps every named color visible on its backdrop, whatever the seed", () => {
    for (const c of COLORS) for (let seed = 0; seed < 8; seed++) {
      const b = pickBackdrop(c.hex, seed);
      expect(b).not.toBe("ink");
      expect(contrast(c.hex, BACKDROPS[b]), `${c.value} seed ${seed}`).toBeGreaterThanOrEqual(1.8);
    }
  });
});
