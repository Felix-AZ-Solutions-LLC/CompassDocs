"use client";

// Is the window at least a laptop wide (Tailwind's `lg`)? For a page that has to be another element there, not only
// another class: the Directory's person is a pane beside the list, and a dialog over it on a phone (1.29.12).

import { useSyncExternalStore } from "react";

const WIDE = "(min-width: 1024px)";
const query = () => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia(WIDE) : null);

function subscribe(changed: () => void) {
  const mq = query();
  mq?.addEventListener("change", changed);
  return () => mq?.removeEventListener("change", changed);
}

/** null on the server and in the first render, which match. */
export const useWide = () => useSyncExternalStore<boolean | null>(subscribe, () => query()?.matches ?? true, () => null);
/** For an event handler: as it is now. */
export const isWide = () => query()?.matches ?? true;
