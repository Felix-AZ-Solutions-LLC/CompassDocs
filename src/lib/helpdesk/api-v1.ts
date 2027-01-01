// Helpdesk 1.19.4 (area C2): the helpdesk REST API, /api/helpdesk/v1.
// Bearer tokens only (lib/helpdesk/api-tokens); session cookies are never
// read on these routes, so there is no CSRF surface and a browser session
// can't call them. Every call acts as the token's service account, so only
// the token role's capabilities in the token's teams apply, checked by the
// same functions the desk's own routes use.
//
// ---------------------------------------------------------------------------
// Routes (OpenAPI-ish). Base: /api/helpdesk/v1. Header: Authorization: Bearer cdh_…
// JSON in, JSON out. Errors: { "error": "<sentence>" }.
//
//   GET   /me
//         → { token: {id, name, expires_at}, acts_as: {name, role, role_label, teams:[{id,name}], desk_departments}, can: "<line>", capabilities: [...] }
//         1.20.23: desk_departments is [{id,name}] or "all": a team-limited token's teams' desk
//         departments (within its account's), else its account's ("all" when it sees every team).
//   GET   /tickets?view=&status=&priority=&team=&assignee=&tag=&category=&subcategory=&q=&created_from=&created_to=&sort=&limit=&cursor=
//         view: open (default; a q without a view searches every status) | all | mine | unassigned | overdue | waiting | workflow | solved_week | parked (1.20.34: parked until their event, soonest to wake first) | team:<id>
//         assignee: <user id> | none.  sort: updated (default) | created | number.  limit 1..100 (25).
//         created_from / created_to: YYYY-MM-DD (the default calendar's zone).
//         1.20.6: category / subcategory: a name from GET /categories; none = tickets without one.
//         1.20.8: cf.<field key>=<condition>, one per custom field (up to 10, all must match):
//         empty | filled | yes | no | any:<option values,comma-separated> | any_or_empty:<values> |
//         contains:<text> | eq:/gte:/lte:<number> | on:/before:/after:<YYYY-MM-DD> | is:<user id>.
//         Only conditions that fit the field's kind; a value only matches on the field's teams,
//         and empty counts only tickets of those teams. Unknown key or a condition that does not
//         fit: 400 with a sentence (lib/helpdesk/custom-field-filters).
//         → { tickets: [Ticket], total, next_cursor: string | null }
//         Cursor paging: pass next_cursor back (same filters) for the next page. It is
//         offset-based: a ticket that changes while you page may show twice or move pages.
//   GET   /tickets/{number}
//         → Ticket + { messages: [Message] }  Public replies and status lines always; internal
//           notes (and replies held for review, with review_state) only if the role can add
//           internal notes in the ticket's team. 1.20.8: each Message carries has_original_html
//           (true when the email it came from had an HTML part, which agents can open in the
//           desk as "View original"); the API itself serves the text body only.
//   PATCH /tickets/{number}  { status?, priority?, team_id?, assignee_id?, tags?, category?, subcategory?, solve_answers? }
//         Each change needs the desk capability for it (Change status, Change priority,
//         Transfer to another team, Assign within their teams / Assign to anyone); tags need
//         only that the token works the ticket. → { ticket: Ticket, changed: [...] }
//         1.20.5: solve_answers ({ "<closing field key>": value }, or "<set id>:<key>" for one
//         requirement set) goes with a status that solves the ticket and is stored with it;
//         it is ignored on any other change. See "Before you solve" below.
//         1.20.6: category and subcategory are names from the desk admin's list (GET /categories),
//         matched whatever their case; null or "" clears. A new category without a subcategory
//         clears the old sub-category. A name that is not on the list, or is archived, answers
//         400 { error, code: "category_not_listed" | "subcategory_not_listed", allowed: [names] }
//         and changes nothing: the API never adds a category. Needs only that the token works
//         the ticket, like tags.
//   GET   /categories  (1.20.6)
//         → { categories: [{ name, subcategories: [name] }] }  what a ticket can be given, in the
//         admin's order. Archived entries are left out.
//         1.20.6: event ({ starts_at, ends_at, place?, setup_minutes? }, or { all_day: true, start_date, end_date? }; any
//         part alone changes that part; null removes it) sets the ticket's event, and event.setup_complete (true /
//         false) marks its setup. It needs only that the token works the ticket. See "Events" below.
//   POST  /tickets/{number}/notes  { body }          (Add internal notes) → 201 { message }
//   POST  /tickets/{number}/replies  { body, status?, solve_answers? }
//         A public reply to the requester (Reply to the requester, or Reply after review: then
//         it is held for a lead, held: true, and nothing is sent yet). status sets the status
//         in the same step (Change status). → 201 { message, held, status }
//
//   Before you solve (1.20.5, Desk settings → Before you solve): a ticket that a requirement
//   set matches is solved only once what the set asks for is there. A PATCH or reply that
//   would solve it without that answers 409 { error, code: "solve_requirements", missing:
//   [{ kind: "ticket_field", field, label } | { kind: "closing_field", set_id, set_name, key,
//   label }] } and changes nothing (the reply is not sent). Set the ticket fields first (an
//   owner, a team, tags) or in the same PATCH, and send the closing fields as solve_answers:
//   text as a string, a choice as its option value, a number, a date "YYYY-MM-DD", a tick as
//   true, a person as their user id. A bad answer is 400. GET /tickets/{number} and the PATCH
//   answer carry solve_details: [{ set, key, label, value, text }], the answers kept so far.
//
//   Events (1.20.6, the desk's Calendar): a ticket can carry one event. GET /tickets/{number} and the PATCH answer
//   carry event: { starts_at, ends_at, all_day, start_date?, end_date?, timezone, place, setup_minutes, ready_by,
//   setup_complete, setup_completed_at, setup_completed_by, cancelled } or null. Times are UTC instants; send them
//   with their zone ("2026-11-20T14:00:00Z" or "…+01:00"). A whole-day event has all_day: true and its days as
//   dates (end_date is the last day, inclusive), counted in `timezone`. While an event's setup is not marked
//   complete the ticket can't be solved or closed: 409 { error, code: "solve_requirements", missing: [{ kind:
//   "event_setup", key: "setup_complete", label }] }. Send event: { setup_complete: true } first, or in the same
//   PATCH as the status (then it is saved only if the ticket is solved). A cancelled event blocks nothing.
//
//   Custom fields (1.20.6, Desk settings → Custom fields): GET /tickets/{number} and the PATCH
//   answer carry custom_fields: { "<field key>": value | null }, one entry per field assigned to
//   the ticket's team ({} when none; null = not filled in). PATCH /tickets/{number} takes
//   custom_fields the same way: text as a string, a choice as its option value, a number, a date
//   "YYYY-MM-DD", yes/no as true or false, a person as their user id; null clears a value. Any
//   token that works the ticket may set them (as tags). A key that is not a field, a field that
//   is archived or not assigned to the ticket's team (the team this same PATCH moves it to
//   counts), or a value that does not fit its kind or options: 400 with a sentence, and nothing
//   is changed.
//   GET   /custom-fields → { custom_fields: [{ key, label, type, help?, options?: [{ value, label }],
//         visibility: "agent" | "public", all_teams, team_ids, archived }] }  the definitions
//   GET   /approvals → { approvals: [...] }  pending approvals on requests in the token's queues
//   GET   /reports/summary?from=YYYY-MM-DD&to=YYYY-MM-DD&team=<id>
//         The Claude connector's hd_report numbers. Every team needs All reports; team=<id>
//         needs Team reports in that team. → { from, to, timezone, created, solved, ... }
//
// Answers: 401 for a missing, malformed, unknown, revoked or expired token (one sentence for
// all); 402 when the helpdesk isn't licensed; 404 for a ticket that doesn't exist, that the
// token can't work, or that is in the recycle bin (the same sentence, so numbers reveal
// nothing); 403 only for a ticket the token can work but a change its role may not make;
// 409 for a merged ticket, a workflow task's missing hand-off, required checklist items or a
// "Before you solve" requirement (code "solve_requirements");
// 429 over 120 calls a minute per token (Retry-After), or 30 failed token checks a minute
// from one address (only failed checks count; a valid token is never refused for them).
// ---------------------------------------------------------------------------
//
// Audit: every call is one audit row with the token's id and name, the
// method and route, the status and the outcome. Writes are recorded under
// their own actions (helpdesk.ticket.updated, helpdesk.note.added,
// helpdesk.reply.added, with via "api"); anything else is helpdesk.api.call.
// Successful reads are throttled: the first GET of a route per token per
// minute is recorded, later ones in that minute are not (a script polling a
// queue would otherwise fill the log). Refused calls are always recorded.
//
// Server-only.

