// End-to-end checks of the M1 flows against `next start`, keyboard first.
// Usage: BASE_URL=http://localhost:3000 node scripts/flow-check.mjs
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";

const base = process.env.BASE_URL ?? "http://localhost:3000";
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(String(e)));
const fail = (msg) => { console.error(`FAIL: ${msg}`); process.exitCode = 1; };
const check = (cond, msg) => (cond ? console.log(`ok: ${msg}`) : fail(msg));

// Waits until what IndexedDB holds under `key` ("items", "profile", "plan", ...) matches `want`, so a reload or
// navigation never races an async save. `want` is one condition or a list that must all hold:
//   { count: n }            an array of n entries            { laundry: [types] }   those types are in the laundry
//   { path, eq | gte | exists }   a field of the stored object, dotted ("locked.0")
// (No eval: the app's CSP forbids it, so the predicate is described, not passed as source.)
const waitForStored = (pg, key, want) => pg.waitForFunction(({ key: k, want: w }) => new Promise((resolve) => {
  const field = (v, path) => path.split(".").reduce((o, part) => (o == null ? undefined : o[part]), v);
  const holds = (v, c) => {
    if (c.count !== undefined) return Array.isArray(v) && v.length === c.count;
    if (c.laundry) return Array.isArray(v) && c.laundry.every((t) => v.some((i) => i.type === t && i.status === "laundry"));
    const f = field(v, c.path);
    if (c.eq !== undefined) return f === c.eq;
    if (c.gte !== undefined) return typeof f === "number" && f >= c.gte;
    return f !== undefined && f !== null;
  };
  const open = indexedDB.open("wardrobe");
  open.onsuccess = () => {
    const req = open.result.transaction("kv").objectStore("kv").get(k);
    req.onsuccess = () => {
      open.result.close();
      resolve([].concat(w).every((c) => holds(req.result ?? null, c)));
    };
    req.onerror = () => resolve(false);
  };
  open.onerror = () => resolve(false);
}), { key, want }, { timeout: 10000 });

// 1. Example wardrobe appears on first visit (M6d: 14 photo cut-outs + 2 illustrated examples = 16 pieces).
await page.goto(`${base}/wardrobe`);
await page.getByText("These 16 pieces are an example").waitFor();
const cards = page.getByRole("button", { name: /fit$/ });
check((await cards.count()) === 16, "16 example cards shown");

// 2. Keyboard: open the first card, switch with arrow keys, close with Escape, focus returns.
await cards.first().focus();
await page.keyboard.press("Enter");
const dialog = page.getByRole("dialog");
await dialog.waitFor();
const firstTitle = await dialog.getByRole("heading", { level: 2 }).innerText();
await page.keyboard.press("ArrowRight");
const secondTitle = await dialog.getByRole("heading", { level: 2 }).innerText();
check(firstTitle !== secondTitle, `ArrowRight switches item (${firstTitle} -> ${secondTitle})`);
await page.waitForTimeout(600); // let the open animation finish before measuring colors
const axeDialog = await new AxeBuilder({ page }).include("dialog").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
check(axeDialog.violations.length === 0, `item sheet has no axe violations ${axeDialog.violations.map((v) => v.id).join(",")}`);
await page.keyboard.press("Escape");
await dialog.waitFor({ state: "detached" });
check(await cards.first().evaluate((el) => el === document.activeElement), "focus returns to the card");

// 3. Laundry status and filter.
// The card's real button is a small overlay; open it the way a keyboard user does.
await cards.nth(0).focus();
await page.keyboard.press("Enter");
await page.getByRole("button", { name: "Put in laundry" }).click();
await page.keyboard.press("Escape");
await page.getByRole("radio", { name: "Laundry" }).or(page.getByRole("button", { name: "Laundry", exact: true })).first().click();
check((await cards.count()) === 2, "laundry filter shows 2 items (sample Lee jeans + the one just marked)"); // M6d: the Lee jeans replace the grey joggers as the sample piece in the laundry

