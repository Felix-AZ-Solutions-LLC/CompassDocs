"use client";

// The thin line at the top of a document (1.37.0): how much of the text has
// been read, full once its last line is on screen. Only on a text that is
// longer than the page; a picture of something the scroll bar already says, so
// it is hidden from screen readers.

import { useEffect, useRef } from "react";
import { paneTop } from "@/lib/pane";
import { readingEnd } from "@/lib/reading-area";

export function ReadingProgress() {
  const line = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let frame = 0;
    const look = () => {
      frame = 0;
      // The app shell scrolls #main; a page outside it (a shared or public one), the window.
      const pane = document.getElementById("main") ?? document.documentElement;
      const end = readingEnd();
      if (!line.current || end === null) return;
      // How far the page scrolls until the end of the text is on screen.
      const whole = end - paneTop() + pane.scrollTop - pane.clientHeight;
      const long = whole > 0;
      line.current.style.opacity = long ? "1" : "0";
      line.current.style.transform = `scaleX(${long ? Math.min(1, Math.max(0, pane.scrollTop / whole)) : 0})`;
    };
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(look);
    };
    look();
    document.addEventListener("scroll", soon, { capture: true, passive: true });
    window.addEventListener("resize", soon);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      document.removeEventListener("scroll", soon, { capture: true });
      window.removeEventListener("resize", soon);
    };
  }, []);
  return (
    <div className="sticky top-0 z-[21] h-0 print:hidden" aria-hidden data-reading-progress>
      <div ref={line} className="h-0.75 origin-left bg-compass-500 opacity-0" style={{ transform: "scaleX(0)" }} />
    </div>
  );
}
