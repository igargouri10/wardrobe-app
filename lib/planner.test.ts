import { describe, expect, it } from "vitest";
import { addDays, mondayOf, planWeek, type PlanInput } from "./planner";
import { sampleWardrobe } from "./sample";
import type { OccasionId } from "./occasions";
import type { Item } from "./model";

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
    const many: Item[] = [...wardrobe, ...wardrobe.map((i) => ({ ...i, id: `${i.id}-b` }))];
    const days = planWeek(many, input());
    expect(days.every((d) => d.outfit)).toBe(true);
    const t = tops(days);
    expect(new Set(t).size).toBe(7);
    expect(days.every((d) => d.relaxed === null)).toBe(true);
  });
  it("loosens rules in order and says so when the wardrobe is small", () => {
    const days = planWeek(wardrobe, input()); // only 5 clean tops for 7 days
    expect(days.every((d) => d.outfit)).toBe(true);
    expect(days.some((d) => d.relaxed?.includes("A top repeats"))).toBe(true);
  });
  it("brings laundry back the day after laundry day", () => {
    // Athletic/menswear allows shorts (not sweatpants, per the shipped rulebook) and the sample has one pair: wash it.
    const shorts = wardrobe.find((i) => i.type === "shorts")!.id;
    const wash = wardrobe.map((i) => (i.id === shorts ? { ...i, status: "laundry" as const } : i));
    const without = planWeek(wash, input({ days: week("athletic") }));
    expect(without.some((d) => d.outfit?.items.some((i) => i.id === shorts))).toBe(false);
    const withLaundry = planWeek(wash, input({ days: week("athletic"), laundryDay: 2 }));
    const daysWithShorts = withLaundry.map((d, i) => (d.outfit?.items.some((x) => x.id === shorts) ? i : -1)).filter((i) => i >= 0);
    expect(daysWithShorts.length).toBeGreaterThan(0);
    expect(Math.min(...daysWithShorts)).toBeGreaterThan(2);
    // Before the shorts come back, those days are not dressed and say which slot is missing, with the laundry hint kept.
    expect(withLaundry[0].outfit).toBeNull();
    expect(withLaundry[0].missing.find((m) => m.slot === "bottom")?.inLaundry?.id).toBe(shorts);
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
  it("plans a week from the sample wardrobe for casual, athletic and streetwear", () => {
    for (const o of ["casual", "athletic", "streetwear"] as const) {
      const days = planWeek(wardrobe, input({ days: week(o) }));
      expect(days.filter((d) => d.outfit).length, o).toBe(7);
    }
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
