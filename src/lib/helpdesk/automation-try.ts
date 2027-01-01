// "Try it" on an automation, before it is switched on (1.29.14): which of the
// newest tickets this person may work would match, asked of the engine's own
// matching (lib/helpdesk/automations matchTarget, automationMatches). It only
// reads: no action is applied, nothing is sent, noted or audited, and the
// rule isn't saved.
//
// Only tickets the event could have happened to are read: the rule's desk
// department's (runAutomations' own rule), for an SLA event those that had
// it, for a requester's message those with one. Bounded by RULE_TRY.

import type { SessionUser } from "../types";
import { hq } from "./db-core";
import { agentTeamIds } from "./access";
import { automationMatches, matchTarget, triggeringMessage } from "./automations";
import { defaultDeskDepartmentId } from "./desk-departments";
import { RULE_TRY, type RuleTry } from "./automation-try-shared";
import type { HdAutomationConditions, HdAutomationEvent, HdTicketRow } from "./types";

const HAPPENED: Partial<Record<HdAutomationEvent, string>> = {
  sla_nearing: "AND t.sla_warned_at IS NOT NULL",
  sla_breached: "AND (t.first_reply_breached_at IS NOT NULL OR t.resolve_breached_at IS NOT NULL)",
};

export async function tryRule(user: SessionUser, rule: { event: HdAutomationEvent; conditions: HdAutomationConditions; desk_department_id: number | null }): Promise<RuleTry> {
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
  const rows = await hq<HdTicketRow>(
    `SELECT t.* FROM hd_tickets t WHERE t.deleted_at IS NULL AND t.merged_into IS NULL ${scope} ${HAPPENED[rule.event] ?? ""} ORDER BY t.id DESC LIMIT $1`,
    params
  );
  const out: RuleTry = { checked: 0, matched: 0, tickets: [] };
  const until = Date.now() + RULE_TRY.ms;
  for (const t of rows) {
    if (Date.now() > until) break;
    const message = await triggeringMessage(rule.event, t);
    if (rule.event === "requester_message" && !message.sender) continue;
    out.checked++;
    if (!automationMatches(rule.conditions, await matchTarget(rule.event, t, message))) continue;
    out.matched++;
    if (out.tickets.length < RULE_TRY.shown) {
      out.tickets.push({ number: t.number, step_ref: t.step_ref, subject: t.subject, status: t.status, created_at: new Date(t.created_at).toISOString(), requester: t.requester_name || t.requester_email });
    }
  }
  return out;
}
