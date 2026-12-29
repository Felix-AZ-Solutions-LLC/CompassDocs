// "?ask=1" (1.29.6): a question somebody pressed Ask on elsewhere in the app
// (the dashboard, Ctrl K) is asked when /search opens, so nobody presses it
// twice. The same address in an email, a chat or on another site must not
// spend the workspace's AI for whoever opens it: there the page shows what
// matches, and Ask is one click. The browser says which it was.
import type { ReadonlyHeaders } from "next/dist/server/web/spec-extension/adapters/headers";

export function askedHere(h: Pick<ReadonlyHeaders | Headers, "get">): boolean {
  const site = h.get("sec-fetch-site");
  if (site) return site === "same-origin";
  // Plain http, where browsers don't send it: the page they came from.
  const from = h.get("referer");
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!from || !host) return false;
  try {
    return new URL(from).host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}
