import { AutoProcessor, RawImage, SamModel, env, pipeline } from "@huggingface/transformers";
import { dominantColor, blobToDataUrl, canvasToDataUrl, downscale } from "../photo";
import type { CutoutResult, Guess, Stage, TouchPoint, WorkerReply, WorkerRequest } from "./client";
import {
  backgroundColor, chooseProposal, combine, cropBox, garmentPixels, keepLargePieces, pickMask, pickPoints, pickPrompts,
  touchUpPrompts, type Point,
} from "./mask";
import { MODELS, clipLabels } from "./models";

// Web Worker: background removal (ormbg) -> prompt points -> SlimSAM -> mask cleanup -> WebP -> CLIP.
// Follows spec §5.2. Models download from huggingface.co once and stay in the browser Cache API;
// the ONNX Runtime WASM files are self-hosted under /ort/ (scripts/copy-ort.mjs).

type Scope = {
  postMessage(msg: WorkerReply): void;
  onmessage: ((e: MessageEvent<WorkerRequest>) => void) | null;
};
const scope = self as unknown as Scope;

env.allowLocalModels = false;
env.backends.onnx.wasm!.wasmPaths = "/ort/";

const MAX_WEBP_BYTES = 600_000; // binary; the item schema allows 800,000 base64 chars
const CACHE_SIZE = 8; // photos whose embeddings are kept for touch-up
// Lighting-tolerant color distance beyond which a pixel differs from the background (ruling R8).
// Measured on the 14 test photos: 20-25 keeps the bed out; 30+ loses white shoe uppers on wood.
const BG_DISTANCE = 25;

type Device = "webgpu" | "wasm";
/* eslint-disable @typescript-eslint/no-explicit-any -- Transformers.js pipeline/model types are too loose to be useful here. */
type Models = { background: any; sam: any; processor: any; clip: any };
/* eslint-enable @typescript-eslint/no-explicit-any */

let device: Device | null = null;
let forced: Device | null = null;
let models: Promise<Models> | null = null;

/** WebGPU only when the browser hands out an adapter; ORT can't fall back once its WebGPU init fails. */
async function pickDevice(): Promise<Device> {
  if (forced) return forced;
  try {
    const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
    if (gpu && (await gpu.requestAdapter())) return "webgpu";
  } catch {
    // no WebGPU
  }
  return "wasm";
}

function load(on: Device): Promise<Models> {
  const opt = (m: { revision: string; dtype: string }) => ({ revision: m.revision, dtype: m.dtype, device: on }) as never;
  return Promise.all([
    pipeline("background-removal", MODELS.background.id, opt(MODELS.background)),
    SamModel.from_pretrained(MODELS.sam.id, opt(MODELS.sam)),
    AutoProcessor.from_pretrained(MODELS.sam.id, { revision: MODELS.sam.revision }),
    pipeline("zero-shot-image-classification", MODELS.clip.id, opt(MODELS.clip)),
  ]).then(([background, sam, processor, clip]) => ({ background, sam, processor, clip }));
}

async function getModels(): Promise<Models> {
  device ??= await pickDevice();
  models ??= load(device).catch((err) => {
    models = null;
    throw err;
  });
  return models;
}

/** Thrown when WebGPU broke ONNX Runtime for this worker; the client restarts it on WASM. */
class RestartOnWasm extends Error {}

/**
 * Runs `fn` with the models. If WebGPU fails (load or run), tries WASM in this worker; if ORT is
 * left unusable, asks the client for a fresh worker forced to WASM.
 */
async function withModels<T>(fn: (m: Models) => Promise<T>): Promise<T> {
  try {
    return await fn(await getModels());
  } catch (err) {
    if (device !== "webgpu") throw err;
    console.warn("cutout: WebGPU failed, falling back to WASM", err);
    device = "wasm";
    models = null;
    try {
      return await fn(await getModels());
    } catch {
      throw new RestartOnWasm();
    }
  }
}

