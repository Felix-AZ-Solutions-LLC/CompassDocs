// "Try it" on an automation, before it is switched on (1.29.14): which of the
// newest tickets this person may work would match, asked of the engine's own
// matching (lib/helpdesk/automations matchTarget, automationMatches). It only
// reads: no action is applied, nothing is sent, noted or audited, and the
// rule isn't saved.
//
// Only tickets the event could have happened to are read: the rule's desk
// department's (runAutomations' own rule), for an SLA event those that had
// it, for a requester's message those with one, for a quiet rule those that
// are quiet for that long now. Bounded by RULE_TRY.
//
// 1.44.0: with the rule's actions, what it would change on each ("IT Support
// → HR"; the engine's own effectivePatch); and one ticket by its number, each
// condition answered on its own.

import type { SessionUser } from "../types";
import { hq, hqOne } from "./db-core";
import { agentTeamIds, canWorkTicket } from "./access";
import { automationMatches, conditionsInWords, effectivePatch, matchTarget, ruleFacts, triggeringMessage } from "./automations";
import { hoursForTeam } from "./calendars";
import { defaultDeskDepartmentId } from "./desk-departments";
import { QUIET_MAY_SQL, QUIET_SINCE_SQL, quietCut, quietDue } from "./quiet-rules";
import { RULE_TRY, type RuleTry } from "./automation-try-shared";
import { HD_PRIORITY_LABEL, HD_STATUS_LABEL, type HdAutomationActions, type HdAutomationConditions, type HdAutomationEvent, type HdTicketRow } from "./types";

const HAPPENED: Partial<Record<HdAutomationEvent, string>> = {
  sla_nearing: "AND t.sla_warned_at IS NOT NULL",
  sla_breached: "AND (t.first_reply_breached_at IS NOT NULL OR t.resolve_breached_at IS NOT NULL)",
};

export interface TriedRule {
  event: HdAutomationEvent;
  conditions: HdAutomationConditions;
  desk_department_id: number | null;
  actions?: HdAutomationActions;
}

type Names = { team: (id: number | null) => string; person: (id: number | null) => string };

export async function tryNames(): Promise<Names> {
  const teams = new Map((await hq<{ id: number; name: string }>("SELECT id, name FROM hd_teams")).map((t) => [t.id, t.name]));
  const people = new Map(
    (await hq<{ id: number; name: string }>("SELECT DISTINCT u.id, COALESCE(NULLIF(u.name, ''), u.username) AS name FROM users u WHERE u.id IN (SELECT user_id FROM hd_team_members UNION SELECT user_id FROM hd_agent_roles)")).map((p) => [p.id, p.name])
  );
  return { team: (id) => (id === null ? "No team" : (teams.get(id) ?? "a deleted team")), person: (id) => (id === null ? "nobody" : (people.get(id) ?? "someone")) };
}

const GIVES: Record<string, string> = { team: "someone in the team", round_robin: "the next person in turn", load_balanced: "the least busy person", on_call: "who is on call" };

/** What the rule would change on this ticket, in a few words each. What it reads from the message is only named. */
export function wouldChange(a: HdAutomationActions, t: HdTicketRow, names: Names): string[] {
  const p = effectivePatch(a, t);
  const out: string[] = [];
  if (p.team_id !== undefined) out.push(`${names.team(t.team_id)} → ${names.team(p.team_id ?? null)}`);
  if (p.assignee_id !== undefined) out.push(`owner: ${names.person(p.assignee_id ?? null)}`);
  if (a.give) out.push(`owner: ${GIVES[a.give]}`);
  if (p.priority !== undefined) out.push(`${HD_PRIORITY_LABEL[t.priority]} → ${HD_PRIORITY_LABEL[p.priority]}`);
  if (p.status !== undefined) out.push(`${HD_STATUS_LABEL[t.status]} → ${HD_STATUS_LABEL[p.status]}`);
  if (p.category !== undefined) out.push(`category: ${p.subcategory ? `${p.category} › ${p.subcategory}` : p.category}`);
  if (p.tags !== undefined) out.push(`tags: ${p.tags.filter((x) => !t.tags.includes(x)).join(", ")}`);
  if (a.requester_set || a.requester_from_message) out.push("the requester");
  if (a.copy_values?.length) out.push("values from the message");
  if (a.internal_note) out.push("a note");
  if (a.checklist_ids?.length) out.push(a.checklist_ids.length === 1 ? "a checklist" : `${a.checklist_ids.length} checklists`);
  if (a.macro_id) out.push("a reply to the requester");
  if (a.notify) out.push(`tells ${a.notify === "assignee" ? "the owner" : a.notify === "team" ? "the team" : names.person(a.notify.user_id)}`);
  if (a.stop) out.push("the rules below are skipped");
  return out;
}

