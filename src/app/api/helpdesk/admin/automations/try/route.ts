// POST /api/helpdesk/admin/automations/try   { event, conditions, desk_department_id }
// 1.29.14: which of the newest tickets the caller may work a rule would have matched, with the
// engine's own matching (lib/helpdesk/automation-try). It changes nothing, sends nothing and saves
// nothing, so it isn't audited. Rights: those of the Automations page, for a desk department the caller sees; the tickets
// are the ones in the caller's own queues. A POST because a rule doesn't fit an address. 20 a minute per person.
// 1.44.0 (additive): with `actions`, what the rule would change on each ticket (`would`) and the rules it disagrees
// with (`disagree`; `id`: the stored rule it replaces); with `ticket_number`, that ticket alone (`one`), each condition
// answered on its own (404: no such ticket, or not one the caller can work). `only_check`: just the rules it disagrees
// with, which the editor asks as a rule is written (reads no ticket; 120 a minute).

import { NextResponse } from "next/server";
import { hdRateLimited, readJson, tooMany } from "@/lib/helpdesk/access";
import { HD_AUTOMATION_EVENTS, QUIET_REQUIRED, validateActions, validateConditions } from "@/lib/helpdesk/automations";
import { tryRule, tryRuleOn } from "@/lib/helpdesk/automation-try";
import { automationView } from "@/lib/helpdesk/rule-disagree";
import { draftDisagreements, rulesViewer } from "@/lib/helpdesk/rules-page";
import { deskDepartmentGate, maySeeDept } from "@/lib/helpdesk/desk-departments";
import type { HdAutomationEvent } from "@/lib/helpdesk/types";
import { ticketNumberFor } from "@/lib/helpdesk/ticket-lookup";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const g = await deskDepartmentGate("automations");
  if (g instanceof NextResponse) return g;
  const body = await readJson<{ event?: unknown; conditions?: unknown; desk_department_id?: unknown; actions?: unknown; id?: unknown; ticket_number?: unknown; only_check?: unknown }>(req, 64 * 1024);
  if (!body || !HD_AUTOMATION_EVENTS.includes(body.event as HdAutomationEvent)) return NextResponse.json({ error: "Choose when the rule runs." }, { status: 400 });
  const conditions = validateConditions(body.conditions ?? {});
  if (!conditions.ok) return NextResponse.json({ error: conditions.error }, { status: 400 });
  if (body.event === "ticket_quiet" && !conditions.value.quiet) return NextResponse.json({ error: QUIET_REQUIRED }, { status: 400 });
  // (A rule still without an action can be tried: then it only says which tickets it meets.)
  const actions = body.actions && typeof body.actions === "object" && Object.keys(body.actions).length ? validateActions(body.actions) : null;
  if (actions && !actions.ok) return NextResponse.json({ error: actions.error }, { status: 400 });
  const dept = body.desk_department_id ?? null;
  if (dept !== null && (!Number.isInteger(dept) || (dept as number) <= 0 || !maySeeDept(g.access, dept as number))) {
    return NextResponse.json({ error: "Choose one of your desk departments." }, { status: 400 });
  }
  const onlyCheck = body.only_check === true;
  if (hdRateLimited(onlyCheck ? `rule-check:${g.user.id}` : `rule-try:${g.user.id}`, onlyCheck ? 120 : 20, 60_000)) return tooMany();
  const rule = { event: body.event as HdAutomationEvent, conditions: conditions.value, desk_department_id: dept as number | null, ...(actions ? { actions: actions.value } : {}) };
  const disagree = actions
    ? await draftDisagreements((await rulesViewer(g.user))!, automationView({ id: Number.isInteger(body.id) ? (body.id as number) : 0, name: "This rule", ...rule, actions: actions.value }))
    : undefined;
  if (onlyCheck) return NextResponse.json({ disagree: disagree ?? [] });
  if (body.ticket_number !== undefined) {
    // (A number or a step's, "1003-4": a step that is a line has no ticket to try.)
    const n = await ticketNumberFor(body.ticket_number);
    const one = n ? await tryRuleOn(g.user, rule, n) : null;
    return one ? NextResponse.json({ checked: 1, matched: one.matches ? 1 : 0, tickets: [], one, disagree }) : NextResponse.json({ error: "There is no ticket with that number you can open." }, { status: 404 });
  }
  return NextResponse.json({ ...(await tryRule(g.user, rule)), ...(disagree ? { disagree } : {}) });
}
