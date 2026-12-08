import { describe, expect, it } from "vitest";
import { sampleWardrobe } from "../sample";
import { profileSchema } from "../model";
import type { Listing } from "../listings";
import { styleById } from "../styles";
import type { SizeChartFile } from "../fit";
import chartJson from "../../public/data/size_charts.json";
import { measuredSize, sizeFor, suggestedQueries, toPiece } from "./online";

const chart = chartJson as SizeChartFile;
const measured = profileSchema.parse({ chestCm: 100, waistCm: 84, hipsCm: 98, inseamCm: 81, footCm: 27 });

const listing: Listing = { id: "L1", title: "Tee", price: 10, shipping: null, currency: "USD", condition: "New", url: "https://www.ebay.com/itm/1", imageUrl: null, sellerFeedback: 99 };
const wardrobe = sampleWardrobe(new Date("2026-12-07T12:00:00Z"));
const profile = profileSchema.parse({});

describe("toPiece", () => {
  it("uses the query colour, else grey; always plain", () => {
    expect(toPiece(listing, { type: "polo", color: "navy" })).toEqual({ source: "online", listing, type: "polo", color: "navy", pattern: "plain" });
    expect(toPiece(listing, { type: "polo" })).toMatchObject({ color: "grey", pattern: "plain" });
  });
});

describe("suggestedQueries", () => {
  it("old money top: at most 3, style types and palette, with a reason", () => {
    const style = styleById("old-money");
    const qs = suggestedQueries("top", { occasion: "casual", line: "menswear", style, wardrobe, profile });
    expect(qs.length).toBeGreaterThan(0);
    expect(qs.length).toBeLessThanOrEqual(3);
    for (const q of qs) {
      expect(style.types).toContain(q.type);
      expect(style.palette).toContain(q.color);
      expect(q.reason).toContain("Old money");
    }
  });
  it("without a style it uses the occasion rule's types", () => {
    const qs = suggestedQueries("shoes", { occasion: "formal", line: "menswear", wardrobe, profile });
    expect(qs.length).toBeGreaterThan(0);
    expect(qs.length).toBeLessThanOrEqual(3);
  });
  it("offers a jacket over any top, even when the occasion has no outer rule", () => {
    const qs = suggestedQueries("outer", { occasion: "athletic", line: "menswear", wardrobe, profile });
    expect(qs.map((q) => q.type)).toEqual(["track-jacket", "jacket"]);
    for (const q of qs) expect(q.reason).toMatch(/layer/i);
  });
  it("returns [] for a slot the occasion does not use", () => {
    expect(suggestedQueries("dress", { occasion: "formal", line: "menswear", wardrobe, profile })).toEqual([]);
  });
});

describe("sizeFor: owned piece first, then measurements", () => {
  it("a similar owned piece gives the size", () => {
    expect(sizeFor("top", "t-shirt", { wardrobe, profile: measured, line: "menswear", chart })).toEqual({ size: "S", from: "owned" });
  });
  it("no owned piece but measurements: the size comes from the brand charts, with a fit confidence", () => {
    const s = sizeFor("top", "polo", { wardrobe: [], profile: measured, line: "menswear", chart });
    expect(s).toMatchObject({ from: "measurements" });
    expect(["XS", "S", "M", "L", "XL"]).toContain(s!.size);
    expect(["High", "Medium", "Low"]).toContain(s!.from === "measurements" && s!.confidence);
  });
  it("neither source: null (the row asks for a piece or measurements)", () => {
    expect(sizeFor("top", "polo", { wardrobe: [], profile, line: "menswear", chart })).toBeNull();
    expect(sizeFor("top", "polo", { wardrobe: [], profile: measured, line: "menswear", chart: null })).toBeNull();
  });
  it("a type with no size chart (dress) gets no size from measurements", () => {
    expect(sizeFor("dress", "dress", { wardrobe: [], profile: measured, line: "womenswear", chart })).toBeNull();
  });
  it("a brand picks that brand's size", () => {
    const levis = measuredSize("jeans", measured, chart, "Levi's");
    expect(levis).not.toBeNull();
    expect(chart.rows.some((r) => r.brand === "Levi's" && r.garment === "jeans" && r.sizeLabel === levis!.size)).toBe(true);
  });
});

describe("suggestedQueries sizes", () => {
  it("fills the size from measurements when nothing similar is owned", () => {
    const qs = suggestedQueries("top", { occasion: "casual", line: "menswear", wardrobe: [], profile: measured, chart });
    expect(qs.length).toBeGreaterThan(0);
    for (const q of qs) {
      expect(q.size).toBeDefined();
      expect(q.sizeFrom?.from).toBe("measurements");
    }
  });
  it("leaves the size out when neither source gives one", () => {
    const qs = suggestedQueries("top", { occasion: "casual", line: "menswear", wardrobe: [], profile, chart });
    expect(qs.length).toBeGreaterThan(0);
    for (const q of qs) {
      expect(q.size).toBeUndefined();
      expect(q.sizeFrom).toBeUndefined();
    }
  });
});
