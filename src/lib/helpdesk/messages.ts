// Helpdesk 1.19.0: the conversation and the timeline of a ticket.
//
//   public    the requester sees it (portal, email, desk replies)
//   internal  agents only, never in a requester's read (lib/helpdesk/access
//             requesterMessages); with via 'system' it is an agent-only
//             timeline line ("Auto-assigned to IT by the rule …")
//   system    a requester-visible timeline line ("Status changed …",
//             workflow steps)
//
// An agent's first public message stamps first_replied_at (the first-reply
// clock); so does a contact they logged (1.30.0, lib/helpdesk/contact-log), at
// the time it happened. A requester's public message on a ticket waiting on them, or on a
// solved one, reopens it (open), which also resumes the SLA clocks. An
// agent's reply can change the status in the same step (then_status:
// "send and mark pending/solved"). Server-only.

import "server-only";
import { hq, hqOne, withTx, type HdQueryable } from "./db-core";
import { afterMessageAdded } from "./events";
import type { HdHookContext } from "./events";
import { assertNotMergedTx, getTicketRow, HdTicketError, TICKET_LIMITS, updateTicket } from "./tickets";
import { isChecklistBlock, solvesForChecklists } from "./checklists-shared";
import { SOLVE_BLOCK_CODE } from "./solve-requirements-shared";
import type { HdContactWay } from "./contact-shared";
import { FIRST_REPLY_SQL } from "./first-reply";
import type { HdAttachment, HdMessage, HdMessageKind, HdMessageVia, HdReviewState, HdStatus, HdTicketRow } from "./types";

export const MESSAGE_LIMITS = { body: TICKET_LIMITS.body, page: 1000 } as const;

const MSG_COLS =
  "id, ticket_id, author_id, author_name, author_email, kind, body, via, attachments, email_message_id, created_at, review_state, reviewed_by, reviewed_at, review_note, contact, contact_at, contact_until, contact_lapsed_at";

