"use client";

import dynamic from "next/dynamic";
import { useMemo, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import { VStack, HStack } from "@astryxdesign/core/Stack";
import { Grid } from "@astryxdesign/core/Grid";
import { Heading, Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { Link } from "@astryxdesign/core/Link";
import { Divider } from "@astryxdesign/core/Divider";
import { useWardrobe } from "@/components/WardrobeProvider";
import OutfitFan from "@/components/outfits/OutfitFan";
import OccasionPicker from "@/components/outfits/OccasionPicker";
import LineSwitch from "@/components/outfits/LineSwitch";
import StylePicker, { stylesFor } from "@/components/outfits/StylePicker";
import { money } from "@/components/listings/Replacements";
import SlotRow, { type ListingPick } from "./SlotRow";
import { LINES, OCCASION_IDS, rulesFor, type Line, type OccasionId, type Slot } from "@/lib/occasions";
import { styleById } from "@/lib/styles";
import { suggest, type Outfit } from "@/lib/outfits";
import { localToday, monthDay, weekdayLong } from "@/lib/dates";
import { mondayOf } from "@/lib/planner";
import { itemName, type Item } from "@/lib/model";
import type { Listing } from "@/lib/listings";
import type { WardrobeState } from "@/lib/store";
import { fromItems, hasOnline, parseQuery, put, remove, saveAction, toQuery, type Piece, type TryOnState } from "@/lib/tryon/state";
import { meshFor } from "@/lib/tryon/meshes";
import { toPiece } from "@/lib/tryon/online";
import { sampleCentreColor } from "@/lib/tryon/texture";
import { hasWebGL } from "@/lib/tryon/webgl";
import { useSizeChart } from "@/lib/useSizeChart";

const Mannequin = dynamic(() => import("./Mannequin"), {
  ssr: false,
  loading: () => <Text type="supporting" color="secondary">Loading the mannequin…</Text>,
});

// Spec §8: Top, Outer, Bottom/Dress, Shoes, then the accessory (cap or belt) when there is one.
const ROW_ORDER: Slot[] = ["top", "outer", "bottom", "dress", "shoes", "accessory"];
const OPTIONAL: Slot[] = ["outer", "accessory", "dress"];
const TURN_DEG = 30;
const CTX_KEY = "tryon:ctx";

/** The occasion, style and line last chosen on Today (written by TodayView); null when missing or corrupt. */
function readCtx(): { occasion: OccasionId; style: string | null; line: Line | null } | null {
  try {
    const raw = JSON.parse(sessionStorage.getItem(CTX_KEY) ?? "null") as { occasion?: unknown; style?: unknown; line?: unknown } | null;
    const occasion = OCCASION_IDS.find((o) => o === raw?.occasion);
    if (!occasion) return null;
    const style = typeof raw?.style === "string" && stylesFor(occasion).some((s) => s.id === raw.style) ? raw.style : null;
    return { occasion, style, line: LINES.find((l) => l === raw?.line) ?? null };
  } catch {
    return null;
  }
}

// One WebGL probe per page load: each probe makes a context, and browsers cap how many exist at once.
let webgl: boolean | undefined;
const probeWebGL = () => (webgl ??= hasWebGL());
const noSubscribe = () => () => {};

// Two columns: the mannequin stays in view while the slot rows beside it scroll. One column (phones): it scrolls away.
const WIDE = "(min-width: 48rem)";
const subscribeWide = (onChange: () => void) => {
  const m = matchMedia(WIDE);
  m.addEventListener("change", onChange);
  return () => m.removeEventListener("change", onChange);
};
const isWideNow = () => matchMedia(WIDE).matches;

/** Dominant colour of a listing photo, when eBay's image host allows reading its pixels (CORS). Null otherwise: the piece stays grey. */
function sampleListingColor(url: string): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const scale = Math.min(1, 128 / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.max(1, Math.round(img.naturalWidth * scale)), h = Math.max(1, Math.round(img.naturalHeight * scale));
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        const ctx = c.getContext("2d");
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(sampleCentreColor(ctx.getImageData(0, 0, w, h).data, w, h));
      } catch {
        resolve(null); // tainted canvas
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/** Today's (or the day's) best outfit for a context, as on Today: the owned pieces the mannequin wears. */
function bestItems(state: WardrobeState, occasion: OccasionId, styleId: string | null, line: Line, date: string): Item[] {
  const style = styleId && stylesFor(occasion).some((s) => s.id === styleId) ? styleById(styleId) : undefined;
  return suggest(state.items, { rules: rulesFor(occasion, line), style, date, wearLog: state.wearLog }).best?.items ?? [];
}

type Start = { occasion: OccasionId; style: string | null; line: Line; worn: TryOnState };

/** Where the page starts: the outfit in the URL, else the first suggestion for the day (spec §11a). */
function startOf(state: WardrobeState, sp: URLSearchParams, today: string): { day: string | null } & Start {
  const { day, state: fromUrl, line: urlLine, occasion: urlOccasion, style: urlStyle } = parseQuery(sp, state.items);
  const date = day ?? today;
  const plan = state.plan && state.plan.weekStart === mondayOf(date) ? state.plan : null;
  const planned = plan?.days[(new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7];
  const stored = readCtx();
  const outfitsFor = state.profile.outfitsFor;
  // The link's own context wins, then the planned day, then what was last chosen on Today (nav link).
  const line: Line = outfitsFor === "both" ? urlLine ?? planned?.line ?? stored?.line ?? "menswear" : outfitsFor;
  const fromPlan = planned ? { occasion: planned.occasion, style: planned.style ?? null } : null;
  const ctx = urlOccasion ? { occasion: urlOccasion, style: urlStyle }
    : day && day !== today && fromPlan ? fromPlan
    : stored ?? fromPlan ?? { occasion: "casual" as OccasionId, style: null };
  const style = ctx.style && stylesFor(ctx.occasion).some((s) => s.id === ctx.style) ? ctx.style : null;
  const worn = fromUrl ?? fromItems(bestItems(state, ctx.occasion, style, line, date));
  return { day, occasion: ctx.occasion, style, line, worn };
}

const owned = (s: TryOnState): Item[] => Object.values(s.worn).flatMap((p) => (p.source === "mine" ? [p.item] : []));
const flat = (items: Item[]): Outfit => ({
  slots: {}, items, score: 0, parts: { style: 0, color: 0, formality: 0, freshness: 0, season: 0 }, reason: "", ruleIds: [],
});

/** Remounts the page whenever the URL changes, so the start state (day, line, outfit) is read again. */
export default function TryOnView() {
  const sp = useSearchParams();
  return <TryOnInner key={sp.toString()} query={sp.toString()} />;
}

function TryOnInner({ query }: { query: string }) {
  const { status, state, logWear, setPlan } = useWardrobe();
  const today = useMemo(() => localToday(), []);
  const canRender3d = useSyncExternalStore(noSubscribe, probeWebGL, () => false);
  const isWide = useSyncExternalStore(subscribeWide, isWideNow, () => false);
  const chart = useSizeChart();

  const [start, setStart] = useState<({ day: string | null } & Start) | null>(null);
  const [occasion, setOccasion] = useState<OccasionId>("casual");
  const [styleId, setStyleId] = useState<string | null>(null);
  const [lineSel, setLineSel] = useState<Line | null>(null);
  const [tryOn, setTryOn] = useState<TryOnState>({ worn: {}, hidden: {} });
  const [rotation, setRotation] = useState(0);
  const [failure, setFailure] = useState<{ line: Line; worn: string } | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  // Set up once, when the wardrobe has loaded; later wear logs or plan edits don't reset what the person built.
  if (state && !start) {
    const s = startOf(state, new URLSearchParams(query), today);
    setStart(s);
    setOccasion(s.occasion);
    setStyleId(s.style);
    setLineSel(s.line);
    setTryOn(s.worn);
  }

  if (status === "error") return <Text type="body">This browser blocked local storage, so the app can&apos;t save anything here.</Text>;
  if (!state || !start) return <Text type="body" color="secondary">Loading the try-on…</Text>;

  const { day } = start;
  const outfitsFor = state.profile.outfitsFor;
  const line: Line = outfitsFor === "both" ? lineSel ?? "menswear" : outfitsFor;
  const style = styleId && stylesFor(occasion).some((s) => s.id === styleId) ? styleById(styleId) : undefined;
  const ctx = { occasion, line, style, wardrobe: state.items, profile: state.profile, chart };

  // A new occasion, style or line re-dresses the mannequin with that context's best outfit, as Today does.
  // Online pieces stay in their slots.
  const redress = (next: { occasion?: OccasionId; styleId?: string | null; line?: Line }) => {
    const o = next.occasion ?? occasion, l = next.line ?? line;
    const st = next.styleId !== undefined ? next.styleId : styleId;
    setOccasion(o);
    setStyleId(st);
    if (next.line) setLineSel(next.line);
    let worn = fromItems(bestItems(state, o, st, l, day ?? today));
    for (const [slot, p] of Object.entries(tryOn.worn) as [Slot, Piece][]) if (p.source === "online") worn = put(worn, slot, p);
    setTryOn(worn);
  };

  const wornKey = JSON.stringify(Object.entries(tryOn.worn).map(([slot, p]) => [slot, p.source === "mine" ? p.item.id : p.listing.id]));
  const failed = !!failure && failure.line === line && failure.worn === wornKey;
  const show3d = canRender3d && !failed;

  const rules = rulesFor(occasion, line);
  // Outer is always offered: a jacket can go over any top, owned or found online.
  const rows = ROW_ORDER.filter((slot) =>
    slot === "outer" || tryOn.worn[slot] || tryOn.hidden[slot] || rules.slots.some((s) => s.slot === slot)
    || state.items.some((i) => i.category === slot && i.status !== "worn_out"));

  const pick = (slot: Slot, p: Piece | { listing: Listing; pick: ListingPick }) => {
    if ("source" in p) return setTryOn((s) => put(s, slot, p));
    setTryOn((s) => put(s, slot, toPiece(p.listing, p.pick)));
    // No colour in the query: read it from the listing photo when CORS allows, else it stays grey (spec §9).
    if (!p.pick.color && p.listing.imageUrl) {
      void sampleListingColor(p.listing.imageUrl).then((color) => {
        if (!color) return;
        setTryOn((s) => {
          const now = s.worn[slot];
          return now?.source === "online" && now.listing.id === p.listing.id ? put(s, slot, { ...now, color }) : s;
        });
      });
    }
  };

  const online = Object.values(tryOn.worn).flatMap((p) => (p.source === "online" ? [p] : []));
  // A worn tie or bag has no 3D model (spec §11a): it is listed beside the mannequin with its photo.
  const unmodelled = Object.values(tryOn.worn).flatMap((p) => (p.source === "mine" && !meshFor(p.item.type) ? [p.item] : []));
  const action = saveAction(day, today, state.plan);
  const ids = owned(tryOn).map((i) => i.id);
  const saveKey = toQuery(day, tryOn);
  // Wear already logged for today (this visit or an earlier one) is not logged twice.
  const alreadyLogged = action.kind === "wear" && ids.length > 0
    && ids.every((id) => state.wearLog.some((w) => w.itemId === id && w.date === today));
  const isSaved = saved === saveKey || alreadyLogged;
  const isOnline = hasOnline(tryOn);
  const save = () => {
    if (action.kind === "wear") logWear(ids, today);
    if (action.kind === "plan" && state.plan) {
      setPlan({ ...state.plan, locked: { ...state.plan.locked, [String(action.index)]: ids } });
    }
    setSaved(saveKey);
  };
  const turn = (by: number) => setRotation((r) => (((r + by) % 360) + 360) % 360);

  return (
    <VStack gap={8}>
      <VStack gap={2} hAlign="center">
        <Text type="label" color="secondary">{monthDay(day ?? today)}</Text>
        <Heading level={1} type="display-2" justify="center">
          {day && day !== today ? `Try on for ${weekdayLong(day)}` : "Try on"}
        </Heading>
        <Text type="supporting" color="secondary" justify="center">
          Pick pieces from your wardrobe or from eBay to see them on the mannequin.
        </Text>
      </VStack>

      <VStack gap={4} hAlign="center">
        <OccasionPicker value={occasion} line={line} onChange={(id) => redress({ occasion: id, styleId: null })} />
        <HStack gap={4} wrap="wrap" hAlign="center" vAlign="end">
          <LineSwitch outfitsFor={outfitsFor} value={line} onChange={(l) => redress({ line: l })} />
          <StylePicker occasion={occasion} value={style?.id ?? null} onChange={(id) => redress({ styleId: id })} />
        </HStack>
      </VStack>

      <Grid columns={{ minWidth: 320, max: 2 }} gap={8}>
        <VStack gap={4} style={isWide ? { position: "sticky", top: "var(--spacing-4)", alignSelf: "start" } : undefined}>
          {show3d ? (
            <VStack gap={3}>
              <VStack height="60vh" tabIndex={0} role="group"
                aria-label="Mannequin preview. Drag, or use the left and right arrow keys, to turn it."
                onKeyDown={(e) => {
                  if (e.key === "ArrowLeft") { e.preventDefault(); turn(-TURN_DEG); }
                  if (e.key === "ArrowRight") { e.preventDefault(); turn(TURN_DEG); }
                }}>
                <Mannequin key={`${line}:${failure?.worn ?? ""}`} state={tryOn} line={line} profile={state.profile}
                  rotation={rotation} onRotate={setRotation} onError={() => setFailure({ line, worn: wornKey })} />
              </VStack>
              <HStack gap={2} hAlign="center">
                <Button label="Front" size="sm" variant="secondary" isDisabled={rotation === 0} onClick={() => setRotation(0)} />
              </HStack>
            </VStack>
          ) : (
            <VStack gap={3} hAlign="center">
              <Text type="supporting" color="secondary">3D preview isn&apos;t available on this device.</Text>
              <OutfitFan outfit={flat(owned(tryOn))} />
            </VStack>
          )}
          <VStack gap={1} hAlign="center">
            <Text type="supporting" color="secondary" justify="center">An approximate preview.</Text>
            {state.profile.heightCm && (
              <Text type="supporting" color="secondary" justify="center">Approximate shape from your measurements.</Text>
            )}
          </VStack>

          {online.map((p) => (
            <VStack key={p.listing.id} gap={2} role="region" aria-label={`From eBay: ${p.listing.title}`}>
              <Divider />
              <HStack gap={3} vAlign="start">
                {p.listing.imageUrl && (
                  <VStack width="30%">
                    {/* The seller's photo, shown as eBay serves it (spec §9). */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.listing.imageUrl} alt={p.listing.title}
                      style={{ display: "block", width: "100%", height: "auto", borderRadius: "var(--radius-md)" }} />
                  </VStack>
                )}
                <VStack gap={1}>
                  <Text type="label">{p.listing.title}</Text>
                  <Text type="supporting">{money(p.listing.price, p.listing.currency)}</Text>
                  <Link href={p.listing.url} isExternalLink>View on eBay</Link>
                </VStack>
              </HStack>
            </VStack>
          ))}

          {unmodelled.map((it) => (
            <VStack key={it.id} gap={2} role="region" aria-label={`Worn, not shown on the mannequin: ${itemName(it)}`}>
              <Divider />
              <HStack gap={3} vAlign="start">
                {it.photo && (
                  <VStack width="30%">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={it.photo} alt={itemName(it)}
                      style={{ display: "block", width: "100%", height: "auto", borderRadius: "var(--radius-md)" }} />
                  </VStack>
                )}
                <VStack gap={1}>
                  <Text type="label">{itemName(it)}</Text>
                  <Text type="supporting" color="secondary">Worn, but not shown on the mannequin.</Text>
                </VStack>
              </HStack>
            </VStack>
          ))}

          {action.kind !== "none" && (
            <VStack gap={1} hAlign="center">
              <Button variant="primary"
                label={isSaved ? (action.kind === "wear" ? "Logged for today" : "Saved") : action.kind === "wear" ? "Wear this today" : action.label}
                isDisabled={isOnline || isSaved || ids.length === 0} onClick={save} />
              {isOnline && <Text type="supporting" color="secondary">You don&apos;t own this yet.</Text>}
            </VStack>
          )}
        </VStack>

        <VStack gap={6}>
          {rows.map((slot, i) => (
            <VStack key={slot} gap={6}>
              {i > 0 && <Divider />}
              <SlotRow slot={slot} worn={tryOn.worn[slot]} setAside={tryOn.hidden[slot]}
                items={state.items.filter((it) => it.category === slot)} ctx={ctx}
                onPick={(p) => pick(slot, p)}
                onRemove={OPTIONAL.includes(slot) ? () => setTryOn((s) => remove(s, slot)) : undefined} />
            </VStack>
          ))}
        </VStack>
      </Grid>
    </VStack>
  );
}
