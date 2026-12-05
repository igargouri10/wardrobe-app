import { HStack, VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import GarmentTile from "@/components/GarmentTile";
import { itemName, itemSizeLine, tileFor } from "@/lib/model";
import type { Outfit } from "@/lib/outfits";

/** The outfit as a fan of slightly tilted tiles (design doc §9b), with every piece named below. */
export default function OutfitFan({ outfit, size = 150, hasDetails = true }: { outfit: Outfit; size?: number; hasDetails?: boolean }) {
  const n = outfit.items.length;
  return (
    <VStack gap={4} hAlign="center">
      <HStack gap={0} hAlign="center" wrap="wrap" role="list" aria-label="Pieces in this outfit">
        {outfit.items.map((item, i) => {
          const tilt = (i - (n - 1) / 2) * 5;
          return (
            <span key={item.id} role="listitem" style={{ transform: `rotate(${tilt}deg) translateY(${Math.abs(tilt) * 1.5}px)`, marginInline: "calc(var(--spacing-2) * -1)" }}>
              <GarmentTile tile={tileFor(item)} size={size} label={itemName(item)} />
            </span>
          );
        })}
      </HStack>
      {hasDetails && (
        <HStack gap={4} hAlign="center" wrap="wrap">
          {outfit.items.map((item) => (
            <VStack key={item.id} gap={0} hAlign="center">
              <Text type="label">{itemName(item)}</Text>
              <Text type="supporting" color="secondary">{itemSizeLine(item)}</Text>
            </VStack>
          ))}
        </HStack>
      )}
    </VStack>
  );
}
