"use client";

// The PDF itself, where this browser can show one inside a page. A phone, a
// tablet whose browser shows only the first page, and a browser without a PDF
// viewer get none (it would be an empty box, or a download): the row above it
// has Open.

import { useEffect, useState } from "react";

/** Whether a PDF in a frame can be read here. */
export function framesPdf(nav: Pick<Navigator, "pdfViewerEnabled" | "userAgent" | "maxTouchPoints">, wide: boolean): boolean {
  // iPad says it is a Mac, one with a touch screen.
  const ios = /iPhone|iPad|iPod/.test(nav.userAgent) || (/Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1);
  return wide && !ios && nav.pdfViewerEnabled !== false;
}

export function PdfFrame({ src, title }: { src: string; title: string }) {
  const [can, setCan] = useState<boolean | null>(null);
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 48rem)");
    const look = () => setCan(framesPdf(navigator, wide.matches));
    look();
    wide.addEventListener("change", look);
    return () => wide.removeEventListener("change", look);
  }, []);
  if (can === false) return null;
  return (
    // Its room is there before it is, so the text under it doesn't jump.
    <div className="h-[75vh] min-h-96 border-t border-slate-200 bg-slate-50 max-md:hidden print:hidden">
      {can && <iframe src={`${src}#navpanes=0&view=FitH`} title={title} loading="lazy" className="block h-full w-full border-0" />}
    </div>
  );
}
