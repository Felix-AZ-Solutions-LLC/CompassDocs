"use client";

// The end of a list that has more (1.37.0): the next rows come when it is
// scrolled to, and the button does the same for who doesn't scroll to it.

import { useEffect, useRef } from "react";
import { Button } from "@/components/Button";

export function MoreRows({ onMore, busy = false, failed = false, shown, total, auto = true, className = "" }: {
  onMore: () => void;
  busy?: boolean;
  failed?: boolean;
  /** "Showing 200 of 1,500", where the two count the same thing. */
  shown?: number;
  total?: number;
  /** Off in a box that isn't the page's own list (a board's column). */
  auto?: boolean;
  className?: string;
}) {
  const end = useRef<HTMLDivElement>(null);
  const ask = useRef(onMore);
  useEffect(() => {
    ask.current = onMore;
  });
  // Watched afresh after every page, so one that doesn't fill the window brings the next; after a failure only the button asks.
  useEffect(() => {
    if (!auto || busy || failed || !end.current || typeof IntersectionObserver === "undefined") return;
    const near = new IntersectionObserver((all) => all.some((x) => x.isIntersecting) && ask.current(), { rootMargin: "800px" });
    near.observe(end.current);
    return () => near.disconnect();
  }, [auto, busy, failed, shown]);
  return (
    <div ref={end} className={`flex flex-wrap items-center justify-center gap-3 py-4 text-sm text-slate-500 print:hidden ${className}`.trim()}>
      {failed && <span role="alert">Couldn&rsquo;t load more.</span>}
      {shown !== undefined && total !== undefined && !failed && (
        <span className="tabular-nums">
          Showing {shown.toLocaleString("en-US")} of {total.toLocaleString("en-US")}
        </span>
      )}
      <Button variant="secondary" size="sm" busy={busy} onClick={onMore}>
        {failed ? "Try again" : "Show more"}
      </Button>
    </div>
  );
}
