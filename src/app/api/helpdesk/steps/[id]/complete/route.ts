// POST /api/helpdesk/steps/[id]/complete
//   { outcome?: 'done' | 'cant_do', note?, outputs?, handoff_note? }
// A step of a request is done (the default), with what it hands over, or
// can't be done, with why. The same answers as …/tickets/[number]/task-outcome:
// 400 { error, missing } while a hand-off field is empty, 409 while a required
// checklist item is open. Helpdesk 1.41.0 (lib/helpdesk/run-steps).

import { NextResponse } from "next/server";
import { ipFrom } from "@/lib/audit";
import { helpdeskGate, readJson } from "@/lib/helpdesk/access";
import { auditStep, completeStep, stepFor } from "@/lib/helpdesk/run-steps";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Ctx) {
  const gate = await helpdeskGate("agent");
  if (gate instanceof NextResponse) return gate;
  const step = await stepFor(gate, (await params).id);
  if (!step) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const r = await completeStep(gate, step, (await readJson(req, 64 * 1024)) ?? {});
  if (!r.ok) return NextResponse.json({ error: r.error, ...(r.missing ? { missing: r.missing, missing_keys: r.missing_keys } : {}) }, { status: r.status });
  await auditStep(gate, r.step_state === "failed" ? "cant_do" : "done", step.request, { step: step.key, title: step.title }, ipFrom(req));
  return NextResponse.json({ ok: true, run_state: r.run_state, step_state: r.step_state });
}
