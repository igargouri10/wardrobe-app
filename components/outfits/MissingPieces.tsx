"use client";

import { VStack } from "@astryxdesign/core/Stack";
import MissingPiece from "./MissingPiece";
import { useWardrobe } from "@/components/WardrobeProvider";
import type { MissingSlot } from "@/lib/outfits";
import type { Line, OccasionRules } from "@/lib/occasions";

/** Every missing slot of one outfit, one MissingPiece each. */
export default function MissingPieces({ missing, rules, line }: { missing: MissingSlot[]; rules: OccasionRules; line: Line }) {
  const { state } = useWardrobe();
  if (!missing.length || !state || state.items.length === 0) return null; // nothing owned: never suggest buying
  return (
    <VStack gap={4} hAlign="center" role="list" aria-label="Missing pieces">
      {missing.map((m) => (
        <VStack key={m.slot} role="listitem" hAlign="center">
          <MissingPiece missing={m} rules={rules} wardrobe={state.items} profile={state.profile} line={line} />
        </VStack>
      ))}
    </VStack>
  );
}
