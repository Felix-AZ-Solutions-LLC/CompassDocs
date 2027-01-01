// Helpdesk 1.29.8: Undo on a reply and on a solve. For a few seconds after
// Send or Solve (Desk settings → Undo send, 8 by default, 0 is off) the agent
// may take it back, and the customer has seen nothing: no email, no message
// in the portal or Get help, no notice, webhook, automation or SLA stamp.
//
//   wait     the route has checked everything it always checked and answers
//            202 { pending }. What goes out is one row here
//            (hd_pending_sends) and nowhere else: the message is no row in
//            hd_messages and the ticket is as it was, so there is nothing to
//            hide and nothing to put back. Colleagues see that a reply is on
//            its way (pendingOn), and one of them who sends meanwhile gets
//            the collision warning (othersOnTheirWay).
//   deliver  the server does it, not the page: a timer in the process that
//            took it, and the minute sweep (lib/periodic) for one whose
//            process stopped. One process claims the row (UPDATE … WHERE
//            state = 'waiting'), asks every check again and goes the same way
//            as a reply that never waited.
//   once     the message's own transaction marks the row 'posted'
//            (AddMessageInput.waited) or rolls back, so two processes, or a
//            restart in the middle, can't post it twice. A process that dies
//            between that and the email is finished by the sweep, unless the
//            email is in the outbox already.
//   undo     only its sender, only while it waits: one UPDATE, so it either
//            comes back whole or is already going.
//   changed  meanwhile: the customer wrote: the reply still goes, the status
//            it asked for is not set (a ticket is never solved over an
//            unread message) and a line on the ticket says so. Merged, in
//            the recycle bin, no longer theirs: nothing goes; the row stays
//            'failed' with the text and files, and its sender is told.
//
// Only the desk's own Send and Solve ask for it (`undo: true` in the body).
// The API, Claude, automations and bulk changes act at once, as before. A
// newbie's reply waits for a lead and needs no seconds of its own; a plain
// internal note is seen by no customer. One that logs a contact (1.30.0,
// lib/helpdesk/contact-log) waits too: it stops the ticket's clock.
// Server-only.

import "server-only";
import { toSessionUser } from "../auth";
import { getUserById, insertNotifications } from "../db";
import { after, runJob } from "../shutdown";
import type { SessionUser } from "../types";
import { canWorkTicket } from "./access";
import { hq, hqOne, withTx } from "./db-core";
import { checkDeskMessage, checkSolve, macroPatch, postDeskMessage, type DeskMessage } from "./desk-message";
import { addMacroChecklistsAs } from "./macros";
import { mergedLock } from "./merge";
import { addSystemMessage, applyMessage, getMessage } from "./messages";
import { newerMessages } from "./presence";
import { presenceInitials, NEWER_BODY_MAX, type HdNewerMessage } from "./presence-shared";
import { patchRefusal } from "./patch-caps";
import { releaseSend } from "./send-once";
import { getHelpdeskSettings } from "./settings";
import { getTicketById, getTicketRow, HdTicketError, updateTicket, validateTicketPatch } from "./tickets";
import { HD_STATUS_LABEL, type HdAttachment, type HdStatus, type HdTicket } from "./types";
import type { HdPendingKind, HdPendingSend, HdPendingState, HdTakenBack } from "./undo-send-shared";
import { ticketRef } from "./ticket-ref";

/** A row claimed this long ago belongs to a process that is gone. */
const STALE_SECONDS = 120;
/** How long a reply that didn't go out keeps its text, and a finished row anything at all. */
const FAILED_DAYS = 30;

type Body = Record<string, unknown>;
interface Payload {
  /** The request's body: a message's, or a solve's PATCH. */
  body?: Body;
  attachments?: HdAttachment[];
  /** Their ids, which the clean-up of unused uploads leaves alone (lib/helpdesk/attachments). */
  files?: number[];
  send_id?: string | null;
}
interface Row {
  id: number;
  ticket_id: number;
  user_id: number;
  kind: HdPendingKind;
  payload: Payload;
  last_message_id: number;
  ticket_status: HdStatus;
  origin: string;
  state: HdPendingState;
  error: string;
  message_id: number | null;
}

export async function undoSendSeconds(): Promise<number> {
  return (await getHelpdeskSettings()).undo_send_seconds;
}

// --- Waiting ---------------------------------------------------------------------------------

