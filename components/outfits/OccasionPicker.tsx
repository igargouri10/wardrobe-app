import { VStack } from "@astryxdesign/core/Stack";
import { Heading, Text } from "@astryxdesign/core/Text";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { OCCASION_IDS, rulesFor, type Line, type OccasionId } from "@/lib/occasions";

/** "What's it for?": the six occasions as one segmented control, with the chosen one's blurb under it. */
export default function OccasionPicker({ value, line, onChange }: { value: OccasionId; line: Line; onChange: (id: OccasionId) => void }) {
  return (
    <VStack gap={3} hAlign="center">
      <Heading level={2} type="display-3" justify="center">What&apos;s it for?</Heading>
      <SegmentedControl label="Occasion" value={value} onChange={(v) => onChange(v as OccasionId)}>
        {OCCASION_IDS.map((id) => <SegmentedControlItem key={id} value={id} label={rulesFor(id, line).label} />)}
      </SegmentedControl>
      <Text type="supporting" color="secondary" justify="center" textWrap="balance">{rulesFor(value, line).blurb}</Text>
    </VStack>
  );
}
