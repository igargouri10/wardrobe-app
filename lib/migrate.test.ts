import "fake-indexeddb/auto";
import { set } from "idb-keyval";
import { describe, expect, it } from "vitest";
import { migratePlan, STYLE_TO_OCCASION } from "./migrate";
import { exportSchema } from "./model";
import { deleteAll, loadState, parseImport } from "./store";
import { sampleWardrobe } from "./sample";

const old = (styles: string[]) => ({ weekStart: "2026-11-30", styles, locked: { "1": ["sample-01"] }, laundryDay: 2, seed: 7 });
const profile = { unitSystem: "us", fitPreference: "regular" };
const v2File = (styles: string[], outfitsFor?: string) => ({
  app: "wardrobe", version: 2, exportedAt: "2026-12-01T00:00:00Z", profile: { ...profile, ...(outfitsFor ? { outfitsFor } : {}) },
  items: sampleWardrobe(), wearLog: [], plan: old(styles),
});

describe("style to occasion", () => {
  it("street -> streetwear, old-money -> business + style, korean -> casual + style", () => {
    expect(STYLE_TO_OCCASION.street).toEqual({ occasion: "streetwear" });
    expect(STYLE_TO_OCCASION.athletic).toEqual({ occasion: "athletic" });
    expect(STYLE_TO_OCCASION["old-money"]).toEqual({ occasion: "business", style: "old-money" });
    expect(STYLE_TO_OCCASION.korean).toEqual({ occasion: "casual", style: "korean" });
    for (const s of ["minimalist", "baggy", "old-school"]) expect(STYLE_TO_OCCASION[s]).toEqual({ occasion: "casual", style: s });
    const p = migratePlan(old(["street", "old-money", "korean", "athletic", "minimalist", "baggy", "old-school"]), "menswear");
    expect(p.days.map((d) => d.occasion)).toEqual(["streetwear", "business", "casual", "athletic", "casual", "casual", "casual"]);
    expect(p.days[1].style).toBe("old-money");
    expect(p.locked).toEqual({ "1": ["sample-01"] });
    expect(p.laundryDay).toBe(2);
    expect(p).not.toHaveProperty("styles");
  });
  it("unknown style id -> casual", () => {
    const p = migratePlan(old(["nope", "constructor", "__proto__", "toString", "", "street", "street"]), "menswear");
    expect(p.days.slice(0, 5).every((d) => d.occasion === "casual" && d.style === undefined)).toBe(true);
  });
  it("line follows outfitsFor; both -> menswear", () => {
    expect(migratePlan(old(Array(7).fill("street")), "womenswear").days[0].line).toBe("womenswear");
    expect(migratePlan(old(Array(7).fill("street")), "both").days[0].line).toBe("menswear");
    expect(migratePlan(old(Array(7).fill("street"))).days[0].line).toBe("menswear");
  });
});

describe("import", () => {
  it("v2 export with plan imports as v3", () => {
    const r = parseImport(JSON.stringify(v2File(Array(7).fill("street"), "womenswear")));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.version).toBe(3);
    expect(r.data.plan?.days[0]).toEqual({ occasion: "streetwear", line: "womenswear" });
    expect(r.data.items).toHaveLength(16);
  });
  it("v2 export with a style that no longer exists, or hand-edited, migrates that day to casual", () => {
    const r = parseImport(JSON.stringify(v2File(["gone-style", "Street!", "street", "street", "street", "street", "street"])));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.plan?.days.slice(0, 2).map((d) => d.occasion)).toEqual(["casual", "casual"]);
    expect(r.data.plan?.days[2].occasion).toBe("streetwear");
  });
  it("v2 export with a non-string or very long style imports, and that day becomes casual", () => {
    const styles = [42, null, { a: 1 }, "x".repeat(100), "street", "street", "street"];
    const r = parseImport(JSON.stringify({ ...v2File([]), plan: { ...old([]), styles } }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.plan?.days.map((d) => d.occasion)).toEqual(["casual", "casual", "casual", "casual", "streetwear", "streetwear", "streetwear"]);
  });
  it("v2 export without a plan imports with plan null", () => {
    const r = parseImport(JSON.stringify({ ...v2File([]), plan: null }));
    expect(r.ok && r.data.plan).toBeNull();
  });
  it("v1 export still imports", () => {
    const v1 = { app: "wardrobe", version: 1, exportedAt: "2026-12-01T00:00:00Z", profile, items: sampleWardrobe() };
    const r = parseImport(JSON.stringify(v1));
    expect(r.ok && r.data.version).toBe(3);
    expect(r.ok && r.data.plan).toBeNull();
  });
  it("v3 plan with a bad occasion is rejected", () => {
    const bad = { ...v2File([]), version: 3, plan: { ...old([]), styles: undefined, days: Array(7).fill({ occasion: "gala", line: "menswear" }) } };
    expect(exportSchema.safeParse(bad).success).toBe(false);
  });
});

describe("saved plan on load", () => {
  it("a saved v2 plan in IndexedDB is migrated on load", async () => {
    await deleteAll();
    await loadState(sampleWardrobe); // seeds meta
    await set("plan", old(["street", "old-money", "korean", "nope", "athletic", "baggy", "minimalist"]), (await import("idb-keyval")).createStore("wardrobe", "kv"));
    const s = await loadState(sampleWardrobe);
    expect(s.plan?.days.map((d) => d.occasion)).toEqual(["streetwear", "business", "casual", "casual", "athletic", "casual", "casual"]);
    expect(s.plan?.days[1]).toEqual({ occasion: "business", line: "menswear", style: "old-money" });
    expect(s.plan?.seed).toBe(7);
  });
  it("a saved v2 plan with a hand-edited style still loads", async () => {
    await deleteAll();
    await loadState(sampleWardrobe);
    await set("plan", { ...old([]), styles: [7, "y".repeat(100), "street", "street", "street", "street", "street"] }, (await import("idb-keyval")).createStore("wardrobe", "kv"));
    const s = await loadState(sampleWardrobe);
    expect(s.plan?.days.slice(0, 3).map((d) => d.occasion)).toEqual(["casual", "casual", "streetwear"]);
  });
});
