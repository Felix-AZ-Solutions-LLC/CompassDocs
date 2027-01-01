// POST /api/helpdesk/admin/workflows/ready-made
//   { template, title?, teams: { it?, hr?, facilities?, finance?, security? }, desk_department_id? }
//   → 201 { workflow, form: { id, title, made } | null }
// Helpdesk 1.42.0 (desk capability workflows.manage, as for a new workflow): a ready-made workflow
// (lib/helpdesk/workflow-templates) as an unpublished draft with the picked teams. Its request form
// is one the caller's desk has that fits, else a new one, switched off, when they may also manage
// request types in that desk department; else `form` is null. Both are audited as any new one.

import { NextResponse } from "next/server";
import { audit, actorFrom, ipFrom } from "@/lib/audit";
import { readJson } from "@/lib/helpdesk/access";
import { createReadyMade } from "@/lib/helpdesk/workflow-ready-made";
import { deskDepartmentFieldOr, deskDepartmentGate, guardDeptRace, mayManageDept, maySeeDept } from "@/lib/helpdesk/desk-departments";

export const dynamic = "force-dynamic";

async function handler(req: Request) {
  const g = await deskDepartmentGate("workflows");
  if (g instanceof NextResponse) return g;
  const body = await readJson(req, 16 * 1024);
  if (!body) return NextResponse.json({ error: "Send the choices as JSON." }, { status: 400 });
  const dept = await deskDepartmentFieldOr(g.access, body.desk_department_id);
  if (dept instanceof NextResponse) return dept;
  const rt = await deskDepartmentGate("request_types");
  const types = rt instanceof NextResponse ? null : rt.access;
  const r = await createReadyMade({ template: body.template, title: body.title, teams: body.teams }, dept.value, {
    mayMake: !!types && mayManageDept(types, dept.value),
    sees: (t) => maySeeDept(types ?? g.access, t.desk_department_id),
  });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  const { workflow, form, type } = r.value;
  const common = { actor: actorFrom(g.user), ip: ipFrom(req) };
  if (type)
    await audit({
      ...common,
      action: "helpdesk.request_type.created",
      targetType: "helpdesk_request_type",
      targetId: type.id,
      targetLabel: type.title,
      details: { slug: type.slug, team_id: type.team_id, workflow_id: null, fields: type.form.length, visibility: type.visibility, active: false, desk_department_id: type.desk_department_id ?? null },
    });
  await audit({
    ...common,
    action: "helpdesk.workflow.created",
    targetType: "helpdesk_workflow",
    targetId: workflow.id,
    targetLabel: workflow.title,
    details: { slug: workflow.slug, ready_made: String(body.template), steps: workflow.draft?.steps.length ?? 0, desk_department_id: workflow.desk_department_id ?? null },
  });
  return NextResponse.json({ workflow, form }, { status: 201 });
}

export const POST = guardDeptRace(handler);
