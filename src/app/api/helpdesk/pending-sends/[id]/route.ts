// GET    /api/helpdesk/pending-sends/[id]   { pending: HdPendingSend }: what became of a reply or a solve that waits
// DELETE /api/helpdesk/pending-sends/[id]   Undo: { taken: { kind, body, attachments, then_status, ticket_number } }.
//          Also puts one that didn't go out back in the box, or lets go of it. 409 once it is going or gone.
// Helpdesk 1.29.8 (helpdesk.agent, lib/helpdesk/undo-send). Only its sender: 404 for anyone else's.

import { NextResponse } from "next/server";
import { helpdeskGate } from "@/lib/helpdesk/access";
import { notFound } from "@/lib/helpdesk/routes";
import { pendingSend, takeBackSend } from "@/lib/helpdesk/undo-send";

export const dynamic = "force-dynamic";

async function own(params: Promise<{ id: string }>) {
  const gate = await helpdeskGate("agent");
  if (gate instanceof NextResponse) return gate;
  const raw = (await params).id;
  const pending = /^[1-9]\d{0,8}$/.test(raw) ? await pendingSend(Number(raw), gate.id) : undefined;
  return pending ? { gate, pending } : notFound();
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await own(params);
  return r instanceof NextResponse ? r : NextResponse.json({ pending: r.pending });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await own(params);
  if (r instanceof NextResponse) return r;
  const taken = await takeBackSend(r.pending.id, r.gate.id);
  if (taken) return NextResponse.json({ taken });
  return NextResponse.json({ error: r.pending.kind === "solve" ? "Too late: the ticket is solved." : "Too late: it was sent.", code: "sent" }, { status: 409 });
}
