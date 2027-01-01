"use client";

// A table in a document (1.36.0, STYLEGUIDE.md "Tables in a document"): calm
// until it is long. Ten rows or more get a box to filter them; a heading sorts
// its column, smallest first, then largest first, then as it was written. The
// heading row stays in view while a long table is read, and an edge with
// columns past it has a shadow.
//
// Filtering and sorting move the rows that are on the page, so whatever is in
// the cells (links, code, chips) keeps working. lib/md-marks says which row
// stood where.

import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type HTMLAttributes, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Search } from "lucide-react";
import { controlClass } from "@/components/form";
import { paneTop } from "@/lib/pane";
import { useEdgeFade } from "./edge-fade";

/** From this many rows a table has a filter box. */
export const FILTER_FROM = 10;

type Sort = { col: number; dir: 1 | -1 } | null;
const SortContext = createContext<{ sort: Sort; toggle: (col: number) => void } | null>(null);

const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

const MONTH = /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i;

/** What a cell counts as when it is sorted: one number ("$1,200", "15 days"), a date, or NaN for words. */
function amount(s: string): number {
  if (/^[^\p{L}\d-]*-?\d[\d.,]*[^\d]*$/u.test(s)) return parseFloat(s.replace(/[^0-9.-]/g, ""));
  return /^\d{4}-\d\d-\d\d|^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(s) || (MONTH.test(s) && /\b\d{4}\b/.test(s)) ? Date.parse(s) : NaN;
}

function compare(a: HTMLTableRowElement, b: HTMLTableRowElement, col: number, dir: 1 | -1): number {
  const av = a.cells[col]?.textContent?.trim() ?? "";
  const bv = b.cells[col]?.textContent?.trim() ?? "";
  const an = amount(av);
  const bn = amount(bv);
  const by = !Number.isNaN(an) && !Number.isNaN(bn) ? an - bn : av.localeCompare(bv, undefined, { sensitivity: "base", numeric: true });
  return dir * by || Number(a.dataset.row) - Number(b.dataset.row);
}

/**
 * Keeps the heading row in view in a table that scrolls sideways. There
 * `position: sticky` can't: the box that scrolls sideways is the one it would
 * stick to. So the row is moved as the page scrolls; a table that fits its
 * column sticks by CSS alone (`.md-table-fits` in globals.css).
 */
function useHeadInView(box: React.RefObject<HTMLDivElement | null>, children: ReactNode) {
  useEffect(() => {
    const el = box.current;
    const table = el?.querySelector("table");
    const head = table?.tHead;
    if (!el || !table || !head) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const fits = table.offsetWidth <= el.clientWidth + 1;
      el.classList.toggle("md-table-fits", fits);
      // Under the bar with the title, on a page that has one, and a little behind it so no row shows between.
      // A document beside the page scrolls in its own panel, under the panel's bar.
      const panel = el.closest<HTMLElement>("[data-beside]");
      const bar = Math.max(0, ((panel ?? document).querySelector<HTMLElement>(panel ? "[data-beside-bar]" : '[aria-label="Document bar"]')?.offsetHeight ?? 0) - 2);
      el.style.setProperty("--md-head-top", `${bar}px`);
      let by = 0;
      if (!fits) {
        const at = table.getBoundingClientRect();
        const top = (panel ? panel.getBoundingClientRect().top : paneTop()) + bar;
        by = Math.min(Math.max(0, top - at.top), Math.max(0, at.height - head.offsetHeight * 2));
      }
      head.style.transform = by ? `translateY(${Math.round(by)}px)` : "";
    };
    const ask = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    document.addEventListener("scroll", ask, { capture: true, passive: true });
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(ask);
    ro?.observe(el);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      document.removeEventListener("scroll", ask, { capture: true });
      ro?.disconnect();
    };
  }, [box, children]);
}

