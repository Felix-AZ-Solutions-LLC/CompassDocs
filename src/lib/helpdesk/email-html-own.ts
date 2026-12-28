// A requester reads their own emails as they sent them, in Get help and in
// the customer portal: the desk's in-place view (lib/helpdesk/email-html,
// the same sanitiser, policy and folding), of a message they wrote
// themselves. Never an agent's: an agent's email can quote what the text of
// their reply left out. Who may ask is the routes' part:
//   GET /api/helpdesk/my-messages/[id]/original   signed in (helpdesk.request)
//   GET /support/api/messages/[id]/original       a portal contact
// ?inline=1 (with or without images=1) only: no info, no print, no page of
// its own. next.config.js states the policy for both paths.

import { hdRateLimited, tooMany } from "./access";
import { inlineRefusalPage, originalHeaders, originalInlineHeaders, originalView } from "./email-html";
import { notFound } from "./routes";

/** The host name as the browser sees it, without a port (cookies are per host name; the inline variant drops pictures on it). */
export function requestHost(req: Request, url: URL): string {
  const forwarded = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwarded || req.headers.get("host") || url.host;
  try {
    return new URL(`http://${host}`).hostname.toLowerCase().replace(/\.+$/, "");
  } catch {
    return url.hostname.toLowerCase().replace(/\.+$/, "");
  }
}

/** Whether the browser says this is anything but the page's own frame (a page of its own, another site). */
export function notTheFrame(req: Request): boolean {
  const dest = req.headers.get("sec-fetch-dest");
  const site = req.headers.get("sec-fetch-site");
  // 1.20.11 security review: a frame reloaded from its own menu says Sec-Fetch-Site: none (the person did it).
  return Boolean((dest && dest !== "iframe") || (site && site !== "same-origin" && !(site === "none" && dest === "iframe")));
}

export function messageId(raw: string): number | null {
  const id = /^\d{1,10}$/.test(raw) ? Number(raw) : 0;
  return id > 0 && id <= 2_147_483_647 ? id : null;
}

/** The frame's document for a message the caller has been found to have written. `reader` keys the rate limit. */
export async function ownOriginal(req: Request, id: number, reader: string, mine: () => Promise<boolean>): Promise<Response> {
  if (hdRateLimited(`hd-own-original:${reader}`, 120, 60_000)) return tooMany();
  const url = new URL(req.url);
  if (url.searchParams.getAll("inline").join() !== "1" || url.searchParams.getAll("images").length > 1) return notFound();
  if (notTheFrame(req)) return new Response(inlineRefusalPage("not_here"), { status: 400, headers: originalHeaders(false) });
  if (!(await mine())) return notFound();
  const images = url.searchParams.get("images") === "1";
  const view = await originalView(id, { remoteImages: images, inline: { selfHost: requestHost(req, url) } });
  if (view.ok) return new Response(view.html, { status: 200, headers: originalInlineHeaders(images) });
  if (view.status === 404) return notFound();
  return new Response(inlineRefusalPage(view.status === 503 ? "busy" : "too_complex"), { status: view.status, headers: originalInlineHeaders(false) });
}
