// "Try it" on an assignment rule (1.44.0), as on an automation
// (lib/helpdesk/automation-try): which of the newest tickets this person may
// work would meet it, with the engine's own facts and matching, and what it
// would change. It only reads. A ticket is looked at as it is now, not as it
// was the day it came in; the page says so.
// Server-only.

import "server-only";
import type { SessionUser } from "../../types";
import { hq } from "../db-core";
import { agentTeamIds, canWorkTicket } from "../access";
import { tryNames } from "../automation-try";
import { RULE_TRY, type RuleTry } from "../automation-try-shared";
import { HD_PRIORITY_LABEL, type HdPriority, type HdTicketRow } from "../types";
import { factsFor, ticketForTest } from "./engine";
import { conditionHolds, conditionsMatch, type HdAssignAction, type HdAssignConditions } from "./shared";
import { assignmentRulesInWords } from "./words";

export interface TriedAssignmentRule {
  conditions: HdAssignConditions;
  action: HdAssignAction;
  scope_team_id: number | null;
}

const HOW: Partial<Record<HdAssignAction["assign"], string>> = {
  skills: "owner: someone with the right skills",
  round_robin_in_team: "owner: the next person in turn",
  load_balanced_in_team: "owner: the least busy person",
  on_call: "owner: who is on call",
  leave_unassigned: "waits in the queue",
};

function would(a: HdAssignAction, t: Pick<HdTicketRow, "team_id" | "priority" | "tags">, names: Awaited<ReturnType<typeof tryNames>>): string[] {
  const out: string[] = [];
  if (a.team_id && a.team_id !== t.team_id) out.push(`${names.team(t.team_id)} → ${names.team(a.team_id)}`);
  if (a.assign === "user" && a.user_id) out.push(`owner: ${names.person(a.user_id)}`);
  else if (HOW[a.assign]) out.push(HOW[a.assign]!);
  if (a.set_priority === "from_severity") out.push("the priority from the alert's severity");
  else if (a.set_priority && a.set_priority !== t.priority) out.push(`${HD_PRIORITY_LABEL[t.priority]} → ${HD_PRIORITY_LABEL[a.set_priority as HdPriority]}`);
  const tags = (a.add_tags ?? []).filter((x) => !t.tags.includes(x));
  if (tags.length) out.push(`tags: ${tags.join(", ")}`);
  return out;
}

export async function tryAssignmentRule(user: SessionUser, rule: TriedAssignmentRule): Promise<RuleTry> {
  const teams = await agentTeamIds(user);
  const mine = teams === "all" ? "" : "AND (t.team_id = ANY($2::int[]) OR t.assignee_id = $3)";
  const rows = await hq<{ number: number }>(`SELECT t.number FROM hd_tickets t WHERE t.deleted_at IS NULL AND t.merged_into IS NULL ${mine} ORDER BY t.id DESC LIMIT $1`, teams === "all" ? [RULE_TRY.tickets] : [RULE_TRY.tickets, teams, user.id]);
  const out: RuleTry = { checked: 0, matched: 0, tickets: [] };
  const names = await tryNames();
  const now = new Date();
  const until = Date.now() + RULE_TRY.ms;
  for (const r of rows) {
    if (Date.now() > until) break;
    const t = await ticketForTest(r.number);
    if (!t) continue;
    out.checked++;
    if (rule.scope_team_id !== null && t.team_id !== rule.scope_team_id) continue;
    if (!conditionsMatch(rule.conditions, await factsFor(t, now))) continue;
    out.matched++;
    if (out.tickets.length < RULE_TRY.shown) {
      out.tickets.push({ number: t.number, step_ref: t.step_ref, subject: t.subject, status: t.status, created_at: new Date(t.created_at).toISOString(), requester: t.requester_name || t.requester_email, would: would(rule.action, t, names) });
    }
  }
  return out;
}

/** The rule against one ticket. Null: no such ticket, or not theirs to work. */
export async function tryAssignmentRuleOn(user: SessionUser, rule: TriedAssignmentRule, number: number): Promise<RuleTry["one"] | null> {
  const t = await ticketForTest(number);
  if (!t || !(await canWorkTicket(user, t))) return null;
  const facts = await factsFor(t, new Date());
  const words = (await assignmentRulesInWords([{ ...rule, stop: 0 }]))[0];
  const names = await tryNames();
  const conditions = words.conds.map((c) => ({ text: c.text, holds: conditionHolds(c.cond, facts) }));
  const inTeam = rule.scope_team_id === null || t.team_id === rule.scope_team_id;
  if (rule.scope_team_id !== null) conditions.unshift({ text: `it is ${names.team(rule.scope_team_id)}'s ticket`, holds: inTeam });
  const matches = inTeam && conditionsMatch(rule.conditions, facts);
  return { number: t.number, step_ref: t.step_ref, subject: t.subject, matches, conditions, would: matches ? would(rule.action, t, names) : [] };
}
