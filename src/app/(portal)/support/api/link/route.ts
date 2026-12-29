// POST /support/api/link  { email, next? }   ask for a one-time sign-in link
// and, for this browser alone, a 6-digit code (1.29.7, lib/helpdesk/
// portal-code: the compass_portal_try cookie, set whatever the address).
// Customer portal (Helpdesk 1.19.1). Public. Always the same answer for a
// well-formed address, whatever happens next (allowed, blocked, unknown,
// limited): the decision and the mail run after the response
// (lib/helpdesk/portal deliverSignInLink), so neither the words nor the
// timing say whether an address has requests. 10 a minute and 30 an hour
// per network address (429); per email address, the portal's own limit,
// silently.

import { cookies } from "next/headers";
import { after } from "next/server";
import { ipFrom } from "@/lib/audit";
import { logEvent } from "@/lib/log";
import { PORTAL_LINK_SENT, cleanEmail, deliverSignInLink, getPortalSettings, linkIpLimited, portalLinkOrigin, portalHumanCheck, portalNotFound, portalOpen, portalOriginRejection } from "@/lib/helpdesk/portal";
import { PORTAL_TRY_COOKIE, tryCookieOptions, tryToken } from "@/lib/helpdesk/portal-code";
import { secureCookie } from "@/lib/auth";
import { portalJson, readSmallJson } from "@/lib/helpdesk/portal-http";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const settings = await getPortalSettings();
  if (!(await portalOpen(settings))) return portalNotFound();
  const cross = portalOriginRejection(req);
  if (cross) return cross;
  // 1.20.27 (security review app H1): links are built only from the
  // workspace's configured address; with none, no link is sent, and the
  // visitor is told so (whether one is configured is no secret).
  if (!(await portalLinkOrigin())) {
    return portalJson({ error: "Sign-in by email isn't available yet. Contact the support team another way." }, 503);
  }
  const ip = ipFrom(req) ?? "unknown";
  if (linkIpLimited(ip)) return portalJson({ error: "Too many tries. Wait a few minutes and try again." }, 429);
  const b = await readSmallJson(req);
  const email = cleanEmail(b?.email);
  if (!email) return portalJson({ error: "Enter your email address, like name@example.com." }, 400);
  if (!(await portalHumanCheck(req, "link", typeof b?.human_token === "string" ? b.human_token : undefined))) {
    return portalJson({ error: "Please complete the check and try again." }, 403);
  }
  const browser = tryToken((await cookies()).get(PORTAL_TRY_COOKIE)?.value);
  const work = () =>
    deliverSignInLink(email, { next: typeof b?.next === "string" ? b.next : "", ip, settings, journey: b?.j, browser })
      .then((outcome) => logEvent("info", "helpdesk.portal_link", { outcome }))
      .catch((e) => logEvent("error", "helpdesk.portal_link_failed", { error: e instanceof Error ? e.message : String(e) }));
  try {
    after(work);
  } catch {
    // Outside a request scope (tests): run it detached all the same.
    void work();
  }
  const res = portalJson({ ok: true, message: PORTAL_LINK_SENT });
  res.cookies.set(PORTAL_TRY_COOKIE, browser, tryCookieOptions(await secureCookie(req)));
  return res;
}
