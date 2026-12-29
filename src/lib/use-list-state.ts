"use client";

// A list's state in the address (1.29.0, STYLEGUIDE §Lists keep their place), so Back, a reload and a shared link
// all show the list as it was. A drop-in for useState:
//
//   const [tab, setTab] = useListParam("tab", oneOf(["queue", "sent"], "queue"), { clears: ["q"] });
//   const [q, setQ] = useListParam("q", text());
//
// Every change replaces the history entry, never adds one: Back leaves the list, it doesn't undo a filter.
//
//   - The value is this component's own state, so typing never waits for anything; the address follows, for typing
//     once it pauses (or at the next click, so a row opened mid-word still comes back filtered).
//   - The address is written with the history API Next listens to: useSearchParams everywhere sees it and nothing
//     is fetched. A list the server filters passes `go` (router.replace) and gets its rows that way.
//   - Anything else that changes the address (Back, a link to the same page) is taken over here.
//   - The first render reads useSearchParams, which the server fills from the same address.

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { withParams, type ListParam } from "./list-params";

export * from "./list-params";

/** How long typing rests before the address follows. */
export const TYPING_PAUSE_MS = 300;

export interface ListParamOptions {
  /** Other parameters that start over when this one changes: a tab's own filters, the page number. */
  clears?: string[];
  /** The server draws the rows from the address: called with the new one (`router.replace(href, { scroll: false })`). */
  go?: (href: string) => void;
}

// An address asked of the router isn't in the address bar until the page arrives. A second change meanwhile starts
// from the one asked for, so choosing a category and then a day keeps both.
let asked: { from: string; path: string; search: string } | null = null;
const here = () => window.location.pathname + window.location.search;

function writeAddress(changes: Record<string, string | null>, go?: (href: string) => void) {
  const { pathname, search, hash } = window.location;
  const base = go && asked?.from === here() && asked.path === pathname ? asked.search : search;
  const next = withParams(base, changes);
  if (next === (base || "")) return;
  if (go) {
    asked = { from: here(), path: pathname, search: next };
    go(`${pathname}${next}`);
  } else {
    // null: Next fills in its own state and tells useSearchParams. Passing history.state back would hide it from Next.
    window.history.replaceState(null, "", `${pathname}${next}${hash}`);
  }
}

const cleared = (o: ListParamOptions) => Object.fromEntries((o.clears ?? []).map((k) => [k, null]));

export function useListParam<T>(key: string, param: ListParam<T>, options: ListParamOptions = {}): [T, (next: T | ((prev: T) => T)) => void] {
  const params = useSearchParams();
  const [value, setValue] = useState<T>(() => param.read(params?.get(key)));

  const latest = useRef({ param, options, value });
  latest.current.param = param;
  latest.current.options = options;
  // The parameter as last seen in the address, what this hook wrote and has not seen there yet, and what waits for
  // the typing to pause.
  const seen = useRef<string | null>(params?.get(key) ?? null);
  const written = useRef<(string | null)[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const { param, options, value } = latest.current;
    const raw = param.write(value);
    if (written.current.at(-1) !== raw) written.current.push(raw);
    writeAddress({ [key]: raw, ...cleared(options) }, options.go);
  }, [key]);

  const set = useCallback(
    (next: T | ((prev: T) => T)) => {
      const l = latest.current;
      const v = typeof next === "function" ? (next as (prev: T) => T)(l.value) : next;
      if (Object.is(v, l.value)) return;
      l.value = v;
      setValue(v);
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      if (l.param.typed) {
        timer.current = setTimeout(flush, TYPING_PAUSE_MS);
        // The rows are narrowed at once, so the page number goes at once too.
        if (!l.options.go) writeAddress(cleared(l.options));
      } else flush();
    },
    [flush]
  );

  useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get(key);
    const mine = written.current.lastIndexOf(raw);
    const known = raw === seen.current;
    seen.current = raw;
    if (mine >= 0) {
      written.current.splice(0, mine + 1);
      return;
    }
    if (known) return;
    // Back, or a link to this same page.
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    written.current = [];
    const v = latest.current.param.read(raw);
    latest.current.value = v;
    setValue(v);
  }, [params, key]);

  useEffect(() => {
    // Before the click's own handlers: a link would otherwise leave with the last letters unwritten. A list the
    // server filters is showing the rows of the address it has, so there the address is already right.
    const onClick = () => {
      if (timer.current && !latest.current.options.go) flush();
    };
    window.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("click", onClick, true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    };
  }, [flush]);

  return [value, set];
}
