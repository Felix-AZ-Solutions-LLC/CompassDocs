// The desk app's open tickets (1.29.8): the list behind the strip of tabs
// (./TicketTabs), kept on this device for one agent. Free of React, so the
// tests can run it.
//
// A tab is a ticket's address and its subject, nothing else: one ticket is
// on screen at a time, so ten tabs cost what one does. The reply being
// written is the ticket's own kept draft, and where it was scrolled is
// remembered beside it (placeOf) while the window is open.

import { parseJson, storeDel, storeGet, storeSet } from "@/lib/drafts";
import { parseTypedRef } from "@/lib/helpdesk/ticket-ref";

export interface TicketTab {
  n: number;
  /** The subject; "" until it is known. */
  title: string;
  /** 1.41.0: a workflow step's number ("1003-4"), once it is known. */
  ref?: string;
  /** Its address with the list it was opened from ("/desk/tickets/12?view=mine"). */
  href: string;
}

/** As many as stay readable; opening one more says so. */
export const MAX_TABS = 12;

/** One of the desk's own keys (popout/reply-popout deskKeyOwner): it goes at sign-out, and when someone else opens the desk here. */
export const tabsKey = (uid: number): string => `compass-desk-tabs:${uid}`;

const HREF = /^\/desk\/tickets\/([1-9]\d{0,15})(?:\?[^#\s]{0,1000})?$/;

/** The ticket an address opens, or null for any other page (the reply pop-out and the print page among them). */
export function ticketOf(href: string | null | undefined): number | null {
  const m = HREF.exec(href ?? "");
  const n = m ? Number(m[1]) : NaN;
  return Number.isSafeInteger(n) ? n : null;
}

export function readTabs(uid: number): TicketTab[] {
  const raw = parseJson(storeGet(tabsKey(uid)))?.tabs;
  const out: TicketTab[] = [];
  for (const v of Array.isArray(raw) ? raw : []) {
    const href = typeof v?.href === "string" ? v.href : "";
    const n = ticketOf(href);
    if (n && !out.some((t) => t.n === n)) out.push({ n, href, title: typeof v.title === "string" ? v.title.slice(0, 300) : "", ...(typeof v.ref === "string" && parseTypedRef(v.ref)?.kind === "step" ? { ref: v.ref } : {}) });
    if (out.length === MAX_TABS) break;
  }
  return out;
}

export function writeTabs(uid: number, tabs: TicketTab[]): void {
  if (tabs.length) storeSet(tabsKey(uid), JSON.stringify({ tabs }));
  else storeDel(tabsKey(uid));
}

/** The list with this ticket in it (last, when it is new); "full" when there is no room. */
export function withTab(tabs: TicketTab[], href: string, title = "", ref = ""): TicketTab[] | "full" {
  const n = ticketOf(href);
  if (!n) return tabs;
  if (tabs.some((t) => t.n === n)) return seen(tabs, href, title, ref);
  return tabs.length >= MAX_TABS ? "full" : [...tabs, { n, href, title, ...(ref ? { ref } : {}) }];
}

/** An open ticket's newer address or subject; the same list when nothing changed. */
export function seen(tabs: TicketTab[], href: string, title = "", ref = ""): TicketTab[] {
  const n = ticketOf(href);
  const at = tabs.findIndex((t) => t.n === n);
  if (at < 0 || (tabs[at].href === href && (!title || tabs[at].title === title) && (!ref || tabs[at].ref === ref))) return tabs;
  return tabs.map((t, i) => (i === at ? { n: t.n, href, title: title || t.title, ...(ref || t.ref ? { ref: ref || t.ref } : {}) } : t));
}

/** Where to go when tab `n` closes while it is on screen: the next one, else the one before, else the desk (null). */
export function afterClose(tabs: TicketTab[], n: number): TicketTab | null {
  const at = tabs.findIndex((t) => t.n === n);
  return at < 0 ? null : (tabs[at + 1] ?? tabs[at - 1] ?? null);
}
