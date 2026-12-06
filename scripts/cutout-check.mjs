// Local accuracy check for the on-device cut-out (M6a). Not run in CI: the first run downloads the
// models (~300 MB) into a browser profile under <outDir>/.profile, later runs reuse it.
//
// Usage: npm run build && node scripts/cutout-check.mjs <photosDir> <outDir> [baseUrl]
//
// It starts `next start` (unless baseUrl is given), bundles lib/cutout/worker.ts with esbuild and
// serves it from the app's own origin with the app's real CSP, so the worker runs exactly as in the
// app: models from huggingface.co, ONNX Runtime WASM from /ort/. Each photo is decoded and sent to
// the worker; the cut-out is saved as <outDir>/<photo>.webp and the top CLIP guess and piece count
// are printed. Photos from the M6 test set are scored against the expected type.
import { build } from "esbuild";
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { chromium } from "playwright";

const [photosDir, outDir, givenBase] = process.argv.slice(2);
if (!photosDir || !outDir) {
  console.error("Usage: node scripts/cutout-check.mjs <photosDir> <outDir> [baseUrl]");
  process.exit(2);
}
const root = resolve(new URL("..", import.meta.url).pathname);
mkdirSync(outDir, { recursive: true });

// Expected type for the M6 test photos (~/Desktop/wardrobe-spike-photos).
const EXPECTED = {
  "01-white-tee": "t-shirt", "02-blue-sweater": "sweater", "03-lee-jeans": "jeans", "04-khaki-chinos": "chinos",
  "05-brown-sweatpants": "sweatpants", "06-light-jeans": "jeans", "07-varsity-jacket": "jacket",
  "08-navy-quarter-zip": "quarter-zip", "09-purple-tee": "t-shirt", "10-black-hoodie": "hoodie",
  "11-red-hoodie": "hoodie", "12-orange-running-shoes": "running-shoes", "13-adidas-sneakers": "sneakers",
  "14-converse-high-tops": "high-top-sneakers",
};
// Category per type, read from lib/model.ts so the "right group" check can't drift.
const CATEGORY = Object.fromEntries(
  [...readFileSync(join(root, "lib/model.ts"), "utf8").matchAll(/value: "([^"]+)", label: "[^"]+", category: "([^"]+)"/g)].map((m) => [m[1], m[2]]),
);

// 1. Bundle the worker.
const bundled = await build({
  entryPoints: [join(root, "lib/cutout/worker.ts")],
  bundle: true, format: "esm", platform: "browser", write: false, logLevel: "error",
});
const workerJs = bundled.outputFiles[0].contents;

// 2. Start the app.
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

// 3. Drive the worker in Chromium (WASM, as on most phones; a profile dir keeps the model cache).
const context = await chromium.launchPersistentContext(join(outDir, ".profile"), { headless: true });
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
  // The CSP blocks fetch() of data: URLs, so decode the base64 by hand.
  window.__cut = async (b64, type) => {
    const blob = new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type });
    const bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
    const id = crypto.randomUUID();
    return new Promise((res) => { waiting.set(id, res); w.postMessage({ kind: "cut", id, bitmap }, [bitmap]); });
  };
});

const files = readdirSync(photosDir).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).sort();
const rows = [];
let exact = 0, group = 0, scored = 0;
for (const f of files) {
  const ext = extname(f).toLowerCase();
  const mime = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
  const b64 = readFileSync(join(photosDir, f)).toString("base64");
  const t = Date.now();
  const r = await page.evaluate(([b, m]) => window.__cut(b, m), [b64, mime]);
  const ms = Date.now() - t;
  const stem = f.replace(/\.[^.]+$/, "");
  const url = r.ok ? r.dataUrl : r.fallbackDataUrl;
  if (url) writeFileSync(join(outDir, `${stem}.${url.startsWith("data:image/webp") ? "webp" : "jpg"}`), Buffer.from(url.split(",")[1], "base64"));
  const top = r.ok ? r.guesses[0].type : `(${r.reason})`;
  const want = EXPECTED[stem];
  let mark = "";
  if (want) {
    scored++;
    if (top === want) exact++;
    if (r.ok && CATEGORY[top] === CATEGORY[want]) group++;
    mark = top === want ? "exact" : r.ok && CATEGORY[top] === CATEGORY[want] ? `group (want ${want})` : `WRONG (want ${want})`;
  }
  const guesses = r.ok ? r.guesses.map((g) => `${g.type} ${(g.score * 100).toFixed(0)}%`).join(", ") : "";
  rows.push({ file: f, top, pieces: r.ok ? r.pieces : 0, color: r.ok ? r.color : "", ms, guesses, mark });
  console.log(`${f}: ${top}, pieces ${r.ok ? r.pieces : 0}, ${r.ok ? r.color : ""}, ${ms} ms  [${guesses}] ${mark}`);
}
if (scored) console.log(`\nexact type ${exact}/${scored}, right group ${group}/${scored}`);
writeFileSync(join(outDir, "report.json"), JSON.stringify({ rows, exact, group, scored }, null, 2));

await context.close();
server?.kill();
