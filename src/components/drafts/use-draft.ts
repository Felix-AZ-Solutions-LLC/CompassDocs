"use client";

// The draft keeper (1.29.0, "Nothing gets lost"; STYLEGUIDE §Kept drafts).
// One hook for every place people write: what is typed is kept in this
// browser every couple of seconds, and offered back on return.
//
//   const draft = useDraft({
//     thing: `doc:${id}`,            // what is being written; null keeps nothing
//     value: { title, body },        // what to keep: plain JSON, no secrets, no files
//     dirty,                         // there is something worth keeping
//     base: doc.updated_at,          // the saved version it started from, if any
//     onRestore: (d) => { markDirty(); setTitle(d.title); setBody(d.body); },
//   });
//   <DraftNotice draft={draft} />    // "We kept what you wrote at 10:42. Restore / Discard"
//   <DraftKept draft={draft} />      // beside a Save button: "Kept on this device 10 s ago"
//   … after a successful save or send: draft.clear();
//
// `dirty` turning false (the text was deleted or undone) removes the draft.
// Restoring while something is already typed swaps the two: the typed text
// becomes the draft on offer, so nothing is lost either way.

import { useCallback, useEffect, useRef, useState } from "react";
import { draftsOpen, dropDrafts, newerSaved, readDrafts, writeDraft, type DraftEntry } from "@/lib/drafts";
import { useDraftOwner } from "./DraftOwner";

/** How long after a change it is kept: at most this much typing can go. */
export const DRAFT_DELAY_MS = 2_000;

export interface DraftOffer {
  /** When it was written (ms). */
  at: number;
  /** What is saved now is newer than what this text started from. */
  stale: boolean;
  /** Files that were attached then, to attach again. */
  files: number;
}

export interface DraftKeeper<T = unknown> {
  /** A draft waiting for an answer (the newest first), or null. */
  offer: DraftOffer | null;
  /** What was put back on this page, until it is saved. */
  restored: DraftOffer | null;
  /** When this page's text was last kept (ms); null while nothing is. */
  keptAt: number | null;
  /** The last try to keep it failed (storage is full or blocked). */
  failed: boolean;
  restore: () => void;
  discard: () => void;
  /**
   * Saved or sent: the draft goes. Where the page stays open after saving
   * (1.29.4), pass what was saved: words typed since then are kept on. With
   * `others`, drafts still on offer stay on offer.
   */
  clear(saved?: T, keep?: { others?: boolean }): void;
  /** Keep it now (before leaving the page on purpose). False when it could not be kept. */
  flush: () => boolean;
  /** Move what is typed to the drafts on offer (before the screen loads something else into its place). */
  setAside: () => boolean;
}

export interface UseDraftOptions<T> {
  thing: string | null;
  value: T;
  dirty: boolean;
  base?: string | null;
  onRestore: (data: T) => void;
  /** Check what was read, as it may be from an older release; null ignores it. */
  parse?: (raw: unknown) => T | null;
  /** How many files are attached: they are not kept, so the notice says to attach them again. */
  files?: number;
  /** Put the newest draft back without asking (a dialog opened again, the way back from signing in), if nothing is typed yet. */
  auto?: boolean | (() => boolean);
  /** Each draft may be a different thing (a second new document): saving one leaves the others on offer. */
  separate?: boolean;
}

function newScreen(): string {
  const a = new Uint8Array(8);
  globalThis.crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
}

interface Pending {
  owner: string;
  thing: string;
  json: string;
  base: string | null;
  files: number;
}

