// POST /api/helpdesk/steps/[id]/reopen   { note? }
// A finished step of a request is open again: the tick taken back, or the
// request sent back to it (lib/helpdesk/run-steps reopenStep). 409 once the
// workflow has ended. Helpdesk 1.41.0.

import { NextResponse } from "next/server";
import { ipFrom } from "@/lib/audit";
import { helpdeskGate, readJson } from "@/lib/helpdesk/access";
import { auditStep, reopenStep, stepFor } from "@/lib/helpdesk/run-steps";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Ctx) {
  const gate = await helpdeskGate("agent");
  if (gate instanceof NextResponse) return gate;
  const step = await stepFor(gate, (await params).id);
  if (!step) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const b = await readJson(req, 4 * 1024);
  const r = await reopenStep(gate, step, b?.note);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  await auditStep(gate, "reopened", step.request, { step: step.key, title: step.title }, ipFrom(req));
  return NextResponse.json({ ok: true, run_state: r.run_state });
}
