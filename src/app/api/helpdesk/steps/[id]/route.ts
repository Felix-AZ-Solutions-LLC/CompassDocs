// PATCH /api/helpdesk/steps/[id]   { team_id?, assignee_id?, due? }
// Another person, team or day for a step of a request that has started, a
// line or one with its own ticket (lib/helpdesk/run-steps assignStep). Only
// someone who works the request or the step; 404 otherwise. Helpdesk 1.41.0.

import { NextResponse } from "next/server";
import { ipFrom } from "@/lib/audit";
import { helpdeskGate, readJson } from "@/lib/helpdesk/access";
import { badRequest, originOf } from "@/lib/helpdesk/routes";
import { assignStep, auditStep, stepFor } from "@/lib/helpdesk/run-steps";
import type { HdStepPatch } from "@/lib/helpdesk/run-steps-shared";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };
const id = (v: unknown) => typeof v === "number" && Number.isInteger(v) && v > 0;

export async function PATCH(req: Request, { params }: Ctx) {
  const gate = await helpdeskGate("agent");
  if (gate instanceof NextResponse) return gate;
  const step = await stepFor(gate, (await params).id);
  if (!step) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const b = await readJson(req, 4 * 1024);
  if (!b) return badRequest("Send the changes as JSON.");
  const patch: HdStepPatch = {};
  if (b.team_id !== undefined) {
    if (!id(b.team_id)) return badRequest("Pick a team.");
    patch.team_id = b.team_id as number;
  }
  if (b.assignee_id !== undefined) {
    if (b.assignee_id !== null && !id(b.assignee_id)) return badRequest("Pick a person.");
    patch.assignee_id = b.assignee_id as number | null;
  }
  if (b.due !== undefined) {
    if (b.due !== null && typeof b.due !== "string") return badRequest("Pick a day.");
    patch.due = b.due as string | null;
  }
  const r = await assignStep(gate, step, patch, { origin: originOf(req) });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  if (r.changed.length) await auditStep(gate, "changed", step.request, { step: step.key, title: step.title, changed: r.changed }, ipFrom(req));
  return NextResponse.json({ ok: true, changed: r.changed });
}
