"use client";

// Opening and closing the side panel from outside the sidebar ("[" and Ctrl K,
// lib/palette-commands "panel.toggle"): the same window event idiom as the palette's.

const EVENT = "cdc:side-panel";

export function toggleSidePanel(): void {
  window.dispatchEvent(new CustomEvent(EVENT));
}

export function onPanelToggle(fn: () => void): () => void {
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
}
