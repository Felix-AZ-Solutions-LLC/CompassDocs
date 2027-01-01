// PUT /api/helpdesk/admin/workflows/[id]/starters   { start_by: "desk" | "groups" | "admins", group_ids? }
//       who can start this workflow from the desk: as the desk's list, its own groups, or desk
//       Admins only (lib/helpdesk/workflow-starters). Applies at once, published or not.
// Helpdesk 1.41.0. The right to edit the workflow: another desk department's is a 404, an All
// departments one a 403 unless desk Admin. Audited helpdesk.workflow.starters_updated.

import { NextResponse } from "next/server";
import { audit, actorFrom, ipFrom } from "@/lib/audit";
import { readJson } from "@/lib/helpdesk/access";
import { deskDepartmentGate, itemRefusal } from "@/lib/helpdesk/desk-departments";
import { getWorkflow } from "@/lib/helpdesk/workflows";
import { checkGroupIds, groupNames, saveWorkflowStartRule, workflowStartRules } from "@/lib/helpdesk/workflow-starters";
import { HD_START_BY, type HdStartBy } from "@/lib/helpdesk/workflow-start-shared";

export const dynamic = "force-dynamic";

export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await deskDepartmentGate("workflows");
  if (g instanceof NextResponse) return g;
  const raw = (await ctx.params).id;
  const w = /^\d{1,9}$/.test(raw) ? await getWorkflow(Number(raw)) : undefined;
  if (!w) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const refused = itemRefusal(g.access, w.desk_department_id);
  if (refused) return refused;
  const b = await readJson(req, 16 * 1024);
  const by = b?.start_by as HdStartBy;
  if (!HD_START_BY.includes(by)) return NextResponse.json({ error: 'Send start_by: "desk", "groups" or "admins".' }, { status: 400 });
  const ids = await checkGroupIds(by === "groups" ? b?.group_ids : []);
  if (!ids.ok) return NextResponse.json({ error: ids.error }, { status: 400 });
  if (by === "groups" && !ids.value.length) return NextResponse.json({ error: "Choose at least one group, or Desk Admins only." }, { status: 400 });
  const before = (await workflowStartRules([w.id])).get(w.id);
  if (!(await saveWorkflowStartRule(w.id, by, ids.value))) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const [was, now] = await Promise.all([groupNames(before?.group_ids ?? []), groupNames(ids.value)]);
  await audit({
    actor: actorFrom(g.user),
    action: "helpdesk.workflow.starters_updated",
    targetType: "helpdesk_workflow",
    targetId: w.id,
    targetLabel: w.title,
    details: { start_by: by, groups: now, was_start_by: before?.start_by ?? "desk", was },
    ip: ipFrom(req),
  });
  return NextResponse.json({ start_by: by, group_ids: ids.value });
}
