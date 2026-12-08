// Checks of the 3D try-on page against `next start` (with scripts/mock-ebay.mjs for listings).
// Usage: BASE_URL=http://localhost:3000 node scripts/tryon-check.mjs
import { chromium } from "playwright";

const base = process.env.BASE_URL ?? "http://localhost:3000";
const NOTICE = "3D preview isn't available on this device.";
const CANVAS = '[role="img"][aria-label^="Mannequin wearing"]';
// 1x1 PNG, served for every eBay image so CI makes no real network call.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

const requireWebGL = process.env.REQUIRE_WEBGL === "1"; // CI: a canvas that fails to mount must fail the check
const browser = await chromium.launch();
try {
const errors = [];
const fail = (msg) => { console.error(`FAIL: ${msg}`); process.exitCode = 1; };
const check = (cond, msg) => (cond ? console.log(`ok: ${msg}`) : fail(msg));

async function open(path, { noWebGL = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.route("https://i.ebayimg.com/**", (r) =>
    r.fulfill({ status: 200, contentType: "image/png", headers: { "Access-Control-Allow-Origin": "*" }, body: PNG }));
  const page = await context.newPage();
  page.on("console", (m) => m.type() === "error" && errors.push(`${path}: ${m.text()}`));
  page.on("pageerror", (e) => errors.push(`${path}: ${e}`));
  if (noWebGL) {
    await page.addInitScript(() => {
      const orig = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
        return /webgl/i.test(String(type)) ? null : orig.call(this, type, ...rest);
      };
    });
  }
  await page.goto(base + path);
  return page;
}
// Resolves with the canvas label, or null when the page took the no-WebGL path.
const settle = async (page) => {
  const hit = page.locator(`${CANVAS}, :text("${NOTICE}")`).first();
  await hit.waitFor({ timeout: 30000 });
  return page.locator(CANVAS).first().getAttribute("aria-label", { timeout: 1000 }).catch(() => null);
};

// 1-2. Default outfit has a labelled canvas; choosing another top changes the label.
{
  const page = await open("/try-on");
  const before = await settle(page);
  if (before === null && requireWebGL) fail("REQUIRE_WEBGL=1 but the default outfit showed the fallback notice, not the canvas");
  else if (before === null) {
    console.log("note: this browser has no WebGL; the canvas checks are replaced by the fallback check");
    check(await page.getByText(NOTICE).isVisible(), "no-WebGL runner shows the fallback notice");
  } else {
    check(/t-shirt/i.test(before), `canvas label lists worn items (${before})`);
    const cards = page.getByRole("group", { name: "Top" }).getByRole("list", { name: "Your pieces" }).getByRole("checkbox");
    const n = await cards.count();
    let changed = false;
    for (let i = 0; i < n && !changed; i++) {
      await cards.nth(i).click({ force: true });
      changed = await page.waitForFunction(
        ({ sel, was }) => document.querySelector(sel)?.getAttribute("aria-label") !== was, { sel: CANVAS, was: before }, { timeout: 2000 },
      ).then(() => true, () => false);
    }
    check(changed, "choosing a different top changes the canvas label");
  }
  await page.context().close();
}

// 3. Bogus ids load without error and give the default outfit.
{
  const bogus = await open("/try-on?items=bogus");
  const plain = await open("/try-on");
  const [a, b] = await Promise.all([settle(bogus), settle(plain)]);
  check(a !== null || !requireWebGL, "REQUIRE_WEBGL=1: bogus-items page rendered the canvas");
  check(a === b, `items=bogus falls back to the default outfit (${a})`);
  await bogus.context().close(); await plain.context().close();
}

// 4. WebGL off (getContext stubbed): notice, flat outfit and the slot rows.
{
  const page = await open("/try-on", { noWebGL: true });
  await page.getByText(NOTICE).waitFor({ timeout: 30000 });
  check(true, "no-WebGL notice shown");
  check((await page.getByRole("group", { name: "Top" }).count()) > 0, "slot rows still shown without WebGL");
  check((await page.locator(CANVAS).count()) === 0, "no canvas without WebGL");
  await page.context().close();
}

// 5. Suggested: mocked listings with images; choosing one blocks saving.
{
  const page = await open("/try-on");
  const top = page.getByRole("group", { name: "Top" });
  await top.getByRole("tab", { name: "Suggested" }).click();
  const list = top.getByRole("list", { name: "Listings from eBay" });
  await list.waitFor({ timeout: 20000 });
  check((await list.getByRole("listitem").count()) > 0, "Suggested shows mocked listings");
  await page.waitForFunction(
    () => [...document.querySelectorAll('[aria-label="Listings from eBay"] img')].some((i) => i.complete && i.naturalWidth > 0),
    null, { timeout: 10000 },
  );
  check(true, "listing images load (from the route intercept)");
  await list.getByRole("checkbox").first().click({ force: true });
  await page.getByText("You don't own this yet.").waitFor({ timeout: 10000 });
  const save = page.getByRole("button", { name: /Wear this today|Save to/ });
  check((await save.count()) > 0 && (await save.first().isDisabled()), "save button disabled for an online piece");
  await page.context().close();
}

check(errors.length === 0, `no console or page errors${errors.length ? `: ${errors.join(" | ")}` : ""}`);
} finally {
  await browser.close();
}
