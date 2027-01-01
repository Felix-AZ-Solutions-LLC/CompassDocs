"use client";

// 1.39.3: the reply box stays where it is on screen. With the oldest message
// first it sits under the conversation, so a held reply going out, or any new
// message, pushed it from under the pointer and the click landed elsewhere.
// While the top of the box is in view, the scroll moves by what was added or
// taken away above it. Out of view, nothing is done: the browser keeps what
// is being read (Conversation's KeepPlace does the same for newest first,
// where the box is on top and the held reply waits under it).

import { Component, type ReactNode, type RefObject } from "react";
import { scrollParent } from "./Conversation";

type Snap = { y: number; scroller: HTMLElement } | null;

export class KeepBox extends Component<{ box: RefObject<HTMLElement | null>; /** What can change above the box; "" when nothing can. */ watch: string; children: ReactNode }> {
  getSnapshotBeforeUpdate(prev: { watch: string }): Snap {
    if (!this.props.watch || !prev.watch || prev.watch === this.props.watch) return null;
    const box = this.props.box.current;
    const scroller = box ? scrollParent(box) : null;
    if (!box || !scroller) return null;
    const y = box.getBoundingClientRect().top;
    const view = scroller.getBoundingClientRect();
    return y >= view.top && y < view.bottom ? { y, scroller } : null;
  }
  componentDidUpdate(_p: unknown, _s: unknown, snap: Snap) {
    const box = this.props.box.current;
    if (!snap || !box) return;
    const dy = box.getBoundingClientRect().top - snap.y;
    if (Math.abs(dy) >= 1) snap.scroller.scrollTop += dy;
  }
  render() {
    return this.props.children;
  }
}
