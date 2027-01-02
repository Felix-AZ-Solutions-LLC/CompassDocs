"use client";

// Search or ask (1.29.6, STYLEGUIDE §Search or ask). One box: documents and
// files appear as it is typed in, and the AI answers when somebody presses
// Enter or Ask. Typing spends nothing; neither does a link, a reload or Back.

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Clock, Flame, Lightbulb, Search, Sparkles, X } from "lucide-react";
import { flag, text as typedText, useListParam } from "@/lib/use-list-state";
import { Button, iconButtonClass } from "@/components/Button";
import { TextInput } from "./form";
import { MoreRows } from "./space/MoreRows";
import { PageContainer } from "./PageWidth";
import { PageHeader } from "@/components/PageHeader";
import { TypeBadge } from "./Badges";
import { AnswerCard } from "./search/AnswerCard";
import { Failed } from "./search/Failed";
import { FilterMenus } from "./search/FilterMenus";
import { countLine, NothingFound, ResultList, type NextSteps } from "./search/Results";
import { askQuestion, failureOf, keptThread, useThread, type AskFailure } from "@/lib/kept-answers";
import { filtersOf, parseSearchQuery, SEARCH_QUERY_MAX } from "@/lib/search-query";
import type { DocType, SearchHit } from "@/lib/types";
import type { FileHit } from "@/lib/db";

const RECENT_KEY = "cd:ask-recent";
const RECENT_MAX = 6;
/** How long typing rests before the search runs. */
const PAUSE_MS = 250;

function readRecent(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((x) => typeof x === "string").slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}

function writeRecent(list: string[]) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, RECENT_MAX)));
  } catch {
    /* private mode */
  }
}

export interface PopularDoc {
  id: number;
  title: string;
  type: DocType;
  space_name: string;
  space_icon?: string;
}

interface Found {
  q: string;
  hits: SearchHit[];
  files: FileHit[];
  /** How many there are in all: the list may be shorter. */
  total: number;
  filesTotal: number;
  /** How many documents were asked for. */
  limit: number;
  failure?: AskFailure;
  /** "Show more" didn't go through. */
  moreFailed?: boolean;
  /** Words only (while typing): the search by meaning has not run. */
  wordsOnly?: boolean;
}

/** A list's first length and what "Show more" adds, as in a space's own search; the search goes no further than LAST (api/search). */
const FIRST = 25;
const STEP = 50;
const LAST = 500;

const NOTHING = { hits: [], files: [], total: 0, filesTotal: 0, limit: FIRST };

const QUERY = typedText(SEARCH_QUERY_MAX);
const EYEBROW_ROW = "mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500";

