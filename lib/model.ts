import { z } from "zod";
import type { GarmentKind } from "./garments";
import { hashSeed, pickBackdrop, type Tile } from "./garments";
import { migratePlan } from "./migrate";

export const OCCASION_IDS = ["casual", "business", "formal", "date", "athletic", "streetwear"] as const;
export type OccasionId = (typeof OCCASION_IDS)[number];
export const LINES = ["menswear", "womenswear"] as const;
export type Line = (typeof LINES)[number];

// Wardrobe data model (design doc §4). Measurements are stored in centimeters.

export const CATEGORIES = [
  { value: "top", label: "Top", plural: "Tops" },
  { value: "bottom", label: "Bottom", plural: "Bottoms" },
  { value: "dress", label: "Dress", plural: "Dresses" },
  { value: "outer", label: "Outerwear", plural: "Outer" },
  { value: "shoes", label: "Shoes", plural: "Shoes" },
  { value: "accessory", label: "Accessory", plural: "Accessories" },
] as const;
export type Category = (typeof CATEGORIES)[number]["value"];

export const TYPES: { value: string; label: string; category: Category; kind: GarmentKind }[] = [
  { value: "t-shirt", label: "T-shirt", category: "top", kind: "tee" },
  { value: "polo", label: "Polo", category: "top", kind: "tee" },
  { value: "shirt", label: "Shirt", category: "top", kind: "shirt" },
  { value: "sweater", label: "Sweater", category: "top", kind: "sweater" },
  { value: "crewneck", label: "Crewneck sweatshirt", category: "top", kind: "sweater" },
  { value: "hoodie", label: "Hoodie", category: "top", kind: "hoodie" },
  { value: "blouse", label: "Blouse", category: "top", kind: "shirt" },
  { value: "tank", label: "Tank top", category: "top", kind: "tee" },
  { value: "turtleneck", label: "Turtleneck", category: "top", kind: "sweater" },
  { value: "quarter-zip", label: "Quarter-zip", category: "top", kind: "sweater" },
  { value: "dress-shirt", label: "Dress shirt", category: "top", kind: "shirt" },
  { value: "graphic-tee", label: "Graphic tee", category: "top", kind: "tee" },
  { value: "jeans", label: "Jeans", category: "bottom", kind: "jeans" },
  { value: "chinos", label: "Chinos", category: "bottom", kind: "jeans" },
  { value: "trousers", label: "Trousers", category: "bottom", kind: "jeans" },
  { value: "joggers", label: "Joggers", category: "bottom", kind: "jeans" },
  { value: "cargo", label: "Cargo pants", category: "bottom", kind: "jeans" },
  { value: "shorts", label: "Shorts", category: "bottom", kind: "shorts" },
  { value: "skirt", label: "Skirt", category: "bottom", kind: "shorts" },
  { value: "sweatpants", label: "Sweatpants", category: "bottom", kind: "jeans" },
  { value: "leggings", label: "Leggings", category: "bottom", kind: "jeans" },
  { value: "dress", label: "Dress", category: "dress", kind: "shirt" },
  { value: "jumpsuit", label: "Jumpsuit", category: "dress", kind: "jeans" },
  { value: "jacket", label: "Jacket", category: "outer", kind: "jacket" },
  { value: "coat", label: "Coat", category: "outer", kind: "jacket" },
  { value: "blazer", label: "Blazer", category: "outer", kind: "jacket" },
  { value: "track-jacket", label: "Track jacket", category: "outer", kind: "jacket" },
  { value: "suit-jacket", label: "Suit jacket", category: "outer", kind: "jacket" },
  { value: "cardigan", label: "Cardigan", category: "outer", kind: "sweater" },
  { value: "sneakers", label: "Sneakers", category: "shoes", kind: "sneaker" },
  { value: "boots", label: "Boots", category: "shoes", kind: "boot" },
  { value: "loafers", label: "Loafers", category: "shoes", kind: "loafer" },
  { value: "oxfords", label: "Oxfords", category: "shoes", kind: "loafer" },
  { value: "derbies", label: "Derbies", category: "shoes", kind: "loafer" },
  { value: "chelsea-boots", label: "Chelsea boots", category: "shoes", kind: "boot" },
  { value: "heels", label: "Heels", category: "shoes", kind: "loafer" },
  { value: "flats", label: "Flats", category: "shoes", kind: "loafer" },
  { value: "sandals", label: "Sandals", category: "shoes", kind: "loafer" },
  { value: "running-shoes", label: "Running shoes", category: "shoes", kind: "sneaker" },
  { value: "high-top-sneakers", label: "High-top sneakers", category: "shoes", kind: "sneaker" },
  { value: "cap", label: "Cap", category: "accessory", kind: "cap" },
  { value: "beanie", label: "Beanie", category: "accessory", kind: "cap" },
  { value: "belt", label: "Belt", category: "accessory", kind: "belt" },
  { value: "tie", label: "Tie", category: "accessory", kind: "belt" },
  { value: "bag", label: "Bag", category: "accessory", kind: "belt" },
];

