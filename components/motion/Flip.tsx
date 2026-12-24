"use client";

import { Component, type RefObject } from "react";
import { EASE, MOVE_MS, reducedMotion } from "@/lib/motion";

/** Styles a copy that only exists to fade out: no ids, no focus, nothing for screen readers. */
export function makeGhost(el: HTMLElement): HTMLElement {
  const ghost = el.cloneNode(true) as HTMLElement;
  for (const n of [ghost, ...ghost.querySelectorAll<HTMLElement>("[id], [data-flip], [data-grip]")]) {
    // Ids inside a drawing stay: its own gradients and text paths point at them.
    if (!n.closest("svg")) n.removeAttribute("id");
    n.removeAttribute("data-flip");
    n.removeAttribute("data-grip");
  }
  ghost.setAttribute("aria-hidden", "true");
  ghost.inert = true;
  ghost.classList.add("mo-ghost");
  return ghost;
}

interface Props {
  /** The positioned element that holds every `data-flip` item. */
  root: RefObject<HTMLElement | null>;
  /** Changes whenever items are added, removed or put in another order. */
  token: string;
  /** The item under the pointer: the drag moves that one. */
  held?: RefObject<string | null>;
  /** Whether removed items fade out. */
  hasExits?: boolean;
}

type Snapshot = Map<string, { el: HTMLElement; rect: DOMRect }>;

/**
 * Makes the `data-flip` items under `root` glide to their new places when `token` changes.
 * Each glide starts where the item is on screen at that moment, also in the middle of an earlier
 * one, so changes can be repeated or reversed at any time without a jump.
 */
export default class Flip extends Component<Props> {
  private glides = new WeakMap<HTMLElement, Animation>();
  private ghosts = new Map<string, HTMLElement>();

  shouldComponentUpdate(next: Props) { return next.token !== this.props.token; }

  // Runs in the commit, before React touches the page: the last look at the old layout.
  getSnapshotBeforeUpdate(): Snapshot | null {
    const root = this.props.root.current;
    if (!root || reducedMotion()) return null;
    return new Map(this.items(root).map((el) => [el.dataset.flip!, { el, rect: el.getBoundingClientRect() }]));
  }

  componentDidUpdate(_p: Props, _s: unknown, before: Snapshot | null) {
    const root = this.props.root.current;
    if (!root || !before) return;
    const now = this.items(root);
    now.forEach((el) => this.glides.get(el)?.cancel());
    const after = now.map((el) => ({ el, id: el.dataset.flip!, rect: el.getBoundingClientRect() }));
    const base = root.getBoundingClientRect();
    const near = (r: DOMRect) => r.bottom > -200 && r.top < window.innerHeight + 200;

    for (const { el, id, rect } of after) {
      const old = before.get(id);
      before.delete(id);
      if (id === this.props.held?.current) continue;
      if (old) {
        const dx = old.rect.left - rect.left;
        const dy = old.rect.top - rect.top;
        if (Math.hypot(dx, dy) < 0.5 || (!near(old.rect) && !near(rect))) continue;
        this.play(el, [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], MOVE_MS);
      } else {
        // Back before its copy finished fading (a quick undo): carry on from there.
        const ghost = this.ghosts.get(id);
        const from = ghost ? getComputedStyle(ghost) : { opacity: "0", scale: "0.94" };
        this.play(el, [{ opacity: from.opacity, scale: from.scale }, { opacity: 1, scale: 1 }], MOVE_MS);
        ghost?.remove();
        this.ghosts.delete(id);
      }
    }

    if (this.props.hasExits === false) return;
    for (const [id, { el, rect }] of before) {
      if (!near(rect) || rect.width === 0) continue;
      const ghost = makeGhost(el);
      Object.assign(ghost.style, {
        left: `${rect.left - base.left}px`, top: `${rect.top - base.top}px`, width: `${rect.width}px`, height: `${rect.height}px`,
      });
      root.append(ghost);
      this.ghosts.get(id)?.remove();
      this.ghosts.set(id, ghost);
      ghost.animate([{ opacity: 1, scale: 1 }, { opacity: 0, scale: 0.94 }], { duration: 200, easing: "ease-out", fill: "forwards" })
        .onfinish = () => { ghost.remove(); if (this.ghosts.get(id) === ghost) this.ghosts.delete(id); };
    }
  }

  componentWillUnmount() { this.ghosts.forEach((g) => g.remove()); this.ghosts.clear(); }

  private items(root: HTMLElement) { return [...root.querySelectorAll<HTMLElement>("[data-flip]")]; }

  private play(el: HTMLElement, frames: Keyframe[], duration: number) {
    this.glides.set(el, el.animate(frames, { duration, easing: EASE }));
  }

  render() { return null; }
}
