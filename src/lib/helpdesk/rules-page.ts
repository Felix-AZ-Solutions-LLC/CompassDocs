// Desk settings → Rules (1.44.0): the assignment rules and the automations as
// one list, in the order they run. They stay two engines with a store, an
// order and permissions each (lib/helpdesk/assignment, automations); this
// reads both and says the same things about both.
//
// Who sees what, checked here and in every route:
//   automations.manage     every assignment rule, and the automations of their
//                          desk departments; may change them (automations:
//                          lib/helpdesk/desk-departments mayManageDept)
//   departments.manage     the automations of their departments, as before; of
//                          the assignment rules, those that touch their teams,
//                          to read
//   agents.manage_team     (a team lead) what touches the teams they lead, to
//                          read: no other rule's name or words
// Nobody's list names a ticket they can't open.
// Server-only.

import "server-only";
import { NextResponse } from "next/server";
import type { SessionUser } from "../types";
import { hq, hqOne } from "./db-core";
import { canWorkTicket } from "./access";
import { automationRuns, automationsInWords, getAutomation, listAutomations } from "./automations";
import { getRule, listRules } from "./assignment/store";
import { assignmentRulesInWords } from "./assignment/words";
import type { HdAssignmentRule } from "./assignment/shared";
import { deskDepartmentAccess, mayManageDept, maySeeDept, type DeskDepartmentAccess } from "./desk-departments";
import { DISAGREE_WORDS, assignmentRuleView, automationView, disagreements, type Disagreement, type DisagreeField, type RuleView } from "./rule-disagree";
import { hdAnyCapGate, hdCan } from "./roles";
import { movesPickedTeam } from "./rule-checks";
import { parseRuleKey, type RuleDisagreement, type RuleRow, type RuleRun, type RuleRuns, type RuleRunsAnswer, type RulesAnswer, type TicketWhy } from "./rules-page-shared";
import { HD_PRIORITY_LABEL, HD_STATUS_LABEL, type HdAutomation } from "./types";

export interface RulesViewer {
  user: SessionUser;
  access: DeskDepartmentAccess;
  /** automations.manage: the assignment rules too. */
  all: boolean;
  /** Otherwise: the teams whose rules they may read, and the automations they manage. */
  teams: Set<number>;
}

export async function rulesViewer(user: SessionUser): Promise<RulesViewer | null> {
  const [all, dept, lead] = await Promise.all([hdCan(user, "automations.manage"), hdCan(user, "departments.manage"), hdCan(user, "agents.manage_team")]);
  if (!all && !dept && !lead) return null;
  const teams = new Set<number>();
  if (!all) {
    for (const t of await hq<{ id: number; desk_department_id: number | null }>("SELECT id, desk_department_id FROM hd_teams")) {
      if (lead && (await hdCan(user, "agents.manage_team", { teamId: t.id }))) teams.add(t.id);
    }
  }
  const access = await deskDepartmentAccess(user, "automations");
  if (!all && dept && access.manage !== "all" && access.manage.length) {
    for (const t of await hq<{ id: number }>("SELECT id FROM hd_teams WHERE desk_department_id = ANY($1::int[])", [access.manage])) teams.add(t.id);
  }
  return { user, access, all, teams };
}

/** The gate of the Rules page's own reads. */
export async function rulesGate(): Promise<RulesViewer | NextResponse> {
  const user = await hdAnyCapGate(["automations.manage", "departments.manage", "agents.manage_team"]);
  if (user instanceof NextResponse) return user;
  return (await rulesViewer(user))!;
}

/** Can this rule run on a ticket of one of these teams, or move one to them? */
function touches(view: RuleView, teams: Set<number>): boolean {
  if (view.sets.team && teams.has(Number(view.sets.team))) return true;
  const only = view.lists?.get("team");
  return !only || [...only].some((id) => teams.has(Number(id)));
}

