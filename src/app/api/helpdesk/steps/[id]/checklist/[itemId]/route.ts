// PATCH /api/helpdesk/steps/[id]/checklist/[itemId]   { done: boolean }
// Tick an item of a step's own checklist, by someone who works the step or
// its request; audited like any tick (lib/helpdesk/checklists tickItemsAs).
// 409 once the step is finished. Helpdesk 1.41.0.

import { NextResponse } from "next/server";
import { ipFrom } from "@/lib/audit";
import { helpdeskGate, readJson } from "@/lib/helpdesk/access";
import { ChecklistError, stepHasItem, tickItemsAs } from "@/lib/helpdesk/checklists";
import { badRequest } from "@/lib/helpdesk/routes";
import { stepFor } from "@/lib/helpdesk/run-steps";
import { getTicketById } from "@/lib/helpdesk/tickets";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; itemId: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  const gate = await helpdeskGate("agent");
  if (gate instanceof NextResponse) return gate;
  const p = await params;
  const step = await stepFor(gate, p.id);
  const itemId = /^\d{1,9}$/.test(p.itemId) ? Number(p.itemId) : 0;
  if (!step || !itemId || !(await stepHasItem(step, itemId))) return NextResponse.json({ error: "Not found." }, { status: 404 });
  if (step.state !== "active") return NextResponse.json({ error: "That step is already finished." }, { status: 409 });
  const b = await readJson(req, 1024);
  if (!b || typeof b.done !== "boolean") return badRequest("Send { done: true } or { done: false }.");
  const t = await getTicketById(step.ticket_id ?? step.request.id);
  if (!t) return NextResponse.json({ error: "Not found." }, { status: 404 });
  try {
    const [item] = await tickItemsAs(gate, t, [{ id: itemId, done: b.done }], { ip: ipFrom(req) });
    return NextResponse.json({ item });
  } catch (e) {
    if (e instanceof ChecklistError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
