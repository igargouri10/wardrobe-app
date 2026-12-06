import { PHOTO_MAX_BYTES, decodePhoto, processPhoto } from "../photo";
import { MODELS } from "./models";

// Main-thread API for the on-device cut-out (spec §5). The heavy work runs in ./worker.ts.

export type Guess = { type: string; score: number };
export type Stage = "loading-models" | "cutting" | "naming";
export type FailReason = "no-garment" | "too-small" | "too-large" | "unsupported" | "model-failed";
/** `id` names the photo for `refine`; the worker keeps the last 8 photos. */
export type CutoutResult =
  | { ok: true; id: string; dataUrl: string; guesses: Guess[]; color: string; pieces: number }
  | { ok: false; id?: string; reason: FailReason; fallbackDataUrl?: string };
/** A touch-up tap. x and y are fractions (0-1) of the whole photo, orientation applied. */
export type TouchPoint = { x: number; y: number; positive: boolean };

export type WorkerRequest =
  | { kind: "cut"; id: string; bitmap: ImageBitmap }
  /** `bitmap` is sent only after a cache miss: the worker redoes the cut from it, then applies the taps. */
  | { kind: "refine"; id: string; points: TouchPoint[]; bitmap?: ImageBitmap }
  | { kind: "config"; id: string; device: "wasm" };
/** `restart`: WebGPU left ONNX Runtime unusable in that worker; start a new one on WASM. */
export type WorkerReply =
  | { id: string; stage: Stage }
  | { id: string; result: CutoutResult }
  | { id: string; restart: true }
  /** `refine` for a photo the worker no longer holds (evicted, or the worker was restarted). */
  | { id: string; miss: true };

/** Smallest long side worth cutting out, in px. */
export const MIN_SIDE = 160;

/** Checks a photo before any model runs. */
export function checkImage(w: number, h: number, bytes: number): null | "too-small" | "too-large" {
  if (bytes > PHOTO_MAX_BYTES) return "too-large";
  if (Math.max(w, h) < MIN_SIDE) return "too-small";
  return null;
}

const MOCK = process.env.NEXT_PUBLIC_CUTOUT_MOCK === "1";

type Pending = { resolve: (r: CutoutResult | "restart" | "miss") => void; onStage?: (s: Stage) => void };
let worker: Worker | null = null;
let wasmOnly = false;
const pending = new Map<string, Pending>();
const mockResults = new Map<string, CutoutResult>();

function stopWorker(): void {
  worker?.terminate();
  worker = null;
}

function getWorker(): Worker {
  if (worker) return worker;
  const w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  w.onmessage = (e: MessageEvent<WorkerReply>) => {
    const msg = e.data;
    const p = pending.get(msg.id);
    if (!p) return;
    if ("stage" in msg) {
      p.onStage?.(msg.stage);
      return;
    }
    pending.delete(msg.id);
    p.resolve("restart" in msg ? "restart" : "miss" in msg ? "miss" : msg.result);
  };
  // A worker that can't start (CSP, no module workers, crash) fails every open request.
  w.onerror = () => {
    for (const [id, p] of pending) p.resolve({ ok: false, id, reason: "model-failed" });
    pending.clear();
    stopWorker();
  };
  if (wasmOnly) w.postMessage({ kind: "config", id: "", device: "wasm" } satisfies WorkerRequest);
  worker = w;
  return w;
}

type Sent = CutoutResult | "restart" | "miss";

/** Never rejects: a synchronous failure (no Worker, DataCloneError) comes back as model-failed. */
function send(req: WorkerRequest, onStage?: (s: Stage) => void): Promise<Sent> {
  return new Promise((resolve) => {
    pending.set(req.id, { resolve, onStage });
    try {
      const transfer = req.kind === "cut" ? [req.bitmap] : req.kind === "refine" && req.bitmap ? [req.bitmap] : [];
      getWorker().postMessage(req, transfer);
    } catch {
      pending.delete(req.id);
      resolve({ ok: false, id: req.id, reason: "model-failed" });
    }
  });
}

/** Called when a worker reports WebGPU broke it: later work runs in a fresh WASM-only worker. */
function restartOnWasm(): void {
  wasmOnly = true;
  // Other photos queued in the old worker would be lost; fail them so the caller can retry.
  for (const [id, p] of pending) p.resolve({ ok: false, id, reason: "model-failed" });
  pending.clear();
  stopWorker();
}

async function mockCut(file: File): Promise<CutoutResult> {
  const { dataUrl, color } = await processPhoto(file);
  const result: CutoutResult = { ok: true, id: crypto.randomUUID(), dataUrl, guesses: [{ type: "t-shirt", score: 0.9 }], color, pieces: 1 };
  mockResults.set(result.id, result);
  return result;
}

/** Cuts the garment out of a photo, on this device. Never rejects: failures come back as `ok: false`. */
export async function cutOut(file: File, onStage?: (s: Stage) => void): Promise<CutoutResult> {
  // Size first, so a huge file is never decoded.
  if (checkImage(Infinity, Infinity, file.size)) return { ok: false, reason: "too-large" };
  let bitmap: ImageBitmap;
  try {
    bitmap = await decodePhoto(file);
  } catch {
    return { ok: false, reason: "unsupported" };
  }
  const bad = checkImage(bitmap.width, bitmap.height, file.size);
  if (bad) {
    bitmap.close();
    return { ok: false, reason: bad };
  }
  if (MOCK) {
    bitmap.close();
    return mockCut(file);
  }
  const id = crypto.randomUUID();
  const first = await send({ kind: "cut", id, bitmap }, onStage);
  if (first !== "restart" && first !== "miss") return first;
  restartOnWasm();
  let again: Sent;
  try {
    again = await send({ kind: "cut", id, bitmap: await decodePhoto(file) }, onStage);
  } catch {
    return { ok: false, id, reason: "model-failed" };
  }
  return again === "restart" || again === "miss" ? { ok: false, id, reason: "model-failed" } : again;
}

/**
 * Re-runs the cut-out of a photo with extra taps, reusing its cached embeddings. When the worker no
 * longer holds the photo (it keeps only the last 8, and a WebGPU restart empties it), the file is
 * decoded and sent again: the worker redoes the same cut, then applies the taps to it.
 */
export async function refine(id: string, points: TouchPoint[], file?: File): Promise<CutoutResult> {
  if (MOCK) return mockResults.get(id) ?? { ok: false, id, reason: "model-failed" };
  const failed: CutoutResult = { ok: false, id, reason: "model-failed" };
  const r = await send({ kind: "refine", id, points });
  if (r !== "restart" && r !== "miss") return r;
  if (r === "restart") restartOnWasm(); // the new worker has no embeddings for this photo
  if (!file) return failed;
  let again: Sent;
  try {
    again = await send({ kind: "refine", id, points, bitmap: await decodePhoto(file) });
  } catch {
    return failed;
  }
  if (again === "restart") restartOnWasm();
  return again === "restart" || again === "miss" ? failed : again;
}

/** True when all three models are already in the browser cache (no download needed). */
export async function modelsCached(): Promise<boolean> {
  if (MOCK) return true;
  if (typeof caches === "undefined") return false;
  try {
    if (!(await caches.has("transformers-cache"))) return false;
    const urls = (await (await caches.open("transformers-cache")).keys()).map((r) => r.url);
    return Object.values(MODELS).every((m) =>
      urls.some((u) => u.includes(`/${m.id}/resolve/${m.revision}/`) && u.endsWith(".onnx")),
    );
  } catch {
    return false;
  }
}
