import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { deleteAll, loadState, parseImport, saveState, toExport } from "./store";
import { sampleWardrobe } from "./sample";

describe("store", () => {
  it("seeds the example wardrobe once, then keeps the user's changes", async () => {
    await deleteAll();
    const first = await loadState(sampleWardrobe);
    expect(first.isSample).toBe(true);
    expect(first.items).toHaveLength(15);
    await saveState({ ...first, items: first.items.slice(0, 2), isSample: false });
    const again = await loadState(sampleWardrobe);
    expect(again.isSample).toBe(false);
    expect(again.items).toHaveLength(2);
  });
  it("delete all starts over from the example", async () => {
    await deleteAll();
    expect((await loadState(sampleWardrobe)).isSample).toBe(true);
  });
});

describe("export / import", () => {
  const state = { profile: { unitSystem: "us" as const, fitPreference: "regular" as const, waistCm: 81 }, items: sampleWardrobe(), isSample: false };
  it("round-trips", () => {
    const r = parseImport(JSON.stringify(toExport(state)));
    expect(r.ok && r.data.items).toHaveLength(15);
    expect(r.ok && r.data.profile.waistCm).toBe(81);
  });
  it("rejects junk with a readable reason", () => {
    expect(parseImport("not json")).toEqual({ ok: false, error: "That file is not valid JSON." });
    const r = parseImport(JSON.stringify({ app: "other" }));
    expect(r.ok).toBe(false);
    const bad = toExport(state);
    bad.items[0] = { ...bad.items[0], waistIn: 5 };
    expect(parseImport(JSON.stringify(bad)).ok).toBe(false);
  });
});
