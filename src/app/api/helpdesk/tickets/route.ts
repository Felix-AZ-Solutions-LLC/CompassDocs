// GET  /api/helpdesk/tickets?view=&team=&priority=&assignee=&status=&q=&sort=&limit=&offset=
//        the desk's queue in the caller's scope → { tickets: HdTicketListRow[], total }
//        view: mine|unassigned|open|overdue|workflow|waiting|solved_week|parked|team:<id>|all
//          (default open; a search, q, without a view looks through every status)
//        assignee: <user id>|me|none · requester: <user id> · requester_email
//        sort: updated|created|due|priority|number
//        groups=1 (1.27.0, the desk's queue): Needs a reply first, then Calendar events, then the rest in
//        that sort (lib/helpdesk/queue-groups); also answers groups: { reply, event, rest }
//        cards=1 (1.41.0, the desk's queue): a request and its open steps are one card, or each step is its own, as the
//        person's desk preference queue_steps says (lib/helpdesk/queue-cards); total counts cards
//        Report drill-downs (lib/helpdesk/analytics drillHref): request_type=<id>,
//        channel=<channel or source>, tag, category, subcategory (1.20.6: a sub-category's name, or
//        "Category › Sub-category"), department, office,
//        origin=people|automated, vip=yes|no, integration=<id>|none,
//        status_group=open, breached=1|now,
//        created_from/created_to, solved_from/solved_to (YYYY-MM-DD, inclusive),
//        created_within=<days> (1.19.1). Parsed by lib/helpdesk/ticket-filters.
// POST /api/helpdesk/tickets  { subject, body?, requester_id?, request_type_id?, answers?, team_id?,
//        assignee_id?, priority?, category?, subcategory?, tags?, first_message_kind?, attachments? }
//        (1.20.6: category and subcategory are names from the admin's list, lib/helpdesk/categories;
//        anything else answers 400 { error, code: "category_not_listed" | "subcategory_not_listed", allowed })
//        an agent's ticket on someone's behalf (source 'desk') → 201 { ticket }
//        1.29.8: caller { name, email?, phone? } in place of requester_id: someone without an account. With an address
//        the same rules as Change requester (lib/helpdesk/requester-change: an account with it is linked, outside
//        addresses only while Desk settings take them); without one nobody is emailed. The phone number goes on the
//        ticket as an internal note. Not with a request type.
//        1.20.21: a request_type_id whose type starts a published workflow (lib/helpdesk/workflow-start
//        newTicketWorkflowCheck) needs desk capability workflows.start in the ticket's team (else 403)
//        and a type the requester could pick in Get help themselves (else 400); the workflow starts on
//        create (afterTicketCreated), with the internal note "Workflow started by <agent>: <workflow>
//        (version n)" and an audit entry (helpdesk.workflow_run.started). A type with no workflow is
//        filed as before. GET /api/helpdesk/tickets/request-types lists the types for a requester.
// Helpdesk 1.19.0 (helpdesk.agent).

import { NextResponse } from "next/server";
import { agentTeamIds, helpdeskGate, readJson, requestCreateLimited, tooMany } from "@/lib/helpdesk/access";
import { cleanTicketTags, createTicket, isPriorityValue, listTickets, TICKET_LIMITS } from "@/lib/helpdesk/tickets";
import { queueCardsFor } from "@/lib/helpdesk/queue-cards";
import { parseTicketFilters } from "@/lib/helpdesk/ticket-filters";
import { getRequestType, validateAnswers } from "@/lib/helpdesk/request-types";
import { attachToMessage, pendingAttachments } from "@/lib/helpdesk/attachments";
import { badRequest, originOf, textField } from "@/lib/helpdesk/routes";
import { hq, hqOne } from "@/lib/helpdesk/db-core";
import { hdCan, HD_FORBIDDEN } from "@/lib/helpdesk/roles";
import { ipFrom } from "@/lib/audit";
import { mdInline } from "@/lib/helpdesk/md-inline";
import { resolveRequester } from "@/lib/helpdesk/requester-change";
import { newTicketWorkflowCheck, requestHref, startsByList } from "@/lib/helpdesk/workflow-start";
import type { HdFormAnswers, HdRequestType } from "@/lib/helpdesk/types";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const gate = await helpdeskGate("agent");
  if (gate instanceof NextResponse) return gate;
  const p = new URL(req.url).searchParams;
  // The filter parameters are lib/helpdesk/ticket-filters (shared with saved views, 1.19.1).
  const parsed = await parseTicketFilters(p);
  if (!parsed.ok) return badRequest(parsed.error);
  const f = parsed.filters;
  f.q = (f.q ?? "").slice(0, TICKET_LIMITS.q);
  f.limit = Number(p.get("limit")) || 50;
  f.offset = Number(p.get("offset")) || 0;
  const cards = p.get("cards") === "1" ? await queueCardsFor(gate.id) : undefined;
  const { rows, total, groups } = await listTickets(gate, { ...f, groups: p.get("groups") === "1", cards });
  return NextResponse.json({ tickets: rows, total, ...(groups ? { groups } : {}) });
}

