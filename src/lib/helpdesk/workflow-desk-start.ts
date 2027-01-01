// Helpdesk 1.41.0: Start a workflow on the desk with no ticket first. The
// agent picks a workflow, says who it is for, answers its questions, and
// the request and its run are made in one go. Who may: workflow-starters
// (the desk's list of groups, a workflow's own, desk Admins).
//
// What is offered (deskStartOptions; the start checks the same again):
//   - published workflows with at least one step, in the agent's desk
//     departments or All departments, that this agent may start
//   - a workflow that request types start is offered once for each type that
//     is switched on, with the type's questions; when all of its types are
//     switched off, as the first of them (so a workflow can be kept out of
//     Get help and still ask its questions); with no type at all, by its own
//     name with a title and a note
//
// For whom: any active account that may use Get help, whatever groups the
// request type is limited to (the admin's list replaces that rule here). The
// run is still that person's request. Prefilled answers never hold a
// directory value the agent may not see.
//
// Where it goes: workflow-start listDestination. The agent needn't be in that
// team; they then read the request as the person who started it and can
// change nothing there (task-context getWorkflowContext, `started_by`).
//
// Once: client_start_id (hd_workflow_desk_starts) is the transaction's first
// write, so a second try with the key waits for the first and answers with
// its request. Inside that transaction the agent's groups and the lists are
// read again, with the workflow, the type and the answers.
//
// Server-only.

import "server-only";
import type { Role } from "../types";
import { hq, hqOne, withTx, type HdQueryable } from "./db-core";
import { mdInline } from "./md-inline";
import { attachToMessage, pendingAttachments } from "./attachments";
import { deskDepartmentInScope, deskDepartmentScope } from "./desk-departments";
import { getRunForTicket, startableWorkflow, workflowForRequestType, type StartableWorkflow } from "./engine";
import { addSystemMessage } from "./messages";
import { getRequestType, listRequestTypes, validateAnswers } from "./request-types";
import { insertTicketTx, TICKET_LIMITS } from "./tickets";
import type { HdFormAnswers, HdFormField, HdRequestType, HdTicketRow } from "./types";
import { accountMayRequest, auditDeskStart, deskStartTracker, listDestination, NOT_LISTED, requestHref, whyNotStarted, type StartAgent } from "./workflow-start";
import { cleanStartId, WORKFLOW_START_CODES, type HdDeskStartable, type HdDeskStartOptions, type HdDeskStartResult } from "./workflow-start-shared";
import { stepPlaces } from "./workflow-steps-shared";
import { deskStartList, mayEditDeskList, startListsFor, startsFromDesk, starterOf } from "./workflow-starters";

interface Offer {
  w: StartableWorkflow;
  rt: HdRequestType | null;
}

/** Everything this agent may start with no ticket: workflow and request type pairs. */
async function offersFor(agent: { id: number; role: Role }): Promise<Offer[]> {
  const [starter, scope, types, ids] = await Promise.all([
    starterOf(agent),
    deskDepartmentScope(agent),
    listRequestTypes({}),
    hq<{ id: number }>("SELECT id FROM hd_workflows WHERE published = 1 ORDER BY lower(title), id"),
  ]);
  if (!starter.agent) return [];
  const byWorkflow = new Map<number, HdRequestType[]>();
  for (const rt of types) {
    const w = await workflowForRequestType(rt.id);
    if (w) byWorkflow.set(w.id, [...(byWorkflow.get(w.id) ?? []), rt]);
  }
  const out: Offer[] = [];
  for (const { id } of ids) {
    const w = await startableWorkflow(id);
    if (!w || !startsFromDesk(starter, w) || !deskDepartmentInScope(w.desk_department_id ?? null, scope)) continue;
    const linked = byWorkflow.get(w.id) ?? [];
    if (!linked.length) {
      out.push({ w, rt: null });
      continue;
    }
    const on = linked.filter((rt) => Number(rt.active) === 1);
    for (const rt of on.length ? on : linked.slice(0, 1)) if (deskDepartmentInScope(rt.desk_department_id ?? null, scope)) out.push({ w, rt });
  }
  return out;
}

