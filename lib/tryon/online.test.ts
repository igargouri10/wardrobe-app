import { describe, expect, it } from "vitest";
import { sampleWardrobe } from "../sample";
import { profileSchema } from "../model";
import type { Listing } from "../listings";
import { styleById } from "../styles";
import { suggestedQueries, toPiece } from "./online";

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
  it("returns [] for a slot the occasion does not use", () => {
    expect(suggestedQueries("dress", { occasion: "formal", line: "menswear", wardrobe, profile })).toEqual([]);
  });
});