export async function listMessages(ticketId: number, opts: { includeInternal?: boolean; /** 1.20.32: the agent's view: where each reply's email stands. */ mailState?: boolean } = {}): Promise<HdMessage[]> {
  const cols = MSG_COLS.split(", ").map((c) => `m.${c}`).join(", ");
  // 1.20.32 (lib/mail-outbox): an agent's public reply's email, the worst of its copies (the requester's, the people
  // copied). 1.25.0: every reply's email is in the outbox, whatever it goes through, so every agent reply has a
  // delivery line: sending (under two minutes), waiting, held (the desk's Microsoft 365 is on hold), sent, failed,
  // may not have gone out, or discarded.
  // Bounce handling: a copy that went out and came back carries `bounce` (the state stays "sent"). A copy that
  // bounced ranks with the ones that didn't go out, unless it was sent again since (the newer copy speaks then); a
  // delayed one ranks just above a plain sent one.
  const { HELD_SQL, BOUNCE_SQL } = await import("../mail-outbox");
  const mail = opts.mailState
    ? `,
            CASE WHEN m.kind = 'public' THEN (
              SELECT (json_build_object(
                       'state', CASE WHEN ${HELD_SQL.held("o")} THEN 'held'
                                     WHEN o.status IN ('sending', 'accepted') THEN 'sending'
                                     WHEN o.status = 'queued' AND o.queued_at > now() - interval '2 minutes' THEN 'sending'
                                     ELSE o.status END,
                       'to', o.recipients,
                       'reason', CASE WHEN o.status = 'sent' THEN '' WHEN ${HELD_SQL.held("o")} THEN ${HELD_SQL.reason("o")} ELSE o.last_error END,
                       'can_resend', o.mime IS NOT NULL AND o.status IN ('failed', 'uncertain', 'sent'),
                       'transport', o.transport, 'route', o.route, 'sent_at', o.sent_at, 'note', o.note)::jsonb
                     -- "bounce" is there only when something came back.
                     || CASE WHEN ${BOUNCE_SQL.live("o")} THEN jsonb_build_object('bounce', ${BOUNCE_SQL.json("o")}) ELSE '{}'::jsonb END)
                FROM mail_outbox o
               WHERE o.ref_type = 'hd_message' AND o.ref_id = m.id
               ORDER BY CASE WHEN o.status = 'failed' THEN 0
                             WHEN o.status = 'uncertain' THEN 1
                             WHEN ${BOUNCE_SQL.live("o")} AND EXISTS (SELECT 1 FROM mail_outbox r WHERE r.resent_from = o.id) THEN 6
                             WHEN ${BOUNCE_SQL.live("o")} AND o.bounce_kind = 'failed' THEN 2
                             WHEN o.status = 'discarded' THEN 4
                             WHEN ${BOUNCE_SQL.live("o")} THEN 5
                             WHEN o.status = 'sent' THEN 6
                             ELSE 3 END, o.id DESC LIMIT 1) END AS mail_delivery`
    : "";
  return hq<HdMessage>(
    `SELECT ${cols},
            CASE WHEN m.kind = 'system' OR m.author_id IS NULL OR m.author_id IS NOT DISTINCT FROM t.requester_id THEN NULL
                 ELSE (SELECT tm.name FROM hd_team_members mm JOIN hd_teams tm ON tm.id = mm.team_id
                        WHERE mm.user_id = m.author_id
                        ORDER BY (mm.team_id IS NOT DISTINCT FROM t.team_id) DESC, tm.position, tm.id LIMIT 1) END AS author_team_name,
            -- 1.19.4 (C6, lib/helpdesk/share-schema): a feature's own timeline marker, internal lines only.
            CASE WHEN m.kind = 'internal' THEN m.event END AS event,
            -- 1.20.8 (lib/helpdesk/email-html): the email's HTML part is kept ("View original"); never the HTML itself here.
            EXISTS (SELECT 1 FROM hd_message_html h WHERE h.message_id = m.id) AS has_original_html${mail}
       FROM hd_messages m JOIN hd_tickets t ON t.id = m.ticket_id
      WHERE m.ticket_id = $1 ${opts.includeInternal === false ? "AND m.kind <> 'internal'" : ""}
      ORDER BY m.created_at, m.id LIMIT ${MESSAGE_LIMITS.page}`,
    [ticketId]
  );
}

export async function getMessage(id: number): Promise<HdMessage | undefined> {
  return hqOne<HdMessage>(`SELECT ${MSG_COLS} FROM hd_messages WHERE id = $1`, [id]);
}

export interface AddMessageInput {
  kind: Exclude<HdMessageKind, "system">;
  body: string;
  author: { id: number | null; name: string; email: string };
  via: HdMessageVia;
  /** The author is acting as the requester (their own ticket), not as an agent. Default false. */
  asRequester?: boolean;
  attachments?: HdAttachment[];
  email_message_id?: string | null;
  /** 1.20.33 (lib/helpdesk/automation-body-schema): an emailed message's sender check; absent = not an email. */
  sender_verified?: boolean | null;
  /** Agents only: the status to set in the same step ("send and mark solved"). */
  then_status?: HdStatus;
  /**
   * 1.20.5 ("Before you solve", lib/helpdesk/solve-requirements): what goes with a then_status that solves: the closing
   * answers, and the ticket fields the dialog set (already checked against the agent's capabilities by the route). Applied
   * in the status change's own transaction; ignored when the status doesn't change.
   */
  solve?: { answers?: unknown; fields?: import("./solve-requirements").SolveFieldPatch };
  /** 1.20.20: a system send an agent's action set off (an automation's macro): the reply lock is checked as theirs. */
  lockAs?: number | null;
  /**
   * 1.20.34 (lib/helpdesk/desk-calendar-park): a requester's message wakes a parked ticket. Not this one: an updated or
   * cancelled meeting invite for the ticket's own event, from its organiser or requester (lib/helpdesk/inbound), which
   * moves the event (the parking follows it) or cancels it (which wakes it with its own note).
   */
  keepParked?: boolean;
  /**
   * 1.29.8 (lib/helpdesk/undo-send): a reply that waited and goes out now. `mark` runs in the message's own
   * transaction and throws when this send already went out, so it can never be posted twice. The reply lock was
   * checked, and let go, when the agent pressed Send.
   */
  waited?: { mark: (client: HdQueryable, messageId: number) => Promise<void> };
  /** 1.30.0 (lib/helpdesk/contact-log), on an internal note: how and when the agent reached the requester; `until`: a voicemail's last moment as the answer. */
  contact?: { how: HdContactWay; at: Date; until: Date | null };
}

