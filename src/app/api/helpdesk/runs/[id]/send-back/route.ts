// POST /api/helpdesk/runs/[id]/send-back   { step_key, note? }
// This request goes back to a step that is done: it is done again, or the
// approval is asked again (lib/helpdesk/run-changes sendBackTo). By someone
// who works the request. Helpdesk 1.41.0.

import { NextResponse } from "next/server";
import { ipFrom } from "@/lib/audit";
import { helpdeskGate, readJson } from "@/lib/helpdesk/access";
import { badRequest } from "@/lib/helpdesk/routes";
import { sendBackTo } from "@/lib/helpdesk/run-changes";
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
  const r = await sendBackTo(gate, run.id, key, b.note);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  await auditStep(gate, "sent_back", { number: run.ticket_number, step_ref: run.ticket_ref }, { run_id: run.id, step: key }, ipFrom(req));
  return NextResponse.json({ ok: true, run_state: r.run_state });
}