import "server-only";
import { NextResponse } from "next/server";
import { audit, ipFrom } from "../audit";
import { logEvent } from "../log";
import { agentTeamIds, canWorkTicket, hdRateLimited, helpdeskLicensed, HD_LICENCE_ERROR, messagePostLimited } from "./access";
import { hdCan, hdCapsFor, HD_FORBIDDEN, HD_ROLE_LABEL } from "./roles";
import { principalForToken, apiCanLine, type ApiPrincipal } from "./api-tokens";
import { HD_API_LIMITS } from "./api-shared";
import { hq, hqOne } from "./db-core";
import {
  getTicketByNumber,
  HdTicketError,
  isPriorityValue,
  isStatus,
  listTickets,
  parseView,
  TICKET_LIMITS,
  updateTicket,
  validateTicketPatch,
  type TicketListFilters,
} from "./tickets";
import { addMessage, listMessages, MESSAGE_LIMITS } from "./messages";
import { textField } from "./routes";
import type { HdMessage, HdTicket, HdTicketListRow } from "./types";
import { ticketRef, ticketRefText } from "./ticket-ref";
import { ticketNumberFor } from "./ticket-lookup";

// --- Plumbing ---------------------------------------------------------------------------

export interface ApiCtx {
  req: Request;
  p: ApiPrincipal;
  /** The service account, as hdCan and friends take it. */
  user: ApiPrincipal["user"];
  origin: string;
}

/** What a handler answers. `audit` names a write's own action; otherwise the call is helpdesk.api.call. */
export interface ApiOut {
  status: number;
  body: unknown;
  /** The ticket the call is about (the audit row's target, so anonymising the ticket redacts it). */
  ticket?: { id: number; number: number; step_ref: string; subject: string };
  audit?: { action: string; details: Record<string, unknown> };
  headers?: Record<string, string>;
}

