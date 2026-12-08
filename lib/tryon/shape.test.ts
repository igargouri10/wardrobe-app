import { describe, expect, it } from "vitest";
import { shapeWeights } from "./shape";

const zero = { "bust-incr": 0, "bust-decr": 0, "waist-incr": 0, "waist-decr": 0, "hips-incr": 0, "hips-decr": 0 };

describe("shapeWeights", () => {
  it("no measurements: every key 0", () => {
    expect(shapeWeights("menswear", {})).toEqual(zero);
  });
  it("reference measurements: every key 0", () => {
    expect(shapeWeights("menswear", { chestCm: 98, waistCm: 84, hipsCm: 98 })).toEqual(zero);
    expect(shapeWeights("womenswear", { chestCm: 90, waistCm: 72, hipsCm: 98 })).toEqual(zero);
  });
  it("10 cm per full key, on the incr or decr side", () => {
    expect(shapeWeights("menswear", { chestCm: 103, waistCm: 79 })).toEqual({ ...zero, "bust-incr": 0.5, "waist-decr": 0.5 });
    expect(shapeWeights("womenswear", { hipsCm: 108 })).toEqual({ ...zero, "hips-incr": 1 });
  });
  it("clamps beyond ±10 cm", () => {
    expect(shapeWeights("menswear", { chestCm: 140, hipsCm: 60 })).toEqual({ ...zero, "bust-incr": 1, "hips-decr": 1 });
  });
  it("uses the line's reference", () => {
    expect(shapeWeights("womenswear", { chestCm: 98 })["bust-incr"]).toBeCloseTo(0.8);
    expect(shapeWeights("menswear", { chestCm: 98 })["bust-incr"]).toBe(0);
  });
});
