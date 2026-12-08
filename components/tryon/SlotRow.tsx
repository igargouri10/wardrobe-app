"use client";

import { useEffect, useId, useState } from "react";
import { VStack, HStack } from "@astryxdesign/core/Stack";
import { Heading, Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { TabList, Tab } from "@astryxdesign/core/TabList";
import { SelectableCard } from "@astryxdesign/core/SelectableCard";
import { Selector } from "@astryxdesign/core/Selector";
import { Thumbnail } from "@astryxdesign/core/Thumbnail";
import { Link } from "@astryxdesign/core/Link";
import ItemVisual from "@/components/ItemVisual";
import MeasureInput from "@/components/MeasureInput";
import { money, OFF_TEXT } from "@/components/listings/Replacements";
import { BRANDS, COLORS, TYPES, categoryInfo, itemName, STATUS_LABELS, type Item, type Line, type OccasionId, type Profile } from "@/lib/model";
import { ebaySearchUrl, type Listing, type ListingQuery, type ListingsResponse, type SlotQuery } from "@/lib/listings";
import { rulesFor, type Slot } from "@/lib/occasions";
import type { StyleMode } from "@/lib/styles";
import { canProject } from "@/lib/tryon/texture";
import { sizeFor, suggestedQueries, type SizeSource } from "@/lib/tryon/online";
import { chartGarmentsFor, type SizeChartFile } from "@/lib/fit";
import type { Piece } from "@/lib/tryon/state";

export type SlotCtx = { occasion: OccasionId; line: Line; style?: StyleMode; wardrobe: Item[]; profile: Profile; chart: SizeChartFile | null };
/** What a listing was searched as: its type, and the colour when the person or a rule chose one. */
export type ListingPick = { type: string; color?: string };

const MAX_LISTINGS = 6;
const STATUS_ORDER: Record<Item["status"], number> = { clean: 0, laundry: 1, worn_out: 2 };

type Fetched = { kind: "done"; data: ListingsResponse } | { kind: "off"; why: keyof typeof OFF_TEXT };

/** Same call as Replacements: GET /api/listings with labels only. */
async function fetchListings(q: ListingQuery): Promise<Fetched> {
  const params = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)]));
  try {
    const r = await fetch(`/api/listings?${params}`);
    if (r.ok) return { kind: "done", data: (await r.json()) as ListingsResponse };
    const why = ((await r.json().catch(() => ({}))) as { error?: string }).error;
    return { kind: "off", why: why === "search_off" || why === "over_quota" || why === "rate_limited" ? why : "error" };
  } catch {
    return { kind: "off", why: "error" };
  }
}

const withSize = <T extends SlotQuery>(q: T): q is T & ListingQuery => !!q.size;

type Found = { listing: Listing; pick: ListingPick; reason?: string };
type Results = { kind: "loading" } | { kind: "off"; why: keyof typeof OFF_TEXT } | { kind: "done"; found: Found[] };

/** Fetches every query, then takes listings from each in turn (so each query is represented), at most 6. */
function useListings(queries: (ListingQuery & { reason?: string })[]): Results {
  const key = JSON.stringify(queries);
  const [result, setResult] = useState<{ key: string; results: Results } | null>(null);
  useEffect(() => {
    let live = true;
    const qs = JSON.parse(key) as (ListingQuery & { reason?: string })[];
    // Only the query labels go out, never the reason text.
    Promise.all(qs.map((q) => fetchListings({ type: q.type, size: q.size, color: q.color, brand: q.brand, maxPrice: q.maxPrice, line: q.line }))).then((all) => {
      if (!live) return;
      const done = all.flatMap((r, i) => (r.kind === "done" ? [{ r: r.data, q: qs[i] }] : []));
      if (!done.length) {
        const off = all.find((r) => r.kind === "off");
        return setResult({ key, results: { kind: "off", why: off?.kind === "off" ? off.why : "error" } });
      }
      const found: Found[] = [];
      const seen = new Set<string>();
      for (let n = 0; found.length < MAX_LISTINGS && done.some((d) => d.r.listings.length > n); n++) {
        for (const d of done) {
          const l = d.r.listings[n];
          if (!l || seen.has(l.id) || found.length >= MAX_LISTINGS) continue;
          seen.add(l.id);
          found.push({ listing: l, pick: { type: d.q.type, ...(d.q.color ? { color: d.q.color } : {}) }, reason: d.q.reason });
        }
      }
      setResult({ key, results: { kind: "done", found } });
    });
    return () => { live = false; };
  }, [key]);
  return result?.key === key ? result.results : { kind: "loading" };
}

