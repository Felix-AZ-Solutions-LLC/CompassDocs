// POST /api/helpdesk/admin/automations/try   { event, conditions, desk_department_id }
// 1.29.14: which of the newest tickets the caller may work a rule would have matched, with the
// engine's own matching (lib/helpdesk/automation-try). It changes nothing, sends nothing and saves
// nothing, so it isn't audited. Rights: those of the Automations page, for a desk department the caller sees; the tickets
// are the ones in the caller's own queues. A POST because a rule doesn't fit an address. 20 a minute per person.

import { NextResponse } from "next/server";
import { hdRateLimited, readJson, tooMany } from "@/lib/helpdesk/access";
import { HD_AUTOMATION_EVENTS, validateConditions } from "@/lib/helpdesk/automations";
import { tryRule } from "@/lib/helpdesk/automation-try";
import { deskDepartmentGate, maySeeDept } from "@/lib/helpdesk/desk-departments";
import type { HdAutomationEvent } from "@/lib/helpdesk/types";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const g = await deskDepartmentGate("automations");
  if (g instanceof NextResponse) return g;
  const body = await readJson<{ event?: unknown; conditions?: unknown; desk_department_id?: unknown }>(req, 64 * 1024);
  if (!body || !HD_AUTOMATION_EVENTS.includes(body.event as HdAutomationEvent)) return NextResponse.json({ error: "Choose when the rule runs." }, { status: 400 });
  const conditions = validateConditions(body.conditions ?? {});
  if (!conditions.ok) return NextResponse.json({ error: conditions.error }, { status: 400 });
  const dept = body.desk_department_id ?? null;
  if (dept !== null && (!Number.isInteger(dept) || (dept as number) <= 0 || !maySeeDept(g.access, dept as number))) {
    return NextResponse.json({ error: "Choose one of your desk departments." }, { status: 400 });
  }
  if (hdRateLimited(`rule-try:${g.user.id}`, 20, 60_000)) return tooMany();
  return NextResponse.json(await tryRule(g.user, { event: body.event as HdAutomationEvent, conditions: conditions.value, desk_department_id: dept as number | null }));
}
