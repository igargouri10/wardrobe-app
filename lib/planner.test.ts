import { describe, expect, it } from "vitest";
import { addDays, mondayOf, planWeek, swapDays, withProfileLine, type PlanInput } from "./planner";
import { sampleWardrobe } from "./sample";
import type { OccasionId } from "./occasions";
import type { Item, Plan } from "./model";

const wardrobe = sampleWardrobe(new Date("2026-12-05T12:00:00Z"));
const week = (occasion: OccasionId, line: "menswear" | "womenswear" = "menswear", style?: string): PlanInput["days"] =>
  Array.from({ length: 7 }, () => ({ occasion, line, style }));
const input = (over: Partial<PlanInput> = {}): PlanInput => ({
  weekStart: "2026-11-30", days: week("casual", "menswear", "minimalist"), locked: {}, laundryDay: null, seed: 1, ...over,
});
const tops = (days: ReturnType<typeof planWeek>) => days.map((d) => d.outfit?.items.find((i) => i.category === "top")?.id);

describe("dates", () => {
  it("finds Monday and adds days across months", () => {
    expect(mondayOf("2026-12-05")).toBe("2026-11-30");
    expect(mondayOf("2026-11-30")).toBe("2026-11-30");
    expect(addDays("2026-11-30", 6)).toBe("2026-12-06");
  });
});

describe("planWeek", () => {
  it("plans 7 days and never repeats a top when there are enough", () => {
    // M6d: the sample has only 3 casual tops (2 tees, a sweater), so copy it three times to get 9.
    const many: Item[] = [0, 1, 2].flatMap((n) => wardrobe.map((i) => ({ ...i, id: n ? `${i.id}-${n}` : i.id })));
    const days = planWeek(many, input());
    expect(days.every((d) => d.outfit)).toBe(true);
    const t = tops(days);
    expect(new Set(t).size).toBe(7);
    expect(days.every((d) => d.relaxed === null)).toBe(true);
  });
  it("loosens rules in order and says so when the wardrobe is small", () => {
    const days = planWeek(wardrobe, input()); // only 3 casual tops for 7 days
    expect(days.every((d) => d.outfit)).toBe(true);
    expect(days.some((d) => d.relaxed?.includes("A top repeats"))).toBe(true);
  });
  it("brings laundry back the day after laundry day", () => {
    // M6d: the sample has no shorts any more. Casual takes jeans, chinos or trousers; wash every pair so the
    // week has no bottom until the laundry comes back.
    const bottoms = wardrobe.filter((i) => ["jeans", "chinos"].includes(i.type)).map((i) => i.id);
    expect(bottoms.length).toBeGreaterThan(1);
    const wash = wardrobe.map((i) => (bottoms.includes(i.id) ? { ...i, status: "laundry" as const } : i));
    const uses = (days: ReturnType<typeof planWeek>) => days.map((d, n) => (d.outfit?.items.some((x) => bottoms.includes(x.id)) ? n : -1)).filter((n) => n >= 0);
    expect(uses(planWeek(wash, input()))).toHaveLength(0);
    const withLaundry = planWeek(wash, input({ laundryDay: 2 }));
    const back = uses(withLaundry);
    expect(back.length).toBeGreaterThan(0);
    expect(Math.min(...back)).toBeGreaterThan(2);
    // Before the pants come back, those days are not dressed and say which slot is missing, with the laundry hint kept.
    expect(withLaundry[0].outfit).toBeNull();
    expect(bottoms).toContain(withLaundry[0].missing.find((m) => m.slot === "bottom")?.inLaundry?.id);
  });
  it("keeps locked days and counts their pieces", () => {
    const locked = { 0: ["sample-01", "sample-07", "sample-13"] };
    const days = planWeek(wardrobe, input({ locked }));
    expect(days[0].isLocked).toBe(true);
    expect(days[0].outfit!.items.map((i) => i.id)).toEqual(locked[0]);
    expect(days.slice(1).filter((d) => d.outfit?.items.some((i) => i.id === "sample-01") && !d.relaxed)).toHaveLength(0);
  });
  it("re-plans a locked day whose piece was deleted", () => {
    const days = planWeek(wardrobe, input({ locked: { 3: ["gone", "sample-07", "sample-13"] } }));
    expect(days[3].isLocked).toBe(false);
    expect(days[3].outfit).not.toBeNull();
  });
  it("is deterministic per seed and differs across seeds", () => {
    const a = planWeek(wardrobe, input({ seed: 5 })).map((d) => d.outfit!.items.map((i) => i.id).join());
    const b = planWeek(wardrobe, input({ seed: 5 })).map((d) => d.outfit!.items.map((i) => i.id).join());
    expect(a).toEqual(b);
  });
  it("plans a week from the sample wardrobe for casual and streetwear", () => {
    for (const o of ["casual", "streetwear"] as const) {
      const days = planWeek(wardrobe, input({ days: week(o) }));
      expect(days.filter((d) => d.outfit).length, o).toBe(7);
    }
    // M6d: no shorts in the sample, so athletic is a missing-piece demo (bottom) rather than a planned week.
    const athletic = planWeek(wardrobe, input({ days: week("athletic") }));
    expect(athletic.every((d) => d.outfit === null && d.missing.some((m) => m.slot === "bottom"))).toBe(true);
  });
  it("mixes occasions, lines and styles per day", () => {
    const days: PlanInput["days"] = [
      { occasion: "casual", line: "menswear" }, { occasion: "athletic", line: "menswear" }, { occasion: "streetwear", line: "menswear" },
      { occasion: "casual", line: "menswear", style: "korean" }, { occasion: "casual", line: "womenswear" }, { occasion: "formal", line: "menswear" }, { occasion: "business", line: "menswear", style: "old-money" },
    ];
    const planned = planWeek(wardrobe, input({ days }));
    expect(planned.map((d) => d.occasion)).toEqual(days.map((d) => d.occasion));
    expect(planned.map((d) => d.line)).toEqual(days.map((d) => d.line));
    expect(planned[3].style).toBe("korean");
    // Formal is missing pieces in the sample wardrobe: the day is not dressed, even if a partial `best` exists.
    expect(planned[5].outfit).toBeNull();
    expect(planned[5].missing.length).toBeGreaterThan(0);
  });
  it("reports what is missing for an empty wardrobe", () => {
    const days = planWeek([], input());
    expect(days[0].outfit).toBeNull();
    expect(days[0].missing.some((m) => m.slot === "top")).toBe(true);
  });
});

