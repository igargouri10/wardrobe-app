import { describe, expect, it, vi } from "vitest";
import { pickSize, rank, searchListings, sizeKey, toListing, tokenSource, type EbayConfig } from "./ebay";
import { dailyCap, rateLimiter, ttlCache } from "./guard";
import { ebaySearchUrl, keywords, listingQuerySchema, queryFor } from "./listings";
import type { Item } from "./model";

const cfg: EbayConfig = { clientId: "id", clientSecret: "secret", env: "sandbox" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
const summary = (id: string, price: string, ship?: string, type = "FIXED", fb = "99.5") => ({
  itemId: id, title: `Item ${id}`, itemWebUrl: `https://www.ebay.com/itm/${id}`, condition: "New with tags",
  price: { value: price, currency: "USD" },
  shippingOptions: ship === undefined ? [] : [{ shippingCost: { value: ship }, shippingCostType: type }],
  seller: { feedbackPercentage: fb },
});

describe("listing query", () => {
  it("accepts only allow-listed fields and drops anything else", () => {
    const q = listingQuerySchema.parse({ type: "jeans", size: "32", color: "indigo", brand: "Levi's", waistCm: "83" });
    expect(q).toEqual({ type: "jeans", size: "32", color: "indigo", brand: "Levi's", maxPrice: 150 });
    expect(listingQuerySchema.safeParse({ type: "spacesuit", size: "M" }).success).toBe(false);
    expect(listingQuerySchema.safeParse({ type: "jeans", size: "<script>" }).success).toBe(false);
    expect(listingQuerySchema.safeParse({ type: "jeans", size: "32", maxPrice: "5000" }).success).toBe(false);
  });
  it("builds from an item using labels only (waist for bottoms)", () => {
    const item = { id: "a", category: "bottom", type: "jeans", color: "indigo", pattern: "plain",
      sizeLabel: "32W x 30L", waistIn: 32, inseamIn: 30, fit: "slim", brand: "Levi's", formality: 2 } as Item;
    const q = queryFor(item);
    expect(q.size).toBe("32");
    expect(keywords(q)).toBe("Levi's Indigo denim Jeans");
    expect(keywords({ type: "heels", maxPrice: 150 })).toBe("Heels"); // no gendered word, so womenswear searches read right
    expect(ebaySearchUrl(q)).toMatch(/^https:\/\/www\.ebay\.com\/sch\/i\.html\?_nkw=Levi%27s/);
  });
});

describe("size matching", () => {
  it("normalizes eBay values", () => {
    expect(sizeKey("32 in")).toBe("32");
    expect(sizeKey("US 10")).toBe("10");
    expect(sizeKey("m")).toBe("M");
  });
  it("prefers the plain size aspect and skips 'Size Type'", () => {
    const ref = { aspectDistributions: [
      { localizedAspectName: "Size Type", aspectValueDistributions: [{ localizedAspectValue: "Regular" }] },
      { localizedAspectName: "Inseam", aspectValueDistributions: [{ localizedAspectValue: "32 in" }] },
      { localizedAspectName: "Waist Size", aspectValueDistributions: [{ localizedAspectValue: "32 in" }] },
    ] };
    expect(pickSize(ref, "32")).toEqual({ aspect: "Waist Size", value: "32 in" });
    expect(pickSize(ref, "40")).toBeNull();
  });
});

describe("listings", () => {
  it("parses shipping, treats calculated shipping as unknown, rejects non-https links", () => {
    expect(toListing(summary("1", "20.00", "5.00"))).toMatchObject({ price: 20, shipping: 5, sellerFeedback: 99.5 });
    expect(toListing(summary("2", "20.00", "0.00", "CALCULATED"))!.shipping).toBeNull();
    expect(toListing({ ...summary("3", "1"), itemWebUrl: "javascript:alert(1)" })).toBeNull();
  });
  it("keeps only ebayimg https image urls", () => {
    const withImg = (imageUrl: string) => ({ ...summary("9", "5"), image: { imageUrl } });
    expect(toListing(withImg("https://i.ebayimg.com/images/g/abc/s-l225.jpg"))!.imageUrl).toBe("https://i.ebayimg.com/images/g/abc/s-l225.jpg");
    expect(toListing(withImg("http://evil.example/x.jpg"))!.imageUrl).toBeNull();
    expect(toListing(summary("9", "5"))!.imageUrl).toBeNull();
  });
  it("ranks by total price, unknown shipping last", () => {
    const ls = ["a:30:0", "b:20:15", "c:25:0", "d:5:x"].map((s) => {
      const [id, p, sh] = s.split(":");
      return toListing(sh === "x" ? summary(id, p, "0", "CALCULATED") : summary(id, p, sh))!;
    });
    expect(rank(ls).map((l) => l.id)).toEqual(["c", "a", "b", "d"]);
  });
});

describe("searchListings", () => {
  it("learns the category and size aspect, then filters by size", async () => {
    const f = vi.fn()
      .mockResolvedValueOnce(json({ refinement: { dominantCategoryId: "11483", aspectDistributions: [
        { localizedAspectName: "Waist Size", aspectValueDistributions: [{ localizedAspectValue: "32 in" }] }] }, itemSummaries: [summary("x", "1")] }))
      .mockResolvedValueOnce(json({ itemSummaries: [summary("b", "40", "0"), summary("a", "30", "4")] }));
    const q = listingQuerySchema.parse({ type: "jeans", size: "32", brand: "Levi's", maxPrice: 80 });
    const r = await searchListings(q, cfg, async () => "tok", f);
    expect(r.sizeFiltered).toBe(true);
    expect(r.calls).toBe(2);
    expect(r.listings.map((l) => l.id)).toEqual(["a", "b"]);
    const second = new URL(f.mock.calls[1][0]);
    expect(second.origin).toBe("https://api.sandbox.ebay.com");
    expect(second.searchParams.get("aspect_filter")).toBe("categoryId:11483,Waist Size:{32 in}");
    expect(second.searchParams.get("category_ids")).toBe("11483");
    expect(second.searchParams.get("filter")).toBe("price:[..80],priceCurrency:USD,buyingOptions:{FIXED_PRICE},conditions:{NEW},deliveryCountry:US");
    expect(second.searchParams.get("sort")).toBe("price");
    expect(f.mock.calls[1][1].headers.Authorization).toBe("Bearer tok");
    // Nothing body-related is ever sent.
    const sent = f.mock.calls.flatMap((c) => [...new URL(c[0]).searchParams.keys()]);
    expect(new Set(sent)).toEqual(new Set(["q", "filter", "sort", "limit", "fieldgroups", "category_ids", "aspect_filter"]));
  });
  it("falls back to unfiltered results when eBay has no such size", async () => {
    const f = vi.fn().mockResolvedValueOnce(json({ refinement: { dominantCategoryId: "1", aspectDistributions: [] }, itemSummaries: [summary("a", "10", "0")] }));
    const r = await searchListings(listingQuerySchema.parse({ type: "t-shirt", size: "M" }), cfg, async () => "t", f);
    expect([r.sizeFiltered, r.calls, r.listings.length]).toEqual([false, 1, 1]);
  });
});

describe("token", () => {
  it("uses client credentials with Basic auth and caches until near expiry", async () => {
    let t = 0;
    const f = vi.fn().mockImplementation(async () => json({ access_token: `t${f.mock.calls.length}`, expires_in: 7200 }));
    const get = tokenSource(cfg, f, () => t);
    expect(await get()).toBe("t1");
    expect(await get()).toBe("t1");
    t = 7200_000;
    expect(await get()).toBe("t2");
    const [url, init] = f.mock.calls[0];
    expect(url).toBe("https://api.sandbox.ebay.com/identity/v1/oauth2/token");
    expect(init.headers.Authorization).toBe(`Basic ${Buffer.from("id:secret").toString("base64")}`);
    expect(String(init.body)).toBe("grant_type=client_credentials&scope=https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope");
  });
});

describe("guardrails", () => {
  it("rate-limits per key per hour", () => {
    let t = 0; const ok = rateLimiter(2, () => t);
    expect([ok("ip"), ok("ip"), ok("ip"), ok("other")]).toEqual([true, true, false, true]);
    t = 3_600_001; expect(ok("ip")).toBe(true);
  });
  it("stops at the daily cap and resets the next UTC day", () => {
    let t = Date.UTC(2026, 11, 5); const c = dailyCap(3, () => t);
    expect(c.canSpend(2)).toBe(true); c.spend(2);
    expect(c.canSpend(2)).toBe(false);
    t += 86_400_000; expect(c.canSpend(2)).toBe(true);
  });
  it("expires cached responses", () => {
    let t = 0; const c = ttlCache<number>(1000, 10, () => t);
    c.set("k", 1); expect(c.get("k")).toBe(1);
    t = 1000; expect(c.get("k")).toBeUndefined();
  });
});