const json = (status: number, error: string): ApiOut => ({ status, body: { error } });
export const NO_TICKET = (n: unknown) => json(404, `No ticket #${String(n).replace(/[^0-9-]/g, "").slice(0, 12) || "?"}.`);
const UNAUTHORISED = "Invalid or missing API token. Send Authorization: Bearer <token>.";

// Failed token checks per address: peeked before anything is read, bumped on a failure.
const authFails = new Map<string, { count: number; resetAt: number }>();
function failCount(key: string, now = Date.now()): number {
  const w = authFails.get(key);
  return w && now < w.resetAt ? w.count : 0;
}
function bumpFail(key: string, now = Date.now()): void {
  let w = authFails.get(key);
  if (!w || now >= w.resetAt) {
    w = { count: 0, resetAt: now + 60_000 };
    authFails.set(key, w);
  }
  w.count++;
  if (authFails.size > 20_000) for (const [k, v] of authFails) if (now >= v.resetAt) authFails.delete(k);
}

/** Tests: forget the failed-check counters. */
export function resetApiAuthFailsForTests(): void {
  authFails.clear();
  readAudits.clear();
}

// One recorded successful GET per token and route per 60 seconds, counted
// from the last recorded one (a clock-minute bucket recorded two when a
// burst crossed the minute).
const readAudits = new Map<string, number>();
function auditThisRead(key: string, now = Date.now()): boolean {
  const last = readAudits.get(key);
  if (last !== undefined && now - last < 60_000) return false;
  readAudits.set(key, now);
  if (readAudits.size > 20_000) for (const [k, v] of readAudits) if (now - v >= 60_000) readAudits.delete(k);
  return true;
}

/** Tests only: auditThisRead at a given time. */
export function auditThisReadAtForTests(key: string, now: number): boolean {
  return auditThisRead(key, now);
}

function bearer(req: Request): string {
  const m = (req.headers.get("authorization") ?? "").match(/^Bearer\s+(\S+)\s*$/i);
  return m ? m[1] : "";
}

function originOf(req: Request): string {
  try {
    const h = req.headers;
    const host = h.get("x-forwarded-host") ?? h.get("host");
    const proto = h.get("x-forwarded-proto") ?? new URL(req.url).protocol.replace(":", "");
    return host ? `${proto}://${host}` : new URL(req.url).origin;
  } catch {
    return "";
  }
}

/**
 * Run one API call: licence (402), the failed-check budget (429), the token
 * (401), the token's rate limit (429), then the handler; one audit row.
 * `route` is the route's template ("PATCH /tickets/{number}").
 */
export async function apiV1(req: Request, route: string, handler: (ctx: ApiCtx) => Promise<ApiOut>): Promise<NextResponse> {
  if (!(await helpdeskLicensed())) return NextResponse.json({ error: HD_LICENCE_ERROR }, { status: 402 });
  const ip = ipFrom(req);
  // The token first: a valid token is never refused because of other callers'
  // failures from the same address (a stale script, a shared NAT). Only a
  // failed check counts, and only against a known address: a request with no
  // client address has no budget of its own to share with everyone else.
  const p = await principalForToken(bearer(req));
  if (!p) {
    const ipKey = ip ? `ip:${ip}` : null;
    if (ipKey && failCount(ipKey) >= HD_API_LIMITS.authFailsPerMinute) {
      return NextResponse.json({ error: "Too many failed token checks. Wait a minute." }, { status: 429, headers: { "retry-after": "60" } });
    }
    if (ipKey) bumpFail(ipKey);
    // One row per address a minute at most, so a flood of bad tokens can't fill the log.
    if (auditThisRead(`fail:${ipKey ?? "no-address"}`)) {
      await audit({ actor: { name: "Helpdesk API" }, action: "helpdesk.api.call", targetType: "helpdesk_api_token", targetLabel: "Unknown token", details: { route, status: 401, outcome: "unauthorised" }, ip });
    }
    return NextResponse.json({ error: UNAUTHORISED }, { status: 401, headers: { "www-authenticate": 'Bearer realm="helpdesk"' } });
  }
  const actor = { id: p.user.id, name: p.user.name, role: p.user.role };
  const base = { token_id: p.token_id, token_name: p.token_name, route, via: "api" };
  if (hdRateLimited(`hd-api:${p.token_id}`, HD_API_LIMITS.perMinute, 60_000)) {
    if (auditThisRead(`limit:${p.token_id}`)) {
      await audit({ actor, action: "helpdesk.api.call", targetType: "helpdesk_api_token", targetId: p.token_id, targetLabel: p.token_name, details: { ...base, status: 429, outcome: "rate_limited" }, ip });
    }
    return NextResponse.json({ error: `Rate limit: ${HD_API_LIMITS.perMinute} calls a minute per token.` }, { status: 429, headers: { "retry-after": "60" } });
  }
  let out: ApiOut;
  try {
    out = await handler({ req, p, user: p.user, origin: originOf(req) });
  } catch (e) {
    // 1.20.5: a "Before you solve" refusal also carries its code and what is missing (e.extra).
    if (e instanceof HdTicketError) out = { status: e.status, body: { error: e.message, ...e.extra } };
    else if (e instanceof BodyError) out = json(e.status, e.message);
    else {
      logEvent("error", "helpdesk.api.failed", { route, error: e instanceof Error ? e.message : String(e) });
      out = json(500, "Something went wrong. Try again.");
    }
  }
  const ok = out.status < 400;
  const target = out.ticket
    ? { targetType: "helpdesk_ticket", targetId: out.ticket.id, targetLabel: `${ticketRef(out.ticket)} ${out.ticket.subject}`.slice(0, 200) }
    : { targetType: "helpdesk_api_token", targetId: p.token_id, targetLabel: p.token_name };
  if (ok && out.audit) {
    await audit({ actor, action: out.audit.action, ...target, details: { ...out.audit.details, ...base, status: out.status }, ip });
  } else if (!ok || req.method !== "GET" || auditThisRead(`${p.token_id}:${route}`)) {
    const outcome = ok ? "ok" : out.status === 404 ? "not_found" : out.status === 403 ? "forbidden" : out.status === 429 ? "rate_limited" : out.status >= 500 ? "error" : "refused";
    await audit({ actor, action: "helpdesk.api.call", ...target, details: { ...base, status: out.status, outcome }, ip });
  }
  return NextResponse.json(out.body, { status: out.status, headers: out.headers });
}

