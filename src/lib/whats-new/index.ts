// What's new: the page that opens once, on a person's first visit after an
// update, with what changed for them (/whats-new; /desk/whats-new for the
// desk, so the installed desk app stays in its own window). Server-only.
//
//   select.ts    who sees what and when (pure)
//   format.mjs   the format of whats-new.json, shared with the release gate
//   remote.ts    the website's copy, which wins over the built-in one
//
// Not to be confused with lib/helpdesk/whats-new: the "New" chips in the
// desk's settings rail.
//
// Two landings ask (openWhatsNew): the dashboard and the desk's queue. No
// other page does, so a link someone followed always opens what it names.

import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import builtIn from "../../../whats-new.json";
import { currentPagePath, reachableSettingsSections } from "../auth";
import { dbReady, pool } from "../db";
import { helpdeskCapabilities } from "../helpdesk/access";
import { isPrefetch } from "../helpdesk/help-centre";
import { safeReturnPath } from "../return-to";
import type { SessionUser } from "../types";
import { currentVersion } from "../version";
import { isVersion } from "./format.mjs";
import { remoteReleases } from "./remote";
import { baselineFor, mergeReleases, parseVersionState, readReleases, releasesFor, releasesSince, type NewsRelease, type NewsViewer } from "./select";
import { VERSION_STATE_KEY } from "./state";

export const WHATS_NEW_PATH = { app: "/whats-new", desk: "/desk/whats-new" } as const;
export type WhatsNewHome = keyof typeof WHATS_NEW_PATH;

/** Every release this install can show, newest first. Never waits for the network. */
export function whatsNewReleases(running = currentVersion()): NewsRelease[] {
  return isVersion(running) ? mergeReleases(readReleases(builtIn, running), remoteReleases()) : [];
}

/** What decides which items reach this person: the same answers the sidebar, the desk and Settings give. */
export async function newsViewer(user: SessionUser): Promise<NewsViewer> {
  const [hd, sections] = await Promise.all([helpdeskCapabilities(user).catch(() => null), reachableSettingsSections(user)]);
  return {
    helpdesk: !!hd?.licensed,
    desk: !!hd?.licensed && (hd.agent || hd.admin || hd.reports),
    deskAdmin: !!hd?.licensed && hd.admin,
    admin: sections.length > 0,
  };
}

/** Remember `version` as seen. Only ever forward. */
export async function markWhatsNewSeen(userId: number, version: string): Promise<void> {
  if (!isVersion(version)) return;
  await dbReady();
  await pool().query(
    `UPDATE users SET whats_new_seen = $2
      WHERE id = $1
        AND CASE WHEN whats_new_seen = '' THEN true
                 ELSE string_to_array(whats_new_seen, '.')::int[] < string_to_array($2, '.')::int[] END`,
    [userId, version]
  );
}

/**
 * Should the page open for this person now? `show` carries the version they
 * last saw (null: none on record, so only the running version's news). When
 * there is nothing for them, that is remembered here, so the next visit asks
 * one query and no more.
 */
export async function whatsNewDecision(user: SessionUser, running = currentVersion()): Promise<{ show: false } | { show: true; from: string | null }> {
  // CompassDocs staff in a support session are not this workspace's people.
  if (user.support) return { show: false };
  await dbReady();
  // 'service' accounts (support, API tokens) are nobody to tell.
  const row = (
    await pool().query<{ seen: string; created_at: string; state: string | null }>(
      `SELECT whats_new_seen AS seen, created_at, (SELECT value FROM settings WHERE key = $2) AS state
         FROM users WHERE id = $1 AND status = 'active'`,
      [user.id, VERSION_STATE_KEY]
    )
  ).rows[0];
  if (!row) return { show: false };
  const base = baselineFor(running, parseVersionState(row.state), { seen: row.seen, createdAt: row.created_at });
  if (base.kind === "leave") return { show: false };
  if (base.kind === "updated" && releasesSince(releasesFor(whatsNewReleases(running), await newsViewer(user)), base.from, running).length) {
    return { show: true, from: base.from };
  }
  await markWhatsNewSeen(user.id, running);
  return { show: false };
}

/** The Referer's path, or "" (another site sends its origin only). */
function cameFrom(h: Headers): string {
  try {
    return new URL(h.get("referer") ?? "").pathname;
  } catch {
    return "";
  }
}

/**
 * May this request be answered with the page? Only a person arriving: not a
 * prefetch, not a frame, not someone who has just closed the page (so a
 * database that can't record it never traps them), and in the desk not
 * someone already working in it who goes back to the queue.
 */
export function arriving(h: Headers, home: WhatsNewHome): boolean {
  if (isPrefetch(h)) return false;
  const dest = h.get("sec-fetch-dest");
  if (dest && dest !== "document" && dest !== "empty") return false;
  const from = cameFrom(h);
  if (from === WHATS_NEW_PATH.app || from === WHATS_NEW_PATH.desk) return false;
  return !(home === "desk" && (from === "/desk" || from.startsWith("/desk/")));
}

/** Where the page opens, coming back to `next` afterwards. */
export function whatsNewHref(home: WhatsNewHome, from: string | null, next: string): string {
  const q = new URLSearchParams({ from: from ?? "0" });
  const back = safeReturnPath(next, home === "desk" ? "/desk" : "/");
  if (back !== (home === "desk" ? "/desk" : "/")) q.set("next", back);
  return `${WHATS_NEW_PATH[home]}?${q}`;
}

/** A page load (a browser asks for text/html), not the router fetching a page's data (it asks for anything). */
export function isPageLoad(h: Headers): boolean {
  return (h.get("accept") ?? "").includes("text/html");
}

/**
 * For the two landings: opens What's new when there is some for this
 * person, else does nothing. Never the reason a landing fails.
 *
 * Call it from the page: the router's prefetch renders layouts down to the
 * nearest loading.tsx but never the page, and nothing in the request tells
 * a layout that it is one. The dashboard has a loading.tsx, so its layout
 * asks as well, for `on: "load"` only: a page load is then answered with
 * the redirect itself, before the skeleton is sent.
 */
export async function openWhatsNew(user: SessionUser, home: WhatsNewHome, on?: "load" | "navigation"): Promise<void> {
  let to: string | null = null;
  try {
    const h = await headers();
    if (on && isPageLoad(h) !== (on === "load")) return;
    if (arriving(h, home)) {
      const d = await whatsNewDecision(user);
      if (d.show) to = whatsNewHref(home, d.from, await currentPagePath());
    }
  } catch (e) {
    console.error("[whats-new] couldn't tell whether to open:", e);
  }
  if (to) redirect(to);
}
