import { BACKDROPS, GARMENT_PATHS, type Tile } from "@/lib/garments";

/** A garment illustration on its solid backdrop. Decorative unless `label` is given. */
export default function GarmentTile({ tile, size = 96, label }: { tile: Tile; size?: number; label?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      <rect width="100" height="100" rx="18" fill={BACKDROPS[tile.backdrop]} />
      <path d={GARMENT_PATHS[tile.kind]} fill={tile.colorHex} />
    </svg>
  );
}
