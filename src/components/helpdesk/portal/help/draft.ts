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

export const REQUEST_DRAFT_KEY = "compass_hc_request_draft";
export const REQUEST_DRAFT_TTL_MS = 30 * 60_000;

export interface RequestDraft {
  subject: string;
  body: string;
}

export function saveRequestDraft(d: RequestDraft, now: number = Date.now()): void {
  try {
    localStorage.setItem(REQUEST_DRAFT_KEY, JSON.stringify({ subject: d.subject.slice(0, 300), body: d.body.slice(0, 20000), exp: now + REQUEST_DRAFT_TTL_MS }));
  } catch {
    /* no storage: New request opens empty */
  }
}

/** The waiting draft, removed as it is read; null when there is none or it is older than 30 minutes. */
export function takeRequestDraft(now: number = Date.now()): RequestDraft | null {
  try {
    const raw = localStorage.getItem(REQUEST_DRAFT_KEY);
    if (!raw) return null;
    localStorage.removeItem(REQUEST_DRAFT_KEY);
    const d = JSON.parse(raw) as { subject?: unknown; body?: unknown; exp?: unknown };
    if (typeof d.exp !== "number" || d.exp < now) return null;
    return { subject: typeof d.subject === "string" ? d.subject : "", body: typeof d.body === "string" ? d.body : "" };
  } catch {
    return null;
  }
}

/** Where to send someone whose session ran out, so the draft comes back after they sign in. */
export function signInAgainHref(): string {
  return `/support?next=${encodeURIComponent("/support/new?from=draft")}`;
}
