import type { Item, MeasurementKey, Profile } from "./model";

// Fit match (design doc §6): body measurements vs. a brand's published size chart.
// Wording rule: this is a fit CONFIDENCE, never a guarantee.

export type Measure = "chest" | "waist" | "hips" | "inseam" | "foot";
export type ChartGarment = "t-shirt" | "hoodie" | "jeans" | "trousers" | "joggers" | "sneakers";

export interface ChartRow {
  brand: string;
  line: string; // men | women | unisex
  garment: ChartGarment;
  fit: string;
  sizeLabel: string;
  sizeOrder: number;
  measures: Partial<Record<Measure, [number, number]>>; // cm, min-max
  sourceUrl: string;
  checkedOn: string;
}
export interface SizeChartFile { generatedAt: string; rows: ChartRow[] }

export type Confidence = "High" | "Medium" | "Low";
export interface FitResult {
  brand: string;
  garment: ChartGarment;
  sizeLabel: string;
  confidence: Confidence;
  reason: string;
  alternative?: string; // the neighbouring size when between sizes
  estimatedFrom?: string; // set when no measurements: the owned piece the body was estimated from
  sourceUrl: string;
  checkedOn: string;
}

const PROFILE_KEY: Record<Measure, MeasurementKey> = {
  chest: "chestCm", waist: "waistCm", hips: "hipsCm", inseam: "inseamCm", foot: "footCm",
};

/** Which measurements matter for a garment, and how much (design doc §6.1). */
export const WEIGHTS: Record<ChartGarment, Partial<Record<Measure, number>>> = {
  "t-shirt": { chest: 0.75, waist: 0.25 },
  hoodie: { chest: 0.75, waist: 0.25 },
  jeans: { waist: 0.6, inseam: 0.3, hips: 0.1 },
  trousers: { waist: 0.6, inseam: 0.3, hips: 0.1 },
  joggers: { waist: 0.6, inseam: 0.3, hips: 0.1 },
  sneakers: { foot: 1 },
};

/** The chart garment for a wardrobe type, with fallbacks when a brand has no exact chart. */
export function chartGarmentsFor(type: string): ChartGarment[] {
  if (["t-shirt", "polo", "shirt", "sweater", "crewneck", "graphic-tee", "tank", "blouse", "dress-shirt", "quarter-zip", "turtleneck"].includes(type)) return ["t-shirt", "hoodie"];
  if (["hoodie", "track-jacket", "jacket"].includes(type)) return ["hoodie", "t-shirt"];
  if (["jeans", "chinos", "trousers", "cargo"].includes(type)) return ["jeans", "trousers", "joggers"];
  if (["joggers", "shorts", "sweatpants", "leggings"].includes(type)) return ["joggers", "trousers", "jeans"];
  if (["sneakers", "running-shoes", "high-top-sneakers", "boots", "chelsea-boots", "loafers", "oxfords", "derbies", "heels", "flats", "sandals"].includes(type)) return ["sneakers"];
  return [];
}

/** 1 inside the range, 0.5 within 2 cm outside it, else 0. */
export function measureFit(value: number, [min, max]: [number, number]): number {
  if (value >= min && value <= max) return 1;
  const off = value < min ? min - value : value - max;
  return off <= 2 ? 0.5 : 0;
}

interface Scored { row: ChartRow; score: number; used: Measure[]; lean: number }

function scoreRow(row: ChartRow, profile: Profile): Scored | null {
  const weights = WEIGHTS[row.garment];
  let sum = 0, wsum = 0, lean = 0;
  const used: Measure[] = [];
  for (const [m, w] of Object.entries(weights) as [Measure, number][]) {
    const range = row.measures[m];
    const v = profile[PROFILE_KEY[m]];
    if (!range || v === undefined) continue;
    sum += w * measureFit(v, range);
    wsum += w;
    used.push(m);
    // Where the body sits inside the range: 0 = bottom (roomy), 1 = top (snug).
    lean += w * (range[1] > range[0] ? Math.min(1, Math.max(0, (v - range[0]) / (range[1] - range[0]))) : 0.5);
  }
  if (!wsum) return null;
  return { row, score: sum / wsum, used, lean: lean / wsum };
}

const label = (m: Measure) => ({ chest: "Chest", waist: "Waist", hips: "Hips", inseam: "Inseam", foot: "Foot length" })[m];
const r1 = (n: number) => (Math.round(n * 10) / 10).toString();

