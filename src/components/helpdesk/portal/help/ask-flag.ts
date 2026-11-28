"use client";

// "Typed here" (1.23.0, the front door; the security review's fix for a
// crafted /support/search?q= link): the answer card asks the assistant by
// itself only when the search was submitted on the page, in this tab, a
// moment ago. A link's q pre-fills the box and runs plain search; the card
// offers "Ask the assistant" instead. sessionStorage: this tab only, never
// sent anywhere. Both sides compare the query as the results page cleans it.

import { cleanHelpQuery } from "@/lib/helpdesk/help-centre-shared";

/**
 * Set by the Help Center's search form when someone submits it on the page
 * (help/HelpSearch): the one way the answer card asks by itself. A `q` that
 * arrives in a link (from an email, a chat, anywhere) only pre-fills the box
 * and runs plain search; the card then offers Ask instead of asking.
 */
export const ASK_FLAG_KEY = "compass_hc_asked";
const ASK_FLAG_MS = 60_000;

/** The search was submitted in this tab, just now: the next results page may ask for `q`. */
export function markTypedHere(q: string): void {
  try {
    sessionStorage.setItem(ASK_FLAG_KEY, JSON.stringify({ q: cleanHelpQuery(q), at: Date.now() }));
  } catch {
    /* no storage: the card offers Ask */
  }
}

export function typedHere(q: string): boolean {
  try {
    const raw = sessionStorage.getItem(ASK_FLAG_KEY);
    if (!raw) return false;
    const f = JSON.parse(raw) as { q?: unknown; at?: unknown };
    return typeof f.q === "string" && f.q !== "" && f.q === cleanHelpQuery(q) && typeof f.at === "number" && Date.now() - f.at < ASK_FLAG_MS && Date.now() >= f.at;
  } catch {
    return false;
  }
}

export function forgetTypedHere(): void {
  try {
    sessionStorage.removeItem(ASK_FLAG_KEY);
  } catch {
    /* nothing to forget */
  }
}
