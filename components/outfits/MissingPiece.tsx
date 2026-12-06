"use client";

import { useState } from "react";
import { VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { Link } from "@astryxdesign/core/Link";
import { Button } from "@astryxdesign/core/Button";
import Replacements from "@/components/listings/Replacements";
import { ebaySearchUrl, listingQuerySchema, queryForSlot, slotLabel } from "@/lib/listings";
import { itemName, type Profile } from "@/lib/model";
import type { Item } from "@/lib/model";
import type { MissingSlot } from "@/lib/outfits";
import type { Line, OccasionRules } from "@/lib/occasions";

/**
 * One required slot the wardrobe cannot fill. In the laundry: say so, suggest nothing. Otherwise name the piece,
 * show the rule that asks for it (linked to its source) and offer to find one in your size via the M4 flow.
 */
export default function MissingPiece({ missing, rules, wardrobe, profile, line }: {
  missing: MissingSlot; rules: OccasionRules; wardrobe: Item[]; profile: Profile; line: Line;
}) {
  const [open, setOpen] = useState(false);
  if (missing.inLaundry) return <Text type="body">{`Your ${itemName(missing.inLaundry)} is in the laundry.`}</Text>;

  const label = slotLabel(missing);
  // Owned and clean but left out of this plan (weekly usage limit): never suggest buying what you already have.
  const owned = wardrobe.find((i) => i.status === "clean" && i.category === missing.slot && missing.types.includes(i.type));
  if (owned) return <Text type="body">{`Your ${itemName(owned)} is already used this week.`}</Text>;
  const rule = rules.rules[missing.ruleId];
  const src = rule ? rules.sources[rule.source] : undefined;
  const q = queryForSlot(missing, wardrobe, profile, line);
  const sized = q.size ? listingQuerySchema.safeParse(q) : null;

  return (
    <VStack gap={2} hAlign="center" role="group" aria-label={`Missing: ${label}`}>
      <Text type="label">{`Missing: ${label}`}</Text>
      {rule && (
        <Text type="supporting" color="secondary" justify="center" textWrap="balance">
          {rule.text}
          {src && <>{" — "}<Link href={src.url} target="_blank" rel="noopener noreferrer" type="supporting">{src.publisher}</Link></>}
        </Text>
      )}
      {sized?.success ? (
        <>
          <Button label={`Find ${label} in your size`} variant="secondary" size="sm" aria-expanded={open} onClick={() => setOpen((o) => !o)} />
          {open && <Replacements query={sized.data} />}
        </>
      ) : (
        <>
          <Text type="supporting" color="secondary">Size matching isn&apos;t available for this piece yet.</Text>
          <Link href={ebaySearchUrl(q)} isExternalLink>{`Search eBay for ${label}`}</Link>
        </>
      )}
    </VStack>
  );
}
