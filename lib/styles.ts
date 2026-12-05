import { z } from "zod";
import { COLORS, FITS, PATTERNS, TYPES } from "./model";
import street from "../content/styles/street.json";
import oldSchool from "../content/styles/old-school.json";
import oldMoney from "../content/styles/old-money.json";
import korean from "../content/styles/korean.json";
import minimalist from "../content/styles/minimalist.json";
import baggy from "../content/styles/baggy.json";
import athletic from "../content/styles/athletic.json";

// Style modes are data (content/styles/*.json), so adding one needs no code change (design doc §5.3).
const typeValue = z.string().refine((t) => TYPES.some((x) => x.value === t), "unknown type");
export const styleSchema = z.object({
  id: z.string().regex(/^[a-z-]+$/),
  label: z.string().min(1),
  order: z.number().int(),
  blurb: z.string().min(1).max(120),
  fits: z.array(z.enum(FITS)).min(1),
  /** Empty palette = any color fits the style. */
  palette: z.array(z.string().refine((c) => COLORS.some((x) => x.value === c), "unknown color")),
  patterns: z.array(z.enum(PATTERNS)).min(1),
  types: z.array(typeValue).min(1),
  shoes: z.array(typeValue).min(1),
  formality: z.tuple([z.number().int().min(1).max(5), z.number().int().min(1).max(5)]),
});
export type StyleMode = z.infer<typeof styleSchema>;

export const STYLES: StyleMode[] = [street, oldSchool, oldMoney, korean, minimalist, baggy, athletic]
  .map((s) => styleSchema.parse(s))
  .sort((a, b) => a.order - b.order);

export const styleById = (id: string): StyleMode => STYLES.find((s) => s.id === id) ?? STYLES[0];
