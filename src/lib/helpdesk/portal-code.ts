// The 6-digit code beside a portal sign-in link (1.29.7). The link opens on
// whichever device the mail is read on; the code is typed where it was asked
// for. A code is short, so what keeps it safe is not the code:
//
//   - only the browser that asked can use it: asking sets a random cookie
//     (compass_portal_try, HttpOnly, /support), whatever the address was, and
//     the link's row keeps that cookie's hash. Without the cookie a code is
//     six digits nobody will take;
//   - the row keeps the code only as an HMAC keyed by the cookie's own value,
//     which the server doesn't have: a copy of the database gives nothing to
//     guess against;
//   - five tries for each code, counted in the database before the code is
//     looked at (as lib/two-step-lock does), and twenty wrong ones a day for
//     each mailbox, whoever asks. After that the link in the mail still
//     works, so nobody can lock a customer out;
//   - the link's fifteen minutes; the link or the code, whichever comes
//     first, ends both, and every other one that browser asked for;
//   - one answer for everything that isn't a sign-in, and never sooner than
//     a set time: neither the words nor the clock say whether an address got
//     a mail.
// Server-only.

import "server-only";
import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { hq, hqOne } from "./db-core";
import { hdRateLimited } from "./access";
import { PORTAL_CODE_TRIES, PORTAL_LINK_TTL_MS, PORTAL_PATH, type PortalSettings } from "./portal-shared";
import { hashPortalToken, mailboxSql, openSession, spentLink, type PortalSignedIn } from "./portal";

export const PORTAL_TRY_COOKIE = "compass_portal_try";
/** Wrong codes for one mailbox in a day, over every code it was sent. */
export const PORTAL_CODE_TRIES_DAY = 20;
/** Said for a wrong, old, used up or never sent code. */
export const PORTAL_CODE_WRONG = "That code isn't right, or it has expired. Use the newest email, or send it again.";
/** No refusal is quicker than this. */
const REFUSAL_MS = 350;

export const newPortalCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");

/** The value for the asking browser's cookie: the one it has (so "Send again" stays with it), or a new one. */
export function tryToken(current: string | undefined): string {
  return current && /^[a-f0-9]{64}$/.test(current) ? current : randomBytes(32).toString("hex");
}

export const tryCookieOptions = (secure: boolean, on = true) => ({ httpOnly: true, sameSite: "strict" as const, secure, path: PORTAL_PATH, maxAge: on ? PORTAL_LINK_TTL_MS / 1000 : 0 });

/** What a link's row keeps of its code: bound to the browser's token and to that one link. */
export function codeHash(code: string, browser: string, linkHash: string): string {
  return createHmac("sha256", browser).update(`${linkHash}:${code}`).digest("hex");
}

/** Codes tried from one address (IP): 10 a minute, 60 an hour. */
export function codeIpLimited(ip: string): boolean {
  return hdRateLimited(`portal-code-m:${ip}`, 10, 60_000) || hdRateLimited(`portal-code-h:${ip}`, 60, 3_600_000);
}

/** Spend a code and open a session; null, always after the same time at least, for anything else. */
export async function consumeSignInCode(
  rawCode: string,
  browser: string | undefined,
  opts: { ip?: string | null; userAgent?: string | null; settings?: PortalSettings } = {}
): Promise<PortalSignedIn | null> {
  const began = Date.now();
  const done = await tryCode(rawCode.replace(/\D/g, ""), browser, opts);
  if (!done) await new Promise((r) => setTimeout(r, Math.max(0, REFUSAL_MS - (Date.now() - began))));
  return done;
}

async function tryCode(code: string, browser: string | undefined, opts: Parameters<typeof openSession>[1]): Promise<PortalSignedIn | null> {
  if (code.length !== 6 || !browser || !/^[a-f0-9]{64}$/.test(browser)) return null;
  // Counted first, in one conditional write: a burst can't be looked at before it is counted.
  const link = await hqOne<{ token_hash: string; code_hash: string }>(
    `UPDATE hd_portal_links l SET code_tries = code_tries + 1
      WHERE l.token_hash = (SELECT n.token_hash FROM hd_portal_links n WHERE n.browser_hash = $1 AND n.code_hash <> '' ORDER BY n.created_at DESC, n.token_hash LIMIT 1)
        AND l.used_at IS NULL AND l.expires_at > now() AND l.code_tries < $2
        AND (SELECT COALESCE(sum(d.code_tries), 0) FROM hd_portal_links d JOIN hd_portal_contacts dc ON dc.id = d.contact_id
              WHERE d.created_at > now() - interval '1 day'
                AND ${mailboxSql("dc.email")} = (SELECT ${mailboxSql("lc.email")} FROM hd_portal_contacts lc WHERE lc.id = l.contact_id)) < $3
      RETURNING l.token_hash, l.code_hash`,
    [hashPortalToken(browser), PORTAL_CODE_TRIES, PORTAL_CODE_TRIES_DAY]
  );
  if (!link) return null;
  const want = Buffer.from(link.code_hash, "hex");
  const given = Buffer.from(codeHash(code, browser, link.token_hash), "hex");
  if (want.length !== given.length || !timingSafeEqual(want, given)) return null;
  const used = await spentLink(link.token_hash);
  if (!used) return null;
  // A right code isn't a wrong try: signing in often never uses up the day's.
  await hq("UPDATE hd_portal_links SET code_tries = 0 WHERE token_hash = $1", [link.token_hash]);
  return openSession(used, opts);
}
