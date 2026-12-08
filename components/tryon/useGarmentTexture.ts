"use client";

import { useEffect, useMemo, useState } from "react";
import { useThree } from "@react-three/fiber";
import { CanvasTexture, RepeatWrapping, SRGBColorSpace, Texture, TextureLoader } from "three";
import { colorInfo, COLORS, type Item } from "@/lib/model";
import type { Piece } from "@/lib/tryon/state";
import { canProject, patternCanvasSpec } from "@/lib/tryon/texture";

// The pattern tile repeats over the body's own UV map (TEXCOORD_0), which spans the whole figure.
const PATTERN_REPEAT = 8;

export type GarmentLook = {
  type: string;
  colorHex: string;
  pattern: Item["pattern"];
  photo: string | null; // a cut-out to project on the front (UV1), or null for colour and pattern only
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

/** The base pattern tile (item colour) and, once loaded, the cut-out photo with its pixel size. */
export function useGarmentTexture(look: GarmentLook): {
  base: Texture;
  photo: { texture: Texture; width: number; height: number } | null;
} {
  const invalidate = useThree((s) => s.invalidate);

  const base = useMemo(() => {
    const { size, draw } = patternCanvasSpec(look.pattern, look.colorHex);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    draw(canvas.getContext("2d")!);
    const t = new CanvasTexture(canvas);
    t.colorSpace = SRGBColorSpace;
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set(PATTERN_REPEAT, PATTERN_REPEAT);
    return t;
  }, [look.pattern, look.colorHex]);
  useEffect(() => () => base.dispose(), [base]);

  const [photo, setPhoto] = useState<{ src: string; texture: Texture; width: number; height: number } | null>(null);
  useEffect(() => {
    if (!look.photo) return;
    let alive = true;
    let loaded: Texture | null = null;
    new TextureLoader().load(
      look.photo,
      (t) => {
        loaded = t;
        if (!alive) return t.dispose();
        t.colorSpace = SRGBColorSpace;
        t.flipY = false; // UV1 has v = 0 at the top of the garment, like the image's first row
        t.needsUpdate = true;
        const img = t.image as { width: number; height: number };
        setPhoto({ src: look.photo!, texture: t, width: img.width, height: img.height });
        invalidate();
      },
      undefined,
      () => {}, // a photo that fails to load leaves colour and pattern: not an error for the scene
    );
    return () => {
      alive = false;
      loaded?.dispose();
    };
  }, [look.photo, invalidate]);

  return { base, photo: photo && photo.src === look.photo ? photo : null };
}
