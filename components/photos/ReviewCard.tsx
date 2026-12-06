"use client";

import { useState } from "react";
import { VStack, HStack, StackItem } from "@astryxdesign/core/Stack";
import { Grid } from "@astryxdesign/core/Grid";
import { Card } from "@astryxdesign/core/Card";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { Selector } from "@astryxdesign/core/Selector";
import { TextInput } from "@astryxdesign/core/TextInput";
import ItemVisual from "@/components/ItemVisual";
import { COLORS, TYPES, typeInfo } from "@/lib/model";
import type { CutoutResult, FailReason, TouchPoint } from "@/lib/cutout/client";
import TouchUp from "./TouchUp";
import { piecesHint } from "./piecesHint";

type Cut = Extract<CutoutResult, { ok: true }>;

/** One photo in the review list. `whole` means the user chose the uncut photo. */
export type Entry = {
  key: string;
  file: File;
  /** Object URL of the whole photo. Lives in memory for this review only; never saved. */
  url: string;
  /** Position in its batch, for the card's name. */
  n: number;
  total: number;
  phase: "queued" | "working" | "ready" | "failed";
  first?: Cut;
  cut?: Cut;
  /** Touch-up taps behind `cut`. */
  taps?: TouchPoint[];
  whole?: { dataUrl: string; color: string };
  reason?: FailReason;
  type: string;
  color: string;
  size: string;
  showSizeError: boolean;
  saveError?: string;
};

const FAIL_TEXT: Record<FailReason, string> = {
  "no-garment": "No clothing found in this photo.",
  unsupported: "This browser can't open HEIC photos. Export as JPEG and try again.",
  "too-small": "This photo is too small. Use one at least 160 pixels wide.",
  "too-large": "This photo is over 15 MB.",
  "model-failed": "The photo tools couldn't load on this device.",
};
const CAN_USE_WHOLE: FailReason[] = ["no-garment", "model-failed"];
const TYPE_OPTIONS = TYPES.map((t) => ({ value: t.value, label: t.label }));
const COLOR_OPTIONS = COLORS.map((c) => ({ value: c.value, label: c.label }));

export default function ReviewCard({ entry, onChange, onUseWhole, onRemove }: {
  entry: Entry;
  onChange: (patch: Partial<Entry>) => void;
  onUseWhole: () => void;
  onRemove: () => void;
}) {
  const [touchUp, setTouchUp] = useState(false);
  const name = `Photo ${entry.n} of ${entry.total}: ${entry.file.name}`;
  const category = typeInfo(entry.type)?.category ?? "top";
  const hint = entry.cut && !entry.whole ? piecesHint(entry.cut.pieces, category) : null;
  const photo = entry.whole?.dataUrl ?? entry.cut?.dataUrl;
  const otherGuesses = (entry.first?.guesses ?? []).slice(1, 3).filter((g) => g.type !== entry.type && typeInfo(g.type));

  if (entry.phase === "queued" || entry.phase === "working") {
    return (
      <Card role="group" aria-label={name} padding={3}>
        <Text type="body" color="secondary">
          {entry.phase === "working" ? `Cutting out ${entry.file.name}…` : `${entry.file.name}: waiting.`}
        </Text>
      </Card>
    );
  }

  if (entry.phase === "failed" || !photo) {
    const reason = entry.reason ?? "model-failed";
    return (
      <Card role="group" aria-label={name} padding={3}>
        <VStack gap={3}>
          <Text type="label">{entry.file.name}</Text>
          <Text type="body">{FAIL_TEXT[reason]}</Text>
          <HStack gap={2} wrap="wrap">
            {CAN_USE_WHOLE.includes(reason) && <Button label="Use the whole photo" variant="secondary" onClick={onUseWhole} />}
            <Button label="Remove" variant="ghost" onClick={onRemove} />
          </HStack>
        </VStack>
      </Card>
    );
  }

  return (
    <Card role="group" aria-label={name} padding={3}>
      <VStack gap={4}>
        <HStack gap={4} vAlign="start" wrap="wrap">
          <ItemVisual item={{ id: entry.key, type: entry.type, color: entry.color, pattern: "plain", photo }} size={112} />
          <StackItem>
            <VStack gap={3}>
              <Text type="label">{entry.file.name}</Text>
              {entry.whole && <Text type="supporting">Using the whole photo.</Text>}
              {hint && <Text type="body">{hint}</Text>}
              <HStack gap={2} wrap="wrap">
                {entry.first && !entry.whole && (
                  <Button label={touchUp ? "Close touch-up" : "Fix the cut-out"} variant="secondary" size="sm" onClick={() => setTouchUp((o) => !o)} />
                )}
                <Button label="Remove" variant="ghost" size="sm" onClick={onRemove} />
              </HStack>
            </VStack>
          </StackItem>
        </HStack>

        {touchUp && entry.first && !entry.whole && (
          <TouchUp photoUrl={entry.url} file={entry.file} first={entry.first} points={entry.taps ?? []} onPoints={(taps) => onChange({ taps })}
            onResult={(cut) => onChange({ cut })}
            onWhole={() => { setTouchUp(false); onUseWhole(); }} />
        )}

        <Grid columns={{ minWidth: 200, max: 3 }} gap={3}>
          <Selector label="Type" value={entry.type} options={TYPE_OPTIONS} hasSearch isRequired onChange={(v) => v && onChange({ type: v })} />
          <Selector label="Color" value={entry.color} options={COLOR_OPTIONS} hasSearch isRequired onChange={(v) => v && onChange({ color: v })} />
          <TextInput label="Size on the label" value={entry.size} isRequired
            status={entry.showSizeError && !entry.size.trim() ? { type: "error", message: "Enter a size" } : undefined}
            onChange={(v) => onChange({ size: v })} />
        </Grid>
        {otherGuesses.length > 0 && (
          <HStack gap={2} vAlign="center" wrap="wrap">
            <Text type="supporting">Or is it a:</Text>
            {otherGuesses.map((g) => (
              <Button key={g.type} label={typeInfo(g.type)!.label} variant="secondary" size="sm" onClick={() => onChange({ type: g.type })} />
            ))}
          </HStack>
        )}
        {entry.saveError && <Text type="body">{entry.saveError}</Text>}
      </VStack>
    </Card>
  );
}
