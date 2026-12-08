// Local stand-in for the eBay token and Browse search endpoints, for the flow check only.
// Shapes follow eBay's published Browse API spec (ItemSummary, refinement.aspectDistributions).
import { createServer } from "node:http";

const item = (id, title, price, ship, type = "FIXED") => ({
  itemId: `v1|${id}|0`, title, condition: "New with tags",
  itemWebUrl: `https://www.ebay.com/itm/${id}`,
  price: { value: price, currency: "USD" },
  shippingOptions: [{ shippingCostType: type, shippingCost: { value: ship, currency: "USD" } }],
  image: { imageUrl: `https://i.ebayimg.com/images/g/mock${id}/s-l225.jpg` },
  seller: { feedbackPercentage: "99.6", feedbackScore: 1200 },
});

createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  res.setHeader("Content-Type", "application/json");
  if (url.pathname === "/health") return res.end("{}");
  if (url.pathname === "/identity/v1/oauth2/token" && req.method === "POST")
    return res.end(JSON.stringify({ access_token: "mock-token", expires_in: 7200, token_type: "Application Access Token" }));
  if (url.pathname === "/buy/browse/v1/item_summary/search") {
    if (req.headers.authorization !== "Bearer mock-token") { res.statusCode = 401; return res.end("{}"); }
    // Browse category_ids: 57988 = Men's Coats, Jackets & Vests. Other categories keep the jeans fixtures.
    if (url.searchParams.get("category_ids") === "57988") {
      if (url.searchParams.get("fieldgroups")?.includes("ASPECT_REFINEMENTS"))
        return res.end(JSON.stringify({ refinement: { dominantCategoryId: "57988", aspectDistributions: [
          { localizedAspectName: "Size", aspectValueDistributions: [{ localizedAspectValue: "S" }, { localizedAspectValue: "M" }, { localizedAspectValue: "L" }] },
        ] }, itemSummaries: [] }));
      return res.end(JSON.stringify({ itemSummaries: [
        item("400", "Mock Men's Bomber Jacket", "59.00", "0.00"),
        item("401", "Mock Men's Wool Overcoat", "89.00", "0.00"),
      ] }));
    }
    if (url.searchParams.get("fieldgroups")?.includes("ASPECT_REFINEMENTS"))
      return res.end(JSON.stringify({ refinement: { dominantCategoryId: "11483", aspectDistributions: [
        { localizedAspectName: "Waist Size", aspectValueDistributions: [{ localizedAspectValue: "30 in" }, { localizedAspectValue: "32 in" }] },
        { localizedAspectName: "Size", aspectValueDistributions: [{ localizedAspectValue: "S" }, { localizedAspectValue: "M" }, { localizedAspectValue: "L" }] },
      ] }, itemSummaries: [] }));
    return res.end(JSON.stringify({ itemSummaries: [
      item("200", "Mock Levi's 505 Regular Fit Jeans", "49.50", "0.00"),
      item("100", "Mock Levi's 501 Original Fit Jeans", "39.99", "6.50"),
      item("300", "Mock Levi's 514 Straight Jeans", "29.99", "0.00", "CALCULATED"),
    ] }));
  }
  res.statusCode = 404; res.end("{}");
}).listen(4010, () => console.log("mock eBay on :4010"));