async function read(rule: TriedRule, t: HdTicketRow) {
  const message = await triggeringMessage(rule.event, t);
  if (rule.event === "requester_message" && !message.sender) return null;
  const target = await matchTarget(rule.event, t, message);
  if (rule.conditions.more?.length) target.facts = await ruleFacts(t.id);
  return target;
}

export async function tryRule(user: SessionUser, rule: TriedRule): Promise<RuleTry> {
  const teams = await agentTeamIds(user);
  const params: unknown[] = [RULE_TRY.tickets];
  let scope = "";
  if (teams !== "all") {
    params.push(teams, user.id);
    scope = "AND (t.team_id = ANY($2::int[]) OR t.assignee_id = $3)";
  }
  if (rule.desk_department_id !== null) {
    params.push(rule.desk_department_id, await defaultDeskDepartmentId());
    scope += ` AND COALESCE((SELECT tm.desk_department_id FROM hd_teams tm WHERE tm.id = t.team_id), $${params.length}) = $${params.length - 1}`;
  }
  const quiet = rule.event === "ticket_quiet" ? rule.conditions.quiet : undefined;
  const now = new Date();
  let since = "NULL::timestamptz";
  if (quiet) {
    since = QUIET_SINCE_SQL[quiet.waiting_for];
    params.push(quietCut(quiet, now));
    scope += ` AND ${QUIET_MAY_SQL} AND ${since} <= $${params.length}::timestamptz`;
  }
  const rows = await hq<HdTicketRow & { quiet_since: string | null }>(
    `SELECT t.*, ${since} AS quiet_since FROM hd_tickets t WHERE t.deleted_at IS NULL AND t.merged_into IS NULL ${scope} ${HAPPENED[rule.event] ?? ""} ORDER BY t.id DESC LIMIT $1`,
    params
  );
  const out: RuleTry = { checked: 0, matched: 0, tickets: [] };
  const names = rule.actions ? await tryNames() : null;
  const until = Date.now() + RULE_TRY.ms;
  for (const t of rows) {
    if (Date.now() > until) break;
    if (quiet && t.quiet_since && quietDue(quiet, new Date(t.quiet_since), await hoursForTeam(t.team_id)) > now) continue;
    const target = await read(rule, t);
    if (!target) continue;
    out.checked++;
    if (!automationMatches(rule.conditions, target)) continue;
    out.matched++;
    if (out.tickets.length < RULE_TRY.shown) {
      out.tickets.push({
        number: t.number,
        step_ref: t.step_ref,
        subject: t.subject,
        status: t.status,
        created_at: new Date(t.created_at).toISOString(),
        requester: t.requester_name || t.requester_email,
        ...(names ? { would: wouldChange(rule.actions!, t, names) } : {}),
      });
    }
  }
  return out;
}

/** 1.44.0: the rule against one ticket, whatever its event. Null: no such ticket, or not theirs to work. */
export async function tryRuleOn(user: SessionUser, rule: TriedRule, number: number): Promise<RuleTry["one"] | null> {
  const t = await hqOne<HdTicketRow>("SELECT * FROM hd_tickets WHERE number = $1 AND deleted_at IS NULL", [number]);
  if (!t || !(await canWorkTicket(user, t))) return null;
  const target = await read(rule, t);
  const conditions = target ? await conditionsInWords({ event: rule.event, conditions: rule.conditions, actions: rule.actions ?? {} }, target) : [{ text: "the requester has written", holds: false }];
  let matches = !!target && automationMatches(rule.conditions, target);
  if (rule.desk_department_id !== null) {
    const { teamDeskDepartmentId } = await import("./desk-departments");
    const same = (await teamDeskDepartmentId(t.team_id)) === rule.desk_department_id;
    conditions.unshift({ text: "the ticket is in the rule's desk department", holds: same });
    matches &&= same;
  }
  const quiet = rule.event === "ticket_quiet" ? rule.conditions.quiet : undefined;
  if (quiet) {
    const s = await hqOne<{ since: string | null }>(`SELECT ${QUIET_SINCE_SQL[quiet.waiting_for]} AS since FROM hd_tickets t WHERE t.id = $1 AND ${QUIET_MAY_SQL}`, [t.id]);
    const long = !!s?.since && quietDue(quiet, new Date(s.since), await hoursForTeam(t.team_id)) <= new Date();
    conditions.unshift({ text: "the ticket is quiet for that long now", holds: long });
    matches &&= long;
  }
  return { number: t.number, step_ref: t.step_ref, subject: t.subject, matches, conditions, would: matches && rule.actions ? wouldChange(rule.actions, t, await tryNames()) : [] };
}