/** Keep it for `seconds`, then send it. The caller has checked that it may go now. */
export async function holdSend(
  user: { id: number },
  t: HdTicket,
  kind: HdPendingKind,
  p: { body: Body; attachments?: HdAttachment[]; sendId?: string | null },
  opts: { seconds: number; origin: string; /** The newest message its sender had seen: what is newer was not. */ seen?: number }
): Promise<{ id: number; seconds: number }> {
  const files = p.attachments ?? [];
  const payload: Payload = { body: p.body, attachments: files, files: files.map((f) => f.id), send_id: p.sendId ?? null };
  const id = await withTx(async (c) => {
    // One agent, one ticket: a second Send while the first still waits queues behind it (they go in order of due_at).
    const row = await hqOne<{ id: number }>(
      `INSERT INTO hd_pending_sends (ticket_id, user_id, kind, payload, last_message_id, ticket_status, origin, due_at)
       VALUES ($1, $2, $3, $4, LEAST(COALESCE((SELECT max(id) FROM hd_messages WHERE ticket_id = $1), 0), $8::int), $5, $6, now() + make_interval(secs => $7)) RETURNING id`,
      [t.id, user.id, kind, JSON.stringify(payload), t.status, opts.origin.slice(0, 300), opts.seconds, opts.seen ?? 2_147_483_647],
      c
    );
    // As sent: the box is empty, so the reply lock goes (lib/helpdesk/reply-lock).
    if (kind === "public") await (await import("./reply-lock")).releaseReplyLock(t.id, user.id, c);
    return row!.id;
  });
  after(opts.seconds * 1000 + 50, () => runJob("hd_undo_send", () => deliver(id)));
  return { id, seconds: opts.seconds };
}

/** The same Send asked for twice (its key, lib/helpdesk/send-once) while it waits: the one that is waiting. */
export async function waitingWith(userId: number, ticketId: number, sendId: string): Promise<{ id: number; seconds: number } | null> {
  const r = await hqOne<{ id: number; left: number }>(
    `SELECT id, GREATEST(0, extract(epoch FROM due_at - now()))::float8 AS left FROM hd_pending_sends
      WHERE user_id = $1 AND ticket_id = $2 AND payload ->> 'send_id' = $3 AND state IN ('waiting', 'sending', 'posted') ORDER BY id DESC LIMIT 1`,
    [userId, ticketId, sendId]
  );
  return r ? { id: r.id, seconds: Math.ceil(r.left) } : null;
}

/** The same for Solve, pressed twice. */
export async function waitingSolve(userId: number, ticketId: number): Promise<{ id: number; seconds: number } | null> {
  const r = await hqOne<{ id: number; left: number }>(
    `SELECT id, GREATEST(0, extract(epoch FROM due_at - now()))::float8 AS left FROM hd_pending_sends
      WHERE user_id = $1 AND ticket_id = $2 AND kind = 'solve' AND state IN ('waiting', 'sending') ORDER BY id DESC LIMIT 1`,
    [userId, ticketId]
  );
  return r ? { id: r.id, seconds: Math.ceil(r.left) } : null;
}

/** Is one of these files already in a reply of theirs that is on its way? */
export async function filesTaken(ids: number[]): Promise<boolean> {
  if (!ids.length) return false;
  return !!(await hqOne("SELECT 1 AS one FROM hd_pending_sends s, unnest($1::int[]) f WHERE s.state IN ('waiting', 'sending') AND s.payload -> 'files' @> to_jsonb(f) LIMIT 1", [ids]));
}

const VIEW = `s.id, t.number AS ticket_number, t.step_ref AS ticket_ref, s.user_id, COALESCE(NULLIF(u.name, ''), u.username) AS name, s.kind, s.state, s.error,
  GREATEST(0, extract(epoch FROM s.due_at - now()) * 1000)::int AS ms_left,
  COALESCE(s.payload -> 'body' ->> 'body', '') AS body, COALESCE(s.payload -> 'body' ->> 'then_status', s.payload -> 'body' ->> 'status') AS then_status,
  COALESCE(s.payload -> 'attachments', '[]'::jsonb) AS attachments, NULLIF(s.payload -> 'body' -> 'contact', 'null'::jsonb) AS contact`;
const VIEW_FROM = "hd_pending_sends s JOIN hd_tickets t ON t.id = s.ticket_id JOIN users u ON u.id = s.user_id";

/** For an agent who works the ticket: what is on its way (anyone's), and their own that didn't go out. */
export async function pendingOn(ticketId: number, userId: number): Promise<HdPendingSend[]> {
  return hq<HdPendingSend>(
    `SELECT ${VIEW} FROM ${VIEW_FROM} WHERE s.ticket_id = $1 AND (s.state IN ('waiting', 'sending') OR (s.state = 'failed' AND s.user_id = $2)) ORDER BY s.id LIMIT 20`,
    [ticketId, userId]
  );
}

