import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import MissingPiece from "./MissingPiece";
import { rulesFor } from "@/lib/occasions";
import { profileSchema } from "@/lib/model";
import { suggest } from "@/lib/outfits";
import { TEST_WARDROBE } from "@/lib/fixtures/test-wardrobe";

const rules = rulesFor("business", "menswear");
const profile = profileSchema.parse({});
const html = (wardrobe = TEST_WARDROBE) => {
  const { missing } = suggest(wardrobe, { rules, date: "2026-12-05", wearLog: [] });
  return renderToStaticMarkup(<>{missing.map((m) => <MissingPiece key={m.slot} missing={m} rules={rules} wardrobe={wardrobe} profile={profile} line="menswear" />)}</>);
};

describe("MissingPiece", () => {
  it("offers a Find button for a slot the wardrobe lacks", () => {
    expect(html()).toMatch(/Missing: loafers/);
    expect(html()).toMatch(/Find loafers in your size/);
  });
  it("laundry slot renders the laundry line and no button", () => {
    const w = TEST_WARDROBE.concat({ ...TEST_WARDROBE[11], id: "x", category: "shoes", type: "loafers", status: "laundry" });
    const out = html(w);
    expect(out).toMatch(/is in the laundry\./);
    expect(out).not.toMatch(/<button/);
  });
  it("never offers a purchase for a clean piece you own that the plan left out", () => {
    const dress = { ...TEST_WARDROBE[0], id: "d", category: "dress" as const, type: "dress", status: "clean" as const };
    const m = { slot: "dress" as const, types: ["dress"], ruleId: "x", inLaundry: null };
    const out = renderToStaticMarkup(<MissingPiece missing={m} rules={rulesFor("casual", "womenswear")} wardrobe={[dress]} profile={profile} line="womenswear" />);
    expect(out).toMatch(/already used this week/);
    expect(out).not.toMatch(/<button|Find |Search eBay/);
  });
});