const mayChange = (v: RulesViewer, a: Pick<HdAutomation, "desk_department_id">) => (v.all || v.access.departmentManager) && mayManageDept(v.access, a.desk_department_id);
const seesAutomation = (v: RulesViewer, a: HdAutomation) => maySeeDept(v.access, a.desk_department_id) && (v.all || v.access.departmentManager || touches(automationView(a), v.teams));
const seesAssignment = (v: RulesViewer, r: HdAssignmentRule) => v.all || touches(assignmentRuleView(r), v.teams);

/** A rule this person may open, by its key. */
export async function ruleFor(v: RulesViewer, key: string): Promise<{ key: string; name: string } | null> {
  const k = parseRuleKey(key);
  if (!k) return null;
  if (k.kind === "automation") {
    const a = await getAutomation(k.id);
    return a && seesAutomation(v, a) ? { key, name: a.name } : null;
  }
  const r = await getRule(k.id);
  return r && seesAssignment(v, r) ? { key, name: r.name } : null;
}

// --- When each last ran -------------------------------------------------------------------

async function assignmentRuns(ids: number[]): Promise<Map<number, RuleRuns>> {
  const out = new Map<number, RuleRuns>();
  if (!ids.length) return out;
  const rows = await hq<{ id: number; week: number; couldnt_week: number; last_at: string | null; last_ticket: number | null; c_at: string | null; c_ticket: number | null; c_reason: string | null }>(
    `SELECT a.id, n.week, n.couldnt_week, COALESCE(l.ran_at, g.at) AS last_at, l.number AS last_ticket, c.ran_at AS c_at, c.number AS c_ticket, c.reason AS c_reason
       FROM hd_assignment_rules a
       LEFT JOIN LATERAL (SELECT count(*)::int AS week, count(DISTINCT ticket_id) FILTER (WHERE reason <> '')::int AS couldnt_week
                            FROM hd_assignment_rule_runs r WHERE r.rule_id = a.id AND r.ran_at > now() - interval '7 days') n ON true
       LEFT JOIN LATERAL (SELECT r.ran_at, t.number FROM hd_assignment_rule_runs r LEFT JOIN hd_tickets t ON t.id = r.ticket_id AND t.deleted_at IS NULL
                           WHERE r.rule_id = a.id ORDER BY r.ran_at DESC, r.id DESC LIMIT 1) l ON true
       LEFT JOIN LATERAL (SELECT max(at) AS at FROM hd_assignment_log g WHERE g.rule_id = a.id) g ON true
       LEFT JOIN LATERAL (SELECT r.ran_at, r.reason, t.number FROM hd_assignment_rule_runs r LEFT JOIN hd_tickets t ON t.id = r.ticket_id AND t.deleted_at IS NULL
                           WHERE r.rule_id = a.id AND r.reason <> '' AND r.ran_at > now() - interval '7 days' ORDER BY r.ran_at DESC, r.id DESC LIMIT 1) c ON true
      WHERE a.id = ANY($1::int[])`,
    [ids]
  );
  for (const r of rows) {
    out.set(r.id, { week: r.week, last_at: r.last_at, last_ticket: r.last_ticket, couldnt_week: r.couldnt_week, couldnt: r.c_at ? { at: r.c_at, ticket: r.c_ticket, reason: r.c_reason ?? "" } : null });
  }
  return out;
}

const NEVER: RuleRuns = { week: 0, last_at: null, last_ticket: null, couldnt_week: 0, couldnt: null };

/** The ticket numbers among these this person may open, each with its step's number ("" when it is no step). */
async function openable(user: SessionUser, numbers: (number | null | undefined)[]): Promise<Map<number, string>> {
  const ask = [...new Set(numbers.filter((n): n is number => typeof n === "number"))];
  const ok = new Map<number, string>();
  if (!ask.length) return ok;
  for (const t of await hq<{ id: number; number: number; step_ref: string; requester_id: number | null; team_id: number | null; assignee_id: number | null }>("SELECT id, number, step_ref, requester_id, team_id, assignee_id FROM hd_tickets WHERE number = ANY($1::int[]) AND deleted_at IS NULL", [ask])) {
    if (await canWorkTicket(user, t)) ok.set(t.number, t.step_ref);
  }
  return ok;
}

