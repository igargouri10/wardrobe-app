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
  if (!item.photo) return <GarmentTile tile={tileFor(item)} size={size} label={label} />;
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
