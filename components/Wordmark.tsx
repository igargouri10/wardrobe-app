import { BACKDROPS, GARMENT_PATHS, HERO_TILES } from "@/lib/garments";

const WORD = "WARDROBE";
const TILE_W = 100;
const H = 140;
const W = TILE_W * WORD.length;

/**
 * The hero wordmark: each letter is filled with one garment on its backdrop
 * (design doc §9b). Purely decorative; the page's h1 carries the real text.
 */
export default function Wordmark() {
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      width="100%"
      aria-hidden="true"
      focusable="false"
      style={{ display: "block" }}
    >
      <defs>
        <pattern id="wordmark-tiles" patternUnits="userSpaceOnUse" width={W} height={H}>
          {HERO_TILES.map((t, i) => (
            <g key={i} transform={`translate(${i * TILE_W} 0)`}>
              <rect width={TILE_W} height={H} fill={BACKDROPS[t.backdrop]} />
              <path d={GARMENT_PATHS[t.kind]} fill={t.colorHex} transform="translate(-10 4) scale(1.2 1.35)" />
            </g>
          ))}
        </pattern>
      </defs>
      <text
        x="0"
        y={H - 14}
        textLength={W}
        lengthAdjust="spacingAndGlyphs"
        fill="url(#wordmark-tiles)"
        style={{ fontFamily: "var(--font-family-heading)", fontWeight: 900, fontSize: 152, letterSpacing: "-0.02em" }}
      >
        {WORD}
      </text>
    </svg>
  );
}
