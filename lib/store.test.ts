import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { IMPORT_MAX_CHARS, deleteAll, loadState, parseImport, saveState, toExport } from "./store";
import { sampleWardrobe } from "./sample";

describe("store", () => {
  it("seeds the example wardrobe once, then keeps the user's changes", async () => {
    await deleteAll();
    const first = await loadState(sampleWardrobe);
    expect(first.isSample).toBe(true);
    expect(first.items).toHaveLength(16);
    await saveState({ ...first, items: first.items.slice(0, 2), isSample: false, wearLog: [{ itemId: "sample-01", date: "2026-12-01" }] });
    const again = await loadState(sampleWardrobe);
    expect(again.isSample).toBe(false);
    expect(again.items).toHaveLength(2);
    expect(again.wearLog).toHaveLength(1);
  });
  it("delete all starts over from the example", async () => {
    await deleteAll();
    expect((await loadState(sampleWardrobe)).isSample).toBe(true);
  });
});

describe("export / import", () => {
  const state = {
    profile: { unitSystem: "us" as const, fitPreference: "regular" as const, outfitsFor: "both" as const, waistCm: 81 }, items: sampleWardrobe(), isSample: false,
    wearLog: [{ itemId: "sample-01", date: "2026-12-04" }],
    plan: { weekStart: "2026-11-30", days: Array(7).fill({ occasion: "streetwear", line: "menswear" }), locked: { "2": ["sample-01"] }, laundryDay: 3, seed: 4 },
  };
  it("round-trips", () => {
    const r = parseImport(JSON.stringify(toExport(state)));
    expect(r.ok && r.data.items).toHaveLength(16);
    expect(r.ok && r.data.profile.waistCm).toBe(81);
    expect(r.ok && r.data.wearLog).toHaveLength(1);
    expect(r.ok && r.data.plan?.laundryDay).toBe(3);
    expect(r.ok && r.data.plan?.days).toEqual(state.plan.days);
    expect(r.ok && r.data.plan?.locked).toEqual({ "2": ["sample-01"] });
    expect(r.ok && r.data.plan?.seed).toBe(4);
  });
  it("imports a backup of many photo items, larger than the old 5 MB limit", () => {
    const photo = `data:image/webp;base64,${"A".repeat(40_000)}`;
    const items = Array.from({ length: 100 }, (_, i) => ({ ...state.items[0], id: `p-${i}`, photo, photoSource: "cutout" as const }));
    const text = JSON.stringify(toExport({ ...state, items }));
    expect(text.length).toBeGreaterThan(4_000_000);
    const r = parseImport(text);
    expect(r.ok && r.data.items).toHaveLength(100);
    const huge = parseImport("x".repeat(IMPORT_MAX_CHARS + 1));
    expect(huge).toEqual({ ok: false, error: expect.stringContaining("too large") });
  });
  it("still imports version 1 backups (from M1)", () => {
    const v1 = { app: "wardrobe", version: 1, exportedAt: "2026-12-05T00:00:00Z", profile: state.profile, items: state.items };
    const r = parseImport(JSON.stringify(v1));
    expect(r.ok && r.data.version).toBe(3);
    expect(r.ok && r.data.wearLog).toEqual([]);
    expect(r.ok && r.data.plan).toBeNull();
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