class BodyError extends Error {
  constructor(
    message: string,
    public status = 400
  ) {
    super(message);
  }
}

/** A JSON object body of at most `max` bytes, however it is sent (a chunked body is counted as it arrives). */
export async function readBody(req: Request, max = 64 * 1024): Promise<Record<string, unknown>> {
  const declared = Number(req.headers.get("content-length") || 0);
  if (declared > max) throw new BodyError("The body is too large.", 413);
  let text = "";
  if (req.body) {
    const reader = req.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > max) {
        await reader.cancel().catch(() => {});
        throw new BodyError("The body is too large.", 413);
      }
      chunks.push(value);
    }
    text = Buffer.concat(chunks.map((c) => Buffer.from(c))).toString("utf8");
  }
  try {
    const v = JSON.parse(text || "{}");
    if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch {
    /* below */
  }
  throw new BodyError("Send a JSON object.");
}

// --- Shapes -----------------------------------------------------------------------------

function ticketSummary(t: HdTicket | HdTicketListRow, origin: string, requesterEmail?: string) {
  return {
    number: t.number,
    // 1.41.0 (additive): the number people see: a workflow step's is its request's and its place ("1003-4").
    ref: ticketRefText(t),
    subject: t.subject,
    status: t.status,
    priority: t.priority,
    team: t.team_id ? { id: t.team_id, name: t.team_name ?? "" } : null,
    // 1.20.2 (additive): the help address the ticket came in on or is answered from; null = it has none of its own.
    mailbox: t.mailbox_id && t.mailbox_address ? { id: t.mailbox_id, address: t.mailbox_address, name: t.mailbox_name ?? "" } : null,
    assignee: t.assignee_id ? { id: t.assignee_id, name: t.assignee_name ?? "" } : null,
    requester: { name: t.requester_name, ...(requesterEmail !== undefined ? { email: requesterEmail } : {}) },
    tags: t.tags ?? [],
    category: t.category || null,
    // 1.20.6 (additive): a sub-category of `category`, from the admin's list (lib/helpdesk/categories); null = none.
    subcategory: t.subcategory || null,
    source: t.source,
    in_workflow: t.in_workflow,
    due: t.due_label || null,
    created_at: t.created_at,
    updated_at: t.updated_at,
    url: `${origin}/desk/tickets/${t.number}`,
  };
}

function ticketFull(t: HdTicket, origin: string) {
  return {
    ...ticketSummary(t, origin, t.requester_email),
    request_type: t.request_type_title,
    first_reply_due: t.first_reply_due,
    resolve_due: t.resolve_due,
    first_replied_at: t.first_replied_at,
    solved_at: t.solved_at,
    closed_at: t.closed_at,
    ...(t.merged_into ? { merged: true } : {}),
  };
}

function messageOut(m: HdMessage, withReview: boolean) {
  const review = m.review_state ?? null;
  return {
    id: m.id,
    kind: m.kind,
    author: { name: m.author_name },
    via: m.via,
    body: m.body,
    attachments: (m.attachments ?? []).map((a) => a.name),
    created_at: m.created_at,
    // 1.20.8: the email it came from had an HTML part (kept for the desk's "View original"; the API serves text only).
    has_original_html: m.has_original_html === true,
    ...(withReview && review ? { review_state: review } : {}),
    // 1.30.0 (additive): an internal note that logs a contact made outside the ticket (lib/helpdesk/contact-log).
    ...(m.contact ? { contact: { how: m.contact, at: m.contact_at } } : {}),
  };
}

// --- Loading a ticket ---------------------------------------------------------------------

/** In the recycle bin (1.19.4 C7)? Read through to_jsonb so this works before and after that column exists. */
async function binned(ticketId: number): Promise<boolean> {
  const r = await hqOne<{ d: string | null }>("SELECT to_jsonb(t) ->> 'deleted_at' AS d FROM hd_tickets t WHERE t.id = $1", [ticketId]);
  return Boolean(r?.d);
}

