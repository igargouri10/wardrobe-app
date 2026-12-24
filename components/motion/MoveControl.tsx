"use client";

import { useState } from "react";
import { IconButton } from "@astryxdesign/core/IconButton";
import type { useReorder } from "./useReorder";

const Glyph = ({ d, width = 2 }: { d: string; width?: number }) => (
  <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
);

/**
 * The handle of a movable item: drag it, use the arrow keys on it, or press it to widen it
 * into "earlier" and "later" buttons for anyone who can't drag.
 */
export default function MoveControl({ id, name, reorder, isFirst, isLast }: {
  id: string;
  /** What moves, e.g. "Monday's outfit". */
  name: string;
  reorder: Pick<ReturnType<typeof useReorder>, "grip" | "nudge" | "isDragClick">;
  isFirst: boolean;
  isLast: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <span className="mo-move" data-open={isOpen || undefined}>
      <IconButton {...reorder.grip(id)} label={`Move ${name}`} aria-expanded={isOpen} variant="ghost" size="sm" className="mo-grip"
        tooltip="Drag, or press for buttons"
        icon={<Glyph d="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01" width={3} />}
        onClick={() => { if (!reorder.isDragClick()) setIsOpen((o) => !o); }} />
      <span className="mo-move-more">
        <span>
          <IconButton label={`Move ${name} earlier`} variant="ghost" size="sm" icon={<Glyph d="M12 19V5m-6 6 6-6 6 6" />} isDisabled={isFirst} onClick={() => reorder.nudge(id, -1)} />
          <IconButton label={`Move ${name} later`} variant="ghost" size="sm" icon={<Glyph d="M12 5v14m-6-6 6 6 6-6" />} isDisabled={isLast} onClick={() => reorder.nudge(id, 1)} />
        </span>
      </span>
    </span>
  );
}
