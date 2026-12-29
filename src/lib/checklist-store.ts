// What a reader has ticked, per document, in this browser (1.29.3). One
// record per document (`cdsteps:<document>`: the keys of its steps that are
// done, lib/checklist-steps); never on the server, never in the document.
// Pages with the same document open in two tabs follow each other.

import type { ChecklistStep } from "./checklist-steps";

const PREFIX = "cdsteps:";
/** Before 1.29.3: `cdchk:<document>:<line>:<column>` = "1" (in practice one key for the whole document: see carryOver). */
const OLD_PREFIX = "cdchk:";
const EVENT = "cdc:checklist";
/** The most ticks one document keeps; the oldest go first. */
const MAX_DONE = 2000;

const EMPTY: readonly string[] = [];
/** The last reading of each record, so an unchanged one is the same array (useSyncExternalStore). */
const cache = new Map<string, { raw: string; done: readonly string[] }>();
/** Ticks where storage is off or full: they last as long as the page. */
const memory = new Map<string, readonly string[]>();

const store = (): Storage | null => {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
};

/** The steps done in a document, in the order they were ticked. */
export function doneSteps(doc: string): readonly string[] {
  const held = memory.get(doc);
  if (held) return held;
  let raw: string | null = null;
  try {
    raw = store()?.getItem(PREFIX + doc) ?? null;
  } catch {
    /* storage unavailable */
  }
  if (!raw) return EMPTY;
  const known = cache.get(doc);
  if (known?.raw === raw) return known.done;
  let done: readonly string[] = EMPTY;
  try {
    const v = JSON.parse(raw) as { done?: unknown };
    if (Array.isArray(v?.done)) done = v.done.filter((x): x is string => typeof x === "string").slice(-MAX_DONE);
  } catch {
    /* not ours: nothing is ticked */
  }
  cache.set(doc, { raw, done });
  return done;
}

/** Set what is done in a document (Start over, and its Undo). */
export function setDone(doc: string, done: readonly string[]): void {
  const next = done.slice(-MAX_DONE);
  try {
    const s = store();
    if (!s) throw new Error("no storage");
    if (next.length) s.setItem(PREFIX + doc, JSON.stringify({ v: 1, done: next }));
    else s.removeItem(PREFIX + doc);
    memory.delete(doc);
  } catch {
    memory.set(doc, next);
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
}

export function toggleStep(doc: string, key: string): void {
  const done = doneSteps(doc);
  setDone(doc, done.includes(key) ? done.filter((k) => k !== key) : [...done, key]);
}

export function onChecklistChange(fn: () => void): () => void {
  window.addEventListener(EVENT, fn);
  window.addEventListener("storage", fn);
  return () => {
    window.removeEventListener(EVENT, fn);
    window.removeEventListener("storage", fn);
  };
}

/**
 * Carry a document's old tick over to its step, once, where it can only mean
 * one. The keys were meant to say the line, but a checkbox made from "- [ ]"
 * has none, so every one of them was kept as "0:0": tick one of eight and all
 * eight came back ticked. Which was really done can't be told, and a runbook
 * must not say so, so there the reader starts from none. The old keys go
 * either way.
 */
export function carryOver(doc: string, steps: readonly ChecklistStep[]): void {
  const s = store();
  if (!s) return;
  try {
    const prefix = `${OLD_PREFIX}${doc}:`;
    const old: string[] = [];
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k?.startsWith(prefix)) old.push(k);
    }
    if (!old.length) return;
    const ticked = new Set(old.filter((k) => s.getItem(k) === "1").map((k) => k.slice(prefix.length)));
    const done = doneSteps(doc);
    const only = (x: ChecklistStep) => steps.filter((y) => y.at === x.at).length === 1;
    const add = steps.filter((x) => ticked.has(x.at) && only(x) && !done.includes(x.key)).map((x) => x.key);
    if (add.length) setDone(doc, [...done, ...add]);
    for (const k of old) s.removeItem(k);
  } catch {
    /* storage unavailable: nothing to carry */
  }
}