const formOf = (rt: HdRequestType | null): HdFormField[] => (Array.isArray(rt?.form) ? rt.form : []);
const keyOf = (o: Offer) => (o.rt ? `${o.w.id}:${o.rt.id}` : String(o.w.id));

/** The requester as a name and address, when they are an active account that may use Get help. */
async function accountFor(id: number): Promise<{ id: number; name: string; email: string } | null> {
  const u = await hqOne<{ id: number; name: string; username: string; email: string }>("SELECT id, name, username, email FROM users WHERE id = $1 AND status = 'active'", [id]);
  return u && (await accountMayRequest(u.id)) ? { id: u.id, name: u.name || u.username, email: u.email } : null;
}

const NO_REQUESTER = "That person can't use Get help, so no workflow can be started for them. Choose someone else.";

/** What the window shows, for one requester. */
export async function deskStartOptions(agent: StartAgent, requesterId: number): Promise<{ ok: true; options: HdDeskStartOptions } | { ok: false; error: string }> {
  const who = await accountFor(requesterId);
  if (!who) return { ok: false, error: NO_REQUESTER };
  const [offers, names, teams, list, canChoose, { directoryDefaults }] = await Promise.all([
    offersFor(agent),
    hq<{ id: number; name: string }>("SELECT id, name FROM hd_desk_departments"),
    hq<{ id: number; name: string }>("SELECT id, name FROM hd_teams"),
    deskStartList(),
    mayEditDeskList(agent),
    import("./detail"),
  ]);
  const dept = new Map(names.map((d) => [d.id, d.name]));
  const team = new Map(teams.map((t) => [t.id, t.name]));
  const workflows: HdDeskStartable[] = [];
  for (const o of offers) {
    const form = formOf(o.rt);
    const to = await listDestination(agent, o.rt?.team_id ?? null, o.w);
    workflows.push({
      key: keyOf(o),
      workflow_id: o.w.id,
      request_type_id: o.rt?.id ?? null,
      title: o.rt?.title ?? o.w.title,
      description: o.rt?.description || o.w.description,
      icon: o.rt?.icon ?? "",
      department: o.w.desk_department_id ? (dept.get(o.w.desk_department_id) ?? "") : "",
      steps: stepPlaces(o.w.definition.steps).size,
      version: o.w.version,
      form,
      defaults: form.length ? await directoryDefaults(who.id, form, { viewer: agent }).catch(() => ({})) : {},
      team_name: to ? (team.get(to) ?? null) : null,
    });
  }
  return { ok: true, options: { workflows, requester: { id: who.id, name: who.name }, recent: await recentStarts(agent), list_set: list.set, can_choose: canChoose } };
}

/** The last five requests this person started a workflow on. */
async function recentStarts(agent: StartAgent): Promise<HdDeskStartOptions["recent"]> {
  const rows = await hq<{ id: number; number: number; subject: string; team_id: number | null; assignee_id: number | null; requester_id: number | null; state: string; workflow: string | null }>(
    `SELECT t.id, t.number, t.subject, t.team_id, t.assignee_id, t.requester_id, r.state, r.current->>'workflow_title' AS workflow
       FROM hd_workflow_runs r JOIN hd_tickets t ON t.id = r.ticket_id AND t.deleted_at IS NULL
      WHERE r.started_by = $1 ORDER BY r.id DESC LIMIT 5`,
    [agent.id]
  );
  return Promise.all(rows.map(async (r) => ({ number: r.number, subject: r.subject, workflow: r.workflow ?? "", state: r.state, href: (await requestHref(agent, r, true)) ?? "" })));
}

// --- Start -----------------------------------------------------------------------------------

export interface DeskStartInput {
  workflow_id?: unknown;
  request_type_id?: unknown;
  requester_id?: unknown;
  answers?: unknown;
  subject?: unknown;
  body?: unknown;
  attachments?: unknown;
  client_start_id?: unknown;
}

