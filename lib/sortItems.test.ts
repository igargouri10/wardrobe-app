import { describe, expect, it } from "vitest";
import { sampleWardrobe } from "./sample";
import { itemName } from "./model";
import { sortItems } from "./sortItems";

const items = sampleWardrobe(new Date("2026-12-05T12:00:00Z"));

describe("sortItems", () => {
  it("keeps the order pieces were added in", () => expect(sortItems(items, "added")).toEqual(items));
  it("sorts by name without touching the wardrobe itself", () => {
    const before = items.map((i) => i.id);
    const names = sortItems(items, "name").map(itemName);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    expect(items.map((i) => i.id)).toEqual(before);
  });
  it("puts the least worn first and keeps ties in place", () => {
    const [a, b, c] = items;
    const log = [{ itemId: a.id, date: "2026-12-01" }, { itemId: a.id, date: "2026-12-02" }, { itemId: b.id, date: "2026-12-01" }];
    expect(sortItems([a, b, c], "worn", log).map((i) => i.id)).toEqual([c.id, b.id, a.id]);
  });
});
