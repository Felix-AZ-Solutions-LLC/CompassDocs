// POST /api/helpdesk/admin/workflows/[id]/duplicate
// 1.29.14: a copy of a workflow the caller sees, named "Copy of …": its steps as the builder shows
// them now, as an unpublished draft that no request type starts. It is in the same desk department
// when they manage it, else where a new one of theirs would be (400 with the sentence when a step
// names something that isn't shared with that one). Rights: those of creating one. Audited as
// helpdesk.workflow.created, naming what it was copied from.

import { NextResponse } from "next/server";
import { audit, actorFrom, ipFrom } from "@/lib/audit";
import { copyName } from "@/lib/copy-name";
import { slugify } from "@/lib/db";
import { hqOne } from "@/lib/helpdesk/db-core";
import { WORKFLOW_LIMITS, createWorkflow, getWorkflow, listWorkflows, workingDefinition } from "@/lib/helpdesk/workflows";
import { deskDepartmentGate, guardDeptRace, mayManageDept, maySeeDept, startingDeptFor, workflowRefsRefusal } from "@/lib/helpdesk/desk-departments";

import { copyStartRule } from "@/lib/helpdesk/workflow-starters";

export const dynamic = "force-dynamic";

async function handler(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await deskDepartmentGate("workflows");
  if (g instanceof NextResponse) return g;
  const raw = (await ctx.params).id;
  const from = /^\d{1,9}$/.test(raw) ? await getWorkflow(Number(raw)) : undefined;
  if (!from || !maySeeDept(g.access, from.desk_department_id)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const same = mayManageDept(g.access, from.desk_department_id);
  const dept = same ? (from.desk_department_id ?? null) : await startingDeptFor(g.access);
  // Which request type starts it stays with the original: two workflows for one type would both claim it.
  const steps = { ...workingDefinition(from), trigger: {} };
  const refused = same ? null : await workflowRefsRefusal(dept, steps);
  if (refused) return NextResponse.json({ error: refused, code: "desk_department" }, { status: 400 });
  const title = copyName(from.title, (await listWorkflows()).map((w) => w.title), WORKFLOW_LIMITS.workflowTitle);
  const base = slugify(title).slice(0, WORKFLOW_LIMITS.slug - 5).replace(/-+$/, "") || "copy";
  let slug = base;
  for (let n = 2; await hqOne("SELECT 1 FROM hd_workflows WHERE slug = $1", [slug]); n++) slug = `${base}-${n}`;
  const workflow = await createWorkflow({ title, slug, description: from.description }, steps, dept);
  await copyStartRule(from.id, workflow.id); // 1.41.0: the same people may start the copy
  await audit({
    actor: actorFrom(g.user),
    action: "helpdesk.workflow.created",
    targetType: "helpdesk_workflow",
    targetId: workflow.id,
    targetLabel: workflow.title,
    details: { slug: workflow.slug, copied_from: from.id, steps: steps.steps.length, desk_department_id: workflow.desk_department_id ?? null },
    ip: ipFrom(req),
  });
  return NextResponse.json({ workflow }, { status: 201 });
}

export const POST = guardDeptRace(handler);
