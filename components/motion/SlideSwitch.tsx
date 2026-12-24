"use client";

import { Component, createRef, type ReactNode } from "react";
import { EASE, reducedMotion } from "@/lib/motion";
import { makeGhost } from "./Flip";

const SHIFT = 32;

interface Props {
  /** Which step, slide or item is shown. */
  id: string;
  /** 1 when travelling forwards (enters from the right), -1 when going back. */
  direction: 1 | -1;
  children: ReactNode;
}
interface Look { x: number; opacity: string }

const lookOf = (el: HTMLElement): Look => {
  const s = getComputedStyle(el);
  return { x: s.transform === "none" ? 0 : new DOMMatrixReadOnly(s.transform).m41, opacity: s.opacity };
};
const frame = (l: Look): Keyframe => ({ transform: `translateX(${l.x}px)`, opacity: l.opacity });

/**
 * Content that enters from the side it lies on, while the old content leaves the other way.
 * Turning back half way picks the leaving content up where it is.
 */
export default class SlideSwitch extends Component<Props> {
  private stage = createRef<HTMLDivElement>();
  private panel = createRef<HTMLDivElement>();
  private leaving = new Map<string, HTMLElement>();
  private entering: Animation | null = null;

  getSnapshotBeforeUpdate(prev: Props): { ghost: HTMLElement; look: Look } | null {
    const el = this.panel.current;
    if (!el || prev.id === this.props.id || reducedMotion()) return null;
    const look = lookOf(el);
    const ghost = makeGhost(el);
    ghost.style.width = `${el.offsetWidth}px`;
    return { ghost, look };
  }

  componentDidUpdate(prev: Props, _s: unknown, snap: { ghost: HTMLElement; look: Look } | null) {
    if (prev.id === this.props.id) return;
    this.entering?.cancel();
    const { id, direction } = this.props;
    const panel = this.panel.current;
    if (!snap || !panel || !this.stage.current) return;

    const back = this.leaving.get(id);
    const from: Look = back ? lookOf(back) : { x: direction * SHIFT, opacity: "0" };
    back?.remove();
    this.leaving.delete(id);
    this.entering = panel.animate([frame(from), frame({ x: 0, opacity: "1" })], { duration: 280, easing: EASE });

    const { ghost, look } = snap;
    this.leaving.get(prev.id)?.remove();
    this.leaving.set(prev.id, ghost);
    this.stage.current.append(ghost);
    ghost.animate([frame(look), frame({ x: -direction * SHIFT, opacity: "0" })], { duration: 180, easing: "ease-out", fill: "forwards" })
      .onfinish = () => { ghost.remove(); if (this.leaving.get(prev.id) === ghost) this.leaving.delete(prev.id); };
  }

  componentWillUnmount() { this.leaving.forEach((g) => g.remove()); this.leaving.clear(); }

  render() {
    return (
      <div ref={this.stage} className="mo-stage">
        <div ref={this.panel} data-slide={this.props.id}>{this.props.children}</div>
      </div>
    );
  }
}