// 4. Add an item: replaces the example wardrobe; data survives reload.
await page.getByRole("button", { name: "Add an item" }).first().click();
const form = page.getByRole("dialog");
await form.getByRole("button", { name: "Add to wardrobe" }).click();
check(await form.getByText("Enter a size").first().isVisible(), "empty size is rejected with a message");
await form.getByLabel("Size on the label").fill("L");
await form.getByRole("button", { name: "Add to wardrobe" }).click();
await form.waitFor({ state: "detached" });
await page.getByText("1 piece, saved in this browser.").waitFor();
await waitForStored(page, "items", { count: 1 });
await page.reload();
await page.getByText("1 piece, saved in this browser.").waitFor();
check(true, "new item replaces the example and survives reload");

// 5. Measurements: type a value, then use + (works without a fine pointer too).
await page.goto(`${base}/profile`);
const waist = page.getByRole("spinbutton", { name: /Waist/ }).or(page.getByLabel(/^Waist/)).first();
await waist.fill("32");
await waist.press("Enter");
await page.getByRole("button", { name: "Increase waist" }).click();
check((await waist.inputValue()).startsWith("32.5"), `typed 32 then + gives 32.5 in (got ${await waist.inputValue()})`);
await page.getByRole("radio", { name: "Centimeters" }).click();
check((await waist.inputValue()).startsWith("83"), `switching to cm shows 83 (got ${await waist.inputValue()})`);
await waitForStored(page, "profile", { path: "waistCm", gte: 82 });
await page.reload();
check((await page.getByRole("spinbutton", { name: /Waist/ }).or(page.getByLabel(/^Waist/)).first().inputValue()).startsWith("83"), "measurement survives reload");

