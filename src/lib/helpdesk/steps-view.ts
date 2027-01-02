// Helpdesk 1.41.0: the Steps tab of a request (GET /api/helpdesk/tickets/
// [number]/steps): every step of its run in order, with who has it, when it
// is due, how it stands and what it handed over; the ones still to come say
// who will get them as far as that is known. Opened from a step's own ticket
// it is the same list with `here` on that step.
//
// Who may read it is the rule of lib/helpdesk/task-context: someone who works
// the request, or any of its steps. Someone who works only a step sees what
// its team has always seen of the others (who, when, how it ended and what
// was handed over), and the instructions and checklists of their own steps
// only. Nothing internal to the request is here.
//
// Server-only.

import "server-only";
import type { Role } from "../types";
import { formatDay, formatDayShort } from "../format";
import { getAppSettings } from "../settings-store";
import { workReach } from "./access";
import { hoursForTeam } from "./calendars";
import { countMode, countedTaskDue, countedWaitUntil } from "./business-waits-shared";
import { checklistsOfSteps, ticketChecklists } from "./checklists";
import { hq } from "./db-core";
import { cursorOf, getRunForTicket, LIVE_STATES, type Row } from "./engine";
import { lateFrom } from "./run-steps";
import { stageCounts } from "./run-steps-shared";
import type { HdStepLine, HdStepsView } from "./run-steps-shared";
import { stepRefOf } from "./ticket-ref";
import { getTicketById, getTicketByNumber } from "./tickets";
import type { HdBusinessHours, HdRunStepState, HdStatus, HdTaskStepDefB, HdTicket, HdWorkflowStepB } from "./types";
import { outputText } from "./workflows";
import { assignText, stepPlaces } from "./workflow-steps-shared";

interface StepTicket {
  id: number;
  number: number;
  team_id: number | null;
  assignee_id: number | null;
  resolve_due: string | null;
  status: HdStatus;
  parked_until: string | null;
  deleted: boolean;
}

/** The request a ticket belongs to: its parent when it is a step's ticket, else itself. */
async function requestOf(t: HdTicket): Promise<HdTicket | undefined> {
  return t.parent_ticket_id && t.source === "workflow" ? getTicketById(t.parent_ticket_id) : t;
}

