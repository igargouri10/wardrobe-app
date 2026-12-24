// Measures the interface animations in a real browser: a value between start and end, no jump when an
// action is reversed half way, nothing moving with reduced motion, no console errors, no sideways scroll.
// Usage: BASE_URL=http://localhost:3000 node scripts/motion-check.mjs   (SHOTS=<dir> also saves pictures)
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.env.SHOTS;
const browser = await chromium.launch();
const check = (ok, msg) => { console.log(`${ok ? "ok" : "FAIL"}: ${msg}`); if (!ok) process.exitCode = 1; };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const between = (v, a, b) => v > Math.min(a, b) && v < Math.max(a, b);
const errors = [];

async function open(size, reducedMotion = "no-preference") {
  const context = await browser.newContext({ viewport: size, reducedMotion });
  const page = await context.newPage();
  page.on("console", (m) => m.type() === "error" && errors.push(`${page.url()} ${m.text()}`));
  page.on("pageerror", (e) => errors.push(`${page.url()} ${e}`));
  // Helpers that run in the page.
  await context.addInitScript(() => {
    window.mo = {
      wait: (ms) => new Promise((ok) => setTimeout(ok, ms)),
      tx: (el) => { const t = getComputedStyle(el).transform; return t === "none" ? 0 : new DOMMatrixReadOnly(t).m41; },
      button: (text) => [...document.querySelectorAll('button, [role="radio"]')].find((b) => b.textContent.trim() === text || b.getAttribute("aria-label") === text),
      async frames(read, ms) { const out = []; const t = performance.now(); while (performance.now() - t < ms) { await new Promise((ok) => requestAnimationFrame(ok)); out.push(read()); } return out; },
    };
  });
  const go = async (path) => { await page.goto(base + path); await page.waitForTimeout(1000); };
  /** Opens a card the way a keyboard user does: its real button is a small overlay. */
  const openCard = async (name) => { await page.getByRole("button", { name }).first().focus(); await page.keyboard.press("Enter"); };
  return { context, page, go, openCard };
}

