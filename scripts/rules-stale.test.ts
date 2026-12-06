import { describe, expect, it } from "vitest";
import { staleSources } from "./rules-stale.mjs";

const day = (n: number) => new Date(Date.UTC(2026, 11, 6) - n * 86_400_000).toISOString().slice(0, 10);
const book = (...ages: number[]) => [
  { file: "casual.menswear.json", sources: Object.fromEntries(ages.map((a, i) => [`S${i + 1}`, { checked_on: day(a) }])) },
];

describe("staleSources", () => {
  it("returns a source checked 121 days ago", () => {
    expect(staleSources(book(121), "2026-12-06")).toEqual([{ file: "casual.menswear.json", sourceId: "S1", checked_on: day(121) }]);
  });
  it("skips a source checked 119 days ago and exactly 120", () => {
    expect(staleSources(book(119, 120), "2026-12-06")).toEqual([]);
  });
  it("lists only the stale ones across files", () => {
    const rb = [...book(10, 200), { file: "b.json", sources: { S1: { checked_on: day(300) } } }];
    expect(staleSources(rb, "2026-12-06").map((s: { file: string; sourceId: string }) => `${s.file}:${s.sourceId}`)).toEqual(["casual.menswear.json:S2", "b.json:S1"]);
  });
  it("respects a custom maxDays", () => {
    expect(staleSources(book(30), "2026-12-06", 20)).toHaveLength(1);
  });
});