/** The ticket the token works, or undefined (missing, out of its queues, or binned: the same answer). */
export async function workTicket(user: ApiPrincipal["user"], raw: string): Promise<HdTicket | undefined> {
  const n = await ticketNumberFor(raw);
  if (!n) return undefined;
  const t = await getTicketByNumber(n);
  if (!t) return undefined;
  if (!(await canWorkTicket(user, t))) return undefined;
  if (t.deleted_at || (await binned(t.id))) return undefined;
  return t;
}

const ref = (t: { id: number; number: number; step_ref: string; subject: string }) => ({ id: t.id, number: t.number, step_ref: t.step_ref, subject: t.subject });

// --- Handlers ------------------------------------------------------------------------------

export async function getMe(ctx: ApiCtx): Promise<ApiOut> {
  const v = await hdCapsFor(ctx.user);
  const teams = ctx.p.team_ids.length
    ? await hq<{ id: number; name: string }>("SELECT id, name FROM hd_teams WHERE id = ANY($1::int[]) ORDER BY position, name", [ctx.p.team_ids])
    : [];
  // 1.20.23 (additive): the desk departments whose content the token sees. A team-limited token
  // (team_ids): its teams' departments, within its account's (review L4); otherwise its account's
  // ("all" for one that sees every team's tickets). The API serves no macros, canned responses,
  // checklists or workflows itself.
  const dd = await import("./desk-departments");
  const account = await dd.deskDepartmentScope(ctx.user);
  const scope: import("./desk-departments").HdDeskDepartmentScope = ctx.p.team_ids.length
    ? (await dd.departmentsOfTeams(ctx.p.team_ids)).filter((id) => account === "all" || account.includes(id))
    : account;
  const deps = await dd.listDeskDepartments();
  const desk_departments = scope === "all" ? "all" : deps.filter((d) => scope.includes(d.id)).map((d) => ({ id: d.id, name: d.name }));
  return {
    status: 200,
    body: {
      token: { id: ctx.p.token_id, name: ctx.p.token_name, expires_at: ctx.p.expires_at },
      acts_as: { name: ctx.user.name, role: ctx.p.role, role_label: HD_ROLE_LABEL[ctx.p.role], teams, desk_departments },
      can: apiCanLine(v.caps),
      capabilities: v.caps,
    },
  };
}

const SORTS = ["updated", "created", "number"] as const;

function encodeCursor(offset: number, key: string): string {
  return Buffer.from(JSON.stringify({ o: offset, k: key })).toString("base64url");
}

function decodeCursor(raw: string, key: string): number | null {
  try {
    const v = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    if (v && Number.isSafeInteger(v.o) && v.o >= 0 && v.o <= 100_000 && v.k === key) return v.o;
  } catch {
    /* below */
  }
  return null;
}

export async function listTicketsRoute(ctx: ApiCtx): Promise<ApiOut> {
  const sp = new URL(ctx.req.url).searchParams;
  const f: TicketListFilters = {};
  const view = sp.get("view");
  if (view) {
    const v = parseView(view);
    if (!v) return json(400, "Unknown view. Use open, all, mine, unassigned, overdue, waiting, workflow, solved_week, parked or team:<id>.");
    f.view = v;
  }
  const status = sp.get("status");
  if (status) {
    if (!isStatus(status)) return json(400, "Unknown status.");
    f.status = status;
    f.view ??= "all";
  }
  const priority = sp.get("priority");
  if (priority) {
    if (!isPriorityValue(priority)) return json(400, "Unknown priority.");
    f.priority = priority;
  }
  const team = sp.get("team");
  if (team) {
    if (!/^\d{1,9}$/.test(team)) return json(400, "Unknown team.");
    f.team_id = Number(team);
  }
  const assignee = sp.get("assignee");
  if (assignee) {
    if (assignee === "none") f.assignee = "none";
    else if (/^\d{1,9}$/.test(assignee)) f.assignee = Number(assignee);
    else return json(400, "Unknown assignee. Use a user id or none.");
  }
  const tag = sp.get("tag");
  if (tag) f.tag = tag.slice(0, 80);
  // 1.20.6 (additive): by category and sub-category name; "none" = tickets without one.
  const category = sp.get("category");
  if (category) f.category = category === "none" ? "" : category.slice(0, 80);
  const subcategory = sp.get("subcategory");
  if (subcategory) f.subcategory = subcategory === "none" ? "" : subcategory.slice(0, 80);
  for (const k of ["created_from", "created_to"] as const) {
    const v = sp.get(k);
    if (v) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return json(400, `${k} is a date: YYYY-MM-DD.`);
      f[k] = v;
    }
  }
  // 1.20.8 (additive): custom field conditions, cf.<key>=<condition> (lib/helpdesk/custom-field-filters).
  const custom = await (await import("./custom-field-filters")).parseCustomFieldFilters(sp);
  if (!custom.ok) return json(400, custom.error);
  if (custom.filters.length) f.custom = custom.filters;
  const sort = sp.get("sort") ?? "updated";
  if (!(SORTS as readonly string[]).includes(sort)) return json(400, "Unknown sort. Use updated, created or number.");
  f.sort = sort as (typeof SORTS)[number];
  f.q = (sp.get("q") ?? "").slice(0, TICKET_LIMITS.q);
  const limitRaw = sp.get("limit");
  const limit = limitRaw === null ? 25 : Number(limitRaw);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) return json(400, "limit is 1 to 100.");
  // The cursor is tied to the filters it was made for.
  const key = [...sp.entries()].filter(([k]) => k !== "cursor" && k !== "limit").sort().map(([k, v]) => `${k}=${v}`).join("&");
  let offset = 0;
  const cursor = sp.get("cursor");
  if (cursor) {
    const o = decodeCursor(cursor, key);
    if (o === null) return json(400, "That cursor doesn't belong to these filters. Start again without one.");
    offset = o;
  }
  f.limit = limit;
  f.offset = offset;
  const { rows, total } = await listTickets(ctx.user, f);
  const next = offset + rows.length < total && rows.length === limit ? encodeCursor(offset + rows.length, key) : null;
  return { status: 200, body: { tickets: rows.map((r) => ticketSummary(r, ctx.origin)), total, next_cursor: next } };
}

