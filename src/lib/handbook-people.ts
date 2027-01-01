import "server-only";

// Who still has to confirm a handbook as a whole (1.29.9): the names behind
// "64% confirmed", a reminder, and a CSV. "Confirmed" is the bar's own rule
// (lib/db handbookProgressCounts): a whole-handbook confirmation of the
// contents as they stand now, by an active account in the audience.
//
// Whose names: what the confirmation reports already show each person, and
// only of a handbook they can open.
//   all    compliance.program_read (the compliance desk); or someone who
//          edits the handbook and may read the confirmation record there
//          (document.ack_roster_read on its space, everywhere for a
//          workspace handbook). Editing alone shows the numbers, as before.
//   team   somebody who may open Compliance › Team: the members of the groups
//          that page shows them who are in the audience, and nobody else (the
//          groups they lead; every group with compliance.team_read).
// Reminding: compliance.program_manage, or that editor with
// document.ack_require there, for all; a lead for the members they lead.
// The CSV: compliance.export, or that editor; the team page has none.
//
// The reminder limits are the reports' too: once an hour per person, and for
// a lead once per the reminder interval (the space's, else the workspace's).

import { pool, dbReady, handbookAudienceAdmitsSql, getHandbookRow, listGroupNames, listHandbookItemRows } from "./db";
import type { HandbookRow } from "./db";
import { grantsFor, holds, spacesWith, legacyAuthzEnforcement } from "./authz";
import type { PermissionKey } from "./permissions";
import { userHolds } from "./access";
import { teamViewAccess } from "./team-access";
import { sweepDefaults, workspaceDueDefaults } from "./compliance";
import { remindedAgoSentence, daysSince } from "./team-digest";
import { dueNoticeTitle } from "./ack-remind";
import { actorFrom, audit, ipFrom } from "./audit";
import { featureEnabled } from "./ee";
import { csvCell } from "./csv";
import {
  canManageOwner,
  canRead,
  handbookFingerprint,
  HandbookError,
  HANDBOOK_NOT_ASKED,
  HANDBOOK_NOT_FOUND,
  HANDBOOK_PEOPLE_DENIED,
  type HandbookSummary,
  type HandbookUser,
} from "./handbooks";
import { notify } from "./notifications";
import { emailGate, emailRecipients } from "./notify-policy";
import { mailConfigured } from "./mail-config";
import { sendMail } from "./mailer";
import { renderEmail } from "./email-templates";
import { mailOrigin } from "./workspace-origin";
import { logEvent } from "./log";
import type { Role } from "./types";

/** The most rows one answer holds; the page says how many there are and offers a search. */
export const PEOPLE_MAX = 200;
/** Nobody is reminded twice within the hour, whoever asks (lib/ack-bulk BULK_REMIND_WINDOW_MS). */
const HOUR = 60;

/** The person, with what each may be shown and may do. */
export interface PeopleAccess {
  scope: "all" | "team" | null;
  /** The groups whose members a "team" viewer sees; [] for "all". */
  groups: number[];
  remind: "all" | "led" | null;
  /** Groups this person leads (the reminder's bound for a lead). */
  led: number[];
  csv: boolean;
}

interface Rights {
  programRead: boolean;
  programManage: boolean;
  exportAll: boolean;
  /** Where the person may read the record, and ask for confirmations: "all" or space ids. */
  roster: "all" | number[];
  require: "all" | number[];
  team: number[] | null;
  led: number[];
}

