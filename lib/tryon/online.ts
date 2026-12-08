import { colorInfo, typeInfo, TYPES, type Item, type Line, type OccasionId, type Profile } from "../model";
import { queryForSlot, slotLabel, type Listing, type SlotQuery } from "../listings";
import type { MissingSlot } from "../outfits";
import { rulesFor, type Slot } from "../occasions";
import type { StyleMode } from "../styles";
import type { Piece } from "./state";

/** An eBay listing as a worn piece. Colour comes from the query; the sampler may refine it later. */
export function toPiece(listing: Listing, q: { type: string; color?: string }): Piece {
  return { source: "online", listing, type: q.type, color: q.color ?? "grey", pattern: "plain" };
}

const MAX_QUERIES = 3;

/** Up to 3 listing queries for a slot, from the style's types and palette, else the occasion rule's types. */
export function suggestedQueries(
  slot: Slot,
  ctx: { occasion: OccasionId; line: Line; style?: StyleMode; wardrobe: Item[]; profile: Profile },
): (SlotQuery & { reason: string })[] {
  const rules = rulesFor(ctx.occasion, ctx.line);
  const rule = rules.slots.find((s) => s.slot === slot);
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
    const reason = `${useStyle ? style!.label : rules.label}: ${useStyle ? label : slotLabel(missing)}`;
    return { ...queryForSlot(missing, ctx.wardrobe, ctx.profile, ctx.line), ...(color ? { color } : {}), reason };
  });
}
