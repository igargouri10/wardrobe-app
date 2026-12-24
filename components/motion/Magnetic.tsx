"use client";

import { useRef, type PointerEvent, type ReactNode } from "react";
import { finePointer, reducedMotion } from "@/lib/motion";

const REACH = 6;

/** A main call to action that leans a few pixels towards the mouse. */
export default function Magnetic({ children }: { children: ReactNode }) {
  const inner = useRef<HTMLSpanElement>(null);
  const lean = (e: PointerEvent<HTMLSpanElement>) => {
    if (!inner.current || !finePointer(e) || reducedMotion()) return;
    // The outer element stays put, so the lean never chases itself.
    const r = e.currentTarget.getBoundingClientRect();
    const part = (at: number, start: number, size: number) => Math.max(-1, Math.min(1, ((at - start) / size) * 2 - 1)) * REACH;
    inner.current.style.translate = `${part(e.clientX, r.left, r.width)}px ${part(e.clientY, r.top, r.height)}px`;
  };
  const rest = () => { if (inner.current) inner.current.style.translate = ""; };
  return (
    <span className="mo-magnet" onPointerMove={lean} onPointerLeave={rest}>
      <span ref={inner}>{children}</span>
    </span>
  );
}