async function rightsOf(user: HandbookUser): Promise<Rights> {
  const u = user as { id: number; role: Role };
  const legacy = legacyAuthzEnforcement();
  const grants = legacy ? null : await grantsFor(user.id);
  const where = async (key: PermissionKey): Promise<"all" | number[]> =>
    grants ? spacesWith(grants, key) : (await userHolds(u, key, { legacyMin: "approver" })) ? "all" : [];
  const global = async (key: PermissionKey) => (grants ? holds(grants, key) : userHolds(u, key, { legacyMin: "admin" }));
  const [programRead, programManage, exportAll, roster, require, access] = await Promise.all([
    global("compliance.program_read"),
    global("compliance.program_manage"),
    global("compliance.export"),
    where("document.ack_roster_read"),
    where("document.ack_require"),
    teamViewAccess(user.id),
  ]);
  const led = access.groups.map((g) => g.id);
  const team = !access.allowed ? null : access.every ? (await listGroupNames()).map((g) => g.id) : led;
  return { programRead, programManage, exportAll, roster, require, team, led };
}

const covers = (where: "all" | number[], spaceId: number | null) => where === "all" || (spaceId !== null && where.includes(spaceId));

function accessTo(r: Rights, spaceId: number | null, canEdit: boolean): PeopleAccess {
  const steward = canEdit && covers(r.roster, spaceId);
  const scope = r.programRead || steward ? "all" : r.team ? "team" : null;
  return {
    scope,
    groups: scope === "team" ? r.team! : [],
    remind: scope === null ? null : r.programManage || (canEdit && covers(r.require, spaceId)) ? "all" : r.team && r.led.length ? "led" : null,
    led: r.led,
    csv: scope === "all" && (r.exportAll || steward),
  };
}

/** Whom SQL shows: `u` is in one of these groups. "all" shows everyone. */
const inGroups = (param: string) => `EXISTS (SELECT 1 FROM group_members hgm WHERE hgm.user_id = u.id AND hgm.group_id = ANY(${param}::int[]))`;

const CONFIRMED_AT = (fingerprint: string) =>
  `(SELECT max(hc.confirmed_at) FROM handbook_confirmations hc WHERE hc.handbook_id = h.id AND hc.user_id = u.id AND hc.fingerprint = ${fingerprint})`;

/** The current contents' fingerprint: what a confirmation has to be of. */
async function fingerprintOf(handbookId: number): Promise<string> {
  return handbookFingerprint((await listHandbookItemRows([handbookId])).filter((i) => i.live));
}

/**
 * The list page's rows with whose names each opens, and a lead's own numbers
 * where the person had none. `rows` are the caller's own (listHandbooks), so
 * every one is a handbook they can open.
 */
export async function withPeopleAccess(user: HandbookUser, rows: HandbookSummary[]): Promise<HandbookSummary[]> {
  const asked = (h: HandbookSummary) => h.confirm_whole && h.status === "published";
  if (!rows.some(asked) || !(await featureEnabled("policy_ack"))) return rows;
  const rights = await rightsOf(user);
  const out: HandbookSummary[] = [];
  for (const h of rows) {
    const access = asked(h) ? accessTo(rights, h.space_id, h.can_edit) : null;
    if (!access?.scope) out.push({ ...h, people: null });
    else if (access.scope === "all") out.push({ ...h, people: "all" });
    else {
      const team = await counts(h.id, access.groups);
      // None of their people read it: there is nothing to open.
      out.push(team.audience > 0 ? { ...h, people: "team", team_progress: h.progress ? null : team } : { ...h, people: null });
    }
  }
  return out;
}

async function counts(handbookId: number, groups: number[] | null): Promise<{ audience: number; confirmed: number; pct: number }> {
  const r = await pool().query<{ audience: number; confirmed: number }>(
    `SELECT count(*)::int AS audience, (count(*) FILTER (WHERE ${CONFIRMED_AT("$2")} IS NOT NULL))::int AS confirmed
       FROM handbooks h JOIN users u ON u.status = 'active'
      WHERE h.id = $1 AND ${handbookAudienceAdmitsSql("h", "u.id")}${groups ? ` AND ${inGroups("$3")}` : ""}`,
    groups ? [handbookId, await fingerprintOf(handbookId), groups] : [handbookId, await fingerprintOf(handbookId)]
  );
  const { audience, confirmed } = r.rows[0];
  return { audience, confirmed, pct: audience > 0 ? Math.round((confirmed * 100) / audience) : 0 };
}

