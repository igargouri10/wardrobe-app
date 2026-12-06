import { slotsOf, suggest, type MissingSlot, type Outfit, type WearEntry } from "./outfits";
import { rulesFor, type Line, type OccasionId } from "./occasions";
import type { Item, Plan } from "./model";
import { STYLES } from "./styles";

// Weekly planner (design doc §5.4): greedy, deterministic for a seed, laundry aware.

export interface PlanInput {
  weekStart: string; // a Monday, YYYY-MM-DD
  days: Plan["days"]; // 7 occasion days, Monday first
  locked: Record<number, string[]>; // day index -> item ids the user locked
  laundryDay: number | null; // 0 = Monday; laundry items come back the day after
  seed: number;
}

export interface PlanDay {
  date: string;
  occasion: OccasionId;
  line: Line;
  /** Optional style refinement (old style mode id), if the day has one. */
  style?: string;
  outfit: Outfit | null;
  isLocked: boolean;
  relaxed: string | null; // which rule was loosened, in plain words
  /** Required slots that could not be filled; inLaundry says whether a laundry item would fill it. */
  missing: MissingSlot[];
}

/** Max uses per week by category, then the order rules are loosened when the wardrobe is small. */
const LIMITS: Record<Item["category"], number> = { top: 1, bottom: 2, dress: 1, shoes: 2, outer: 7, accessory: 7 };
const RELAX_STEPS: { limits: Partial<Record<Item["category"], number>>; note: string }[] = [
  { limits: {}, note: "" },
  { limits: { bottom: 3, shoes: 3 }, note: "Bottoms or shoes repeat a third time this week." },
  { limits: { bottom: 4, shoes: 4 }, note: "Bottoms or shoes repeat often this week: add more for more variety." },
  { limits: { top: 2, bottom: 4, shoes: 4, dress: 2 }, note: "A top repeats this week: add more tops for more variety." },
  { limits: { top: 7, bottom: 7, shoes: 7, dress: 7 }, note: "Repeats allowed: the wardrobe is too small for a varied week." },
];

/** The profile decides the line unless it says "both": then each day keeps its own. */
export function withProfileLine(days: Plan["days"], outfitsFor: string | undefined): Plan["days"] {
  if (outfitsFor !== "menswear" && outfitsFor !== "womenswear") return days;
  return days.map((d) => (d.line === outfitsFor ? d : { ...d, line: outfitsFor }));
}

export const addDays = (date: string, n: number) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Monday of the week containing `date`. */
export function mondayOf(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  return addDays(date, -((d.getUTCDay() + 6) % 7));
}

export function planWeek(wardrobe: Item[], input: PlanInput, wearLog: WearEntry[] = []): PlanDay[] {
  const uses = new Map<string, number>();
  const log: WearEntry[] = [...wearLog];
  const days: PlanDay[] = Array.from({ length: 7 }, (_, i) => ({
    date: addDays(input.weekStart, i),
    occasion: (input.days[i] ?? input.days[0]).occasion,
    line: (input.days[i] ?? input.days[0]).line,
    style: (input.days[i] ?? input.days[0]).style,
    outfit: null,
    isLocked: false,
    relaxed: null,
    missing: [],
  }));

  const availableOn = (day: number) => wardrobe.filter((i) =>
    i.status === "clean" || (i.status === "laundry" && input.laundryDay !== null && day > input.laundryDay));
  const count = (items: Item[], date: string) => {
    for (const it of items) { uses.set(it.id, (uses.get(it.id) ?? 0) + 1); log.push({ itemId: it.id, date }); }
  };

  // Locked days first: they claim their pieces before anything else is planned.
  for (const [k, ids] of Object.entries(input.locked)) {
    const d = Number(k);
    const items = ids.map((id) => wardrobe.find((w) => w.id === id)).filter((x): x is Item => !!x && x.status !== "worn_out");
    if (d < 0 || d > 6 || items.length !== ids.length) continue; // a locked piece was deleted: plan the day again
    days[d].outfit = { slots: slotsOf(items), items, score: 0, parts: { style: 0, color: 0, formality: 0, freshness: 0, season: 0 }, reason: "Locked by you.", ruleIds: [] };
    days[d].isLocked = true;
    count(items, days[d].date);
  }

  for (let d = 0; d < 7; d++) {
    if (days[d].isLocked) continue;
    // Laundry items that are not back yet stay in the pool as "laundry", so a missing slot can say "in the laundry".
    const back = new Set(availableOn(d).map((i) => i.id));
    const pool = wardrobe.filter((i) => i.status !== "worn_out").map((i) => (i.status === "laundry" && back.has(i.id) ? { ...i, status: "clean" as const } : i));
    for (const step of RELAX_STEPS) {
      const limit = (c: Item["category"]) => step.limits[c] ?? LIMITS[c];
      const exclude = new Set(pool.filter((i) => (uses.get(i.id) ?? 0) >= limit(i.category)).map((i) => i.id));
      const s = suggest(pool, { rules: rulesFor(days[d].occasion, days[d].line), style: STYLES.find((x) => x.id === days[d].style), date: days[d].date, wearLog: log, exclude, seed: input.seed * 31 + d });
      // A partial outfit (a required slot is missing) is not planned, as before.
      if (s.best && !s.missing.length) {
        days[d].outfit = s.best;
        days[d].relaxed = step.note || null;
        count(s.best.items, days[d].date);
        break;
      }
      days[d].missing = s.missing;
      if (s.missing.length && step === RELAX_STEPS[0] && !pool.some((i) => i.status === "clean")) break;
    }
  }
  return days;
}
