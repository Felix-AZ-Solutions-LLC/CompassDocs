"use client";

// Where the page is in its space's tree (1.29.2). A document's pages say so
// (NavPlace), and the sidebar opens the space, its parents and the row. The
// address alone can't: /doc/12 doesn't name its space.

import { useLayoutEffect, useSyncExternalStore } from "react";
import type { Place } from "@/lib/nav-tree";

export type { Place };

let place: Place | null = null;
let version = 0;
const listeners = new Set<() => void>();
const listen = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};
const tell = () => listeners.forEach((f) => f());

/** The last document that said where it is. It stays while the next page loads, so the tree doesn't fold and unfold between two documents. */
export const usePlace = (): Place | null => useSyncExternalStore(listen, () => place, () => null);

/** Goes up when pages were moved, renamed or removed: the open levels read again. */
export const usePagesVersion = (): number => useSyncExternalStore(listen, () => version, () => 0);

/** Pages changed in a way the page on screen doesn't say (a move, the Trash, a new order). */
export function pagesChanged(): void {
  version++;
  tell();
}

export function PlaceSetter(next: Place): null {
  const key = JSON.stringify(next);
  // Before the page is painted, so the panel goes from one document to the next without a step between.
  useLayoutEffect(() => {
    place = JSON.parse(key) as Place;
    tell();
  }, [key]);
  return null;
}
