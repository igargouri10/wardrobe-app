// Flat garment silhouettes (100 x 100 viewBox) and the backdrop palette from the
// design doc (designs/wardrobe_app_design.md §9b). Backdrops are item data, not theme
// colors: each garment tile sits on a solid color picked to contrast with the garment.

export type GarmentKind = "tee" | "hoodie" | "jeans" | "shorts" | "sneaker" | "jacket";

export const GARMENT_PATHS: Record<GarmentKind, string> = {
  tee: "M30 20 L42 14 Q50 21 58 14 L70 20 L84 34 L74 42 L68 37 L68 86 L32 86 L32 37 L26 42 L16 34 Z",
  hoodie:
    "M28 26 Q32 10 50 10 Q68 10 72 26 L86 42 L76 50 L70 44 L70 88 L30 88 L30 44 L24 50 L14 42 Z",
  jeans: "M32 12 L68 12 L72 88 L56 88 L50 38 L44 88 L28 88 Z",
  shorts: "M28 28 L72 28 L77 70 L55 70 L50 46 L45 70 L23 70 Z",
  sneaker: "M10 64 L14 44 Q26 47 34 40 L46 52 Q64 56 86 60 Q93 64 90 74 L12 74 Z",
  jacket:
    "M30 16 L44 12 L50 24 L56 12 L70 16 L86 36 L78 86 L64 86 L64 40 L36 40 L36 86 L22 86 L14 36 Z",
};

export const BACKDROPS = {
  orange: "#F07A3A",
  cobalt: "#2E55D9",
  sky: "#9CCBEA",
  mustard: "#F2B33D",
  lilac: "#C9AEE3",
  cream: "#EFE6D6",
  olive: "#8A9A5B",
  ink: "#141414",
} as const;

export type Backdrop = keyof typeof BACKDROPS;

export interface Tile {
  kind: GarmentKind;
  /** Garment color as a plain name, shown to people (never color alone). */
  colorName: string;
  colorHex: string;
  backdrop: Backdrop;
}

/** One tile per letter of the wordmark: a small sample wardrobe. */
export const HERO_TILES: Tile[] = [
  { kind: "tee", colorName: "white", colorHex: "#FAFAF7", backdrop: "orange" },
  { kind: "jeans", colorName: "indigo", colorHex: "#24346B", backdrop: "sky" },
  { kind: "hoodie", colorName: "cobalt", colorHex: "#2E55D9", backdrop: "mustard" },
  { kind: "shorts", colorName: "black", colorHex: "#141414", backdrop: "lilac" },
  { kind: "jacket", colorName: "camel", colorHex: "#C08A52", backdrop: "cream" },
  { kind: "sneaker", colorName: "white", colorHex: "#FAFAF7", backdrop: "olive" },
  { kind: "tee", colorName: "black", colorHex: "#141414", backdrop: "orange" },
  { kind: "hoodie", colorName: "cream", colorHex: "#EFE6D6", backdrop: "cobalt" },
];

/** Relative luminance (WCAG 2.x) of a #rrggbb color. */
export function luminance(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`not a #rrggbb color: ${hex}`);
  const n = parseInt(m[1], 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

/** WCAG contrast ratio between two #rrggbb colors (1 to 21). */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
