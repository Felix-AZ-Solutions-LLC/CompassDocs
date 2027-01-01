// POST /api/helpdesk/admin/assignment/rules/try   { conditions, action, scope_team_id, id?, ticket_number? }
//      → RuleTryAnswer (lib/helpdesk/rules-page-shared)
// Which of the newest tickets the caller may work an assignment rule would meet, and what it would
// change on each; with ticket_number, that ticket alone, each condition answered. And the rules it
// disagrees with (`id`: the stored rule it replaces). Changes, sends and saves nothing. 1.44.0.
// automations.manage, as the rules themselves. 20 a minute per person (with the automations' own).
// `only_check`: just the rules it disagrees with, asked as a rule is written (reads no ticket; 120 a minute).

import { NextResponse } from "next/server";
import { hdRateLimited, readJson, tooMany } from "@/lib/helpdesk/access";
import { hdCapGate } from "@/lib/helpdesk/roles";
import { badRequest, ruleRefsProblem } from "@/lib/helpdesk/assignment/routes";
import { validateRuleInput } from "@/lib/helpdesk/assignment/shared";
import { tryAssignmentRule, tryAssignmentRuleOn } from "@/lib/helpdesk/assignment/try";
import { assignmentRuleView } from "@/lib/helpdesk/rule-disagree";
import { draftDisagreements, rulesViewer } from "@/lib/helpdesk/rules-page";
import { ticketNumberFor } from "@/lib/helpdesk/ticket-lookup";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const gate = await hdCapGate("automations.manage");
  if (gate instanceof NextResponse) return gate;
  const body = await readJson(req, 32 * 1024);
  if (!body) return badRequest("Send the rule as JSON.");
  const checked = validateRuleInput({ name: "Try it", conditions: body.conditions, action: body.action, scope_team_id: body.scope_team_id ?? null, stop: body.stop });
  if (!checked.ok) return badRequest(checked.error);
  const problem = await ruleRefsProblem(checked.value);
  if (problem) return badRequest(problem);
  const onlyCheck = body.only_check === true;
  if (hdRateLimited(onlyCheck ? `rule-check:${gate.id}` : `rule-try:${gate.id}`, onlyCheck ? 120 : 20, 60_000)) return tooMany();
  const rule = { conditions: checked.value.conditions ?? { match: "all" as const, rules: [] }, action: checked.value.action!, scope_team_id: checked.value.scope_team_id ?? null };
  const id = Number.isInteger(body.id) ? (body.id as number) : 0;
  const disagree = await draftDisagreements((await rulesViewer(gate))!, assignmentRuleView({ id, name: "This rule", ...rule, stop: checked.value.stop ?? 0 }));
  if (onlyCheck) return NextResponse.json({ disagree });
  if (body.ticket_number !== undefined) {
    // (A number or a step's, "1003-4": a step that is a line has no ticket to try.)
    const n = await ticketNumberFor(body.ticket_number);
    const one = n ? await tryAssignmentRuleOn(gate, rule, n) : null;
    return one ? NextResponse.json({ checked: 1, matched: one.matches ? 1 : 0, tickets: [], one, disagree }) : NextResponse.json({ error: "There is no ticket with that number you can open." }, { status: 404 });
  }
  return NextResponse.json({ ...(await tryAssignmentRule(gate, rule)), disagree });
}
