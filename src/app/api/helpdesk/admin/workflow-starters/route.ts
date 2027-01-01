// GET /api/helpdesk/admin/workflow-starters   → HdWorkflowStarters
//       the desk's list of groups that can start workflows, every group with how many of its people
//       have no desk role, and each workflow's own choice
// PUT /api/helpdesk/admin/workflow-starters   { group_ids }   set the desk's list; [] takes it away
// Helpdesk 1.41.0 (lib/helpdesk/workflow-starters). Desk capability workflows.manage to read. The desk's
// list covers every desk department, so on a desk with several a desk Admin's to change (can_edit;
// else 403). Audited helpdesk.workflow_starters.updated. A workflow's own choice is
// PUT /api/helpdesk/admin/workflows/[id]/starters.

import { NextResponse } from "next/server";
import { audit, actorFrom, ipFrom } from "@/lib/audit";
import { readJson } from "@/lib/helpdesk/access";
import { deskDepartmentGate, mayManageDept, maySeeDept } from "@/lib/helpdesk/desk-departments";
import { HD_FORBIDDEN } from "@/lib/helpdesk/roles";
import { listWorkflows } from "@/lib/helpdesk/workflows";
import { checkGroupIds, deskStartList, groupNames, mayEditDeskList, saveDeskStartList, startGroups, workflowStartRules } from "@/lib/helpdesk/workflow-starters";
import type { HdWorkflowStarters } from "@/lib/helpdesk/workflow-start-shared";

export const dynamic = "force-dynamic";

export async function GET() {
  const g = await deskDepartmentGate("workflows");
  if (g instanceof NextResponse) return g;
  const [list, groups, rules, all, can_edit] = await Promise.all([deskStartList(), startGroups(), workflowStartRules(), listWorkflows(), mayEditDeskList(g.user)]);
  const out: HdWorkflowStarters = {
    ...list,
    can_edit,
    groups,
    workflows: all
      .filter((w) => maySeeDept(g.access, w.desk_department_id))
      .map((w) => ({
        id: w.id,
        slug: w.slug,
        title: w.title,
        published: w.published === 1,
        can_edit: mayManageDept(g.access, w.desk_department_id),
        ...(rules.get(w.id) ?? { start_by: "desk" as const, group_ids: [] }),
      })),
  };
  return NextResponse.json(out);
}

export async function PUT(req: Request) {
  const g = await deskDepartmentGate("workflows");
  if (g instanceof NextResponse) return g;
  if (!(await mayEditDeskList(g.user))) return NextResponse.json({ error: HD_FORBIDDEN }, { status: 403 });
  const b = await readJson(req, 16 * 1024);
  const ids = await checkGroupIds(b?.group_ids);
  if (!ids.ok) return NextResponse.json({ error: ids.error }, { status: 400 });
  const before = await saveDeskStartList(ids.value);
  const [was, now] = await Promise.all([groupNames(before.group_ids), groupNames(ids.value)]);
  await audit({
    actor: actorFrom(g.user),
    action: "helpdesk.workflow_starters.updated",
    targetType: "helpdesk_settings",
    targetId: "workflow_starters",
    targetLabel: "Who can start workflows from the desk",
    details: { groups: now, was, list_set: ids.value.length > 0 },
    ip: ipFrom(req),
  });
  return NextResponse.json(await deskStartList());
}