export interface HandbookPerson {
  id: number;
  name: string;
  username: string;
  /** '' for a lead: Compliance › Team shows no addresses either. */
  email: string;
  /** Of the contents as they stand; null while they still have to. */
  confirmed_at: string | null;
  /** They confirmed an earlier edition, and it has changed since. */
  earlier_at: string | null;
  reminded_at: string | null;
  /** Whether Remind works on this person for this viewer now, and if not, why. */
  may_remind: boolean;
  why_not: string | null;
}

export interface HandbookPeople {
  handbook: { id: number; title: string };
  scope: "all" | "team";
  waiting: number;
  confirmed: number;
  rows: HandbookPerson[];
  /** How many match, when more than `rows` holds. */
  total: number;
  can: { remind: boolean; csv: boolean };
}

/** The handbook and what this person may see of its people; throws 404 or 403 the way every handbook route does. */
async function open(user: HandbookUser, handbookId: number): Promise<{ row: HandbookRow; access: PeopleAccess }> {
  await dbReady();
  const row = await getHandbookRow(handbookId);
  if (!row || !(await canRead(user, handbookId))) throw new HandbookError(HANDBOOK_NOT_FOUND, 404);
  const access = accessTo(await rightsOf(user), row.space_id, await canManageOwner(user, row.space_id));
  if (!access.scope) throw new HandbookError(HANDBOOK_PEOPLE_DENIED, 403);
  if (row.status !== "published" || row.confirm_whole !== 1) throw new HandbookError(HANDBOOK_NOT_ASKED, 409);
  return { row, access };
}

/** Days between two reminders by a lead: the owning space's number, else the workspace's (the policies' own cascade). */
async function leadInterval(spaceId: number | null): Promise<number> {
  const workspace = sweepDefaults(await workspaceDueDefaults()).remind_every_days;
  if (spaceId === null) return workspace;
  const r = await pool().query<{ n: number | null }>("SELECT (policy_defaults->>'remind_every_days')::int AS n FROM spaces WHERE id = $1", [spaceId]);
  return r.rows[0]?.n ?? workspace;
}

interface PersonRow extends Omit<HandbookPerson, "may_remind" | "why_not"> {
  led: boolean;
}

/** One query for the page, the CSV and the reminder, so they never disagree about who is meant. */
async function peopleRows(
  row: HandbookRow,
  access: PeopleAccess,
  opts: { show?: "waiting" | "confirmed"; q?: string; ids?: number[]; limit?: number }
): Promise<{ rows: PersonRow[]; total: number }> {
  const params: unknown[] = [row.id, await fingerprintOf(row.id), access.led];
  const p = (v: unknown) => `$${params.push(v)}`;
  let where = `h.id = $1 AND ${handbookAudienceAdmitsSql("h", "u.id")}`;
  if (access.scope === "team") where += ` AND ${inGroups(p(access.groups))}`;
  if (opts.ids) where += ` AND u.id = ANY(${p(opts.ids)}::int[])`;
  if (opts.q) {
    const like = p(`%${opts.q.replace(/[\\%_]/g, "\\$&")}%`);
    where += ` AND (u.name ILIKE ${like} OR u.username ILIKE ${like}${access.scope === "all" ? ` OR u.email ILIKE ${like}` : ""})`;
  }
  const r = await pool().query<PersonRow & { total: number }>(
    `SELECT x.*, count(*) OVER ()::int AS total FROM (
       SELECT u.id, COALESCE(NULLIF(u.name, ''), u.username) AS name, u.username, ${access.scope === "all" ? "u.email" : "''"} AS email,
              ${CONFIRMED_AT("$2")} AS confirmed_at,
              (SELECT max(hc.confirmed_at) FROM handbook_confirmations hc
                WHERE hc.handbook_id = h.id AND hc.user_id = u.id AND hc.fingerprint <> $2) AS earlier_at,
              hr.reminded_at, ${inGroups("$3")} AS led
         FROM handbooks h JOIN users u ON u.status = 'active'
         LEFT JOIN handbook_reminders hr ON hr.handbook_id = h.id AND hr.user_id = u.id
        WHERE ${where}) x
      ${opts.show ? `WHERE x.confirmed_at IS ${opts.show === "waiting" ? "NULL" : "NOT NULL"}` : ""}
      ORDER BY (x.confirmed_at IS NOT NULL), lower(x.name), x.id${opts.limit ? ` LIMIT ${p(opts.limit)}` : ""}`,
    params
  );
  return { rows: r.rows.map(({ total: _, ...x }) => x), total: r.rows[0]?.total ?? 0 };
}

