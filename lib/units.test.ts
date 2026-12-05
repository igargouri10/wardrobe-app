import { describe, expect, it } from "vitest";
import { cmToIn, inToCm, displayRange, toDisplay, fromDisplay } from "./units";

describe("units", () => {
  it("converts golden values", () => {
    expect(inToCm(32)).toBe(81.3);
    expect(cmToIn(81.3)).toBe(32);
    expect(cmToIn(80)).toBe(31.5);
  });
  it("round-trips inches through cm within the display step", () => {
    for (let x = 24; x <= 60; x += 0.5) expect(cmToIn(inToCm(x))).toBe(x);
  });
  it("displays in the chosen system", () => {
    expect(toDisplay(81.3, "metric")).toBe(81);
    expect(toDisplay(undefined, "us")).toBeUndefined();
    expect(fromDisplay(32, "us")).toBe(81.3);
  });
  it("keeps the inch range inside the cm range", () => {
    const r = displayRange(50, 180, "us");
    expect(inToCm(r.min)).toBeGreaterThanOrEqual(50);
    expect(inToCm(r.max)).toBeLessThanOrEqual(180);
  });
});
