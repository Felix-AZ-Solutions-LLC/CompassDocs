// POST   /api/helpdesk/requests/[number]/sorted   "This is sorted": the requester closes their own request.
// DELETE /api/helpdesk/requests/[number]/sorted   Undo, for 15 minutes: it is as it was (lib/helpdesk/sorted).
//   → 200 { status }. 409 with the sentence to show when it can't be.
// Helpdesk 1.29.7 (helpdesk.request). Only the person who asked: 404 for
// somebody copied on it, an approver or an agent (who has Solve). 30 a
// minute with their messages. Audited; the timeline names them.

import { NextResponse } from "next/server";
import { helpdeskGate, messagePostLimited, tooMany } from "@/lib/helpdesk/access";
import { loadTicketFor, notFound, originOf } from "@/lib/helpdesk/routes";
import { markSorted, undoSorted, type SortedResult } from "@/lib/helpdesk/sorted";
import { actorFrom, audit, ipFrom } from "@/lib/audit";
import { ticketRef } from "@/lib/helpdesk/ticket-ref";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ number: string }> };

async function run(req: Request, { params }: Ctx, back: boolean): Promise<NextResponse> {
  const gate = await helpdeskGate("request");
  if (gate instanceof NextResponse) return gate;
  if (messagePostLimited(gate.id)) return tooMany();
  const found = await loadTicketFor(gate, (await params).number, "see");
  if (found instanceof NextResponse) return found;
  const t = found.ticket;
  if (t.requester_id !== gate.id) return notFound();
  const by = { userId: gate.id, contactId: null, name: gate.name || gate.username };
  const r: SortedResult = back ? await undoSorted(t.id, by, { origin: originOf(req) }) : await markSorted(t, by, { origin: originOf(req) });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  await audit({ actor: actorFrom(gate), action: back ? "helpdesk.request.sorted_undone" : "helpdesk.request.sorted", targetType: "helpdesk_ticket", targetId: t.id, targetLabel: `${ticketRef(t)}`, details: { number: t.number }, ip: ipFrom(req) });
  return NextResponse.json({ status: r.status });
}

export const POST = (req: Request, ctx: Ctx) => run(req, ctx, false);
export const DELETE = (req: Request, ctx: Ctx) => run(req, ctx, true);
