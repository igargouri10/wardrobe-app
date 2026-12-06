import GarmentTile from "@/components/GarmentTile";
import { tileFor, type Item } from "@/lib/model";

/**
 * The item's own photo when it has one, otherwise its garment illustration. Same square, same
 * rounded corners, so grids and outfit fans look the same either way. Decorative unless `label`.
 */
export default function ItemVisual({ item, size = 96, label }: {
  item: Pick<Item, "id" | "type" | "color" | "pattern"> & { photo?: string };
  size?: number | string;
  label?: string;
}) {
  if (!item.photo) {
    const tile = <GarmentTile tile={tileFor(item)} size={size} label={label} />;
    // The sample wardrobe's illustrated pieces (no photo) are labelled so nobody mistakes them for the author's own clothes.
    if (!item.id.startsWith("sample-") || (typeof size === "number" && size < 64)) return tile;
    return (
      <span style={{ position: "relative", display: "block", width: size }}>
        {tile}
        <span
          style={{
            position: "absolute", left: "var(--spacing-2)", bottom: "var(--spacing-2)", padding: "1px 6px", borderRadius: 999,
            fontSize: 11, lineHeight: "16px", fontWeight: 600,
            color: "var(--color-text-primary)", backgroundColor: "var(--color-background-muted)",
          }}
        >
          Example
        </span>
      </span>
    );
  }
  // A cut-out (WebP, transparent) or a bundled sample sits whole on a neutral surface; an uploaded JPEG fills the square.
  const cutout = item.photo.startsWith("data:image/webp") || item.photo.startsWith("/sample/");
  return (
    // A data: URL from this device; next/image adds nothing for it.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={item.photo}
      alt={label ?? ""}
      width={typeof size === "number" ? size : undefined}
      height={typeof size === "number" ? size : undefined}
      style={{
        display: "block", width: size, aspectRatio: "1", borderRadius: "18%",
        ...(cutout
          ? { objectFit: "contain", boxSizing: "border-box", padding: "var(--spacing-2)", backgroundColor: "var(--color-background-muted)" }
          : { objectFit: "cover" }),
      }}
    />
  );
}
