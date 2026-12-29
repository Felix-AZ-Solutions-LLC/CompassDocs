// Helpdesk: what an agent's Send and Solve go through, once for the routes
// (POST /api/helpdesk/tickets/[number]/messages and PATCH …/[number]) and
// once more, 1.29.8, for a reply or a solve that waited a few seconds so it
// could be taken back (lib/helpdesk/undo-send). The checks are the same both
// times: what was allowed when Send was pressed is asked again as it goes.
// Server-only.

import "server-only";
import { NextResponse } from "next/server";
import type { SessionUser } from "../types";
import { attachToMessage, pendingAttachments } from "./attachments";
import { addMessage, MESSAGE_LIMITS, type AddMessageInput } from "./messages";
import { noteNeeded, NOTE_NEEDED, readContact, type HdContactWay } from "./contact-shared";
import { collisionRefusal } from "./presence";
import { badRequest, notFound, textField } from "./routes";
import { HD_FORBIDDEN, hdCan } from "./roles";
import { completeSend } from "./send-once";
import type { SolveFieldPatch } from "./solve-requirements";
import { HdTicketError, isStatus, validateTicketPatch } from "./tickets";
import type { HdAttachment, HdStatus, HdTicket, HdTicketPatch } from "./types";

type Body = Record<string, unknown>;

/** An agent's message, checked: it may be written on this ticket, with this status. */
export interface DeskMessage {
  kind: "public" | "internal";
  text: string;
  then?: HdStatus;
  solve?: { answers?: unknown; fields?: SolveFieldPatch };
  /** 1.30.0 (lib/helpdesk/contact-log): the note says how and when the agent reached the requester. */
  contact?: { how: HdContactWay; at: number };
}

/** Who may write it, and whether the status it asks for may be set: a refusal as the route answers it, else the message. */
export async function checkDeskMessage(user: SessionUser, t: HdTicket, b: Body): Promise<DeskMessage | NextResponse> {
  if (b.kind !== "public" && b.kind !== "internal") return badRequest("A message is public or internal.");
  const text = textField(b.body, MESSAGE_LIMITS.body);
  if (text === null) return badRequest("The message is too long.");
  if (b.then_status !== undefined && !isStatus(b.then_status)) return badRequest("Unknown status.");
  const then = b.then_status as HdStatus | undefined;
  // Desk roles (lib/helpdesk/roles): notes, replies (sent or held for review), status.
  const teamId = t.team_id;
  const may =
    b.kind === "internal"
      ? await hdCan(user, "tickets.internal_note", { teamId })
      : (await hdCan(user, "tickets.reply_public", { teamId })) || (await hdCan(user, "tickets.reply_needs_review", { teamId }));
  if (!may || (then !== undefined && !(await hdCan(user, "tickets.change_status", { teamId })))) {
    return NextResponse.json({ error: HD_FORBIDDEN }, { status: 403 });
  }
  let contact: DeskMessage["contact"];
  if (b.contact !== undefined && b.contact !== null) {
    if (b.kind !== "internal") return badRequest("A logged contact is an internal note.");
    const c = readContact(b.contact);
    if (!c.ok) return badRequest(c.error);
    if (!text && noteNeeded(c.how)) return badRequest(NOTE_NEEDED);
    // It answers the requester, so it is for those who may (a newbie's call needs no review: nothing goes out).
    if (!(await hdCan(user, "tickets.reply_public", { teamId })) && !(await hdCan(user, "tickets.reply_needs_review", { teamId }))) {
      return NextResponse.json({ error: HD_FORBIDDEN }, { status: 403 });
    }
    contact = { how: c.how, at: c.at };
  }
  return { kind: b.kind, text, then, contact };
}

/** A public reply by someone whose replies a lead reads first (lib/helpdesk/review): it is stored, not sent. */
export async function heldForReview(user: SessionUser, t: HdTicket, kind: "public" | "internal"): Promise<boolean> {
  if (kind !== "public") return false;
  const { prepareReply } = await import("./review");
  return (await prepareReply({ id: user.id }, t, { kind: "public", asRequester: false })).review_state === "pending";
}

/**
 * What stands in the way of the solve a message or a Solve asks for: a
 * workflow task's hand-off, required checklist items, "Before you solve".
 * Null when nothing does, with what goes with the solve in `solve`.
 */