export type DeskStartOutcome = { ok: true; result: HdDeskStartResult } | { ok: false; status: 400 | 403 | 409; error: string; code?: string };

export async function startWorkflowFromDesk(agent: StartAgent, raw: DeskStartInput, ctx: { origin?: string; ip?: string | null } = {}): Promise<DeskStartOutcome> {
  const no = (status: 400 | 403 | 409, error: string, code?: string) => ({ ok: false as const, status, error, ...(code ? { code } : {}) });
  const key = cleanStartId(raw.client_start_id);
  if (key === "bad") return no(400, "Send client_start_id: 16 to 64 letters, digits, - or _, the same for every try of one start.");
  const prior = await priorStart(agent, key);
  if (prior) return { ok: true, result: prior };

  const workflowId = Number(raw.workflow_id);
  const typeId = raw.request_type_id === undefined || raw.request_type_id === null ? null : Number(raw.request_type_id);
  if (!Number.isInteger(workflowId) || workflowId <= 0 || (typeId !== null && (!Number.isInteger(typeId) || typeId <= 0))) return no(400, "Choose a workflow.");
  const starter = await starterOf(agent);
  const w0 = await startableWorkflow(workflowId);
  if (w0 && !startsFromDesk(starter, w0)) return no(403, NOT_LISTED);
  const gone = () => no(409, "That workflow can't be started any more: it was changed, unpublished or moved. Choose another.", WORKFLOW_START_CODES.typeUnavailable);
  const offer = (await offersFor(agent)).find((o) => o.w.id === workflowId && (o.rt?.id ?? null) === typeId);
  if (!offer) return gone();

  const requesterId = raw.requester_id === undefined || raw.requester_id === null ? agent.id : Number(raw.requester_id);
  const requester = Number.isInteger(requesterId) ? await accountFor(requesterId) : null;
  if (!requester) return no(400, NO_REQUESTER);

  const text = (v: unknown, max: number) => (v === undefined || v === null ? "" : typeof v === "string" && v.trim().length <= max ? v.trim() : null);
  const subject = text(raw.subject, TICKET_LIMITS.subject);
  if (subject === null) return no(400, `Keep the title under ${TICKET_LIMITS.subject} characters.`);
  const body = text(raw.body, TICKET_LIMITS.body);
  if (body === null) return no(400, "The note is too long.");
  const first = await validateAnswers(formOf(offer.rt), raw.answers ?? {});
  if (!first.ok) return no(400, first.error);
  if (!subject && !formOf(offer.rt).length) return no(400, "Give it a title.");
  const attachments = await pendingAttachments(raw.attachments, { userId: agent.id, ticketId: 0 });
  if (!attachments) return no(400, "One of the files is not available. Upload it again.");
  const teamId = await listDestination(agent, offer.rt?.team_id ?? null, offer.w);
  const who = agent.name || agent.username;

  type Done = { out: ReturnType<typeof no> } | { duplicate: true } | { row: HdTicketRow };
  const done = await withTx(async (client): Promise<Done> => {
    const mine = await client.query("INSERT INTO hd_workflow_desk_starts (user_id, client_start_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING 1", [agent.id, key]);
    if (!mine.rowCount) return { duplicate: true };
    const refused = async (out: ReturnType<typeof no>): Promise<Done> => {
      await client.query("DELETE FROM hd_workflow_desk_starts WHERE user_id = $1 AND client_start_id = $2", [agent.id, key]);
      return { out };
    };
    // As they are now: taken out of the group, unpublished or relinked while the window was open.
    const w = await startableWorkflow(workflowId, client);
    if (!w || !(await sameOffer(offer, client))) return refused(gone());
    if (!startsFromDesk({ ...starter, ...(await startListsFor(agent.id, client)) }, w)) return refused(no(403, NOT_LISTED));
    const rt = typeId === null ? null : ((await getRequestType(typeId, client)) ?? null);
    const checked = await validateAnswers(formOf(rt), raw.answers ?? {}, client);
    if (!checked.ok) return refused(no(400, checked.error));
    const answers: HdFormAnswers = checked.value;
    const row = await insertTicketTx(client, {
      subject: subject || rt?.title || w.title,
      body,
      requester,
      author: { id: agent.id, name: who, email: "" },
      via: "desk",
      source: "desk",
      source_ref: { desk_workflow_start: { workflow_id: w.id, request_type_id: typeId, by: agent.id, at: new Date().toISOString() } },
      request_type_id: typeId,
      answers,
      team_id: teamId,
      attachments,
    });
    await client.query("UPDATE hd_workflow_desk_starts SET ticket_id = $3 WHERE user_id = $1 AND client_start_id = $2", [agent.id, key, row.id]);
    return { row };
  });
  if ("out" in done) return done.out;
  if ("duplicate" in done) {
    const again = await priorStart(agent, key);
    return again ? { ok: true, result: again } : no(409, "That start was refused a moment ago. Check and start again.");
  }

  const { row } = done;
  if (attachments.length) {
    const m = await hqOne<{ id: number }>("SELECT id FROM hd_messages WHERE ticket_id = $1 ORDER BY id LIMIT 1", [row.id]);
    if (m) await attachToMessage(attachments.map((a) => a.id), row.id, m.id, { userId: agent.id });
  }
  const tracker = deskStartTracker(agent, (line) => [{ ticketId: row.id, body: `${line}.` }]);
  // Never throws: each step is caught and logged, and whyNotStarted says what became of the run.
  await (await import("./events")).afterTicketCreated(row, { actorId: agent.id, actorName: who, origin: ctx.origin, workflowId, onWorkflowStarted: tracker.hook });
  if (tracker.state.run) {
    await auditDeskStart(agent, tracker.state.run, { requestNumber: row.number, requestType: offer.rt ? { id: offer.rt.id, title: offer.rt.title } : null, mode: "desk", ip: ctx.ip });
  } else {
    const why = await whyNotStarted(row.id, { workflowId }, null);
    if (why) {
      await addSystemMessage(row.id, `${mdInline(who)} started ${mdInline(offer.w.title)}, but it didn't run: ${mdInline(why)}.`, { internal: true, author: { id: agent.id, name: who } }).catch(() => undefined);
    }
  }
  return { ok: true, result: await outcome(agent, row.id, false) };
}

