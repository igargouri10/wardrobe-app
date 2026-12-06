// Copies the ONNX Runtime WASM files that Transformers.js needs into public/ort/, so the cut-out
// worker loads them from our own origin (env.backends.onnx.wasm.wasmPaths = "/ort/") instead of a CDN.
// Runs before `next dev` and `next build`. Safe to re-run: it overwrites files that are already there.
//
// Transformers.js 4 no longer ships the .wasm files in its own dist/, so they come from the
// onnxruntime-web copy that Transformers.js itself resolves. Only the files the WebGPU bundle loads
// (the "asyncify" build) are copied; the other variants would add ~60 MB to the deploy for nothing.
import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const root = join(dirname(new URL(import.meta.url).pathname), "..");
const out = join(root, "public", "ort");
const require = createRequire(join(root, "node_modules/@huggingface/transformers/package.json"));
// The package entry lives in onnxruntime-web/dist/, next to the .wasm files.
const ortDist = dirname(require.resolve("onnxruntime-web"));
const tfDist = join(root, "node_modules/@huggingface/transformers/dist");

const wanted = (f) => /^ort-wasm-simd-threaded\.asyncify\.(wasm|mjs)$/.test(f);
mkdirSync(out, { recursive: true });
let n = 0;
for (const dir of [ortDist, tfDist]) {
  if (!existsSync(dir)) continue;
  for (const f of readdirSync(dir).filter(wanted)) {
    copyFileSync(join(dir, f), join(out, f));
    n++;
  }
}
if (!existsSync(join(out, "ort-wasm-simd-threaded.asyncify.wasm"))) {
  console.error("copy-ort: ort-wasm-simd-threaded.asyncify.wasm not found in", ortDist);
  process.exit(1);
}
console.log(`copy-ort: ${n} file(s) -> public/ort/`);
