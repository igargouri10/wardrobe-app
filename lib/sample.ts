import type { Item } from "./model";

type Row = Omit<Item, "id" | "addedOn" | "status" | "seasons"> & Partial<Pick<Item, "status" | "seasons">>;

// Example wardrobe shown on first visit (labeled as an example in the UI).
const ROWS: Row[] = [
  { category: "top", type: "t-shirt", color: "white", pattern: "plain", sizeLabel: "M", fit: "regular", brand: "Uniqlo", formality: 1 },
  { category: "top", type: "t-shirt", color: "black", pattern: "plain", sizeLabel: "M", fit: "oversized", brand: "H&M", formality: 1 },
  { category: "top", type: "polo", color: "navy", pattern: "plain", sizeLabel: "M", fit: "regular", formality: 3 },
  { category: "top", type: "shirt", color: "light-blue", pattern: "striped", sizeLabel: "M", fit: "regular", brand: "Gap", formality: 4 },
  { category: "top", type: "sweater", color: "cream", pattern: "plain", sizeLabel: "L", fit: "relaxed", formality: 3, seasons: ["fall", "winter"] },
  { category: "top", type: "hoodie", color: "cobalt", pattern: "plain", sizeLabel: "L", fit: "oversized", brand: "Nike", formality: 1 },
  { category: "bottom", type: "jeans", color: "indigo", pattern: "plain", sizeLabel: "30W x 32L", waistIn: 30, inseamIn: 32, fit: "straight", brand: "Levi's", formality: 2 },
  { category: "bottom", type: "chinos", color: "beige", pattern: "plain", sizeLabel: "31W x 32L", waistIn: 31, inseamIn: 32, fit: "slim", formality: 3 },
  { category: "bottom", type: "joggers", color: "grey", pattern: "plain", sizeLabel: "M", fit: "relaxed", brand: "Adidas", formality: 1, status: "laundry" },
  { category: "bottom", type: "shorts", color: "olive", pattern: "plain", sizeLabel: "M", fit: "regular", formality: 1, seasons: ["spring", "summer"] },
  { category: "outer", type: "jacket", color: "black", pattern: "plain", sizeLabel: "M", fit: "regular", formality: 2 },
  { category: "outer", type: "coat", color: "camel", pattern: "plain", sizeLabel: "M", fit: "regular", formality: 4, seasons: ["fall", "winter"] },
  { category: "shoes", type: "sneakers", color: "white", pattern: "plain", sizeLabel: "US 10", fit: "regular", brand: "New Balance", formality: 2 },
  { category: "shoes", type: "loafers", color: "brown", pattern: "plain", sizeLabel: "US 10", fit: "regular", formality: 4 },
  { category: "accessory", type: "cap", color: "navy", pattern: "plain", sizeLabel: "One size", fit: "regular", brand: "New Balance", formality: 1 },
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
