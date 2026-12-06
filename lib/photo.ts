import { COLORS } from "./model";

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const PALETTE = COLORS.map((c) => ({ value: c.value, rgb: rgb(c.hex) }));

/** Closest named color, by "redmean" distance (a cheap perceptual weighting of RGB). */
export function nearestColor(r: number, g: number, b: number): string {
  let best = PALETTE[0].value, bestD = Infinity;
  for (const c of PALETTE) {
    const [R, G, B] = c.rgb;
    const rm = (r + R) / 2;
    const d = (2 + rm / 256) * (r - R) ** 2 + 4 * (g - G) ** 2 + (2 + (255 - rm) / 256) * (b - B) ** 2;
    if (d < bestD) { bestD = d; best = c.value; }
  }
  return best;
}

/**
 * Main color of an RGBA pixel block (the center of the photo): each opaque pixel votes for its
 * nearest named color. Near-white pixels only count if most of the block is white, so a white
 * studio background does not win over the garment.
 */
export function dominantColor(px: Uint8ClampedArray): string {
  const votes = new Map<string, number>();
  let n = 0;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 128) continue;
    const c = nearestColor(px[i], px[i + 1], px[i + 2]);
    votes.set(c, (votes.get(c) ?? 0) + 1);
    n++;
  }
  if (!n) return "grey";
  const white = votes.get("white") ?? 0;
  if (white / n < 0.6) votes.delete("white");
  return [...votes.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

export const PHOTO_MAX = 640; // longest side in px after downscaling
export const PHOTO_MAX_BYTES = 15 * 1024 * 1024; // what we accept before downscaling

type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;
type AnyContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Decodes a photo with EXIF orientation applied. Throws if the browser can't decode it (e.g. HEIC). */
export function decodePhoto(file: Blob): Promise<ImageBitmap> {
  return createImageBitmap(file, { imageOrientation: "from-image" });
}

/**
 * Draws an image onto a canvas no larger than `max` px on its longest side. Uses a DOM canvas on
 * the page and an OffscreenCanvas in a Web Worker.
 */
export function downscale(
  img: ImageBitmap,
  max = PHOTO_MAX,
): { canvas: AnyCanvas; ctx: AnyContext; w: number; h: number } {
  const scale = Math.min(1, max / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale)), h = Math.max(1, Math.round(img.height * scale));
  let canvas: AnyCanvas;
  if (typeof document !== "undefined") {
    canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
  } else {
    canvas = new OffscreenCanvas(w, h);
  }
  const ctx = canvas.getContext("2d", { willReadFrequently: true }) as AnyContext;
  ctx.drawImage(img, 0, 0, w, h);
  return { canvas, ctx, w, h };
}

/** A canvas as a data URL, on the page or in a worker. */
export async function canvasToDataUrl(canvas: AnyCanvas, type: string, quality: number): Promise<string> {
  if ("toDataURL" in canvas) return canvas.toDataURL(type, quality);
  return blobToDataUrl(await canvas.convertToBlob({ type, quality }));
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/**
 * Downscales a photo in the browser and reads its main color. Nothing is uploaded: the result is a
 * small JPEG data URL that is stored with the item in IndexedDB.
 */
export async function processPhoto(file: File): Promise<{ dataUrl: string; color: string }> {
  const bmp = await decodePhoto(file);
  const { canvas, ctx, w, h } = downscale(bmp);
  bmp.close();
  const cw = Math.max(1, Math.round(w / 2)), ch = Math.max(1, Math.round(h / 2));
  const center = ctx.getImageData(Math.round(w / 4), Math.round(h / 4), cw, ch).data;
  return { dataUrl: await canvasToDataUrl(canvas, "image/jpeg", 0.8), color: dominantColor(center) };
}
