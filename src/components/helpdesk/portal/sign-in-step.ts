// "Check your email" is kept for the tab while its link and code work (1.29.7):
// on a phone, going to the mail app and back may load the page anew. The
// address is in it, so signing in or out removes it.

import { PORTAL_LINK_TTL_MS } from "@/lib/helpdesk/portal-shared";

const STEP_KEY = "compass-portal-signin";

export interface SignInStep {
  email: string;
  message: string;
  at: number;
}

export function readStep(now = Date.now()): SignInStep | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(STEP_KEY) ?? "null") as SignInStep | null;
    return s && typeof s.email === "string" && typeof s.message === "string" && now - s.at < PORTAL_LINK_TTL_MS ? s : null;
  } catch {
    return null;
  }
}

export function keepStep(s: SignInStep | null): void {
  try {
    if (s) sessionStorage.setItem(STEP_KEY, JSON.stringify(s));
    else sessionStorage.removeItem(STEP_KEY);
  } catch {
    // Kept for as long as the page is open, then.
  }
}