export async function getTicketRoute(ctx: ApiCtx, number: string): Promise<ApiOut> {
  const t = await workTicket(ctx.user, number);
  if (!t) return NO_TICKET(number);
  const notes = await hdCan(ctx.user, "tickets.internal_note", { teamId: t.team_id });
  const messages = (await listMessages(t.id)).filter((m) => {
    const held = m.review_state === "pending" || m.review_state === "returned";
    if (m.kind === "internal" || held) return notes;
    return m.kind === "public" || m.kind === "system";
  });
  return {
    status: 200,
    ticket: ref(t),
    body: {
      ...ticketFull(t, ctx.origin),
      solve_details: await solveDetails(t.id),
      event: await eventOf(t.id),
      // 1.20.34 (additive): parked_until, park_reason, park_prep_days (the prep window that applies) and park_prep_days_own.
      ...(await parkingOf(t.id)),
      custom_fields: await customFields(t),
      internal_notes_included: notes,
      messages: messages.map((m) => messageOut(m, notes)),
    },
  };
}

/** 1.20.5 (additive): the "Before you solve" answers kept on the ticket (lib/helpdesk/solve-requirements); [] when none. */
async function solveDetails(ticketId: number) {
  return (await import("./solve-requirements")).solveDetailsOut(ticketId);
}

/** 1.20.6 (additive): the ticket's event (lib/helpdesk/desk-calendar eventOut); null when it has none. */
async function eventOf(ticketId: number) {
  return (await import("./desk-calendar")).ticketEventOut(ticketId);
}

/** 1.20.34 (additive): the ticket's parking (lib/helpdesk/desk-calendar-park parkingApiFields). */
async function parkingOf(ticketId: number) {
  return (await import("./desk-calendar-park")).parkingApiFields(ticketId);
}

/** 1.20.6 (additive): the custom fields of the ticket's team, { "<key>": value | null }; {} when none applies (lib/helpdesk/custom-fields). */
async function customFields(t: { id: number; team_id: number | null }) {
  return (await import("./custom-fields")).customFieldsOut(t);
}

// 1.20.6: category and subcategory, from the admin's list (lib/helpdesk/categories); event (lib/helpdesk/desk-calendar); custom_fields (lib/helpdesk/custom-fields).
const PATCH_KEYS = ["status", "priority", "team_id", "assignee_id", "tags", "category", "subcategory", "solve_answers", "event", "custom_fields"] as const;

