// "In short" (1.18.0): a policy's summary points, up to five short bullets
// set in the document's settings, in its facts box (components/doc/DocFacts).
// A point is one plain sentence; **bold** is the only markup it keeps (the
// mock-up's "You get **25 days** a year"), rendered as React text, so a
// point can never carry a link, an image or HTML. The id is the contents
// rail's "In short" anchor. Server-safe.

import type { ReactNode } from "react";

/** The anchor the contents rail links to. */
export const IN_SHORT_ID = "in-short";

/** "You get **25 days** a year" → text and <strong> runs; an unpaired ** stays as typed. */
export function boldRuns(point: string): ReactNode[] {
  return point.split(/\*\*(.+?)\*\*/g).map((run, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-semibold text-slate-900">
        {run}
      </strong>
    ) : (
      run
    )
  );
}
