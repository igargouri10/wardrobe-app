import type { Line, Profile } from "../model";

export const SHAPE_KEYS = ["bust-incr", "bust-decr", "waist-incr", "waist-decr", "hips-incr", "hips-decr"] as const;
export type ShapeKey = (typeof SHAPE_KEYS)[number];

// Neutral reference (cm) for each line's base mesh; ±10 cm from it is the full incr or decr key.
const REFERENCE: Record<Line, { bust: number; waist: number; hips: number }> = {
  menswear: { bust: 98, waist: 84, hips: 98 },
  womenswear: { bust: 90, waist: 72, hips: 98 },
};
const FULL_KEY_CM = 10;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** Morph weights for the body's shape keys from the profile's chest, waist and hips. Missing measurements give 0. */
export function shapeWeights(line: Line, profile: Pick<Profile, "chestCm" | "waistCm" | "hipsCm">): Record<ShapeKey, number> {
  const ref = REFERENCE[line];
  const out = Object.fromEntries(SHAPE_KEYS.map((k) => [k, 0])) as Record<ShapeKey, number>;
  const set = (part: "bust" | "waist" | "hips", cm: number | undefined) => {
    if (cm === undefined) return;
    const d = (cm - ref[part]) / FULL_KEY_CM;
    out[`${part}-incr`] = clamp01(d);
    out[`${part}-decr`] = clamp01(-d);
  };
  set("bust", profile.chestCm);
  set("waist", profile.waistCm);
  set("hips", profile.hipsCm);
  return out;
}
