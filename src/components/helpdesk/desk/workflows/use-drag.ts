"use client";

// Dragging lines and stages of the outline (1.42.0, STYLEGUIDE §The workflow
// outline). Pointer events, so a finger drags as a mouse does: the grip has
// `touch-action: none`, and the rest of the row still scrolls the page. The
// places something can land are read from the page: a line says
// `data-line`, the row at a stage's end `data-stage-end`, a folded stage's
// heading `data-stage-folded`, a stage's box `data-stage-box`. The nearest
// one to the pointer carries the accent line. Escape puts it back.

import { useCallback, useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";

export type Dragged = { what: "line"; key: string } | { what: "stage"; key: string };
export type Landing = { before: string } | { end: string } | { stage: number };

/** A press that moves less than this is a click. */
const SLACK = 5;
const EDGE = 56;

interface Slot {
  at: Landing;
  y: number;
}

function slotsOf(root: HTMLElement, what: Dragged["what"]): Slot[] {
  const out: Slot[] = [];
  const all = (q: string) => Array.from(root.querySelectorAll<HTMLElement>(q));
  if (what === "stage") {
    const boxes = all("[data-stage-box]");
    boxes.forEach((el, i) => out.push({ at: { stage: i }, y: el.getBoundingClientRect().top }));
    const last = boxes[boxes.length - 1];
    if (last) out.push({ at: { stage: boxes.length }, y: last.getBoundingClientRect().bottom });
    return out;
  }
  for (const el of all("[data-line]")) if (!el.hasAttribute("data-last")) out.push({ at: { before: el.dataset.line! }, y: el.getBoundingClientRect().top });
  for (const el of all("[data-stage-end]")) out.push({ at: { end: el.dataset.stageEnd! }, y: el.getBoundingClientRect().top });
  for (const el of all("[data-stage-folded]")) out.push({ at: { end: el.dataset.stageFolded! }, y: el.getBoundingClientRect().bottom });
  return out;
}

const nearest = (slots: Slot[], y: number) => slots.reduce<Slot | null>((a, s) => (!a || Math.abs(s.y - y) < Math.abs(a.y - y) ? s : a), null);

function scrollerOf(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement ?? null; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === "auto" || o === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}

export const sameLanding = (a: Landing | null, b: Landing) => !!a && JSON.stringify(a) === JSON.stringify(b);

export function useDrag(root: RefObject<HTMLElement | null>, onDrop: (d: Dragged, to: Landing) => void) {
  const [dragging, setDragging] = useState<Dragged | null>(null);
  const [over, setOver] = useState<Landing | null>(null);
  const live = useRef<{ d: Dragged; y0: number; y: number; on: boolean; to: Landing | null; raf: number; stop: () => void } | null>(null);
  /** A drag ends with a click on the grip, which would open its menu. */
  const dropped = useRef(false);

  const end = useCallback(
    (drop: boolean) => {
      const l = live.current;
      if (!l) return;
      live.current = null;
      cancelAnimationFrame(l.raf);
      l.stop();
      setDragging(null);
      setOver(null);
      if (l.on) {
        dropped.current = true;
        setTimeout(() => (dropped.current = false), 0);
        if (drop && l.to) onDrop(l.d, l.to);
      }
    },
    [onDrop]
  );
  useEffect(() => () => live.current?.stop(), []);

  const grip = (d: Dragged) => ({
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.button !== 0 || live.current) return;
      const el = e.currentTarget;
      el.setPointerCapture(e.pointerId);
      const onKey = (k: KeyboardEvent) => {
        if (k.key !== "Escape" || !live.current?.on) return;
        k.preventDefault();
        k.stopPropagation();
        end(false);
      };
      window.addEventListener("keydown", onKey, true);
      live.current = { d, y0: e.clientY, y: e.clientY, on: false, to: null, raf: 0, stop: () => window.removeEventListener("keydown", onKey, true) };
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const l = live.current;
      if (!l || !root.current) return;
      l.y = e.clientY;
      if (!l.on) {
        if (Math.abs(l.y - l.y0) < SLACK) return;
        l.on = true;
        setDragging(d);
        const pane = scrollerOf(root.current);
        // Near the edge the list scrolls under the pointer, faster the nearer.
        const tick = () => {
          if (live.current !== l || !root.current) return;
          const box = pane?.getBoundingClientRect();
          if (pane && box) {
            const up = EDGE - (l.y - box.top);
            const down = EDGE - (box.bottom - l.y);
            if (up > 0) pane.scrollTop -= Math.ceil(Math.min(up, EDGE) / 5);
            else if (down > 0) pane.scrollTop += Math.ceil(Math.min(down, EDGE) / 5);
          }
          const to = nearest(slotsOf(root.current, l.d.what), l.y)?.at ?? null;
          if (to && !sameLanding(l.to, to)) {
            l.to = to;
            setOver(to);
          }
          l.raf = requestAnimationFrame(tick);
        };
        l.raf = requestAnimationFrame(tick);
      }
    },
    onPointerUp: () => end(true),
    onPointerCancel: () => end(false),
  });
  return { dragging, over, grip, justDropped: () => dropped.current };
}
