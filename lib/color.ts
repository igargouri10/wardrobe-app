import { colorInfo } from "./model";

/** Colors that pair with anything (design doc §5.2). */
export const NEUTRALS = new Set(["white", "cream", "beige", "camel", "brown", "grey", "charcoal", "black", "navy", "indigo"]);

export function hue(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d === 0) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

/** How well two accent colors go together, from the angle between their hues. */
export function pairHarmony(a: string, b: string): number {
  if (a === b) return 0.9; // same color top to bottom reads as a deliberate tonal look
  const ha = hue(colorInfo(a)?.hex ?? "#000000"), hb = hue(colorInfo(b)?.hex ?? "#000000");
  const d = Math.min(Math.abs(ha - hb), 360 - Math.abs(ha - hb));
  if (d <= 40) return 0.8; // analogous
  if (d >= 150) return 0.9; // complementary
  if (d >= 100 && d <= 140) return 0.6; // triadic
  return 0.3;
}

/** 1 = calm and coherent; neutrals are free, every extra accent costs. */
export function colorHarmony(colors: string[]): number {
  const accents = [...new Set(colors.filter((c) => !NEUTRALS.has(c)))];
  if (accents.length <= 1) return 1;
  let sum = 0, n = 0;
  for (let i = 0; i < accents.length; i++) for (let j = i + 1; j < accents.length; j++) { sum += pairHarmony(accents[i], accents[j]); n++; }
  const penalty = Math.max(0, accents.length - 2) * 0.25;
  return Math.max(0, sum / n - penalty);
}