// 6. Today: an outfit for the chosen occasion, logging it changes tomorrow's freshness, style refinement changes shoes.
const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
// Step 7 locks Monday with a full outfit, which can rightly be logged when today is Monday. Pin today to this week's
// Wednesday, so the partial-day checks always look at a partial day, whatever day the script runs.
const wednesday = new Date();
wednesday.setDate(wednesday.getDate() - ((wednesday.getDay() + 6) % 7) + 2);
wednesday.setHours(12, 0, 0, 0);
await ctx2.clock.setFixedTime(wednesday);
const p2 = await ctx2.newPage();
p2.on("pageerror", (e) => errors.push(String(e)));
await p2.goto(`${base}/today`);
await p2.getByRole("heading", { name: /^Made for / }).waitFor();
const piecesList = p2.getByRole("list", { name: "Pieces in this outfit" }).first();
const pieces = async () => (await piecesList.getByRole("img").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label") ?? e.getAttribute("alt")))).join(", ");
check((await piecesList.getByRole("img").count()) >= 3, `today shows an outfit (${await pieces()})`);
await p2.getByRole("radio", { name: "Business" }).click();
await p2.getByRole("combobox", { name: /^Style/ }).click();
await p2.getByRole("option", { name: /Old money/ }).click();
check((await pieces()).includes("loafers"), `old money picks loafers (${await pieces()})`);
await p2.getByRole("button", { name: "I'm wearing this" }).click();
check(await p2.getByRole("button", { name: "Logged for today" }).first().isVisible(), "wearing an outfit logs it");
const before = await pieces();
await p2.getByRole("button", { name: "Show me another" }).click();
check((await pieces()) !== before, `"Show me another" changes the outfit (${before} -> ${await pieces()})`);

// 7. Week: 7 days, lock survives reload, laundry day brings the jeans back (M6d: the Lee jeans replace the sample joggers; sweatpants fit no occasion).
await p2.goto(`${base}/week`);
await p2.getByRole("heading", { name: "Your week" }).waitFor();
const dayLists = p2.getByRole("list", { name: /^Outfit for / });
check((await dayLists.count()) === 7, "week shows 7 planned days");
const mondayBefore = await dayLists.first().innerText();
await p2.getByRole("button", { name: "Lock this day" }).first().click();
await p2.getByRole("button", { name: "Shuffle the week" }).click();
await waitForStored(p2, "plan", [{ path: "locked.0" }, { path: "seed", gte: 2 }]);
await p2.reload();
await p2.getByRole("heading", { name: "Your week" }).waitFor();
check((await dayLists.first().innerText()) === mondayBefore, "locked Monday survives shuffle and reload");
check(await p2.getByRole("button", { name: "Locked" }).first().isVisible(), "lock state is shown after reload");
const weekText = async () => (await p2.getByRole("main").innerText());
check(!(await weekText()).includes("Indigo denim jeans"), "jeans in the laundry are not planned");
await p2.getByRole("combobox", { name: /Occasion for the whole week/ }).click();
await p2.getByRole("option", { name: "Streetwear" }).click();
await p2.getByRole("combobox", { name: /Laundry day/ }).click();
await p2.getByRole("option", { name: "Monday" }).click();
await p2.waitForTimeout(300);
check((await weekText()).includes("Indigo denim jeans"), "after Monday laundry, the jeans come back later in the week");

// A day missing pieces (Business, loafers in the laundry; the planner plans no partial outfit) says why and offers no log or lock.
await p2.goto(`${base}/wardrobe`);
await p2.getByRole("button", { name: /^Brown loafers/ }).focus();
await p2.keyboard.press("Enter");
await p2.getByRole("button", { name: "Put in laundry" }).click();
// The save is async; navigating before it lands loses the laundry (flaky on slow CI). Wait until it is stored.
await p2.waitForFunction(() => new Promise((resolve) => {
  const open = indexedDB.open("wardrobe");
  open.onsuccess = () => {
    const req = open.result.transaction("kv").objectStore("kv").get("items");
    req.onsuccess = () => { open.result.close(); resolve((req.result ?? []).some((i) => /loafers/i.test(JSON.stringify(i)) && i.status === "laundry")); };
    req.onerror = () => resolve(false);
  };
  open.onerror = () => resolve(false);
}), null, { timeout: 10000 });
await p2.keyboard.press("Escape");
await p2.goto(`${base}/week`);
await p2.getByRole("heading", { name: "Your week" }).waitFor();
await p2.getByRole("combobox", { name: /Laundry day/ }).click();
await p2.getByRole("option", { name: "No laundry this week" }).click();
await p2.getByRole("combobox", { name: /Occasion for the whole week/ }).click();
await p2.getByRole("option", { name: "Business" }).click();
await p2.waitForTimeout(300);
check((await p2.getByText(/in the laundry/).count()) >= 1, "the partial day names the piece in the laundry");
check((await p2.getByRole("button", { name: "I'm wearing this today" }).count()) === 0, "a partial day cannot be logged as worn");
// Monday is locked from step 7 and keeps its outfit; every other Business day lacks the loafers, so none can be locked.
const lockable = p2.getByRole("button", { name: "Lock this day" });
const lockStates = await Promise.all((await lockable.all()).map((b) => b.isDisabled()));
check(lockStates.length > 0 && lockStates.every(Boolean), `a partial day cannot be locked (${lockStates.length} unlocked days, disabled: ${lockStates.join(",")})`);

// 8. Size at other brands: estimated from a piece you own, then from your measurements.
const ctx3 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const p3 = await ctx3.newPage();
p3.on("pageerror", (e) => errors.push(String(e)));
await p3.goto(`${base}/wardrobe`);
await p3.getByText("These 16 pieces are an example").waitFor();
const openJeans = async () => {
  await p3.getByRole("button", { name: /^Indigo denim jeans/ }).focus();
  await p3.keyboard.press("Enter");
  return p3.getByRole("region", { name: "Your size at other brands" });
};
// M6d: the sample jeans are Lee (no chart), so the estimate-from-an-owned-piece check uses the Adidas sneakers (US 8.5).
await p3.getByRole("button", { name: /^Cream sneakers/ }).focus();
await p3.keyboard.press("Enter");
let fit = p3.getByRole("region", { name: "Your size at other brands" });
await fit.getByText("Adidas: US 8.5").waitFor();
check(await fit.getByText("Estimated from your Adidas US 8.5").isVisible(), "sneakers sheet estimates sizes from the Adidas you own");
check(!(await fit.innerText()).includes("High fit confidence"), "an estimate is never High confidence");
check((await fit.getByRole("link", { name: /size guide/ }).count()) >= 5, "every brand row links its size guide");
await p3.keyboard.press("Escape");
await p3.getByRole("dialog").waitFor({ state: "detached" });
await p3.goto(`${base}/profile`);
await p3.getByRole("radio", { name: "Centimeters" }).click();
for (const [name, v] of [["Waist", "83"], ["Hips", "98.5"]]) {
  const input = p3.getByRole("spinbutton", { name: new RegExp(name) }).or(p3.getByLabel(new RegExp(`^${name}`))).first();
  await input.fill(v);
  await input.press("Enter");
}
await waitForStored(p3, "profile", [{ path: "waistCm", gte: 82 }, { path: "hipsCm", gte: 98 }]);
await p3.goto(`${base}/wardrobe`);
fit = await openJeans();
await fit.getByText("Levi's: 32").waitFor();
check(!(await fit.innerText()).includes("Estimated from"), "with measurements, sizes come from your body, not an owned piece");
check(await fit.getByText("Waist 83 cm fits 32").isVisible(), "Levi's 32 explained by waist 83 cm");
await ctx3.close();

// 8b. Bottoms: with no measurements, a Levi's pair you own sets the size estimate at other brands.
const ctx3b = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const p3b = await ctx3b.newPage();
p3b.on("pageerror", (e) => errors.push(String(e)));
await p3b.goto(`${base}/wardrobe`);
await p3b.getByText("These 16 pieces are an example").waitFor();
await p3b.getByRole("button", { name: "Add an item" }).first().click();
const formB = p3b.getByRole("dialog");
await formB.getByRole("combobox", { name: /^Category/ }).click();
await p3b.getByRole("option", { name: "Bottom", exact: true }).click();
await formB.getByLabel("Size on the label").fill("32");
await formB.getByRole("button", { name: /^Brand/ }).click();
await p3b.getByRole("option", { name: "Levi's", exact: true }).click();
await formB.getByRole("button", { name: "Add to wardrobe" }).click();
await formB.waitFor({ state: "detached" });
await p3b.getByText("1 piece, saved in this browser.").waitFor();
await waitForStored(p3b, "items", { count: 1 });
await p3b.getByRole("button", { name: /jeans/i }).first().focus();
await p3b.keyboard.press("Enter");
const fitB = p3b.getByRole("region", { name: "Your size at other brands" });
await fitB.getByText("Estimated from your Levi's 32").waitFor();
check(!(await fitB.innerText()).includes("High fit confidence"), "a bottoms estimate from an owned Levi's pair is never High confidence");
check((await fitB.getByRole("link", { name: /size guide/ }).count()) >= 2, "bottoms estimate lists brands with size guides");
await ctx3b.close();

// 9. Replacement: live listings (mock eBay in CI), cheapest total first, checkout on eBay.
const ctx4 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const p4 = await ctx4.newPage();
p4.on("pageerror", (e) => errors.push(String(e)));
const apiCalls = [];
p4.on("request", (r) => r.url().includes("/api/listings") && apiCalls.push(r.url()));
await p4.goto(`${base}/wardrobe`);
await p4.getByText("These 16 pieces are an example").waitFor();
await p4.getByRole("button", { name: /^Indigo denim jeans/ }).focus();
await p4.keyboard.press("Enter");
await p4.getByRole("button", { name: "Find a replacement" }).click();
const rep = p4.getByRole("region", { name: "Replacements in your size" });
await rep.getByText(/Listings from eBay|not switched on|did not answer/).first().waitFor();
const listing = rep.getByRole("listitem");
if (await listing.count()) {
  const titles = await listing.locator("span, p").filter({ hasText: /^Mock/ }).allInnerTexts();
  check(titles[0]?.includes("501") && titles.at(-1)?.includes("514"), `cheapest total first, calculated shipping last (${titles.join(" | ")})`);
  check((await rep.getByRole("link", { name: /View on eBay/ }).first().getAttribute("href"))?.startsWith("https://www.ebay.com/itm/"), "View on eBay opens the listing on eBay");
} else {
  check(await rep.getByRole("link", { name: /Search eBay for size 30/ }).isVisible(), "with search off, a plain eBay search link is shown");
}
const axeRep = await new AxeBuilder({ page: p4 }).include("dialog").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
check(axeRep.violations.length === 0, `replacements panel has no axe violations ${axeRep.violations.map((v) => v.id).join(",")}`);
const sent = new URL(apiCalls[0]).searchParams;
check([...sent.keys()].every((k) => ["type", "size", "color", "brand", "maxPrice"].includes(k)) && sent.get("size") === "30",
  `only labels go to the server (${[...sent.keys()].join(",")})`);
await ctx4.close();

// 10. Photo: picked on the device, color read from it, saved with the item, nothing uploaded.
const ctx5 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const p5 = await ctx5.newPage();
p5.on("pageerror", (e) => errors.push(String(e)));
const uploads = [];
p5.on("request", (r) => r.method() !== "GET" && uploads.push(r.url()));
await p5.goto(`${base}/wardrobe`);
await p5.getByText("These 16 pieces are an example").waitFor();
// A navy garment on a white studio background, drawn in the page so no file ships with the repo.
const png = await p5.evaluate(() => {
  const c = document.createElement("canvas"); c.width = 400; c.height = 300;
  const g = c.getContext("2d"); g.fillStyle = "#fafafa"; g.fillRect(0, 0, 400, 300);
  g.fillStyle = "#1f2a4d"; g.fillRect(110, 70, 180, 160);
  return c.toDataURL("image/png").split(",")[1];
});
await p5.getByRole("button", { name: "Add an item" }).click();
const form5 = p5.getByRole("dialog");
await form5.locator('input[type="file"]').setInputFiles({ name: "jacket.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
await form5.getByText(/Color set to Navy from your photo/).first().waitFor();
check(true, "photo sets the color to Navy (white background ignored)");
check(await form5.locator('img[src^="data:image/jpeg"]').count() === 1, "photo preview is a local JPEG");
await form5.getByLabel("Size on the label").fill("M");
await form5.getByRole("button", { name: "Add to wardrobe" }).click();
await form5.waitFor({ state: "detached" });
await waitForStored(p5, "items", { count: 1 });
await p5.reload();
await p5.getByText("1 piece, saved in this browser.").waitFor();
check(await p5.getByRole("main").locator('img[src^="data:image/jpeg"]').count() === 1, "photo survives reload in the wardrobe grid");
check(uploads.length === 0, `no request uploads anything (${uploads.join(", ")})`);
await ctx5.close();

// 11. Add from photos (cut-out mocked in CI): review cards, type and color pre-filled, only valid cards are added.
const ctx6 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const p6 = await ctx6.newPage();
p6.on("pageerror", (e) => errors.push(String(e)));
const writes = [];
p6.on("request", (r) => r.method() !== "GET" && writes.push(r.url()));
await p6.goto(`${base}/wardrobe`);
await p6.getByText("These 16 pieces are an example").waitFor();
const shots = await p6.evaluate(() => ["#1f2a4d", "#7a1f1f"].map((fill) => {
  const c = document.createElement("canvas"); c.width = 400; c.height = 300;
  const g = c.getContext("2d"); g.fillStyle = "#fafafa"; g.fillRect(0, 0, 400, 300);
  g.fillStyle = fill; g.fillRect(110, 70, 180, 160);
  return c.toDataURL("image/png").split(",")[1];
}));
await p6.getByRole("button", { name: "Add from photos" }).click();
const photosDialog = p6.getByRole("dialog");
await photosDialog.locator('input[type="file"]').setInputFiles(shots.map((b, i) => ({ name: `shirt-${i}.png`, mimeType: "image/png", buffer: Buffer.from(b, "base64") })));
const reviewCards = photosDialog.getByRole("group", { name: /^Photo \d of 2/ });
await reviewCards.nth(1).getByLabel("Size on the label").waitFor();
check((await reviewCards.count()) === 2, "two review cards appear");
for (const [i, color] of [[0, /Navy/], [1, /Burgundy|Red/]]) {
  check(await reviewCards.nth(i).getByRole("button", { name: /T-shirt/ }).isVisible(), `card ${i + 1} type preset is T-shirt`);
  check(await reviewCards.nth(i).getByRole("button", { name: color }).isVisible(), `card ${i + 1} color is read from the photo`);
}
// Touch-up taps survive closing and reopening the panel, so Undo and Reset still work.
await reviewCards.first().getByRole("button", { name: "Fix the cut-out" }).click();
await reviewCards.first().getByRole("img", { name: /Tap it to fix/ }).click({ position: { x: 5, y: 5 } });
await reviewCards.first().getByRole("button", { name: "Undo" }).and(p6.locator(":not([aria-disabled=true])")).waitFor();
await reviewCards.first().getByRole("button", { name: "Close touch-up" }).click();
await reviewCards.first().getByRole("button", { name: "Fix the cut-out" }).click();
check(await reviewCards.first().getByRole("button", { name: "Reset" }).getAttribute("aria-disabled") !== "true", "Undo and Reset stay enabled after reopening touch-up");
await reviewCards.first().getByRole("button", { name: "Close touch-up" }).click();
await reviewCards.nth(1).getByLabel("Size on the label").fill("M");
await photosDialog.getByRole("button", { name: "Add 2 to wardrobe" }).click();
await reviewCards.first().getByText("Enter a size").first().waitFor();
check((await reviewCards.count()) === 1, "the card without a size stays");
await photosDialog.getByRole("button", { name: "Cancel" }).click();
await photosDialog.waitFor({ state: "detached" });
await p6.getByText("1 piece, saved in this browser.").waitFor();
await waitForStored(p6, "items", { count: 1 });
await p6.reload();
await p6.getByText("1 piece, saved in this browser.").waitFor();
check(await p6.getByRole("main").locator('img[src^="data:image/webp"], img[src^="data:image/jpeg"]').count() === 1, "cut-out photo survives reload in the grid");
check(writes.length === 0, `no request uploads anything (${writes.join(", ")})`);
await ctx6.close();

// 12. Occasions: Business has no hoodie or sweatpants and cites its rules; Athletic changes the shoes; the line switch follows the profile.
const ctx7 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const p7 = await ctx7.newPage();
p7.on("pageerror", (e) => errors.push(String(e)));
await p7.goto(`${base}/today`);
await p7.getByRole("heading", { name: /^Made for / }).waitFor();
check(await p7.getByRole("radio", { name: "Womenswear", exact: true }).isVisible(), "profile Both: the line switch is visible");
const list7 = p7.getByRole("list", { name: "Pieces in this outfit" }).first();
const pieces7 = async () => (await list7.getByRole("img").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label") ?? e.getAttribute("alt")))).join(", ");
await p7.getByRole("radio", { name: "Business" }).click();
const business = await pieces7();
check(!/hoodie|sweatpants|joggers/i.test(business), `business has no hoodie or sweatpants (${business})`);
await p7.getByRole("button", { name: "Why this works" }).click();
const rules7 = p7.getByRole("list", { name: "Rules this outfit follows" });
check((await rules7.getByRole("listitem").count()) >= 2, "Why this works lists at least 2 rules");
const links7 = rules7.getByRole("link");
check((await links7.count()) >= 2, "each rule has a source link");
for (const rel of await links7.evaluateAll((els) => els.map((e) => `${e.getAttribute("target")}|${e.getAttribute("rel")}`))) {
  check(rel.startsWith("_blank|") && rel.includes("noopener") && rel.includes("noreferrer"), `source link opens in a new tab with noopener (${rel})`);
}
const axeWhy = await new AxeBuilder({ page: p7 }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
check(axeWhy.violations.length === 0, `Today with Why this works open has no axe violations ${axeWhy.violations.map((v) => v.id).join(",")}`);
await p7.getByRole("radio", { name: "Athletic" }).click();
const athletic = await pieces7();
check(/sneakers|running/i.test(athletic) && !/loafers/i.test(athletic), `athletic switches the shoes (${athletic})`);
await p7.getByRole("radio", { name: "Womenswear", exact: true }).click();
check(await p7.getByRole("radio", { name: "Athletic" }).isChecked(), "the occasion stays when the line switches");
await p7.goto(`${base}/profile`);
await p7.getByRole("radio", { name: "Menswear", exact: true }).click();
await waitForStored(p7, "profile", { path: "outfitsFor", eq: "menswear" });
await p7.goto(`${base}/today`);
await p7.getByRole("heading", { name: /^Made for / }).waitFor();
check((await p7.getByRole("radio", { name: "Womenswear", exact: true }).count()) === 0, "profile Menswear: the line switch is hidden");
await ctx7.close();

// 13. Missing pieces: Formal on the sample names oxfords and a suit jacket, offers a size search with allowed keys only;
// a pair in the laundry shows the laundry line and no button.
const ctx8 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const p8 = await ctx8.newPage();
p8.on("pageerror", (e) => errors.push(String(e)));
const listingCalls = [];
p8.on("request", (r) => r.url().includes("/api/listings") && listingCalls.push(r.url()));
await p8.goto(`${base}/today`);
await p8.getByRole("heading", { name: /^Made for / }).waitFor();
await p8.getByRole("radio", { name: "Formal" }).click();
// The sample owns loafers but no oxfords, dress shirt, trousers or suit jacket, so those four are missing.
await p8.getByText("Missing: oxfords").waitFor();
check((await p8.getByText("Missing: suit jacket").count()) === 1, "Formal names the missing suit jacket");
const findOxfords = p8.getByRole("button", { name: "Find oxfords in your size" });
await findOxfords.focus();
await p8.keyboard.press("Enter");
await p8.getByRole("region", { name: "Replacements in your size" }).waitFor();
check(listingCalls.length >= 1, "Find oxfords calls /api/listings");
const sent8 = new URL(listingCalls[0] ?? `${base}/x`).searchParams;
check(sent8.get("type") === "oxfords", `the query asks for oxfords (${sent8.get("type")})`);
check([...sent8.keys()].every((k) => ["type", "size", "color", "brand", "maxPrice", "line"].includes(k)), `the query sends only allowed keys (${[...sent8.keys()].join(",")})`);
await p8.goto(`${base}/wardrobe`);
// M6d: Athletic takes running shoes or sneakers and the sample owns both, so both go to the laundry.
for (const shoes of [/^Cream sneakers/, /^Orange running shoes/]) {
  await p8.getByRole("button", { name: shoes }).focus();
  await p8.keyboard.press("Enter");
  await p8.getByRole("button", { name: "Put in laundry" }).click();
  await p8.keyboard.press("Escape");
  await p8.getByRole("dialog").waitFor({ state: "detached" });
}
await waitForStored(p8, "items", { laundry: ["sneakers", "running-shoes"] });
await p8.goto(`${base}/today`);
await p8.getByRole("heading", { name: /^Made for / }).waitFor();
await p8.getByRole("radio", { name: "Athletic" }).click();
await p8.getByText(/is in the laundry\./).waitFor();
// M6d: the sample has no shorts, so Athletic legitimately offers "Find shorts"; the shoes in the laundry must not get a button.
check((await p8.getByRole("button", { name: /^Find (sneakers|running shoes) in your size$/ }).count()) === 0, "a piece in the laundry offers no purchase button");
await p8.goto(`${base}/wardrobe`);
await p8.getByRole("button", { name: "What your wardrobe can't dress for yet" }).click();
check((await p8.getByRole("list", { name: "Wardrobe gaps" }).getByRole("listitem").count()) >= 1, "the wardrobe lists its gaps");
const axeGaps = await new AxeBuilder({ page: p8 }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
check(axeGaps.violations.length === 0, `Wardrobe with gaps open has no axe violations ${axeGaps.violations.map((v) => v.id).join(",")}`);
// An empty wardrobe never gets a purchase suggestion on the week view.
await p8.getByRole("button", { name: "Clear the example" }).click();
await waitForStored(p8, "items", { count: 0 });
await p8.goto(`${base}/week`);
await p8.getByText("Add clothes to get outfits").waitFor();
check((await p8.getByRole("button", { name: /^Find .* in your size$/ }).count()) === 0 && (await p8.getByText(/^Missing:/).count()) === 0, "empty wardrobe: week offers no purchase suggestion");
await ctx8.close();

check(errors.length === 0, `no console errors ${errors.slice(0, 3).join(" | ")}`);
await browser.close();
