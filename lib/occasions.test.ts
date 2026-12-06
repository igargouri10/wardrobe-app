import { describe, expect, it } from "vitest";
import fixture from "./fixtures/occasion.casual.menswear.json";
import { OCCASIONS, occasionSchema, rulesFor, rulesLastChecked, validateRulebook } from "./occasions";

const clone = () => structuredClone(fixture) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

describe("occasion rules", () => {
  it("fixture parses", () => {
    expect(occasionSchema.safeParse(fixture).success).toBe(true);
    expect(validateRulebook([fixture])).toEqual([]);
  });
  it("flags a why pointing at a missing rule id", () => {
    const f = clone();
    f.slots[0].why = "R99";
    expect(validateRulebook([f]).join()).toMatch(/R99/);
  });
  it("flags a rule pointing at a missing source id", () => {
    const f = clone();
    f.rules.R1.source = "S9";
    expect(validateRulebook([f]).join()).toMatch(/S9/);
  });
  it("flags fewer than 2 distinct publishers", () => {
    const f = clone();
    f.sources.S2.publisher = f.sources.S1.publisher;
    expect(validateRulebook([f]).join()).toMatch(/publishers/);
  });
  it("flags a source published more than 24 months before checked_on", () => {
    const f = clone();
    f.sources.S1.published = "2024-01-01";
    expect(validateRulebook([f]).join()).toMatch(/24 months/);
    f.sources.S1.updated = "2026-01-01";
    expect(validateRulebook([f])).toEqual([]);
  });
  it("flags an unknown type", () => {
    const f = clone();
    f.slots[0].types.push("spacesuit");
    expect(validateRulebook([f]).join()).toMatch(/unknown type/);
  });
  it("flags a non-https source url", () => {
    const f = clone();
    f.sources.S1.url = "http://example.com/one";
    expect(validateRulebook([f]).join()).toMatch(/https/);
  });
  it("accepts oneOf slot alternatives", () => {
    const f = clone();
    f.slots.push({ slot: "dress", required: true, types: ["dress"], oneOf: [["dress"], ["top", "bottom"]], why: "R1" });
    expect(validateRulebook([f])).toEqual([]);
  });
  it("rulesFor throws for a missing pair; lastChecked is empty with no files", () => {
    if (OCCASIONS.length === 0) {
      expect(() => rulesFor("casual", "menswear")).toThrow(/casual\/menswear/);
      expect(rulesLastChecked()).toBe("");
    }
  });
  it.todo("rulebook is complete");
});
