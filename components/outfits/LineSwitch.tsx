import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import type { Line } from "@/lib/occasions";

/** Menswear or womenswear rules. Rendered only when the profile says "Both"; otherwise the profile decides. */
export default function LineSwitch({ outfitsFor, value, onChange }: { outfitsFor: string; value: Line; onChange: (line: Line) => void }) {
  if (outfitsFor !== "both") return null;
  return (
    <SegmentedControl label="Outfits for" value={value} onChange={(v) => onChange(v as Line)}>
      <SegmentedControlItem value="menswear" label="Menswear" />
      <SegmentedControlItem value="womenswear" label="Womenswear" />
    </SegmentedControl>
  );
}
