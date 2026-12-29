"use client";

// Interactive rich-document blocks rendered from Markdown by MarkdownView:
// Mermaid + PlantUML diagrams, tab groups, decision trees, filterable tables,
// and persistent checklists. Presentation-only siblings (callouts, accordions,
// video/site embeds) live in DocBlocksStatic.tsx so they stay server-rendered.

import { useEffect, useMemo, useRef, useState } from "react";
import { Spinner } from "@/components/Spinner";
import { controlClass } from "@/components/form";
import { RotateCcw, ArrowLeft, Search, ArrowUpDown } from "lucide-react";
import { parseDecisionTree } from "@/lib/doc-blocks";
import { Lightbox } from "./Lightbox";

function isDarkTheme(): boolean {
  const t = document.documentElement.getAttribute("data-theme");
  if (t) return t === "dark";
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
}

/** Re-render when the app theme toggles (data-theme on <html>). */
function useDarkTheme(): boolean {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    setDark(isDarkTheme());
    const obs = new MutationObserver(() => setDark(isDarkTheme()));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => obs.disconnect();
  }, []);
  return dark;
}

// --- Mermaid ------------------------------------------------------------------

let mermaidSeq = 0;

export function MermaidBlock({ code }: { code: string }) {
  const dark = useDarkTheme();
  const [svg, setSvg] = useState("");
  const [error, setError] = useState("");
  const [zoomed, setZoomed] = useState(false);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const mermaid = (await import("mermaid")).default;
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          theme: dark ? "dark" : "default",
          fontFamily: "inherit",
        });
        const { svg } = await mermaid.render(`cd-mermaid-${++mermaidSeq}`, code);
        if (alive) {
          setSvg(svg);
          setError("");
        }
      } catch (e: any) {
        if (alive) setError(e?.message || "Couldn't render this diagram.");
      }
    })();
    return () => {
      alive = false;
    };
  }, [code, dark]);

  if (error) {
    return (
      <div className="notice-warn my-4 rounded-lg border px-4 py-3 text-sm">
        <strong>Mermaid:</strong> {error.split("\n")[0]}
      </div>
    );
  }
  if (!svg) {
    return (
      <div className="my-4 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-6 text-sm text-slate-500">
        <Spinner /> Rendering diagram…
      </div>
    );
  }
  return (
    <>
      {/* The scroll container is an inner wrapper: a data-tt bubble on an
          overflow-x-auto element is clipped by it (§Tooltips). */}
      <div
        role="button"
        tabIndex={0}
        aria-label="Zoom diagram"
        data-tt="Click to zoom"
        className="doc-wide my-4 cursor-zoom-in rounded-lg border border-slate-200 bg-surface p-4 transition hover:border-compass-300"
        onClick={() => setZoomed(true)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setZoomed(true);
          }
        }}
      >
        <div
          className="overflow-x-auto [&_svg]:mx-auto [&_svg]:max-w-full"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      </div>
      <Lightbox open={zoomed} onClose={() => setZoomed(false)} label="Diagram">
        {/* Mermaid SVGs size as width:100% — give them a real width to fill,
            or the shrink-wrapped flex child collapses to its padding. */}
        <div
          className="w-[85vw] max-w-5xl rounded-lg bg-white p-6 shadow-2xl [&_svg]:h-auto [&_svg]:!max-w-full [&_svg]:w-full"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      </Lightbox>
    </>
  );
}

// --- PlantUML -----------------------------------------------------------------

