import { z } from "zod";
import { COLORS, TYPES, OCCASION_IDS, LINES, type OccasionId, type Line } from "./model";
import athleticMenswear from "../content/occasions/athletic.menswear.json";
import athleticWomenswear from "../content/occasions/athletic.womenswear.json";
import businessMenswear from "../content/occasions/business.menswear.json";
import businessWomenswear from "../content/occasions/business.womenswear.json";
import casualMenswear from "../content/occasions/casual.menswear.json";
import casualWomenswear from "../content/occasions/casual.womenswear.json";
import dateMenswear from "../content/occasions/date.menswear.json";
import dateWomenswear from "../content/occasions/date.womenswear.json";
import formalMenswear from "../content/occasions/formal.menswear.json";
import formalWomenswear from "../content/occasions/formal.womenswear.json";
import streetwearMenswear from "../content/occasions/streetwear.menswear.json";
import streetwearWomenswear from "../content/occasions/streetwear.womenswear.json";

// Occasion rules are data (content/occasions/<occasion>.<line>.json), validated by zod (spec §6.2).
// Task 6 adds the 12 real files: import each below and add it to RULE_FILES.
// Defined in model.ts (the plan schema needs them) and re-exported here to avoid an import cycle.
export { OCCASION_IDS, LINES, type OccasionId, type Line };
export const SLOTS = ["top", "bottom", "dress", "outer", "shoes", "accessory"] as const;
export type Slot = (typeof SLOTS)[number];

const typeValue = z.string().refine((t) => TYPES.some((x) => x.value === t), "unknown type");
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD")
  .refine((d) => { const t = new Date(`${d}T00:00:00Z`); return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d; }, "date does not exist");

export const occasionSchema = z.object({
  occasion: z.enum(OCCASION_IDS),
  line: z.enum(LINES),
  label: z.string().min(1),
  blurb: z.string().min(1),
  slots: z
    .array(
      z.object({
        slot: z.enum(SLOTS),
        required: z.boolean(),
        types: z.array(typeValue).min(1),
        /** Alternative slot sets, e.g. [["dress"], ["top","bottom"]]. Any one set satisfies the rule. */
        oneOf: z.array(z.array(z.enum(SLOTS)).min(1)).min(2).optional(),
        why: z.string().min(1),
      }),
    )
    .min(1),
  avoid: z.array(z.object({ types: z.array(typeValue).min(1), why: z.string().min(1) })),
  palette: z.object({ prefer: z.array(z.string()), why: z.string().min(1) }),
  patterns: z.object({ max_bold: z.number().int().min(0), why: z.string().min(1) }),
  formality: z.tuple([z.number().int().min(1).max(5), z.number().int().min(1).max(5)]),
  rules: z.record(z.object({ text: z.string().min(1), source: z.string().min(1) })),
  sources: z.record(
    z.object({
      publisher: z.string().min(1),
      author: z.string().optional(),
      title: z.string().min(1),
      url: z.string().url().startsWith("https://", "source url must be https"),
      published: date,
      updated: date.optional(),
      checked_on: date,
    }),
  ),
});
export type OccasionRules = z.infer<typeof occasionSchema>;

export const RULE_FILES: unknown[] = [
  athleticMenswear,
  athleticWomenswear,
  businessMenswear,
  businessWomenswear,
  casualMenswear,
  casualWomenswear,
  dateMenswear,
  dateWomenswear,
  formalMenswear,
  formalWomenswear,
  streetwearMenswear,
  streetwearWomenswear,
];

export const OCCASIONS: OccasionRules[] = RULE_FILES.map((f) => occasionSchema.parse(f));

export function rulesFor(occasion: OccasionId, line: Line): OccasionRules {
  const r = OCCASIONS.find((o) => o.occasion === occasion && o.line === line);
  if (!r) throw new Error(`No occasion rules for ${occasion}/${line}`);
  return r;
}

/** Latest checked_on across all files (YYYY-MM-DD). Empty string when there are no rule files. */
export function rulesLastChecked(): string {
  return OCCASIONS.flatMap((o) => Object.values(o.sources).map((s) => s.checked_on)).reduce((a, b) => (b > a ? b : a), "");
}

function monthsBetween(from: string, to: string): number {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  return (ty - fy) * 12 + (tm - fm) - (td < fd ? 1 : 0);
}

/** Cross-checks the whole rulebook. Returns a problem list; empty means OK. */
export function validateRulebook(files: unknown[]): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  files.forEach((raw, i) => {
    const parsed = occasionSchema.safeParse(raw);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) problems.push(`file ${i}: ${issue.path.join(".")}: ${issue.message}`);
      return;
    }
    const f = parsed.data;
    const id = `${f.occasion}/${f.line}`;
    if (seen.has(id)) problems.push(`${id}: duplicate file`);
    seen.add(id);
    const whys: [string, string][] = [
      ...f.slots.map((s, n): [string, string] => [`slots.${n}`, s.why]),
      ...f.avoid.map((a, n): [string, string] => [`avoid.${n}`, a.why]),
      ["palette", f.palette.why],
      ["patterns", f.patterns.why],
    ];
    for (const [where, why] of whys) if (!f.rules[why]) problems.push(`${id}: ${where} why "${why}" is not a rule id`);
    for (const [rid, r] of Object.entries(f.rules)) {
      if (!f.sources[r.source]) problems.push(`${id}: rule ${rid} source "${r.source}" is not a source id`);
    }
    for (const c of f.palette.prefer) {
      if (!COLORS.some((x) => x.value === c)) problems.push(`${id}: palette color "${c}" is not a known color`);
    }
    const defined = new Set(f.slots.map((s) => s.slot));
    f.slots.forEach((s, n) => {
      for (const opt of s.oneOf ?? []) for (const o of opt) if (!defined.has(o)) problems.push(`${id}: slots.${n} oneOf names slot "${o}", which this file does not define`);
    });
    if (f.formality[0] > f.formality[1]) problems.push(`${id}: formality min ${f.formality[0]} is above max ${f.formality[1]}`);
    const cited = new Set(Object.values(f.rules).map((r) => r.source));
    for (const sid of Object.keys(f.sources)) if (!cited.has(sid)) problems.push(`${id}: source ${sid} is not cited by any rule`);
    const publishers = new Set(Object.entries(f.sources).filter(([sid]) => cited.has(sid)).map(([, s]) => s.publisher));
    if (publishers.size < 2) problems.push(`${id}: needs at least 2 distinct publishers cited by rules, has ${publishers.size}`);
    for (const [sid, s] of Object.entries(f.sources)) {
      const when = s.updated ?? s.published;
      if (monthsBetween(when, s.checked_on) > 24) problems.push(`${id}: source ${sid} is older than 24 months at checked_on`);
    }
  });
  return problems;
}
