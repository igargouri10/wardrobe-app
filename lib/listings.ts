import { z } from "zod";
import { BRANDS, COLORS, TYPES, colorInfo, type Item } from "./model";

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

/** Keywords for the search box: brand, men's, type, color. */
export function keywords(q: ListingQuery): string {
  const type = TYPES.find((t) => t.value === q.type)!.label;
  const color = q.color ? colorInfo(q.color)?.label : undefined;
  return [q.brand, "men's", color, type].filter(Boolean).join(" ");
}

/** Plain eBay search link: the fallback when the API route is off or over quota. */
export function ebaySearchUrl(q: ListingQuery): string {
  return `https://www.ebay.com/sch/i.html?${new URLSearchParams({ _nkw: `${keywords(q)} ${q.size}` })}`;
}
