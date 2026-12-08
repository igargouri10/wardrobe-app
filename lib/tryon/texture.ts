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
