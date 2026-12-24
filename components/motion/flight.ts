import { countAt, reducedMotion } from "@/lib/motion";
import { makeGhost } from "./Flip";

const FLIGHT_MS = 320;

let active: { node: HTMLElement; raf: number; hidden: HTMLElement | null } | null = null;

function land() {
  if (!active) return;
  cancelAnimationFrame(active.raf);
  if (active.hidden) active.hidden.style.opacity = "";
  active.node.remove();
  active = null;
}

/**
 * Flies a copy of `picture` to the picture that `target` finds, so a card grows into its details and
 * shrinks back. It aims at the target again on every frame, because dialogs move while they open.
 * Started in the middle of another flight, it leaves from where that one is.
 */
export function fly(picture: HTMLElement, host: HTMLElement, target: () => HTMLElement | null) {
  const from = (active?.node ?? picture).getBoundingClientRect();
  land();
  if (reducedMotion() || from.width === 0) return;
  const node = makeGhost(picture);
  node.style.opacity = "1";
  delete node.dataset.picture;
  node.classList.add("mo-flight");
  // The top layer, so it can cross the edge of a modal dialog.
  node.popover = "manual";
  node.style.width = `${from.width}px`;
  node.style.height = `${from.height}px`;
  host.append(node);
  const start = performance.now();
  const flight: NonNullable<typeof active> = { node, raf: 0, hidden: null };
  active = flight;
  let isAbove = false;
  const put = (x: number, y: number, w: number) => { node.style.transform = `translate(${x}px, ${y}px) scale(${w / from.width})`; };
  put(from.left, from.top, from.width);
  node.showPopover();
  const step = () => {
    if (active !== flight) return;
    const t = (performance.now() - start) / FLIGHT_MS;
    const el = target();
    if (t >= 1 || (!el && t > 0.3)) { land(); return; }
    if (el) {
      if (!isAbove) { node.hidePopover(); node.showPopover(); isAbove = true; } // above a dialog that opened after it
      if (flight.hidden !== el) { if (flight.hidden) flight.hidden.style.opacity = ""; el.style.opacity = "0"; flight.hidden = el; }
      const to = el.getBoundingClientRect();
      put(countAt(from.left, to.left, t), countAt(from.top, to.top, t), countAt(from.width, to.width, t));
    }
    flight.raf = requestAnimationFrame(step);
  };
  flight.raf = requestAnimationFrame(step);
}
