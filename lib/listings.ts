import { z } from "zod";
import { BRANDS, COLORS, LINES, TYPES, colorInfo, typeInfo, type Item, type Line, type Profile } from "./model";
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
  /** Menswear or womenswear: picks eBay's men's or women's category. A label, never body data. */
  line: z.enum(LINES).optional(),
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
// profile is part of the agreed signature; the size comes from owned pieces only (no body measurements are sent).
// The line goes out as a label so eBay searches the men's or women's category.
export function queryForSlot(m: MissingSlot, wardrobe: Item[], _profile: Profile, line: Line): SlotQuery {
  const type = m.types[0];
  const same = wardrobe.filter((i) => i.category === m.slot);
  const rank = (i: Item) => (i.type === type ? 0 : 1) + (i.status === "worn_out" ? 2 : 0);
  const like = [...same].sort((a, b) => rank(a) - rank(b))[0];
  const size = like ? (like.category === "bottom" && like.waistIn ? String(like.waistIn) : like.sizeLabel).slice(0, 20) : undefined;
  const ok = size && listingQuerySchema.shape.size.safeParse(size).success ? size : undefined;
  return { type, ...(ok ? { size: ok } : {}), maxPrice: 150, line };
}

/** Keywords for the search box: brand, color, type. No gendered word: the line is not part of the query. */
export function keywords(q: SlotQuery): string {
  const type = TYPES.find((t) => t.value === q.type)!.label;
  const color = q.color ? colorInfo(q.color)?.label : undefined;
  return [q.brand, color, type].filter(Boolean).join(" ");
}

/** Plain eBay search link: the fallback when the API route is off or over quota. */
export function ebaySearchUrl(q: SlotQuery): string {
  const cat = ebayCategory(q.type, q.line);
  return `https://www.ebay.com/sch/i.html?${new URLSearchParams({ _nkw: [keywords(q), q.size].filter(Boolean).join(" "), ...(cat ? { _sacat: cat } : {}) })}`;
}

/**
 * eBay US category ids (Browse API `category_ids`) per line. Without one, a keyword like "jacket" matches
 * pet clothes, repair tape and address labels. Types not listed fall back to the line's whole clothing or
 * shoe category; accessories get none (bags, belts and hats live in many categories).
 */
const CATEGORY = {
  menswear: { clothing: "1059", shoes: "93427", coat: "57988", sweater: "11484", pants: "57989", jeans: "11483", shorts: "15689" },
  womenswear: { clothing: "15724", shoes: "3034", coat: "63862", sweater: "63866", pants: "63863", jeans: "11554", shorts: "11555", skirt: "63864", dress: "63861" },
} as const;

const BY_TYPE: Record<string, string> = {
  jacket: "coat", coat: "coat", "track-jacket": "coat", cardigan: "sweater", sweater: "sweater",
  jeans: "jeans", chinos: "pants", trousers: "pants", cargo: "pants", joggers: "pants", sweatpants: "pants", leggings: "pants",
  shorts: "shorts", skirt: "skirt", dress: "dress",
};

/** The eBay category id to restrict a search to, or undefined when the line or type gives no safe choice. */
export function ebayCategory(type: string, line?: Line): string | undefined {
  if (!line) return undefined;
  const cats = CATEGORY[line] as Record<string, string>;
  const cat = TYPES.find((t) => t.value === type)?.category;
  const key = BY_TYPE[type];
  if (key && cats[key]) return cats[key];
  if (cat === "shoes") return cats.shoes;
  if (cat === "accessory") return undefined;
  return cats.clothing;
}

/** Words a listing title must contain for each garment kind. Sellers file patches, patterns and prints under clothing categories. */
const TITLE_WORDS: Record<string, RegExp> = {
  jacket: /jacket|coat|parka|bomber|windbreaker|anorak|puffer|vest|blazer|outerwear|hoodie|fleece/i,
  coat: /coat|parka|trench|peacoat|overcoat|jacket|puffer/i,
  cardigan: /cardigan|cardi|sweater/i,
  sweater: /sweater|jumper|pullover|knit/i,
  jeans: /jeans|denim/i,
  shoes: /shoe|sneaker|boot|loafer|oxford|derby|sandal|heel|flat|trainer|runner/i,
};

/** True when the title names the garment (types without a rule always pass). */
export function titleFits(type: string, title: string): boolean {
  const re = TITLE_WORDS[type] ?? (TYPES.find((t) => t.value === type)?.category === "shoes" ? TITLE_WORDS.shoes : undefined);
  return !re || re.test(title);
}
