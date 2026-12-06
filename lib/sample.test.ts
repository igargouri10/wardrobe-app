import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { itemSchema } from "./model";
import { isExampleItem, sampleWardrobe } from "./sample";

const NAMES = [
  "white-tee", "purple-tee", "blue-sweater", "navy-quarter-zip", "black-hoodie", "red-hoodie", "varsity-jacket",
  "lee-jeans", "light-jeans", "khaki-chinos", "brown-sweatpants", "orange-running-shoes", "adidas-sneakers", "converse-high-tops",
];
const file = (n: string) => join(process.cwd(), "public/sample", `${n}.webp`);

describe("photo sample wardrobe", () => {
  it("14 photo samples, each file exists in public/sample", () => {
    expect(NAMES).toHaveLength(14);
    for (const n of NAMES) expect(existsSync(file(n)), n).toBe(true);
  });
  it("sample webp files carry no EXIF", () => {
    for (const n of NAMES) {
      const b = readFileSync(file(n));
      expect(b.subarray(0, 4).toString("latin1"), n).toBe("RIFF");
      expect(b.subarray(8, 12).toString("latin1"), n).toBe("WEBP");
      for (const chunk of ["EXIF", "XMP ", "ICCP"]) expect(b.includes(Buffer.from(chunk, "latin1")), `${n} ${chunk}`).toBe(false);
      expect(b.length, n).toBeLessThanOrEqual(600_000);
    }
  });
  it("only the two illustrated sample rows (loafers, cap) get the Example badge", () => {
    const items = sampleWardrobe(new Date("2026-12-05T12:00:00Z"));
    expect(items.filter(isExampleItem).map((i) => i.type)).toEqual(["loafers", "cap"]);
    expect(isExampleItem({ id: "abc", photo: undefined })).toBe(false); // a user's own item is never an example
  });
  it("every sample item parses with itemSchema", () => {
    const items = sampleWardrobe(new Date("2026-12-05T12:00:00Z"));
    expect(items.filter((i) => i.photo)).toHaveLength(14);
    for (const i of items) expect(itemSchema.safeParse(i).success, i.id).toBe(true);
    for (const i of items.filter((i) => i.photo)) expect(existsSync(join(process.cwd(), "public", i.photo!)), i.id).toBe(true);
  });
});