export interface AddMessageResult {
  message: HdMessage;
  reopened: boolean;
  status: HdStatus;
  /** A newbie's public reply held for review (review_state 'pending'): not sent yet. */
  held: boolean;
  /** 1.19.2: then_status was refused for required checklist items after the reply was stored (it was still sent); the sentence. 1.20.5: or for a "Before you solve" requirement. */
  status_unchanged?: string;
}

/**
 * Add a message and apply its effects (first reply, the requester's reopen,
 * then_status), then the after-commit hooks (notices; the requester_message
 * rules). Undefined when the ticket does not exist. A requester can only
 * write public messages; an internal note from asRequester is refused.
 */
export async function addMessage(ticketId: number, input: AddMessageInput, ctx: HdHookContext = {}): Promise<AddMessageResult | undefined> {
  if (input.asRequester && input.kind !== "public") throw new Error("A requester can only write public messages.");
  if (input.contact && input.kind !== "internal") throw new Error("A logged contact is an internal note.");
  const body = input.body.slice(0, MESSAGE_LIMITS.body);
  const asRequester = input.asRequester === true;
  // Newbie review (lib/helpdesk/review, agent J): a public reply by an
  // agent whose desk role holds tickets.reply_needs_review is stored
  // 'pending' and not sent: no first reply, no new → open, no then_status.
  // Asked before the transaction (it reads on its own connection).
  let reviewState: HdReviewState | null = null;
  if (input.kind === "public" && !asRequester && input.author.id) {
    const pre = await getTicketRow(ticketId);
    if (!pre) return undefined;
    const { prepareReply } = await import("./review");
    reviewState = (await prepareReply({ id: input.author.id }, pre, { kind: input.kind, asRequester })).review_state;
  }
  const held = reviewState === "pending";
  // 1.20.5: the switched-on "Before you solve" sets, read before the transaction (cached; lib/helpdesk/solve-requirements).
  const solveSets =
    !held && !asRequester && (input.then_status === "solved" || input.then_status === "closed")
      ? await (await import("./solve-requirements")).solveSetsSnapshot()
      : null;
  const res = await withTx(async (client) => {
    const t = await getTicketRow(ticketId, client, true);
    if (!t) return undefined;
    // 1.19.1: re-checked under the lock a merge takes (HdTicketError 409, messageUnsent).
    await assertNotMergedTx(client, t, { messageUnsent: true });
    // 1.20.20: a public reply by an agent while someone else holds the ticket's reply lock is refused before anything
    // is written (lib/helpdesk/reply-lock; 409, code "reply_locked"), the lock row held FOR SHARE until this commits so
    // a take over waits for this send. Requesters are exempt; a system send too, unless an agent's action set it off
    // (`lockAs`, an automation's macro): then it is checked as that agent's.
    const agentReply = input.kind === "public" && !asRequester && !!input.author.id && input.via !== "system";
    const lockUser = agentReply ? input.author.id : input.kind === "public" && !asRequester && input.lockAs ? input.lockAs : null;
    if (lockUser && !input.waited) {
      const refused = await (await import("./reply-lock")).replyLockCheck(ticketId, lockUser, client);
      if (refused) {
        const err = new HdTicketError(refused.error, 409);
        err.extra = { code: refused.code, holder: refused.holder };
        err.messageUnsent = true;
        throw err;
      }
    }
    // 1.19.2: "Send and set Solved" with required checklist items open is refused before anything is written (agent W3).
    if (!held && !asRequester && solvesForChecklists(t.status, input.then_status)) {
      const blocked = await (await import("./checklists")).checklistSolveRefusal(ticketId, client);
      if (blocked) {
        const err = new HdTicketError(blocked.error, 409);
        err.messageUnsent = true;
        throw err;
      }
      // 1.20.5: and so is one a "Before you solve" requirement set would refuse. A public reply counts as the reply it requires.
      // 1.20.6: asked with or without a set: an event's setup holds the solve too (lib/helpdesk/desk-calendar).
      if (solveSets) {
        const needs = await (await import("./solve-requirements")).solveRequirementRefusal(ticketId, {
          client,
          snapshot: solveSets,
          answers: input.solve?.answers,
          patch: input.solve?.fields,
          replyPending: input.kind === "public" || !!input.contact,
        });
        if (needs) {
          const err = new HdTicketError(needs.error, needs.status);
          err.extra = { code: needs.code, missing: needs.missing };
          err.messageUnsent = true;
          throw err;
        }
      }
    }
    const ins = await hq<HdMessage>(
      `INSERT INTO hd_messages (ticket_id, author_id, author_name, author_email, kind, body, via, attachments, email_message_id, review_state, sender_verified, contact, contact_at, contact_until)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING ${MSG_COLS}`,
      [
        ticketId,
        input.author.id,
        input.author.name.slice(0, 200),
        input.author.email.slice(0, 320),
        input.kind,
        body,
        input.via,
        JSON.stringify(input.attachments ?? []),
        input.email_message_id ?? null,
        reviewState,
        input.sender_verified ?? null,
        input.contact?.how ?? null,
        input.contact?.at ?? null,
        input.contact?.until ?? null,
      ],
      client
    );
    await input.waited?.mark(client, ins[0].id);
    // 1.20.20: sent (or sent for review): the author's reply lock on this ticket goes with it.
    if (agentReply && !input.waited) await (await import("./reply-lock")).releaseReplyLock(ticketId, input.author.id!, client);
    const answers = !held && !asRequester && (input.kind === "public" || !!input.contact);
    const firstReply = answers && !t.first_replied_at;
    // A call made before the ticket was opened, or before its reply was marked late, was in time.
    const contactFirst = firstReply && input.contact ? input.contact.at : null;
    await client.query(
      `UPDATE hd_tickets SET updated_at = now()${firstReply ? `, first_replied_at = ${FIRST_REPLY_SQL("$2")}` : ""}
         ${contactFirst ? ", first_reply_breached_at = CASE WHEN first_reply_due >= $2::timestamptz THEN NULL ELSE first_reply_breached_at END" : ""}
         ${answers && t.status === "new" && !input.then_status ? ", status = 'open'" : ""}
        WHERE id = $1`,
      firstReply ? [ticketId, contactFirst] : [ticketId]
    );
    return { message: ins[0], ticket: t };
  });
  return res && applyMessage(ticketId, res, { ...input, asRequester }, held, ctx);
}