export async function getStepsView(user: { id: number; role: Role }, ticketNumber: number, now = new Date()): Promise<HdStepsView | null> {
  const t = await getTicketByNumber(ticketNumber);
  const request = t && (await requestOf(t));
  const run = request && (await getRunForTicket(request.id));
  if (!t || !request || !run) return null;
  const cur = cursorOf(run);
  const def = cur.definition;
  const all = await hq<Row>("SELECT * FROM hd_workflow_steps WHERE run_id = $1 ORDER BY id", [run.id]);
  const rows = new Map(all.map((r) => [r.step_key, r]));
  const ticketIds = all.flatMap((r) => (r.task_ticket_id ? [r.task_ticket_id] : []));
  const [tickets, approvals, earlier] = await Promise.all([
    hq<StepTicket>("SELECT id, number, team_id, assignee_id, resolve_due, status, parked_until, deleted_at IS NOT NULL AS deleted FROM hd_tickets WHERE id = ANY($1::int[])", [ticketIds]),
    hq<{ step_id: number; decision: string; decided_by_name: string; decided_at: string | null; note: string; approver_user_id: number | null }>(
      "SELECT step_id, decision, decided_by_name, decided_at, note, approver_user_id FROM hd_approvals WHERE run_id = $1 ORDER BY id",
      [run.id]
    ),
    // A retry's earlier tickets: their teams may read the request too.
    hq<StepTicket>("SELECT id, number, team_id, assignee_id, resolve_due, status, parked_until, false AS deleted FROM hd_tickets WHERE parent_ticket_id = $1 AND source = 'workflow' AND deleted_at IS NULL LIMIT 200", [request.id]),
  ]);
  const ticketOf = (r: Row | undefined) => (r?.task_ticket_id ? tickets.find((x) => x.id === r.task_ticket_id) : undefined);

  const works = await workReach(user);
  const worksRequest = works(request);
  const placeOf = (r: Row) => ticketOf(r) ?? { team_id: r.team_id ?? null, assignee_id: r.assignee_id ?? null };
  const worksStep = (r: Row | undefined) => Boolean(r && r.kind === "task" && works(placeOf(r)));
  if (!worksRequest && !all.some(worksStep) && !earlier.some(works)) return null;

  const live = LIVE_STATES.includes(run.state);
  const places = stepPlaces(def.steps);
  const plan = run.plan ?? {};
  const mine = all.filter((r) => r.kind === "task" && (worksRequest || worksStep(r)));
  const lists = await checklistsOfSteps(mine.filter((r) => !r.task_ticket_id).map((r) => r.id));
  for (const r of mine) {
    const own = ticketOf(r);
    if (own && !own.deleted) lists.set(r.id, await ticketChecklists(own.id));
  }

  // Names, in one read each.
  const people = new Set<number>();
  const teams = new Set<number>();
  const add = (set: Set<number>, id: number | null | undefined) => id && set.add(id);
  add(people, request.assignee_id);
  for (const r of all) {
    add(people, placeOf(r).assignee_id);
    add(people, r.result?.solved_by_id as number | null);
    add(teams, placeOf(r).team_id);
  }
  const tasks = def.steps.flatMap((s) => (s.kind === "task" ? [s] : s.kind === "parallel" ? s.steps : []));
  for (const s of tasks) {
    add(teams, s.team_id);
    add(teams, plan[s.key]?.team_id);
    add(people, plan[s.key]?.assignee_id);
    if (s.assign?.kind === "user") add(people, s.assign.user_id);
  }
  for (const a of approvals) add(people, a.approver_user_id);
  const userNames = new Map((await hq<{ id: number; name: string }>("SELECT id, coalesce(nullif(name, ''), username) AS name FROM users WHERE id = ANY($1::int[])", [[...people]])).map((u) => [u.id, u.name]));
  const teamNames = new Map((await hq<{ id: number; name: string }>("SELECT id, name FROM hd_teams WHERE id = ANY($1::int[])", [[...teams]])).map((x) => [x.id, x.name]));

  const settings = await getAppSettings();
  const wsZone = settings.workspace_timezone ?? settings.timezone;
  const year = (d: Date, zone: string) => new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  const thisYear = year(now, wsZone).slice(0, 4);
  /** "Jan 13"; with the year only when it is another one. */
  const day = (d: Date | string | null | undefined, zone = wsZone) => {
    if (!d) return "";
    const ymd = year(new Date(d), zone);
    return ymd.startsWith(thisYear) ? formatDayShort(ymd, settings) : formatDay(ymd, settings);
  };
  const hours = new Map<number | null, HdBusinessHours>();
  const hoursOf = async (id: number | null) => {
    if (!hours.has(id)) hours.set(id, await hoursForTeam(id));
    return hours.get(id)!;
  };
  const rtTeam = (await hq<{ team_id: number | null }>("SELECT team_id FROM hd_request_types WHERE id = $1", [request.request_type_id ?? 0]))[0]?.team_id ?? request.team_id ?? null;

  /** The day a step to come is due, when it hangs on a date that is known now. */
  const dueAhead = async (s: HdTaskStepDefB, teamId: number | null): Promise<{ at: Date | null; text: string }> => {
    const set = plan[s.key]?.due;
    if (set) return { at: new Date(`${set}T17:00:00Z`), text: day(`${set}T12:00:00Z`, "UTC") };
    if (!s.due || !("field" in s.due)) return { at: null, text: "" };
    const business = countMode(s) === "business" ? await hoursOf(s.count_team_id ?? teamId ?? rtTeam) : null;
    const at = countedTaskDue(s.due, request.form_answers ?? {}, now, business ? "business" : "calendar", business);
    return { at, text: day(at, business?.timezone ?? "UTC") };
  };

  const blank = (s: { key: string; kind: HdStepLine["kind"]; title: string }, group: { key: string; title: string; stage: string | null } | null, stage: string | null): HdStepLine => {
    const r = rows.get(s.key);
    const n = places.get(s.key)?.n ?? 0;
    const state: HdRunStepState = r?.state ?? (live ? "pending" : "skipped");
    return {
      id: r?.id ?? null,
      key: s.key,
      n,
      ref: stepRefOf(request, n),
      kind: s.kind,
      title: s.title || s.key,
      stage,
      group: group?.key ?? null,
      group_title: group?.title ?? "",
      state,
      where: null,
      ticket_number: null,
      can_open: false,
      team_id: null,
      team_name: null,
      assignee_id: null,
      assignee_name: null,
      who: "",
      due_at: null,
      due: "",
      late: false,
      late_start: false,
      done: state === "done" || state === "declined" ? day(r?.finished_at) : "",
      done_by: "",
      description: "",
      note: "",
      handoff: [],
      outputs: [],
      on_cant_do: "stop",
      reason: r?.state === "skipped" ? String(r.result?.skip_reason ?? "") : "",
      detail: "",
      checklists: [],
      queued: false,
      planned: Boolean(plan[s.key]) && !r,
      added: false,
      ahead: r?.state === "skipped" && r.result?.ahead === true && indexOf(def.steps, s.key) >= cur.index,
      can_send_back: false,
      can_skip: false,
      can_finish: false,
      can_assign: false,
    };
  };

  const taskLine = async (s: HdTaskStepDefB, group: { key: string; title: string; stage: string | null } | null, stage: string | null): Promise<HdStepLine> => {
    const r = rows.get(s.key);
    const out = blank({ key: s.key, kind: "task", title: s.title }, group, stage);
    out.added = s.n !== undefined;
    out.outputs = s.outputs ?? [];
    out.on_cant_do = s.on_cant_do === "continue" ? "continue" : "stop";
    if (!r) {
      const p = plan[s.key] ?? {};
      // A step that sorts itself by an answer has no team to name before its turn.
      out.where = s.where === "line" ? "line" : "ticket";
      out.team_id = p.team_id ?? (s.route ? null : s.team_id);
      out.team_name = out.team_id ? (teamNames.get(out.team_id) ?? null) : null;
      const named = p.assignee_id ?? (p.team_id ? null : s.assign?.kind === "user" ? s.assign.user_id : s.assign?.kind === "request_owner" ? request.assignee_id : null);
      out.assignee_id = named ?? null;
      out.assignee_name = named ? (userNames.get(named) ?? null) : null;
      if (!out.assignee_name) {
        const text = p.team_id ? "" : assignText(s.assign, { user: (id) => userNames.get(id), step: (k) => tasks.find((x) => x.key === k)?.title });
        out.who = text ? text.charAt(0).toUpperCase() + text.slice(1) : s.route && !p.team_id ? "Sorted by an answer" : "";
      }
      if (out.state === "pending") {
        const due = await dueAhead(s, out.team_id);
        out.due_at = due.at?.toISOString() ?? null;
        out.due = due.text;
        out.can_assign = worksRequest && live;
        out.can_skip = worksRequest && live;
      }
      return out;
    }
    const own = ticketOf(r);
    const at = placeOf(r);
    const line = Boolean(r.is_line && !r.task_ticket_id);
    const finished = r.state === "done" || r.state === "skipped";
    const can = worksRequest || worksStep(r);
    out.where = line ? "line" : "ticket";
    out.ticket_number = own && !own.deleted ? own.number : null;
    out.can_open = Boolean(own && !own.deleted && works(own));
    out.team_id = at.team_id;
    out.team_name = (at.team_id ? teamNames.get(at.team_id) : null) ?? (finished ? ((r.result?.team_name as string | null) ?? null) : null);
    const doer = (finished || r.state === "failed") && r.result?.solved_by ? { id: (r.result.solved_by_id as number | null) ?? null, name: String(r.result.solved_by) } : null;
    out.assignee_id = doer ? doer.id : at.assignee_id;
    out.assignee_name = doer ? doer.name : at.assignee_id ? (userNames.get(at.assignee_id) ?? null) : null;
    out.done_by = doer?.name ?? String(r.result?.skipped_by ?? "");
    const due = own ? own.resolve_due : (r.due_at ?? null);
    const zone = (r.result?.day_zone as string | undefined) ?? "UTC";
    out.due_at = due;
    out.due = day(due, zone);
    const open = r.state === "active" && !r.result?.outcome;
    out.late = Boolean(open && due && lateFrom(due, (r.result?.day_zone as string | undefined) ?? null, await hoursOf(at.team_id)) < now.getTime());
    out.late_start = r.result?.late_start === true && open;
    out.queued = Boolean(line && open && r.queued_since);
    if (open && own && !own.deleted) {
      if (own.status === "pending") out.detail = `Waiting for ${request.requester_name || "the requester"}`;
      else if (own.status === "on_hold") out.detail = own.parked_until ? `On hold until ${day(own.parked_until, (await hoursOf(at.team_id)).timezone)}` : "On hold";
    }
    out.note = can || finished || r.state === "failed" ? String(r.result?.note ?? "") : "";
    const values = (r.result?.outputs ?? {}) as Record<string, unknown>;
    out.handoff = (s.outputs ?? []).filter((d) => values[d.key] !== undefined && values[d.key] !== null && values[d.key] !== "").map((d) => ({ key: d.key, label: d.label, value: outputText(d, values[d.key]) }));
    if (r.result?.handoff_note) out.handoff.push({ key: "_note", label: "Note", value: String(r.result.handoff_note) });
    if (open && r.result?.who_why) out.reason = String(r.result.who_why);
    if (can) {
      out.description = line ? String(r.result?.description ?? "") : (s.description ?? "");
      out.checklists = lists.get(r.id) ?? [];
    }
    out.can_finish = can && open && live;
    out.can_assign = can && open && live;
    out.can_skip = worksRequest && live && (open || r.state === "failed");
    out.can_send_back = live && finished && r.state === "done" && (worksRequest || (line && worksStep(r)));
    return out;
  };

  const steps: HdStepLine[] = [];
  for (const s of def.steps) {
    const stage = s.stage ?? null;
    if (s.kind === "parallel") {
      const group = { key: s.key, title: s.title || "At the same time", stage };
      const gone = rows.get(s.key)?.state === "skipped";
      for (const x of s.steps) {
        const l = await taskLine(x, group, stage);
        if (gone && !rows.get(x.key)) Object.assign(l, { state: "skipped", reason: String(rows.get(s.key)!.result?.skip_reason ?? ""), can_skip: false, can_assign: false });
        steps.push(l);
      }
      continue;
    }
    if (s.kind === "task") {
      steps.push(await taskLine(s, null, stage));
      continue;
    }
    const r = rows.get(s.key);
    const l = blank(s, null, stage);
    if (s.kind === "approval") {
      const a = r ? approvals.find((x) => x.step_id === r.id && (x.decision === "approved" || x.decision === "declined")) : undefined;
      const asked = r ? approvals.filter((x) => x.step_id === r.id && x.decision === "pending") : [];
      const one = asked.length === 1 ? asked[0].approver_user_id : null;
      l.assignee_id = one;
      l.assignee_name = a ? a.decided_by_name : one ? (userNames.get(one) ?? null) : null;
      l.who = l.assignee_name ? "" : r ? String(r.result?.approver_label ?? "Approval") : "Approval";
      const from = l.assignee_name || String(r?.result?.approver_label ?? "");
      l.detail = a ? (a.decision === "approved" ? "Approved" : "Declined") : r?.state === "active" ? `Waiting for approval${from ? ` from ${from}` : ""}` : "";
      l.note = a?.note ?? "";
      l.done_by = a?.decided_by_name ?? "";
      if (a?.decided_at) l.done = day(a.decided_at);
      l.can_send_back = live && worksRequest && r?.state === "done";
    } else if (s.kind === "wait") {
      l.who = "Wait";
      const business = !r && countMode(s) === "business" ? await hoursOf(s.count_team_id ?? rtTeam) : null;
      const until = r ? r.wait_until : "field" in s.until ? countedWaitUntil(s.until, request.form_answers ?? {}, now, business ? "business" : "calendar", business) : null;
      const known = until && (r || ("field" in s.until && Boolean((request.form_answers ?? {})[s.until.field])));
      l.due_at = known ? new Date(until).toISOString() : null;
      l.due = known ? day(until, r ? ((r.result?.day_zone as string | undefined) ?? "UTC") : (business?.timezone ?? "UTC")) : "";
      if (r?.state === "active" && l.due) l.detail = `Waiting until ${l.due}`;
      l.can_skip = worksRequest && live && (!r || r.state === "active");
    } else if (s.kind === "notify") {
      l.who = "Message";
      l.can_skip = worksRequest && live && !r;
    } else l.who = "Finish";
    steps.push(l);
  }

  // What a step to come waits for: the one before it, or every step of a group before it.
  let before = "";
  for (const s of def.steps) {
    const own = steps.filter((x) => x.key === s.key || x.group === s.key);
    for (const x of own) if (x.state === "pending" && before) x.detail = before;
    const left = own.filter((x) => x.state !== "done" && x.state !== "skipped");
    if (!left.length) continue;
    if (s.kind === "wait" && left[0].due) before = `Waits until ${left[0].due}`;
    else if (left.length > 2) before = `Waits for ${left.length} steps of "${left[0].group_title}"`;
    else before = `Waits for ${s.kind === "approval" ? "the approval " : ""}${left.map((x) => `"${x.title}"`).join(" and ")}`;
  }

  const finished = new Set(steps.filter((s) => s.state === "done" || s.state === "skipped").map((s) => s.key));
  const next = live ? (steps.find((s) => s.state === "failed") ?? steps.find((s) => s.state === "active") ?? steps.find((s) => s.state === "pending")) : undefined;
  const here = t.id === request.id ? null : (all.find((r) => r.task_ticket_id === t.id)?.step_key ?? null);
  return {
    run_id: run.id,
    state: run.state,
    workflow_title: cur.workflow_title,
    request: { number: request.number, subject: request.subject },
    here,
    done: finished.size,
    of: steps.length,
    next: next?.title ?? null,
    stages: stageCounts(def.stages, def.steps as Parameters<typeof stageCounts>[1], finished).filter((g) => g.of > 0),
    steps,
    blocked: run.state === "blocked" && cur.blocked ? { key: cur.blocked.step_key, title: cur.blocked.title, note: cur.blocked.note } : null,
    can_change: worksRequest && live,
    works_request: worksRequest,
  };
}

function indexOf(steps: readonly HdWorkflowStepB[], key: string): number {
  return steps.findIndex((s) => s.key === key || (s.kind === "parallel" && s.steps.some((t) => t.key === key)));
}
