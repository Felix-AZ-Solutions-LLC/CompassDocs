import "server-only";

// Announcements: written once, shown on the dashboards of the people they are
// for and kept in News, with an email and a chat post when the writer asks
// (1.29.11: for chosen groups, on a schedule, editable, emailed exactly once).
//
//   post      postAnnouncement writes the announcement, who it is for and the
//             list of addresses in one transaction, after checking that the
//             number of emails is the number the writer said yes to. The form's
//             own key makes a second press the same announcement.
//   schedule  state 'scheduled' until publish_at. postDueAnnouncements (every
//             minute, every instance) flips due ones with one UPDATE, so one
//             instance posts each; who gets it by email is counted then.
//   email     announcement_deliveries, one row per address. The runner takes a
//             row ('sending') before it hands the email to the outbox
//             (lib/mail-outbox), so no address is mailed twice: a server that
//             stops in between leaves that one row as "may have gone out",
//             never sent again, and the rest go on in the next minute.
//   edit      changes what people read. It never emails anyone.
//
// Rights are the routes' (the announcements section). Reading is
// announcementReadersSql (lib/db).

import { pool, dbReady, type Announcement } from "./db";
import { ANNOUNCEMENT_BODY_MAX, ANNOUNCEMENT_LEVELS, ANNOUNCEMENT_TITLE_MAX, type AnnouncementLevel, type AnnouncementRow } from "./announcements-shared";
import { actorFrom, audit, ipFrom } from "./audit";
import { emailCountMoved, newsEmails, newsPeople, type NewsAudience } from "./news-recipients";
import { mailConfigured } from "./mail-config";
import { sendMail } from "./mailer";
import { MailSendError } from "./mail-m365";
import { renderEmail } from "./email-templates";
import { getAppSettings } from "./settings-store";
import { notifyWebhooks } from "./webhooks";
import { mailOrigin } from "./workspace-origin";
import { isDraining, runJob } from "./shutdown";
import { logEvent } from "./log";
import type { SessionUser } from "./types";

export class AnnouncementError extends Error {
  constructor(
    message: string,
    public status = 400,
    public extra: Record<string, unknown> = {}
  ) {
    super(message);
  }
}

const NOT_FOUND = "Announcement not found.";
const MAX_GROUPS = 200;
const MAX_AHEAD_MS = 365 * 24 * 3_600_000;
/** A runner's hold on one announcement's emails; its instance gone, another takes over. */
const CLAIM = "3 minutes";
/** How long a Post waits for its emails to be handed over; the rest go on behind it. */
const WAIT_MS = 10_000;
const validId = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n > 0 && n <= 2_147_483_647;

// --- What a request may say ---------------------------------------------------------

export function groupIdsFrom(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const ids = [...new Set(raw.slice(0, MAX_GROUPS + 1).map(Number).filter(validId))];
  if (ids.length > MAX_GROUPS) throw new AnnouncementError(`Choose at most ${MAX_GROUPS} groups.`);
  return ids;
}

async function knownGroups(raw: unknown): Promise<number[]> {
  const ids = groupIdsFrom(raw);
  const known = ids.length ? (await pool().query<{ id: number }>("SELECT id FROM groups WHERE id = ANY($1::int[])", [ids])).rows.map((r) => r.id) : [];
  if (!known.length) throw new AnnouncementError("Pick at least one group, or choose Everyone.");
  return known;
}

function whenFrom(raw: unknown): string {
  const at = new Date(typeof raw === "string" ? raw : NaN);
  if (Number.isNaN(at.getTime())) throw new AnnouncementError("Pick a valid date and time.");
  if (at.getTime() < Date.now() + 60_000) throw new AnnouncementError("Pick a time at least a minute from now, or post it now.");
  if (at.getTime() > Date.now() + MAX_AHEAD_MS) throw new AnnouncementError("Pick a time within a year.");
  return at.toISOString();
}

