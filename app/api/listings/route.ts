import { NextResponse } from "next/server";
import { listingQuerySchema, type ListingsResponse } from "@/lib/listings";
import { EbayError, searchListings, tokenSource, type EbayConfig } from "@/lib/ebay";
import { dailyCap, rateLimiter, ttlCache } from "@/lib/guard";

export const dynamic = "force-dynamic";

const cfg: EbayConfig | null =
  process.env.EBAY_CLIENT_ID && process.env.EBAY_CLIENT_SECRET && process.env.EBAY_SEARCH_ENABLED !== "false"
    ? { clientId: process.env.EBAY_CLIENT_ID, clientSecret: process.env.EBAY_CLIENT_SECRET, env: process.env.EBAY_ENV === "sandbox" ? "sandbox" : "production" }
    : null;
const token = cfg ? tokenSource(cfg) : null;
const perIp = rateLimiter(Number(process.env.EBAY_PER_IP_HOUR ?? 30));
const cap = dailyCap(Number(process.env.EBAY_DAILY_CAP ?? 2000));
const cache = ttlCache<ListingsResponse>(15 * 60 * 1000);

const off = (reason: string, status = 503) =>
  NextResponse.json({ error: reason }, { status, headers: { "Cache-Control": "no-store" } });

/** GET /api/listings?type=jeans&size=32&color=indigo&brand=Levi's&maxPrice=80 */
export async function GET(req: Request) {
  if (!cfg || !token) return off("search_off");
  const parsed = listingQuerySchema.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) return off("bad_query", 400);
  const q = parsed.data;
  // Bucket the price cap to 10s so varying maxPrice (1..1000) cannot force unlimited cache
  // misses; the eBay query uses the same bucket, so a result may include items up to the
  // next multiple of 10 above the requested cap.
  const maxPrice = Math.ceil(q.maxPrice / 10) * 10;
  const query = { ...q, maxPrice };
  const key = JSON.stringify([query.type, query.size.toUpperCase().trim(), query.color, query.brand, maxPrice, query.line]);
  const hit = cache.get(key);
  if (hit) return NextResponse.json(hit, { headers: { "Cache-Control": "private, max-age=300" } });

  // Vercel overwrites x-real-ip with the true client IP, so clients cannot spoof it; only fall
  // back to the proxy-appended last x-forwarded-for hop, never the attacker-controlled first hop.
  const ip = req.headers.get("x-real-ip")?.trim() || req.headers.get("x-forwarded-for")?.split(",").pop()?.trim() || "local";
  if (!perIp(ip)) return off("rate_limited", 429);
  if (!cap.canSpend(2)) return off("over_quota");
  try {
    const { calls, ...body } = await searchListings(query, cfg, token);
    cap.spend(calls);
    cache.set(key, body);
    return NextResponse.json(body, { headers: { "Cache-Control": "private, max-age=300" } });
  } catch (e) {
    return off(e instanceof EbayError ? "ebay_error" : "error", 502);
  }
}
