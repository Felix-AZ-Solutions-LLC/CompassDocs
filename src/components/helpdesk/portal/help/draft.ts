"use client";

// A request draft that survives signing in (1.23.0, the front door): "Raise a
// request with this answer", and what someone typed when their session ran
// out (a 401 on Continue or Send). Signing in to the portal goes through an
// emailed link, which opens in a NEW tab, so this tab's sessionStorage would
// be empty there: the draft waits in localStorage instead, for 30 minutes at
// most, and is taken (read and removed) by the New request it was meant for
// (/support/new?from=answer or ?from=draft, which the sign-in `next` keeps).
// Nothing here is sent anywhere; storage blocked or full just means an
// empty form.
//
// 1.29.0: this is the hand-over between pages and through signing in, when
// nobody may be signed in yet to keep a draft for; what a signed-in contact
// types is kept by the shared draft keeper (components/drafts), and both use
// its storage (lib/drafts).

import { parseJson, storeDel, storeGet, storeSet } from "@/lib/drafts";

export const REQUEST_DRAFT_KEY = "compass_hc_request_draft";
export const REQUEST_DRAFT_TTL_MS = 30 * 60_000;

export interface RequestDraft {
  subject: string;
  body: string;
}

/**
 * `owner` is who wrote it (lib/drafts contactDrafts), when someone was signed
 * in: only they get it back (1.29.7). Without one it is a visitor's, who is
 * about to sign in.
 */
export function saveRequestDraft(d: RequestDraft, { now = Date.now(), owner }: { now?: number; owner?: string } = {}): void {
  // No storage: New request opens empty.
  storeSet(REQUEST_DRAFT_KEY, JSON.stringify({ subject: d.subject.slice(0, 300), body: d.body.slice(0, 20000), exp: now + REQUEST_DRAFT_TTL_MS, ...(owner ? { owner } : {}) }));
}

/** The waiting draft, removed as it is read; null when there is none, it is older than 30 minutes, or it is another person's. */
export function takeRequestDraft({ now = Date.now(), owner }: { now?: number; owner?: string } = {}): RequestDraft | null {
  const d = parseJson(storeGet(REQUEST_DRAFT_KEY));
  storeDel(REQUEST_DRAFT_KEY);
  if (!d || typeof d.exp !== "number" || d.exp < now) return null;
  if (d.owner !== undefined && d.owner !== owner) return null;
  return { subject: typeof d.subject === "string" ? d.subject : "", body: typeof d.body === "string" ? d.body : "" };
}

/** Where to send someone whose session ran out, so the draft comes back after they sign in. */
export function signInAgainHref(): string {
  return `/support?next=${encodeURIComponent("/support/new?from=draft")}`;
}
