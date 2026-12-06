import { OCCASIONS, type Line, type OccasionId, type Slot } from "./occasions";
import type { Item } from "./model";
import { suggest } from "./outfits";
import { localToday } from "./dates";

export interface Gap { occasion: OccasionId; line: Line; slot: Slot; types: string[] }

/** Occasions the wardrobe cannot dress for: the first required slot with no piece owned (laundry counts as owned). */
export function wardrobeGaps(wardrobe: Item[], line: Line | "both", date = localToday()): Gap[] {
  const gaps: Gap[] = [];
  for (const rules of OCCASIONS) {
    if (line !== "both" && rules.line !== line) continue;
    const { missing } = suggest(wardrobe, { rules, date, wearLog: [] });
    const first = missing.find((m) => !m.inLaundry);
    if (!first) continue;
    gaps.push({ occasion: rules.occasion, line: rules.line, slot: first.slot, types: first.types });
  }
  return gaps;
}