/** Why this person can't be reminded now, or null. `days` is a lead's interval. */
function whyNot(p: PersonRow, access: PeopleAccess, days: number): string | null {
  if (p.confirmed_at) return `${p.name} has already confirmed it.`;
  if (access.remind === null) return HANDBOOK_PEOPLE_DENIED;
  if (access.remind === "led" && !p.led) return "You can only remind members of groups you lead.";
  if (!p.reminded_at) return null;
  const minutes = (Date.now() - new Date(p.reminded_at).getTime()) / 60_000;
  const wait = access.remind === "led" ? days * 24 * 60 : HOUR;
  return minutes < wait ? remindedAgoSentence(p.name, daysSince(p.reminded_at)) : null;
}

export async function handbookPeople(
  user: HandbookUser,
  handbookId: number,
  opts: { show?: "waiting" | "confirmed"; q?: string } = {}
): Promise<HandbookPeople> {
  const { row, access } = await open(user, handbookId);
  const [{ rows, total }, tally, days] = await Promise.all([
    peopleRows(row, access, { show: opts.show, q: (opts.q ?? "").trim().slice(0, 100), limit: PEOPLE_MAX }),
    counts(row.id, access.scope === "team" ? access.groups : null),
    leadInterval(row.space_id),
  ]);
  return {
    handbook: { id: row.id, title: row.title },
    scope: access.scope!,
    waiting: tally.audience - tally.confirmed,
    confirmed: tally.confirmed,
    rows: rows.map(({ led, ...r }) => {
      const why = whyNot({ ...r, led }, access, days);
      return { ...r, may_remind: why === null, why_not: why };
    }),
    total,
    can: { remind: access.remind !== null, csv: access.csv },
  };
}

export const HANDBOOK_PEOPLE_CSV_HEADER = "name,username,email,status,confirmed_at,confirmed_an_earlier_edition_at,last_reminded_at,handbook";

/** Everyone the viewer sees, still to confirm first. Every cell through csvCell, so a name never runs as a formula. */
export async function handbookPeopleCsv(user: HandbookUser, handbookId: number, req?: Request): Promise<string> {
  const { row, access } = await open(user, handbookId);
  if (!access.csv) throw new HandbookError(HANDBOOK_PEOPLE_DENIED, 403);
  const { rows } = await peopleRows(row, access, {});
  await audit({
    actor: actorFrom({ id: user.id, role: user.role, name: user.name ?? "", username: user.username ?? "" }),
    action: "handbook.people_exported",
    targetType: "handbook",
    targetId: row.id,
    targetLabel: row.title,
    details: { handbook_id: row.id, rows: rows.length },
    ip: req ? ipFrom(req) : null,
  });
  return [
    HANDBOOK_PEOPLE_CSV_HEADER,
    ...rows.map((r) =>
      [r.name, r.username, r.email, r.confirmed_at ? "confirmed" : "still to confirm", r.confirmed_at, r.earlier_at, r.reminded_at, row.title].map(csvCell).join(",")
    ),
  ].join("\n");
}

export interface Reminded {
  reminded: number;
  /** People asked for who weren't: confirmed meanwhile, or reminded too recently. */
  skipped: number;
  sending: Promise<void>;
}

/**
 * Remind these people (all who still have to confirm, without `userIds`). One
 * person who can't be reminded now is a refusal with its reason (429 inside
 * the interval, as Compliance › Team); in a list they are skipped.
 */
