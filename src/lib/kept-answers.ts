"use client";

// The answers on the search page (1.29.6): asking the AI, and keeping what
// it said for the history entry it was asked on. Opening a source and coming
// back showed the page again and asked the same question a second time; now
// the answer is still there, and one that was still being written has
// arrived meanwhile.
//
// Kept in this tab only (sessionStorage, for a reload too), under the entry
// the way lib/scroll-memory keeps scroll positions; never sent or stored
// anywhere else. The last few entries, for the person who asked: somebody
// else signing in finds nothing, and signing out forgets them all.

import { useSyncExternalStore } from "react";
import type { AiAnswer } from "./ai";

export interface AskFailure {
  message: string;
  /** The session is over: signing in again is the way on. */
  ended?: boolean;
}

export interface Turn {
  question: string;
  /** Absent while it is being asked, or when it failed. */
  answer?: AiAnswer & { asked?: number | null };
  failure?: AskFailure;
  /** What the asker said of it. */
  helpful?: boolean | null;
}

/** A question and what followed. `q` is the search box as it was: the thread shows while the box says so. */
export interface Thread {
  q: string;
  turns: Turn[];
}

const STORE = "compass-answers";
const KEEP = 10;
const KEEP_CHARS = 400_000;

let owner = 0;
let threads: Map<string, Thread> | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((f) => f());

const isThread = (t: unknown): t is Thread =>
  !!t && typeof (t as Thread).q === "string" && Array.isArray((t as Thread).turns) && (t as Thread).turns.every((x) => typeof x?.question === "string" && typeof x?.answer?.answer === "string");

function load(user: number): Map<string, Thread> {
  if (threads && owner === user) return threads;
  owner = user;
  threads = new Map();
  try {
    const kept = JSON.parse(window.sessionStorage.getItem(STORE) ?? "null");
    if (kept?.user === user && Array.isArray(kept.threads)) for (const [k, t] of kept.threads) if (typeof k === "string" && isThread(t)) threads.set(k, t);
  } catch {
    /* storage off or unreadable: this visit's own memory still works */
  }
  return threads;
}

function save() {
  try {
    // Only what was answered: a question still in the air when the page goes away is asked again by its asker, or not at all.
    const done = [...threads!].map(([k, t]) => [k, { ...t, turns: t.turns.filter((x) => x.answer) }] as const).filter(([, t]) => t.turns.length);
    let kept = done.slice(-KEEP);
    while (kept.length > 1 && JSON.stringify(kept).length > KEEP_CHARS) kept = kept.slice(1);
    window.sessionStorage.setItem(STORE, JSON.stringify({ user: owner, threads: kept }));
  } catch {
    /* full or off */
  }
}

function put(user: number, key: string, t: Thread) {
  const all = load(user);
  all.delete(key); // to the end: the oldest go first
  all.set(key, t);
  for (const k of [...all.keys()].slice(0, Math.max(0, all.size - KEEP * 2))) all.delete(k);
  save();
  tell();
}

/** Signing out (components/drafts/sign-out). */
export function forgetAnswers(): void {
  threads = null;
  owner = 0;
  try {
    window.sessionStorage.removeItem(STORE);
  } catch {
    /* nothing to forget */
  }
  tell();
}

/** The history entry on screen: its own key, else (an older browser) the search itself. */
const entryOf = (q: string): string =>
  (window as { navigation?: { currentEntry?: { key?: string } | null } }).navigation?.currentEntry?.key ?? `q:${q.trim()}`;

export function keptThread(user: number, q: string): Thread | null {
  const t = load(user).get(entryOf(q));
  return t && t.q.trim() === q.trim() ? t : null;
}

const subscribe = (f: () => void) => (listeners.add(f), () => void listeners.delete(f));
/** The thread for what the box says, on this history entry. */
export function useThread(user: number, q: string): Thread | null {
  return useSyncExternalStore(subscribe, () => keptThread(user, q), () => null);
}

/** The server's own words when it refused (a rate limit says to slow down); plain ones when it only broke. */
export async function failureOf(res: Response, fallback: string): Promise<AskFailure> {
  if (res.status === 401) return { message: "Your session has ended.", ended: true };
  const body = res.status < 500 ? await res.json().catch(() => null) : null;
  return { message: typeof body?.error === "string" && body.error ? body.error : fallback };
}

/**
 * Puts a question to the AI and keeps what comes back, wherever the person
 * is by then. A follow-up goes after the turns there are (`turns`), with the
 * filters of the first question; asking again after a failure replaces it.
 */
export async function askQuestion(user: number, q: string, question: string, { filters = "", turns = [] as Turn[] } = {}): Promise<void> {
  const key = entryOf(q);
  const asking: Turn = { question };
  put(user, key, { q, turns: [...turns, asking] });
  const finish = (turn: Turn) => {
    const t = load(user).get(key);
    if (owner !== user || !t?.turns.includes(asking)) return; // signed out, or asked something else since
    put(user, key, { ...t, turns: t.turns.map((x) => (x === asking ? turn : x)) });
  };
  try {
    const res = await fetch("/api/ai-search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        question: `${question} ${filters}`.trim(),
        ...(turns.length && { earlier: turns.filter((t) => t.answer).slice(-4).map((t) => ({ question: t.question, answer: t.answer!.answer.slice(0, 1500) })) }),
      }),
    });
    if (res.ok) finish({ question, answer: await res.json() });
    else finish({ question, failure: await failureOf(res, "Something went wrong while asking. Try again in a moment.") });
  } catch {
    finish({ question, failure: { message: "Something went wrong while asking. Check your connection and try again." } });
  }
}

/** "Was this right?" on one answer. */
export function rateTurn(user: number, q: string, index: number, helpful: boolean | null) {
  const t = keptThread(user, q);
  if (t) put(user, entryOf(q), { ...t, turns: t.turns.map((x, i) => (i === index ? { ...x, helpful } : x)) });
}
