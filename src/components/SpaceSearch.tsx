"use client";

// Search box scoped to a single space: results replace the document grid
// while a query is active, and clearing the box brings the grid back.

import { useEffect, useRef, useState } from "react";
import { text, useListParam } from "@/lib/use-list-state";
import { chipClass } from "@/components/Chip";
import Link from "next/link";
import { Search, SearchX, X } from "lucide-react";
import { TypeBadge } from "./Badges";
import { EmptyState, TextInput } from "./form";
import { safeSnippet } from "@/lib/snippet";

interface Hit {
  id: number;
  title: string;
  type: string;
  status: string;
  snippet: string;
}

// ts_headline output is raw document text — escape it (keeping only <mark>)
// before injecting, or a doc author's HTML becomes stored XSS.
function Snippet({ html }: { html: string }) {
  return (
    <p
      className="mt-1 text-sm text-slate-500 [&_mark]:rounded-sm [&_mark]:px-0.5"
      dangerouslySetInnerHTML={{ __html: safeSnippet(html) }}
    />
  );
}

export function SpaceSearch({
  spaceId,
  spaceName,
  children,
}: {
  spaceId: number;
  spaceName: string;
  /** The normal space content, hidden while a search is active. */
  children: React.ReactNode;
}) {
  const [query, setQuery] = useListParam("q", text());
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    const q = query.trim();
    if (!q) {
      setHits(null);
      setBusy(false);
      return;
    }
    setBusy(true);
    timer.current = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(q)}&space_id=${spaceId}&limit=25`
        );
        if (res.ok) setHits((await res.json()).hits);
      } finally {
        setBusy(false);
      }
    }, 250);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [query, spaceId]);

  return (
    <>
      <div className="relative mb-6">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <TextInput
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Search in ${spaceName}…`}
          aria-label={`Search documents in ${spaceName}`}
          className="rounded-xl py-2.5 pl-10 pr-10 shadow-xs"
        />
        {query && (
          <button
            onClick={() => setQuery("")}
            data-tt="Clear search"
            aria-label="Clear search"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {hits === null ? (
        children
      ) : (
        <div>
          <p className="mb-3 text-sm text-slate-500">
            {busy ? "Searching…" : `${hits.length} result${hits.length === 1 ? "" : "s"} in ${spaceName}`}
          </p>
          {hits.length === 0 && !busy ? (
            <EmptyState
              icon={<SearchX />}
              title={<>Nothing in {spaceName} matches “{query.trim()}”</>}
              body="Try fewer words, or search every space instead."
              action={{ href: `/search?q=${encodeURIComponent(query.trim())}`, label: "Search all spaces", icon: <Search /> }}
            />
          ) : (
            <ul className="space-y-2">
              {hits.map((h) => (
                <li key={h.id}>
                  <Link
                    href={`/doc/${h.id}`}
                    className="block rounded-xl border border-slate-200 bg-surface p-4 shadow-xs transition hover:border-compass-300"
                  >
                    <span className="flex items-center gap-2">
                      <TypeBadge type={h.type as any} />
                      <span className="font-semibold text-slate-900">{h.title}</span>
                      {h.status === "draft" && (
                        <span className={chipClass("neutral")}>draft</span>
                      )}
                    </span>
                    <Snippet html={h.snippet} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
}
