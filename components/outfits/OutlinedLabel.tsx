/** Huge outlined word, e.g. a weekday (design doc §9b). Decorative: the text is repeated for screen readers nearby. */
export default function OutlinedLabel({ text, width = 150 }: { text: string; width?: number }) {
  return (
    <svg viewBox="0 0 150 60" width={width} aria-hidden="true" focusable="false" style={{ display: "block", color: "var(--color-text-primary)" }}>
      <text x="0" y="52" textLength="146" lengthAdjust="spacingAndGlyphs" fill="none" stroke="currentColor" strokeWidth="1.4"
        style={{ fontFamily: "var(--font-family-heading)", fontWeight: 900, fontSize: 60 }}>
        {text}
      </text>
    </svg>
  );
}