const only = (r: RuleRuns, ok: Map<number, string>): RuleRuns => ({
  ...r,
  last_ticket: r.last_ticket !== null && ok.has(r.last_ticket) ? r.last_ticket : null,
  last_ref: (r.last_ticket !== null && ok.get(r.last_ticket)) || undefined,
  couldnt: r.couldnt && { ...r.couldnt, ticket: r.couldnt.ticket !== null && ok.has(r.couldnt.ticket) ? r.couldnt.ticket : null, ref: (r.couldnt.ticket !== null && ok.get(r.couldnt.ticket)) || undefined },
});

// --- Two that disagree --------------------------------------------------------------------

const GIVE_WORDS: Record<string, string> = {
  team: "someone in the team",
  round_robin: "the next person in turn",
  load_balanced: "the least busy person",
  on_call: "who is on call",
  skills: "someone with the right skills",
  nobody: "nobody",
};

async function valueNames(found: Disagreement[]): Promise<(field: DisagreeField, value: string) => string> {
  const of = (f: DisagreeField) => [...new Set(found.filter((d) => d.field === f).flatMap((d) => [d.first.value, d.then.value]).filter((x) => /^\d+$/.test(x)).map(Number))];
  const teams = new Map((of("team").length ? await hq<{ id: number; name: string }>("SELECT id, name FROM hd_teams WHERE id = ANY($1::int[])", [of("team")]) : []).map((t) => [String(t.id), t.name]));
  const ids = [...of("owner"), ...of("requester")];
  const people = new Map((ids.length ? await hq<{ id: number; name: string }>("SELECT id, COALESCE(NULLIF(name, ''), username) AS name FROM users WHERE id = ANY($1::int[])", [ids]) : []).map((t) => [String(t.id), t.name]));
  return (field, v) => {
    if (field === "team") return teams.get(v) ?? "a deleted team";
    if (field === "owner") return v.startsWith("give:") ? (GIVE_WORDS[v.slice(5)] ?? "someone") : (people.get(v) ?? "someone");
    if (field === "requester") return people.get(v) ?? (v === "from the message" ? "the address in the message" : v);
    if (field === "priority") return HD_PRIORITY_LABEL[v as keyof typeof HD_PRIORITY_LABEL] ?? v;
    if (field === "status") return HD_STATUS_LABEL[v as keyof typeof HD_STATUS_LABEL] ?? v;
    return v;
  };
}

/** What rule `key` is told about each pair it is in; the other rule is named only when `sees` says so. */
function told(key: string, found: Disagreement[], name: (field: DisagreeField, value: string) => string, sees: (key: string) => boolean): RuleDisagreement[] {
  const out: RuleDisagreement[] = [];
  for (const d of found) {
    const first = d.first.key === key;
    if (!first && d.then.key !== key) continue;
    const other = first ? d.then : d.first;
    if (!sees(other.key)) continue;
    const what = DISAGREE_WORDS[d.field];
    const text = first
      ? `On a ticket that meets both, this rule sets ${what} to ${name(d.field, d.first.value)}, then “${other.name}” changes it to ${name(d.field, d.then.value)}.`
      : `On a ticket that meets both, “${other.name}” sets ${what} to ${name(d.field, d.first.value)}, then this rule changes it to ${name(d.field, d.then.value)}.`;
    out.push({ field: d.field, text, other: { key: other.key, name: other.name } });
  }
  return out;
}

/** Every rule that is on, in the order they run. */
async function runningViews(rules?: HdAssignmentRule[], autos?: HdAutomation[]): Promise<RuleView[]> {
  const [r, a] = [rules ?? (await listRules()), autos ?? (await listAutomations())];
  return [...r.filter((x) => x.enabled).map(assignmentRuleView), ...a.filter((x) => x.active === 1 && x.published !== false).map(automationView)];
}

