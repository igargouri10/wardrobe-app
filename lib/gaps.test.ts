import { describe, expect, it } from "vitest";
import { queryForSlot, slotLabel } from "./listings";
import { wardrobeGaps } from "./gaps";
import { rulesFor } from "./occasions";
import { suggest } from "./outfits";
import { profileSchema } from "./model";
import { TEST_WARDROBE } from "./fixtures/test-wardrobe";

const profile = profileSchema.parse({});
const run = (rules: ReturnType<typeof rulesFor>, wardrobe = TEST_WARDROBE) => suggest(wardrobe, { rules, date: "2026-12-05", wearLog: [] });

describe("wardrobeGaps", () => {
  const gaps = wardrobeGaps(TEST_WARDROBE, "menswear");
  it("lists formal and business, not casual", () => {
    // R6: formal/menswear requires dress shirt, trousers, suit jacket and oxfords, so its FIRST missing slot is the top;
    // the shoe gap shows for business, whose first missing slot is shoes.
    expect(gaps).toContainEqual(expect.objectContaining({ occasion: "formal", slot: "top" }));
    expect(gaps).toContainEqual(expect.objectContaining({ occasion: "business", slot: "shoes" }));
    expect(gaps.some((g) => g.occasion === "casual")).toBe(false);
  });
  it("skips slots whose piece is only in the laundry", () => {
    const laundered = TEST_WARDROBE.map((i) => (i.type === "running-shoes" ? { ...i, status: "laundry" as const } : i));
    // Athletic still lacks bottoms (a real gap), but the shoes in the laundry are not reported as a gap.
    expect(wardrobeGaps(laundered, "menswear").find((g) => g.occasion === "athletic")?.slot).not.toBe("shoes");
  });
  it("both lines covers womenswear too", () => {
    expect(wardrobeGaps(TEST_WARDROBE, "both").some((g) => g.line === "womenswear")).toBe(true);
  });
});

describe("queryForSlot", () => {
  const m = run(rulesFor("business", "menswear")).missing.find((x) => x.slot === "shoes")!;
  it("takes the size label from the owned shoes and the first rule type", () => {
    const q = queryForSlot(m, TEST_WARDROBE, profile, "menswear");
    expect(q.type).toBe(m.types[0]);
    expect(q.size).toBe("US 10");
  });
  it("query sends only allowed keys", () => {
    const q = queryForSlot(m, TEST_WARDROBE, profile, "menswear");
    for (const k of Object.keys(q)) expect(["type", "size", "color", "brand", "maxPrice", "line"]).toContain(k);
    expect(q).not.toHaveProperty("brand");
  });
  it("omits size when nothing similar is owned", () => {
    const q = queryForSlot(m, TEST_WARDROBE.filter((i) => i.category !== "shoes"), profile, "menswear");
    expect(q.size).toBeUndefined();
  });
  it("labels the type in lower case", () => {
    expect(slotLabel(m)).toBe("loafers");
  });
});
