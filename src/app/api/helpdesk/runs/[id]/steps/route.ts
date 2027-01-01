// POST /api/helpdesk/runs/[id]/steps
//   { after, title, team_id, assignee_id?, due?, description?, where? ("line" | "ticket") }
// One more step in this request only, after the step named in `after`
// (lib/helpdesk/run-changes addStepAfter). By someone who works the request.
// Helpdesk 1.41.0.

import { NextResponse } from "next/server";
import { ipFrom } from "@/lib/audit";
import { helpdeskGate, readJson } from "@/lib/helpdesk/access";
import { badRequest } from "@/lib/helpdesk/routes";
import { addStepAfter } from "@/lib/helpdesk/run-changes";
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
  if (!b || typeof b.after !== "string") return badRequest("Name the step it comes after.");
  const r = await addStepAfter(gate, run.id, b.after.slice(0, 60), b);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  await auditStep(gate, "added", { number: run.ticket_number, step_ref: run.ticket_ref }, { run_id: run.id, step: r.key, after: b.after, title: b.title }, ipFrom(req));
  return NextResponse.json({ ok: true, run_state: r.run_state, key: r.key });
}
