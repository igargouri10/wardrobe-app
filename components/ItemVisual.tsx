import { Badge } from "@astryxdesign/core/Badge";
import { Stack, VStack } from "@astryxdesign/core/Stack";
import GarmentTile from "@/components/GarmentTile";
import { tileFor, type Item } from "@/lib/model";
import { isExampleItem } from "@/lib/sample";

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
    if (!isExampleItem(item) || (typeof size === "number" && size < 64)) return tile;
    return (
      <VStack style={{ position: "relative", width: size }}>
        {tile}
        <Stack style={{ position: "absolute", insetInlineStart: "var(--spacing-2)", insetBlockEnd: "var(--spacing-2)" }}>
          <Badge label="Example" variant="neutral" />
        </Stack>
      </VStack>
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