/** One of this agent's own, whatever became of it. */
export async function pendingSend(id: number, userId: number): Promise<HdPendingSend | undefined> {
  return hqOne<HdPendingSend>(`SELECT ${VIEW} FROM ${VIEW_FROM} WHERE s.id = $1 AND s.user_id = $2`, [id, userId]);
}

/** Colleagues' replies on their way, for the collision warning (lib/helpdesk/presence). */
export async function othersOnTheirWay(ticketId: number, userId: number): Promise<HdNewerMessage[]> {
  const rows = await hq<{ user_id: number; name: string; kind: "public" | "internal"; body: string; last: number; created_at: Date }>(
    `SELECT s.user_id, COALESCE(NULLIF(u.name, ''), u.username) AS name, s.kind, COALESCE(s.payload -> 'body' ->> 'body', '') AS body, s.last_message_id AS last, s.created_at
       FROM hd_pending_sends s JOIN users u ON u.id = s.user_id
      WHERE s.ticket_id = $1 AND s.user_id <> $2 AND s.kind <> 'solve' AND s.state IN ('waiting', 'sending') ORDER BY s.id LIMIT 5`,
    [ticketId, userId]
  );
  return rows.map((r) => ({
    id: r.last,
    author_id: r.user_id,
    author_name: r.name,
    initials: presenceInitials(r.name),
    kind: r.kind,
    from_requester: false,
    body: r.body.length > NEWER_BODY_MAX ? `${r.body.slice(0, NEWER_BODY_MAX - 1)}…` : r.body,
    created_at: new Date(r.created_at).toISOString(),
  }));
}

/**
 * Take it back: its text and files, or null when it isn't theirs or is no
 * longer waiting. Also how one that didn't go out is put back in the box, or
 * let go of.
 */
export async function takeBackSend(id: number, userId: number): Promise<HdTakenBack | null> {
  const was = await pendingSend(id, userId);
  if (!was) return null;
  const r = await hqOne<{ ticket_id: number; send_id: string | null }>(
    `UPDATE hd_pending_sends s SET state = 'undone', finished_at = now(), payload = '{}'::jsonb
       FROM (SELECT id, payload ->> 'send_id' AS send_id FROM hd_pending_sends WHERE id = $1 FOR UPDATE) p
      WHERE s.id = p.id AND s.user_id = $2 AND s.state IN ('waiting', 'failed') RETURNING s.ticket_id, p.send_id`,
    [id, userId]
  );
  if (!r) return null;
  if (r.send_id) await releaseSend(userId, r.ticket_id, r.send_id);
  return { id, ticket_number: was.ticket_number, kind: was.kind, body: was.body, attachments: was.attachments, then_status: was.then_status, contact: was.contact };
}

// --- Going out ----------------------------------------------------------------------------------

/** Nothing goes out: the row keeps the text and files, and its sender is told. */
async function fail(row: Row, error: string): Promise<void> {
  const kept = await hq<{ id: number }>("UPDATE hd_pending_sends SET state = 'failed', error = $2, finished_at = now() WHERE id = $1 AND state = 'sending' RETURNING id", [row.id, error.slice(0, 500)]);
  // The message is in the conversation already: what is left of it is the sweep's (finish), not its sender's.
  if (!kept.length) return;
  if (row.payload.send_id) await releaseSend(row.user_id, row.ticket_id, row.payload.send_id);
  const t = await hqOne<{ number: number; step_ref: string }>("SELECT number, step_ref FROM hd_tickets WHERE id = $1", [row.ticket_id]);
  if (!t) return;
  const what = row.kind === "solve" ? `${ticketRef(t)} wasn't solved` : `Your ${row.kind === "public" ? "reply" : "note"} on ${ticketRef(t)} wasn't sent`;
  await insertNotifications([row.user_id], { kind: "hd_ticket", title: what, body: error, link: `/desk/tickets/${t.number}` }).catch((e) => console.error("[helpdesk] undo send notice:", e));
}

async function done(id: number, note = ""): Promise<void> {
  await hq("UPDATE hd_pending_sends SET state = 'done', error = $2, finished_at = now(), payload = '{}'::jsonb WHERE id = $1 AND state IN ('sending', 'posted')", [id, note.slice(0, 500)]);
}

