import { z } from "zod";
import { BRANDS, COLORS, TYPES, colorInfo, typeInfo, type Item, type Line, type Profile } from "./model";
import type { MissingSlot } from "./outfits";

/**
 * What the browser sends to /api/listings. Allow-list only: garment type, size label,
 * color, brand and a price cap. Body measurements are never part of a query.
 */
export const listingQuerySchema = z.object({
  type: z.enum(TYPES.map((t) => t.value) as [string, ...string[]]),
  size: z.string().trim().min(1).max(20).regex(/^[\w .\/-]+$/),
  color: z.enum(COLORS.map((c) => c.value) as [string, ...string[]]).optional(),
  brand: z.enum(BRANDS as unknown as [string, ...string[]]).optional(),
  maxPrice: z.coerce.number().int().min(1).max(1000).default(150),
});
export type ListingQuery = z.infer<typeof listingQuerySchema>;

export interface Listing {
  id: string;
  title: string;
  price: number;
  shipping: number | null; // null when eBay calculates it at checkout
  currency: string;
  condition: string;
  url: string; // the listing on eBay: checkout happens there
  imageUrl: string | null; // https://i.ebayimg.com/... only
  sellerFeedback: number | null; // percent
}

export interface ListingsResponse {
  listings: Listing[];
  sizeFiltered: boolean; // false when eBay had no matching size value: check size on the listing
  fetchedAt: string;
}

/** Query for a replacement of one item. Only labels leave the browser. */
export function queryFor(item: Item): ListingQuery {
  const size = item.category === "bottom" && item.waistIn ? String(item.waistIn) : item.sizeLabel;
  return listingQuerySchema.parse({
    type: item.type,
    size: size.slice(0, 20),
    color: item.color,
    brand: (BRANDS as readonly string[]).includes(item.brand ?? "") ? item.brand : undefined,
  });
}

/** A query for a piece the person does not own yet: the size is left out when no owned piece suggests one. */
export type SlotQuery = Omit<ListingQuery, "size"> & { size?: string };

/** Lower-case name of the piece a missing slot asks for ("loafers", "suit jacket"). */
export const slotLabel = (m: Pick<MissingSlot, "types">) => (typeInfo(m.types[0])?.label ?? m.types[0]).toLowerCase();

/**
 * Query for a piece missing from the wardrobe. Type = the rule's first type; size = the size label of the most
 * similar owned piece (same type, else same category). No brand or color. Only labels leave the browser.
 */
// profile and line are part of the agreed signature; today the size comes from owned pieces only (no body measurements are sent).
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function queryForSlot(m: MissingSlot, wardrobe: Item[], _profile: Profile, _line: Line): SlotQuery {
  const type = m.types[0];
  const same = wardrobe.filter((i) => i.category === m.slot);
  const rank = (i: Item) => (i.type === type ? 0 : 1) + (i.status === "worn_out" ? 2 : 0);
  const like = [...same].sort((a, b) => rank(a) - rank(b))[0];
  const size = like ? (like.category === "bottom" && like.waistIn ? String(like.waistIn) : like.sizeLabel).slice(0, 20) : undefined;
  const ok = size && listingQuerySchema.shape.size.safeParse(size).success ? size : undefined;
  return { type, ...(ok ? { size: ok } : {}), maxPrice: 150 };
}

/** Keywords for the search box: brand, color, type. No gendered word: the line is not part of the query. */
export function keywords(q: SlotQuery): string {
  const type = TYPES.find((t) => t.value === q.type)!.label;
  const color = q.color ? colorInfo(q.color)?.label : undefined;
  return [q.brand, color, type].filter(Boolean).join(" ");
}

/** Plain eBay search link: the fallback when the API route is off or over quota. */
export function ebaySearchUrl(q: SlotQuery): string {
  return `https://www.ebay.com/sch/i.html?${new URLSearchParams({ _nkw: [keywords(q), q.size].filter(Boolean).join(" ") })}`;
}
