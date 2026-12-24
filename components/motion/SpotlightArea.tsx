"use client";

import { useRef, type PointerEvent, type ReactNode } from "react";
import { finePointer, reducedMotion } from "@/lib/motion";

/** A soft light behind the content that follows the mouse. */
export default function SpotlightArea({ children }: { children: ReactNode }) {
  const light = useRef<HTMLSpanElement>(null);
  const move = (e: PointerEvent<HTMLElement>, isEntering: boolean) => {
    const el = light.current;
    if (!el?.parentElement || !finePointer(e) || reducedMotion()) return;
    const r = el.parentElement.getBoundingClientRect();
    // Appear under the mouse the first time instead of flying in from the last place.
    if (isEntering && getComputedStyle(el).opacity === "0") el.style.transition = "opacity 200ms ease-out";
    el.style.translate = `${e.clientX - r.left}px ${e.clientY - r.top}px`;
    if (isEntering) { void el.offsetWidth; el.style.transition = ""; }
    el.style.opacity = "1";
  };
  return (
    <div className="mo-lit" onPointerEnter={(e) => move(e, true)} onPointerMove={(e) => move(e, false)}
      onPointerLeave={() => { if (light.current) light.current.style.opacity = ""; }}>
      <span className="mo-lit-layer" aria-hidden><span ref={light} className="mo-light" /></span>
      {children}
    </div>
  );
}
