import { Selector } from "@astryxdesign/core/Selector";
import { STYLES } from "@/lib/styles";
import { STYLE_TO_OCCASION } from "@/lib/migrate";
import type { OccasionId } from "@/lib/occasions";

/** Styles that refine the chosen occasion (mapped by the old style -> occasion table). */
export const stylesFor = (occasion: OccasionId) => STYLES.filter((s) => STYLE_TO_OCCASION[s.id]?.occasion === occasion);

/** Optional "Style" select. Absent when no style belongs to the occasion; "No preference" means no style scoring. */
export default function StylePicker({ occasion, value, onChange }: { occasion: OccasionId; value: string | null; onChange: (id: string | null) => void }) {
  const options = stylesFor(occasion);
  if (!options.length) return null;
  return (
    <Selector label="Style" isOptional value={value ?? "none"} description="A small nudge; the occasion's rules always come first."
      options={[{ value: "none", label: "No preference" }, ...options.map((s) => ({ value: s.id, label: s.label, description: s.blurb }))]}
      onChange={(v) => onChange(!v || v === "none" ? null : v)} />
  );
}