export async function patchTicketRoute(ctx: ApiCtx, number: string): Promise<ApiOut> {
  const t = await workTicket(ctx.user, number);
  if (!t) return NO_TICKET(number);
  const b = await readBody(ctx.req, 16 * 1024);
  const unknown = Object.keys(b).filter((k) => !(PATCH_KEYS as readonly string[]).includes(k));
  if (unknown.length) return json(400, `Only ${PATCH_KEYS.join(", ")} can be changed here (not ${unknown.join(", ")}).`);
  const solveAnswers = b.solve_answers;
  delete b.solve_answers;
  // 1.20.6: `event` sets, changes or (null) removes the ticket's event; it needs only that the token works the ticket.
  // 1.20.34: `event.park` "park" | "wake" and `event.prep_days` hold the ticket until its event (or wake it), and need the
  // right to change its status (tickets.change_status), as the desk's status menu.
  const hasEvent = Object.prototype.hasOwnProperty.call(b, "event");
  const eventPatch = b.event;
  delete b.event;
  if (!Object.keys(b).length && !hasEvent) return json(400, `Say what to change: ${PATCH_KEYS.filter((k) => k !== "solve_answers").join(", ")}.`);
  const patch = validateTicketPatch(b);
  const { patchRefusal } = await import("./patch-caps");
  const refused = await patchRefusal(ctx.user as never, t, patch);
  if (refused) return { ...json(403, refused), ticket: ref(t) };
  const { mergedLock } = await import("./merge");
  if (patch.status !== undefined && patch.status !== t.status) {
    const locked = await mergedLock(t);
    if (locked) return { ...json(409, locked), ticket: ref(t) };
  }
  if (t.source === "workflow" && (patch.status === "solved" || patch.status === "closed") && patch.status !== t.status) {
    const { validateTaskSolve } = await import("./engine");
    const missing = await validateTaskSolve(t.id);
    if (missing) return { status: 409, body: missing, ticket: ref(t) };
  }
  // 1.20.6: the event first (its own checks), then the rest. `event.setup_complete: true` sent with a status that solves
  // is saved in the solve's own transaction, so it is kept only if the ticket is solved.
  let eventChanged = false;
  let setupComplete = false;
  if (hasEvent) {
    const cal = await import("./desk-calendar");
    try {
      const mayPark = await hdCan(ctx.user, "tickets.change_status", { teamId: t.team_id });
      const done = await cal.applyEventPatch(t, eventPatch, { id: ctx.user.id, name: ctx.user.name, role: ctx.user.role, via: "api" }, { origin: ctx.origin, deferSetup: patch.status === "solved" || patch.status === "closed", mayPark });
      eventChanged = done.changed;
      setupComplete = done.setupDeferred;
    } catch (e) {
      if (e instanceof cal.EventError) return { ...json(e.status, e.message), ticket: ref(t) };
      throw e;
    }
  }
  const r = Object.keys(patch).length
    ? await updateTicket(t.id, patch, { id: ctx.user.id, name: ctx.user.name, role: ctx.user.role, via: "api" }, { origin: ctx.origin }, { solveAnswers, setupComplete })
    : await getTicketByNumber(t.number).then((ticket) => (ticket ? { ticket, changed: [] as string[], before: t } : undefined));
  if (!r) return NO_TICKET(number);
  if (r.changed.includes("assignee_id")) {
    const { recordManualAssignment } = await import("./assignment/engine");
    void recordManualAssignment(r.ticket.id, { fromUserId: r.before.assignee_id, toUserId: r.ticket.assignee_id, teamId: r.ticket.team_id, actorId: ctx.user.id });
  }
  const changed = [...r.changed, ...(eventChanged || setupComplete ? ["event"] : [])];
  return {
    status: 200,
    ticket: ref(r.ticket),
    body: { ticket: { ...ticketFull(r.ticket, ctx.origin), solve_details: await solveDetails(r.ticket.id), event: await eventOf(r.ticket.id), ...(await parkingOf(r.ticket.id)), custom_fields: await customFields(r.ticket) }, changed },
    audit: { action: "helpdesk.ticket.updated", details: { number: t.number, changed } },
  };
}

export async function addNoteRoute(ctx: ApiCtx, number: string): Promise<ApiOut> {
  if (messagePostLimited(ctx.user.id)) return json(429, "Too many messages. Wait a moment and try again.");
  const t = await workTicket(ctx.user, number);
  if (!t) return NO_TICKET(number);
  if (!(await hdCan(ctx.user, "tickets.internal_note", { teamId: t.team_id }))) return { ...json(403, HD_FORBIDDEN), ticket: ref(t) };
  const { mergedLock } = await import("./merge");
  const locked = await mergedLock(t);
  if (locked) return { ...json(409, locked), ticket: ref(t) };
  const b = await readBody(ctx.req, 128 * 1024);
  const body = textField(b.body, MESSAGE_LIMITS.body);
  if (body === null) return json(400, "The note is too long.");
  if (!body) return json(400, "Write the note (body).");
  const res = await addMessage(
    t.id,
    { kind: "internal", body, author: { id: ctx.user.id, name: ctx.user.name, email: "" }, via: "api", asRequester: false },
    { origin: ctx.origin, noAutoFollow: true }
  );
  if (!res) return NO_TICKET(number);
  return {
    status: 201,
    ticket: ref(t),
    body: { message: messageOut(res.message, true) },
    audit: { action: "helpdesk.note.added", details: { number: t.number, message_id: res.message.id } },
  };
}

export async function addReplyRoute(ctx: ApiCtx, number: string): Promise<ApiOut> {
  if (messagePostLimited(ctx.user.id)) return json(429, "Too many messages. Wait a moment and try again.");
  const t = await workTicket(ctx.user, number);
  if (!t) return NO_TICKET(number);
  const b = await readBody(ctx.req, 128 * 1024);
  if (b.status !== undefined && !isStatus(b.status)) return json(400, "Unknown status.");
  const teamId = t.team_id;
  const may = (await hdCan(ctx.user, "tickets.reply_public", { teamId })) || (await hdCan(ctx.user, "tickets.reply_needs_review", { teamId }));
  if (!may || (b.status !== undefined && !(await hdCan(ctx.user, "tickets.change_status", { teamId })))) return { ...json(403, HD_FORBIDDEN), ticket: ref(t) };
  const { mergedLock } = await import("./merge");
  const locked = await mergedLock(t);
  if (locked) return { ...json(409, locked), ticket: ref(t) };
  const body = textField(b.body, MESSAGE_LIMITS.body);
  if (body === null) return json(400, "The reply is too long.");
  if (!body) return json(400, "Write the reply (body).");
  const thenStatus = b.status as HdTicket["status"] | undefined;
  if (t.source === "workflow" && (thenStatus === "solved" || thenStatus === "closed") && thenStatus !== t.status) {
    const { validateTaskSolve } = await import("./engine");
    const missing = await validateTaskSolve(t.id);
    if (missing) return { status: 409, body: missing, ticket: ref(t) };
  }
  const checklists = await import("./checklists");
  if (checklists.solvesForChecklists(t.status, thenStatus)) {
    const held = await checklists.checklistSolveRefusal(t.id);
    if (held) return { status: 409, body: held, ticket: ref(t) };
  }
  // 1.20.5: "Before you solve" requirement sets refuse it before the reply is sent, unless the reply will be held for review.
  const solveReqs = await import("./solve-requirements");
  if (solveReqs.solvesForRequirements(t.status, thenStatus)) {
    const { prepareReply } = await import("./review");
    const willHold = (await prepareReply({ id: ctx.user.id }, t, { kind: "public", asRequester: false })).review_state === "pending";
    const needs = willHold ? null : await solveReqs.solveRequirementRefusal(t.id, { answers: b.solve_answers, replyPending: true });
    if (needs) return { status: needs.status, body: { error: needs.error, code: needs.code, missing: needs.missing }, ticket: ref(t) };
  }
  const res = await addMessage(
    t.id,
    { kind: "public", body, author: { id: ctx.user.id, name: ctx.user.name, email: "" }, via: "api", asRequester: false, then_status: thenStatus, solve: { answers: b.solve_answers } },
    { origin: ctx.origin, noAutoFollow: true }
  );
  if (!res) return NO_TICKET(number);
  return {
    status: 201,
    ticket: ref(t),
    body: { message: messageOut(res.message, true), held: res.held, status: res.status, ...(res.status_unchanged ? { status_unchanged: res.status_unchanged } : {}) },
    audit: { action: "helpdesk.reply.added", details: { number: t.number, message_id: res.message.id, held: res.held } },
  };
}

