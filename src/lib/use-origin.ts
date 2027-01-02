"use client";

import { useSyncExternalStore } from "react";

const never = () => () => {};

/**
 * This address as the browser has it ("https://docs.example.com"), and
 * `unknown` while the server draws the page, which can't know it. Reading
 * `window` while drawing instead makes the two drafts differ: React then
 * reports an error and draws the page again.
 */
export function useOrigin(unknown: string): string {
  return useSyncExternalStore(never, () => window.location.origin, () => unknown);
}
