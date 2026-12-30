// POST /api/helpdesk/admin/request-types/[id]/duplicate
// 1.29.14: a copy of a request type the caller sees, named "Copy of …" and switched off, with an
// address name of its own. It is in the same desk department when they manage it, else where a new
// one of theirs would be; a workflow that doesn't fit there is left off. It is offered nowhere (Get
// help, the customer portal, schedules) until someone switches it on. Rights: those of creating one.
// Audited as helpdesk.request_type.created, naming what it was copied from.

import { NextResponse } from "next/server";
import { audit, actorFrom, ipFrom } from "@/lib/audit";
import { copyName } from "@/lib/copy-name";
import { slugify } from "@/lib/db";
import { hqOne } from "@/lib/helpdesk/db-core";
import { REQUEST_TYPE_LIMITS, createRequestType, getRequestType, listRequestTypes } from "@/lib/helpdesk/request-types";
import { deskDepartmentGate, guardDeptRace, mayManageDept, maySeeDept, requestTypeWorkflowRefusal, startingDeptFor } from "@/lib/helpdesk/desk-departments";

export const dynamic = "force-dynamic";

async function handler(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await deskDepartmentGate("request_types");
  if (g instanceof NextResponse) return g;
  const raw = (await ctx.params).id;
  const from = /^\d{1,9}$/.test(raw) ? await getRequestType(Number(raw)) : undefined;
  if (!from || !maySeeDept(g.access, from.desk_department_id)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const dept = mayManageDept(g.access, from.desk_department_id) ? (from.desk_department_id ?? null) : await startingDeptFor(g.access);
  const title = copyName(from.title, (await listRequestTypes()).map((t) => t.title), REQUEST_TYPE_LIMITS.title);
  const base = slugify(title).slice(0, REQUEST_TYPE_LIMITS.slug - 5).replace(/-+$/, "") || "copy";
  let slug = base;
  for (let n = 2; await hqOne("SELECT 1 FROM hd_request_types WHERE slug = $1", [slug]); n++) slug = `${base}-${n}`;
  const fits = !(await requestTypeWorkflowRefusal(dept, from.workflow_id));
  const rt = await createRequestType(
    {
      slug,
      title,
      description: from.description,
      icon: from.icon,
      team_id: from.team_id,
      category: from.category,
      subcategory: from.subcategory ?? "",
      form: from.form,
      workflow_id: fits ? from.workflow_id : null,
      sla_priority: from.sla_priority,
      visibility: from.visibility,
      group_ids: from.group_ids ?? [],
      active: 0,
      position: from.position,
      eta_label: from.eta_label,
      calendar: from.calendar,
    } as Parameters<typeof createRequestType>[0],
    dept
  );
  await audit({
    actor: actorFrom(g.user),
    action: "helpdesk.request_type.created",
    targetType: "helpdesk_request_type",
    targetId: rt.id,
    targetLabel: rt.title,
    details: { slug: rt.slug, copied_from: from.id, active: 0, workflow_id: rt.workflow_id, desk_department_id: rt.desk_department_id ?? null },
    ip: ipFrom(req),
  });
  return NextResponse.json({ request_type: rt, ...(from.workflow_id && !fits ? { note: "Its workflow belongs to another desk department, so the copy has none." } : {}) }, { status: 201 });
}

export const POST = guardDeptRace(handler);
