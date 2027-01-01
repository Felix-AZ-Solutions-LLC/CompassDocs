"use client";

// The slim bar at the top of a document (1.37.0: one quiet line, edge to edge)
// once the row above the sheet has scrolled away, so the title and the actions
// stay in reach in a long one. Rendered as a zero-height sticky element so it
// takes no space in the flow; visibility is driven by a sentinel, which goes
// where that row ends (`StickyDocBarFrom`). Out of sight it is hidden for the
// keyboard too.

import { useEffect, useState } from "react";

const SENTINEL = "doc-bar-from";

/** Put it after what the bar stands in for. */
export function StickyDocBarFrom() {
  return <div id={SENTINEL} aria-hidden className="h-px" />;
}

export function StickyDocBar({ children }: { children: React.ReactNode }) {
  const [stuck, setStuck] = useState(false);

  useEffect(() => {
    const el = document.getElementById(SENTINEL);
    if (!el) return;
    // Above the page, not below it: a tall window may not reach the row yet.
    const obs = new IntersectionObserver(([entry]) => setStuck(!entry.isIntersecting && entry.boundingClientRect.top < (entry.rootBounds?.bottom ?? 0)), {
      threshold: 0,
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  return (
    <div className="sticky top-0 z-20 h-0 print:hidden">
      <div
        role="region"
        aria-label="Document bar"
        className={`flex min-h-11 items-center gap-2 border-b border-slate-200 bg-surface px-4 transition-[opacity,translate,visibility] duration-200 sm:px-6 ${
          stuck ? "translate-y-0 opacity-100" : "invisible -translate-y-2 opacity-0"
        }`}
      >
        {children}
      </div>
    </div>
  );
}
