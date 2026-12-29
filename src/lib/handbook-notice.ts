import "server-only";

// Telling a handbook's readers that it is published, or has changed (1.29.9).
// Only when its editor asks for it: the publish box is on for the first
// edition, a later change is offered off.
//
// Who: the people who can open it, which is its audience as every other rule
// reads it (lib/db handbookAudienceAdmitsSql: a space handbook's readers must
// be able to read the space), active accounts, without the person who sends
// it. How: the bell and email as each of them has chosen
// (lib/notify-policy, event handbook_published). Once: the row in
// handbook_notices is written first, and whoever writes it sends.

import { pool, dbReady, handbookAudienceAdmitsSql, listHandbookItemRows } from "./db";
import type { HandbookRow } from "./db";
import { actorFrom, audit, ipFrom } from "./audit";
import { featureEnabled } from "./ee";
import { editableHandbookRow, HandbookError, HANDBOOK_NOT_PUBLISHED, type HandbookUser } from "./handbooks";
import { handbookItemsLabel, handbookTypeCounts } from "./handbook-shared";
import { notify } from "./notifications";
import { emailGate, emailRecipients } from "./notify-policy";
import { mailConfigured } from "./mail-config";
import { sendMail } from "./mailer";
import { renderEmail } from "./email-templates";
import { mailOrigin } from "./workspace-origin";
import { logEvent } from "./log";

export type HandbookNoticeKind = "published" | "changed";

/** The active accounts that can open this handbook once it is published, but one. */
async function readerIds(handbookId: number, but: number): Promise<number[]> {
  const r = await pool().query<{ id: number }>(
    `SELECT u.id FROM handbooks h JOIN users u ON u.status = 'active'
      WHERE h.id = $1 AND u.id <> $2 AND ${handbookAudienceAdmitsSql("h", "u.id")} ORDER BY u.id`,
    [handbookId, but]
  );
  return r.rows.map((x) => x.id);
}

export interface ReadersToTell {
  /** How many a note would reach: everyone who can open it, but you. */
  people: number;
  /** When its readers were last told, and of what; null when never. */
  told_at: string | null;
}

/** What the editor's boxes say before anything goes out. For someone who may edit the handbook. */
export async function readersToTell(user: HandbookUser, handbookId: number): Promise<ReadersToTell> {
  const row = await editableHandbookRow(user, handbookId);
  const [ids, last] = await Promise.all([
    readerIds(row.id, user.id),
    pool().query<{ at: string }>("SELECT created_at AS at FROM handbook_notices WHERE handbook_id = $1 ORDER BY id DESC LIMIT 1", [row.id]),
  ]);
  return { people: ids.length, told_at: last.rows[0]?.at ?? null };
}

export interface Told {
  /** People the note is for; 0 when they were told of this very version already. */
  people: number;
  already: boolean;
  /** The sending itself, after the answer: a thousand emails don't hold up the page. */
  sending: Promise<void>;
}

/**
 * Tell the readers of a published handbook. `published`: this edition went
 * live (once per publish). `changed`: what was saved since (once per save).
 */
export async function tellReaders(user: HandbookUser, handbookId: number, kind: HandbookNoticeKind, req?: Request): Promise<Told> {
  const row = await editableHandbookRow(user, handbookId);
  if (row.status !== "published" || !row.published_at) throw new HandbookError(HANDBOOK_NOT_PUBLISHED, 409);
  await dbReady();
  const ids = await readerIds(row.id, user.id);
  const actor = user.name || user.username || "";
  // The moment is read from the row itself, to the microsecond, so two
  // presses are about the same one.
  const claimed = await pool().query<{ id: number }>(
    `INSERT INTO handbook_notices (handbook_id, kind, about_at, people, sent_by, sent_by_name)
     SELECT h.id, $2, ${kind === "published" ? "h.published_at" : "h.updated_at"}, $3, $4, $5 FROM handbooks h
      WHERE h.id = $1 AND h.status = 'published'
     ON CONFLICT (handbook_id, kind, about_at) DO NOTHING RETURNING id`,
    [row.id, kind, ids.length, user.id, actor]
  );
  if (!claimed.rows[0]) return { people: 0, already: true, sending: Promise.resolve() };
  await audit({
    actor: actorFrom({ id: user.id, role: user.role, name: user.name ?? "", username: user.username ?? "" }),
    action: "handbook.readers_told",
    targetType: "handbook",
    targetId: row.id,
    targetLabel: row.title,
    details: { handbook_id: row.id, about: kind, people: ids.length },
    ip: req ? ipFrom(req) : null,
  });
  return {
    people: ids.length,
    already: false,
    sending: send(row, kind, ids, actor).catch((e) =>
      logEvent("error", "handbook.notice_failed", { handbook_id: row.id, error: e instanceof Error ? e.message : String(e) })
    ),
  };
}

async function send(row: HandbookRow, kind: HandbookNoticeKind, ids: number[], actor: string): Promise<void> {
  if (!ids.length) return;
  const [items, licensed, origin] = await Promise.all([listHandbookItemRows([row.id]), featureEnabled("policy_ack"), mailOrigin()]);
  // What a reader sees in it, never its drafts.
  const contents = handbookItemsLabel(handbookTypeCounts(items.filter((i) => i.live)));
  const asks = licensed && row.confirm_whole === 1;
  const confirmLine = asks ? "It asks you to confirm it once you have read it." : "";
  const link = `/handbooks/${row.id}`;
  const item = {
    title: `${actor} ${kind} the handbook "${row.title}"`,
    body: [`${contents}.`, confirmLine].filter(Boolean).join(" "),
    link,
  };
  await notify(ids, { kind: "handbook_published", ...item, actorName: actor, origin });

  if (!(await mailConfigured())) return;
  const people = await emailRecipients(ids);
  const gate = await emailGate(people.map((p) => p.id), "handbook_published");
  const wanted = people.filter((p) => gate.allows(p.id));
  if (!wanted.length) return;
  const { subject, text, html } = await renderEmail(
    "handbook_published",
    {
      handbook_title: row.title,
      actor_name: actor,
      action: kind,
      contents,
      confirm_line: confirmLine,
      handbook_url: `${origin}${link}`,
      manage_url: `${origin}/account/notifications`,
    },
    origin
  );
  // One each, never a shared To: a reader doesn't see who else is one.
  for (const p of wanted) {
    try {
      await gate.route(p.id, item, () => sendMail([p.email], subject, text, html, undefined, undefined, { kind: "handbook" }));
    } catch (e) {
      logEvent("error", "handbook.notice_email_failed", { handbook_id: row.id, user_id: p.id, error: e instanceof Error ? e.message : String(e) });
    }
  }
}
