import type { Item } from "../model";

// The 14 test photos (scripts/cutout-check.mjs) as plain data, without photos. Used by the golden outfit tests.
const ALL: Item["seasons"] = ["spring", "summer", "fall", "winter"];
const row = (n: number, r: Omit<Item, "id" | "status" | "seasons" | "addedOn" | "pattern" | "sizeLabel"> & Partial<Pick<Item, "seasons" | "pattern" | "sizeLabel">>): Item => ({
  id: `test-${String(n).padStart(2, "0")}`,
  status: "clean",
  seasons: ALL,
  addedOn: "2026-12-05",
  pattern: "plain",
  sizeLabel: "M",
  ...r,
});

export const TEST_WARDROBE: Item[] = [
  row(1, { category: "top", type: "t-shirt", color: "white", fit: "regular", formality: 1 }),
  row(2, { category: "top", type: "sweater", color: "light-blue", fit: "regular", formality: 3, seasons: ["fall", "winter"] }),
  row(3, { category: "bottom", type: "jeans", color: "indigo", fit: "straight", formality: 2, sizeLabel: "32W x 32L" }),
  row(4, { category: "bottom", type: "chinos", color: "beige", fit: "slim", formality: 3, sizeLabel: "32W x 32L" }),
  row(5, { category: "bottom", type: "sweatpants", color: "brown", fit: "relaxed", formality: 1 }),
  row(6, { category: "bottom", type: "jeans", color: "light-blue", fit: "regular", formality: 2, sizeLabel: "32W x 32L" }),
  row(7, { category: "outer", type: "jacket", color: "burgundy", fit: "regular", formality: 2, seasons: ["spring", "fall", "winter"] }),
  row(8, { category: "top", type: "quarter-zip", color: "navy", fit: "regular", formality: 3, seasons: ["fall", "winter"] }),
  row(9, { category: "top", type: "t-shirt", color: "purple", fit: "regular", formality: 1 }),
  row(10, { category: "top", type: "hoodie", color: "black", fit: "oversized", formality: 1, seasons: ["spring", "fall", "winter"] }),
  row(11, { category: "top", type: "hoodie", color: "red", fit: "oversized", formality: 1, seasons: ["spring", "fall", "winter"] }),
  row(12, { category: "shoes", type: "running-shoes", color: "orange", fit: "regular", formality: 1, sizeLabel: "US 10" }),
  row(13, { category: "shoes", type: "sneakers", color: "white", fit: "regular", formality: 2, sizeLabel: "US 10" }),
  row(14, { category: "shoes", type: "high-top-sneakers", color: "white", fit: "regular", formality: 2, sizeLabel: "US 10" }),
];
