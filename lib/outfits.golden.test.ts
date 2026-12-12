import { describe, expect, it } from "vitest";
import { differsEnough, itemOccasionFit, suggest, type OutfitContext } from "./outfits";
import { itemSchema, type Item } from "./model";
import { rulesFor, type Line, type OccasionId } from "./occasions";
import { TEST_WARDROBE } from "./fixtures/test-wardrobe";

const ctx = (occasion: OccasionId, line: Line, date = "2026-12-05"): OutfitContext => ({ rules: rulesFor(occasion, line), date, wearLog: [] });
const types = (items: Item[]) => items.map((i) => i.type);
const dressAndHeels: Item[] = [
  { ...TEST_WARDROBE[0], id: "d1", category: "dress", type: "dress", color: "black", formality: 4 },
  { ...TEST_WARDROBE[0], id: "h1", category: "shoes", type: "heels", color: "black", formality: 4 },
];

describe("fixture", () => {
  it("is 14 valid items", () => {
    expect(TEST_WARDROBE).toHaveLength(14);
    for (const i of TEST_WARDROBE) expect(itemSchema.safeParse(i).success, i.id).toBe(true);
  });
});

describe("golden outfits on the test wardrobe", () => {
  it("business/menswear: chinos, no sweatpants or hoodie, shoes missing", () => {
    const s = suggest(TEST_WARDROBE, ctx("business", "menswear"));
    expect(types(s.best!.items)).toContain("chinos");
    expect(types(s.best!.items)).not.toContain("sweatpants");
    expect(types(s.best!.items)).not.toContain("hoodie");
    expect(s.missing[0].slot).toBe("shoes");
    expect(s.missing[0].ruleId).toBeTruthy();
  });
  it("athletic/menswear: running shoes, no bottom", () => {
    const s = suggest(TEST_WARDROBE, ctx("athletic", "menswear"));
    expect(types(s.best!.items)).toContain("running-shoes");
    // R6: the shipped athletic rules allow only shorts or leggings as bottoms, so sweatpants are not used and a bottom is missing.
    expect(types(s.best!.items)).not.toContain("sweatpants");
    expect(s.missing.map((m) => m.slot)).toEqual(["bottom"]);
  });
  it("streetwear/menswear: a hoodie or the varsity jacket", () => {
    const s = suggest(TEST_WARDROBE, ctx("streetwear", "menswear"));
    expect(s.missing).toEqual([]);
    const t = types(s.best!.items);
    expect(t.includes("hoodie") || t.includes("jacket")).toBe(true);
  });
  it("formal/menswear: missing shoes and outer", () => {
    // R6: formal/menswear requires dress-shirt, trousers, suit-jacket and oxfords (no accessory slot, tie avoided).
    const s = suggest(TEST_WARDROBE, ctx("formal", "menswear"));
    const slots = s.missing.map((m) => m.slot);
    expect(slots).toContain("shoes");
    expect(slots).toContain("outer");
    expect(s.best).toBeNull();
  });
  it("formal/womenswear: a dress fills the outfit, no top", () => {
    const s = suggest(dressAndHeels, ctx("formal", "womenswear"));
    expect(s.missing).toEqual([]);
    expect(s.best!.slots.dress?.id).toBe("d1");
    expect(s.best!.slots.top).toBeUndefined();
    expect(s.best!.slots.bottom).toBeUndefined();
  });
  it("lets an outer layer go over a dress", () => {
    const coat: Item = { ...TEST_WARDROBE[6], id: "c1", type: "coat", color: "black", formality: 4 };
    const s = suggest([...dressAndHeels, coat], ctx("formal", "womenswear"));
    expect(s.best!.slots.dress).toBeDefined();
    expect(s.best!.slots.outer?.id).toBe("c1");
  });
  it("an item in the laundry is reported, not missing", () => {
    const wardrobe = [...TEST_WARDROBE.filter((i) => i.category !== "shoes"), { ...TEST_WARDROBE[12], status: "laundry" as const }];
    const s = suggest(wardrobe, ctx("casual", "menswear"));
    expect(s.missing[0].slot).toBe("shoes");
    expect(s.missing[0].inLaundry?.id).toBe("test-13");
  });
  it("empty wardrobe gives missing for every required slot and no best", () => {
    const rules = rulesFor("business", "menswear");
    const s = suggest([], ctx("business", "menswear"));
    expect(s.best).toBeNull();
    expect(s.missing.map((m) => m.slot).sort()).toEqual(rules.slots.filter((x) => x.required).map((x) => x.slot).sort());
  });
  it("differsEnough compares slots", () => {
    const s = suggest(TEST_WARDROBE, ctx("casual", "menswear"));
    const a = s.best!;
    const otherBottom = TEST_WARDROBE.find((i) => i.category === "bottom" && i.id !== a.slots.bottom!.id)!;
    const b = { ...a, slots: { ...a.slots, bottom: otherBottom } };
    expect(differsEnough(a, b)).toBe(true);
    expect(differsEnough(a, { ...a, slots: { ...a.slots, shoes: TEST_WARDROBE[13] } })).toBe(false);
    const all = [s.best!, ...s.alternatives];
    expect(new Set(all.map((o) => `${o.slots.top?.id}/${o.slots.bottom?.id}`)).size).toBe(all.length);
  });
  it("an empty preferred palette is neutral, not NaN", () => {
    const rules = rulesFor("athletic", "menswear");
    expect(rules.palette.prefer).toEqual([]);
    const fit = itemOccasionFit(TEST_WARDROBE[8], rules);
    expect(Number.isFinite(fit)).toBe(true);
    expect(fit).toBeGreaterThan(0.5);
    const s = suggest(TEST_WARDROBE, ctx("athletic", "menswear"));
    expect(Number.isFinite(s.best!.score)).toBe(true);
  });
  it("lists the rules an outfit used", () => {
    const s = suggest(TEST_WARDROBE, ctx("casual", "menswear"));
    const rules = rulesFor("casual", "menswear");
    expect(s.best!.ruleIds.length).toBeGreaterThan(0);
    for (const id of s.best!.ruleIds) expect(rules.rules[id]).toBeDefined();
  });
  it("stays fast on a ~200-item wardrobe and still returns a valid best", () => {
    const big: Item[] = [];
    for (let n = 0; n < 15; n++) for (const t of TEST_WARDROBE) big.push({ ...t, id: `${t.id}-${n}` });
    const c = { ...ctx("casual", "menswear"), seed: 3 };
    const t0 = performance.now();
    const s = suggest(big, c);
    const ms = performance.now() - t0;
    expect(big.length).toBe(210);
    expect(ms).toBeLessThan(1000); // guards against the unbounded search (seconds on 140 items); loose enough for slow CI runners
    expect(s.missing).toEqual([]);
    expect(s.best!.slots.top && s.best!.slots.bottom && s.best!.slots.shoes).toBeTruthy();
    expect(s.best!.reason).not.toBe("");
    expect(s.best!.ruleIds.length).toBeGreaterThan(0);
    expect(s.alternatives).toHaveLength(2);
  });
});
