import { colorInfo, typeInfo, TYPES, type Item, type Line, type OccasionId, type Profile } from "../model";
import { listingQuerySchema, queryForSlot, slotLabel, type Listing, type SlotQuery } from "../listings";
import { sizesAcrossBrands, type Confidence, type SizeChartFile } from "../fit";
import type { MissingSlot } from "../outfits";
import { rulesFor, type Slot } from "../occasions";
import type { StyleMode } from "../styles";
import type { Piece } from "./state";

/** An eBay listing as a worn piece. Colour comes from the query; the sampler may refine it later. */
export function toPiece(listing: Listing, q: { type: string; color?: string }): Piece {
  return { source: "online", listing, type: q.type, color: q.color ?? "grey", pattern: "plain" };
}

const MAX_QUERIES = 3;

/** Where a search size came from: a similar piece the person owns, or their measurements against brand size charts. */
export type SizeSource = { size: string; from: "owned" } | { size: string; from: "measurements"; confidence: Confidence };

const CONFIDENCE_RANK: Record<Confidence, number> = { High: 0, Medium: 1, Low: 2 };

/**
 * Size label from the person's measurements (M3 fit match, lib/fit.ts): the brand's size when a brand is given,
 * else the label most brands agree on among the best-confidence results. Null without measurements or a chart.
 */
export function measuredSize(type: string, profile: Profile, chart: SizeChartFile | null | undefined, brand?: string): { size: string; confidence: Confidence } | null {
  if (!chart) return null;
  // No owned pieces: an estimate from an owned piece is the "owned" source, not the measurements.
  const results = sizesAcrossBrands(type, profile, chart, []);
  const pool = brand ? results.filter((r) => r.brand === brand) : results;
  if (!pool.length) return null;
  const best = Math.min(...pool.map((r) => CONFIDENCE_RANK[r.confidence]));
  const top = pool.filter((r) => CONFIDENCE_RANK[r.confidence] === best);
  const votes = new Map<string, number>();
  for (const r of top) votes.set(r.sizeLabel, (votes.get(r.sizeLabel) ?? 0) + 1);
  const [size] = [...votes].sort((a, b) => b[1] - a[1])[0];
  if (!listingQuerySchema.shape.size.safeParse(size).success) return null;
  return { size, confidence: top[0].confidence };
}

/** Search size for a slot: a similar owned piece first, else the measurements; null when neither gives one. */
export function sizeFor(
  slot: Slot, type: string,
  ctx: { wardrobe: Item[]; profile: Profile; line: Line; chart?: SizeChartFile | null },
  brand?: string,
): SizeSource | null {
  const owned = queryForSlot({ slot, types: [type], ruleId: "size", inLaundry: null }, ctx.wardrobe, ctx.profile, ctx.line).size;
  if (owned) return { size: owned, from: "owned" };
  const measured = measuredSize(type, ctx.profile, ctx.chart, brand);
  return measured ? { size: measured.size, from: "measurements", confidence: measured.confidence } : null;
}

/** Up to 3 listing queries for a slot, from the style's types and palette, else the occasion rule's types. */
const OUTER_FALLBACK = ["track-jacket", "jacket"];

export function suggestedQueries(
  slot: Slot,
  ctx: { occasion: OccasionId; line: Line; style?: StyleMode; wardrobe: Item[]; profile: Profile; chart?: SizeChartFile | null },
): (SlotQuery & { reason: string; sizeFrom?: SizeSource })[] {
  const rules = rulesFor(ctx.occasion, ctx.line);
  // A jacket can go over any top: occasions without an outer rule (athletic) still get layer ideas.
  const fallback = slot === "outer" ? { types: OUTER_FALLBACK } : undefined;
  const rule = rules.slots.find((s) => s.slot === slot) ?? fallback;
  if (!rule) return [];
  const { style } = ctx;
  const styled = style
    ? [...(slot === "shoes" ? style.shoes : []), ...style.types].filter((t) => TYPES.find((x) => x.value === t)?.category === slot)
    : [];
  const types = [...new Set(styled.length ? styled : rule.types)].slice(0, MAX_QUERIES);
  const useStyle = !!style && styled.length > 0;
  return types.map((type, i) => {
    const color = useStyle ? style!.palette[i % Math.max(style!.palette.length, 1)] : undefined;
    const missing: MissingSlot = { slot, types: [type], ruleId: useStyle ? `style:${style!.id}` : `${rules.occasion}.${rules.line}`, inLaundry: null };
    const label = [color ? colorInfo(color)?.label : undefined, typeInfo(type)?.label ?? type].filter(Boolean).join(" ").toLowerCase();
    const reason = rule === fallback && !useStyle
      ? `Layer: ${label}`
      : `${useStyle ? style!.label : rules.label}: ${useStyle ? label : slotLabel(missing)}`;
    const sizeFrom = sizeFor(slot, type, ctx) ?? undefined;
    return {
      ...queryForSlot(missing, ctx.wardrobe, ctx.profile, ctx.line),
      ...(sizeFrom ? { size: sizeFrom.size, sizeFrom } : {}),
      ...(color ? { color } : {}),
      reason,
    };
  });
}