/** Named colors: the name is always shown next to the swatch (never color alone). */
export const COLORS: { value: string; label: string; hex: string }[] = [
  { value: "white", label: "White", hex: "#FAFAF7" },
  { value: "cream", label: "Cream", hex: "#EFE6D6" },
  { value: "beige", label: "Beige", hex: "#D8C3A0" },
  { value: "camel", label: "Camel", hex: "#C08A52" },
  { value: "brown", label: "Brown", hex: "#6B4428" },
  { value: "grey", label: "Grey", hex: "#9A9A9A" },
  { value: "charcoal", label: "Charcoal", hex: "#3C3C3C" },
  { value: "black", label: "Black", hex: "#141414" },
  { value: "navy", label: "Navy", hex: "#1F2A4D" },
  { value: "indigo", label: "Indigo denim", hex: "#24346B" },
  { value: "light-blue", label: "Light blue", hex: "#A8C8E8" },
  { value: "cobalt", label: "Cobalt", hex: "#2E55D9" },
  { value: "green", label: "Green", hex: "#2F7D4F" },
  { value: "olive", label: "Olive", hex: "#6B7440" },
  { value: "yellow", label: "Yellow", hex: "#F2C94C" },
  { value: "orange", label: "Orange", hex: "#E8762E" },
  { value: "red", label: "Red", hex: "#C8322D" },
  { value: "burgundy", label: "Burgundy", hex: "#6E1F2E" },
  { value: "pink", label: "Pink", hex: "#F2A7B8" },
  { value: "purple", label: "Purple", hex: "#6C4A9E" },
];

export const PATTERNS = ["plain", "striped", "checked", "graphic", "print"] as const;
export const FITS = ["slim", "straight", "regular", "relaxed", "baggy", "oversized"] as const;
export const SEASONS = ["spring", "summer", "fall", "winter"] as const;
export const STATUSES = ["clean", "laundry", "worn_out"] as const;
export const STATUS_LABELS: Record<(typeof STATUSES)[number], string> = {
  clean: "Clean",
  laundry: "In the laundry",
  worn_out: "Worn out",
};

/** Brands offered in the brand picker; also the M3 size-chart list. Free text is allowed too. */
export const BRANDS = [
  "Adidas", "Converse", "Gap", "H&M", "Levi's", "New Balance", "Nike", "Puma", "Reebok", "Uniqlo", "Vans",
] as const;

const cm = (min: number, max: number) => z.number().min(min).max(max).optional();

export const profileSchema = z.object({
  unitSystem: z.enum(["metric", "us"]).default("us"),
  heightCm: cm(120, 230),
  chestCm: cm(60, 160),
  waistCm: cm(50, 180),
  hipsCm: cm(60, 180),
  inseamCm: cm(50, 110),
  neckCm: cm(25, 60),
  sleeveCm: cm(40, 100),
  footCm: cm(18, 34),
  fitPreference: z.enum(["slim", "regular", "relaxed"]).default("regular"),
  outfitsFor: z.enum(["menswear", "womenswear", "both"]).default("both"),
});
export type Profile = z.infer<typeof profileSchema>;

/** Plausible ranges in cm, shared with the form so typed values are checked the same way. */
export const MEASUREMENTS = [
  { key: "heightCm", label: "Height", min: 120, max: 230, help: "Standing, without shoes." },
  { key: "chestCm", label: "Chest", min: 60, max: 160, help: "Around the fullest part, under the arms." },
  { key: "waistCm", label: "Waist", min: 50, max: 180, help: "Where you wear your trousers." },
  { key: "hipsCm", label: "Hips", min: 60, max: 180, help: "Around the widest part." },
  { key: "inseamCm", label: "Inseam", min: 50, max: 110, help: "Crotch to ankle, inside of the leg." },
  { key: "neckCm", label: "Neck", min: 25, max: 60, help: "Around the base of the neck." },
  { key: "sleeveCm", label: "Sleeve", min: 40, max: 100, help: "Shoulder to wrist, arm relaxed." },
  { key: "footCm", label: "Foot length", min: 18, max: 34, help: "Heel to longest toe, standing." },
] as const;
export type MeasurementKey = (typeof MEASUREMENTS)[number]["key"];

