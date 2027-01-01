"use client";

// The sections of the document being read, under its row in the side panel
// (1.37.0): its top-level headings, the one on screen marked, each a link to
// it. They are read from the page, so they are what is on it; the ids are the
// ones the page's own contents give (lib/heading-slug), whoever comes first.

import { useEffect, useLayoutEffect, useState } from "react";
import { topSections, type DocHeading } from "@/lib/doc-headings";
import { headingIds } from "@/lib/heading-slug";
import { paneTop } from "@/lib/pane";
import { readingEnd, readingParts } from "@/lib/reading-area";

/** Clear of the bar that sticks to the top of a document. */
const TOP_OFFSET_PX = 96;

function onPage(): DocHeading[] {
  const idFor = headingIds();
  const all: DocHeading[] = [];
  const parts = document.querySelector("#main article.doc-read") ? readingParts() : [];
  parts.flatMap((part) => [...part.querySelectorAll<HTMLElement>("h1, h2, h3")]).forEach((h) => {
    const text = (h.textContent || "").trim();
    if (!text) return;
    if (!h.id) h.id = idFor(text);
    if (!h.style.scrollMarginTop) h.style.scrollMarginTop = "5rem";
    all.push({ id: h.id, text, level: Number(h.tagName[1]) });
  });
  return topSections(all);
}

const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Give it a `key` of the document and when it was saved: it reads the page once. */
export function DocSections({ title, first = [], indent }: { title: string; /** What the server read from the text. */ first?: DocHeading[]; indent: string }) {
  const [sections, setSections] = useState(first);
  const [at, setAt] = useState("");
  useBrowserLayoutEffect(() => setSections(onPage()), []);

  // The last one whose top has passed the bar; the last of all once the end of the text is on screen.
  useEffect(() => {
    if (sections.length === 0) return;
    let frame = 0;
    const look = () => {
      frame = 0;
      const top = paneTop() + TOP_OFFSET_PX;
      let now = "";
      for (const s of sections) {
        const el = document.getElementById(s.id);
        if (el && el.getBoundingClientRect().top <= top) now = s.id;
      }
      const end = readingEnd();
      if (now && end !== null && end <= window.innerHeight) now = sections[sections.length - 1].id;
      setAt(now || sections[0].id);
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
  }, [sections]);

  if (sections.length === 0) return null;
  return (
    <ul aria-label={`Sections of ${title}`} className="my-1" style={{ marginLeft: indent }}>
      {sections.map((s) => {
        const current = s.id === at;
        return (
          <li key={s.id}>
            <a
              href={`#${s.id}`}
              aria-current={current ? "location" : undefined}
              className={`flex min-h-7 items-center border-l-2 py-1 pl-3 pr-2 text-[0.8125rem] leading-snug pointer-coarse:min-h-11 ${
                current ? "border-compass-500 font-medium text-compass-700" : "border-slate-200 text-slate-500 hover:border-slate-300 hover:text-slate-800"
              }`}
            >
              <span className="min-w-0 break-words">{s.text}</span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}