/** A rule being written, against the ones that are on (it takes its own stored copy's place, or the end of its kind's order). */
export async function draftDisagreements(v: RulesViewer, draft: RuleView): Promise<RuleDisagreement[]> {
  const [rules, autos] = await Promise.all([listRules(), listAutomations()]);
  const views = [...rules.map((r) => ({ on: !!r.enabled, view: assignmentRuleView(r) })), ...autos.map((a) => ({ on: a.active === 1 && a.published !== false, view: automationView(a) }))];
  const at = views.findIndex((x) => x.view.key === draft.key);
  if (at >= 0) views[at] = { on: true, view: draft };
  else if (draft.key[0] === "r") views.splice(rules.length, 0, { on: true, view: draft });
  else views.push({ on: true, view: draft });
  const found = disagreements(views.filter((x) => x.on).map((x) => x.view), draft.key);
  const seen = new Set([...rules.filter((r) => seesAssignment(v, r)).map((r) => `r${r.id}`), ...autos.filter((a) => seesAutomation(v, a)).map((a) => `a${a.id}`)]);
  return told(draft.key, found, await valueNames(found), (k) => seen.has(k));
}

// --- The list -----------------------------------------------------------------------------

export async function rulesFor(v: RulesViewer): Promise<RulesAnswer> {
  const [allRules, allAutos] = await Promise.all([listRules(), listAutomations()]);
  const rules = allRules.filter((r) => seesAssignment(v, r));
  const autos = allAutos.filter((a) => seesAutomation(v, a));
  const [rWords, aWords, rRuns, aRuns, views] = await Promise.all([
    assignmentRulesInWords(rules),
    automationsInWords(autos),
    assignmentRuns(rules.map((r) => r.id)),
    automationRuns(autos.map((a) => a.id)),
    runningViews(allRules, allAutos),
  ]);
  const found = disagreements(views);
  const name = await valueNames(found);
  const seen = new Set([...rules.map((r) => `r${r.id}`), ...autos.map((a) => `a${a.id}`)]);
  const ok = await openable(v.user, [...rRuns.values(), ...aRuns.values()].flatMap((r) => [r.last_ticket, r.couldnt?.ticket]));
  const disagree = (key: string) => told(key, found, name, (k) => seen.has(k));
  const out: RuleRow[] = rules.map((r, i) => {
    const w = rWords[i];
    return {
      key: `r${r.id}`,
      kind: "assignment",
      id: r.id,
      name: r.name,
      event: "ticket_created",
      on: !!r.enabled,
      published: true,
      has_draft: false,
      desk_department_id: null,
      words: { when: w.when, if: w.conds.length ? (w.any && w.conds.length > 1 ? [w.conds.map((c) => c.text).join(", or ")] : w.conds.map((c) => c.text)) : ["any ticket"], then: w.then },
      can_edit: v.all,
      runs: only(rRuns.get(r.id) ?? NEVER, ok),
      disagree: disagree(`r${r.id}`),
      moves_picked_team: false,
    };
  });
  autos.forEach((a, i) =>
    out.push({
      key: `a${a.id}`,
      kind: "automation",
      id: a.id,
      name: a.name,
      event: a.event,
      on: a.active === 1,
      published: a.published !== false,
      has_draft: !!a.draft,
      desk_department_id: a.desk_department_id ?? null,
      words: aWords[i],
      can_edit: mayChange(v, a),
      runs: only(aRuns.get(a.id) ?? NEVER, ok),
      disagree: disagree(`a${a.id}`),
      moves_picked_team: movesPickedTeam(a),
    })
  );
  const also = await hqOne<{ workflows: number; checklists: number }>(
    `SELECT (SELECT count(*)::int FROM hd_request_types WHERE active = 1 AND workflow_id IS NOT NULL) AS workflows,
            (SELECT count(*)::int FROM hd_checklist_templates WHERE cardinality(request_type_ids) > 0) AS checklists`
  ).catch(() => undefined);
  return {
    rules: out,
    may: { assignment: v.all, automation: (v.all || v.access.departmentManager) && (v.access.manage === "all" || v.access.manage.length > 0), teams_only: !v.all && !v.access.departmentManager },
    also: also ?? { workflows: 0, checklists: 0 },
  };
}

