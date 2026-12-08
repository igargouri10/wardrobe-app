"use client";

import { useEffect, useState } from "react";
import { VStack, HStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { Link } from "@astryxdesign/core/Link";
import { ebaySearchUrl, queryFor, type Listing, type ListingsResponse } from "@/lib/listings";
import type { Item } from "@/lib/model";
import type { ListingQuery } from "@/lib/listings";

type State =
  | { kind: "loading" }
  | { kind: "off"; why: "search_off" | "over_quota" | "rate_limited" | "error" }
  | { kind: "done"; data: ListingsResponse };

export const money = (n: number, cur: string) => new Intl.NumberFormat("en-US", { style: "currency", currency: cur }).format(n);
const shipLine = (l: Listing) =>
  l.shipping === null ? "shipping calculated at checkout" : l.shipping === 0 ? "free shipping" : `${money(l.shipping, l.currency)} shipping (${money(l.price + l.shipping, l.currency)} total)`;

export const OFF_TEXT = {
  search_off: "Live listings are not switched on here yet.",
  over_quota: "Live listings are paused for today.",
  rate_limited: "Too many searches in the last hour. Try again later.",
  error: "eBay did not answer just now.",
} as const;

/** New listings in your size from eBay, cheapest total first. Buying happens on eBay. */
export default function Replacements({ item, query }: { item?: Item; query?: ListingQuery }) {
  const q = query ?? queryFor(item!);
  const params = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)]));
  const url = `/api/listings?${params}`;
  const [result, setResult] = useState<{ url: string; state: State } | null>(null);
  const state: State = result?.url === url ? result.state : { kind: "loading" };

  useEffect(() => {
    let live = true;
    const setState = (s: State) => setResult({ url, state: s });
    fetch(url)
      .then(async (r) => {
        if (!live) return;
        if (r.ok) return setState({ kind: "done", data: (await r.json()) as ListingsResponse });
        const why = ((await r.json().catch(() => ({}))) as { error?: string }).error;
        setState({ kind: "off", why: why === "search_off" || why === "over_quota" || why === "rate_limited" ? why : "error" });
      })
      .catch(() => live && setState({ kind: "off", why: "error" }));
    return () => { live = false; };
  }, [url]);

  const fallback = <Link href={ebaySearchUrl(q)} isExternalLink>Search eBay for size {q.size}</Link>;

  return (
    <VStack gap={2} role="region" aria-label="Replacements in your size" aria-busy={state.kind === "loading"}>
      <Text type="label">Replacements in size {q.size}</Text>
      {state.kind === "loading" && <Text type="supporting" color="secondary">Checking eBay for new listings…</Text>}
      {state.kind === "off" && (
        <Text type="supporting" color="secondary">{OFF_TEXT[state.why]} {fallback}.</Text>
      )}
      {state.kind === "done" && state.data.listings.length === 0 && (
        <Text type="supporting" color="secondary">No new listings under {money(q.maxPrice, "USD")} right now. {fallback}.</Text>
      )}
      {state.kind === "done" && state.data.listings.length > 0 && (
        <VStack gap={2}>
          {!state.data.sizeFiltered && (
            <Text type="supporting" color="secondary">eBay doesn&apos;t tag these with size {q.size}, so check the size on each listing.</Text>
          )}
          <VStack gap={2} role="list" aria-label="Listings, cheapest total first">
            {state.data.listings.slice(0, 6).map((l) => (
              <VStack key={l.id} gap={0.5} role="listitem">
                <Text type="label">{l.title}</Text>
                <HStack gap={2} hAlign="between" vAlign="center" wrap="wrap">
                  <Text type="supporting">
                    {money(l.price, l.currency)} · {shipLine(l)} · {l.condition}
                    {l.sellerFeedback !== null ? ` · seller ${l.sellerFeedback}% positive` : ""}
                  </Text>
                  <Link href={l.url} isExternalLink>View on eBay</Link>
                </HStack>
              </VStack>
            ))}
          </VStack>
          <Text type="supporting" color="secondary">
            Listings from eBay, checked {new Date(state.data.fetchedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}. You buy on eBay; this app never takes payment.
          </Text>
        </VStack>
      )}
    </VStack>
  );
}
