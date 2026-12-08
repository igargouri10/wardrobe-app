import { describe, expect, it } from "vitest";
import { sampleWardrobe } from "../sample";
import type { Plan } from "../model";
import type { Listing } from "../listings";
import { fromItems, hasOnline, parseQuery, put, remove, saveAction, toQuery, wornLabel, type Piece, type TryOnState } from "./state";

const wardrobe = sampleWardrobe(new Date("2026-12-07T12:00:00Z"));
const first = (category: string, type?: string) => wardrobe.find((i) => i.category === category && (!type || i.type === type))!;
const mine = (item: (typeof wardrobe)[number]): Piece => ({ source: "mine", item });
const dressItem = { ...first("top"), id: "dress-1", category: "dress" as const, type: "dress" };
const listing: Listing = { id: "L1", title: "Tee", price: 10, shipping: null, currency: "USD", condition: "Used", url: "https://example.com", imageUrl: null, sellerFeedback: 99 };
const online: Piece = { source: "online", listing, type: "t-shirt", color: "red", pattern: "plain" };
const empty: TryOnState = { worn: {}, hidden: {} };

describe("put / remove", () => {
  it("dress hides top and bottom; a later top drops the dress and restores the bottom", () => {
    const top = mine(first("top")), bottom = mine(first("bottom"));
    let s = put(put(empty, "top", top), "bottom", bottom);
    s = put(s, "dress", mine(dressItem));
    expect(s.worn.top).toBeUndefined();
    expect(s.worn.bottom).toBeUndefined();
    expect(s.hidden).toEqual({ top, bottom });
    const other = mine(wardrobe.filter((i) => i.category === "top")[1]);
    s = put(s, "top", other);
    expect(s.worn.dress).toBeUndefined();
    expect(s.worn.top).toBe(other);
    expect(s.worn.bottom).toBe(bottom);
    expect(s.hidden).toEqual({});
  });
  it("a bottom while dress worn restores the hidden top", () => {
    const top = mine(first("top"));
    let s = put(put(empty, "top", top), "dress", mine(dressItem));
    s = put(s, "bottom", mine(first("bottom")));
    expect(s.worn.top).toBe(top);
    expect(s.worn.dress).toBeUndefined();
  });
  it("remove dress restores top and bottom", () => {
    const top = mine(first("top")), bottom = mine(first("bottom"));
    let s = put(put(put(empty, "top", top), "bottom", bottom), "dress", mine(dressItem));
    s = remove(s, "dress");
    expect(s.worn).toEqual({ top, bottom });
    expect(s.hidden).toEqual({});
  });
  it("remove outer and accessory work; remove top is a no-op", () => {
    const s = put(put(put(empty, "top", mine(first("top"))), "outer", mine(first("outer"))), "accessory", mine(first("accessory")));
    expect(remove(s, "top")).toBe(s);
    expect(remove(s, "shoes")).toBe(s);
    expect(remove(s, "outer").worn.outer).toBeUndefined();
    expect(remove(s, "accessory").worn.accessory).toBeUndefined();
  });
});

describe("fromItems", () => {
  it("fills slots by category", () => {
    const s = fromItems([first("top"), first("shoes")]);
    expect(Object.keys(s.worn).sort()).toEqual(["shoes", "top"]);
  });
});

describe("parseQuery / toQuery", () => {
  const jeans = wardrobe.filter((i) => i.type === "jeans");
  it("drops unknown ids and keeps the first item per slot", () => {
    const { state } = parseQuery(new URLSearchParams(`items=unknown,${jeans[0].id},${jeans[1].id}`), wardrobe);
    expect(Object.keys(state!.worn)).toEqual(["bottom"]);
    expect((state!.worn.bottom as { item: { id: string } }).item.id).toBe(jeans[0].id);
  });
  it("rejects an impossible day", () => {
    expect(parseQuery(new URLSearchParams("day=2026-13-40"), wardrobe)).toEqual({ day: null, state: null, line: null, occasion: null, style: null });
  });
  it("round-trips", () => {
    const s = fromItems([first("top"), first("bottom"), first("shoes")]);
    const q = toQuery("2026-12-09", s);
    const back = parseQuery(new URLSearchParams(q), wardrobe);
    expect(back.day).toBe("2026-12-09");
    expect(back.state).toEqual(s);
  });
  it("round-trips line, occasion and style", () => {
    const s = fromItems([first("top")]);
    const q = toQuery("2026-12-09", s, { line: "womenswear", occasion: "business", style: "minimal" });
    const back = parseQuery(new URLSearchParams(q), wardrobe);
    expect(back).toMatchObject({ day: "2026-12-09", line: "womenswear", occasion: "business", style: "minimal" });
    expect(back.state).toEqual(s);
  });
  it("ignores an unknown line or occasion and a malformed style", () => {
    const back = parseQuery(new URLSearchParams("line=kids&occasion=gala&style=a%20b%26c"), wardrobe);
    expect(back).toMatchObject({ line: null, occasion: null, style: null });
  });
  it("toQuery adds no context params when none is given", () => {
    expect(toQuery(null, fromItems([first("top")]))).not.toMatch(/line|occasion|style/);
  });
  it("toQuery skips online pieces", () => {
    expect(toQuery(null, put(empty, "top", online))).toBe("");
  });
});

describe("saveAction", () => {
  const plan = { weekStart: "2026-12-07" } as Plan;
  it("today and null wear", () => {
    expect(saveAction("2026-12-08", "2026-12-08", plan)).toEqual({ kind: "wear" });
    expect(saveAction(null, "2026-12-08", null)).toEqual({ kind: "wear" });
  });
  it("a plan day saves to that weekday", () => {
    expect(saveAction("2026-12-09", "2026-12-08", plan)).toEqual({ kind: "plan", index: 2, label: "Save to Wednesday" });
  });
  it("outside the week, or no plan, is none", () => {
    expect(saveAction("2026-12-14", "2026-12-08", plan)).toEqual({ kind: "none" });
    expect(saveAction("2026-12-06", "2026-12-08", plan)).toEqual({ kind: "none" });
    expect(saveAction("2026-12-09", "2026-12-08", null)).toEqual({ kind: "none" });
  });
});

describe("hasOnline", () => {
  it("is true only with an online piece worn", () => {
    expect(hasOnline(put(empty, "top", mine(first("top"))))).toBe(false);
    expect(hasOnline(put(empty, "top", online))).toBe(true);
  });
});

describe("wornLabel", () => {
  it("lists what is worn, top to toe, with the brand when known", () => {
    const s = fromItems([first("bottom", "jeans"), first("top", "t-shirt"), first("shoes", "high-top-sneakers")]);
    expect(wornLabel(s)).toBe("Mannequin wearing White t-shirt, Lee jeans, Converse high-top sneakers");
  });
  it("names online pieces by colour and type, and ignores hidden pieces", () => {
    const s = put(put(empty, "top", online), "dress", mine(dressItem));
    expect(wornLabel(s)).toBe("Mannequin wearing White dress");
    expect(wornLabel(put(empty, "top", online))).toBe("Mannequin wearing Red t-shirt");
  });
  it("says so when nothing is worn", () => {
    expect(wornLabel(empty)).toBe("Mannequin, nothing worn");
  });
});