export async function remindHandbookPeople(user: HandbookUser, handbookId: number, userIds: number[] | null, req?: Request): Promise<Reminded> {
  const { row, access } = await open(user, handbookId);
  if (access.remind === null) throw new HandbookError(HANDBOOK_PEOPLE_DENIED, 403);
  const [{ rows }, days] = await Promise.all([
    peopleRows(row, access, userIds ? { ids: userIds } : { show: "waiting" }),
    leadInterval(row.space_id),
  ]);
  if (userIds?.length === 1) {
    // Somebody this viewer isn't shown is absent, whoever they are.
    if (!rows[0]) throw new HandbookError(HANDBOOK_NOT_FOUND, 404);
    const why = whyNot(rows[0], access, days);
    if (why) throw new HandbookError(why, rows[0].confirmed_at ? 409 : access.remind === "led" && !rows[0].led ? 403 : 429);
  }
  const due = rows.filter((r) => whyNot(r, access, days) === null);
  const minutes = access.remind === "led" ? days * 24 * 60 : HOUR;
  // The stamp decides: two presses at once remind each person once.
  const claimed = due.length
    ? (
        await pool().query<{ user_id: number }>(
          `INSERT INTO handbook_reminders (handbook_id, user_id) SELECT $1, unnest($2::int[])
           ON CONFLICT (handbook_id, user_id) DO UPDATE SET reminded_at = now()
             WHERE handbook_reminders.reminded_at <= now() - make_interval(mins => $3)
           RETURNING user_id`,
          [row.id, due.map((r) => r.id), minutes]
        )
      ).rows.map((r) => r.user_id)
    : [];
  if (claimed.length) {
    await audit({
      actor: actorFrom({ id: user.id, role: user.role, name: user.name ?? "", username: user.username ?? "" }),
      action: "handbook.people_reminded",
      targetType: "handbook",
      targetId: row.id,
      targetLabel: row.title,
      details: { handbook_id: row.id, reminded: claimed.length, by: access.remind === "led" ? "lead" : "manager", user_ids: claimed },
      ip: req ? ipFrom(req) : null,
    });
  }
  return {
    reminded: claimed.length,
    skipped: (userIds?.length ?? rows.length) - claimed.length,
    sending: sendReminders(row, claimed, user.name || user.username || "").catch((e) =>
      logEvent("error", "handbook.reminder_failed", { handbook_id: row.id, error: e instanceof Error ? e.message : String(e) })
    ),
  };
}

/** The bell and the email a read-confirmation reminder is (event ack_due, its template), about the handbook. */
async function sendReminders(row: HandbookRow, ids: number[], actor: string): Promise<void> {
  if (!ids.length) return;
  const origin = await mailOrigin();
  // The start of the handbook (1.39.0): what it asks for is reading, and the reader leads to the confirmation.
  const link = `/handbooks/${row.id}`;
  const item = { title: dueNoticeTitle(row.title, null, false), body: "You still need to confirm this handbook.", link };
  await notify(ids, { kind: "ack_due", ...item, actorName: actor, origin });
  if (!(await mailConfigured())) return;
  const people = await emailRecipients(ids);
  const gate = await emailGate(people.map((p) => p.id), "ack_due");
  const { subject, text, html } = await renderEmail(
    "ack_due",
    { doc_title: row.title, doc_url: `${origin}${link}`, due_date: "", due_line: "", status_label: "Reminder", handbook_title: "", handbook_line: "" },
    origin
  );
  for (const p of people.filter((x) => gate.allows(x.id))) {
    try {
      await gate.route(p.id, item, () => sendMail([p.email], subject, text, html, undefined, undefined, { kind: "compliance" }));
    } catch (e) {
      logEvent("error", "handbook.reminder_email_failed", { handbook_id: row.id, user_id: p.id, error: e instanceof Error ? e.message : String(e) });
    }
  }
}