function ListingCards({ results, chosenId, onPick, fallback, empty }: {
  results: Results;
  chosenId: string | null;
  onPick: (l: Listing, pick: ListingPick) => void;
  fallback: SlotQuery;
  empty: string;
}) {
  const link = <Link href={ebaySearchUrl(fallback)} isExternalLink>Search eBay</Link>;
  if (results.kind === "loading") return <Text type="supporting" color="secondary">Checking eBay for new listings…</Text>;
  if (results.kind === "off") return <Text type="supporting" color="secondary">{OFF_TEXT[results.why]} {link}.</Text>;
  if (!results.found.length) return <Text type="supporting" color="secondary">{empty} {link}.</Text>;
  return (
    <HStack gap={2} wrap="wrap" role="list" aria-label="Listings from eBay">
      {results.found.map(({ listing: l, pick, reason }) => (
        <VStack key={l.id} role="listitem" width={180}>
          <SelectableCard label={`${l.title}, ${money(l.price, l.currency)}`} padding={2}
            isSelected={chosenId === l.id} onChange={(on) => on && onPick(l, pick)}>
            <VStack gap={1}>
              {l.imageUrl && <Thumbnail src={l.imageUrl} alt="" />}
              <Text type="label" maxLines={2}>{l.title}</Text>
              <Text type="supporting">{money(l.price, l.currency)}</Text>
              {reason && <Text type="supporting" color="secondary">{reason}</Text>}
            </VStack>
          </SelectableCard>
        </VStack>
      ))}
    </HStack>
  );
}

/** Where the search size came from, in plain words. A size from measurements is a fit confidence, never a promise. */
function SizeNote({ source, type }: { source: SizeSource | null; type: string }) {
  if (!source) {
    return chartGarmentsFor(type).length ? (
      <Text type="supporting" color="secondary">
        Add a piece like this to your wardrobe, or your measurements on <Link href="/profile">My measurements</Link>, so the search knows your size.
      </Text>
    ) : (
      <Text type="supporting" color="secondary">Add a piece like this to your wardrobe first, so the search knows your size.</Text>
    );
  }
  return (
    <Text type="supporting" color="secondary">
      {source.from === "owned"
        ? `Size ${source.size}, from a similar piece you own.`
        : `Size ${source.size} from your measurements (${source.confidence} fit confidence). Check the size on each listing.`}
    </Text>
  );
}

function Suggested({ slot, ctx, chosenId, onPick }: { slot: Slot; ctx: SlotCtx; chosenId: string | null; onPick: ListingCardsProps["onPick"] }) {
  const all = suggestedQueries(slot, ctx);
  const queries = all.filter(withSize);
  const results = useListings(queries);
  if (!all.length) return <Text type="supporting" color="secondary">Nothing to suggest for this occasion.</Text>;
  if (!queries.length) return <SizeNote source={null} type={all[0].type} />;
  return (
    <VStack gap={2}>
      <SizeNote source={queries[0].sizeFrom ?? null} type={queries[0].type} />
      <ListingCards results={results} chosenId={chosenId} onPick={onPick} fallback={queries[0]} empty="No new listings right now." />
    </VStack>
  );
}
type ListingCardsProps = Parameters<typeof ListingCards>[0];

function Search({ slot, ctx, chosenId, onPick }: { slot: Slot; ctx: SlotCtx; chosenId: string | null; onPick: ListingCardsProps["onPick"] }) {
  const types = TYPES.filter((t) => t.category === slot);
  const ruleType = rulesFor(ctx.occasion, ctx.line).slots.find((s) => s.slot === slot)?.types[0];
  const [type, setType] = useState(ruleType ?? types[0].value);
  const [color, setColor] = useState<string | null>(null);
  const [brand, setBrand] = useState<string | null>(null);
  const [maxPrice, setMaxPrice] = useState(150);
  const [submitted, setSubmitted] = useState<ListingQuery | null>(null);
  const source = sizeFor(slot, type, ctx, brand ?? undefined);
  const size = source?.size;
  const query: SlotQuery = { type, maxPrice, line: ctx.line, ...(size ? { size } : {}), ...(color ? { color } : {}), ...(brand ? { brand } : {}) };

  return (
    <VStack gap={3}>
      <HStack gap={3} wrap="wrap" vAlign="end">
        <Selector label="Type" size="sm" value={type} options={types.map((t) => ({ value: t.value, label: t.label }))}
          onChange={(v) => v && setType(v)} />
        <Selector label="Colour" size="sm" isOptional hasClear placeholder="Any colour" value={color}
          options={COLORS.map((c) => ({ value: c.value, label: c.label }))} onChange={setColor} />
        <Selector label="Brand" size="sm" isOptional hasClear placeholder="Any brand" value={brand}
          options={BRANDS.map((b) => ({ value: b, label: b }))} onChange={setBrand} />
        <MeasureInput label="Max price" unit="USD" min={1} max={1000} step={10} value={maxPrice}
          onChange={(v) => setMaxPrice(v ?? 150)} />
        <Button label="Search eBay" variant="secondary" isDisabled={!withSize(query)}
          onClick={() => withSize(query) && setSubmitted(query)} />
      </HStack>
      <SizeNote source={source} type={type} />
      {submitted && <SearchResults query={submitted} chosenId={chosenId} onPick={onPick} />}
    </VStack>
  );
}