type Entry = {
  w: number;
  h: number;
  rgba: Uint8ClampedArray;
  raw: RawImage;
  alpha: Uint8Array;
  auto: { points: Point[]; labels: (0 | 1)[]; guided: boolean };
  bg: [number, number, number];
  /** Garment/background-like classes when color guided the first cut, else null. */
  cls: Uint8Array | null;
  /** The point set whose proposal the user saw; touch-ups start from it. */
  base: { points: Point[]; labels: (0 | 1)[] };
  embeddings: Record<string, unknown> | null;
  guesses: Guess[];
};
const cache = new Map<string, Entry>();

function remember(id: string, e: Entry): void {
  cache.delete(id);
  cache.set(id, e);
  while (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value as string);
}

/** The downscaled photo as a plain JPEG, for "Use the whole photo". */
function fallbackFor(rgba: Uint8ClampedArray, w: number, h: number): Promise<string> {
  const c = new OffscreenCanvas(w, h);
  (c.getContext("2d") as OffscreenCanvasRenderingContext2D).putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0);
  return canvasToDataUrl(c, "image/jpeg", 0.8);
}

function toRgb(rgba: Uint8ClampedArray, w: number, h: number): RawImage {
  const rgb = new Uint8ClampedArray(w * h * 3);
  for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) {
    rgb[j] = rgba[i]; rgb[j + 1] = rgba[i + 1]; rgb[j + 2] = rgba[i + 2];
  }
  return new RawImage(rgb, w, h, 3);
}

/** Alpha channel of ormbg's output, resized to w x h if needed. */
async function alphaOf(out: unknown, w: number, h: number): Promise<Uint8Array> {
  let img = (Array.isArray(out) ? out[0] : out) as RawImage;
  if (img.width !== w || img.height !== h) img = await img.resize(w, h);
  const ch = img.channels;
  const a = new Uint8Array(w * h);
  if (ch === 1) a.set(img.data as Uint8ClampedArray);
  else for (let i = 0; i < w * h; i++) a[i] = img.data[i * ch + ch - 1];
  return a;
}

/** SlimSAM's three mask proposals (1 = garment) for the given points, and the index of the best IoU. */
async function samMasks(m: Models, e: Entry, points: Point[], labels: number[]): Promise<{ masks: Uint8Array[]; best: number; scores: number[] }> {
  const inputs = await m.processor(e.raw, { input_points: [[points]], input_labels: [[labels]] });
  e.embeddings ??= await m.sam.get_image_embeddings(inputs);
  const out = await m.sam({ ...inputs, ...e.embeddings });
  const masks = await m.processor.post_process_masks(out.pred_masks, inputs.original_sizes, inputs.reshaped_input_sizes);
  const scores = out.iou_scores.data as Float32Array;
  let best = 0;
  for (let k = 1; k < scores.length; k++) if (scores[k] > scores[best]) best = k;
  const plane = e.w * e.h;
  const data = masks[0].data as Uint8Array;
  const out3: Uint8Array[] = [];
  for (let k = 0; k < scores.length; k++) {
    const mask = new Uint8Array(plane);
    for (let i = 0; i < plane; i++) mask[i] = data[k * plane + i] ? 1 : 0;
    out3.push(mask);
  }
  return { masks: out3, best, scores: Array.from(scores) };
}

/** Best-IoU SlimSAM mask for the given points. */
async function samMask(m: Models, e: Entry, points: Point[], labels: number[]): Promise<Uint8Array> {
  const { masks, best } = await samMasks(m, e, points, labels);
  return masks[best];
}

/**
 * First cut (ruling R8). When color separates garment from background, SAM runs twice (the
 * color-guided points and the alpha-only points; the image embeddings are shared, so the second run
 * is cheap) and the proposal that keeps the most garment-like and fewest bed/floor-like pixels wins.
 * Negative points are not used: on the test photos they made SAM keep more of the bed, not less.
 */
