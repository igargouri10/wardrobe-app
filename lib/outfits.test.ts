import { describe, expect, it } from "vitest";
import { breaksHardRules, differsEnough, explain, freshness, missingLabel, seasonOf, suggest } from "./outfits";
import { colorHarmony, pairHarmony } from "./color";
import { STYLES, styleById } from "./styles";
import { rulesFor } from "./occasions";
import { sampleWardrobe } from "./sample";
import type { Item } from "./model";

const wardrobe = sampleWardrobe(new Date("2026-12-05T12:00:00Z"));
const byId = (id: string) => wardrobe.find((i) => i.id === id)!;
const casual = rulesFor("casual", "menswear");
// Old style-only tests now run on the casual rules; the style is the optional refinement.
const ctx = (style = "minimalist", date = "2026-12-05") => ({ rules: casual, style: styleById(style), date, wearLog: [] });

describe("style files", () => {
  it("loads all 7 modes in order", () => {
    expect(STYLES.map((s) => s.id)).toEqual(["street", "old-money", "korean", "minimalist", "baggy", "athletic", "old-school"]);
  });
});

describe("color harmony", () => {
  it("neutrals pair with anything", () => {
    expect(colorHarmony(["black", "white", "navy", "orange"])).toBe(1);
  });
  it("complementary beats clashing, and many accents cost", () => {
    expect(pairHarmony("orange", "cobalt")).toBeGreaterThan(pairHarmony("orange", "green"));
    expect(colorHarmony(["orange", "cobalt", "pink", "green"])).toBeLessThan(colorHarmony(["orange", "cobalt"]));
  });
});

describe("hard rules", () => {
  const striped: Item = { ...byId("sample-01"), pattern: "striped" }; // sample is all plain now (M6d): stripe a tee
  const checked: Item = { ...byId("sample-08"), pattern: "checked" };
  it("rejects more bold patterns than the occasion allows", () => {
    expect(breaksHardRules([striped, checked], casual)).toBe("more than 1 bold pattern");
    expect(breaksHardRules([striped], rulesFor("business", "menswear"))).toBe("no bold patterns in this occasion");
  });
  it("rejects types the occasion avoids", () => {
    expect(breaksHardRules([byId("sample-06")], rulesFor("business", "menswear"))).toBe("a type this occasion avoids");
    expect(breaksHardRules([byId("sample-14")], casual)).toBeNull();
  });
});

describe("suggest", () => {
  it("returns a full outfit and 2 alternatives that differ in top or bottom", () => {
    const s = suggest(wardrobe, ctx());
    expect(s.missing).toEqual([]);
    const cats = s.best!.items.map((i) => i.category);
    expect(cats.slice(0, 3)).toEqual(["top", "bottom", "shoes"]);
    expect(s.alternatives).toHaveLength(2);
    const all = [s.best!, ...s.alternatives];
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) expect(differsEnough(all[i], all[j])).toBe(true);
  });
  it("adds a layer in winter and none in summer", () => {
    expect(suggest(wardrobe, ctx("minimalist", "2026-12-05")).best!.items.some((i) => i.category === "outer")).toBe(true);
    expect(suggest(wardrobe, ctx("minimalist", "2026-07-05")).best!.items.some((i) => i.category === "outer")).toBe(false);
  });
  it("never uses items in the laundry", () => {
    const s = suggest(wardrobe, ctx("athletic"));
    for (const o of [s.best!, ...s.alternatives]) expect(o.items.some((i) => i.status !== "clean")).toBe(false);
  });
  it("is deterministic for a seed; the style refinement only adds a bonus", () => {
    const a = suggest(wardrobe, { ...ctx("old-money"), seed: 7 });
    const b = suggest(wardrobe, { ...ctx("old-money"), seed: 7 });
    expect(a.best!.items.map((i) => i.id)).toEqual(b.best!.items.map((i) => i.id));
    const plain = suggest(wardrobe, { rules: casual, date: "2026-12-05", wearLog: [], seed: 7 });
    expect(a.best!.parts.style).toBeGreaterThanOrEqual(plain.best!.parts.style);
    // Never overrides the occasion: casual does not allow dress shoes to beat its own rules by formality.
    expect(casual.slots.find((x) => x.slot === "shoes")!.types).toContain(a.best!.slots.shoes!.type);
  });
  it("shows a different outfit for each 'another' step", () => {
    const ids = [0, 1, 2].map((offset) => suggest(wardrobe, { ...ctx(), offset }).best!.items.map((i) => i.id).join());
    expect(new Set(ids).size).toBe(3);
  });
  it("finds an outfit in every style from the sample wardrobe", () => {
    for (const st of STYLES) expect(suggest(wardrobe, ctx(st.id)).best, st.id).not.toBeNull();
  });
  it("says what is missing", () => {
    expect(suggest(wardrobe.filter((i) => i.category !== "shoes"), ctx()).missing.map(missingLabel)).toEqual(["a pair of shoes"]);
  });
  it("prefers pieces not worn recently", () => {
    const first = suggest(wardrobe, ctx()).best!;
    const log = first.items.map((i) => ({ itemId: i.id, date: "2026-12-04" }));
    const next = suggest(wardrobe, { ...ctx(), wearLog: log }).best!;
    expect(next.items.map((i) => i.id)).not.toEqual(first.items.map((i) => i.id));
  });
});

describe("helpers", () => {
  it("maps months to seasons", () => {
    expect([seasonOf("2026-01-10"), seasonOf("2026-04-10"), seasonOf("2026-07-10"), seasonOf("2026-10-10")]).toEqual(["winter", "spring", "summer", "fall"]);
  });
  it("scores freshness from the last wear", () => {
    const item = byId("sample-01");
    expect(freshness(item, "2026-12-05", [{ itemId: item.id, date: "2026-12-04" }])).toBe(0);
    expect(freshness(item, "2026-12-05", [{ itemId: item.id, date: "2026-11-20" }])).toBe(1);
  });
  it("explains in plain words", () => {
    expect(explain([byId("sample-03"), byId("sample-08"), byId("sample-14")], casual, styleById("old-money")))
      // M6d: the sample is the author's own clothes now (blue sweater, Lee jeans, Converse), so the palette line changed.
      .toBe("Cobalt, indigo denim and white: neutrals with at most one accent; leans old money; all plain.");
  });
});
