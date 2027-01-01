"use client";

// The headings of a text being read, and a table of contents made of them,
// from the rendered H1–H3. Ids are assigned here (the markdown pipeline
// doesn't emit them), so a deep link to a heading is also landed here, once
// the ids exist.
//
// A document's own page has its contents in the bar at the bottom
// (components/doc/ReadingBar, 1.37.0), which uses `useHeadings`. The list
// drawn here is the help center's article, hidden for fewer than two
// headings, in two placements chosen through context:
//   "card" — a collapsible card above the body, open by default and
//            remembered per browser. Narrow screens, where there is no rail.
//   "rail" — rail furniture beside the article, capped at half the viewport
//            with its own scroll.
// Both mark the heading you are reading as you scroll (aria-current).

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { chipClass } from "@/components/Chip";
import { ChevronRight, TableOfContents } from "lucide-react";
import { headingIds } from "@/lib/heading-slug";
import { usePanelCollapse } from "@/lib/use-panel-collapse";
import { openHeading } from "@/lib/open-heading";
import { paneTop } from "@/lib/pane";
import { readingEnd, readingParts } from "@/lib/reading-area";

export interface TocItem {
  id: string;
  text: string;
  level: 1 | 2 | 3;
}

export type TocPlacement = "card" | "rail";
export const TocPlacementContext = createContext<TocPlacement>("card");

/** Loose match so "Production Deployment SOP" == "# Production Deployment SOP". */
function sameHeading(a: string, b: string): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").replace(/[^\p{L}\p{N} ]/gu, "").trim();
  return norm(a) !== "" && norm(a) === norm(b);
}

/** Clear of the sticky doc bar; the same offset the headings scroll to. */
const TOP_OFFSET_PX = 96;

/** The headings of the text being read (lib/reading-area), with ids, plus the one in view; `begun` once the first, or the end, has been reached. */
export function useHeadings(title?: string): { items: TocItem[]; active: string; begun: boolean } {
  const [items, setItems] = useState<TocItem[]>([]);
  const [active, setActive] = useState("");
  const [begun, setBegun] = useState(false);
  const landed = useRef(false);

  useEffect(() => {
    const parts = readingParts();
    if (parts.length === 0) return;
    const idFor = headingIds();
    const found: TocItem[] = [];
    parts.flatMap((part) => [...part.querySelectorAll<HTMLElement>("h1, h2, h3")]).forEach((h) => {
      const text = (h.textContent || "").trim();
      if (!text) return;
      if (!h.id) h.id = idFor(text);
      // Keep jumps clear of the sticky doc bar.
      h.style.scrollMarginTop = "5rem";
      found.push({ id: h.id, text, level: Number(h.tagName[1]) as 1 | 2 | 3 });
    });
    // Most documents open with `# Title` repeating the title already shown in
    // the masthead. Drop that leading duplicate from the outline — but only
    // that one, and only when it really is the title, so documents that use
    // H1s as real sections keep them. The heading still gets its id above, so
    // existing #anchor links keep working.
    const listed =
      found[0]?.level === 1 && title && sameHeading(found[0].text, title) ? found.slice(1) : found;
    setItems(listed);

    // A deep link arrived before the ids existed, so the browser could not
    // land it. Now it can — once, and never after the person has scrolled.
    if (!landed.current && window.location.hash.length > 1) {
      landed.current = true;
      let id = "";
      try {
        id = decodeURIComponent(window.location.hash.slice(1));
      } catch {
        id = window.location.hash.slice(1);
      }
      const target = found.find((f) => f.id === id);
      if (target) openHeading(target.id);
    }
  }, [title]);

  // The current heading: the last one whose top has passed the sticky bar.
  // A scroll listener rather than an IntersectionObserver because "last
  // passed" is a question about order, which the observer cannot answer on
  // its own for headings that have scrolled far above the viewport.
  useEffect(() => {
    if (items.length === 0) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      let current = items[0].id;
      let reached = false;
      const top = paneTop() + TOP_OFFSET_PX;
      for (const it of items) {
        const el = document.getElementById(it.id);
        // In a tab that isn't the one shown, or a closed accordion: nowhere on the page.
        if (!el || el.getClientRects().length === 0) continue;
        if (el.getBoundingClientRect().top > top) break;
        current = it.id;
        reached = true;
      }
      // When the end of the article is on screen the last heading may never
      // reach the bar (a short closing section cannot scroll that far), but
      // it is what the person is reading.
      const end = readingEnd();
      if (end !== null && end <= window.innerHeight) {
        current = items[items.length - 1].id;
        reached = true;
      }
      setActive((prev) => (prev === current ? prev : current));
      setBegun(reached);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    // The app shell scrolls `#main`, not the window, so listen in the
    // capture phase on the document: every scroll container reports there.
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      document.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("resize", onScroll);
    };
  }, [items]);

  return { items, active, begun };
}

export function DocToc({ title }: { title?: string }) {
  const placement = useContext(TocPlacementContext);
  const { items, active } = useHeadings(title);
  // Remembered per browser, like the Attachments / Related-documents panels.
  const [open, toggleOpen] = usePanelCollapse("toc", true);

  if (items.length < 2) return null;

  const list = (
    <ol className={placement === "rail" ? "max-h-[50vh] overflow-y-auto border-l border-slate-200" : "border-t border-slate-100 px-4 py-2.5"}>
      {items.map((it, i) => {
        const current = it.id === active;
        return (
          <li key={`${it.id}-${i}`} style={{ paddingLeft: `${(it.level - 1) * (placement === "rail" ? 0.75 : 1.1)}rem` }}>
            <a
              href={`#${it.id}`}
              aria-current={current ? "location" : undefined}
              className={
                placement === "rail"
                  ? `-ml-px block truncate border-l-2 py-1 pl-3 pr-1 text-sm ${
                      current
                        ? "border-compass-500 font-medium text-compass-700"
                        : "border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900"
                    }`
                  : `block truncate rounded-sm px-1.5 py-1 text-sm ${
                      current
                        ? "bg-compass-50 font-medium text-compass-700"
                        : "text-slate-600 hover:bg-slate-50 hover:text-compass-700"
                    }`
              }
            >
              {it.text}
            </a>
          </li>
        );
      })}
    </ol>
  );

  if (placement === "rail") {
    return (
      <nav aria-label="Table of contents">
        <button
          type="button"
          onClick={toggleOpen}
          aria-expanded={open}
          className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 hover:text-slate-700"
        >
          <TableOfContents className="h-3.5 w-3.5" aria-hidden />
          On this page
          <span className={chipClass("neutral", "sm")}>{items.length}</span>
          <ChevronRight
            className={`h-3.5 w-3.5 text-slate-400 transition-transform ${open ? "rotate-90" : ""}`}
            aria-hidden
          />
        </button>
        {open && <div className="mt-2">{list}</div>}
      </nav>
    );
  }

  return (
    <nav
      aria-label="Table of contents"
      // Hugs the reading measure (inherited from the page-width container)
      // instead of spanning a 2,000px column above an 800px text block.
      className="mb-5 max-w-[var(--doc-measure,none)] rounded-xl border border-slate-200 bg-surface"
    >
      <button
        type="button"
        onClick={toggleOpen}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:text-slate-800"
      >
        <TableOfContents className="h-4 w-4 text-slate-400" aria-hidden />
        Table of contents
        <span className={chipClass("neutral")}>{items.length}</span>
        <ChevronRight
          className={`ml-auto h-4 w-4 text-slate-400 transition-transform ${open ? "rotate-90" : ""}`}
          aria-hidden
        />
      </button>
      {open && list}
    </nav>
  );
}
