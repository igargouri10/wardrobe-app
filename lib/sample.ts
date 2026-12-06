import type { Item } from "./model";

type Row = Omit<Item, "id" | "addedOn" | "status" | "seasons"> & Partial<Pick<Item, "status" | "seasons">>;

// Sample wardrobe shown on first visit. The 14 clothing rows are the author's own clothes, as cut-outs
// (public/sample/<name>.webp, made by scripts/make-sample.mjs; the original photos are never shipped).
// The loafers and the cap have no photo: they keep their illustration, labelled "Example" in the UI, so
// the missing-piece demos (formal needs dress shoes) stay honest.
const cut = (name: string) => ({ photo: `/sample/${name}.webp`, photoSource: "cutout" as const });
const BOTTOM = { sizeLabel: "30W x 30L", waistIn: 30, inseamIn: 30 };

const ROWS: Row[] = [
  { category: "top", type: "t-shirt", color: "white", pattern: "plain", sizeLabel: "S", fit: "regular", formality: 1, ...cut("white-tee") },
  { category: "top", type: "t-shirt", color: "purple", pattern: "plain", sizeLabel: "S", fit: "regular", formality: 1, ...cut("purple-tee") },
  { category: "top", type: "sweater", color: "cobalt", pattern: "plain", sizeLabel: "S", fit: "regular", formality: 3, seasons: ["fall", "winter"], ...cut("blue-sweater") },
  { category: "top", type: "quarter-zip", color: "navy", pattern: "plain", sizeLabel: "S", fit: "regular", formality: 3, seasons: ["fall", "winter"], ...cut("navy-quarter-zip") },
  { category: "top", type: "hoodie", color: "black", pattern: "plain", sizeLabel: "S", fit: "regular", formality: 1, ...cut("black-hoodie") },
  { category: "top", type: "hoodie", color: "burgundy", pattern: "plain", sizeLabel: "S", fit: "regular", formality: 1, ...cut("red-hoodie") },
  { category: "outer", type: "jacket", color: "black", pattern: "plain", sizeLabel: "S", fit: "regular", formality: 2, ...cut("varsity-jacket") },
  { category: "bottom", type: "jeans", color: "indigo", pattern: "plain", ...BOTTOM, fit: "straight", brand: "Lee", formality: 2, status: "laundry", ...cut("lee-jeans") },
  { category: "bottom", type: "jeans", color: "light-blue", pattern: "plain", ...BOTTOM, fit: "straight", formality: 2, ...cut("light-jeans") },
  { category: "bottom", type: "chinos", color: "beige", pattern: "plain", ...BOTTOM, fit: "slim", formality: 3, ...cut("khaki-chinos") },
  { category: "bottom", type: "sweatpants", color: "brown", pattern: "plain", ...BOTTOM, fit: "relaxed", formality: 1, ...cut("brown-sweatpants") },
  { category: "shoes", type: "running-shoes", color: "orange", pattern: "plain", sizeLabel: "US 8.5", fit: "regular", formality: 1, ...cut("orange-running-shoes") },
  { category: "shoes", type: "sneakers", color: "cream", pattern: "plain", sizeLabel: "US 8.5", fit: "regular", brand: "Adidas", formality: 2, ...cut("adidas-sneakers") },
  { category: "shoes", type: "high-top-sneakers", color: "white", pattern: "plain", sizeLabel: "US 8.5", fit: "regular", brand: "Converse", formality: 1, ...cut("converse-high-tops") },
  // Illustrated examples (no photo): shown with an "Example" badge.
  { category: "shoes", type: "loafers", color: "brown", pattern: "plain", sizeLabel: "US 8.5", fit: "regular", formality: 4 },
  { category: "accessory", type: "cap", color: "navy", pattern: "plain", sizeLabel: "One size", fit: "regular", formality: 1 },
];

export function sampleWardrobe(today = new Date()): Item[] {
  const addedOn = today.toISOString().slice(0, 10);
  return ROWS.map((r, i) => ({
    id: `sample-${String(i + 1).padStart(2, "0")}`,
    status: "clean",
    seasons: ["spring", "summer", "fall", "winter"],
    addedOn,
    ...r,
  }));
}

/** True for the sample wardrobe's illustrated pieces (no photo): the UI labels them "Example". */
export const isExampleItem = (item: { id: string; photo?: string }): boolean => item.id.startsWith("sample-") && !item.photo;