/** 1.20.6: the categories a ticket can be given, each with its sub-categories (the desk admin's list; nothing archived). */
export async function listCategoriesRoute(_ctx: ApiCtx): Promise<ApiOut> {
  const { activeCategories } = await import("./categories");
  return { status: 200, body: { categories: (await activeCategories()).map((c) => ({ name: c.name, subcategories: c.subcategories.map((s) => s.name) })) } };
}

/** 1.20.6: the custom field definitions, so an integration knows each key, kind and option value (lib/helpdesk/custom-fields). */
export async function listCustomFieldsRoute(_ctx: ApiCtx): Promise<ApiOut> {
  const { customFieldOut, customFieldsSnapshot } = await import("./custom-fields");
  const fields = await customFieldsSnapshot();
  return {
    status: 200,
    body: { custom_fields: fields.map((f) => ({ ...customFieldOut(f), all_teams: f.all_teams, team_ids: f.all_teams ? [] : f.team_ids, archived: f.archived })) },
  };
}

export async function listApprovalsRoute(ctx: ApiCtx): Promise<ApiOut> {
  const { listDeskApprovals } = await import("./approvals");
  const rows = await listDeskApprovals(ctx.user, await agentTeamIds(ctx.user));
  return {
    status: 200,
    body: {
      approvals: rows.map((a) => ({
        id: a.id,
        step: a.step_title,
        ticket: { number: a.ticket_number, ref: a.ticket_ref || String(a.ticket_number), subject: a.subject, url: `${ctx.origin}/desk/tickets/${a.ticket_number}` },
        request_type: a.request_type_title,
        requester: { name: a.requester_name },
        waiting_since: a.created_at,
        answers: a.answers,
      })),
    },
  };
}

export async function reportSummaryRoute(ctx: ApiCtx): Promise<ApiOut> {
  const sp = new URL(ctx.req.url).searchParams;
  const { getHelpdeskSettings } = await import("./settings");
  const { parseReportRange, reportSummary } = await import("./reports");
  const p = new URLSearchParams();
  for (const k of ["from", "to", "team"]) {
    const v = sp.get(k);
    if (v) p.set(k, v);
  }
  const settings = await getHelpdeskSettings();
  const parsed = parseReportRange(p, settings.timezone);
  if (!parsed.ok) return json(400, parsed.error);
  const range = parsed.range;
  const allowed = range.team_id ? await hdCan(ctx.user, "reports.team", { teamId: range.team_id }) : await hdCan(ctx.user, "reports.all");
  if (!allowed) return json(403, `${HD_FORBIDDEN} (${range.team_id ? "Team reports" : "All reports"})`);
  if (hdRateLimited(`hd-api-report:${ctx.p.token_id}`, 30, 60_000)) return { ...json(429, "Too many reports. Try again in a minute."), headers: { "retry-after": "60" } };
  const r = await reportSummary({ from: range.from, to: range.to, team_id: range.team_id, assignee_id: range.assignee_id });
  return {
    status: 200,
    body: {
      from: r.from,
      to: r.to,
      timezone: settings.timezone,
      scope: range.team_id ? { team_id: range.team_id } : "every team",
      created: r.created,
      solved: r.solved,
      first_reply_median_minutes: r.first_reply_median_minutes,
      resolution_median_minutes: r.resolution_median_minutes,
      sla_met_percent: r.sla_met_percent,
      csat_percent: r.csat_percent,
      csat_average: r.csat_average ?? null,
      csat_responses: r.csat_responses,
      by_team: r.by_team.slice(0, 50),
      by_agent: r.by_agent.slice(0, 50),
      by_category: r.by_category.slice(0, 50),
      // 1.20.6 (additive): the tickets that have a sub-category.
      by_subcategory: (r.by_subcategory ?? []).slice(0, 100),
      note: "Times are business minutes in each team's calendar.",
    },
  };
}