function SearchResults({ query, chosenId, onPick }: { query: ListingQuery; chosenId: string | null; onPick: ListingCardsProps["onPick"] }) {
  const results = useListings([query]);
  return <ListingCards results={results} chosenId={chosenId} onPick={onPick} fallback={query}
    empty={`No new listings under ${money(query.maxPrice, "USD")} right now.`} />;
}

function Mine({ items, chosenId, onPick, onRemove }: { items: Item[]; chosenId: string | null; onPick: (i: Item) => void; onRemove?: () => void }) {
  const shown = items.filter((i) => i.status !== "worn_out").sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]);
  if (!shown.length) return <Text type="supporting" color="secondary">Nothing of this kind in your wardrobe yet.</Text>;
  return (
    <HStack gap={2} wrap="wrap" role="list" aria-label="Your pieces">
      {shown.map((item) => (
        <VStack key={item.id} role="listitem" width={128}>
          <SelectableCard label={itemName(item)} padding={2} isSelected={chosenId === item.id}
            onChange={(on) => (on ? onPick(item) : onRemove?.())}>
            <VStack gap={1}>
              <ItemVisual item={item} size="100%" />
              <Text type="label">{itemName(item)}</Text>
              {item.status === "laundry" && <Text type="supporting">{STATUS_LABELS.laundry}</Text>}
              {item.photo && !canProject(item) && (
                <Text type="supporting" color="secondary">Cut this photo out to see it on the mannequin.</Text>
              )}
            </VStack>
          </SelectableCard>
        </VStack>
      ))}
    </HStack>
  );
}

const TABS = { mine: "Mine", suggested: "Suggested", search: "Search" } as const;

const pieceName = (p: Piece) => (p.source === "mine" ? itemName(p.item) : p.listing.title);
const pieceId = (p: Piece | undefined) => (!p ? null : p.source === "mine" ? p.item.id : p.listing.id);

/** One slot of the try-on: what is on, and Mine / Suggested / Search to change it. */
export default function SlotRow({ slot, worn, setAside, items, ctx, onPick, onRemove }: {
  slot: Slot;
  worn?: Piece;
  setAside?: Piece; // a top or bottom kept aside while a dress is on
  items: Item[];
  ctx: SlotCtx;
  onPick: (p: Piece | { listing: Listing; pick: ListingPick }) => void;
  onRemove?: () => void; // only for optional slots
}) {
  const [tab, setTab] = useState<keyof typeof TABS>("mine");
  const panelId = useId();
  const label = categoryInfo(slot).label;
  const chosenId = pieceId(worn);
  const pickListing = (listing: Listing, pick: ListingPick) => onPick({ listing, pick });
  const status = worn ? pieceName(worn) : setAside ? `${pieceName(setAside)}, set aside while the dress is on` : "Nothing on";

  return (
    <VStack gap={3} role="group" aria-label={label}>
      <HStack gap={3} hAlign="between" vAlign="center" wrap="wrap">
        <VStack gap={0.5}>
          <Heading level={3}>{label}</Heading>
          <Text type="supporting" color="secondary">{status}</Text>
        </VStack>
        {worn && onRemove && <Button label={`Remove ${label.toLowerCase()}`} size="sm" variant="ghost" onClick={onRemove} />}
      </HStack>
      <TabList value={tab} onChange={(v) => setTab(v as keyof typeof TABS)} size="sm" hasDivider role="tablist">
        {(Object.keys(TABS) as (keyof typeof TABS)[]).map((t) => <Tab key={t} value={t} label={TABS[t]} panelId={panelId} />)}
      </TabList>
      <VStack id={panelId} role="tabpanel" aria-label={`${label}: ${TABS[tab]}`}>
        {tab === "mine" && <Mine items={items} chosenId={chosenId} onPick={(item) => onPick({ source: "mine", item })} onRemove={onRemove} />}
        {tab === "suggested" && <Suggested slot={slot} ctx={ctx} chosenId={chosenId} onPick={pickListing} />}
        {tab === "search" && <Search slot={slot} ctx={ctx} chosenId={chosenId} onPick={pickListing} />}
      </VStack>
    </VStack>
  );
}
