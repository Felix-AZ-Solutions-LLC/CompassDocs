"use client";

// Where each page was scrolled to (1.29.0, STYLEGUIDE §Lists keep their place). Browsers put the window back on
// Back and Forward, but the app and the desk scroll inside a pane, which nothing puts back: Back to a long list
// landed wherever the document had been. `useScrollMemory` does it for one pane:
//
//   - every history entry keeps its pane's position (this tab only: sessionStorage, no addresses or text in it
//     where the browser has the Navigation API);
//   - Back, Forward and a reload put it back, and hold it while the page fills in: a list that loads its rows
//     is not tall enough at first. A scroll, a tap or a key press ends the hold;
//   - a link to a new page is left alone: Next starts it at the top, and a #heading where it is.

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { usePathname, useSearchParams } from "next/navigation";

const STORE = "compass-scroll";
const KEEP = 200;
/** How long a page may take to fill in, and how long it must sit still to be done. */
const HOLD_MS = 8_000;
const STILL_MS = 400;

const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** The history entry on screen: its own key, else (an older browser) its address. */
const entryKey = () => (window as { navigation?: { currentEntry?: { key?: string } | null } }).navigation?.currentEntry?.key;
const entry = (): string => entryKey() || address();
const address = () => window.location.pathname + window.location.search;

let places: Map<string, number> | null = null;
/** The entry Back, Forward or a reload arrived at, until the person does something. */
let returned: string | null = null;
const onReturn = new Set<() => void>();
const onPushed = new Set<() => void>();

/** A new entry of the same page (something opened over it, 1.37.0): nothing scrolled, so its place is the one on screen now. */
export const entryPushed = () => onPushed.forEach((f) => f());

function memory(): Map<string, number> {
  if (places) return places;
  places = new Map();
  try {
    const kept: unknown = JSON.parse(window.sessionStorage.getItem(STORE) ?? "[]");
    if (Array.isArray(kept)) for (const [k, v] of kept) if (typeof k === "string" && typeof v === "number") places.set(k, v);
  } catch {
    /* storage off or unreadable: this visit's own memory still works */
  }
  // Once for the tab, never taken down: a pane may not be on screen when Back is pressed.
  const nav = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
  if (nav?.type === "back_forward" || nav?.type === "reload") returned = entry();
  window.addEventListener("popstate", (e) => {
    // Clicking a #heading fires it too (with no state): the browser is about to scroll there.
    returned = entryKey() || e.state ? entry() : null;
    onReturn.forEach((f) => f());
  });
  const acted = (e: Event) => {
    // The sideways swipe that goes back is still arriving as wheel events after it.
    if (e.type === "wheel" && Math.abs((e as WheelEvent).deltaX) > Math.abs((e as WheelEvent).deltaY)) return;
    returned = null;
  };
  for (const type of ["wheel", "touchmove", "pointerdown", "keydown"]) window.addEventListener(type, acted, { capture: true, passive: true });
  window.addEventListener("pagehide", () => {
    try {
      window.sessionStorage.setItem(STORE, JSON.stringify([...memory()].slice(-KEEP)));
    } catch {
      /* full or off */
    }
  });
  return places;
}

function remember(key: string, top: number) {
  const m = memory();
  m.delete(key); // to the end: the oldest go first
  m.set(key, Math.round(top));
  if (m.size > KEEP * 2) for (const k of [...m.keys()].slice(0, KEEP)) m.delete(k);
}

/**
 * Keeps the scroll position of the pane in `ref`. `name` tells apart the panes of one page. `list` is for a pane
 * that stays on screen from page to page (the desk's queue beside a ticket): while it shows the same list, Back
 * leaves it where the person has it now.
 */
export function useScrollMemory(ref: RefObject<HTMLElement | null>, name: string, list?: string | null) {
  const path = usePathname() ?? "";
  const search = useSearchParams()?.toString() ?? "";
  const shownList = useRef<string | null | undefined>(undefined);

  useBeforePaint(() => {
    const el = ref.current;
    if (!el) return;
    const at = address();
    let mine = entry();
    let frame = 0;
    const sameList = list !== undefined && shownList.current === list && el.scrollTop > 0;
    shownList.current = list;
    const place = () => `${mine}|${name}`;

    /** Puts the pane back, if this entry was arrived at by Back; true while it is being held there. */
    const putBack = (): boolean => {
      cancelAnimationFrame(frame);
      frame = 0;
      const target = memory().get(place());
      if (returned !== mine || target === undefined || sameList) return false;
      const until = performance.now() + HOLD_MS;
      let height = -1;
      let still = performance.now();
      const step = () => {
        frame = 0;
        const now = performance.now();
        if (returned !== mine || now > until) return;
        if (Math.abs(el.scrollTop - target) > 1) el.scrollTop = target;
        const there = Math.abs(el.scrollTop - target) <= 1;
        if (el.scrollHeight !== height || !there) {
          height = el.scrollHeight;
          still = now;
        }
        if (now - still < STILL_MS) frame = requestAnimationFrame(step);
      };
      step();
      return true;
    };
    if (!putBack()) remember(place(), el.scrollTop);

    const onScroll = () => {
      // Between Back and the page it brings, what scrolls is still the old page; a link to a #heading is a new
      // entry of the same page.
      if (address() !== at) return;
      mine = entry();
      // While it is being held only our own scrolling is left out: the person's first scroll ends the hold, and counts.
      if (!frame || returned !== mine) remember(place(), el.scrollTop);
    };
    // Back between two places of one page (#headings): the address Next watches doesn't change.
    const back = () => {
      if (address() !== at) return;
      mine = entry();
      putBack();
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    onReturn.add(back);
    onPushed.add(onScroll);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("scroll", onScroll);
      onReturn.delete(back);
      onPushed.delete(onScroll);
    };
  }, [path, search, ref, name, list]);
}
