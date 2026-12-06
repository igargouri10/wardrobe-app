// Builds the sample-wardrobe cut-outs (M6d) by running the app's real on-device cut-out worker on the
// owner's 14 photos. The originals are read from <photosDir> and NEVER written anywhere: only the
// cut-outs are, re-encoded with sharp so no EXIF/XMP/ICC metadata survives.
//
// Usage: npm run build && node scripts/make-sample.mjs <photosDir> <outDir> [baseUrl]
//   env ONLY=<stem part> TAPS_JSON=<json> to experiment on one photo
//   env RESHOOT_DIR=<dir> photos there replace the same NN- photo from <photosDir>
//   env SAMPLE_PROFILE=<dir>  browser profile that caches the models (default <outDir>/.profile)
// Then copy the files you approve from <outDir> into public/sample/.
//
// Touch-ups are recorded in TAPS so a re-run gives the same files. Each tap is a fraction (0-1) of the
// whole photo, orientation applied, like the touch-up UI: positive = "include this", negative = "not this".
// outDir/before/ keeps the first automatic cut of every touched-up photo, for before/after strips.
import { build } from "esbuild";
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { chromium } from "playwright";
import sharp from "sharp";

const [photosDir, outDir, givenBase] = process.argv.slice(2);
// env RESHOOT_DIR: photos there replace the same-numbered file (same NN- prefix) in <photosDir>.
const reshootDir = process.env.RESHOOT_DIR;
if (!photosDir || !outDir) {
  console.error("Usage: node scripts/make-sample.mjs <photosDir> <outDir> [baseUrl]");
  process.exit(2);
}
const root = resolve(new URL("..", import.meta.url).pathname);
mkdirSync(join(outDir, "before"), { recursive: true });

// photo stem -> file name in public/sample
const NAMES = {
  "01-white-tee": "white-tee", "02-blue-sweater": "blue-sweater", "03-lee-jeans": "lee-jeans",
  "04-khaki-chinos": "khaki-chinos", "05-brown-sweatpants": "brown-sweatpants", "06-light-jeans": "light-jeans",
  "07-varsity-jacket": "varsity-jacket", "08-navy-quarter-zip": "navy-quarter-zip", "09-purple-tee": "purple-tee",
  "10-black-hoodie": "black-hoodie", "11-red-hoodie": "red-hoodie", "12-orange-running-shoes": "orange-running-shoes",
  "13-adidas-sneakers": "adidas-sneakers", "14-converse-high-tops": "converse-high-tops",
};

// Touch-up taps per photo: [{ x, y, positive }]. See the report for what each fixes.
const TAPS = {
  // Running shoes (reshoot): the auto cut washes out the lower shoe (sole dropped); three taps on its
  // sole and the pair's middle bring it back and add the laces.
  "12-orange-running-shoes": [
    { x: 0.30, y: 0.744, positive: true }, { x: 0.59, y: 0.78, positive: true }, { x: 0.45, y: 0.68, positive: true },
  ],
  // Adidas (reshoot): the lower shoe's pale sole came out speckled; two taps on it fill it in.
  "13-adidas-sneakers": [{ x: 0.30, y: 0.815, positive: true }, { x: 0.55, y: 0.81, positive: true }],
  // Chinos (reshoot) needs no taps. On the first photo no taps could recover the missing leg.
};

const bundled = await build({
  entryPoints: [join(root, "lib/cutout/worker.ts")],
  bundle: true, format: "esm", platform: "browser", write: false, logLevel: "error",
});
const workerJs = bundled.outputFiles[0].contents;

let server = null;
const base = givenBase ?? "http://localhost:3199";
if (!givenBase) {
  server = spawn("npx", ["next", "start", "-p", "3199"], { cwd: root, stdio: "ignore" });
  for (let i = 0; ; i++) {
    try { if ((await fetch(base)).ok) break; } catch { /* not up yet */ }
    if (i > 60) throw new Error("next start did not come up");
    await new Promise((r) => setTimeout(r, 500));
  }
}
process.on("exit", () => server?.kill());
const csp = (await fetch(base)).headers.get("content-security-policy");

const context = await chromium.launchPersistentContext(process.env.SAMPLE_PROFILE ?? join(outDir, ".profile"), { headless: true });
const page = context.pages()[0] ?? (await context.newPage());
page.on("console", (m) => m.type() === "error" && console.error("page:", m.text().slice(0, 300)));
await page.route(`${base}/__cutout-check/worker.js`, (route) =>
  route.fulfill({ contentType: "text/javascript", headers: { "content-security-policy": csp }, body: Buffer.from(workerJs) }),
);
await page.goto(`${base}/privacy`);
await page.evaluate(() => {
  const w = new Worker("/__cutout-check/worker.js", { type: "module" });
  const waiting = new Map();
  w.onmessage = (e) => { if (e.data.result) waiting.get(e.data.id)?.(e.data.result); };
  const call = (msg, transfer = []) => new Promise((res) => { waiting.set(msg.id, res); w.postMessage(msg, transfer); });
  window.__cut = async (b64, type) => {
    const blob = new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type });
    const bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
    return call({ kind: "cut", id: crypto.randomUUID(), bitmap }, [bitmap]);
  };
  window.__refine = (id, points) => call({ kind: "refine", id, points });
});

// Re-encode: sharp drops EXIF/XMP/ICC unless asked to keep them. Alpha stays lossless-ish.
async function save(dataUrl, path) {
  const png = Buffer.from(dataUrl.split(",")[1], "base64");
  const out = await sharp(png).webp({ quality: 88, alphaQuality: 100, effort: 6 }).toBuffer();
  writeFileSync(path, out);
  return out.length;
}

const isImg = (f) => /\.(jpe?g|png|webp)$/i.test(f);
const reshots = reshootDir ? readdirSync(reshootDir).filter(isImg) : [];
const skip = new Set(reshots.map((f) => f.slice(0, 2)));
const sources = [
  ...readdirSync(photosDir).filter(isImg).filter((f) => !skip.has(f.slice(0, 2))).map((f) => [f, photosDir]),
  ...reshots.map((f) => [f, reshootDir]),
].sort((a, b) => a[0].localeCompare(b[0]));
for (const [f, dir] of sources) {
  const stem = f.replace(/\.[^.]+$/, "");
  const name = NAMES[stem];
  if (!name || (process.env.ONLY && !stem.includes(process.env.ONLY))) continue;
  const ext = extname(f).toLowerCase();
  const mime = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
  let r = await page.evaluate(([b, m]) => window.__cut(b, m), [readFileSync(join(dir, f)).toString("base64"), mime]);
  if (!r.ok) { console.error(`${name}: FAILED ${r.reason}`); continue; }
  const taps = process.env.TAPS_JSON ? JSON.parse(process.env.TAPS_JSON) : TAPS[stem]; // TAPS_JSON: experiment override
  if (taps?.length) {
    await save(r.dataUrl, join(outDir, "before", `${name}.webp`));
    const id = r.id;
    r = await page.evaluate(([i, p]) => window.__refine(i, p), [id, taps]);
    if (!r.ok) { console.error(`${name}: touch-up FAILED ${r.reason}`); continue; }
  }
  const size = await save(r.dataUrl, join(outDir, `${name}.webp`));
  console.log(`${name}: ${r.guesses[0].type}, pieces ${r.pieces}, ${r.color}, ${(size / 1024).toFixed(0)} KB${taps?.length ? `, ${taps.length} taps` : ""}`);
}
await context.close();
server?.kill();
