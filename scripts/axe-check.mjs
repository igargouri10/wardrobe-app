// Run axe-core (WCAG 2.x A/AA) against pages served by `next start`.
// Usage: BASE_URL=http://localhost:3000 node scripts/axe-check.mjs
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";

const base = process.env.BASE_URL ?? "http://localhost:3000";
const paths = ["/", "/privacy", "/wardrobe", "/profile", "/today", "/week", "/try-on", ...(process.env.AXE_EXTRA_PATHS ?? "").split(",").filter(Boolean)];
const browser = await chromium.launch();
let failed = false;
for (const p of paths) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(base + p);
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  console.log(`${p}: ${violations.length} violation(s)`);
  for (const v of violations) {
    failed = true;
    console.log(` - ${v.id}: ${v.help} (${v.nodes.length} node(s))`);
  }
  await page.close();
}

// The "Add from photos" dialog: its first screen, then a review card when the cut-out is mocked.
{
  const page = await (await browser.newContext()).newPage();
  await page.goto(`${base}/wardrobe`);
  await page.getByText("These 16 pieces are an example").waitFor();
  await page.getByRole("button", { name: "Add from photos" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor();
  await page.waitForTimeout(600); // let the open animation finish before measuring colors
  const run = async (label) => {
    const { violations } = await new AxeBuilder({ page }).include("dialog").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    console.log(`${label}: ${violations.length} violation(s)`);
    for (const v of violations) { failed = true; console.log(` - ${v.id}: ${v.help} (${v.nodes.length} node(s))`); }
  };
  await run("/wardrobe add-from-photos dialog");
  const input = dialog.locator('input[type="file"]');
  if (await input.count()) {
    const png = await page.evaluate(() => {
      const c = document.createElement("canvas"); c.width = 400; c.height = 300;
      const g = c.getContext("2d"); g.fillStyle = "#fafafa"; g.fillRect(0, 0, 400, 300);
      g.fillStyle = "#1f2a4d"; g.fillRect(110, 70, 180, 160);
      return c.toDataURL("image/png").split(",")[1];
    });
    await input.setInputFiles({ name: "shirt.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
    await dialog.getByLabel("Size on the label").waitFor({ timeout: 15000 });
    await dialog.getByRole("button", { name: "Fix the cut-out" }).click();
    await page.waitForTimeout(600);
    await run("/wardrobe add-from-photos review card with touch-up");
  }
}
// Today with an occasion picked and "Why this works" opened, on the page itself.
{
  const page = await (await browser.newContext()).newPage();
  await page.goto(`${base}/today`);
  await page.getByRole("radio", { name: "Business" }).click();
  await page.getByRole("button", { name: "Why this works" }).click();
  await page.waitForTimeout(600);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  console.log(`/today business, Why this works open: ${violations.length} violation(s)`);
  for (const v of violations) { failed = true; console.log(` - ${v.id}: ${v.help} (${v.nodes.length} node(s))`); }
}
await browser.close();
process.exit(failed ? 1 : 0);
