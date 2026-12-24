import { afterEach, describe, expect, it, vi } from "vitest";
import { countAt, dropIndex, insertAt, moveItem, reducedMotion, swapItems, uniqueKeys, type Box } from "./motion";

describe("list moves", () => {
  it("moves an item and shifts the ones between", () => {
    expect(moveItem(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(moveItem(["a", "b", "c", "d"], 3, 0)).toEqual(["d", "a", "b", "c"]);
  });
  it("stays inside the list and leaves the input alone", () => {
    const list = ["a", "b"];
    expect(moveItem(list, 0, 9)).toEqual(["b", "a"]);
    expect(moveItem(list, 5, 0)).toEqual(["a", "b"]);
    expect(list).toEqual(["a", "b"]);
  });
  it("swaps two items", () => {
    expect(swapItems(["a", "b", "c"], 0, 2)).toEqual(["c", "b", "a"]);
    expect(swapItems(["a"], 0, 4)).toEqual(["a"]);
  });
  it("undoes a removal: the item returns to its place, or the end of a list that got shorter", () => {
    expect(insertAt(["a", "c"], 1, "b")).toEqual(["a", "b", "c"]);
    expect(insertAt(["a"], 5, "b")).toEqual(["a", "b"]);
  });
  it("gives repeated values their own keys", () => {
    expect(uniqueKeys(["x", "y", "x"])).toEqual(["x", "y", "x~1"]);
  });
});

describe("dropIndex", () => {
  /** Drags one item of a column through `tops` and reports the order after each step. */
  const drag = (heights: Record<string, number>, order: string[], id: string, tops: number[]) => tops.map((top) => {
    let y = 0;
    const boxes: Box[] = order.map((k) => { const b = { left: 0, top: y, width: 100, height: heights[k] }; y += heights[k]; return b; });
    const at = order.indexOf(id);
    order = moveItem(order, at, dropIndex(boxes, { left: 0, top, width: 100, height: heights[id] }, at));
    return order.join("");
  });

  it("gives way when the item covers a neighbour's middle", () => {
    expect(drag({ a: 100, b: 100, c: 100 }, ["a", "b", "c"], "a", [10, 49, 51, 160])).toEqual(["abc", "abc", "bac", "bca"]);
  });
  it("does not flip back and forth when the item is held still next to a taller one", () => {
    const seen = drag({ a: 100, b: 400 }, ["a", "b"], "a", [130, 130, 130, 210, 210, 210]);
    expect(seen).toEqual(["ab", "ab", "ab", "ba", "ba", "ba"]);
  });
  it("follows a fast pointer past several items", () => {
    const seen = drag({ a: 100, b: 100, c: 100, d: 100 }, ["a", "b", "c", "d"], "a", [900, 900, 900]);
    expect(seen.at(-1)).toBe("bcda");
  });
  it("works across the rows of a grid", () => {
    const box = (c: number, r: number): Box => ({ left: c * 110, top: r * 110, width: 100, height: 100 });
    expect(dropIndex([box(0, 0), box(1, 0), box(0, 1), box(1, 1)], { left: 105, top: 108, width: 100, height: 100 }, 0)).toBe(3);
  });
});

describe("counter", () => {
  it("starts at the old value, ends exactly on the new one and never overshoots", () => {
    expect(countAt(10, 20, 0)).toBe(10);
    expect(countAt(10, 20, 1)).toBe(20);
    expect(countAt(10, 20, 7)).toBe(20);
    const mid = countAt(20, 10, 0.4);
    expect(mid).toBeLessThan(20);
    expect(mid).toBeGreaterThan(10);
  });
});

describe("reducedMotion", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("follows the visitor's setting and is false on the server", () => {
    expect(reducedMotion()).toBe(false);
    vi.stubGlobal("window", { matchMedia: (q: string) => ({ matches: q === "(prefers-reduced-motion: reduce)" }) });
    expect(reducedMotion()).toBe(true);
  });
});
