import type { Line, OccasionId, Plan, PlanV2 } from "./model";

// Style modes became occasions in M6 (spec §6.6). Old plans keep working: each day's style maps to
// the nearest occasion, keeping the style as an optional refinement where it still exists.
export const STYLE_TO_OCCASION: Record<string, { occasion: OccasionId; style?: string }> = {
  street: { occasion: "streetwear" },
  athletic: { occasion: "athletic" },
  "old-money": { occasion: "business", style: "old-money" },
  minimalist: { occasion: "casual", style: "minimalist" },
  korean: { occasion: "casual", style: "korean" },
  baggy: { occasion: "casual", style: "baggy" },
  "old-school": { occasion: "casual", style: "old-school" },
};

/** The line a migrated plan uses: the profile's choice, menswear for "both" (or anything else). */
export const defaultLine = (outfitsFor: string | undefined): Line => (outfitsFor === "womenswear" ? "womenswear" : "menswear");

const hasOwn = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

export function migratePlan(old: Omit<PlanV2, "styles"> & { styles: string[] }, outfitsFor?: string): Plan {
  const line = defaultLine(outfitsFor);
  const { styles, ...rest } = old;
  return {
    ...rest,
    days: Array.from({ length: 7 }, (_, i) => {
      const id = styles[i];
      const hit = typeof id === "string" && hasOwn(STYLE_TO_OCCASION, id) ? STYLE_TO_OCCASION[id] : { occasion: "casual" as const };
      return { ...hit, line };
    }),
  };
}