export async function POST(req: Request) {
  const gate = await helpdeskGate("agent");
  if (gate instanceof NextResponse) return gate;
  if (requestCreateLimited(gate.id)) return tooMany();
  const b = await readJson(req, 256 * 1024);
  if (!b) return badRequest("Send the ticket as JSON.");
  let subject = textField(b.subject, TICKET_LIMITS.subject);
  if (subject === null) return badRequest(`Keep the subject under ${TICKET_LIMITS.subject} characters.`);
  const body = textField(b.body, TICKET_LIMITS.body);
  if (body === null) return badRequest("The description is too long.");

  // Who it is for: an active account (default: the agent).
  let requester = { id: gate.id as number | null, name: gate.name || gate.username, email: gate.email };
  if (b.requester_id !== undefined && b.requester_id !== null) {
    const u = await hqOne<{ id: number; name: string; username: string; email: string }>(
      "SELECT id, name, username, email FROM users WHERE id = $1 AND status = 'active'",
      [Number(b.requester_id)]
    );
    if (!u) return badRequest("That person has no active account.");
    requester = { id: u.id, name: u.name || u.username, email: u.email };
  }
  // 1.29.8: a call from someone without an account.
  let phone = "";
  if (b.caller !== undefined && b.caller !== null) {
    if (b.requester_id !== undefined && b.requester_id !== null) return badRequest("Send requester_id or caller, not both.");
    if (b.request_type_id !== undefined && b.request_type_id !== null) return badRequest("A request type needs a requester with an account.");
    const c = (typeof b.caller === "object" && !Array.isArray(b.caller) ? b.caller : {}) as Record<string, unknown>;
    const [name, email, tel] = [textField(c.name, 200), textField(c.email, 254), textField(c.phone, 40)];
    if (name === null || email === null || tel === null) return badRequest("The caller's name, email or phone number is too long.");
    if (!name) return badRequest("Give the caller's name.");
    if (tel && !/^[+\d][\d\s().,/x#*-]*$/i.test(tel)) return badRequest("That doesn't look like a phone number.");
    if (email) {
      const who = await resolveRequester({ email, name });
      if (!who.ok) return badRequest(who.error);
      requester = who.who;
    } else requester = { id: null, name: name.replace(/[\r\n<>"]/g, " ").trim() || "Caller", email: "" };
    phone = tel;
  }

  const teams = await agentTeamIds(gate);
  let teamId: number | null | undefined;
  if (b.team_id !== undefined) {
    teamId = b.team_id === null ? null : Number(b.team_id);
    if (teamId !== null) {
      if (!Number.isInteger(teamId) || !(await hqOne("SELECT 1 FROM hd_teams WHERE id = $1", [teamId]))) return badRequest("Unknown team.");
    }
  }

  let requestTypeId: number | null = null;
  let answers: HdFormAnswers = {};
  let rt: HdRequestType | undefined;
  if (b.request_type_id !== undefined && b.request_type_id !== null) {
    requestTypeId = Number(b.request_type_id);
    rt = Number.isInteger(requestTypeId) ? await getRequestType(requestTypeId) : undefined;
    if (!rt) return badRequest("Unknown request type.");
    const checked = await validateAnswers(rt.form, b.answers ?? {});
    if (!checked.ok) return badRequest(checked.error);
    answers = checked.value;
    if (!subject) subject = rt.title;
    if (teamId === undefined) teamId = rt.team_id;
  }
  if (!subject) return badRequest("A ticket needs a subject.");
  // 1.41.0: someone listed to start the type's workflow files it with the type's own team, theirs or not.
  const byList = !!rt && teamId != null && teamId === rt.team_id && (await startsByList(gate, rt));
  // An agent files into the teams they work (agent_all: any).
  if (!byList && teams !== "all" && teamId != null && !teams.includes(teamId)) {
    return NextResponse.json({ error: "You can only open tickets for your own teams." }, { status: 403 });
  }
  if (teams !== "all" && teamId == null && teams.length === 1) teamId = teams[0];
  // Desk roles: filing for a team is seeing its queue.
  const seesAll = await hdCan(gate, "tickets.view_all");
  if (teamId == null && !seesAll) return badRequest("Choose the team this ticket is for.");
  if (!byList && !seesAll && !(await hdCan(gate, "tickets.view_team", { teamId }))) {
    return NextResponse.json({ error: HD_FORBIDDEN }, { status: 403 });
  }

  const priority = b.priority === undefined ? undefined : b.priority;
  if (priority !== undefined && !isPriorityValue(priority)) return badRequest("Unknown priority.");
  const tags = b.tags === undefined ? [] : cleanTicketTags(b.tags);
  if (!tags) return badRequest("Up to 20 short tags.");
  const category = textField(b.category, TICKET_LIMITS.category);
  if (category === null) return badRequest("The category is too long.");
  const subcategory = textField(b.subcategory, TICKET_LIMITS.category);
  if (subcategory === null) return badRequest("The sub-category is too long.");
  // 1.20.6 (lib/helpdesk/categories): a category sent with the ticket is one from the admin's list.
  let picked = { category: "", subcategory: "" };
  if (category || subcategory) {
    const { checkCategoryPick } = await import("@/lib/helpdesk/categories");
    const pick = await checkCategoryPick({ category: category ?? "", subcategory: subcategory ?? "" });
    if (!pick.ok) return NextResponse.json({ error: pick.error, code: pick.code, allowed: pick.allowed }, { status: 400 });
    picked = pick;
  }
  const kind = b.first_message_kind === "internal" ? "internal" : "public";

  let assigneeId: number | null = null;
  if (b.assignee_id !== undefined && b.assignee_id !== null) {
    assigneeId = Number(b.assignee_id);
    const { assignable } = await import("@/lib/helpdesk/tickets");
    if (!Number.isInteger(assigneeId) || !(await assignable(assigneeId, teamId ?? null))) {
      return badRequest("That person is not an agent of this ticket's team.");
    }
  }
  const attachments = await pendingAttachments(b.attachments, { userId: gate.id, ticketId: 0 });
  if (!attachments) return badRequest("One of the files is not available. Upload it again.");

  // 1.20.21 (lib/helpdesk/workflow-start): a request type that starts a workflow needs workflows.start in the
  // ticket's team and a type the requester could use themselves; the run's "Workflow started by …" note and audit.
  let started: Awaited<ReturnType<typeof newTicketWorkflowCheck>> | null = null;
  if (rt) {
    started = await newTicketWorkflowCheck(gate, rt, requester, teamId ?? null, { ip: ipFrom(req) });
    if (!started.ok) return NextResponse.json({ error: started.error }, { status: started.status });
  }

  const ticket = await createTicket(
    {
      subject,
      body: body ?? "",
      requester,
      author: { id: gate.id, name: gate.name || gate.username, email: gate.email },
      first_message_kind: kind,
      via: "desk",
      source: "desk",
      request_type_id: requestTypeId,
      answers,
      team_id: teamId,
      assignee_id: assigneeId,
      priority: priority as never,
      category: picked.category,
      subcategory: picked.subcategory,
      tags,
      attachments,
    },
    { actorId: gate.id, actorName: gate.name, origin: originOf(req), ...(started?.ok && started.onWorkflowStarted ? { onWorkflowStarted: started.onWorkflowStarted } : {}) }
  );
  if (started?.ok) await started.after(ticket);
  if (attachments.length) {
    const first = (await hq<{ id: number }>("SELECT id FROM hd_messages WHERE ticket_id = $1 ORDER BY id LIMIT 1", [ticket.id]))[0];
    if (first) await attachToMessage(attachments.map((x) => x.id), ticket.id, first.id, { userId: gate.id });
  }
  if (phone) {
    const { addSystemMessage } = await import("@/lib/helpdesk/messages");
    await addSystemMessage(ticket.id, `Phone number for ${mdInline(requester.name)}: ${mdInline(phone)}`, { internal: true, author: { id: gate.id, name: gate.name || gate.username } });
  }
  // 1.41.0: where they read it; a listed person's request may be another team's.
  return NextResponse.json({ ticket, ...(byList ? { href: await requestHref(gate, ticket, started?.ok === true && started.workflow) } : {}) }, { status: 201 });
}
