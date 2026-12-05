import { VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { ToggleButton, ToggleButtonGroup } from "@astryxdesign/core/ToggleButton";
import { STYLES, styleById } from "@/lib/styles";

/** The row of style modes; the chosen mode's one-line description sits under it. */
export default function StylePicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  return (
    <VStack gap={2}>
      <ToggleButtonGroup label="Style" type="single" value={value} onChange={(v) => v && onChange(v as string)}>
        {STYLES.map((s) => <ToggleButton key={s.id} value={s.id} label={s.label} />)}
      </ToggleButtonGroup>
      <Text type="supporting" color="secondary">{styleById(value).blurb}</Text>
    </VStack>
  );
}
