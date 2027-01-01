// POST /api/helpdesk/runs/[id]/skip   { step_key, note?, undo? }
// Carry on without a step of this request, started or still to come; `undo`
// takes back the skip of one whose turn has not come (lib/helpdesk/
// run-changes). By someone who works the request. …/skip-step stays the way
// on from a step that couldn't be done. Helpdesk 1.41.0.

import { NextResponse } from "next/server";
import { ipFrom } from "@/lib/audit";
import { helpdeskGate, readJson } from "@/lib/helpdesk/access";
import { badRequest } from "@/lib/helpdesk/routes";
import { skipStepNow, unskipStep } from "@/lib/helpdesk/run-changes";
import { auditStep } from "@/lib/helpdesk/run-steps";
import { runForCoordinator } from "@/lib/helpdesk/task-context";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Ctx) {
  const gate = await helpdeskGate("agent");
  if (gate instanceof NextResponse) return gate;
  const run = await runForCoordinator(gate, (await params).id);
  if (!run) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const b = await readJson(req, 16 * 1024);
  if (!b || typeof b.step_key !== "string") return badRequest("Name the step.");
  const key = b.step_key.slice(0, 60);
  const undo = b.undo === true;
  const r = undo ? await unskipStep(gate, run.id, key) : await skipStepNow(gate, run.id, key, b.note);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  await auditStep(gate, undo ? "unskipped" : "skipped", { number: run.ticket_number, step_ref: run.ticket_ref }, { run_id: run.id, step: key }, ipFrom(req));
  return NextResponse.json({ ok: true, run_state: r.run_state });
}
