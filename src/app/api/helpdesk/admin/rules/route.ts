// GET /api/helpdesk/admin/rules   → RulesAnswer (lib/helpdesk/rules-page-shared)
// Every rule that acts on tickets by itself, in the order they run: the assignment rules, then the
// automations. Each in plain words, with when it last ran and the rules it disagrees with. 1.44.0.
// automations.manage, "Manage a desk department", or agents.manage_team (a team lead: only what can
// touch the teams they lead, can_edit false). Changing a rule keeps its own routes and their gates:
// /admin/automations and /admin/assignment/rules.

import { NextResponse } from "next/server";
import { rulesFor, rulesGate } from "@/lib/helpdesk/rules-page";

export const dynamic = "force-dynamic";

export async function GET() {
  const v = await rulesGate();
  if (v instanceof NextResponse) return v;
  return NextResponse.json(await rulesFor(v));
}
