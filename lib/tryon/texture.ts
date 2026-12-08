import { dominantColor } from "../photo";
import type { Item } from "../model";

/**
 * Fits a photo inside a panel, keeping aspect ratio and centring it.
 * Convention: three.js `Texture.repeat` / `offset` on a 0..1 panel UV: uv' = uv * repeat + offset.
 * The photo covers uv' in [0, 1]; outside that the texture must clamp to transparent
 * (ClampToEdge with a transparent edge) so the letterbox shows the base material.
 */
export function frontFit(
  photoW: number, photoH: number, panelW: number, panelH: number,
): { repeat: [number, number]; offset: [number, number] } {
  const photo = photoW / photoH, panel = panelW / panelH;
  if (photo < panel) { // photo narrower than panel: pillarbox on u
    const r = panel / photo;
    return { repeat: [r, 1], offset: [(1 - r) / 2, 0] };
  }
  const r = photo / panel; // photo wider than panel: letterbox on v
  return { repeat: [1, r], offset: [0, (1 - r) / 2] };
}

export const MAX_STRETCH = 1.3;

/**
 * Like `frontFit`, but first stretches the photo on one axis, by up to `maxStretch`, to close the aspect
 * gap with the panel; only what is left after that is letterboxed (contain). Same repeat/offset convention.
 */
export function stretchFit(
  photoW: number, photoH: number, panelW: number, panelH: number, maxStretch = MAX_STRETCH,
): { repeat: [number, number]; offset: [number, number] } {
  const need = panelW / panelH / (photoW / photoH); // horizontal stretch that would match the panel
  if (need <= maxStretch && need >= 1 / maxStretch) return { repeat: [1, 1], offset: [0, 0] };
  const s = Math.min(maxStretch, Math.max(1 / maxStretch, need));
  return frontFit(photoW * s, photoH, panelW, panelH);
}

const OPAQUE = 128;

/** Bounding box of the pixels with alpha >= 128 in an RGBA array, or null when there are none. */
export function alphaBounds(px: Uint8ClampedArray, w: number, h: number): { x: number; y: number; w: number; h: number } | null {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (px[(y * w + x) * 4 + 3] < OPAQUE) continue;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/**
 * A square fabric swatch in an RGBA image (a cropped cut-out): about 25% of the short side, at the centre,
 * or moved to the nearest spot with no transparent pixels. If no such spot exists the square shrinks
 * (down to 10%); failing that, the spot with the most opaque pixels is used.
 */
export function swatchRect(px: Uint8ClampedArray, w: number, h: number): { x: number; y: number; size: number } {
  let fallback: { x: number; y: number; size: number; frac: number } | null = null;
  for (const share of [0.25, 0.2, 0.15, 0.1]) {
    const r = bestSquare(px, w, h, Math.max(1, Math.round(Math.min(w, h) * share)));
    if (r.frac === 1) return { x: r.x, y: r.y, size: r.size };
    if (!fallback || r.frac > fallback.frac) fallback = r;
  }
  return { x: fallback!.x, y: fallback!.y, size: fallback!.size };
}

/** The most opaque size×size square, nearest the centre on ties, on a quarter-size grid through the centre. */
function bestSquare(px: Uint8ClampedArray, w: number, h: number, size: number) {
  const cx = Math.floor((w - size) / 2), cy = Math.floor((h - size) / 2);
  const step = Math.max(1, Math.floor(size / 4));
  const opaque = (x0: number, y0: number) => {
    let n = 0;
    for (let y = y0; y < y0 + size; y++) for (let x = x0; x < x0 + size; x++) if (px[(y * w + x) * 4 + 3] >= OPAQUE) n++;
    return n;
  };
  const along = (c: number, max: number) => {
    const out: number[] = [];
    for (let v = c % step; v <= max; v += step) out.push(v);
    return out;
  };
  let best = { x: cx, y: cy, score: -1, dist: Infinity };
  for (const y of along(cy, h - size)) for (const x of along(cx, w - size)) {
    const dist = (x - cx) ** 2 + (y - cy) ** 2;
    if (best.score === size * size && dist >= best.dist) continue;
    const score = opaque(x, y);
    if (score > best.score || (score === best.score && dist < best.dist)) best = { x, y, score, dist };
  }
  return { x: best.x, y: best.y, size, frac: best.score / (size * size) };
}

/** A photo can be projected onto the garment only when it is a cut-out (uploads have backgrounds). Sample paths are cut-outs. */
export function canProject(item: Item): boolean {
  return !!item.photo && item.photoSource !== "upload";
}

const TILE = 256;

/** Small seeded PRNG with good low-bit distribution; returns floats in [0, 1). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 256-px tile for a garment pattern in the given base colour. */
export function patternCanvasSpec(
  pattern: Item["pattern"], colorHex: string,
): { size: number; draw: (ctx: CanvasRenderingContext2D) => void } {
  const draw = (ctx: CanvasRenderingContext2D) => {
    ctx.fillStyle = colorHex;
    ctx.fillRect(0, 0, TILE, TILE);
    if (pattern === "striped") {
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      for (let x = 16; x < TILE; x += 32) ctx.fillRect(x, 0, 12, TILE);
    } else if (pattern === "checked") {
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      for (let y = 0; y < TILE; y += 32) for (let x = 0; x < TILE; x += 32) {
        if ((x / 32 + y / 32) % 2 === 0) ctx.fillRect(x, y, 32, 32);
      }
    } else if (pattern === "graphic" || pattern === "print") {
      // Deterministic speckle (no Math.random) so tiles are stable between renders.
      ctx.fillStyle = "rgba(255,255,255,0.18)";
      const rand = mulberry32(pattern === "graphic" ? 7 : 13);
      for (let i = 0; i < 60; i++) ctx.fillRect(Math.floor(rand() * TILE), Math.floor(rand() * TILE), 4, 4);
    }
  };
  return { size: TILE, draw };
}

/** Dominant COLORS value of the central 50% box of an RGBA pixel array. */
export function sampleCentreColor(px: Uint8ClampedArray, w: number, h: number): string {
  const x0 = Math.floor(w / 4), x1 = Math.ceil((w * 3) / 4);
  const y0 = Math.floor(h / 4), y1 = Math.ceil((h * 3) / 4);
  const out = new Uint8ClampedArray((x1 - x0) * (y1 - y0) * 4);
  let o = 0;
  for (let y = y0; y < y1; y++) {
    out.set(px.subarray((y * w + x0) * 4, (y * w + x1) * 4), o);
    o += (x1 - x0) * 4;
  }
  return dominantColor(out);
}
