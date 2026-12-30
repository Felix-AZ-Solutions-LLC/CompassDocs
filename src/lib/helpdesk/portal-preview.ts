// The customer portal before it is switched on (1.29.14). /support answers
// Not found while the portal is off; whoever may change it (settings.manage)
// can still look at it, in their own browser, for an hour.
//
// The portal never reads the app's session, and that stays so: Preview in
// Desk settings (POST /api/helpdesk/admin/portal/preview) hands the browser a
// cookie of its own, Path=/support, whose hash is kept in hd_portal_previews
// with the app session it was asked from. Every page asks again: the session
// must still be good (the row goes with it: signing out, a password reset, a
// disabled account) and the person must still hold settings.manage.
//
// A preview only reads. The pages and the pictures and files they show call
// portalView; every other portal route asks portalOpen, which knows nothing
// about previews, so no link is sent, no request or reply is made, nothing is
// rated, counted or answered. A preview is never signed in as a customer, even in
// a browser that is. No page of it is indexed or cached.

import "server-only";
import { cookies } from "next/headers";
import { getUserById, sessionKey } from "../db";
import { toSessionUser } from "../auth";
import { hq, hqOne } from "./db-core";
import { hdCan } from "./roles";
import { currentPortalContact, getPortalSettings, hashPortalToken, newPortalToken, portalCookieOptions, portalOpen, type PortalContact, type PortalSettings } from "./portal";

export const PORTAL_PREVIEW_COOKIE = "compass_portal_preview";
export const PORTAL_PREVIEW_MINUTES = 60;

/** A new preview for the app session behind `sessionToken`: the cookie's value. */
export async function startPortalPreview(sessionToken: string): Promise<string> {
  const token = newPortalToken();
  const session = sessionKey(sessionToken);
  await hq("DELETE FROM hd_portal_previews WHERE expires_at < now() OR session_token = $1", [session]);
  await hq("INSERT INTO hd_portal_previews (token_hash, session_token, expires_at) VALUES ($1, $2, now() + make_interval(mins => $3))", [hashPortalToken(token), session, PORTAL_PREVIEW_MINUTES]);
  return token;
}

export const portalPreviewCookieOptions = (secure: boolean) => portalCookieOptions(secure, PORTAL_PREVIEW_MINUTES * 60);

/** May the browser with this cookie look at the portal while it is off? */
export async function portalPreviewAllowed(token: string | undefined): Promise<boolean> {
  if (!token || token.length > 200) return false;
  try {
    const row = await hqOne<{ user_id: number }>(
      `SELECT s.user_id FROM hd_portal_previews p JOIN sessions s ON s.token = p.session_token JOIN users u ON u.id = s.user_id
        WHERE p.token_hash = $1 AND p.expires_at > now() AND s.expires_at > now() AND u.status = 'active'`,
      [hashPortalToken(token)]
    );
    const user = row && (await getUserById(row.user_id));
    return !!user && (await hdCan(toSessionUser(user), "settings.manage"));
  } catch {
    return false;
  }
}

export interface PortalView {
  /** The portal's settings; in a preview, as if it were on. */
  settings: PortalSettings;
  open: boolean;
  /** Off, and shown to someone who may change it. */
  preview: boolean;
}

/** What a portal page (or a picture on it) shows this browser. */
export async function portalView(): Promise<PortalView> {
  const settings = await getPortalSettings();
  if (await portalOpen(settings)) return { settings, open: true, preview: false };
  const on = { ...settings, enabled: true };
  // Off because it is switched off, not because the license lacks the helpdesk.
  if (!settings.enabled && (await portalOpen(on)) && (await portalPreviewAllowed((await cookies()).get(PORTAL_PREVIEW_COOKIE)?.value))) return { settings: on, open: true, preview: true };
  return { settings, open: false, preview: false };
}

/** The signed-in customer of a page: nobody, in a preview. */
export async function viewContact(view: PortalView): Promise<PortalContact | null> {
  return view.open && !view.preview ? currentPortalContact(view.settings) : null;
}

/** A Help Center page's robots: indexed when its admin says so, never in a preview. */
export function helpRobots(indexing: boolean, view: Pick<PortalView, "preview">) {
  return indexing && !view.preview ? { index: true, follow: true } : { index: false, follow: false, nocache: true };
}

/** A picture's caching: anyone's while the portal is on, nobody's in a preview. */
export const viewCache = (view: Pick<PortalView, "preview">) => (view.preview ? "private, no-store" : "public, max-age=3600");
