import { colorHarmony, NEUTRALS } from "./color";
import { colorInfo, itemName, type Item } from "./model";
import type { OccasionRules, Slot } from "./occasions";
import type { StyleMode } from "./styles";

// Outfit engine (design doc §5). Pure functions: same inputs, same answer.

export type Season = "spring" | "summer" | "fall" | "winter";
export interface WearEntry { itemId: string; date: string } // date = YYYY-MM-DD

export interface Outfit {
  /** Slot -> item. A dress fills the dress slot and leaves top and bottom empty. */
  slots: Partial<Record<Slot, Item>>;
  /** Derived from slots, in order top, bottom, dress, shoes, outer, accessory. */
  items: Item[];
  score: number;
  parts: { style: number; color: number; formality: number; freshness: number; season: number };
  reason: string;
  /** Rule ids (in the occasion file) this outfit followed. */
  ruleIds: string[];
}

export interface MissingSlot { slot: Slot; types: string[]; ruleId: string; inLaundry: Item | null }

export interface OutfitContext {
  rules: OccasionRules;
  /** Optional refinement: adds a small bonus, never overrides the occasion's hard rules. */
  style?: StyleMode;
  date: string; // YYYY-MM-DD the outfit is for
  wearLog: WearEntry[];
  /** Items that cannot be used (already planned elsewhere, too many repeats). */
  exclude?: Set<string>;
  /** Tie-break seed so "shuffle" gives a different but still good answer. */
  seed?: number;
  /** "Show me another": step through the top distinct outfits (0 = best). */
  offset?: number;
}

/** Most candidates per slot that get combined; keeps suggest() fast on big wardrobes. */
const MAX_PER_SLOT = 12;
const SLOT_ORDER: Slot[] = ["top", "bottom", "dress", "shoes", "outer", "accessory"];
const itemsOf = (slots: Partial<Record<Slot, Item>>) => SLOT_ORDER.flatMap((s) => (slots[s] ? [slots[s]!] : []));

