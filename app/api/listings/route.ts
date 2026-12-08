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
  const key = JSON.stringify([q.type, q.size.toUpperCase(), q.color, q.brand, q.maxPrice, q.line]);
  const hit = cache.get(key);
  if (hit) return NextResponse.json(hit, { headers: { "Cache-Control": "private, max-age=300" } });

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!perIp(ip)) return off("rate_limited", 429);
  if (!cap.canSpend(2)) return off("over_quota");
  try {
    const { calls, ...body } = await searchListings(q, cfg, token);
    cap.spend(calls);
    cache.set(key, body);
    return NextResponse.json(body, { headers: { "Cache-Control": "private, max-age=300" } });
  } catch (e) {
    return off(e instanceof EbayError ? "ebay_error" : "error", 502);
  }
}