/**
 * What follows a message once it is stored: the status, then the notices, its
 * email and the rules. Apart from addMessage so that a reply whose process
 * stopped right after storing it can be finished (lib/helpdesk/undo-send).
 */
export async function applyMessage(
  ticketId: number,
  res: { message: HdMessage; ticket: Pick<HdTicketRow, "status" | "parked_until"> },
  input: AddMessageInput,
  held: boolean,
  ctx: HdHookContext
): Promise<AddMessageResult> {
  const asRequester = input.asRequester === true;
  // Status effects go through updateTicket (the SLA pause/resume, the
  // timeline line, the solve hooks), after the message has committed.
  let reopened = false;
  let statusUnchanged: string | undefined;
  let status = res.ticket.status;
  const actor = { id: input.author.id, name: input.author.name };
  if (asRequester && (status === "pending" || status === "solved")) {
    const r = await updateTicket(ticketId, { status: "open" }, actor, { ...ctx, fromAutomation: ctx.fromAutomation });
    reopened = status === "solved";
    status = r?.ticket.status ?? status;
  } else if (asRequester && status === "on_hold" && res.ticket.parked_until && !input.keepParked) {
    // 1.20.34: the requester (or someone copied) wrote: a ticket parked until its event comes back to open now, its
    // clocks resumed, with an agents-only line. (On hold without parking stays on hold, as before.)
    const w = await (await import("./desk-calendar-park")).wakeTicket(ticketId, { id: null, name: "Helpdesk" }, { why: "requester", origin: ctx.origin });
    if (w) status = w.status;
  } else if (!held && !asRequester && input.then_status && input.then_status !== status) {
    // 1.20.5: a solve carries the dialog's ticket fields and closing answers into the same transaction as the status.
    const solves = solvesForChecklists(status, input.then_status);
    const withFields = solves && !!input.solve?.fields && Object.keys(input.solve.fields).length > 0;
    try {
      const { setup_complete: setupComplete, ...solveFields } = (solves ? input.solve?.fields : undefined) ?? {};
      const r = await updateTicket(ticketId, { ...solveFields, status: input.then_status }, actor, ctx, solves ? { solveAnswers: input.solve?.answers, setupComplete: setupComplete === true } : {});
      status = r?.ticket.status ?? status;
    } catch (e) {
      // 1.19.2: a required item unticked since the check above. The reply is stored, so it is
      // still sent (the hooks below); the status stays and the caller is told (agent W3).
      // 1.20.5: the same for a "Before you solve" requirement that changed since the check.
      // A ticket field the dialog set that is refused now (the owner left the team meanwhile) is told the same way.
      if (!(e instanceof HdTicketError) || !(isChecklistBlock(e.message) || e.extra?.code === SOLVE_BLOCK_CODE || withFields)) throw e;
      statusUnchanged = e.message;
    }
  } else if (!held && !asRequester && (input.kind === "public" || input.contact) && status === "new") {
    status = "open";
  }
  await afterMessageAdded(
    ticketId,
    res.message.id,
    { kind: input.kind, fromRequester: asRequester, reopened },
    { actorId: input.author.id, actorName: input.author.name, ...ctx }
  );
  if (held) {
    const { notifyReviewRequested } = await import("./review");
    await notifyReviewRequested(ticketId, res.message.id).catch((e) => console.error("[helpdesk] review notice:", e));
  }
  return { message: res.message, reopened, status, held, ...(statusUnchanged ? { status_unchanged: statusUnchanged } : {}) };
}

/**
 * A timeline line. `internal` keeps it agent-only (kind 'internal', via
 * 'system'); otherwise kind 'system', which the requester sees. Runs no
 * hooks. Pass a client to write inside the caller's transaction.
 */
export async function addSystemMessage(
  ticketId: number,
  body: string,
  opts: { internal?: boolean; author?: { id: number | null; name: string }; client?: import("./db-core").HdQueryable } = {}
): Promise<HdMessage | undefined> {
  return hqOne<HdMessage>(
    `INSERT INTO hd_messages (ticket_id, author_id, author_name, kind, body, via)
     VALUES ($1, $2, $3, $4, $5, 'system') RETURNING ${MSG_COLS}`,
    [ticketId, opts.author?.id ?? null, opts.author?.name ?? "", opts.internal ? "internal" : "system", body.slice(0, MESSAGE_LIMITS.body)],
    opts.client
  );
}