function wordsFrom(raw: unknown, what: "title" | "message"): string {
  const v = typeof raw === "string" ? raw.trim() : "";
  if (!v) throw new AnnouncementError(what === "title" ? "A title is required." : "A message is required.");
  const max = what === "title" ? ANNOUNCEMENT_TITLE_MAX : ANNOUNCEMENT_BODY_MAX;
  if (v.length > max) throw new AnnouncementError(`The ${what} can be at most ${max} characters.`);
  return v;
}

const levelFrom = (raw: unknown): AnnouncementLevel => (ANNOUNCEMENT_LEVELS.includes(raw as AnnouncementLevel) ? (raw as AnnouncementLevel) : "info");

/** How many people an audience is, and how many of them an email reaches. */
export async function announcementReach(to: NewsAudience): Promise<{ people: number; emails: number }> {
  const [people, emails] = await Promise.all([newsPeople(to), newsEmails(to, "announcement")]);
  return { people, emails: emails.length };
}

/** Email is set up, somebody gets it, and it is as many as the writer said yes to. */
async function confirmedEmails(to: NewsAudience, saidYesTo: unknown): Promise<string[]> {
  if (!(await mailConfigured())) throw new AnnouncementError("Email isn't set up (Settings → Notifications → Email).", 422);
  const emails = await newsEmails(to, "announcement");
  if (emails.length === 0 || saidYesTo !== emails.length) throw new AnnouncementError(emailCountMoved(emails.length), 409, { ask: true, people: emails.length });
  return emails;
}

// --- Posting ------------------------------------------------------------------------

export interface PostInput {
  title?: unknown;
  body?: unknown;
  level?: unknown;
  audience?: unknown;
  group_ids?: unknown;
  expires_days?: unknown;
  /** ISO time to post at; absent or null = now. */
  publish_at?: unknown;
  email?: unknown;
  /** The number of emails the writer said yes to. Needed to post with email now. */
  email_people?: unknown;
  notify_webhooks?: unknown;
  /** Made by the form when it opens: the same key is the same announcement. */
  key?: unknown;
}

export interface Posted {
  announcement: Announcement;
  /** People emailed now. */
  emailed: number;
  /** The same press again: nothing new was posted. */
  already: boolean;
}