/** Send one that is due. Safe to call twice, and from two processes. */
export async function deliver(id: number, now?: Date): Promise<void> {
  const row = await hqOne<Row>(
    `UPDATE hd_pending_sends SET state = 'sending', claimed_at = now()
      WHERE id = $1 AND state = 'waiting' AND due_at <= COALESCE($2::timestamptz, now()) RETURNING *`,
    [id, now?.toISOString() ?? null]
  );
  if (!row) return;
  try {
    const user = await getUserById(row.user_id);
    const t = await getTicketById(row.ticket_id);
    if (!t) return await fail(row, "The ticket was deleted before it went out.");
    if (!user || user.status !== "active" || !(await canWorkTicket(toSessionUser(user), t))) return await fail(row, "You no longer work this ticket.");
    const locked = await mergedLock(t);
    if (locked) return await fail(row, locked);
    await (row.kind === "solve" ? sendSolve : sendMessage)(row, toSessionUser(user), t);
  } catch (e) {
    console.error("[helpdesk] undo send:", e);
    // Not posted: it goes back to its sender rather than being tried again unseen.
    await fail(row, e instanceof HdTicketError ? e.message : "Something went wrong on the server. Send it again.").catch(() => {});
  }
}

/** Who wrote on the ticket from the customer's side since Send was pressed. */
async function customerWrote(row: Row): Promise<string | null> {
  return (await newerMessages(row.ticket_id, row.last_message_id, row.user_id)).find((m) => m.from_requester)?.author_name ?? null;
}

