"use client";

// Links to a part of the page being read (1.36.0): the contents list's, one in
// the text, and a #heading in the address. MarkdownView mounts it with
// `reading`. The headings get their ids here when nothing else gave them any
// (a shared or public page has no contents list), and a part that is in a
// hidden tab or a closed accordion is opened before the browser goes to it.

import { useEffect, useRef } from "react";
import { assignHeadingIds, openHeading, partOf, reveal } from "@/lib/open-heading";
import { partsBeside } from "@/lib/reading-area";

export function ReadingAnchors({ text: shown }: { /** Changes with the text on the page. */ text: string }) {
  const here = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const text = here.current ? partsBeside(here.current) : [];
    if (!text.length) return;
    assignHeadingIds(text);
    const mine = (hash: string) => {
      const el = partOf(hash);
      return el && text.some((t) => t.contains(el)) ? el : null;
    };
    // The address the page was opened with. A frame later: the tabs are listening, the contents list has been there.
    const frame = requestAnimationFrame(() => {
      const el = mine(window.location.hash);
      if (el) openHeading(el);
    });
    // Before the browser, or the router, goes there.
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href*='#']") as HTMLAnchorElement | null;
      // A document beside the page has sections of its own (components/doc/OpenBeside).
      if (!a || a.closest("[data-beside]") || a.pathname !== window.location.pathname || a.host !== window.location.host) return;
      const el = mine(a.hash);
      if (el) reveal(el);
    };
    const onHash = () => {
      const el = mine(window.location.hash);
      if (el && reveal(el)) el.scrollIntoView();
    };
    document.addEventListener("click", onClick, true);
    window.addEventListener("hashchange", onHash);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("hashchange", onHash);
    };
  }, [shown]);
  return <span ref={here} hidden />;
}
