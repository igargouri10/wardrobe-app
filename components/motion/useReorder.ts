"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { EASE, dropIndex, moveItem, reducedMotion, type Box } from "@/lib/motion";
import { useLatest } from "./useUndo";

interface Drag {
  id: string;
  /** The order when the drag began. */
  base: string[];
  /** Where the item was held, from its top left corner. */
  grabX: number; grabY: number;
  startX: number; startY: number;
  x: number; y: number;
  dx: number; dy: number;
  isMoving: boolean;
}

interface Options {
  /** The positioned element around the `data-flip` items. */
  root: RefObject<HTMLElement | null>;
  ids: string[];
  /** How the list changes when an item goes from one place to another. */
  arrange?: (ids: readonly string[], from: number, to: number) => string[];
  /** Called once, on the drop or per key press, with the new order. */
  onMove: (id: string, order: string[]) => void;
}

const EDGE = 70;

/**
 * Dragging by a handle, for lists and grids. The item follows the pointer, the others make room
 * (render `order` and a `<Flip held={held}>`), and it settles where it is dropped. The arrow keys
 * on the handle do the same, and Escape puts a dragged item back.
 */
export function useReorder({ root, ids, arrange = moveItem, onMove }: Options) {
  const [preview, setPreview] = useState<string[] | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const order = preview ?? ids;
  const held = useRef<string | null>(null);
  const drag = useRef<Drag | null>(null);
  const settle = useRef<Animation | null>(null);
  const refocus = useRef<string | null>(null);
  const wasDragged = useRef(false);
  const stop = useRef<() => void>(() => {});
  const now = useLatest({ order, ids, arrange, onMove });

  const find = (attr: "flip" | "grip", id: string) =>
    [...(root.current?.querySelectorAll<HTMLElement>(`[data-${attr}]`) ?? [])].find((el) => el.dataset[attr] === id) ?? null;

  /** Keeps the item under the pointer, wherever its resting place is now. */
  const place = () => {
    const d = drag.current;
    const el = d && find("flip", d.id);
    if (!d?.isMoving || !el || !root.current) return;
    const r = root.current.getBoundingClientRect();
    d.dx = d.x - d.grabX - r.left - el.offsetLeft;
    d.dy = d.y - d.grabY - r.top - el.offsetTop;
    el.style.translate = `${d.dx}px ${d.dy}px`;
  };

  const retarget = () => {
    const d = drag.current;
    if (!d?.isMoving || !root.current) return;
    const cur = now.current.order;
    // Resting places come from the layout, so neighbours that are still gliding don't matter.
    const boxes: Box[] = [];
    for (const id of cur) {
      const el = find("flip", id);
      if (!el) return;
      boxes.push({ left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight });
    }
    const at = cur.indexOf(d.id);
    const to = dropIndex(boxes, { ...boxes[at], left: boxes[at].left + d.dx, top: boxes[at].top + d.dy }, at);
    if (to !== at) setPreview(now.current.arrange(d.base, d.base.indexOf(d.id), to));
  };

  const end = (isDropped: boolean) => {
    const d = drag.current;
    stop.current();
    drag.current = null;
    held.current = null;
    if (!d?.isMoving) return;
    const el = find("flip", d.id);
    if (el) {
      el.style.translate = "";
      if (!reducedMotion()) {
        settle.current = el.animate([{ translate: `${d.dx}px ${d.dy}px` }, { translate: "0px 0px" }], { duration: 240, easing: EASE });
      }
    }
    setDragging(null);
    setPreview(null);
    const next = now.current.order;
    if (isDropped && next.some((id, i) => id !== d.base[i])) now.current.onMove(d.id, next);
  };

  useEffect(() => () => stop.current(), []);

  // After each change of order: the dragged item stays under the pointer, the keys keep their handle.
  const token = order.join("|");
  const followOrder = useEffectEvent(() => {
    place();
    if (refocus.current) find("grip", refocus.current)?.focus();
    refocus.current = null;
  });
  useLayoutEffect(() => followOrder(), [token]);

  const onPointerDown = (e: ReactPointerEvent<HTMLElement>, id: string) => {
    if (e.button !== 0 || !e.isPrimary || drag.current) return;
    const el = find("flip", id);
    if (!el) return;
    wasDragged.current = false;
    drag.current = {
      id, base: [...ids], grabX: 0, grabY: 0, startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY, dx: 0, dy: 0, isMoving: false,
    };
    const pointer = e.pointerId;
    let raf = 0;
    // Scrolls when the item is held near the top or bottom of the window.
    const tick = () => {
      const d = drag.current;
      if (!d) return;
      const step = d.y < EDGE ? d.y - EDGE : d.y > window.innerHeight - EDGE ? d.y - window.innerHeight + EDGE : 0;
      if (step) { window.scrollBy({ top: step / 6, behavior: "instant" }); place(); retarget(); }
      raf = requestAnimationFrame(tick);
    };
    const move = (ev: PointerEvent) => {
      const d = drag.current;
      if (!d || ev.pointerId !== pointer) return;
      d.x = ev.clientX;
      d.y = ev.clientY;
      if (!d.isMoving) {
        if (Math.hypot(d.x - d.startX, d.y - d.startY) < 5) return;
        // Pick it up where it is on screen, also while it is still settling from the last drop.
        const r = el.getBoundingClientRect();
        d.grabX = d.startX - r.left;
        d.grabY = d.startY - r.top;
        settle.current?.cancel();
        el.getAnimations().forEach((a) => { if (!(a instanceof CSSTransition)) a.cancel(); });
        d.isMoving = true;
        wasDragged.current = true;
        held.current = d.id;
        setDragging(d.id);
        raf = requestAnimationFrame(tick);
      }
      place();
      retarget();
    };
    const up = (ev: PointerEvent) => { if (ev.pointerId === pointer) end(ev.type === "pointerup"); };
    const key = (ev: globalThis.KeyboardEvent) => { if (ev.key === "Escape") { ev.preventDefault(); end(false); } };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("keydown", key);
    stop.current = () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      window.removeEventListener("keydown", key);
    };
  };

  /** One place earlier (-1) or later (1), for the keys and the buttons. */
  const nudge = (id: string, by: 1 | -1) => {
    const at = ids.indexOf(id);
    const to = at + by;
    if (at < 0 || to < 0 || to >= ids.length) return;
    onMove(id, arrange(ids, at, to));
  };

  const grip = (id: string) => ({
    "data-grip": id,
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => onPointerDown(e, id),
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      const by = e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : 0;
      if (!by) return;
      e.preventDefault();
      refocus.current = id;
      nudge(id, by);
    },
  });

  /** True for the click that ends a drag, which is not a press of the handle. */
  const isDragClick = () => wasDragged.current;

  return { order, dragging, held, grip, nudge, isDragClick };
}
