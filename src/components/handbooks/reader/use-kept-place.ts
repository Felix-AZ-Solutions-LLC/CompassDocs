"use client";

// Remembers where this person is in a handbook (1.29.9), for "Continue" on
// their next visit (POST /api/handbooks/[id]/place, lib/handbook-place: their
// own row, which nobody else ever sees). Kept once they have been somewhere
// for a few seconds, and when they leave. The top of the first document is
// where everyone starts, so it is no place: opening the handbook again does
// not lose the one they had.

import { useEffect, useRef } from "react";

const SETTLED_MS = 5000;

export function useKeptPlace(handbookId: number | null, docId: number | null, heading: string, first: boolean) {
  const sent = useRef("");
  useEffect(() => {
    if (handbookId === null || docId === null || (first && !heading)) return;
    const place = `${docId}#${heading}`;
    const keep = () => {
      if (sent.current === place) return;
      sent.current = place;
      void fetch(`/api/handbooks/${handbookId}/place`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ doc_id: docId, heading: heading.slice(0, 120) }),
        keepalive: true,
      }).catch(() => {});
    };
    const since = Date.now();
    const timer = setTimeout(keep, SETTLED_MS);
    // Leaving a second after arriving is passing through; leaving later is stopping here.
    const leave = () => {
      if (document.visibilityState === "hidden" && Date.now() - since > 1500) keep();
    };
    document.addEventListener("visibilitychange", leave);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", leave);
    };
  }, [handbookId, docId, heading, first]);
}
