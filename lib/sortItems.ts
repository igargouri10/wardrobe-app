import { itemName, type Item } from "./model";
import type { WearEntry } from "./outfits";

export type ItemSort = "added" | "name" | "worn";

export const ITEM_SORTS: { value: ItemSort; label: string }[] = [
  { value: "added", label: "Order added" },
  { value: "name", label: "Name, A to Z" },
  { value: "worn", label: "Least worn first" },
];

/** The wardrobe in the chosen order. Pieces that tie keep the order they were added in. */
export function sortItems(items: Item[], sort: ItemSort, wearLog: WearEntry[] = []): Item[] {
  if (sort === "added") return items;
  if (sort === "name") return [...items].sort((a, b) => itemName(a).localeCompare(itemName(b)));
  const worn = new Map<string, number>();
  for (const w of wearLog) worn.set(w.itemId, (worn.get(w.itemId) ?? 0) + 1);
  return [...items].sort((a, b) => (worn.get(a.id) ?? 0) - (worn.get(b.id) ?? 0));
}
