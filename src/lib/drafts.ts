// The draft keeper's storage (1.29.0, "Nothing gets lost"; STYLEGUIDE
// §Kept drafts). What someone is writing is kept in this browser until it is
// saved, sent or discarded. The React half is components/drafts/use-draft;
// this module is free of React so tests can run it.
//
//   compass-draft:<owner>:<thing>   { v, o, entries: [{ s, at, base, files, data }] }
//
// - Owner: `u<id>` a signed-in account, `c<id>` a customer portal contact.
//   Signing out removes every draft of that kind (forgetDrafts), and someone
//   else signing in on a shared computer keeps none of the last person's
//   (openDrafts), as the desk has done since 1.20.18. Between the two, an
//   ended session keeps them: that is when they are needed.
// - Thing: what is being written ("doc:12", "help:reply:1042").
// - Entries: one per open screen (`s`), newest first. A second tab, or text
//   typed before an older draft was restored or discarded, never overwrites
//   the older one.
// - `base` is the version of the saved thing the text started from, so a
//   draft older than what is saved now can say so (newerSaved).
//
// Drafts go after 30 days. Every call survives storage that is full, blocked
// or holds something else: a write answers false, a read answers nothing.
// Never pass a password, a key or a one-time code (keepableAnswers leaves out
// a form's questions that ask for one). Nothing here is sent anywhere.

export const DRAFT_PREFIX = "compass-draft:";
export const DRAFT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** Who may write drafts of a kind in this browser right now: `compass-draft-owner:u` → "u42". */
const OWNER_PREFIX = "compass-draft-owner:";
/** When a raw draft (the desk's) was last seen to change: `compass-draft-seen:u42`. */
const SEEN_PREFIX = "compass-draft-seen:";
const MAX_ENTRIES = 3;
/** One record's characters. A browser gives a whole site about 5 million. */
const MAX_CHARS = 1_500_000;
const OWNER_RE = /^[uc][1-9]\d{0,15}$/;

export type DraftKind = "u" | "c";
export const accountDrafts = (userId: number): string => `u${userId}`;
export const contactDrafts = (contactId: number): string => `c${contactId}`;

export interface DraftEntry<T = unknown> {
  /** The screen that wrote it. */
  s: string;
  /** When it was last written (ms). */
  at: number;
  /** The saved version it started from; null when there is none. */
  base: string | null;
  /** How many files were attached: files are not kept, so the person is told to attach them again. */
  files: number;
  data: T;
}

// --- Browser storage, wrapped (private windows and blocked storage throw) ----------

function store(): Storage | null {
  try {
    if (typeof window !== "undefined") return window.localStorage;
    return (globalThis as { localStorage?: Storage }).localStorage ?? null;
  } catch {
    return null;
  }
}

export function storeGet(key: string): string | null {
  try {
    return store()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export function storeSet(key: string, value: string): boolean {
  try {
    const s = store();
    if (!s) return false;
    s.setItem(key, value);
    return true;
  } catch {
    return false; // full or blocked
  }
}

export function storeDel(key: string): void {
  try {
    store()?.removeItem(key);
  } catch {
    /* nothing to clear */
  }
}

export function storeKeys(prefix: string): string[] {
  const out: string[] = [];
  try {
    const s = store();
    if (!s) return out;
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k && k.startsWith(prefix)) out.push(k);
    }
  } catch {
    /* storage refused */
  }
  return out;
}

