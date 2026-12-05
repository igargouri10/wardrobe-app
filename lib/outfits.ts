import { colorHarmony, NEUTRALS } from "./color";
import { colorInfo, itemName, type Item } from "./model";
import type { StyleMode } from "./styles";

// Outfit engine (design doc §5). Pure functions: same inputs, same answer.

export type Season = "spring" | "summer" | "fall" | "winter";
export interface WearEntry { itemId: string; date: string } // date = YYYY-MM-DD

export interface Outfit {
  items: Item[]; // top, bottom, shoes, then optional outer and accessory
  score: number;
  parts: { style: number; color: number; formality: number; freshness: number; season: number };
  reason: string;
}

export interface OutfitContext {
  style: StyleMode;
  date: string; // YYYY-MM-DD the outfit is for
  wearLog: WearEntry[];
  /** Items that cannot be used (already planned elsewhere, too many repeats). */
  exclude?: Set<string>;
  /** Tie-break seed so "shuffle" gives a different but still good answer. */
  seed?: number;
  /** "Show me another": step through the top distinct outfits (0 = best). */
  offset?: number;
}

export const WEIGHTS = { style: 0.35, color: 0.25, formality: 0.15, freshness: 0.15, season: 0.1 } as const;

export function seasonOf(date: string): Season {
  const m = Number(date.slice(5, 7)); // northern hemisphere
  return m <= 2 || m === 12 ? "winter" : m <= 5 ? "spring" : m <= 8 ? "summer" : "fall";
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** 0 if worn yesterday or today, rising to 1 after a week. */
export function freshness(item: Item, date: string, log: WearEntry[]): number {
  const last = log.filter((w) => w.itemId === item.id && w.date < date).map((w) => w.date).sort().at(-1);
  if (!last) return 1;
  return Math.min(1, Math.max(0, (daysBetween(last, date) - 1) / 6));
}

export function itemStyleFit(item: Item, style: StyleMode): number {
  const fit = style.fits.includes(item.fit) ? 1 : 0;
  const color = style.palette.length === 0 || style.palette.includes(item.color) ? 1 : NEUTRALS.has(item.color) ? 0.6 : 0;
  const type = style.types.includes(item.type) ? 1 : 0;
  const [lo, hi] = style.formality;
  const formal = item.formality >= lo && item.formality <= hi ? 1 : Math.abs(item.formality < lo ? lo - item.formality : item.formality - hi) === 1 ? 0.5 : 0;
  return 0.3 * fit + 0.25 * color + 0.25 * type + 0.2 * formal;
}

const BOLD = new Set(["striped", "checked", "print"]);

/** Hard rules that no score can buy back (design doc §5.2). */
export function breaksHardRules(items: Item[], style: StyleMode): string | null {
  if (items.filter((i) => BOLD.has(i.pattern)).length > 1) return "more than one bold pattern";
  if (items.filter((i) => i.pattern === "graphic").length > 1) return "two graphic pieces";
  if (items.some((i) => !style.patterns.includes(i.pattern))) return "pattern not used in this style";
  const shoes = items.find((i) => i.category === "shoes");
  if (shoes && !style.shoes.includes(shoes.type)) return "shoes not used in this style";
  return null;
}

function formalityScore(items: Item[]): number {
  const f = items.map((i) => i.formality);
  const gap = Math.max(...f) - Math.min(...f);
  return gap <= 1 ? 1 : gap === 2 ? 0.5 : 0;
}

export function scoreOutfit(items: Item[], ctx: OutfitContext): Outfit {
  const season = seasonOf(ctx.date);
  const parts = {
    style: mean(items.map((i) => itemStyleFit(i, ctx.style))),
    color: colorHarmony(items.map((i) => i.color)),
    formality: formalityScore(items),
    freshness: mean(items.map((i) => freshness(i, ctx.date, ctx.wearLog))),
    season: mean(items.map((i) => (i.seasons.includes(season) ? 1 : 0))),
  };
  const score = (Object.keys(WEIGHTS) as (keyof typeof WEIGHTS)[]).reduce((s, k) => s + WEIGHTS[k] * parts[k], 0);
  return { items, score, parts, reason: explain(items, ctx.style) };
}

function mean(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}

/** One plain sentence, e.g. "Navy, white and brown: all in the old money palette; all plain." */
export function explain(items: Item[], style: StyleMode): string {
  const names = [...new Set(items.map((i) => (colorInfo(i.color)?.label ?? i.color).toLowerCase()))];
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
  const notes: string[] = [];
  if (style.palette.length && items.every((i) => style.palette.includes(i.color))) notes.push(`all in the ${style.label.toLowerCase()} palette`);
  else if (items.filter((i) => !NEUTRALS.has(i.color)).length <= 1) notes.push("neutrals with at most one accent");
  const fits = [...new Set(items.filter((i) => i.category !== "shoes" && i.category !== "accessory").map((i) => i.fit))];
  if (fits.every((f) => style.fits.includes(f))) notes.push(`${fits.join(" and ")} fits suit the style`);
  notes.push(items.every((i) => i.pattern === "plain") ? "all plain" : "one pattern, the rest plain");
  return `${list.charAt(0).toUpperCase()}${list.slice(1)}: ${notes.join("; ")}.`;
}

/** Small deterministic PRNG for tie-breaks. */
export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

export interface Suggestion { best: Outfit | null; alternatives: Outfit[]; missing: string[] }

/** Best outfit plus 2 alternatives that differ in top or bottom (design doc §5.2). */
export function suggest(wardrobe: Item[], ctx: OutfitContext): Suggestion {
  const usable = wardrobe.filter((i) => i.status === "clean" && !ctx.exclude?.has(i.id));
  const by = (c: Item["category"]) => usable.filter((i) => i.category === c);
  const tops = by("top"), bottoms = by("bottom"), shoes = by("shoes"), outers = by("outer"), accessories = by("accessory");
  const missing = [
    !tops.length && "a clean top",
    !bottoms.length && "clean bottoms",
    !shoes.length && "a pair of shoes",
  ].filter(Boolean) as string[];
  if (missing.length) return { best: null, alternatives: [], missing };

  const season = seasonOf(ctx.date);
  const outerChoices: (Item | null)[] =
    season === "winter" || season === "fall" ? (outers.length ? outers : [null])
      : season === "spring" ? [null, ...outers] : [null];
  const random = rng(ctx.seed ?? 0);

  const scored: Outfit[] = [];
  for (const t of tops) for (const b of bottoms) for (const s of shoes) for (const o of outerChoices) {
    const items = o ? [t, b, s, o] : [t, b, s];
    if (breaksHardRules(items, ctx.style)) continue;
    const outfit = scoreOutfit(items, ctx);
    outfit.score += random() * 0.05; // small jitter: reorders near-ties only
    scored.push(outfit);
  }
  if (!scored.length) return { best: null, alternatives: [], missing: ["pieces that fit this style's rules"] };
  scored.sort((a, b) => b.score - a.score);

  const picked: Outfit[] = [];
  for (const o of scored) {
    if (picked.every((p) => differsEnough(p, o))) picked.push(withAccessory(o, accessories, ctx));
    if (picked.length === 6) break;
  }
  // Rotate through the strongest distinct outfits so "another" always shows something new.
  const k = (ctx.offset ?? 0) % picked.length;
  const order = [...picked.slice(k), ...picked.slice(0, k)];
  return { best: order[0], alternatives: order.slice(1, 3), missing: [] };
}

function differsEnough(a: Outfit, b: Outfit): boolean {
  return a.items[0].id !== b.items[0].id || a.items[1].id !== b.items[1].id;
}

/** Add the style's best accessory when it raises the score. */
function withAccessory(o: Outfit, accessories: Item[], ctx: OutfitContext): Outfit {
  let best = o;
  for (const a of accessories) {
    if (!ctx.style.types.includes(a.type)) continue;
    const items = [...o.items, a];
    if (breaksHardRules(items, ctx.style)) continue;
    const s = scoreOutfit(items, ctx);
    if (s.score > best.score) best = s;
  }
  return best;
}

export const outfitLabel = (o: Outfit) => o.items.map((i) => itemName(i)).join(", ");