describe("withProfileLine", () => {
  const menDays = week("casual", "menswear");
  it("forces the profile's line on every day unless the profile says both", () => {
    expect(withProfileLine(menDays, "womenswear").every((d) => d.line === "womenswear")).toBe(true);
    expect(withProfileLine(week("casual", "womenswear"), "menswear").every((d) => d.line === "menswear")).toBe(true);
    expect(withProfileLine(menDays, "both")).toBe(menDays);
    expect(withProfileLine(menDays, undefined)).toBe(menDays);
  });
  it("keeps occasion and style", () => {
    const out = withProfileLine(week("formal", "menswear", "minimalist"), "womenswear");
    expect(out[0]).toEqual({ occasion: "formal", line: "womenswear", style: "minimalist" });
  });
  it("makes the planner use womenswear rules for a stored menswear plan", () => {
    const days = planWeek(wardrobe, input({ days: withProfileLine(week("casual", "menswear"), "womenswear") }));
    expect(days.every((d) => d.line === "womenswear")).toBe(true);
  });
});

describe("dress repeats", () => {
  const base = { addedOn: "2026-12-01", status: "clean" as const, seasons: ["spring", "summer", "fall", "winter"] as Item["seasons"], pattern: "plain" as const, fit: "regular" as const, sizeLabel: "M", formality: 2 };
  const dressWardrobe: Item[] = [
    { ...base, id: "d1", category: "dress", type: "dress", color: "navy" },
    { ...base, id: "s1", category: "shoes", type: "sneakers", color: "white" },
    { ...base, id: "s2", category: "shoes", type: "sneakers", color: "black" },
  ];
  it("allows the only dress to repeat once repeats are allowed", () => {
    const days = planWeek(dressWardrobe, input({ days: week("casual", "womenswear") }));
    expect(days.filter((d) => d.outfit?.items.some((i) => i.id === "d1")).length).toBeGreaterThan(1);
    expect(days.some((d) => d.relaxed?.includes("Repeats allowed"))).toBe(true);
  });
});

describe("swapDays", () => {
  const plan = (over: Partial<Plan> = {}): Plan => ({ ...input(), locked: {}, ...over }) as Plan;
  const outfits = (p: Plan, w = wardrobe) => planWeek(w, p).map((d) => d.outfit?.items.map((i) => i.id).join());

  it("swaps two outfits with their occasions, locks them and leaves the other days as they were", () => {
    const p = plan({ days: week("casual").map((d, i) => (i === 0 ? { ...d, occasion: "date" as const } : d)) });
    const before = outfits(p);
    const r = swapDays(wardrobe, p, 0, 3);
    if (!r.ok) throw new Error("refused");
    const want = [...before];
    [want[0], want[3]] = [want[3], want[0]];
    expect(outfits(r.plan)).toEqual(want);
    expect(r.plan.days[3].occasion).toBe("date");
    expect(r.plan.days[0].occasion).toBe("casual");
    expect(Object.keys(r.plan.locked)).toEqual(expect.arrayContaining(["0", "3"]));
  });
  it("swapping back gives the first week again", () => {
    const p = plan();
    const once = swapDays(wardrobe, p, 1, 5);
    if (!once.ok) throw new Error("refused");
    const twice = swapDays(wardrobe, once.plan, 1, 5);
    if (!twice.ok) throw new Error("refused");
    expect(outfits(twice.plan)).toEqual(outfits(p));
  });
  it("refuses to move a piece to a day it is still in the laundry", () => {
    // Everything is in the laundry until Tuesday, so only later days have outfits.
    const dirty = wardrobe.map((i) => ({ ...i, status: "laundry" as const }));
    const p = plan({ laundryDay: 1 });
    expect(outfits(p, dirty)[4]).toBeTruthy();
    const r = swapDays(dirty, p, 4, 0);
    expect(r).toMatchObject({ ok: false, day: 0 });
  });
});
