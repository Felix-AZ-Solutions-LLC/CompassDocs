"use client";

// A document being read (1.37.0, STYLEGUIDE §A document being read): the desk
// its sheets lie on. Nothing beside the text. The desk carries how this
// person reads (data-read-width, data-read-size: "Aa"), and globals.css does
// the rest from the width of the page, not the window's, so it is right
// beside an open side panel too.

import type { ReactNode } from "react";
import { useReading } from "@/components/PageWidth";

export function ReadingDesk({ children }: { children: ReactNode }) {
  const { width, size } = useReading();
  return (
    <div className="doc-desk" data-read-width={width} data-read-size={size}>
      {children}
    </div>
  );
}

/**
 * The column in the middle of the desk: the row above the sheet, then the
 * sheet, or sheets. `data-reading-area` marks it for what follows the reader
 * (lib/reading-area): the bar, the line at the top and "the end was on
 * screen" go by every text in here, never by there being one.
 */
export function ReadingColumn({ children }: { children: ReactNode }) {
  return (
    <div className="doc-column" data-reading-area>
      {children}
    </div>
  );
}
