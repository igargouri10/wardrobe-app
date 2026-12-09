// Server-only eBay Browse client. Imported by app/api/listings/route.ts; never by a client component
// (the credentials come from server env vars, which Next does not expose to the browser).
import { ebayCategory, keywords, titleFits, type Listing, type ListingQuery, type ListingsResponse } from "./listings";

type Fetch = typeof fetch;

export interface EbayConfig {
  clientId: string;
  clientSecret: string;
  env: "production" | "sandbox";
}

// EBAY_API_ROOT points at a local mock in CI (server config, never user input).
const root = (env: EbayConfig["env"]) =>
  process.env.EBAY_API_ROOT || (env === "sandbox" ? "https://api.sandbox.ebay.com" : "https://api.ebay.com");
const SCOPE = "https://api.ebay.com/oauth/api_scope";

/** Client-credentials token, cached until a minute before it expires. */
export function tokenSource(cfg: EbayConfig, f: Fetch = fetch, now = () => Date.now()) {
  let cached: { token: string; until: number } | null = null;
  return async (): Promise<string> => {
    if (cached && cached.until > now()) return cached.token;
    const res = await f(`${root(cfg.env)}/identity/v1/oauth2/token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString("base64")}`,
      },
      body: new URLSearchParams({ grant_type: "client_credentials", scope: SCOPE }),
    });
    if (!res.ok) throw new EbayError(`token ${res.status}`);
    const body = (await res.json()) as { access_token: string; expires_in: number };
    cached = { token: body.access_token, until: now() + (body.expires_in - 60) * 1000 };
    return cached.token;
  };
}

export class EbayError extends Error {}

/** Floor of $5 keeps $0.99 junk (labels, patches) out of a cheapest-first list. The cap never goes below it. */
const MIN_PRICE = 5;
const FILTER = (max: number) =>
  `price:[${Math.min(MIN_PRICE, max)}..${max}],priceCurrency:USD,buyingOptions:{FIXED_PRICE},conditions:{NEW},deliveryCountry:US`;

/** "32 in" -> "32", "US 10" -> "10", "m" -> "M": compares eBay size values with ours. */
export const sizeKey = (s: string) => s.toUpperCase().replace(/^US\s*/, "").replace(/\s*(IN|INCH|INCHES|")$/, "").replace(/\s+/g, "");

interface Distribution { localizedAspectName: string; aspectValueDistributions?: { localizedAspectValue: string }[] }
interface Refinement { dominantCategoryId?: string; aspectDistributions?: Distribution[] }

/** The size aspect eBay uses for this category ("Size", "Waist Size", "US Shoe Size"...) and its value for our label. */
export function pickSize(ref: Refinement, size: string): { aspect: string; value: string } | null {
  const want = sizeKey(size);
  const aspects = (ref.aspectDistributions ?? []).filter((a) => /size/i.test(a.localizedAspectName) && !/type/i.test(a.localizedAspectName));
  aspects.sort((a, b) => Number(/^(us )?(shoe |waist )?size$/i.test(b.localizedAspectName)) - Number(/^(us )?(shoe |waist )?size$/i.test(a.localizedAspectName)));
  for (const a of aspects) {
    const v = a.aspectValueDistributions?.find((d) => sizeKey(d.localizedAspectValue) === want);
    if (v) return { aspect: a.localizedAspectName, value: v.localizedAspectValue };
  }
  return null;
}

interface Summary {
  itemId: string; title: string; itemWebUrl: string; condition?: string;
  price?: { value: string; currency: string };
  shippingOptions?: { shippingCost?: { value: string }; shippingCostType?: string }[];
  seller?: { feedbackPercentage?: string };
  image?: { imageUrl?: string };
}

/** Only eBay's own image host is kept: the try-on page loads it as a texture. */
const safeImage = (u?: string) => (u?.startsWith("https://i.ebayimg.com/") ? u : null);

export function toListing(s: Summary): Listing | null {
  if (!s.price || !s.itemWebUrl?.startsWith("https://")) return null;
  const ship = s.shippingOptions?.[0];
  const shipping = ship?.shippingCostType === "CALCULATED" || !ship?.shippingCost ? null : Number(ship.shippingCost.value);
  return {
    id: s.itemId,
    title: s.title,
    price: Number(s.price.value),
    shipping,
    currency: s.price.currency,
    condition: s.condition ?? "New",
    url: s.itemWebUrl,
    imageUrl: safeImage(s.image?.imageUrl),
    sellerFeedback: s.seller?.feedbackPercentage ? Number(s.seller.feedbackPercentage) : null,
  };
}

/** Total price (unknown shipping last), then seller feedback. */
export function rank(ls: Listing[]): Listing[] {
  const total = (l: Listing) => (l.shipping === null ? Infinity : l.price + l.shipping);
  return [...ls].sort((a, b) => total(a) - total(b) || a.price - b.price || (b.sellerFeedback ?? 0) - (a.sellerFeedback ?? 0));
}

/**
 * Two calls: (1) keyword search with ASPECT_REFINEMENTS to learn eBay's category and size
 * aspect, (2) the same search filtered to that size, new, fixed price, under the cap, sorted by
 * price + shipping. If eBay has no matching size value, returns the unfiltered results and says so.
 */
export async function searchListings(q: ListingQuery, cfg: EbayConfig, token: () => Promise<string>, f: Fetch = fetch, limit = 12): Promise<ListingsResponse & { calls: number }> {
  const base = `${root(cfg.env)}/buy/browse/v1/item_summary/search`;
  const headers = async () => ({
    Authorization: `Bearer ${await token()}`,
    "X-EBAY-C-MARKETPLACE-ID": "EBAY_US",
    "X-EBAY-C-ENDUSERCTX": "contextualLocation=country%3DUS",
  });
  const get = async (params: Record<string, string>) => {
    const res = await f(`${base}?${new URLSearchParams(params)}`, { headers: await headers() });
    if (!res.ok) throw new EbayError(`search ${res.status}`);
    return res.json() as Promise<{ itemSummaries?: Summary[]; refinement?: Refinement }>;
  };
  const hint = ebayCategory(q.type, q.line);
  const common = { q: keywords(q), filter: FILTER(q.maxPrice), sort: "price", limit: String(limit), ...(hint ? { category_ids: hint } : {}) };
  const first = await get({ ...common, fieldgroups: "ASPECT_REFINEMENTS,MATCHING_ITEMS" });
  const cat = first.refinement?.dominantCategoryId ?? hint;
  const size = cat && first.refinement ? pickSize(first.refinement, q.size) : null;
  let items = first.itemSummaries ?? [];
  let calls = 1;
  if (cat && size) {
    const esc = (v: string) => v.replace(/[|{}]/g, "");
    const second = await get({ ...common, category_ids: cat, aspect_filter: `categoryId:${cat},${esc(size.aspect)}:{${esc(size.value)}}` });
    items = second.itemSummaries ?? [];
    calls = 2;
  }
  return {
    listings: rank(items.map(toListing).filter((l): l is Listing => !!l && titleFits(q.type, l.title))),
    sizeFiltered: !!size,
    fetchedAt: new Date().toISOString(),
    calls,
  };
}