export const itemSchema = z.object({
  id: z.string().min(1).max(64),
  category: z.enum(["top", "bottom", "dress", "outer", "shoes", "accessory"]),
  type: z.string().refine((t) => TYPES.some((x) => x.value === t), "Unknown clothing type"),
  color: z.string().refine((c) => COLORS.some((x) => x.value === c), "Unknown color"),
  pattern: z.enum(PATTERNS),
  sizeLabel: z.string().trim().min(1, "Enter a size").max(20),
  waistIn: z.number().min(24).max(60).optional(),
  inseamIn: z.number().min(24).max(40).optional(),
  fit: z.enum(FITS),
  brand: z.string().trim().max(40).optional(),
  formality: z.number().int().min(1).max(5),
  seasons: z.array(z.enum(SEASONS)).max(4),
  status: z.enum(STATUSES),
  addedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** Downscaled photo (JPEG, or WebP cut-out) kept on this device in IndexedDB and backups, or a bundled sample path. */
  photo: z.union([
    z.string().max(800_000).regex(/^data:image\/(jpeg|webp);base64,[A-Za-z0-9+/]+=*$/),
    z.string().regex(/^\/sample\/[a-z0-9-]+\.webp$/),
  ]).optional(),
  photoSource: z.enum(["upload", "cutout"]).optional(),
}).refine((i) => TYPES.find((t) => t.value === i.type)?.category === i.category, {
  message: "Type does not belong to this category",
  path: ["type"],
});
export type Item = z.infer<typeof itemSchema>;

export const EXPORT_VERSION = 3;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const wearEntrySchema = z.object({ itemId: z.string().min(1).max(64), date: isoDate });
const planBase = {
  weekStart: isoDate,
  locked: z.record(z.string().regex(/^[0-6]$/), z.array(z.string().max(64)).max(6)),
  laundryDay: z.number().int().min(0).max(6).nullable(),
  seed: z.number().int().min(0).max(1_000_000),
};
export const planSchema = z.object({
  ...planBase,
  days: z.array(z.object({
    occasion: z.enum(OCCASION_IDS),
    line: z.enum(LINES),
    style: z.string().regex(/^[a-z-]+$/).optional(),
  })).length(7),
});
export type Plan = z.infer<typeof planSchema>;

/** Plans saved before M6 (v2): one style id per day. Migrated by migratePlan(), which turns anything unknown into Casual. */
export const planV2Schema = z.object({ ...planBase, styles: z.array(z.unknown()).length(7) });
export type PlanV2 = z.infer<typeof planV2Schema>;

const exportBase = {
  app: z.literal("wardrobe"),
  exportedAt: z.string(),
  profile: profileSchema,
  items: z.array(itemSchema).max(2000),
  wearLog: z.array(wearEntrySchema).max(20000),
};
const exportV3 = z.object({ ...exportBase, version: z.literal(3), plan: planSchema.nullable() });
/** Version 2 files (M2-M5): the plan has styles; migrated to occasion days. */
const exportV2 = z.object({ ...exportBase, version: z.literal(2), plan: planV2Schema.nullable() })
  .transform((v) => ({ ...v, version: 3 as const, plan: v.plan ? migratePlan(v.plan, v.profile.outfitsFor) : null }));
/** Version 1 files (M1) had no wear log or plan; they import with empty ones. */
const exportV1 = z.object({
  app: z.literal("wardrobe"),
  version: z.literal(1),
  exportedAt: z.string(),
  profile: profileSchema,
  items: z.array(itemSchema).max(2000),
}).transform((v) => ({ ...v, version: 3 as const, wearLog: [], plan: null }));
export const exportSchema = z.union([exportV3, exportV2, exportV1]);
export type ExportFile = z.output<typeof exportV3>;

export const typeInfo = (type: string) => TYPES.find((t) => t.value === type);
export const colorInfo = (color: string) => COLORS.find((c) => c.value === color);
export const categoryInfo = (c: Category) => CATEGORIES.find((x) => x.value === c)!;

/** "Blue jeans", "White t-shirt": what people call the item. */
export function itemName(item: Pick<Item, "color" | "type">): string {
  const color = colorInfo(item.color)?.label ?? item.color;
  const type = typeInfo(item.type)?.label ?? item.type;
  return `${color} ${type.toLowerCase()}`;
}

/** "30W × 32L · straight fit" */
export function itemSizeLine(item: Pick<Item, "sizeLabel" | "fit" | "category" | "waistIn" | "inseamIn">): string {
  const size = item.category === "bottom" && item.waistIn && item.inseamIn
    ? `${item.waistIn}W × ${item.inseamIn}L`
    : item.sizeLabel;
  return `${size} · ${item.fit} fit`;
}

/** The illustration for an item: its garment shape, color, pattern and a readable backdrop. */
export function tileFor(item: Pick<Item, "id" | "type" | "color" | "pattern">): Tile {
  const color = colorInfo(item.color) ?? COLORS[0];
  return {
    kind: typeInfo(item.type)?.kind ?? "tee",
    colorName: color.label,
    colorHex: color.hex,
    pattern: item.pattern,
    backdrop: pickBackdrop(color.hex, hashSeed(item.id)),
  };
}
