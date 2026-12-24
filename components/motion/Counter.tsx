"use client";

import { useLayoutEffect, useRef } from "react";
import { countAt, reducedMotion } from "@/lib/motion";

const COUNT_MS = 350;
const plain = (n: number) => String(Math.round(n));

/**
 * A figure that counts from its old value to the new one. The real text is always the final value,
 * so screen readers, copy and the layout never see the steps: those are painted over it.
 */
export default function Counter({ value, format = plain, isCountedIn = false }: {
  value: number;
  /** Pass a function defined outside the component. */
  format?: (n: number) => string;
  /** Also count up from zero when it first appears. */
  isCountedIn?: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef<number | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    const from = shown.current ?? (isCountedIn ? 0 : value);
    if (!el || from === value || reducedMotion()) { shown.current = value; return; }
    const final = format(value);
    const start = performance.now();
    let raf = 0;
    const clear = () => { delete el.dataset.shown; el.style.paddingInlineEnd = ""; };
    const paint = (now: number) => {
      const t = (now - start) / COUNT_MS;
      const n = countAt(from, value, t);
      shown.current = n;
      if (t >= 1) { clear(); return; }
      const text = format(n);
      el.dataset.shown = text;
      // Room for the extra digits of a figure on its way down.
      el.style.paddingInlineEnd = text.length > final.length ? `${text.length - final.length}ch` : "";
      raf = requestAnimationFrame(paint);
    };
    paint(start);
    return () => { cancelAnimationFrame(raf); clear(); };
  }, [value, format, isCountedIn]);

  return <span ref={ref} className="mo-count">{format(value)}</span>;
}
