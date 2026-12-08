"use client";

import { useEffect, useMemo, useState } from "react";
import { useThree } from "@react-three/fiber";
import { CanvasTexture, RepeatWrapping, SRGBColorSpace, Texture } from "three";
import { colorInfo, COLORS, type Item } from "@/lib/model";
import type { Piece } from "@/lib/tryon/state";
import { alphaBounds, canProject, pairSplit, flattenTile, patternCanvasSpec, quietSwatchRect, seamlessTile } from "@/lib/tryon/texture";

// Tile repeats over the body's own UV map (TEXCOORD_0), which spans the whole figure.
const PATTERN_REPEAT = 8;
// A photo swatch is about an eighth of the garment's short side; this keeps a weave like denim at a plausible scale.
const SWATCH_REPEAT = 14;

export type GarmentLook = {
  type: string;
  colorHex: string;
  pattern: Item["pattern"];
  photo: string | null; // a cut-out: fabric swatch for the base, and the front projection on tops; null for colour and pattern only
};

/** What a worn piece looks like: online pieces and non-cut-out photos get colour and pattern only. */
export function lookOf(piece: Piece): GarmentLook {
  if (piece.source === "online") {
    return { type: piece.type, colorHex: (colorInfo(piece.color) ?? COLORS[0]).hex, pattern: piece.pattern, photo: null };
  }
  const { item } = piece;
  return {
    type: item.type,
    colorHex: (colorInfo(item.color) ?? COLORS[0]).hex,
    pattern: item.pattern,
    photo: canProject(item) ? item.photo! : null,
  };
}

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
};

const srgb = (c: HTMLCanvasElement) => {
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
};

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/** A cut-out photo; `pair` holds the two shoes of a pair photo as pixel row ranges of the cropped image. */
export type Photo = { texture: Texture; width: number; height: number; pair?: { top: [number, number]; bottom: [number, number] } };
type Loaded = { src: string; swatch: Texture; photo: Photo };

/** The cut-out cropped to its opaque pixels (alpha >= 128), and a square fabric swatch from its centre. */
async function fromCutout(src: string): Promise<Loaded | null> {
  const img = await loadImage(src);
  const full = canvas(img.naturalWidth, img.naturalHeight);
  const ctx = full.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const b = alphaBounds(ctx.getImageData(0, 0, full.width, full.height).data, full.width, full.height);
  if (!b) return null;
  const crop = canvas(b.w, b.h);
  crop.getContext("2d")!.drawImage(full, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);

  // A feature-free square, cross-faded at its edges so plain repeat shows no seam and no mirrored diamonds.
  const cropData = ctx.getImageData(b.x, b.y, b.w, b.h);
  const s = quietSwatchRect(cropData.data, b.w, b.h);
  const blend = Math.max(1, Math.round(s.size * 0.12));
  const side = Math.min(s.size, b.w, b.h);
  const raw = canvas(side, side).getContext("2d")!;
  raw.fillStyle = "#808080"; // under any stray transparent pixels; the material ignores alpha
  raw.fillRect(0, 0, side, side);
  raw.drawImage(crop, s.x, s.y, side, side, 0, 0, side, side);
  const tile = seamlessTile(raw.getImageData(0, 0, side, side).data, side, Math.min(blend, side - 1));
  const flat = flattenTile(tile.data, tile.size, Math.round(tile.size / 4)); // no blotch to repeat as a diamond
  for (let i = 3; i < flat.length; i += 4) flat[i] = 255;
  const sw = canvas(tile.size, tile.size);
  sw.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(flat), tile.size, tile.size), 0, 0);

  const swatch = srgb(sw);
  swatch.wrapS = swatch.wrapT = RepeatWrapping;
  swatch.repeat.set(SWATCH_REPEAT, SWATCH_REPEAT);
  const texture = srgb(crop);
  texture.flipY = false; // UV1 has v = 0 at the top of the garment, like the image's first row
  const split = pairSplit(cropData.data, b.w, b.h);
  const pair = split ? { top: [0, split.topEnd] as [number, number], bottom: [split.bottomStart, b.h] as [number, number] } : undefined;
  return { src, swatch, photo: { texture, width: b.w, height: b.h, ...(pair ? { pair } : {}) } };
}

function dispose(r: Loaded) {
  r.swatch.dispose();
  r.photo.texture.dispose();
}

/**
 * The fabric base and, for a cut-out, the cropped photo with its pixel size. A cut-out's base is a swatch of
 * the photo; otherwise (online pieces, uploads, no photo, or while loading) the pattern tile in the item's colour.
 */
export function useGarmentTexture(look: GarmentLook): {
  base: Texture;
  photo: Photo | null;
} {
  const invalidate = useThree((s) => s.invalidate);

  const tile = useMemo(() => {
    const { size, draw } = patternCanvasSpec(look.pattern, look.colorHex);
    const c = canvas(size, size);
    draw(c.getContext("2d")!);
    const t = srgb(c);
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set(PATTERN_REPEAT, PATTERN_REPEAT);
    return t;
  }, [look.pattern, look.colorHex]);
  useEffect(() => () => tile.dispose(), [tile]);

  const [loaded, setLoaded] = useState<Loaded | null>(null);
  useEffect(() => {
    if (!look.photo) return;
    let alive = true;
    let result: Loaded | null = null;
    // A photo that fails to load leaves colour and pattern: not an error for the scene.
    fromCutout(look.photo).then((r) => {
      result = r;
      if (!r) return;
      if (!alive) return dispose(r);
      setLoaded(r);
      invalidate();
    }, () => {});
    return () => {
      alive = false;
      if (result) dispose(result);
    };
  }, [look.photo, invalidate]);

  const current = loaded && loaded.src === look.photo ? loaded : null;
  return { base: current?.swatch ?? tile, photo: current?.photo ?? null };
}