async function autoMask(m: Models, e: Entry): Promise<Uint8Array | null> {
  if (!e.auto.points.length) return null;
  if (!e.auto.guided) return samMask(m, e, e.auto.points, e.auto.labels);
  const guided = await samMasks(m, e, e.auto.points, e.auto.labels);
  const plain = pickPoints(e.alpha, e.w, e.h);
  const alt = await samMasks(m, e, plain, plain.map(() => 1));
  const all = [...guided.masks, ...alt.masks];
  e.cls = garmentPixels(e.alpha, e.rgba, e.w, e.h, e.bg, BG_DISTANCE);
  const k = pickMask(all, e.alpha, e.cls);
  // Remember which point set won, so a touch-up edits this cut rather than a different one.
  if (k >= guided.masks.length) e.base = { points: plain, labels: plain.map(() => 1 as const) };
  return all[k];
}

/** Cropped WebP with alpha, quality stepped down from 0.85 until it fits. */
async function encode(e: Entry, mask: Uint8Array, box: { x: number; y: number; w: number; h: number }): Promise<string> {
  const px = new Uint8ClampedArray(box.w * box.h * 4);
  for (let y = 0; y < box.h; y++) {
    for (let x = 0; x < box.w; x++) {
      const s = (y + box.y) * e.w + (x + box.x);
      const d = (y * box.w + x) * 4;
      px[d] = e.rgba[s * 4]; px[d + 1] = e.rgba[s * 4 + 1]; px[d + 2] = e.rgba[s * 4 + 2];
      px[d + 3] = mask[s] ? 255 : 0;
    }
  }
  const c = new OffscreenCanvas(box.w, box.h);
  (c.getContext("2d") as OffscreenCanvasRenderingContext2D).putImageData(new ImageData(px, box.w, box.h), 0, 0);
  let blob: Blob | null = null;
  for (let q = 0.85; q > 0.04; q -= 0.1) {
    blob = await c.convertToBlob({ type: "image/webp", quality: q });
    if (blob.type !== "image/webp" || blob.size <= MAX_WEBP_BYTES) break;
  }
  // Browsers without a WebP encoder (Safari) return PNG: flatten on white and store a JPEG instead.
  if (!blob || blob.type !== "image/webp") {
    const flat = new OffscreenCanvas(box.w, box.h);
    const fctx = flat.getContext("2d") as OffscreenCanvasRenderingContext2D;
    fctx.fillStyle = "#fff";
    fctx.fillRect(0, 0, box.w, box.h);
    fctx.drawImage(c, 0, 0);
    return canvasToDataUrl(flat, "image/jpeg", 0.85);
  }
  return blobToDataUrl(blob);
}

/** Mask -> cleanup -> crop -> encode -> color. Shared by the first cut and touch-ups. */
async function finish(id: string, e: Entry, sam: Uint8Array): Promise<CutoutResult> {
  const { mask, pieces } = keepLargePieces(combine(sam, e.alpha), e.w, e.h);
  const box = cropBox(mask, e.w, e.h);
  if (!box) return { ok: false, id, reason: "no-garment", fallbackDataUrl: await fallbackFor(e.rgba, e.w, e.h) };
  const dataUrl = await encode(e, mask, box);
  const masked = new Uint8ClampedArray(e.rgba);
  for (let i = 0; i < mask.length; i++) masked[i * 4 + 3] = mask[i] ? 255 : 0;
  return { ok: true, id, dataUrl, guesses: e.guesses, color: dominantColor(masked), pieces };
}

/** CLIP zero-shot over every clothing type; top 3. Runs on the whole photo, as in the test. */
async function name(m: Models, raw: RawImage): Promise<Guess[]> {
  const labels = clipLabels();
  // "{}" sends each prompt as written (the default template would prepend "This is a photo of").
  const scored = (await m.clip(raw, labels.map((l) => l.prompt), { top_k: 3, hypothesis_template: "{}" })) as { label: string; score: number }[];
  return scored.slice(0, 3).map((s) => ({ type: labels.find((l) => l.prompt === s.label)!.type, score: s.score }));
}

