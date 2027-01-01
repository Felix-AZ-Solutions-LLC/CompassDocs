"use client";

// The rows of a space's layout on screen (1.37.0): the first page comes with
// the page itself, the rest as they are asked for (GET
// /api/spaces/[id]/documents). Another filter, sort or layout is another list:
// the one on screen stays, dimmed, until its first page is there. After a
// change (router.refresh) as many rows are read again as were on screen.

import { useCallback, useEffect, useRef, useState } from "react";
import { listKey, MOST, PAGE, type IndexDoc, type ListPage, type ListQuery, type SpaceDoc } from "@/lib/space-list-shared";

/** First pages the server sent, by listKey. */
export type FirstPages = Record<string, ListPage<IndexDoc> | ListPage>;

interface Held<D extends IndexDoc> {
  key: string;
  page: ListPage<D>;
}

export interface SpaceList<D extends IndexDoc> {
  /** null until there is something to draw. */
  page: ListPage<D> | null;
  /** The rows on screen are of another filter, or being read again. */
  stale: boolean;
  /** More rows are on their way. */
  busy: boolean;
  failed: boolean;
  more: () => void;
}

const joined = <D extends IndexDoc>(a: ListPage<D>, b: ListPage<D>): ListPage<D> => {
  const name = (p: ListPage<D>, i: number) => `${p.docs[i].id}:${p.under?.[i] ?? ""}`;
  // Somebody saved a document meanwhile: it may come twice.
  const have = new Set(a.docs.map((_, i) => name(a, i)));
  const fresh = b.docs.flatMap((_, i) => (have.has(name(b, i)) ? [] : [i]));
  return {
    docs: [...a.docs, ...fresh.map((i) => b.docs[i])],
    under: a.under && b.under ? [...a.under, ...fresh.map((i) => b.under![i])] : a.under,
    rows: a.rows + b.rows,
    next: b.next,
    handbooks: { ...a.handbooks, ...b.handbooks },
  };
};

export function useSpaceList<D extends IndexDoc = SpaceDoc>(
  spaceId: number,
  query: ListQuery,
  first: FirstPages | undefined,
  /** How many rows to start with (Back to a longer list), and how many at a time. */
  { want = PAGE, step = PAGE, onRows }: { want?: number; step?: number; onRows?: (rows: number) => void } = {}
): SpaceList<D> {
  const key = listKey(query);
  const sent = first?.[key] as ListPage<D> | undefined;
  const [held, setHeld] = useState<Held<D> | null>(sent ? { key, page: sent } : null);
  const [asking, setAsking] = useState<"" | "first" | "more">("");
  const [failed, setFailed] = useState(false);
  const wanted = useRef(Math.min(MOST, want));
  const told = useRef(onRows);
  useEffect(() => {
    told.current = onRows;
  });

  // The page was read again: with the same rows or fewer on screen, its answer is the list.
  const [source, setSource] = useState(first);
  const [again, setAgain] = useState(0);
  if (source !== first) {
    setSource(first);
    if (sent && (held?.key !== key || held.page.rows <= sent.rows)) setHeld({ key, page: sent });
    else setAgain((n) => n + 1);
  }

  const read = useCallback(
    async (offset: number, limit: number, signal: AbortSignal): Promise<ListPage<D>> => {
      const res = await fetch(`/api/spaces/${spaceId}/documents?${key}&offset=${offset}&limit=${limit}`, { signal });
      if (!res.ok) throw new Error();
      return (await res.json()) as ListPage<D>;
    },
    [spaceId, key]
  );

  const current = held?.key === key ? held.page : null;
  const rows = useRef(0);
  rows.current = current?.rows ?? 0;
  const going = useRef<AbortController | null>(null);
  const run = useCallback((what: "first" | "more", job: (signal: AbortSignal) => Promise<void>) => {
    going.current?.abort();
    const stop = new AbortController();
    going.current = stop;
    setAsking(what);
    setFailed(false);
    job(stop.signal)
      .then(() => !stop.signal.aborted && setAsking(""))
      .catch(() => {
        if (stop.signal.aborted) return;
        setFailed(true);
        setAsking("");
      });
  }, []);
  useEffect(() => () => going.current?.abort(), []);

  // A list nobody has sent yet, or one to read again.
  const seenAgain = useRef(0);
  const missing = current === null;
  useEffect(() => {
    const reread = seenAgain.current !== again;
    seenAgain.current = again;
    if (!missing && !reread) return;
    const limit = Math.min(MOST, Math.max(PAGE, rows.current));
    run("first", async (signal) => {
      const page = await read(0, step < PAGE ? Math.max(step, rows.current) : limit, signal);
      if (!signal.aborted) setHeld({ key, page });
    });
  }, [missing, key, again, read, run, step]);

  const more = useCallback(
    (upTo?: number) => {
      if (!current || current.next === null) return;
      const from = current.next;
      run("more", async (signal) => {
        const page = await read(from, Math.min(MOST, upTo ?? step), signal);
        if (signal.aborted) return;
        setHeld((h) => (h?.key === key ? { key, page: joined(h.page, page) } : h));
        if (upTo === undefined) told.current?.(from + page.rows);
      });
    },
    [current, key, read, run, step]
  );
  // Back to a longer list: the rest of it in one go.
  useEffect(() => {
    const missingRows = wanted.current - rows.current;
    wanted.current = 0;
    if (rows.current > 0 && missingRows > 0) more(missingRows);
    // On arrival only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { page: (current ?? held?.page) || null, stale: (current === null && held !== null) || (asking === "first" && current !== null), busy: asking === "more", failed, more: () => (current ? more() : setAgain((n) => n + 1)) };
}
