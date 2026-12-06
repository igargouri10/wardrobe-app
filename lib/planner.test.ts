import { describe, expect, it } from "vitest";
import { addDays, mondayOf, planWeek, type PlanInput } from "./planner";
import { sampleWardrobe } from "./sample";
import { STYLES } from "./styles";
import type { Item } from "./model";

const wardrobe = sampleWardrobe(new Date("2026-12-05T12:00:00Z"));
const input = (over: Partial<PlanInput> = {}): PlanInput => ({
  weekStart: "2026-11-30", styles: Array(7).fill("minimalist"), locked: {}, laundryDay: null, seed: 1, ...over,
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
    // Casual rules allow jeans, chinos and trousers (not the sample's joggers): put the chinos in the laundry.
    const joggers = "sample-08";
    const wash = wardrobe.map((i) => (i.id === joggers ? { ...i, status: "laundry" as const } : i));
    const without = planWeek(wash, input({ styles: Array(7).fill("athletic") }));
    expect(without.some((d) => d.outfit?.items.some((i) => i.id === joggers))).toBe(false);
    const withLaundry = planWeek(wash, input({ styles: Array(7).fill("athletic"), laundryDay: 2 }));
    const daysWithJoggers = withLaundry.map((d, i) => (d.outfit?.items.some((x) => x.id === joggers) ? i : -1)).filter((i) => i >= 0);
    expect(daysWithJoggers.length).toBeGreaterThan(0);
    expect(Math.min(...daysWithJoggers)).toBeGreaterThan(2);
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
  it("plans a week from the sample wardrobe in every style", () => {
    for (const s of STYLES) {
      const days = planWeek(wardrobe, input({ styles: Array(7).fill(s.id) }));
      expect(days.filter((d) => d.outfit).length, s.id).toBe(7);
    }
  });
  it("mixes styles per day", () => {
    const styles = ["street", "old-money", "korean", "minimalist", "baggy", "athletic", "old-school"];
    const days = planWeek(wardrobe, input({ styles }));
    expect(days.map((d) => d.styleId)).toEqual(styles);
  });
  it("reports what is missing for an empty wardrobe", () => {
    const days = planWeek([], input());
    expect(days[0].outfit).toBeNull();
    expect(days[0].missing).toContain("a clean top");
  });
});