// --- One rule's history -------------------------------------------------------------------

const HISTORY = 50;

export async function ruleRunsFor(v: RulesViewer, key: string): Promise<RuleRunsAnswer | null> {
  const rule = await ruleFor(v, key);
  const k = parseRuleKey(key);
  if (!rule || !k) return null;
  const [table, col] = k.kind === "automation" ? ["hd_automation_runs", "automation_id"] : ["hd_assignment_rule_runs", "rule_id"];
  const rows = await hq<{ at: string; acted: number; reason: string; why: RuleRun["why"]; id: number; number: number; step_ref: string; subject: string; requester_id: number | null; team_id: number | null; assignee_id: number | null }>(
    `SELECT r.ran_at AS at, r.acted, r.reason, r.why, t.id, t.number, t.step_ref, t.subject, t.requester_id, t.team_id, t.assignee_id
       FROM ${table} r JOIN hd_tickets t ON t.id = r.ticket_id AND t.deleted_at IS NULL WHERE r.${col} = $1 ORDER BY r.ran_at DESC, r.id DESC LIMIT ${HISTORY}`,
    [k.id]
  );
  const sums = (k.kind === "automation" ? await automationRuns([k.id]) : await assignmentRuns([k.id])).get(k.id) ?? NEVER;
  const ok = await openable(v.user, [sums.last_ticket, sums.couldnt?.ticket]);
  const runs: RuleRun[] = [];
  let hidden = 0;
  for (const r of rows) {
    if (!(await canWorkTicket(v.user, r))) hidden++;
    else runs.push({ at: new Date(r.at).toISOString(), acted: r.acted === 1, reason: r.reason, why: r.why ?? null, ticket: { number: r.number, step_ref: r.step_ref, subject: r.subject } });
  }
  return { rule, ...only(sums, ok), runs, hidden };
}

// --- "Why did this happen?" on a ticket ---------------------------------------------------

/** The rules that ran on this ticket (30 days). The caller has checked that the person works the ticket. */
export async function ticketWhy(user: SessionUser, ticketId: number): Promise<TicketWhy[]> {
  type Row = { at: string; rid: number; name: string; acted: number; reason: string; why: RuleRun["why"] };
  const [autos, assigned] = await Promise.all([
    hq<Row>("SELECT r.ran_at AS at, a.id AS rid, a.name, r.acted, r.reason, r.why FROM hd_automation_runs r JOIN hd_automations a ON a.id = r.automation_id WHERE r.ticket_id = $1 ORDER BY r.ran_at DESC LIMIT 200", [ticketId]),
    hq<Row>("SELECT r.ran_at AS at, a.id AS rid, a.name, r.acted, r.reason, r.why FROM hd_assignment_rule_runs r JOIN hd_assignment_rules a ON a.id = r.rule_id WHERE r.ticket_id = $1 ORDER BY r.ran_at DESC LIMIT 200", [ticketId]),
  ]);
  const v = await rulesViewer(user);
  const may = new Map<string, boolean>();
  const mayOpen = async (key: string) => {
    if (!may.has(key)) may.set(key, !!v && !!(await ruleFor(v, key)));
    return may.get(key)!;
  };
  const out: TicketWhy[] = [];
  for (const [kind, letter, rows] of [["automation", "a", autos], ["assignment", "r", assigned]] as const) {
    for (const r of rows) {
      const key = `${letter}${r.rid}`;
      out.push({
        at: new Date(r.at).toISOString(),
        kind,
        rule: r.why?.rule ?? r.name,
        now: r.name,
        key: (await mayOpen(key)) ? key : null,
        acted: r.acted === 1,
        reason: r.reason,
        when: r.why?.when ?? "",
        if: r.why?.if ?? [],
        then: r.why?.then ?? [],
      });
    }
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}
