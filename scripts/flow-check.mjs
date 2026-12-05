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

// 1. Example wardrobe appears on first visit.
await page.goto(`${base}/wardrobe`);
await page.getByText("These 15 pieces are an example").waitFor();
const cards = page.getByRole("button", { name: /fit$/ });
check((await cards.count()) === 15, "15 example cards shown");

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
check((await cards.count()) === 2, "laundry filter shows 2 items (sample joggers + the one just marked)");

// 4. Add an item: replaces the example wardrobe; data survives reload.
await page.getByRole("button", { name: "Add an item" }).first().click();
const form = page.getByRole("dialog");
await form.getByRole("button", { name: "Add to wardrobe" }).click();
check(await form.getByText("Enter a size").first().isVisible(), "empty size is rejected with a message");
await form.getByLabel("Size on the label").fill("L");
await form.getByRole("button", { name: "Add to wardrobe" }).click();
await form.waitFor({ state: "detached" });
await page.getByText("1 piece, saved in this browser.").waitFor();
await page.waitForTimeout(500); // IndexedDB write is async; give it a moment before reloading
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
await page.waitForTimeout(500);
await page.reload();
check((await page.getByRole("spinbutton", { name: /Waist/ }).or(page.getByLabel(/^Waist/)).first().inputValue()).startsWith("83"), "measurement survives reload");

check(errors.length === 0, `no console errors ${errors.slice(0, 3).join(" | ")}`);
await browser.close();