export async function postAnnouncement(user: SessionUser, input: PostInput, req?: Request): Promise<Posted> {
  await dbReady();
  const title = wordsFrom(input.title, "title");
  const body = wordsFrom(input.body, "message");
  const level = levelFrom(input.level);
  const key = typeof input.key === "string" && /^[\w-]{8,64}$/.test(input.key) ? input.key : "";
  if (key) {
    const again = await byKey(user.id, key);
    if (again) return { announcement: again, emailed: 0, already: true };
  }
  const groupIds = input.audience === "groups" ? await knownGroups(input.group_ids) : [];
  const to: NewsAudience = groupIds.length ? groupIds : "all";
  const days = Number.isInteger(input.expires_days) && (input.expires_days as number) > 0 ? Math.min(input.expires_days as number, 365) : 0;
  const at = input.publish_at === undefined || input.publish_at === null || input.publish_at === "" ? null : whenFrom(input.publish_at);
  const email = input.email === true;
  if (email && at && !(await mailConfigured())) throw new AnnouncementError("Email isn't set up (Settings → Notifications → Email).", 422);
  const emails = email && !at ? await confirmedEmails(to, input.email_people) : [];
  const webhooks = input.notify_webhooks === true;

  const client = await pool().connect();
  let made: Announcement | undefined;
  try {
    await client.query("BEGIN");
    made = (
      await client.query<Announcement>(
        `INSERT INTO announcements (title, body, level, author_name, created_by, audience, state, publish_at, posted_at, expires_at, send_email, send_webhooks, webhooks_due, mail_state, post_key)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::timestamptz, CASE WHEN $8::timestamptz IS NULL THEN now() END,
                 CASE WHEN $9::int > 0 THEN COALESCE($8::timestamptz, now()) + ($9::int || ' days')::interval END, $10, $11, $12, $13, $14)
         ON CONFLICT (created_by, post_key) WHERE post_key <> '' DO NOTHING RETURNING *`,
        [title, body, level, (user.name || user.username).slice(0, 100), user.id, to === "all" ? "all" : "groups", at ? "scheduled" : "posted", at, days, email, webhooks, webhooks && !at, emails.length ? "sending" : "", key]
      )
    ).rows[0];
    if (made && groupIds.length) await client.query("INSERT INTO announcement_groups (announcement_id, group_id) SELECT $1, unnest($2::int[]) ON CONFLICT DO NOTHING", [made.id, groupIds]);
    if (made && emails.length) await client.query("INSERT INTO announcement_deliveries (announcement_id, email) SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING", [made.id, emails]);
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
  if (!made) {
    // The other press of the same button got there first.
    const again = await byKey(user.id, key);
    if (again) return { announcement: again, emailed: 0, already: true };
    throw new AnnouncementError("Couldn't post it. Try again.", 409);
  }
  await audit({
    actor: actorFrom(user),
    action: at ? "announcement.scheduled" : "announcement.posted",
    targetType: "announcement",
    targetId: made.id,
    targetLabel: title,
    details: { level, audience: to === "all" ? "all" : `${groupIds.length} groups`, ...(at ? { at, email } : { emailed: emails.length }), webhooks },
    ip: req ? ipFrom(req) : null,
  });
  if (!at) await carryOut(made.id);
  return { announcement: made, emailed: emails.length, already: false };
}

const byKey = async (userId: number, key: string): Promise<Announcement | undefined> =>
  (await pool().query<Announcement>("SELECT * FROM announcements WHERE created_by = $1 AND post_key = $2", [userId, key])).rows[0];

/** A scheduled one now, by a person. Its emails are asked about again: the number may have moved since. */
export async function postScheduledNow(user: SessionUser, id: number, saidYesTo: unknown, req?: Request): Promise<Posted> {
  const row = await managed(id);
  if (row.state !== "scheduled" || row.archived_at) throw new AnnouncementError("It isn't waiting to be posted any more.", 409);
  const emails = row.send_email ? await confirmedEmails(await audienceOf(row), saidYesTo) : [];
  const client = await pool().connect();
  let posted: Announcement | undefined;
  try {
    await client.query("BEGIN");
    posted = (await client.query<Announcement>(`UPDATE announcements SET ${GOES_LIVE}, mail_state = $2 WHERE id = $1 AND state = 'scheduled' AND archived_at IS NULL RETURNING *`, [id, emails.length ? "sending" : ""])).rows[0];
    if (posted && emails.length) await client.query("INSERT INTO announcement_deliveries (announcement_id, email) SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING", [id, emails]);
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
  if (!posted) throw new AnnouncementError("It has just been posted.", 409);
  await audit({ actor: actorFrom(user), action: "announcement.posted", targetType: "announcement", targetId: id, targetLabel: posted.title, details: { emailed: emails.length, webhooks: posted.send_webhooks }, ip: req ? ipFrom(req) : null });
  await carryOut(id);
  return { announcement: posted, emailed: emails.length, already: false };
}

/** What changes the moment one goes live. The days it stays on the dashboards run from then, however late the server was. */
const GOES_LIVE = `state = 'posted', posted_at = now(), webhooks_due = send_webhooks,
  expires_at = CASE WHEN expires_at IS NOT NULL AND publish_at IS NOT NULL THEN now() + (expires_at - publish_at) ELSE expires_at END`;

/** The minute's work: due ones go live, then whatever is still to be sent. Never throws. */
export async function announcementTick(): Promise<void> {
  try {
    await dbReady();
    const due = (
      await pool().query<Announcement>(
        `UPDATE announcements SET ${GOES_LIVE}, mail_state = CASE WHEN send_email THEN 'due' ELSE '' END
          WHERE state = 'scheduled' AND archived_at IS NULL AND publish_at <= now() RETURNING *`
      )
    ).rows;
    for (const a of due) {
      await audit({ actor: { name: "system" }, action: "announcement.posted", targetType: "announcement", targetId: a.id, targetLabel: a.title, details: { scheduled: true, email: a.send_email, webhooks: a.send_webhooks } });
    }
    const left = await pool().query<{ id: number }>("SELECT id FROM announcements WHERE state = 'posted' AND (webhooks_due OR mail_state IN ('due', 'sending')) ORDER BY id");
    for (const r of left.rows) await finishOne(r.id);
  } catch (e) {
    logEvent("error", "announcement.tick_failed", { error: e instanceof Error ? e.message : String(e) });
  }
}

/** Chat posts and emails of a posted one, as far as they get in a few seconds; the rest goes on without the page. */
async function carryOut(id: number): Promise<void> {
  const work = runJob("announcement-mail", () => finishOne(id));
  await Promise.race([work, new Promise((r) => setTimeout(r, WAIT_MS).unref?.())]);
}

async function finishOne(id: number): Promise<void> {
  // Taken off before it is sent: one chat post, or none when the server stops right here.
  const hook = (await pool().query<Announcement>("UPDATE announcements SET webhooks_due = false WHERE id = $1 AND webhooks_due AND state = 'posted' RETURNING *", [id])).rows[0];
  if (hook) {
    const origin = await mailOrigin();
    await notifyWebhooks("announcement.posted", { title: hook.title, actor: hook.author_name, note: hook.body, url: origin ? `${origin}/news/${id}` : undefined });
  }
  await sendEmails(id);
}

// --- Emails ---------------------------------------------------------------------------

let sendForTests: typeof sendMail | null = null;
/** Tests: replace the mailer (null restores it). */
export function setAnnouncementSenderForTests(fn: typeof sendMail | null): void {
  sendForTests = fn;
}

export const UNSURE = "The server stopped while this one was being handed over. It may have gone out, so it isn't sent again.";

/** Hand over the emails of one announcement that are still waiting. One instance at a time, one address at a time. */
async function sendEmails(id: number): Promise<void> {
  const hold = `now() + interval '${CLAIM}'`;
  const a = (
    await pool().query<Announcement>(
      `UPDATE announcements SET mail_claimed_until = ${hold} WHERE id = $1 AND mail_state IN ('due', 'sending') AND (mail_claimed_until IS NULL OR mail_claimed_until < now()) RETURNING *`,
      [id]
    )
  ).rows[0];
  if (!a) return;
  if (a.mail_state === "due") {
    // Posted by its schedule: whoever it is for now.
    const emails = await newsEmails(await audienceOf(a), "announcement");
    const client = await pool().connect();
    try {
      await client.query("BEGIN");
      await client.query("INSERT INTO announcement_deliveries (announcement_id, email) SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING", [id, emails]);
      await client.query("UPDATE announcements SET mail_state = 'sending' WHERE id = $1", [id]);
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }
  // Only the holder of the claim marks a row, so one still marked is a stopped server's.
  await pool().query("UPDATE announcement_deliveries SET state = 'unsure', error = $2, updated_at = now() WHERE announcement_id = $1 AND state = 'sending'", [id, UNSURE]);

  const { subject, text, html } = await announcementMail(a);
  const send = sendForTests ?? sendMail;
  for (let n = 1; ; n++) {
    if (isDraining()) {
      await pool().query("UPDATE announcements SET mail_claimed_until = NULL WHERE id = $1", [id]);
      return;
    }
    if (n % 25 === 0) await pool().query(`UPDATE announcements SET mail_claimed_until = ${hold} WHERE id = $1`, [id]);
    const row = (
      await pool().query<{ email: string }>(
        `UPDATE announcement_deliveries SET state = 'sending', updated_at = now()
          WHERE announcement_id = $1 AND state = 'queued' AND email = (SELECT email FROM announcement_deliveries WHERE announcement_id = $1 AND state = 'queued' ORDER BY email LIMIT 1 FOR UPDATE SKIP LOCKED)
          RETURNING email`,
        [id]
      )
    ).rows[0];
    if (!row) break;
    try {
      // Into the outbox, which sends it under the mailbox's limits and retries by itself.
      await send([row.email], subject, text, html, undefined, undefined, { kind: "announcement" });
      await pool().query("UPDATE announcement_deliveries SET state = 'sent', error = '', updated_at = now() WHERE announcement_id = $1 AND email = $2", [id, row.email]);
    } catch (e) {
      const why = (e instanceof Error ? e.message : String(e)).replace(/\s+/g, " ").slice(0, 300);
      logEvent("error", "announcement.email_failed", { announcement_id: id, error: why });
      // Refused by the mailer: it wasn't queued, and can be tried again. Anything else (the database going away mid-write)
      // leaves it open whether it was, so it is never sent again.
      const refused = e instanceof MailSendError || (e as Error)?.name === "MailTooLargeError";
      await pool().query("UPDATE announcement_deliveries SET state = $4, error = $3, updated_at = now() WHERE announcement_id = $1 AND email = $2", [id, row.email, why, refused ? "failed" : "unsure"]);
    }
  }
  await pool().query("UPDATE announcements SET mail_state = 'done', mail_claimed_until = NULL WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM announcement_deliveries WHERE announcement_id = $1 AND state = 'queued')", [id]);
}

async function announcementMail(a: Announcement): Promise<{ subject: string; text: string; html: string }> {
  const [settings, origin] = await Promise.all([getAppSettings(), mailOrigin()]);
  return renderEmail(
    "announcement",
    {
      title: a.title,
      body: a.body,
      author_name: a.author_name,
      org_name: settings.company_name || "CompassDocs",
      dashboard_url: origin ? `${origin}/` : "",
      news_url: `${origin}/news/${a.id}`,
      level_prefix: a.level === "critical" ? "❗ " : a.level === "warning" ? "⚠️ " : "",
    },
    origin
  );
}

/** "Email the 4 that failed": only those, and never one that may have gone out. */
export async function retryFailedEmails(user: SessionUser, id: number, req?: Request): Promise<number> {
  const row = await managed(id);
  if (row.state !== "posted") throw new AnnouncementError(NOT_FOUND, 404);
  const r = await pool().query("UPDATE announcement_deliveries SET state = 'queued', error = '', updated_at = now() WHERE announcement_id = $1 AND state = 'failed'", [id]);
  const n = r.rowCount ?? 0;
  if (!n) throw new AnnouncementError("Everyone it could be sent to has it.", 409);
  await pool().query("UPDATE announcements SET mail_state = 'sending' WHERE id = $1", [id]);
  await audit({ actor: actorFrom(user), action: "announcement.email_retried", targetType: "announcement", targetId: id, targetLabel: row.title, details: { people: n }, ip: req ? ipFrom(req) : null });
  await carryOut(id);
  return n;
}

// --- Changing it ------------------------------------------------------------------------

/** One an editor of announcements may change: never a person's own mention card. */
async function managed(id: number): Promise<Announcement> {
  await dbReady();
  const row = validId(id) ? (await pool().query<Announcement>("SELECT * FROM announcements WHERE id = $1 AND target_user_id IS NULL", [id])).rows[0] : undefined;
  if (!row) throw new AnnouncementError(NOT_FOUND, 404);
  return row;
}

async function audienceOf(a: Pick<Announcement, "id" | "audience">): Promise<NewsAudience> {
  if (a.audience === "all") return "all";
  return (await pool().query<{ group_id: number }>("SELECT group_id FROM announcement_groups WHERE announcement_id = $1", [a.id])).rows.map((r) => r.group_id);
}

export interface EditInput {
  title?: unknown;
  body?: unknown;
  level?: unknown;
  audience?: unknown;
  group_ids?: unknown;
  /** ISO, or null for "until someone takes it off". */
  expires_at?: unknown;
  /** Off the dashboards now; it stays in News. */
  ended?: unknown;
  /** Scheduled ones only. Setting it also puts a canceled one back on the schedule. */
  publish_at?: unknown;
  email?: unknown;
  notify_webhooks?: unknown;
  /** The version the edit started from. */
  base_version?: unknown;
}

/** Change what an announcement says, who it is for or how long it shows. Nobody is emailed. */
export async function editAnnouncement(user: SessionUser, id: number, input: EditInput, req?: Request): Promise<Announcement> {
  const row = await managed(id);
  const base = input.base_version === undefined ? row.version : Number(input.base_version);
  const has = (k: keyof EditInput) => input[k] !== undefined;
  const title = has("title") ? wordsFrom(input.title, "title") : row.title;
  const body = has("body") ? wordsFrom(input.body, "message") : row.body;
  const level = has("level") ? levelFrom(input.level) : row.level;
  const audience = has("audience") ? (input.audience === "groups" ? "groups" : "all") : row.audience;
  const groups = has("audience") && audience === "groups" ? await knownGroups(input.group_ids) : null;
  const waiting = row.state === "scheduled";
  if ((has("publish_at") || has("email") || has("notify_webhooks")) && !waiting) throw new AnnouncementError("It is posted already: its time and its emails can't change any more.", 409);
  const publishAt = has("publish_at") ? whenFrom(input.publish_at) : null;
  const email = has("email") ? input.email === true : row.send_email;
  if (email && !row.send_email && !(await mailConfigured())) throw new AnnouncementError("Email isn't set up (Settings → Notifications → Email).", 422);
  let expires: string | null | undefined;
  if (input.ended === true) expires = new Date().toISOString();
  else if (input.expires_at === null) expires = null;
  else if (has("expires_at")) {
    const at = new Date(typeof input.expires_at === "string" ? input.expires_at : NaN);
    if (Number.isNaN(at.getTime()) || at.getTime() > Date.now() + 2 * MAX_AHEAD_MS) throw new AnnouncementError("Pick a valid date and time.");
    expires = at.toISOString();
  }
  const reworded = title !== row.title || body !== row.body;

  const client = await pool().connect();
  let saved: Announcement | undefined;
  try {
    await client.query("BEGIN");
    // "ended" takes the database's clock, which is the one that decides what is live.
    saved = (
      await client.query<Announcement>(
        `UPDATE announcements SET title = $3, body = $4, level = $5, audience = $6, version = version + 1,
            edited_at = CASE WHEN $7 AND state = 'posted' THEN now() ELSE edited_at END,
            edited_by_name = CASE WHEN $7 AND state = 'posted' THEN $8 ELSE edited_by_name END,
            expires_at = CASE WHEN $14 THEN now()
                              WHEN $9 THEN $10::timestamptz
                              WHEN $11::timestamptz IS NOT NULL AND expires_at IS NOT NULL AND publish_at IS NOT NULL THEN $11::timestamptz + (expires_at - publish_at)
                              ELSE expires_at END,
            archived_at = CASE WHEN $11::timestamptz IS NOT NULL THEN NULL ELSE archived_at END,
            publish_at = COALESCE($11::timestamptz, publish_at), send_email = $12, send_webhooks = $13
          WHERE id = $1 AND version = $2 AND state = $15 RETURNING *`,
        [
          id,
          Number.isInteger(base) ? base : -1,
          title,
          body,
          level,
          audience,
          reworded,
          (user.name || user.username).slice(0, 100),
          expires !== undefined,
          expires ?? null,
          publishAt,
          email,
          has("notify_webhooks") ? input.notify_webhooks === true : row.send_webhooks,
          input.ended === true,
          row.state,
        ]
      )
    ).rows[0];
    if (saved && has("audience")) {
      await client.query("DELETE FROM announcement_groups WHERE announcement_id = $1", [id]);
      if (groups) await client.query("INSERT INTO announcement_groups (announcement_id, group_id) SELECT $1, unnest($2::int[])", [id, groups]);
    }
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
  if (!saved) {
    const now = await managed(id);
    throw new AnnouncementError(
      now.state !== row.state ? "It was posted while you were changing it. Nothing was saved." : "Someone else changed this announcement after you opened it. Nothing was overwritten, and your text is still here.",
      409,
      { conflict: true, announcement: (await listAnnouncements([id]))[0] ?? null }
    );
  }
  await audit({
    actor: actorFrom(user),
    action: input.ended === true ? "announcement.ended" : "announcement.edited",
    targetType: "announcement",
    targetId: id,
    targetLabel: saved.title,
    details: {
      changed: [
        title !== row.title && "title",
        body !== row.body && "message",
        level !== row.level && "level",
        has("audience") && "audience",
        expires !== undefined && "until",
        publishAt && "time",
      ].filter(Boolean),
      ...(publishAt ? { at: publishAt } : {}),
    },
    ip: req ? ipFrom(req) : null,
  });
  return saved;
}

/** Taken down: off the dashboards and out of News, for everyone, until it is put back. A scheduled one is canceled. */
export async function setAnnouncementArchived(user: SessionUser, id: number, archived: boolean, req?: Request): Promise<void> {
  const row = await managed(id);
  if (!archived && row.state === "scheduled" && row.archived_at && Date.parse(row.publish_at ?? "") <= Date.now()) {
    throw new AnnouncementError("Its time has passed. Edit it and pick a new one.", 409);
  }
  // Canceling must not lose a race with the clock without saying so.
  const r = await pool().query("UPDATE announcements SET archived_at = CASE WHEN $2 THEN now() END WHERE id = $1 AND state = $3", [id, archived, row.state]);
  if (!r.rowCount) throw new AnnouncementError("It has just been posted.", 409);
  await audit({
    actor: actorFrom(user),
    action: row.state === "scheduled" ? (archived ? "announcement.unscheduled" : "announcement.scheduled") : archived ? "announcement.archived" : "announcement.unarchived",
    targetType: "announcement",
    targetId: id,
    targetLabel: row.title,
    ip: req ? ipFrom(req) : null,
  });
}

export async function deleteAnnouncement(user: SessionUser, id: number, req?: Request): Promise<void> {
  const row = await managed(id);
  await pool().query("DELETE FROM announcements WHERE id = $1", [id]);
  await audit({ actor: actorFrom(user), action: "announcement.deleted", targetType: "announcement", targetId: id, targetLabel: row.title, ip: req ? ipFrom(req) : null });
}

// --- The writers' list --------------------------------------------------------------------

/** Every announcement, for the people who write them: what waits and what is live first, then the past, newest first. */
export async function listAnnouncements(only?: number[]): Promise<AnnouncementRow[]> {
  await dbReady();
  const r = await pool().query(
    `SELECT a.id, a.title, a.body, a.level, a.author_name, a.audience, a.state, a.publish_at, COALESCE(a.posted_at, a.created_at) AS posted_at,
            a.expires_at, a.archived_at, a.edited_at, a.version, a.send_email, a.send_webhooks,
            COALESCE((SELECT json_agg(json_build_object('id', g.id, 'name', g.name) ORDER BY g.name) FROM announcement_groups ag JOIN groups g ON g.id = ag.group_id WHERE ag.announcement_id = a.id), '[]'::json) AS groups,
            (SELECT count(*)::int FROM announcement_dismissals d WHERE d.announcement_id = a.id) AS dismissed_count,
            (SELECT json_build_object('sent', count(*) FILTER (WHERE d.state = 'sent'), 'failed', count(*) FILTER (WHERE d.state = 'failed'),
                                      'waiting', count(*) FILTER (WHERE d.state IN ('queued', 'sending')), 'unsure', count(*) FILTER (WHERE d.state = 'unsure'),
                                      'error', COALESCE(min(d.error) FILTER (WHERE d.state = 'failed'), ''))
               FROM announcement_deliveries d WHERE d.announcement_id = a.id) AS mail
       FROM announcements a
      WHERE a.target_user_id IS NULL AND ($1::int[] IS NULL OR a.id = ANY($1::int[]))
      ORDER BY COALESCE(a.archived_at IS NOT NULL OR (a.state = 'posted' AND a.expires_at <= now()), false), COALESCE(a.posted_at, a.created_at) DESC, a.id DESC
      LIMIT 300`,
    [only ?? null]
  );
  return r.rows;
}
