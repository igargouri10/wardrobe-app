"use client";

import { useState, type MouseEvent } from "react";
import { VStack, HStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { refine, type CutoutResult, type TouchPoint } from "@/lib/cutout/client";

type Cut = Extract<CutoutResult, { ok: true }>;

/**
 * Fixes a cut-out by tapping the whole photo (not the cut-out), so every tap maps to a fraction of
 * the photo. A garment tap on the background brings the background back; the switch says which
 * tap is which. Keyboard users have "Use the whole photo".
 */
export default function TouchUp({ photoUrl, file, first, points, onPoints, onResult, onWhole }: {
  photoUrl: string;
  /** The photo itself: sent again if the worker has dropped it from its cache. */
  file: File;
  /** The taps so far. Kept by the card, so closing and reopening touch-up keeps Undo and Reset working. */
  points: TouchPoint[];
  onPoints: (points: TouchPoint[]) => void;
  /** The cut-out as first made: Reset and an empty Undo go back to it. */
  first: Cut;
  onResult: (cut: Cut) => void;
  onWhole: () => void;
}) {
  const [positive, setPositive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const apply = async (next: TouchPoint[]) => {
    setBusy(true);
    setNote(null);
    if (next.length === 0) {
      onPoints([]);
      onResult(first);
      setBusy(false);
      return;
    }
    const r = await refine(first.id, next, file);
    setBusy(false);
    if (r.ok) {
      onPoints(next);
      onResult(r);
    } else {
      setNote("That tap didn't work. Try another spot, or undo.");
    }
  };

  const onTap = (e: MouseEvent<HTMLImageElement>) => {
    if (busy) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    void apply([...points, { x, y, positive }]);
  };

  return (
    <VStack gap={3}>
      <SegmentedControl label="What a tap does" value={positive ? "garment" : "background"}
        onChange={(v) => setPositive(v === "garment")}>
        <SegmentedControlItem value="garment" label="Tap the garment" />
        <SegmentedControlItem value="background" label="Tap the background" />
      </SegmentedControl>
      <Text type="supporting">
        Tap the photo where the cut is wrong. Tap the background to remove something that doesn&apos;t belong, or the garment to bring back a missing part.
      </Text>
      <VStack maxWidth={400}>
        {/* The whole photo, only in memory for this review; next/image adds nothing for a blob: URL. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photoUrl} alt="Your photo. Tap it to fix the cut-out." onClick={onTap}
          style={{ display: "block", width: "100%", height: "auto", cursor: busy ? "progress" : "crosshair", borderRadius: "var(--radius-element)" }} />
      </VStack>
      <HStack gap={2} wrap="wrap">
        <Button label="Undo" variant="secondary" size="sm" isDisabled={busy || points.length === 0}
          onClick={() => { void apply(points.slice(0, -1)); }} />
        <Button label="Reset" variant="secondary" size="sm" isDisabled={busy || points.length === 0}
          onClick={() => { void apply([]); }} />
        <Button label="Use the whole photo" variant="secondary" size="sm" onClick={onWhole} />
      </HStack>
      {busy && <Text type="supporting" role="status">Updating the cut-out…</Text>}
      {note && <Text type="supporting" role="status">{note}</Text>}
    </VStack>
  );
}
