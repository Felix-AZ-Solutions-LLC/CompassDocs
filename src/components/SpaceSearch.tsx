"use client";

// Search in one space: what is found takes the place of the space's documents
// while there are words in the box, and clearing it brings them back. The
// words are in the address (1.29.0), so Back from a result finds them again;
// arriving with words waits for the results instead of drawing the grid first
// (1.29.5), and a search that fails says so and keeps the grid. The rows are
// the search page's own, the count is of all there are, and the rest of them
// come with "Show more" (1.37.0).

import { useCallback, useEffect, useRef, useState } from "react";
import { text, useListParam, whole } from "@/lib/use-list-state";
import { Button } from "@/components/Button";
import { busyClass, LoadingRow } from "@/components/Spinner";
import { Search, SearchX, X } from "lucide-react";
import { EmptyState, TextInput } from "./form";
import { ResultList } from "./search/Results";
import { MoreRows } from "./space/MoreRows";
import type { SearchHit } from "@/lib/types";

const FIRST = 25;
const STEP = 50;
/** As far as the search itself goes (api/search). */
const LAST = 500;

interface Found {
  q: string;
  hits: SearchHit[];
  total: number;
  limit: number;
}

/** A space's search as state: the box may be drawn anywhere on its page, and its results take the place of `SpaceFound`'s children. */
export function useSpaceSearch(spaceId: number) {
  const [query, setQuery] = useListParam("q", text(), { clears: ["found"] });
  const [want, setWant] = useListParam("found", whole(FIRST));
  const [found, setFound] = useState<Found | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const q = query.trim();
  // Came with words in the address: no list to keep on screen meanwhile.
  const [arriving, setArriving] = useState(q !== "");
  const last = useRef("");

  useEffect(() => {
    setFailed(false);
    if (!q) {
      last.current = "";
      setFound(null);
      setBusy(false);
      setArriving(false);
      return;
    }
    setBusy(true);
    const stop = new AbortController();
    const typed = last.current !== q;
    last.current = q;
    const limit = Math.min(LAST, Math.max(FIRST, want));
    const timer = setTimeout(
      async () => {
        try {
          const res = await fetch(`/api/search?q=${encodeURIComponent(q)}&space_id=${spaceId}&limit=${limit}&total=1`, { signal: stop.signal });
          if (!res.ok) throw new Error();
          const d: { hits: SearchHit[]; total?: number } = await res.json();
          setFound((f) => {
            // More of the same search: what is on screen keeps its place.
            const kept = f?.q === q ? f.hits : [];
            const have = new Set(kept.map((h) => h.id));
            const hits = [...kept, ...d.hits.filter((h) => !have.has(h.id))];
            return { q, hits, total: Math.max(d.total ?? 0, hits.length), limit };
          });
        } catch {
          if (stop.signal.aborted) return;
          setFound((f) => (f?.q === q ? f : null));
          setFailed(true);
        }
        setBusy(false);
        setArriving(false);
      },
      typed ? 250 : 0
    );
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [q, spaceId, attempt, want]);

  const more = useCallback(() => setWant((n) => Math.min(LAST, Math.max(FIRST, n) + STEP)), [setWant]);
  return { query, setQuery, q, found, busy, failed, arriving, more, again: () => setAttempt((n) => n + 1) };
}

export type SpaceSearchState = ReturnType<typeof useSpaceSearch>;

export function SpaceSearchBox({ search, spaceName, placeholder, large = false, className = "" }: { search: SpaceSearchState; spaceName: string; placeholder?: string; /** The front page's own. */ large?: boolean; className?: string }) {
  const { query, setQuery } = search;
  return (
    <div role="search" className={`relative text-slate-900 ${className}`.trim()}>
      <Search className={`pointer-events-none absolute top-1/2 -translate-y-1/2 text-slate-400 ${large ? "left-4 h-5 w-5" : "left-3 h-4 w-4"}`} aria-hidden />
      <TextInput
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={placeholder ?? `Search in ${spaceName}…`}
        aria-label={`Search documents in ${spaceName}`}
        className={large ? `rounded-xl py-3.5 pl-11 text-base shadow-sm max-sm:placeholder:text-sm sm:pl-12 ${query ? "pr-12" : "pr-4"}` : "rounded-xl py-2.5 pl-10 pr-10 shadow-xs"}
      />
      {query && (
        <button
          type="button"
          onClick={() => setQuery("")}
          data-tt="Clear search"
          aria-label="Clear search"
          className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

const n = (x: number) => x.toLocaleString("en-US");

export function SpaceFound({ search, spaceName, children }: { search: SpaceSearchState; spaceName: string; /** The space itself, away while there is a search. */ children: React.ReactNode }) {
  const { q, found, busy, failed, arriving, more, again } = search;
  const rest = found !== null && found.hits.length < found.total && found.limit < LAST;
  return (
    <>
      {failed && !(found && rest) && (
        <div role="alert" className="notice-error mb-4 flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm">
          <span className="min-w-0 flex-1">Couldn&rsquo;t search {spaceName}.</span>
          <Button variant="secondary" size="sm" onClick={again}>
            Try again
          </Button>
        </div>
      )}
      {arriving && found === null && !failed ? (
        <LoadingRow>Searching…</LoadingRow>
      ) : found === null ? (
        children
      ) : found.hits.length === 0 && !busy ? (
        <EmptyState
          icon={<SearchX />}
          title={<>Nothing in {spaceName} matches “{q}”</>}
          body="Try fewer words, or search every space instead."
          action={{ href: `/search?q=${encodeURIComponent(q)}`, label: "Search all spaces", icon: <Search /> }}
        />
      ) : (
        <section aria-label="Search results">
          <p role="status" className="mb-3 text-sm text-slate-500">
            {found.q !== q
              ? "Searching…"
              : found.hits.length < found.total
                ? `Showing ${n(found.hits.length)} of ${n(found.total)} results in ${spaceName}`
                : `${n(found.total)} result${found.total === 1 ? "" : "s"} in ${spaceName}`}
          </p>
          <div aria-busy={found.q !== q || undefined} className={busyClass(found.q !== q)}>
            <ResultList query={found.q} hits={found.hits} files={[]} />
          </div>
          {rest && found.q === q && <MoreRows onMore={failed ? again : more} busy={busy} failed={failed} auto={false} />}
          {!rest && found.q === q && found.hits.length < found.total && <p className="py-4 text-center text-sm text-slate-500">Add a word to the search to find the rest.</p>}
        </section>
      )}
    </>
  );
}
