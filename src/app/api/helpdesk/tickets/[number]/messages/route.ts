// POST /api/helpdesk/tickets/[number]/messages  { kind: 'public'|'internal', body, attachments?, then_status?,
//        expect_last_message_id?, force? }
//   expect_last_message_id (1.19.1): the newest message the composer knew of
//   when typing started; a newer one by someone else answers 409 { newer }
//   and nothing is posted (force: true sends anyway).
//   An agent's reply (public: the requester sees it, by email too) or
//   internal note, optionally changing the status in the same step ("Send and
//   mark solved"). → 201 { message, status, held }. A Newbie's public reply
//   is held for a lead's review (held: true; lib/helpdesk/review).
//   1.20.5 ("Before you solve", lib/helpdesk/solve-requirements): with a then_status that solves,
//   `solve_answers` (closing answers by field key) and `solve_fields` ({ assignee_id?, team_id?,
//   category?, tags? }, each needing its desk capability) are applied in the same transaction as the
//   status. A ticket that would still need something answers 409 { error, code:
//   "solve_requirements", missing } before anything is posted. A reply held for review changes no
//   status, so it is never asked.
//   1.20.18 (the reply pop-out's security review, lib/helpdesk/send-once): `client_send_id`, the
//   composer's idempotency key for this send. A repeat of a send that went through answers
//   200 { message, status, held, duplicate: true } and posts nothing; one still on its way
//   answers 409 { code: "send_in_progress" }. `expect_user_id`: the agent the page was loaded
//   for; anyone else signed in now answers 409 { code: "other_user" } and nothing is posted.
//   1.29.8 (lib/helpdesk/undo-send): `undo: true` lets the desk's composer take a public reply, or a message
//   that solves, back for a few seconds (Desk settings): the same checks, then 202 { pending: { id, seconds } }
//   and nothing is written on the ticket until the wait ends. `then_patch` ({ priority?, team_id?, tags_add?, macro_id? })
//   is a macro's other changes, made with it. Without `undo`, or with the setting at 0, it is posted at once.
//   1.29.8 (lib/helpdesk/hold-until): hold_until ("YYYY-MM-DD" or an instant), with then_status "on_hold": the day the
//   ticket comes back by itself.
//   1.30.0 (lib/helpdesk/contact-log): `contact` ({ how: "call"|"voicemail"|"visit"|"chat"|"email", at? }), with kind
//   "internal": the agent reached the requester outside the ticket, at that time (now when left out). It answers what
//   they wrote up to then; a voicemail does until the next working day. A call or a visit needs a body. `undo` applies.
// The checks are lib/helpdesk/desk-message.
// Helpdesk 1.19.0 (helpdesk.agent). 30 a minute per person.