export function PlantUmlBlock({ code }: { code: string }) {
  const dark = useDarkTheme();
  const [src, setSrc] = useState("");
  const [error, setError] = useState("");
  const [zoomed, setZoomed] = useState(false);
  useEffect(() => {
    let alive = true;
    let url = "";
    (async () => {
      try {
        const res = await fetch("/api/plantuml", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code, dark }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data?.error || `Diagram server returned ${res.status}.`);
        }
        const blob = await res.blob();
        url = URL.createObjectURL(blob);
        if (alive) {
          setSrc(url);
          setError("");
        }
      } catch (e: any) {
        if (alive) setError(e?.message || "Couldn't render this diagram.");
      }
    })();
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [code, dark]);

  if (error) {
    return (
      <div className="notice-warn my-4 rounded-lg border px-4 py-3 text-sm">
        <strong>PlantUML:</strong> {error}
      </div>
    );
  }
  if (!src) {
    return (
      <div className="my-4 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-6 text-sm text-slate-500">
        <Spinner /> Rendering diagram…
      </div>
    );
  }
  return (
    <>
      <div
        role="button"
        tabIndex={0}
        aria-label="Zoom PlantUML diagram"
        data-tt="Click to zoom"
        className="doc-wide my-4 cursor-zoom-in rounded-lg border border-slate-200 bg-surface p-4 text-center transition hover:border-compass-300"
        onClick={() => setZoomed(true)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setZoomed(true);
          }
        }}
      >
        <div className="overflow-x-auto">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="PlantUML diagram" className="mx-auto max-w-full" />
        </div>
      </div>
      <Lightbox open={zoomed} onClose={() => setZoomed(false)} label="PlantUML diagram">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt="PlantUML diagram"
          draggable={false}
          className="max-h-[90vh] max-w-[90vw] select-none rounded-lg bg-white p-4 shadow-2xl"
        />
      </Lightbox>
    </>
  );
}

// --- Tabs ---------------------------------------------------------------------

export function DocTabs({ titles, children }: { titles: string[]; children: React.ReactNode }) {
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const panels = Array.from(root.querySelectorAll<HTMLElement>(":scope > .md-tab"));
    panels.forEach((p, i) => {
      p.style.display = i === active ? "" : "none";
    });
  }, [active, children]);

  return (
    <div className="doc-wide my-4 overflow-hidden rounded-lg border border-slate-200">
      <div className="flex flex-wrap gap-1 border-b border-slate-200 bg-slate-50 px-2 pt-2">
        {titles.map((t, i) => (
          <button
            key={i}
            onClick={() => setActive(i)}
            className={`rounded-t-md px-3 py-1.5 text-sm font-medium ${
              i === active
                ? "border border-b-0 border-slate-200 bg-surface text-compass-700"
                : "text-slate-500 hover:text-slate-700"
            }`}
            style={i === active ? { marginBottom: -1 } : undefined}
          >
            {t}
          </button>
        ))}
      </div>
      <div ref={ref} className="px-4 py-1 [&>.md-tab>*:first-child]:mt-3 [&>.md-tab>*:last-child]:mb-3">
        {children}
      </div>
    </div>
  );
}

// --- Decision tree ------------------------------------------------------------