export function FilterTable({ rows, children }: { /** How many rows it has (lib/md-marks). */ rows: number; children: ReactNode }) {
  const box = useEdgeFade<HTMLDivElement>();
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(rows);
  const [sort, setSort] = useState<Sort>(null);
  const words = query.trim();
  useHeadInView(box, children);

  useBeforePaint(() => {
    const body = box.current?.querySelector("tbody");
    if (!body) return;
    const all = Array.from(body.querySelectorAll<HTMLTableRowElement>(":scope > tr"));
    if (all.length > 1 && all.every((r) => r.dataset.row !== undefined)) {
      const want = [...all].sort((a, b) => (sort ? compare(a, b, sort.col, sort.dir) : Number(a.dataset.row) - Number(b.dataset.row)));
      if (want.some((r, i) => r !== all[i])) want.forEach((r) => body.appendChild(r));
    }
    const q = words.toLowerCase();
    let n = 0;
    for (const r of all) {
      const match = !q || (r.textContent ?? "").toLowerCase().includes(q);
      r.style.display = match ? "" : "none";
      if (match) n++;
    }
    setShown(n);
  }, [words, sort, children, box]);

  const toggle = (col: number) => setSort((s) => (s?.col !== col ? { col, dir: 1 } : s.dir === 1 ? { col, dir: -1 } : null));

  return (
    <SortContext.Provider value={{ sort, toggle }}>
      <div className="doc-wide md-filter-table my-4">
        {rows >= FILTER_FROM && (
          <div className="mb-2 flex items-center gap-3 print:hidden">
            <span className="relative">
              <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Escape" || !query) return;
                  e.stopPropagation();
                  setQuery("");
                }}
                placeholder="Filter rows…"
                aria-label="Filter rows"
                className={controlClass(false, "w-48 rounded-md py-1 pl-7 pr-2 text-xs pointer-coarse:py-2.5 pointer-coarse:text-base")}
              />
            </span>
            <span className="text-xs tabular-nums text-slate-500" aria-live="polite">
              {words ? `${shown} of ${rows} rows` : `${rows} rows`}
            </span>
          </div>
        )}
        {/* On paper a filtered table says that it is one. */}
        {words && (
          <p className="my-0! hidden text-xs text-slate-500 print:block" data-not-text>
            {shown} of {rows} rows, filtered by “{words}”.
          </p>
        )}
        <div className="edge-fade-frame md-table-frame relative">
          <div ref={box} className="md-table-box">
            <table>{children}</table>
          </div>
        </div>
      </div>
    </SortContext.Provider>
  );
}

const SAID = { 1: "ascending", "-1": "descending" } as const;

/** A heading cell. In a table that can be sorted the words are the button, as long as they hold no link of their own. */
export function DocTh({ col, linked, children, ...rest }: HTMLAttributes<HTMLTableCellElement> & { col?: number; linked?: boolean }) {
  const ctx = useContext(SortContext);
  if (!ctx || col === undefined) return <th {...rest}>{children}</th>;
  const dir = ctx.sort?.col === col ? ctx.sort.dir : 0;
  const Icon = dir === 1 ? ArrowUp : dir === -1 ? ArrowDown : ArrowUpDown;
  const icon = <Icon className={`md-sort-icon h-3.5 w-3.5 shrink-0 ${dir ? "text-compass-600" : ""}`} aria-hidden />;
  const sorted = dir ? SAID[`${dir}`] : undefined;
  return (
    <th scope="col" {...rest} aria-sort={sorted}>
      {linked ? (
        <span className="inline-flex items-center gap-1">
          <span>{children}</span>
          <button type="button" onClick={() => ctx.toggle(col)} aria-label="Sort by this column" className="md-sort">
            {icon}
          </button>
        </span>
      ) : (
        <button type="button" onClick={() => ctx.toggle(col)} className="md-sort">
          <span>{children}</span>
          {icon}
        </button>
      )}
    </th>
  );
}
