import { useId } from "react";
import { BACKDROPS, GARMENT_PATHS, type Tile } from "@/lib/garments";

/** A garment illustration on its solid backdrop, with its pattern. Decorative unless `label` is given. */
export default function GarmentTile({ tile, size = 96, label }: { tile: Tile; size?: number | string; label?: string }) {
  const id = useId().replace(/:/g, "");
  const path = GARMENT_PATHS[tile.kind];
  const ink = BACKDROPS[tile.backdrop];
  const pattern = tile.pattern ?? "plain";
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
      style={{ display: "block" }}
    >
      <defs>
        <clipPath id={`g${id}`}><path d={path} /></clipPath>
      </defs>
      <rect width="100" height="100" rx="18" fill={ink} />
      <path d={path} fill={tile.colorHex} />
      <g clipPath={`url(#g${id})`} fill={ink} opacity="0.55">
        {pattern === "striped" && Array.from({ length: 12 }, (_, i) => <rect key={i} x="0" y={i * 8} width="100" height="3" />)}
        {pattern === "checked" && Array.from({ length: 12 }, (_, i) => (
          <g key={i}><rect x="0" y={i * 9} width="100" height="3" /><rect x={i * 9} y="0" width="3" height="100" /></g>
        ))}
        {pattern === "print" && Array.from({ length: 49 }, (_, i) => <circle key={i} cx={8 + (i % 7) * 14} cy={8 + Math.floor(i / 7) * 14} r="2.5" />)}
        {pattern === "graphic" && <rect x="40" y="40" width="20" height="16" rx="3" />}
      </g>
    </svg>
  );
}
