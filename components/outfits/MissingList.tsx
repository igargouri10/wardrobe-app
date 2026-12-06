import { VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { itemName } from "@/lib/model";
import type { MissingSlot } from "@/lib/outfits";
import type { OccasionRules } from "@/lib/occasions";

const SLOT_NAMES = { top: "tops", bottom: "bottoms", dress: "dresses", outer: "outer layers", shoes: "shoes", accessory: "accessories" } as const;

/** One line per required slot the wardrobe cannot fill. Laundry-aware: a dirty piece is named as such. */
export default function MissingList({ missing, rules }: { missing: MissingSlot[]; rules: OccasionRules }) {
  if (!missing.length) return null;
  return (
    <VStack gap={1} role="list" aria-label="Missing pieces">
      {missing.map((m) => (
        <Text key={m.slot} type="body" role="listitem">
          {m.inLaundry ? `Your ${itemName(m.inLaundry)} is in the laundry` : `No ${SLOT_NAMES[m.slot]} in your wardrobe for ${rules.label.toLowerCase()}`}
        </Text>
      ))}
    </VStack>
  );
}
