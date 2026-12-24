"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

/**
 * One highlight for a row of links: it slides and resizes to the current one (`aria-current`).
 * Until it has measured the row, the current link keeps its own background.
 */
export default function NavIndicator({ current, children }: { current: string; children: ReactNode }) {
  const row = useRef<HTMLSpanElement>(null);
  const pill = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const r = row.current;
    const p = pill.current;
    if (!r || !p) return;
    const place = (isStill: boolean) => {
      const link = r.querySelector<HTMLElement>("[aria-current]:not([aria-current=false])");
      const wasShown = p.style.opacity === "1";
      p.style.opacity = link ? "1" : "0";
      if (!link) return;
      const a = r.getBoundingClientRect();
      const b = link.getBoundingClientRect();
      if (isStill || !wasShown) p.style.transition = "opacity 200ms ease-out";
      Object.assign(p.style, { translate: `${b.left - a.left}px ${b.top - a.top}px`, width: `${b.width}px`, height: `${b.height}px` });
      if (isStill || !wasShown) { void p.offsetWidth; p.style.transition = ""; }
      r.dataset.ready = "true";
    };
    place(false);
    // The first callback reports the size just measured; later ones are a resize or a late font.
    let isFirst = true;
    const seen = new ResizeObserver(() => { if (!isFirst) place(true); isFirst = false; });
    seen.observe(r);
    return () => seen.disconnect();
  }, [current]);

  return (
    <span ref={row} className="mo-nav">
      <span ref={pill} className="mo-nav-pill" aria-hidden />
      {children}
    </span>
  );
}