export function useDraft<T>(opts: UseDraftOptions<T>): DraftKeeper<T> {
  const { owner } = useDraftOwner();
  const { thing, dirty } = opts;
  const base = opts.base ?? null;
  const files = opts.files ?? 0;
  const json = JSON.stringify(opts.value) ?? "null";

  const [offers, setOffers] = useState<DraftEntry<T>[]>([]);
  const [restored, setRestored] = useState<DraftOffer | null>(null);
  const [keptAt, setKeptAt] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [turn, setTurn] = useState(0);

  const live = useRef({ opts, json, base, files, offers });
  live.current = { opts, json, base, files, offers };
  const screen = useRef("");
  const lastThing = useRef("");
  const pending = useRef<Pending | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** This page's entry is in storage. */
  const written = useRef(false);
  /** What was just saved or sent: not kept again until it changes. */
  const cleared = useRef<string | null>(null);
  /** A restored draft from before the saved version keeps its own base, so it still says so after a reload. */
  const oldBase = useRef<string | null>(null);
  /** Text was just put back: `dirty` follows with the next render, so "not dirty" doesn't yet mean "deleted". */
  const settling = useRef(false);

  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  const flush = useCallback((): boolean => {
    stop();
    const p = pending.current;
    if (!p) return written.current;
    const at = Date.now();
    const ok = writeDraft(p.owner, p.thing, { s: screen.current, at, base: p.base, files: p.files, data: JSON.parse(p.json) });
    if (ok) {
      pending.current = null;
      written.current = true;
      setKeptAt(at);
    }
    setFailed(!ok);
    return ok;
  }, []);

  const put = useCallback((entry: DraftEntry<T>) => {
    const { opts: o, base: now } = live.current;
    const stale = newerSaved(now, entry.base);
    oldBase.current = stale ? entry.base : null;
    cleared.current = null;
    settling.current = true;
    o.onRestore(entry.data);
    setRestored({ at: entry.at, stale, files: entry.files });
  }, []);

  // On return: what was kept for this thing is offered (or put back at once).
  useEffect(() => {
    if (!owner || !thing) return;
    if (lastThing.current !== thing) {
      lastThing.current = thing;
      screen.current = newScreen();
      written.current = false;
      oldBase.current = null;
      setRestored(null);
      setKeptAt(null);
    }
    const { opts: o, json: now } = live.current;
    const found: DraftEntry<T>[] = [];
    for (const e of readDrafts(owner, thing)) {
      if (e.s === screen.current) continue;
      const data = o.parse ? o.parse(e.data) : (e.data as T);
      // The same text as on the page now: nothing to give back.
      if (data !== null && JSON.stringify(data) !== now) found.push({ ...e, data });
    }
    const first = found[0];
    if (first && !o.dirty && (typeof o.auto === "function" ? o.auto() : o.auto)) {
      writeDraft(owner, thing, { ...first, s: screen.current }, [first.s]);
      written.current = draftsOpen(owner);
      put(first);
      setOffers(found.slice(1));
    } else setOffers(found);
    // Leaving the page, or this thing for another: keep the last words.
    return () => {
      flush();
      pending.current = null;
    };
  }, [owner, thing, flush, put]);

  // While typing: kept a moment after a change, then again as long as it goes on.
  useEffect(() => {
    if (!owner || !thing) return;
    if (json !== cleared.current) cleared.current = null;
    if (!dirty) {
      if (settling.current) return;
      stop();
      pending.current = null;
      setRestored(null);
      if (written.current) {
        dropDrafts(owner, thing, [screen.current]);
        written.current = false;
      }
      setKeptAt(null);
      setFailed(false);
      return;
    }
    settling.current = false;
    if (cleared.current !== null) return;
    pending.current = { owner, thing, json, base: oldBase.current ?? base, files };
    timer.current ??= setTimeout(flush, DRAFT_DELAY_MS);
  }, [owner, thing, json, dirty, base, files, flush, turn]);

  // A closed tab or a phone that puts the page away gets no unmount.
  useEffect(() => {
    const now = () => {
      if (pending.current) flush();
    };
    const hidden = () => document.visibilityState === "hidden" && now();
    window.addEventListener("pagehide", now);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("pagehide", now);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [flush]);

  /** What is typed now, as a draft of its own; null when it could not be kept (or there is nothing). */
  const aside = useCallback((): DraftEntry<T> | null => {
    const { opts: o, json: now, base: b, files: f } = live.current;
    if (!owner || !thing || !o.dirty || now === cleared.current) return null;
    const entry: DraftEntry<T> = { s: newScreen(), at: Date.now(), base: oldBase.current ?? b, files: f, data: JSON.parse(now) as T };
    return writeDraft(owner, thing, entry, [screen.current]) ? entry : null;
  }, [owner, thing]);

  const restore = useCallback(() => {
    const [first, ...rest] = live.current.offers;
    if (!first || !owner || !thing) return;
    const typed = aside();
    stop();
    pending.current = null;
    // The restored text is this page's from now on: kept at once, so a reload right after loses nothing.
    written.current = writeDraft(owner, thing, { ...first, s: screen.current }, [first.s]);
    if (written.current) setKeptAt(first.at);
    setOffers(typed ? [typed, ...rest] : rest);
    put(first);
  }, [owner, thing, aside, put]);

  const discard = useCallback(() => {
    const [first, ...rest] = live.current.offers;
    if (!first || !owner || !thing) return;
    dropDrafts(owner, thing, [first.s]);
    setOffers(rest);
  }, [owner, thing]);

  const clear = useCallback((saved?: T, keep: { others?: boolean } = {}) => {
    stop();
    pending.current = null;
    cleared.current = saved === undefined ? live.current.json : (JSON.stringify(saved) ?? "null");
    oldBase.current = null;
    const others = keep.others || live.current.opts.separate;
    if (owner && thing) dropDrafts(owner, thing, [screen.current, ...(others ? [] : live.current.offers.map((e) => e.s))]);
    written.current = false;
    if (!others) setOffers([]);
    setRestored(null);
    setKeptAt(null);
    setFailed(false);
    // Words typed while it was being saved are not saved: the effect above looks again and keeps them.
    setTurn((n) => n + 1);
  }, [owner, thing]);

  const setAside = useCallback((): boolean => {
    const typed = aside();
    if (!typed) return false;
    stop();
    pending.current = null;
    written.current = false;
    oldBase.current = null;
    setRestored(null);
    setKeptAt(null);
    setOffers((xs) => [typed, ...xs]);
    return true;
  }, [aside]);

  const first = offers[0];
  return {
    offer: first ? { at: first.at, stale: newerSaved(base, first.base), files: first.files } : null,
    restored,
    keptAt,
    failed,
    restore,
    discard,
    clear,
    flush,
    setAside,
  };
}