/** The type still starts this workflow; or, with none, still no type does. */
async function sameOffer(o: Offer, client: HdQueryable): Promise<boolean> {
  if (o.rt) return (await workflowForRequestType(o.rt.id, client))?.id === o.w.id;
  return !(await hqOne("SELECT 1 FROM hd_request_types WHERE workflow_id = $1 LIMIT 1", [o.w.id], client));
}

async function priorStart(agent: StartAgent, key: string): Promise<HdDeskStartResult | null> {
  const p = await hqOne<{ ticket_id: number | null }>("SELECT ticket_id FROM hd_workflow_desk_starts WHERE user_id = $1 AND client_start_id = $2", [agent.id, key]);
  return p?.ticket_id ? outcome(agent, p.ticket_id, true) : null;
}

async function outcome(agent: StartAgent, ticketId: number, duplicate: boolean): Promise<HdDeskStartResult> {
  const [t, run] = await Promise.all([
    hqOne<Pick<HdTicketRow, "id" | "number" | "subject" | "team_id" | "assignee_id" | "requester_id">>("SELECT id, number, subject, team_id, assignee_id, requester_id FROM hd_tickets WHERE id = $1", [ticketId]),
    getRunForTicket(ticketId),
  ]);
  return {
    started: !!run,
    duplicate,
    request: { number: t?.number ?? 0, subject: t?.subject ?? "" },
    workflow: run ? { title: String((run.current as { workflow_title?: unknown } | null)?.workflow_title ?? "Workflow"), version: Number(run.workflow_version) } : null,
    href: t ? await requestHref(agent, t, !!run) : null,
  };
}