export async function checkSolve(
  user: SessionUser,
  t: HdTicket,
  then: HdStatus | undefined,
  b: Body,
  reply: "public" | "internal" | null,
  /** 1.30.0: a logged contact counts as the reply a set may require, as a public reply does. */
  contact = false
): Promise<{ refusal: NextResponse } | { refusal: null; solve?: DeskMessage["solve"] }> {
  const no = (body: object, status: number) => ({ refusal: NextResponse.json(body, { status }) });
  // A workflow task asks for its required hand-off before "Send and mark
  // solved" (as PATCH does; the core refuses it too): nothing is posted.
  if (t.source === "workflow" && (then === "solved" || then === "closed") && then !== t.status) {
    const { validateTaskSolve } = await import("./engine");
    const missing = await validateTaskSolve(t.id);
    if (missing) return no(missing, 409);
  }
  // 1.19.2: required checklist items block "Send and set Solved" before anything is posted (lib/helpdesk/checklists, agent W3).
  // (The same test as updateTicket: solved → closed never asks; addMessage re-checks under the ticket's lock.)
  const checklists = await import("./checklists");
  if (checklists.solvesForChecklists(t.status, then)) {
    const held = await checklists.checklistSolveRefusal(t.id);
    if (held) return no(held, 409);
  }
  // 1.20.5: "Before you solve" requirement sets block it too, before anything is posted. The ticket fields the dialog
  // set are checked as PATCH checks them; a public reply counts as the reply a set may require. A newbie's reply is
  // held for review and changes no status, so nothing is asked of it.
  const solveReqs = await import("./solve-requirements");
  if (!solveReqs.solvesForRequirements(t.status, then)) return { refusal: null };
  let fields: SolveFieldPatch | undefined;
  if (b.solve_fields !== undefined && b.solve_fields !== null) {
    if (typeof b.solve_fields !== "object" || Array.isArray(b.solve_fields)) return { refusal: badRequest("Send solve_fields as an object.") };
    const raw = b.solve_fields as Body;
    try {
      // 1.20.6: and the custom fields the dialog filled in (lib/helpdesk/custom-fields).
      const p = validateTicketPatch({ assignee_id: raw.assignee_id, team_id: raw.team_id, category: raw.category, subcategory: raw.subcategory, tags: raw.tags, custom_fields: raw.custom_fields });
      if (Object.keys(p).length) {
        const { patchRefusal } = await import("./patch-caps");
        const refused = await patchRefusal(user, t, p);
        if (refused) return no({ error: refused }, 403);
        // 1.20.6: a category the dialog set is one from the admin's list, checked before anything is posted (lib/helpdesk/categories).
        if (p.category !== undefined || p.subcategory !== undefined) {
          const { checkCategoryPick } = await import("./categories");
          const kept = p.category === undefined || p.category.toLowerCase() === t.category.toLowerCase();
          const pick = await checkCategoryPick(
            { category: p.category ?? t.category, subcategory: p.subcategory !== undefined ? p.subcategory : kept ? (t.subcategory ?? "") : "" },
            { category: t.category, subcategory: t.subcategory ?? "" }
          );
          if (!pick.ok) return no({ error: pick.error, code: pick.code, allowed: pick.allowed }, 400);
        }
        fields = p;
      }
    } catch (e) {
      if (e instanceof HdTicketError) return { refusal: badRequest(e.message) };
      throw e;
    }
  }
  // 1.20.6: the dialog's "Setup complete" tick travels with the solve (lib/helpdesk/desk-calendar); it needs Change status, as the solve does.
  if ((b.solve_fields as Body | undefined)?.setup_complete === true) fields = { ...(fields ?? {}), setup_complete: true };
  const solve = { answers: b.solve_answers, fields };
  if (!(reply && (await heldForReview(user, t, reply)))) {
    const needs = await solveReqs.solveRequirementRefusal(t.id, { answers: solve.answers, patch: fields, replyPending: reply === "public" || contact });
    if (needs) return no({ error: needs.error, code: needs.code, missing: needs.missing }, needs.status);
  }
  return { refusal: null, solve };
}

/**
 * The last checks, on what else is on the ticket: 1.19.1 someone else's newer
 * message since expect_last_message_id (409 { newer }, unless force), and the
 * files, which must be this agent's own and not on another message.
 */
export async function readyFiles(user: SessionUser, t: HdTicket, b: Body, text: string, mayBeEmpty = false): Promise<HdAttachment[] | NextResponse> {
  const collided = await collisionRefusal(t.id, user.id, b);
  if (collided) return collided;
  const files = await pendingAttachments(b.attachments, { userId: user.id, ticketId: t.id });
  if (!files) return badRequest("One of the files is not available. Upload it again.");
  if (!text && !files.length && !mayBeEmpty) return badRequest("Write a message.");
  return files;
}

/** Write the message, bind its files and finish its key: 201 { message, status, held }. */
export async function postDeskMessage(
  user: SessionUser,
  t: HdTicket,
  m: DeskMessage,
  files: HdAttachment[],
  opts: { origin: string; sendId?: string | null; waited?: AddMessageInput["waited"] }
): Promise<NextResponse> {
  let res: Awaited<ReturnType<typeof addMessage>>;
  const c = m.contact;
  try {
    const waits = c?.how === "voicemail" && m.then !== "solved" && m.then !== "closed";
    const until = waits ? await (await import("./contact-log")).voicemailUntil(user.id, t.team_id) : null;
    res = await addMessage(
      t.id,
      {
        kind: m.kind,
        body: m.text,
        author: { id: user.id, name: user.name || user.username, email: user.email },
        via: "desk",
        asRequester: false,
        attachments: files,
        then_status: m.then,
        solve: m.solve,
        waited: opts.waited,
        contact: c && { how: c.how, at: new Date(c.at), until },
      },
      { origin: opts.origin }
    );
  } catch (e) {
    // A merge committed meanwhile (re-checked under its lock): 409 naming the kept ticket.
    if (e instanceof HdTicketError) return NextResponse.json({ error: e.message, ...e.extra }, { status: e.status });
    throw e;
  }
  if (!res) return notFound();
  if (files.length) await attachToMessage(files.map((a) => a.id), t.id, res.message.id, { userId: user.id });
  if (opts.sendId) await completeSend(user.id, t.id, opts.sendId, res.message.id);
  return NextResponse.json(
    { message: res.message, status: res.status, held: res.held, ...(res.status_unchanged ? { status_unchanged: res.status_unchanged } : {}) },
    { status: 201 }
  );
}

/** What a macro changes besides the status, as the composer sends it with a reply that waits: { priority?, team_id?, tags_add? }. */
export function macroPatch(raw: unknown, t: HdTicket): HdTicketPatch | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const v = raw as Body;
  const add = Array.isArray(v.tags_add) ? v.tags_add : [];
  const p = validateTicketPatch({ priority: v.priority, team_id: v.team_id, ...(add.length ? { tags: Array.from(new Set([...t.tags, ...add])) } : {}) });
  return Object.keys(p).length ? p : null;
}