import { NextResponse } from "next/server";
import { helpdeskGate, messagePostLimited, readJson, tooMany } from "@/lib/helpdesk/access";
import { HdTicketError } from "@/lib/helpdesk/tickets";
import { badRequest, loadTicketFor, originOf } from "@/lib/helpdesk/routes";
import { checkDeskMessage, checkSolve, heldForReview, macroPatch, postDeskMessage, readyFiles } from "@/lib/helpdesk/desk-message";
import { ParkError } from "@/lib/helpdesk/desk-calendar-park";
import { holdTime, holdUntil } from "@/lib/helpdesk/hold-until";
import { mergedLock } from "@/lib/helpdesk/merge";
import { patchRefusal } from "@/lib/helpdesk/patch-caps";
import { claimSend, cleanSendId, releaseSend, sentWith } from "@/lib/helpdesk/send-once";
import { getMessage } from "@/lib/helpdesk/messages";
import { filesTaken, holdSend, undoSendSeconds, waitingWith } from "@/lib/helpdesk/undo-send";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ number: string }> }) {
  const gate = await helpdeskGate("agent");
  if (gate instanceof NextResponse) return gate;
  if (messagePostLimited(gate.id)) return tooMany();
  const found = await loadTicketFor(gate, (await params).number, "work");
  if (found instanceof NextResponse) return found;
  const t = found.ticket;
  // 1.19.1: a merged ticket's conversation is read-only (lib/helpdesk/merge mergedLock).
  const locked = await mergedLock(t);
  if (locked) return NextResponse.json({ error: locked }, { status: 409 });
  const b = await readJson(req, 128 * 1024);
  if (!b) return badRequest("Send the message as JSON.");
  // 1.20.18: a page loaded for one agent never sends as whoever is signed in now.
  if (b.expect_user_id !== undefined && b.expect_user_id !== gate.id) {
    return NextResponse.json({ error: "Someone else is signed in to this browser now. Nothing was sent.", code: "other_user" }, { status: 409 });
  }
  const sendId = cleanSendId(b.client_send_id);
  if (sendId === "bad") return badRequest("client_send_id is 16 to 64 letters, digits, - or _.");
  const m = await checkDeskMessage(gate, t, b);
  if (m instanceof NextResponse) return m;
  // 1.20.18: this send already went through (same key): the first message, nothing posted again.
  if (sendId) {
    const prior = await sentWith(gate.id, t.id, sendId);
    if (prior) return duplicateOf(prior, t.status);
    const waiting = await waitingWith(gate.id, t.id, sendId);
    if (waiting) return NextResponse.json({ pending: waiting, duplicate: true }, { status: 202 });
  }
  const checked = await checkSolve(gate, t, m.then, b, m.kind, !!m.contact);
  if (checked.refusal) return checked.refusal;
  m.solve = checked.solve;
  // 1.20.18: claim the key before anything is written, so two requests with it can't both post.
  if (sendId) {
    const claim = await claimSend(gate.id, t.id, sendId);
    if (!claim.claimed) {
      if (claim.messageId) return duplicateOf(claim.messageId, t.status);
      return NextResponse.json({ error: "This reply is still being sent.", code: "send_in_progress" }, { status: 409 });
    }
  }
  let accepted = false;
  try {
    let hold: Date | null = null;
    if (b.hold_until !== undefined && b.hold_until !== null) {
      if (m.then !== "on_hold") return badRequest('hold_until goes with then_status "on_hold".');
      try {
        hold = await holdTime(b.hold_until, gate.id, t.team_id);
      } catch (e) {
        if (e instanceof ParkError) return badRequest(e.message);
        throw e;
      }
    }
    const files = await readyFiles(gate, t, b, m.text, !!m.contact);
    if (files instanceof NextResponse) return files;
    const ids = files.map((f) => f.id);
    if (await filesTaken(ids)) return badRequest("One of the files is in a reply that is on its way. Upload it again.");
    const solves = m.then === "solved" || m.then === "closed";
    const seconds = b.undo === true && (m.kind === "public" || !!m.contact || (solves && t.status !== m.then)) ? await undoSendSeconds() : 0;
    let res: NextResponse;
    if (seconds && !(await heldForReview(gate, t, m.kind))) {
      try {
        const also = macroPatch(b.then_patch, t);
        const refused = also && (await patchRefusal(gate, t, also));
        if (refused) return NextResponse.json({ error: refused }, { status: 403 });
      } catch (e) {
        if (e instanceof HdTicketError) return badRequest(e.message);
        throw e;
      }
      // 1.20.20 (lib/helpdesk/reply-lock): asked now, as the box is given up now.
      if (m.kind === "public") {
        const held = await (await import("@/lib/helpdesk/reply-lock")).replyLockCheck(t.id, gate.id);
        if (held) return NextResponse.json({ error: held.error, code: held.code, holder: held.holder }, { status: 409 });
      }
      const body = { kind: m.kind, body: m.text, then_status: m.then, solve_answers: b.solve_answers, solve_fields: b.solve_fields, then_patch: b.then_patch, hold_until: hold?.toISOString(), contact: m.contact && { how: m.contact.how, at: new Date(m.contact.at).toISOString() } };
      const seen = b.force === true || b.expect_last_message_id === undefined ? undefined : Number(b.expect_last_message_id);
      const pending = await holdSend(gate, t, m.kind, { body, attachments: files, sendId }, { seconds, origin: originOf(req), seen });
      res = NextResponse.json({ pending }, { status: 202 });
    } else {
      res = await postDeskMessage(gate, t, m, files, { origin: originOf(req), sendId });
      if (hold && res.status === 201) await holdUntil(t.id, { id: gate.id, name: gate.name || gate.username, role: gate.role }, hold, { origin: originOf(req), onlyOnHold: true }).catch(ignoreParkError);
    }
    accepted = res.status === 201 || res.status === 202;
    return res;
  } finally {
    if (sendId && !accepted) await releaseSend(gate.id, t.id, sendId);
  }
}

/** The ticket moved on in the moment after the message: the message stands. */
function ignoreParkError(e: unknown): void {
  if (!(e instanceof ParkError)) throw e;
}

/** 1.20.18: the answer to a repeat of a send that went through: the first message, nothing posted. */
async function duplicateOf(messageId: number, status: string): Promise<NextResponse> {
  const message = await getMessage(messageId);
  return NextResponse.json({ message: message ?? { id: messageId }, status, held: message?.review_state === "pending", duplicate: true }, { status: 200 });
}
