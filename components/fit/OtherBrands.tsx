"use client";

import { VStack, HStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { Badge } from "@astryxdesign/core/Badge";
import { Link } from "@astryxdesign/core/Link";
import { useWardrobe } from "@/components/WardrobeProvider";
import { chartGarmentsFor, sizesAcrossBrands, type FitResult } from "@/lib/fit";
import { useSizeChart } from "@/lib/useSizeChart";
import type { Item } from "@/lib/model";

const BADGE = { High: "success", Medium: "info", Low: "warning" } as const;

/** "Your size at other brands" for one item, from your measurements (or a piece you own). */
export default function OtherBrands({ item }: { item: Item }) {
  const { state } = useWardrobe();
  const chart = useSizeChart();
  if (!chartGarmentsFor(item.type).length || !state) return null;
  if (!chart) return <Text type="supporting" color="secondary">Loading size charts…</Text>;

  const results: FitResult[] = sizesAcrossBrands(item.type, state.profile, chart, state.items);
  return (
    <VStack gap={2} aria-label="Your size at other brands" role="region">
      <Text type="label">Your size at other brands</Text>
      {results.length === 0 ? (
        <Text type="supporting" color="secondary">
          Add your measurements on <Link href="/profile">My measurements</Link> to see your size at each brand.
        </Text>
      ) : (
        <VStack gap={2}>
          {results[0].estimatedFrom && (
            <Text type="supporting" color="secondary">
              Estimated from your {results[0].estimatedFrom}. Add measurements on <Link href="/profile">My measurements</Link> for a closer match.
            </Text>
          )}
          {results.map((r) => (
            <VStack key={r.brand} gap={1}>
              <HStack gap={2} hAlign="between" vAlign="center">
                <Text type="label">{r.brand}: {r.sizeLabel}{r.alternative ? ` or ${r.alternative}` : ""}</Text>
                <Badge label={`${r.confidence} fit confidence`} variant={BADGE[r.confidence]} />
              </HStack>
              <Text type="supporting" color="secondary">
                {r.reason}{" "}
                <Link href={r.sourceUrl} isExternalLink>{r.brand} size guide</Link>, checked {r.checkedOn}.
              </Text>
            </VStack>
          ))}
          <Text type="supporting" color="secondary">
            Sizes come from each brand&apos;s published body-measurement chart. Styles can run small or large, so check the product page too.
          </Text>
        </VStack>
      )}
    </VStack>
  );
}
