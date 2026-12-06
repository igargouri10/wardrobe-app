import { describe, expect, it } from "vitest";
import { chartGarmentsFor, matchBrand, measureFit, sizesAcrossBrands, type ChartRow, type SizeChartFile } from "./fit";
import { TYPES, profileSchema, type Item } from "./model";

// Synthetic chart: tests the method, not any real brand's numbers.
const src = { sourceUrl: "https://example.com/size-guide", checkedOn: "2026-12-05", line: "men" };
const top = (label: string, order: number, chest: [number, number]): ChartRow =>
  ({ ...src, brand: "Testwear", garment: "t-shirt", fit: "regular", sizeLabel: label, sizeOrder: order, measures: { chest } });
const jeans = (label: string, order: number, waist: [number, number], inseam?: [number, number]): ChartRow =>
  ({ ...src, brand: "Testwear", garment: "jeans", fit: "regular", sizeLabel: label, sizeOrder: order, measures: inseam ? { waist, inseam } : { waist } });
const TOPS = [top("S", 1, [86, 93]), top("M", 2, [94, 101]), top("L", 3, [102, 109])];
const JEANS = [jeans("30", 1, [74, 78]), jeans("32", 2, [79, 83]), jeans("34", 3, [84, 88])];
const chart: SizeChartFile = { generatedAt: "2026-12-05", rows: [...TOPS, ...JEANS, { ...TOPS[1], brand: "Otherco", sizeLabel: "48" }] };
const profile = (p: object) => profileSchema.parse(p);

describe("measureFit", () => {
  it("scores inside, near and far", () => {
    expect(measureFit(95, [94, 101])).toBe(1);
    expect(measureFit(92.5, [94, 101])).toBe(0.5);
    expect(measureFit(90, [94, 101])).toBe(0);
  });
});

describe("matchBrand", () => {
  it("is High when the body sits clearly in one size", () => {
    const r = matchBrand(TOPS, profile({ chestCm: 97 }))!;
    expect([r.sizeLabel, r.confidence]).toEqual(["M", "High"]);
    expect(r.reason).toBe("Chest 97 cm fits M (94–101 cm).");
  });
  it("says 'between sizes' at a boundary", () => {
    const r = matchBrand(TOPS, profile({ chestCm: 101.5 }))!;
    expect(r.confidence).not.toBe("High");
    expect(r.reason).toContain("Between sizes");
    expect([r.sizeLabel, r.alternative].sort()).toEqual(["L", "M"]);
  });
  it("is Low when nothing is close", () => {
    expect(matchBrand(TOPS, profile({ chestCm: 130 }))!.confidence).toBe("Low");
  });
  it("lets fit preference break a tie at the boundary", () => {
    const slim = matchBrand(TOPS, profile({ chestCm: 101.5, fitPreference: "slim" }))!;
    const relaxed = matchBrand(TOPS, profile({ chestCm: 101.5, fitPreference: "relaxed" }))!;
    expect(slim.sizeLabel).toBe("M");
    expect(relaxed.sizeLabel).toBe("L");
  });
  it("returns null without any usable measurement", () => {
    expect(matchBrand(TOPS, profile({ waistCm: 80 }))).toBeNull();
  });
});

describe("sizesAcrossBrands", () => {
  it("lists every brand with a chart for the item", () => {
    const r = sizesAcrossBrands("polo", profile({ chestCm: 97 }), chart);
    expect(r.map((x) => [x.brand, x.sizeLabel])).toEqual([["Otherco", "48"], ["Testwear", "M"]]);
  });
  it("falls back to a piece you own, never above Medium", () => {
    const owned: Item = { id: "x", category: "bottom", type: "jeans", color: "indigo", pattern: "plain", sizeLabel: "32W x 32L", waistIn: 32,
      inseamIn: 32, fit: "straight", brand: "Testwear", formality: 2, seasons: [], status: "clean", addedOn: "2026-12-05" };
    const r = sizesAcrossBrands("chinos", profile({}), chart, [owned]);
    expect(r[0].sizeLabel).toBe("32");
    expect(r[0].confidence).toBe("Medium");
    expect(r[0].estimatedFrom).toBe("Testwear 32W x 32L");
  });
  it("maps wardrobe types to chart garments", () => {
    expect(chartGarmentsFor("loafers")).toEqual(["sneakers"]);
    expect(chartGarmentsFor("belt")).toEqual([]);
  });
  it("covers every type added with the photo flow", () => {
    for (const t of ["quarter-zip", "graphic-tee", "tank", "turtleneck", "dress-shirt", "blouse"]) expect(chartGarmentsFor(t), t).toEqual(["t-shirt", "hoodie"]);
    for (const t of ["sweatpants", "leggings"]) expect(chartGarmentsFor(t), t).toEqual(["joggers", "trousers", "jeans"]);
    for (const t of ["running-shoes", "high-top-sneakers", "chelsea-boots", "oxfords", "derbies", "heels", "flats", "sandals"]) expect(chartGarmentsFor(t), t).toEqual(["sneakers"]);
  });
  it("gives every shoe, top and bottom type a chart garment, so Other brands shows for them", () => {
    const none = TYPES.filter((t) => ["top", "bottom", "shoes"].includes(t.category) && !chartGarmentsFor(t.value).length).map((t) => t.value);
    expect(none).toEqual(["skirt"]); // no chart covers skirts
  });
});