const errorOf = async (r: Response): Promise<string> => ((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? "It couldn't be sent.";

async function sendMessage(row: Row, user: SessionUser, t: HdTicket): Promise<void> {
  const b = row.payload.body ?? {};
  const m = await checkDeskMessage(user, t, { ...b, then_status: undefined });
  if (m instanceof Response) return fail(row, await errorOf(m));
  // The reply goes whatever became of the status it asked for; `note` says why that one stayed.
  let note = "";
  const wanted = b.then_status as HdStatus | undefined;
  if (wanted && wanted !== t.status) {
    const by = await customerWrote(row);
    if (by) note = `${by} wrote while the ${row.kind === "public" ? "reply" : "note"} was going out, so the ticket wasn't set to ${HD_STATUS_LABEL[wanted]}.`;
    else {
      const may = await checkDeskMessage(user, t, b);
      const solve = may instanceof Response ? { refusal: may } : await checkSolve(user, t, wanted, b, row.kind as "public" | "internal", !!m.contact);
      if (solve.refusal) note = await errorOf(solve.refusal);
      else {
        m.then = wanted;
        m.solve = "solve" in solve ? solve.solve : undefined;
      }
    }
  }
  const files = row.payload.attachments ?? [];
  const r = await postDeskMessage(user, t, m, files, {
    origin: row.origin,
    sendId: row.payload.send_id,
    waited: {
      mark: async (client, messageId) => {
        const claimed = await client.query("UPDATE hd_pending_sends SET state = 'posted', message_id = $2 WHERE id = $1 AND state = 'sending'", [row.id, messageId]);
        if (!claimed.rowCount) throw new HdTicketError("This reply already went out.", 409);
      },
    },
  });
  if (r.status !== 201) return fail(row, await errorOf(r));
  const answer = (await r.json()) as { status_unchanged?: string };
  await afterwards(row, user, note, answer.status_unchanged);
}

/** What goes with a posted reply: the macro's other changes, and the line that says why a status stayed. */
async function afterwards(row: Row, user: SessionUser, note: string, unchanged = ""): Promise<void> {
  const said = note || unchanged;
  if (note) await addSystemMessage(row.ticket_id, note, { internal: true, author: { id: user.id, name: user.name || user.username } });
  const until = row.payload.body?.hold_until;
  try {
    if (typeof until === "string" && !said) {
      const { holdUntil } = await import("./hold-until");
      await holdUntil(row.ticket_id, { id: user.id, name: user.name || user.username, role: user.role }, new Date(until), { origin: row.origin, onlyOnHold: true });
    }
    const t = await getTicketById(row.ticket_id);
    const p = t && macroPatch(row.payload.body?.then_patch, t);
    // 1.43.0: and its checklists (Composer sends the macro's id; what it adds is read, and checked, here).
    const macroId = Number((row.payload.body?.then_patch as { macro_id?: unknown } | null | undefined)?.macro_id);
    if (t && Number.isInteger(macroId) && macroId > 0) await addMacroChecklistsAs(user, t, macroId);
    if (t && p && !(await patchRefusal(user, t, p))) await updateTicket(t.id, p, { id: user.id, name: user.name || user.username, role: user.role }, { origin: row.origin });
  } catch (e) {
    if (!(e instanceof HdTicketError || e instanceof (await import("./desk-calendar-park")).ParkError)) throw e;
    return done(row.id, said || (e as Error).message);
  }
  await done(row.id, said);
}

async function sendSolve(row: Row, user: SessionUser, t: HdTicket): Promise<void> {
  const b = row.payload.body ?? {};
  const patch = validateTicketPatch(b);
  if (t.status === patch.status) return done(row.id);
  const by = await customerWrote(row);
  if (by) return fail(row, `${by} wrote while it was being solved, so it stays open.`);
  if (t.status !== row.ticket_status) return fail(row, "Someone else changed its status first.");
  const refused = await patchRefusal(user, t, patch);
  if (refused) return fail(row, refused);
  // The checks a solve needs are updateTicket's own, but for the workflow task's hand-off.
  const { refusal } = await checkSolve(user, t, patch.status, { ...b, solve_fields: undefined }, null).then((r) => (t.source === "workflow" ? r : { refusal: null }));
  if (refusal) return fail(row, await errorOf(refusal));
  const r = await updateTicket(t.id, patch, { id: user.id, name: user.name || user.username, role: user.role }, { origin: row.origin }, { solveAnswers: b.solve_answers, setupComplete: b.setup_complete === true });
  if (r?.changed.includes("assignee_id")) {
    const { recordManualAssignment } = await import("./assignment/engine");
    void recordManualAssignment(r.ticket.id, { fromUserId: r.before.assignee_id, toUserId: r.ticket.assignee_id, teamId: r.ticket.team_id, actorId: user.id });
  }
  await done(row.id);
}

/**
 * The minute's catch-up (lib/periodic): what is due and whose process is
 * gone. One claimed but never posted wrote nothing, so it starts over; one
 * posted gets its status, email and notices unless its email is in the outbox.
 */
export async function undoSendSweep(now: Date = new Date()): Promise<number> {
  await hq("UPDATE hd_pending_sends SET state = 'waiting', claimed_at = NULL WHERE state = 'sending' AND claimed_at < $1::timestamptz - make_interval(secs => $2)", [now.toISOString(), STALE_SECONDS]);
  const due = await hq<{ id: number }>("SELECT id FROM hd_pending_sends WHERE state = 'waiting' AND due_at <= $1 ORDER BY due_at, id LIMIT 200", [now.toISOString()]);
  for (const r of due) await deliver(r.id, now);
  const cut = await hq<Row>(
    `UPDATE hd_pending_sends SET claimed_at = now() WHERE state = 'posted' AND claimed_at < $1::timestamptz - make_interval(secs => $2) RETURNING *`,
    [now.toISOString(), STALE_SECONDS]
  );
  for (const row of cut) {
    await finish(row).catch(async (e) => {
      console.error("[helpdesk] undo send, finishing:", e);
      await done(row.id, e instanceof HdTicketError ? e.message : "");
    });
  }
  await hq("DELETE FROM hd_pending_sends WHERE (state IN ('done', 'undone') AND finished_at < $1::timestamptz - interval '1 day') OR (state = 'failed' AND finished_at < $1::timestamptz - make_interval(days => $2))", [
    now.toISOString(),
    FAILED_DAYS,
  ]);
  return due.length + cut.length;
}

async function finish(row: Row): Promise<void> {
  const user = await getUserById(row.user_id);
  const message = row.message_id ? await getMessage(row.message_id) : undefined;
  const ticket = await getTicketRow(row.ticket_id);
  if (!user || !message || !ticket) return done(row.id);
  const files = row.payload.attachments ?? [];
  if (files.length) await (await import("./attachments")).attachToMessage(files.map((f) => f.id), ticket.id, message.id, { userId: row.user_id });
  const mailed = await hqOne("SELECT 1 AS one FROM mail_outbox WHERE ref_type = 'hd_message' AND ref_id = $1 LIMIT 1", [message.id]);
  const b = row.payload.body ?? {};
  if (!mailed) {
    const input: DeskMessage = { kind: row.kind as "public" | "internal", text: message.body };
    const wanted = b.then_status as HdStatus | undefined;
    const fields = b.solve_fields && typeof b.solve_fields === "object" ? (b.solve_fields as Body) : {};
    const then = wanted && !(await customerWrote(row)) ? wanted : undefined;
    await applyMessage(
      ticket.id,
      { message, ticket },
      {
        kind: input.kind,
        body: input.text,
        author: { id: user.id, name: user.name || user.username, email: user.email },
        via: "desk",
        then_status: then,
        solve: { answers: b.solve_answers, fields: { ...validateTicketPatch({ ...fields, setup_complete: undefined }), ...(fields.setup_complete === true ? { setup_complete: true } : {}) } },
      },
      false,
      { origin: row.origin }
    );
  }
  await afterwards(row, toSessionUser(user), "");
}
