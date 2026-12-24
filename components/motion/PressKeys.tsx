"use client";

import { useEffect } from "react";

/** Gives Enter and Space the same press as a click: the button goes down, then springs back. */
export default function PressKeys() {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if ((e.key !== "Enter" && e.key !== " ") || e.repeat) return;
      const el = (e.target as HTMLElement | null)?.closest?.<HTMLElement>(".astryx-button");
      if (!el || (e.key === " " && el.tagName === "A")) return;
      el.dataset.press = "on";
      const up = () => { delete el.dataset.press; window.removeEventListener("keyup", up); window.removeEventListener("blur", up); };
      window.addEventListener("keyup", up);
      window.addEventListener("blur", up);
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, []);
  return null;
}
