/*
 * Shared logic for the interface animations: list moves, the drop target of a drag, the
 * counter curve, and the one switch for people who ask for less motion.
 */

export const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
export const MOVE_MS = 280;

/** True when the visitor asked for less motion: every helper then goes straight to the end state. */
export function reducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** True for a mouse or trackpad. A finger has no hover, so it gets no magnet and no light. */
export function finePointer(e: { pointerType: string }): boolean {
  return e.pointerType === "mouse" && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
}

// ------------------------------------------------------------------ lists

export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const out = [...list];
  if (from < 0 || from >= out.length) return out;
  const [x] = out.splice(from, 1);
  out.splice(Math.min(Math.max(to, 0), out.length), 0, x);
  return out;
}

export function swapItems<T>(list: readonly T[], a: number, b: number): T[] {
  const out = [...list];
  if (!(a in out) || !(b in out)) return out;
  [out[a], out[b]] = [out[b], out[a]];
  return out;
}

export function insertAt<T>(list: readonly T[], index: number, item: T): T[] {
  const at = Math.min(Math.max(index, 0), list.length);
  return [...list.slice(0, at), item, ...list.slice(at)];
}

/** A stable key per entry, also when the same value appears twice. */
export function uniqueKeys(values: readonly string[]): string[] {
  const seen = new Map<string, number>();
  return values.map((v) => {
    const n = seen.get(v) ?? 0;
    seen.set(v, n + 1);
    return n === 0 ? v : `${v}~${n}`;
  });
}

// ------------------------------------------------------------------ dragging

export interface Box { left: number; top: number; width: number; height: number }

const centre = (b: Box) => ({ x: b.left + b.width / 2, y: b.top + b.height / 2 });

/**
 * The place a dragged item belongs: `boxes` are the resting places in their current order and
 * `current` is the item's own. A neighbour gives way once the item covers its middle or has gone
 * past it, so items of different heights never flip back and forth.
 */
export function dropIndex(boxes: readonly Box[], dragged: Box, current: number): number {
  const own = boxes[current];
  if (!own) return current;
  const d = centre(dragged);
  const o = centre(own);
  let best = current;
  let bestDist = Infinity;
  boxes.forEach((b, i) => {
    if (i === current) return;
    const c = centre(b);
    const covers = c.x > dragged.left && c.x < dragged.left + dragged.width && c.y > dragged.top && c.y < dragged.top + dragged.height;
    const vx = c.x - o.x;
    const vy = c.y - o.y;
    const passed = (d.x - o.x) * vx + (d.y - o.y) * vy >= vx * vx + vy * vy;
    const dist = Math.hypot(c.x - d.x, c.y - d.y);
    if ((covers || passed) && dist < bestDist) { best = i; bestDist = dist; }
  });
  return best;
}

// ------------------------------------------------------------------ numbers

/** The figure a counter shows at `t` (0 to 1): fast at first, then easing into the value. */
export function countAt(from: number, to: number, t: number): number {
  if (t >= 1) return to;
  return from + (to - from) * (1 - (1 - Math.max(t, 0)) ** 3);
}
