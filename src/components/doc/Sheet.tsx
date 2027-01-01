// A sheet of paper (1.37.0, STYLEGUIDE §A document being read): the surface,
// its margins and its width, and nothing about what is on it. Its look is
// `.doc-sheet` in globals.css, drawn from the variables of whatever it lies
// on (`[data-read-width]`, `[data-read-size]`), so there may be one or
// several, on a page that is read or anywhere else. Server-safe.
//
//   above    at the top, from edge to edge, over the title
//   title    the title block (DocTitle)
//   between  after the title and before the text, in the text's margins

import type { ReactNode } from "react";

export function Sheet({ above, title, between, children }: { above?: ReactNode; title?: ReactNode; between?: ReactNode; children: ReactNode }) {
  return (
    <div className="doc-sheet">
      {above}
      <div className="doc-sheet-page">
        {title}
        {between}
        {children}
      </div>
    </div>
  );
}