async function cut(id: string, bitmap: ImageBitmap, stage: (s: Stage) => void): Promise<CutoutResult | "restart"> {
  const { ctx, w, h } = downscale(bitmap);
  bitmap.close();
  const rgba = ctx.getImageData(0, 0, w, h).data;
  try {
    stage("loading-models");
    await getModels().catch(() => undefined); // a WebGPU load failure is retried on WASM below
    stage("cutting");
    return await withModels(async (m) => {
      const raw = toRgb(rgba, w, h);
      const alpha = await alphaOf(await m.background(raw), w, h);
      const bg = backgroundColor(rgba, w, h);
      const auto = pickPrompts(alpha, rgba, w, h, bg, BG_DISTANCE, 0);
      const e: Entry = { w, h, rgba, raw, alpha, auto, bg, cls: null, base: auto, embeddings: null, guesses: [] };
      const sam = await autoMask(m, e);
      stage("naming");
      e.guesses = await name(m, raw); // also for "no-garment", so a touch-up result has guesses
      remember(id, e);
      if (!sam) return { ok: false, id, reason: "no-garment", fallbackDataUrl: await fallbackFor(rgba, w, h) } as CutoutResult;
      return finish(id, e, sam);
    });
  } catch (err) {
    if (err instanceof RestartOnWasm) return "restart";
    console.error("cutout: model failed", err);
    return { ok: false, id, reason: "model-failed", fallbackDataUrl: await fallbackFor(rgba, w, h) };
  }
}

async function touchUp(id: string, taps: TouchPoint[], bitmap: ImageBitmap | undefined, stage: (s: Stage) => void): Promise<CutoutResult | "restart" | "miss"> {
  let found = cache.get(id);
  if (found) bitmap?.close();
  else {
    // Evicted (or this worker is new): redo the same cut from the re-sent photo, then apply the taps to it.
    if (!bitmap) return "miss";
    const first = await cut(id, bitmap, stage);
    if (first === "restart") return first;
    found = cache.get(id);
    if (!found) return first; // the cut failed before it could be remembered
  }
  const e: Entry = found;
  remember(id, e);
  try {
    return await withModels(async (m) => {
      const { points, labels } = touchUpPrompts(e.base, taps, e.w, e.h);
      if (!points.length) return { ok: false, id, reason: "no-garment", fallbackDataUrl: await fallbackFor(e.rgba, e.w, e.h) } as CutoutResult;
      const tapPoints = points.slice(e.base.points.length);
      const pos = tapPoints.filter((_, j) => taps[j].positive);
      const neg = tapPoints.filter((_, j) => !taps[j].positive);
      const { masks, scores } = await samMasks(m, e, points, labels);
      return finish(id, e, masks[chooseProposal(masks, scores, e.alpha, e.cls, pos, neg, e.w)]);
    });
  } catch (err) {
    if (err instanceof RestartOnWasm) return "restart";
    console.error("cutout: touch-up failed", err);
    return { ok: false, id, reason: "model-failed", fallbackDataUrl: await fallbackFor(e.rgba, e.w, e.h) };
  }
}

// One photo at a time: the models are large and share one ONNX session queue anyway.
let queue: Promise<unknown> = Promise.resolve();
scope.onmessage = (ev) => {
  const req = ev.data;
  if (req.kind === "config") {
    forced = req.device;
    return;
  }
  const stage = (s: Stage) => scope.postMessage({ id: req.id, stage: s });
  queue = queue
    .then(async () => {
      const result = req.kind === "cut" ? await cut(req.id, req.bitmap, stage) : await touchUp(req.id, req.points, req.bitmap, stage);
      scope.postMessage(result === "restart" ? { id: req.id, restart: true } : result === "miss" ? { id: req.id, miss: true } : { id: req.id, result });
    })
    .catch((err) => {
      // Never leave the caller waiting, and keep the queue usable for the next photo.
      console.error("cutout: unexpected error", err);
      scope.postMessage({ id: req.id, result: { ok: false, id: req.id, reason: "model-failed" } });
    });
};