function explainFit(row: ChartRow, profile: Profile, used: Measure[]): string {
  return used.map((m) => {
    const v = profile[PROFILE_KEY[m]]!;
    const [lo, hi] = row.measures[m]!;
    const where = v < lo ? "just under" : v > hi ? "just over" : "fits";
    return `${label(m)} ${r1(v)} cm ${where} ${row.sizeLabel} (${lo === hi ? r1(lo) : `${r1(lo)}–${r1(hi)}`} cm)`;
  }).join(". ") + ".";
}

/**
 * Best size for one brand and garment. Preference nudges near-ties: slim picks the size
 * where the body sits high in the range (snug), relaxed the one where it sits low (roomy).
 */
export function matchBrand(rows: ChartRow[], profile: Profile): FitResult | null {
  const scored = rows.map((r) => scoreRow(r, profile)).filter((s): s is Scored => !!s);
  if (!scored.length) return null;
  const pref = profile.fitPreference;
  const adj = (s: Scored) => s.score + 0.05 * (pref === "slim" ? s.lean : pref === "relaxed" ? 1 - s.lean : 0.5 - Math.abs(0.5 - s.lean));
  scored.sort((a, b) => adj(b) - adj(a) || a.row.sizeOrder - b.row.sizeOrder);
  const [best, next] = scored;
  const gap = next ? best.score - next.score : 1;
  const confidence: Confidence = best.score >= 0.9 && gap >= 0.2 ? "High" : best.score >= 0.7 ? "Medium" : "Low";
  const between = confidence !== "High" && next && next.score >= best.score - 0.2 ? next.row.sizeLabel : undefined;
  return {
    brand: best.row.brand,
    garment: best.row.garment,
    sizeLabel: best.row.sizeLabel,
    confidence,
    reason: explainFit(best.row, profile, best.used) + (between ? ` Between sizes: ${best.row.sizeLabel} or ${between}.` : ""),
    alternative: between,
    sourceUrl: best.row.sourceUrl,
    checkedOn: best.row.checkedOn,
  };
}

/** Body estimate from a piece you own: the middle of its chart range (used when no measurements are entered). */
export function bodyFromItem(item: Item, chart: SizeChartFile): Partial<Profile> | null {
  if (!item.brand) return null;
  for (const g of chartGarmentsFor(item.type)) {
    const label = item.category === "bottom" && item.waistIn ? String(item.waistIn) : item.sizeLabel;
    const row = chart.rows.find((r) => r.brand.toLowerCase() === item.brand!.toLowerCase() && r.garment === g
      && normalizeLabel(r.sizeLabel) === normalizeLabel(label));
    if (!row) continue;
    const out: Partial<Profile> = {};
    for (const [m, range] of Object.entries(row.measures) as [Measure, [number, number]][]) out[PROFILE_KEY[m]] = (range[0] + range[1]) / 2;
    return out;
  }
  return null;
}

export const normalizeLabel = (s: string) => s.toUpperCase().replace(/^US\s*/, "").replace(/\s+/g, "").replace(/W$/, "");

/**
 * Your size at every brand that has a chart for this kind of item. Uses your measurements;
 * without them, falls back to a piece you own (never better than Medium).
 */
export function sizesAcrossBrands(itemType: string, profile: Profile, chart: SizeChartFile, owned: Item[] = []): FitResult[] {
  const garments = chartGarmentsFor(itemType);
  const brands = [...new Set(chart.rows.map((r) => r.brand))].sort();
  let body: Profile = profile;
  let fromItem: Item | null = null;
  const hasOwn = garments.some((g) => Object.keys(WEIGHTS[g]).some((m) => profile[PROFILE_KEY[m as Measure]] !== undefined));
  if (!hasOwn) {
    for (const it of owned) {
      const est = bodyFromItem(it, chart);
      if (est && chartGarmentsFor(it.type).some((g) => garments.includes(g))) { body = { ...profile, ...est }; fromItem = it; break; }
    }
  }
  const out: FitResult[] = [];
  for (const brand of brands) {
    for (const g of garments) {
      const rows = chart.rows.filter((r) => r.brand === brand && r.garment === g && r.line !== "women");
      if (!rows.length) continue;
      const m = matchBrand(rows, body);
      if (m) {
        if (fromItem) {
          m.confidence = m.confidence === "High" ? "Medium" : m.confidence;
          m.estimatedFrom = `${fromItem.brand} ${fromItem.sizeLabel}`;
        }
        out.push(m);
      }
      break; // first garment chart the brand has wins
    }
  }
  return out;
}
