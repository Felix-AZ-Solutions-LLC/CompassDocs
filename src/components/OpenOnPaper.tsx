"use client";

// A closed accordion prints open (1.36.0). globals.css says so for browsers
// that let a page style what a closed <details> holds (::details-content);
// for the others this opens it for the length of the printing, and closes it
// again after.

import { useEffect, useRef } from "react";

export function OpenOnPaper() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let opened = false;
    const box = () => ref.current?.closest("details");
    const before = () => {
      const d = box();
      if (!d || d.open) return;
      d.open = opened = true;
    };
    const after = () => {
      const d = box();
      if (d && opened) d.open = false;
      opened = false;
    };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, []);
  return <span ref={ref} hidden />;
}