export function SearchClient({
  userId,
  ai = false,
  mayAsk = false,
  meaning = false,
  starters = [],
  popular = [],
  spaces = [],
  may = { create: false, request: false, report: false },
}: {
  userId: number;
  /** An AI provider is set up. Without one this is a search page. */
  ai?: boolean;
  /** `?ask=1` came from this app (lib/asked-here): somebody pressed Ask already. */
  mayAsk?: boolean;
  /** Search by meaning is set up: a paid call per search, so never while typing. */
  meaning?: boolean;
  /** Questions made from documents this person finds (lib/starter-questions). */
  starters?: string[];
  /** Most-read documents in the viewer's scope — the first-run state. */
  popular?: PopularDoc[];
  /** The spaces the viewer can open. */
  spaces?: { slug: string; name: string; icon: string }[];
  may?: NextSteps;
}) {
  // The box is the address (?q=), so Back, a reload and a link all show the same search.
  const [query, setQuery] = useListParam("q", QUERY);
  const [askNow, setAskNow] = useListParam("ask", flag());
  const q = query.trim();
  const words = parseSearchQuery(q).text;
  const thread = useThread(userId, q);
  const [found, setFound] = useState<Found | null>(null);
  const [searching, setSearching] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const typing = useRef(false);
  const inFlight = useRef<AbortController | null>(null);

  // This browser's own recent searches (never sent anywhere).
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => setRecent(readRecent()), []);
  const remember = (s: string) => {
    const next = [s, ...readRecent().filter((r) => r !== s)].slice(0, RECENT_MAX);
    writeRecent(next);
    setRecent(next);
  };

  const search = useCallback(async (q: string, wordsOnly: boolean, limit = FIRST) => {
    inFlight.current?.abort();
    const ac = new AbortController();
    inFlight.current = ac;
    setSearching(true);
    const params = new URLSearchParams({ q, files: "1", total: "1", limit: String(limit), ...(wordsOnly && { typed: "1" }) });
    let next: Found;
    try {
      const res = await fetch(`/api/search?${params}`, { signal: ac.signal });
      if (res.ok) {
        const data = await res.json();
        const hits: SearchHit[] = data.hits ?? [];
        const files: FileHit[] = data.files ?? [];
        next = { q, hits, files, total: Math.max(data.total ?? 0, hits.length), filesTotal: Math.max(data.files_total ?? 0, files.length), limit, wordsOnly };
      } else next = { ...NOTHING, q, failure: await failureOf(res, "The search didn't go through. Try again in a moment.") };
    } catch {
      next = { ...NOTHING, q, failure: { message: "The search didn't go through. Check your connection and try again." } };
    }
    // A slow answer never replaces a newer search's.
    if (inFlight.current !== ac) return;
    setFound((was) => {
      if (limit === FIRST || was?.q !== q) return next;
      // More of the same search: what is on screen keeps its place, also when the rest didn't come.
      if (next.failure) return { ...was, moreFailed: true };
      const have = new Set(was.hits.map((h) => h.id));
      return { ...next, hits: [...was.hits, ...next.hits.filter((h) => !have.has(h.id))] };
    });
    setSearching(false);
  }, []);

  useEffect(() => {
    inFlight.current?.abort();
    inFlight.current = null;
    if (!q) {
      setFound(null);
      setSearching(false);
      return;
    }
    const wasTyped = typing.current;
    typing.current = false;
    setSearching(true);
    const t = setTimeout(() => void search(q, wasTyped && meaning), wasTyped ? PAUSE_MS : 0);
    return () => clearTimeout(t);
  }, [q, search, meaning]);
  useEffect(() => () => inFlight.current?.abort(), []);

  /** Somebody asked: Enter, Ask, or a starter. */
  const ask = useCallback(
    (raw: string) => {
      const q = raw.trim().slice(0, SEARCH_QUERY_MAX);
      const question = parseSearchQuery(q).text;
      if (!question) return;
      remember(q);
      const kept = keptThread(userId, q);
      // Asked and answered, or being answered: once is enough. "Ask again" is on the answer.
      if (kept && !kept.turns.at(-1)?.failure) return;
      void askQuestion(userId, q, question, { filters: filtersOf(q) });
    },
    [userId]
  );

  // "?ask=1": the dashboard's Ask, or Ctrl K's. Once, and out of the address, so that a reload or a copied link doesn't ask again.
  useEffect(() => {
    if (!askNow) return;
    setAskNow(false);
    if (ai && mayAsk) ask(query);
  }, [askNow, setAskNow, ai, mayAsk, ask, query]);

  /** Another search, not typed: a filter, a recent one, a starter. */
  const go = (next: string) => {
    typing.current = false;
    setQuery(next);
  };

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!q) return;
    // The whole search now: typing leaves the search by meaning out.
    if (searching || found?.wordsOnly || found?.q !== q) void search(q, false);
    if (ai && words) ask(q);
    else remember(q);
  }

  const shown = found?.q === q || searching ? found : null;
  const listed = (shown?.hits.length ?? 0) + (shown?.files.length ?? 0);
  const total = (shown?.total ?? 0) + (shown?.filesTotal ?? 0);

  return (
    <PageContainer>
      <PageHeader
        icon={ai ? <Sparkles /> : <Search />}
        title={ai ? "Search or ask" : "Search"}
        subtitle={ai ? "Documents appear as you type. Press Enter or Ask for an answer written from them." : "Documents and files appear as you type."}
        className="mb-5"
      />

      <form onSubmit={onSubmit} role="search" className="relative mb-3">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
        <TextInput
          ref={inputRef}
          value={query}
          onChange={(e) => {
            typing.current = true;
            setQuery(e.target.value);
          }}
          autoFocus
          maxLength={SEARCH_QUERY_MAX}
          autoComplete="off"
          enterKeyHint={ai ? "send" : "search"}
          aria-label={ai ? "Ask a question or search by keyword" : "Search by keyword"}
          placeholder={ai ? "Search, or ask a question…" : "Search documents and files…"}
          className="py-2.5 pl-10 pr-11 text-base"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              go("");
              inputRef.current?.focus();
            }}
            data-tt="Clear"
            aria-label="Clear the search"
            className={iconButtonClass("quiet", "sm", "absolute right-2 top-1/2 -translate-y-1/2")}
          >
            <X aria-hidden />
          </button>
        )}
      </form>

      <div className="mb-5">
        <FilterMenus query={query} onChange={go} spaces={spaces} />
      </div>

      {ai && words && !thread && (
        <div className="mb-5 flex items-center gap-3 rounded-xl border border-compass-200 bg-compass-50/70 py-2 pl-4 pr-2 dark:border-compass-500/40">
          <Sparkles className="h-4 w-4 shrink-0 text-compass-600" aria-hidden />
          <span className="min-w-0 flex-1 truncate text-sm text-compass-700">Ask “{words}”</span>
          <Button onClick={() => ask(q)} data-tt="Enter">
            Ask
          </Button>
        </div>
      )}
      {thread && <AnswerCard key={thread.q} user={userId} thread={thread} />}

      {/* First-run state (1.9.3): before a query the page used to be a title,
          one input and up to 1,800px of empty canvas. */}
      {!q && (
        <div className="grid gap-6 @container lg:grid-cols-2">
          {((ai && starters.length > 0) || recent.length > 0) && (
            <div className="space-y-5">
              {ai && starters.length > 0 && (
                <section>
                  <h2 className={EYEBROW_ROW}>
                    <Lightbulb className="h-3.5 w-3.5" aria-hidden /> Try asking
                  </h2>
                  <ul className="space-y-1.5">
                    {starters.map((s) => (
                      <li key={s}>
                        <button
                          type="button"
                          onClick={() => {
                            go(s);
                            ask(s);
                          }}
                          className="w-full rounded-lg border border-slate-200 bg-surface px-3 py-2 text-left text-sm text-slate-700 transition hover:border-compass-300 hover:text-compass-700"
                        >
                          {s}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {recent.length > 0 && (
                <section>
                  <h2 className={EYEBROW_ROW}>
                    <Clock className="h-3.5 w-3.5" aria-hidden /> Your recent searches
                    <button
                      type="button"
                      onClick={() => {
                        writeRecent([]);
                        setRecent([]);
                      }}
                      className="ml-auto font-medium normal-case tracking-normal text-slate-500 hover:text-slate-700"
                    >
                      Clear
                    </button>
                  </h2>
                  <ul className="flex flex-wrap gap-1.5">
                    {recent.map((r) => (
                      <li key={r} className="max-w-full">
                        <button type="button" onClick={() => go(r)} className="max-w-full truncate rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-700 hover:bg-compass-50 hover:text-compass-700">
                          {r}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          )}
          {popular.length > 0 && (
            <section>
              <h2 className={EYEBROW_ROW}>
                <Flame className="h-3.5 w-3.5" aria-hidden /> Most read this month
              </h2>
              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-surface shadow-xs">
                {popular.map((d) => (
                  <li key={d.id}>
                    <Link href={`/doc/${d.id}`} className="group flex items-center gap-3 px-3 py-2.5 transition first:rounded-t-xl last:rounded-b-xl hover:bg-slate-50">
                      <span className="text-base" aria-hidden>
                        {d.space_icon}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-slate-800 group-hover:text-compass-700">{d.title}</span>
                        <span className="block truncate text-xs text-slate-500">{d.space_name}</span>
                      </span>
                      <TypeBadge type={d.type} />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {/* What was found stays on screen while the next letters are searched for. */}
      {q && (
        <div onClick={(e) => (e.target as Element).closest("a") && remember(q)}>
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500" aria-live="polite">
            {!shown ? "Searching…" : shown.failure ? "Matching documents" : countLine(shown.total, shown.filesTotal)}
          </h2>
          {shown && (
            <div aria-busy={searching}>
              {shown.failure && !searching && <Failed failure={shown.failure} back={{ q }} onRetry={() => void search(q, false)} />}
              <ResultList query={shown.q} hits={shown.hits} files={shown.files} />
              {listed < total &&
                shown.q === q &&
                (shown.limit < LAST ? (
                  <MoreRows onMore={() => void search(q, shown.wordsOnly === true, Math.min(LAST, shown.limit + STEP))} busy={searching} failed={shown.moreFailed} shown={listed} total={total} auto={false} />
                ) : (
                  <p className="py-4 text-center text-sm text-slate-500">Add a word to the search to find the rest.</p>
                ))}
              {!searching && !shown.failure && total === 0 && <NothingFound key={q} query={q} may={may} onChange={go} />}
            </div>
          )}
        </div>
      )}
    </PageContainer>
  );
}
