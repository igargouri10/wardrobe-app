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

/**
 * Downscales a photo in the browser and reads its main color. Nothing is uploaded: the result is a
 * small JPEG data URL that is stored with the item in IndexedDB.
 */
export async function processPhoto(file: File): Promise<{ dataUrl: string; color: string }> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, PHOTO_MAX / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const cw = Math.max(1, Math.round(w / 2)), ch = Math.max(1, Math.round(h / 2));
  const center = ctx.getImageData(Math.round(w / 4), Math.round(h / 4), cw, ch).data;
  return { dataUrl: canvas.toDataURL("image/jpeg", 0.8), color: dominantColor(center) };
}
