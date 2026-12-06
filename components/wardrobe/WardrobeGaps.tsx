"use client";

import { useMemo } from "react";
import { VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { Collapsible } from "@astryxdesign/core/Collapsible";
import { wardrobeGaps } from "@/lib/gaps";
import { slotLabel } from "@/lib/listings";
import { rulesFor } from "@/lib/occasions";
import type { Item, Profile } from "@/lib/model";

/** Occasions this wardrobe cannot dress for yet, and the first piece that would start to unlock each. */
export default function WardrobeGaps({ items, outfitsFor }: { items: Item[]; outfitsFor: Profile["outfitsFor"] }) {
  const gaps = useMemo(() => wardrobeGaps(items, outfitsFor), [items, outfitsFor]);
  if (!items.length || !gaps.length) return null;
  return (
    <Collapsible defaultIsOpen={false} trigger={<Text type="label">What your wardrobe can&apos;t dress for yet</Text>}>
      <VStack gap={2} paddingBlock={3} role="list" aria-label="Wardrobe gaps">
        {gaps.map((g) => (
          <Text key={`${g.occasion}-${g.line}`} type="body" role="listitem">
            {`${rulesFor(g.occasion, g.line).label} (${g.line}): add ${slotLabel(g)}`}
          </Text>
        ))}
      </VStack>
    </Collapsible>
  );
}
