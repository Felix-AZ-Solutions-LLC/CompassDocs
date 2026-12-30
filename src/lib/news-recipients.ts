import "server-only";

// Who a piece of news is for, and who gets it by email (1.29.11). One place,
// so the number a dialog asks about is the number that goes: the question,
// the send and the scheduler all count here.
//
// For: active accounts, everyone or the members of the chosen groups. By
// email: those with an address whose notification settings allow it
// (lib/notify-policy), each address once.

import { pool, dbReady, listAnnouncementRecipients } from "./db";
import { emailAllowedAddresses } from "./notify-policy";

export type NewsAudience = "all" | number[];

/** The most people one send takes; more than any workspace has, so nobody is left out without a word. */
export const NEWS_MAX_RECIPIENTS = 20_000;

/** The addresses an email for this audience goes to. */
export async function newsEmails(to: NewsAudience, event: "announcement" | "newsletter"): Promise<string[]> {
  const listed = await listAnnouncementRecipients(to);
  const all = listed.map((r) => r.email);
  const allowed = event === "newsletter" ? await emailAllowedAddresses(all, "newsletter") : await emailAllowedAddresses(all, "announcement");
  const once = new Map<string, string>();
  for (const r of listed) {
    const key = r.email.trim().toLowerCase();
    if (key && allowed.has(key) && !once.has(key)) once.set(key, r.email.trim());
  }
  return [...once.values()].slice(0, NEWS_MAX_RECIPIENTS);
}

/** How many people this audience is: active accounts, with an address or without. */
export async function newsPeople(to: NewsAudience): Promise<number> {
  await dbReady();
  const r =
    to === "all"
      ? await pool().query<{ n: number }>("SELECT count(*)::int AS n FROM users WHERE status = 'active'")
      : await pool().query<{ n: number }>(
          "SELECT count(DISTINCT u.id)::int AS n FROM users u JOIN group_members gm ON gm.user_id = u.id WHERE gm.group_id = ANY($1::int[]) AND u.status = 'active'",
          [to]
        );
  return r.rows[0].n;
}

/** What the page asks before anything is sent, in the server's words when the number moved meanwhile. */
export const emailCountMoved = (people: number): string =>
  people === 0 ? "Nobody would get this by email any more. Nothing was sent." : `This emails ${people === 1 ? "1 person" : `${people} people`} now. Nothing was sent yet.`;