export function parseJson(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

// --- Records -------------------------------------------------------------------------

export const draftKeyOf = (owner: string, thing: string): string => `${DRAFT_PREFIX}${owner}:${thing}`;

function ownerOfKey(key: string): string {
  return key.slice(DRAFT_PREFIX.length).split(":", 1)[0];
}

function cleanEntry(v: unknown, now: number): DraftEntry | null {
  if (!v || typeof v !== "object") return null;
  const e = v as Record<string, unknown>;
  if (typeof e.s !== "string" || !e.s || typeof e.at !== "number" || !Number.isFinite(e.at)) return null;
  if (now - e.at > DRAFT_TTL_MS || e.data === undefined || e.data === null) return null;
  return {
    s: e.s,
    at: e.at,
    base: typeof e.base === "string" && e.base ? e.base : null,
    files: typeof e.files === "number" && e.files > 0 ? Math.floor(e.files) : 0,
    data: e.data,
  };
}

function entriesOf(raw: string | null, owner: string, now: number): DraftEntry[] {
  const o = parseJson(raw);
  if (!o || o.v !== 1 || o.o !== owner || !Array.isArray(o.entries)) return [];
  return o.entries
    .map((e) => cleanEntry(e, now))
    .filter((e): e is DraftEntry => !!e)
    .sort((a, b) => b.at - a.at);
}

const pack = (owner: string, entries: DraftEntry[]) => JSON.stringify({ v: 1, o: owner, entries });

/** This owner's drafts of a thing, newest first. An expired, damaged or foreign record is removed as it is found. */
export function readDrafts(owner: string, thing: string, now = Date.now()): DraftEntry[] {
  const key = draftKeyOf(owner, thing);
  const raw = storeGet(key);
  if (!raw) return [];
  const entries = entriesOf(raw, owner, now);
  if (!entries.length) storeDel(key);
  return entries;
}

/**
 * Keep one screen's entry (it replaces that screen's earlier one; `drop`
 * removes others in the same write). False when it could not be kept: full,
 * blocked, too long, signed out, or someone else is signed in now.
 */
export function writeDraft(owner: string, thing: string, entry: DraftEntry, drop: readonly string[] = [], now = Date.now()): boolean {
  if (!OWNER_RE.test(owner) || !draftsOpen(owner)) return false;
  const key = draftKeyOf(owner, thing);
  const others = entriesOf(storeGet(key), owner, now).filter((e) => e.s !== entry.s && !drop.includes(e.s));
  const entries = [entry, ...others].slice(0, MAX_ENTRIES);
  let text = pack(owner, entries);
  while (text.length > MAX_CHARS && entries.length > 1) {
    entries.pop();
    text = pack(owner, entries);
  }
  if (text.length > MAX_CHARS) return false;
  if (storeSet(key, text)) return true;
  // Full: old drafts make room, then once more.
  pruneDrafts(null, now);
  return storeSet(key, text);
}

/** Remove these screens' entries; the record goes with its last one. */
export function dropDrafts(owner: string, thing: string, screens: readonly string[], now = Date.now()): void {
  const key = draftKeyOf(owner, thing);
  const raw = storeGet(key);
  if (!raw) return;
  const left = entriesOf(raw, owner, now).filter((e) => !screens.includes(e.s));
  if (!left.length) storeDel(key);
  else storeSet(key, pack(owner, left));
}

const ISO_RE = /^\d{4}-\d\d-\d\dT/;

/**
 * Was something newer saved than what a draft started from? A version is
 * either when it was saved (an ISO time) or a mark of its text (versionMark),
 * where any difference counts.
 */
export function newerSaved(savedVersion: string | null | undefined, draftBase: string | null): boolean {
  if (!savedVersion || !draftBase || savedVersion === draftBase) return false;
  if (ISO_RE.test(savedVersion) && ISO_RE.test(draftBase)) return Date.parse(savedVersion) > Date.parse(draftBase);
  return true;
}

function textMark(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return `${text.length}.${h.toString(36)}`;
}

/**
 * A short mark of what is saved, for `base`. Better than `updated_at` where
 * other things move that too (a status, a schedule): only another text or
 * setting makes a draft "older than what is saved".
 */
export const versionMark = (saved: unknown): string => `#${textMark(JSON.stringify(saved) ?? "")}`;

// --- Who is signed in here ---------------------------------------------------------------

/** May this owner's drafts be written now? Not after a sign-out in another tab, nor once someone else signed in. */
export function draftsOpen(owner: string): boolean {
  return storeGet(OWNER_PREFIX + owner[0]) === owner;
}

/** Someone is signed in (the page's shell, on load): their drafts may be written, old ones and the last person's go. */
export function openDrafts(owner: string, now = Date.now()): void {
  if (!OWNER_RE.test(owner)) return;
  storeSet(OWNER_PREFIX + owner[0], owner);
  pruneDrafts(owner, now);
}

/** Sign-out: every draft of this kind goes, and an open screen (here or in another tab) can write no more. */
export function forgetDrafts(kind: DraftKind): void {
  storeDel(OWNER_PREFIX + kind);
  for (const k of [...storeKeys(DRAFT_PREFIX + kind), ...storeKeys(SEEN_PREFIX + kind)]) storeDel(k);
}

/** Remove expired and damaged drafts and, given an owner, those of anyone else of the same kind. */
function pruneDrafts(owner: string | null, now: number): void {
  for (const k of storeKeys(DRAFT_PREFIX)) {
    const of = ownerOfKey(k);
    const foreign = owner !== null && of[0] === owner[0] && of !== owner;
    if (foreign || !entriesOf(storeGet(k), of, now).length) storeDel(k);
  }
  if (owner !== null) for (const k of storeKeys(SEEN_PREFIX + owner[0])) if (k !== SEEN_PREFIX + owner) storeDel(k);
}

// --- Drafts kept as plain text (the desk's reply drafts, which two windows share) -----------

/**
 * Expire plain-text drafts, which carry no date: a small index remembers when
 * each was last seen to change, and one unchanged for 30 days goes. Called as
 * the desk opens. Returns how many went.
 */
export function expireTextDrafts(owner: string, keys: readonly string[], now = Date.now()): number {
  if (!OWNER_RE.test(owner)) return 0;
  const seen = parseJson(storeGet(SEEN_PREFIX + owner)) ?? {};
  const next: Record<string, [string, number]> = {};
  let gone = 0;
  for (const k of keys) {
    const text = storeGet(k);
    if (!text) continue;
    const mark = textMark(text);
    const had = seen[k];
    const since = Array.isArray(had) && had[0] === mark && typeof had[1] === "number" ? had[1] : now;
    if (now - since > DRAFT_TTL_MS) {
      storeDel(k);
      gone++;
    } else next[k] = [mark, since];
  }
  if (Object.keys(next).length) storeSet(SEEN_PREFIX + owner, JSON.stringify(next));
  else storeDel(SEEN_PREFIX + owner);
  return gone;
}

// --- What never goes in a draft -------------------------------------------------------------

const SECRET_RE =
  /\b(pass\s?words?|pass\s?codes?|pass\s?phrases?|pwd|pin|otp|cvv|cvc|secrets?|tokens?|(api|access|private|recovery|licen[cs]e|encryption)[\s_-]?keys?|(one[\s-]?time|verification|security|recovery|backup|sign[\s-]?in|login|2fa|mfa)[\s_-]?codes?|credentials?|card number|ssn|social security)\b/i;

/** Does this question ask for a password, a key or a one-time code? */
export function asksForSecret(label: string): boolean {
  return SECRET_RE.test(label);
}

/** A form's answers without those to questions that ask for a secret. */
export function keepableAnswers<A extends Record<string, unknown>>(fields: readonly { key: string; label: string }[], answers: A): A {
  const out: Record<string, unknown> = { ...answers };
  for (const f of fields) if (asksForSecret(f.label) || asksForSecret(f.key.replace(/_/g, " "))) delete out[f.key];
  return out as A;
}
