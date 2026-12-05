import { describe, expect, it } from "vitest";
import chartJson from "../public/data/size_charts.json";
import { sizesAcrossBrands, type SizeChartFile } from "./fit";
import { profileSchema } from "./model";

// Golden cases against the real, cited charts. Each expectation was checked by hand
// against the brand's own page (values in brackets are what the page prints).
const chart = chartJson as SizeChartFile;
const at = (type: string, p: object) =>
  Object.fromEntries(sizesAcrossBrands(type, profileSchema.parse(p), chart).map((r) => [r.brand, r]));

describe("real size charts", () => {
  it("covers the seven brands with readable public charts", () => {
    expect([...new Set(chart.rows.map((r) => r.brand))].sort()).toEqual(
      ["Adidas", "Converse", "Levi's", "New Balance", "Nike", "Reebok", "Vans"]);
    expect(chart.rows.every((r) => r.sourceUrl.startsWith("https://") && r.checkedOn)).toBe(true);
  });

  it("chest 97 cm: M at Nike [37.5–41 in], Adidas [93–100 cm], Levi's [38–40 in]", () => {
    const r = at("t-shirt", { chestCm: 97 });
    expect(r.Nike.sizeLabel).toBe("M");
    expect(r.Adidas.sizeLabel).toBe("M");
    expect(r["Levi's"].sizeLabel).toBe("M");
    expect(r.Adidas.confidence).toBe("High");
  });

  it("chest 97 cm sits at Converse's S/M line [S 90–97, M 98–105 cm]", () => {
    expect(at("t-shirt", { chestCm: 97 }).Converse.sizeLabel).toBe("S");
  });

  it("foot 27 cm: Converse and New Balance US 9 [27 cm], Adidas US 10 [27.1 cm]", () => {
    const r = at("sneakers", { footCm: 27 });
    expect(r.Converse.sizeLabel).toBe("US 9");
    expect(r["New Balance"].sizeLabel).toBe("US 9");
    expect(r.Adidas.sizeLabel).toBe("US 10");
  });

  it("foot 26.2 cm: Nike US 9 [10 5/16 in = 26.2 cm]", () => {
    expect(at("sneakers", { footCm: 26.2 }).Nike.sizeLabel).toBe("US 9");
  });

  it("waist 83 cm: Levi's jeans 32 [32.5–33 in]", () => {
    const r = at("jeans", { waistCm: 83, hipsCm: 98.5 });
    expect(r["Levi's"].sizeLabel).toBe("32");
    expect(r["Levi's"].reason).toContain("Waist 83 cm fits 32");
  });
});