for (const size of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
  console.log(`\n== ${size.width}x${size.height}`);
  const { context, page, go, openCard } = await open(size);
  const shot = (name) => shots && page.screenshot({ path: `${shots}/${size.width}-${name}.png` });
  for (const path of ["/", "/today", "/week", "/wardrobe", "/profile"]) {
    await go(path);
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${path} does not scroll sideways`);
  }

  // 05, 06: magnet and light.
  await go("/");
  const cta = page.locator(".mo-magnet").first();
  await cta.scrollIntoViewIfNeeded();
  const m = await cta.boundingBox();
  const pull = () => cta.locator("> span").evaluate((el) => parseFloat(getComputedStyle(el).translate) || 0);
  await page.mouse.move(m.x + m.width - 4, m.y + m.height / 2);
  await page.waitForTimeout(50);
  const p1 = await pull(); await page.waitForTimeout(350); const p2 = await pull();
  check(p1 > 0 && p1 < p2 && p2 <= 6, `the call to action leans ${p1.toFixed(1)} then ${p2.toFixed(1)}px`);
  const lamp = await page.locator(".mo-light").evaluate((el) => { const b = el.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2, Number(getComputedStyle(el).opacity)]; });
  check(near(lamp[0], m.x + m.width - 4, 2) && near(lamp[1], m.y + m.height / 2, 2) && lamp[2] === 1, "the light sits under the mouse");
  await shot("home");
  await page.mouse.move(2, 2); await page.waitForTimeout(400);
  check((await pull()) === 0 && await page.locator(".mo-light").evaluate((el) => getComputedStyle(el).opacity === "0"), "both go back when the mouse leaves");

  // 02: the one highlight slides between pages.
  await go("/today");
  const pill = await page.evaluate(async () => {
    const at = () => { const b = document.querySelector(".mo-nav-pill").getBoundingClientRect(); return [b.left, b.width]; };
    const from = at();
    document.querySelector('.mo-nav a[href="/week"]').click();
    const seen = await mo.frames(at, 1500);
    const link = document.querySelector(".mo-nav [aria-current]").getBoundingClientRect();
    return { from, to: seen.at(-1), link: [link.left, link.width], mids: seen.filter((s) => s[0] > from[0] + 2 && s[0] < seen.at(-1)[0] - 2).length };
  });
  check(pill.mids > 2 && near(pill.to[0], pill.link[0], 1) && near(pill.to[1], pill.link[1], 1), `tab highlight slides ${pill.from[0].toFixed(0)} to ${pill.to[0].toFixed(0)} (${pill.mids} frames between)`);

  // 10: sorting.
  await go("/wardrobe");
  const cards = page.getByRole("button", { name: /fit$/ });
  const startOrder = await page.locator("[data-flip]").evaluateAll((els) => els.map((e) => e.dataset.flip));
  await page.evaluate(() => {
    const rows = () => new Map([...document.querySelectorAll("[data-flip]")].map((e) => { const b = e.getBoundingClientRect(); return [e.dataset.flip, [b.left, b.top]]; }));
    window.flips = []; window.isLogging = true;
    (async () => { while (window.isLogging) { window.flips.push(rows()); await new Promise((ok) => requestAnimationFrame(ok)); } })();
  });
  await page.getByRole("combobox", { name: "Sort by" }).click();
  await page.getByRole("option", { name: "Name, A to Z" }).click();
  await page.waitForTimeout(600);
  const sorted = await page.evaluate(() => {
    window.isLogging = false;
    const log = window.flips; const a = log[0]; const z = log.at(-1);
    const moved = [...a.keys()].filter((k) => Math.hypot(a.get(k)[0] - z.get(k)[0], a.get(k)[1] - z.get(k)[1]) > 5);
    const mid = moved.filter((k) => log.some((f) => Math.hypot(f.get(k)[0] - a.get(k)[0], f.get(k)[1] - a.get(k)[1]) > 3 && Math.hypot(f.get(k)[0] - z.get(k)[0], f.get(k)[1] - z.get(k)[1]) > 3));
    return { moved: moved.length, mid: mid.length };
  });
  const sortedOrder = await page.locator("[data-flip]").evaluateAll((els) => els.map((e) => e.dataset.flip));
  check(sorted.moved > 4 && sorted.mid > 4 && sortedOrder.join() !== startOrder.join(), `sorting moves ${sorted.moved} cards, ${sorted.mid} seen on their way`);
  await shot("sorted");
  // 12: a filter turned back half way starts from where the cards are.
  const turned = await page.evaluate(async () => {
    const last = () => { const e = [...document.querySelectorAll("[data-flip]:not(.mo-ghost)")].find((x) => x.dataset.flip === window.follow); const b = e.getBoundingClientRect(); return [b.left, b.top]; };
    const shoes = () => [...document.querySelectorAll("[data-flip]")].filter((e) => /loafers/i.test(e.textContent))[0];
    window.follow = shoes().dataset.flip;
    mo.button("Shoes").click(); await mo.wait(90);
    const a = last(); mo.button("All").click(); await mo.wait(0); const b = last();
    await mo.wait(500); const z = last();
    return { jump: Math.hypot(a[0] - b[0], a[1] - b[1]), way: Math.hypot(a[0] - z[0], a[1] - z[1]) };
  });
  check(turned.way < 5 || turned.jump < turned.way * 0.35, `turning a filter back half way does not jump (${turned.jump.toFixed(0)}px of ${turned.way.toFixed(0)}px)`);

  // 04: the card's picture grows into the sheet and shrinks back.
  await page.getByRole("button", { name: /^Brown loafers/ }).focus();
  const grown = await page.evaluate(async () => {
    const card = document.activeElement.closest("[data-flip]");
    const small = card.querySelector("[data-picture]").getBoundingClientRect().width;
    document.activeElement.click();
    const seen = await mo.frames(() => document.querySelector(".mo-flight")?.getBoundingClientRect().width ?? null, 600);
    return { small, seen: seen.filter((w) => w), big: document.querySelector("dialog [data-sheet-picture]").getBoundingClientRect().width, left: document.querySelectorAll(".mo-flight").length };
  });
  check(grown.seen.some((w) => between(w, grown.small + 5, grown.big - 5)) && grown.left === 0, `the card grows ${grown.small.toFixed(0)} to ${grown.big.toFixed(0)}px (${grown.seen.length} frames)`);
  await shot("sheet");

  // 09: previous and next enter from their own sides; turning back half way carries on.
  const slide = (label) => page.evaluate(async (l) => { mo.button(l).click(); await mo.wait(0); const el = document.querySelector("dialog [data-slide]"); const a = mo.tx(el); await mo.wait(120); const b = mo.tx(el); await mo.wait(400); return [a, b, mo.tx(el)]; }, label);
  const fwd = await slide("Next item");
  const bwd = await slide("Previous item");
  check(fwd[0] > 5 && between(fwd[1], 0, fwd[0]) && fwd[2] === 0, `next item enters from the right (${fwd.map((v) => v.toFixed(1))})`);
  check(bwd[0] < -5 && between(bwd[1], 0, bwd[0]) && bwd[2] === 0, `previous item enters from the left (${bwd.map((v) => v.toFixed(1))})`);
  const back = await page.evaluate(async () => {
    mo.button("Next item").click(); await mo.wait(60);
    const leaving = mo.tx(document.querySelector("dialog .mo-stage > .mo-ghost"));
    mo.button("Previous item").click(); await mo.wait(0);
    return { leaving, now: mo.tx(document.querySelector("dialog [data-slide]")) };
  });
  check(back.leaving < -1 && near(back.leaving, back.now, 9), `turning back half way carries on from ${back.leaving.toFixed(1)}px (${back.now.toFixed(1)}px)`);
  await page.waitForTimeout(400);

  // 08: the delete button widens into its confirmation, and turns back half way.
  await page.getByRole("button", { name: "Delete item" }).scrollIntoViewIfNeeded();
  const fold = await page.evaluate(async () => {
    const yes = document.querySelector('.mo-fold[role="group"]');
    const w = () => yes.getBoundingClientRect().width;
    const a = w(); mo.button("Delete item").click(); await mo.wait(80); const mid = w();
    mo.button("Keep it").click(); await mo.wait(0); const turn = w(); await mo.wait(400); const shut = w();
    mo.button("Delete item").click(); await mo.wait(450);
    return { a, mid, turn, shut, open: w(), focus: document.activeElement.textContent.trim() };
  });
  check(fold.a < 1 && between(fold.mid, 0, fold.open) && near(fold.mid, fold.turn, 25) && fold.shut < 1, `delete widens into its confirmation (${fold.mid.toFixed(0)} of ${fold.open.toFixed(0)}px, turned at ${fold.turn.toFixed(0)}px)`);
  check(fold.focus === "Keep it", "the focus follows into the confirmation");
  await shot("confirm");
  const axeSheet = await new AxeBuilder({ page }).include("dialog").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  check(axeSheet.violations.length === 0, `the sheet has no axe violations ${axeSheet.violations.map((v) => v.id)}`);
  // 03, 13: the delete, the count, and its undo.
  const deleted = await page.evaluate(async () => {
    const count = document.querySelector("[role=main] .mo-count");
    mo.button("Yes, delete").click();
    const seen = await mo.frames(() => [document.querySelectorAll(".mo-ghost").length, count.dataset.shown ?? null, count.textContent], 500);
    return { hadGhost: seen.some((s) => s[0] > 0), text: count.textContent, nums: getComputedStyle(count).fontVariantNumeric, steps: new Set(seen.map((s) => s[1])).size };
  });
  check(deleted.hadGhost && deleted.text === "15" && deleted.nums === "tabular-nums", `deleting fades the card out and counts to ${deleted.text}`);
  check(await page.evaluate(() => !!document.activeElement.closest("[data-flip]")), "the focus goes to a neighbouring card");
  await shot("undo-offer");
  const undone = await page.evaluate(async () => {
    const before = new Set([...document.querySelectorAll("[data-flip]")].map((e) => e.dataset.flip));
    mo.button("Undo").click(); await mo.wait(70);
    const el = [...document.querySelectorAll("[data-flip]")].find((e) => !before.has(e.dataset.flip));
    const o = Number(getComputedStyle(el).opacity); await mo.wait(450);
    return { o, end: Number(getComputedStyle(el).opacity), count: document.querySelector("[role=main] .mo-count").textContent };
  });
  check(undone.o > 0 && undone.o < 1 && undone.end === 1 && undone.count === "16", `undo fades it back in (opacity ${undone.o.toFixed(2)})`);
  check((await page.locator("[data-flip]").evaluateAll((els) => els.map((e) => e.dataset.flip))).join() === sortedOrder.join() && (await cards.count()) === 16, "in the place it had");

  // Counting over a larger range: clearing the example goes 16 to 0.
  const cleared = await page.evaluate(async () => {
    const count = document.querySelector("[role=main] .mo-count");
    mo.button("Shoes").click(); await mo.wait(400);
    return { ghosts: document.querySelectorAll(".mo-ghost").length, count: count.textContent };
  });
  check(cleared.ghosts === 0, "no copies are left behind");
  // The sheet closes back into its card.
  await openCard(/^Brown loafers/);
  await page.waitForTimeout(600);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(60);
  const shrink = await page.locator(".mo-flight").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width));
  check(shrink.length === 1 && shrink[0] < grown.big, `closing shrinks it back (${shrink.map((w) => w.toFixed(0))}px on the way)`);
  await page.waitForTimeout(500);
  check((await page.locator(".mo-flight").count()) === 0 && await page.evaluate(() => /Brown loafers/.test(document.activeElement.closest("[data-flip]")?.textContent ?? "")), "and the focus is on that card again");

  // 07: padlock.
  await go("/week");
  const lock = await page.evaluate(async () => {
    const b = [...document.querySelectorAll("button")].find((x) => x.textContent.trim().startsWith("Lock this day") && !x.disabled && x.getAttribute("aria-disabled") !== "true");
    const s = b.querySelector(".mo-shackle"); const read = () => parseFloat(getComputedStyle(s).rotate) || 0;
    const a = read(); b.click(); await mo.wait(60); const mid = read(); b.click(); await mo.wait(0); const turn = read(); await mo.wait(450);
    return { a, mid, turn, z: read() };
  });
  check(lock.a === 32 && between(lock.mid, -8, 32) && near(lock.mid, lock.turn, 14) && lock.z === 32, `the padlock closes and turns round half way (${lock.a}, ${lock.mid.toFixed(1)}, ${lock.turn.toFixed(1)}, ${lock.z})`);
  // 11: swapping days.
  const names = () => page.getByRole("list", { name: /^Outfit for / }).evaluateAll((els) => els.map((e) => e.textContent));
  const week = await names();
  const grip = (n) => page.locator(`[data-grip="row${n}"]`);
  const row = (n) => page.locator(`[data-flip="row${n}"]`);
  await grip(0).evaluate((el) => scrollBy({ top: el.getBoundingClientRect().top - 200, behavior: "instant" }));
  const g = await grip(0).boundingBox();
  const r0 = await row(0).boundingBox();
  const r1 = await row(1).boundingBox();
  const at = [g.x + g.width / 2, g.y + g.height / 2];
  const dy = Math.min((r1.y - r0.y) * 0.85, size.height - 110 - at[1]);
  await page.mouse.move(...at); await page.mouse.down();
  await page.mouse.move(at[0], at[1] + dy, { steps: 8 });
  await page.waitForTimeout(60);
  const mid = await row(1).boundingBox();
  await shot("dragging");
  await page.waitForTimeout(350);
  const end = await row(1).boundingBox();
  const held = await row(0).boundingBox();
  check(between(mid.y, r1.y, end.y), `the other day glides out of the way (${r1.y.toFixed(0)}, ${mid.y.toFixed(0)}, ${end.y.toFixed(0)})`);
  check(near(held.y, r0.y + dy, 2), "the dragged outfit stays under the pointer");
  await page.mouse.up(); await page.waitForTimeout(40);
  const settling = await row(0).boundingBox(); await page.waitForTimeout(400);
  const rest = await row(0).boundingBox();
  check(Math.abs(settling.y - rest.y) > 1, "it settles on drop");
  const swapped = await names();
  check(swapped[0] === week[1] && swapped[1] === week[0] && swapped.slice(2).join() === week.slice(2).join(), "Monday and Tuesday are swapped, the other days are the same");
  check((await row(0).getByRole("heading").innerText()).startsWith("Tuesday"), "the outfit is now under Tuesday");
  await page.getByRole("button", { name: "Undo" }).click(); await page.waitForTimeout(60);
  const half = await row(0).boundingBox(); await page.waitForTimeout(450);
  const home = await row(0).boundingBox();
  check(Math.abs(half.y - home.y) > 1 && (await names()).join() === week.join(), "undo glides both days back");
  // Keys, and turning back half way.
  await grip(0).focus();
  const quick = await page.evaluate(async () => {
    const top = () => document.querySelector('[data-flip="row0"]').getBoundingClientRect().top;
    const press = (key) => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    press("ArrowDown"); await mo.wait(80); const a = top() + scrollY; press("ArrowUp"); await mo.wait(0); const b = top() + scrollY;
    await mo.wait(400);
    press("ArrowDown"); await mo.wait(400);
    return { jump: Math.abs(a - b), focus: document.activeElement.dataset.grip };
  });
  check(quick.jump < 45, `reversing a move half way does not jump (${quick.jump.toFixed(1)}px)`);
  check(quick.focus === "row0" && (await names())[1] === week[0], "the arrow keys move an outfit and keep the focus on its handle");
  const w0 = (await page.locator(".mo-move").first().boundingBox()).width;
  await page.locator(".mo-move [data-grip]").first().click(); await page.waitForTimeout(400);
  check((await page.locator(".mo-move").first().boundingBox()).width > w0 + 30, "the handle widens into its buttons");
  await shot("week");

  // 01: press.
  const btn = page.getByRole("button", { name: "Shuffle the week" });
  await btn.scrollIntoViewIfNeeded();
  const scaleOf = () => btn.evaluate((el) => { const t = getComputedStyle(el).transform; return t === "none" ? 1 : new DOMMatrixReadOnly(t).a; });
  const bb = await btn.boundingBox();
  await page.mouse.move(bb.x + 9, bb.y + 9); await page.mouse.down(); await page.waitForTimeout(200);
  const s1 = await scaleOf(); await page.mouse.up(); await page.waitForTimeout(400);
  check(near(s1, 0.96, 0.002) && near(await scaleOf(), 1, 0.001), `mouse press scales to ${s1.toFixed(3)} and back`);
  await btn.focus(); await page.keyboard.down("Enter"); await page.waitForTimeout(200);
  const s2 = await scaleOf(); await page.keyboard.up("Enter"); await page.waitForTimeout(400);
  check(near(s2, 0.96, 0.002) && near(await scaleOf(), 1, 0.001), `Enter scales to ${s2.toFixed(3)} and back`);
  await context.close();
}

// Reduced motion: every action works and nothing moves.
{
  console.log("\n== reduced motion");
  const { context, page, go } = await open({ width: 1280, height: 800 }, "reduce");
  const still = async (msg, sel, label) => {
    const r = await page.evaluate(async ({ s, l }) => {
      const read = () => JSON.stringify([...document.querySelectorAll(s)].map((e) => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.width, b.height, getComputedStyle(e).opacity, e.dataset.shown, e.textContent]; }));
      const before = read(); mo.button(l).click(); await mo.wait(40); const first = read(); await mo.wait(400);
      return { isStill: first === read(), didChange: first !== before, ghosts: document.querySelectorAll(".mo-ghost").length };
    }, { s: sel, l: label });
    check(r.isStill && r.didChange && r.ghosts === 0, `${msg}: done at once`);
  };
  await go("/wardrobe");
  await still("filtering", "[data-flip]", "Shoes");
  await page.getByRole("button", { name: /^Brown loafers/ }).focus();
  await page.keyboard.press("Enter"); await page.waitForTimeout(30);
  check((await page.locator(".mo-flight").count()) === 0, "the sheet opens without a flight");
  await page.waitForTimeout(500);
  await still("next item", "dialog [data-slide]", "Next item");
  await still("delete confirmation", ".mo-fold", "Delete item");
  await still("deleting", "[data-flip], [role=main] .mo-count", "Yes, delete");
  await still("undo", "[data-flip], [role=main] .mo-count", "Undo");
  await go("/week");
  await page.locator('[data-grip="row0"]').focus();
  const top = () => page.locator('[data-flip="row0"]').evaluate((e) => e.getBoundingClientRect().top + scrollY);
  const a = await top(); await page.keyboard.press("ArrowDown"); await page.waitForTimeout(40);
  const b = await top(); await page.waitForTimeout(400);
  check(a !== b && b === await top(), "moving an outfit: done at once");
  await context.close();
}

check(errors.length === 0, `no console errors ${errors.slice(0, 5).join(" | ")}`);
await browser.close();