export function DecisionTreeBlock({ code }: { code: string }) {
  const tree = useMemo(() => parseDecisionTree(code), [code]);
  const [path, setPath] = useState<Array<{ node: string; choice: string }>>([]);
  const [outcome, setOutcome] = useState<string | null>(null);
  const currentId = path.length ? undefined : tree.start;
  const nodeId = outcome !== null ? null : path.length === 0 ? tree.start : pathTarget();

  function pathTarget(): string {
    const last = path[path.length - 1];
    const node = tree.nodes[last.node];
    const choice = node?.choices.find((c) => c.label === last.choice);
    return choice?.next ?? tree.start;
  }

  if (tree.error) {
    return (
      <div className="notice-warn my-4 rounded-lg border px-4 py-3 text-sm">
        <strong>Decision tree:</strong> {tree.error}
      </div>
    );
  }
  const node = nodeId ? tree.nodes[nodeId] : null;

  function pick(choiceLabel: string) {
    if (!node) return;
    const choice = node.choices.find((c) => c.label === choiceLabel);
    if (!choice) return;
    setPath([...path, { node: node.id, choice: choiceLabel }]);
    if (choice.outcome !== null) setOutcome(choice.outcome);
  }
  function back() {
    if (outcome !== null) setOutcome(null);
    setPath(path.slice(0, -1));
  }
  function restart() {
    setOutcome(null);
    setPath([]);
  }

  return (
    <div className="doc-wide my-4 rounded-lg border border-slate-200 bg-surface p-4 shadow-xs">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-compass-600">
          Decision guide
        </span>
        <span className="flex gap-1">
          {(path.length > 0 || outcome !== null) && (
            <button
              onClick={back}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3 w-3" /> Back
            </button>
          )}
          {path.length > 0 && (
            <button
              onClick={restart}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-50"
            >
              <RotateCcw className="h-3 w-3" /> Start over
            </button>
          )}
        </span>
      </div>

      {path.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-1 text-xs text-slate-500">
          {path.map((p, i) => (
            <span key={i} className="flex items-center gap-1">
              {i > 0 && <span>›</span>}
              <span className="rounded-full bg-slate-100 px-2 py-0.5">
                {tree.nodes[p.node]?.question.replace(/\?$/, "")} → <strong>{p.choice}</strong>
              </span>
            </span>
          ))}
        </div>
      )}

      {outcome !== null ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 dark:border-emerald-800/60 dark:bg-emerald-950/40">
          <div className="text-xs font-semibold uppercase tracking-wider text-emerald-600">
            Recommendation
          </div>
          <p className="mt-1 font-medium text-emerald-900 dark:text-emerald-100">{outcome}</p>
        </div>
      ) : node ? (
        <div>
          <p className="mb-3 font-semibold text-slate-800">{node.question}</p>
          <div className="flex flex-wrap gap-2">
            {node.choices.map((c) => (
              <button
                key={c.label}
                onClick={() => pick(c.label)}
                className="rounded-lg border border-compass-200 bg-compass-50 px-3.5 py-2 text-sm font-medium text-compass-700 hover:bg-compass-100 dark:border-compass-800"
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

// --- Filterable / sortable tables --------------------------------------------

export function FilterTable({ children }: { children: React.ReactNode }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [rowCount, setRowCount] = useState(0);
  const [shown, setShown] = useState(0);
  const [sort, setSort] = useState<{ col: number; dir: 1 | -1 } | null>(null);

  // Filter + sort operate on the live DOM rows, so arbitrary cell content
  // (links, code, chips) keeps working untouched.
  useEffect(() => {
    const tbody = wrapRef.current?.querySelector("tbody");
    if (!tbody) return;
    const rows = Array.from(tbody.querySelectorAll<HTMLTableRowElement>(":scope > tr"));
    setRowCount(rows.length);

    if (sort) {
      const sorted = [...rows].sort((a, b) => {
        const av = a.cells[sort.col]?.textContent?.trim() ?? "";
        const bv = b.cells[sort.col]?.textContent?.trim() ?? "";
        const an = parseFloat(av.replace(/[^0-9.-]/g, ""));
        const bn = parseFloat(bv.replace(/[^0-9.-]/g, ""));
        const numeric = !Number.isNaN(an) && !Number.isNaN(bn) && /\d/.test(av) && /\d/.test(bv);
        return sort.dir * (numeric ? an - bn : av.localeCompare(bv, undefined, { sensitivity: "base" }));
      });
      sorted.forEach((r) => tbody.appendChild(r));
    }

    const q = query.trim().toLowerCase();
    let visible = 0;
    for (const r of rows) {
      const match = !q || (r.textContent ?? "").toLowerCase().includes(q);
      r.style.display = match ? "" : "none";
      if (match) visible++;
    }
    setShown(visible);
  }, [query, sort, children]);

  // Click-to-sort on header cells.
  useEffect(() => {
    const ths = Array.from(wrapRef.current?.querySelectorAll<HTMLTableCellElement>("thead th") ?? []);
    const handlers = ths.map((th, i) => {
      const fn = () =>
        setSort((s) => (s?.col === i ? { col: i, dir: s.dir === 1 ? -1 : 1 } : { col: i, dir: 1 }));
      th.addEventListener("click", fn);
      th.style.cursor = "pointer";
      th.title = "Sort";
      return { th, fn };
    });
    return () => handlers.forEach(({ th, fn }) => th.removeEventListener("click", fn));
  }, [children]);

  const searchable = rowCount >= 4;
  return (
    <div className="doc-wide md-filter-table">
      {searchable && (
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className="relative">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter rows…"
              className={controlClass(false, "w-48 rounded-md py-1 pl-7 pr-2 text-xs")}
            />
          </span>
          <span className="flex items-center gap-1 text-2xs text-slate-500">
            <ArrowUpDown className="h-3 w-3" /> click a header to sort ·{" "}
            {query ? `${shown}/${rowCount} rows` : `${rowCount} rows`}
          </span>
        </div>
      )}
      <div ref={wrapRef} className="overflow-x-auto">
        <table>{children}</table>
      </div>
    </div>
  );
}
