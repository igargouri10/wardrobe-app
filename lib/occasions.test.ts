import { describe, expect, it } from "vitest";
import fixture from "./fixtures/occasion.casual.menswear.json";
import { LINES, OCCASION_IDS, OCCASIONS, RULE_FILES, occasionSchema, rulesFor, rulesLastChecked, validateRulebook } from "./occasions";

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
  it("flags a oneOf option naming a slot the file does not define", () => {
    const f = clone();
    f.slots = f.slots.filter((s: { slot: string }) => s.slot !== "dress");
    f.slots.push({ slot: "top", required: true, types: ["t-shirt"], oneOf: [["top", "bottom"], ["dress"]], why: "R1" });
    expect(validateRulebook([f]).join()).toMatch(/oneOf names slot "dress"/);
  });
  it("flags an impossible date", () => {
    const f = clone();
    f.sources.S1.checked_on = "2025-13-45";
    expect(validateRulebook([f]).join()).toMatch(/does not exist/);
    f.sources.S1.checked_on = "2026-02-30";
    expect(validateRulebook([f]).join()).toMatch(/does not exist/);
  });
  it("flags formality min above max", () => {
    const f = clone();
    f.formality = [4, 2];
    expect(validateRulebook([f]).join()).toMatch(/formality min 4 is above max 2/);
  });
  it("flags an unknown palette color", () => {
    const f = clone();
    f.palette.prefer.push("chartreuse");
    expect(validateRulebook([f]).join()).toMatch(/palette color "chartreuse"/);
  });
  it("counts publishers only over sources that rules cite", () => {
    const f = clone();
    f.rules.R2.source = "S1";
    f.rules.R4.source = "S1";
    const problems = validateRulebook([f]).join();
    expect(problems).toMatch(/publishers/);
  });
  it("flags an orphan source no rule cites", () => {
    const f = clone();
    f.sources.S3 = { ...f.sources.S2, url: "https://example.net/three" };
    expect(validateRulebook([f]).join()).toMatch(/source S3 is not cited/);
  });
  it("rulesFor finds a real pair and throws for an impossible one; lastChecked is the latest checked_on", () => {
    expect(rulesFor("formal", "womenswear").label).toBe("Formal");
    expect(() => rulesFor("picnic" as never, "menswear")).toThrow(/picnic\/menswear/);
    expect(rulesLastChecked()).toBe("2026-12-06");
  });
  it("rulebook is complete", () => {
    expect(validateRulebook(RULE_FILES)).toEqual([]);
    for (const o of OCCASION_IDS) for (const l of LINES) expect(() => rulesFor(o, l)).not.toThrow();
    expect(OCCASIONS).toHaveLength(OCCASION_IDS.length * LINES.length);
  });
});