/** Slot map for a plain item list (locked outfits). */
export function slotsOf(items: Item[]): Partial<Record<Slot, Item>> {
  const slots: Partial<Record<Slot, Item>> = {};
  for (const i of items) slots[i.category] ??= i;
  return slots;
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

/** How well one item suits the occasion: palette, type and formality. Always 0..1; an empty palette is neutral. */
export function itemOccasionFit(item: Item, rules: OccasionRules): number {
  const prefer = rules.palette.prefer;
  const color = prefer.length === 0 || prefer.includes(item.color) ? 1 : NEUTRALS.has(item.color) ? 0.6 : 0;
  const type = rules.slots.some((s) => s.types.includes(item.type)) ? 1 : 0;
  const [lo, hi] = rules.formality;
  const off = item.formality < lo ? lo - item.formality : item.formality > hi ? item.formality - hi : 0;
  const formal = off === 0 ? 1 : off === 1 ? 0.5 : 0;
  return 0.4 * color + 0.2 * type + 0.4 * formal;
}

function styleScore(item: Item, ctx: OutfitContext): number {
  const base = itemOccasionFit(item, ctx.rules);
  return ctx.style ? Math.min(1, base + 0.2 * itemStyleFit(item, ctx.style)) : base;
}

const BOLD = new Set(["striped", "checked", "print"]);

const AVOID_CACHE = new WeakMap<OccasionRules, Set<string>>();
const avoidOf = (rules: OccasionRules) => {
  let a = AVOID_CACHE.get(rules);
  if (!a) AVOID_CACHE.set(rules, (a = new Set(rules.avoid.flatMap((x) => x.types))));
  return a;
};

/** Hard rules that no score can buy back (design doc §5.2, spec §6.5). */
export function breaksHardRules(items: Item[], rules: OccasionRules): string | null {
  const max = rules.patterns.max_bold;
  if (items.filter((i) => BOLD.has(i.pattern)).length > max) return max === 0 ? "no bold patterns in this occasion" : `more than ${max} bold pattern${max === 1 ? "" : "s"}`;
  if (items.filter((i) => i.pattern === "graphic").length > 1) return "two graphic pieces";
  const avoid = avoidOf(rules);
  if (items.some((i) => avoid.has(i.type))) return "a type this occasion avoids";
  return null;
}

function formalityScore(items: Item[]): number {
  const f = items.map((i) => i.formality);
  const gap = Math.max(...f) - Math.min(...f);
  return gap <= 1 ? 1 : gap === 2 ? 0.5 : 0;
}

function ruleIdsOf(slots: Partial<Record<Slot, Item>>, rules: OccasionRules): string[] {
  const ids = rules.slots.filter((s) => slots[s.slot]).map((s) => s.why);
  return [...new Set([...ids, rules.palette.why, rules.patterns.why])];
}

/** Scores a slot map without the text parts (reason, ruleIds); those are filled in for returned outfits only. */
function scoreCore(slots: Partial<Record<Slot, Item>>, ctx: OutfitContext): Outfit {
  const items = itemsOf(slots);
  const season = seasonOf(ctx.date);
  const parts = {
    style: mean(items.map((i) => styleScore(i, ctx))),
    color: colorHarmony(items.map((i) => i.color)),
    formality: formalityScore(items),
    freshness: mean(items.map((i) => freshness(i, ctx.date, ctx.wearLog))),
    season: mean(items.map((i) => (i.seasons.includes(season) ? 1 : 0))),
  };
  const score = (Object.keys(WEIGHTS) as (keyof typeof WEIGHTS)[]).reduce((s, k) => s + WEIGHTS[k] * parts[k], 0);
  return { slots, items, score, parts, reason: "", ruleIds: [] };
}

const finish = (o: Outfit, ctx: OutfitContext): Outfit => ({ ...o, reason: explain(o.items, ctx.rules, ctx.style), ruleIds: ruleIdsOf(o.slots, ctx.rules) });

export function scoreOutfit(slots: Partial<Record<Slot, Item>>, ctx: OutfitContext): Outfit {
  return finish(scoreCore(slots, ctx), ctx);
}

function mean(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}

/** One plain sentence, e.g. "Navy, white and brown: all in the business palette; all plain." */
export function explain(items: Item[], rules: OccasionRules, style?: StyleMode): string {
  const names = [...new Set(items.map((i) => (colorInfo(i.color)?.label ?? i.color).toLowerCase()))];
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
  const notes: string[] = [];
  const prefer = rules.palette.prefer;
  if (prefer.length && items.every((i) => prefer.includes(i.color))) notes.push(`all in the ${rules.label.toLowerCase()} palette`);
  else if (items.filter((i) => !NEUTRALS.has(i.color)).length <= 1) notes.push("neutrals with at most one accent");
  if (style && items.some((i) => itemStyleFit(i, style) >= 0.7)) notes.push(`leans ${style.label.toLowerCase()}`);
  notes.push(items.every((i) => i.pattern === "plain") ? "all plain" : "one pattern, the rest plain");
  return `${list.charAt(0).toUpperCase()}${list.slice(1)}: ${notes.join("; ")}.`;
}

/** Small deterministic PRNG for tie-breaks. */
export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

export interface Suggestion { best: Outfit | null; alternatives: Outfit[]; missing: MissingSlot[] }

const MISSING_LABELS: Record<Slot, string> = {
  top: "a clean top", bottom: "clean bottoms", dress: "a dress", shoes: "a pair of shoes", outer: "an outer layer", accessory: "an accessory",
};
export const missingLabel = (m: MissingSlot) => MISSING_LABELS[m.slot];

/**
 * Best outfit plus 2 alternatives that differ in top, bottom or dress (design doc §5.2).
 * Unfillable required slots are reported in `missing`; the outfit is built from the slots that can be filled.
 */
export function suggest(wardrobe: Item[], ctx: OutfitContext): Suggestion {
  const { rules } = ctx;
  const avoid = avoidOf(rules);
  const usable = wardrobe.filter((i) => !ctx.exclude?.has(i.id));
  const def = (slot: Slot) => rules.slots.find((s) => s.slot === slot);
  const qualifies = (slot: Slot, i: Item) => i.category === slot && !!def(slot)?.types.includes(i.type) && !avoid.has(i.type);
  const candCache = new Map<Slot, Item[]>();
  const cands = (slot: Slot) => {
    let c = candCache.get(slot);
    if (!c) candCache.set(slot, (c = usable.filter((i) => i.status === "clean" && qualifies(slot, i))));
    return c;
  };
  // Bound the search: only the best MAX_PER_SLOT candidates of each slot are combined.
  const season0 = seasonOf(ctx.date);
  const prunedCache = new Map<Slot, Item[]>();
  const pruned = (slot: Slot) => {
    let c = prunedCache.get(slot);
    if (!c) {
      const all = cands(slot);
      const rank = (i: Item) => itemOccasionFit(i, rules) + freshness(i, ctx.date, ctx.wearLog) + (i.seasons.includes(season0) ? 1 : 0);
      c = all.length <= MAX_PER_SLOT ? all : all.map((i) => [i, rank(i)] as const).sort((a, b) => b[1] - a[1]).slice(0, MAX_PER_SLOT).map((x) => x[0]);
      prunedCache.set(slot, c);
    }
    return c;
  };

  // Which slot sets satisfy the rule: oneOf alternatives, plus every required slot outside them.
  const alt = rules.slots.find((s) => s.oneOf)?.oneOf;
  const governed = new Set((alt ?? []).flat());
  const always = rules.slots.filter((s) => s.required && !governed.has(s.slot)).map((s) => s.slot);
  const options: Slot[][] = (alt ?? [[]]).map((set) => [...new Set([...always, ...set])].filter((s) => def(s)));
  const missingOf = (opt: Slot[]) => opt.filter((s) => !cands(s).length);
  const complete = options.filter((o) => !missingOf(o).length);
  const chosen = complete.length ? complete : [options.reduce((a, b) => (missingOf(b).length < missingOf(a).length ? b : a))];

  const missing: MissingSlot[] = complete.length ? [] : missingOf(chosen[0]).map((slot) => ({
    slot,
    types: def(slot)!.types.filter((t) => !avoid.has(t)),
    ruleId: def(slot)!.why,
    inLaundry: usable.find((i) => i.status === "laundry" && qualifies(slot, i)) ?? null,
  }));

  const season = seasonOf(ctx.date);
  const random = rng(ctx.seed ?? 0);
  const outerOptional = !!def("outer") && !chosen.some((o) => o.includes("outer"));
  const outers = outerOptional ? pruned("outer") : [];
  const outerChoices: (Item | null)[] =
    season === "winter" || season === "fall" ? (outers.length ? outers : [null])
      : season === "spring" ? [null, ...outers] : [null];

  const scored: Outfit[] = [];
  for (const opt of chosen) {
    const fillable = opt.filter((s) => pruned(s).length);
    const build = (n: number, acc: Partial<Record<Slot, Item>>) => {
      if (n === fillable.length) {
        for (const o of outerChoices) {
          const slots = o ? { ...acc, outer: o } : acc;
          if (!Object.keys(slots).length || breaksHardRules(itemsOf(slots), rules)) continue;
          const outfit = scoreCore(slots, ctx);
          outfit.score += random() * 0.05; // small jitter: reorders near-ties only
          scored.push(outfit);
        }
        return;
      }
      for (const item of pruned(fillable[n])) build(n + 1, { ...acc, [fillable[n]]: item });
    };
    build(0, {});
  }
  if (!scored.length) return { best: null, alternatives: [], missing };
  scored.sort((a, b) => b.score - a.score);

  const accessories = def("accessory") ? pruned("accessory") : [];
  const picked: Outfit[] = [];
  for (const o of scored) {
    if (picked.every((p) => differsEnough(p, o))) picked.push(withAccessory(o, accessories, ctx));
    // (reason and ruleIds are built below, for picked outfits only)
    if (picked.length === 6) break;
  }
  // Rotate through the strongest distinct outfits so "another" always shows something new.
  const k = (ctx.offset ?? 0) % picked.length;
  const order = [...picked.slice(k), ...picked.slice(0, k)].map((o) => finish(o, ctx));
  return { best: order[0], alternatives: order.slice(1, 3), missing };
}

/** Two outfits are different when they differ in the top, bottom or dress slot. */
export function differsEnough(a: Outfit, b: Outfit): boolean {
  return (["top", "bottom", "dress"] as const).some((s) => a.slots[s]?.id !== b.slots[s]?.id);
}

/** Add the occasion's best accessory when it raises the score. */
function withAccessory(o: Outfit, accessories: Item[], ctx: OutfitContext): Outfit {
  let best = o;
  for (const a of accessories) {
    const slots = { ...o.slots, accessory: a };
    if (breaksHardRules(itemsOf(slots), ctx.rules)) continue;
    const s = scoreCore(slots, ctx);
    if (s.score > best.score) best = s;
  }
  return best;
}

export const outfitLabel = (o: Outfit) => o.items.map((i) => itemName(i)).join(", ");
