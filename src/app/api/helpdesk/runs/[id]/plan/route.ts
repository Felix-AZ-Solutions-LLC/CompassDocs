// PATCH /api/helpdesk/runs/[id]/plan
//   { step_key, team_id?, assignee_id?, due? ("YYYY-MM-DD") }; null takes one back
// Decide ahead who gets a step of this request that has not started, and when
// it is due (lib/helpdesk/run-changes planStep). By someone who works the
// request. Helpdesk 1.41.0.

import { NextResponse } from "next/server";
import { ipFrom } from "@/lib/audit";
import { helpdeskGate, readJson } from "@/lib/helpdesk/access";
import { badRequest } from "@/lib/helpdesk/routes";
import { planStep } from "@/lib/helpdesk/run-changes";
import { HD_FORBIDDEN } from "@/lib/helpdesk/roles";
import { auditStep, mayGiveOut } from "@/lib/helpdesk/run-steps";
import { runForCoordinator } from "@/lib/helpdesk/task-context";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  const gate = await helpdeskGate("agent");
  if (gate instanceof NextResponse) return gate;
  const run = await runForCoordinator(gate, (await params).id);
  if (!run) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const b = await readJson(req, 16 * 1024);
  if (!b || typeof b.step_key !== "string") return badRequest("Name the step.");
  const key = b.step_key.slice(0, 60);
  const id = (v: unknown) => v === undefined || v === null || (typeof v === "number" && Number.isInteger(v) && v > 0);
  if (!id(b.team_id)) return badRequest("Pick a team.");
  if (!id(b.assignee_id)) return badRequest("Pick a person.");
  if (b.due !== undefined && b.due !== null && typeof b.due !== "string") return badRequest("Pick a day.");
  const patch = { team_id: b.team_id as number | null | undefined, assignee_id: b.assignee_id as number | null | undefined, due: b.due as string | null | undefined };
  if ((b.team_id || b.assignee_id !== undefined) && !(await mayGiveOut(gate, run.team_id, b.team_id ? null : patch.assignee_id))) return NextResponse.json({ error: HD_FORBIDDEN }, { status: 403 });
  const r = await planStep(gate, run.id, key, patch);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  await auditStep(gate, "planned", { number: run.ticket_number, step_ref: run.ticket_ref }, { run_id: run.id, step: key, ...patch }, ipFrom(req));
  return NextResponse.json({ ok: true, run_state: r.run_state });
}
