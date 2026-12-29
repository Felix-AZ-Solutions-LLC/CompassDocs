// GET  /api/helpdesk/tickets/[number]/hold[?h12=1] → { choices: { label, when, at }[], zone }
//        1.29.8 On hold until… (lib/helpdesk/hold-until): Tomorrow, Monday and In a week as the ticket's team opens,
//        in the agent's own time zone.
// POST /api/helpdesk/tickets/[number]/hold  { until: "YYYY-MM-DD" | ISO instant } → { ok: true }
//        On hold until then, or another day for one already on hold: out of the queue, its targets paused, back to Open
//        that morning or as soon as the customer writes. 400 for a day that has passed or is over a year away; 409 when
//        the ticket is solved, closed or merged. With a message: POST …/messages { then_status: "on_hold", hold_until }.
//        POST …/event/park { action: "wake" } ends it now.
// Agents who work the ticket and may change its status (tickets.change_status), as the status menu.

import { NextResponse } from "next/server";
import { actorFrom } from "@/lib/audit";
import { helpdeskGate, readJson } from "@/lib/helpdesk/access";
import { ParkError } from "@/lib/helpdesk/desk-calendar-park";
import { holdOptions, holdTime, holdUntil } from "@/lib/helpdesk/hold-until";
import { HD_FORBIDDEN, hdCan } from "@/lib/helpdesk/roles";
import { badRequest, loadTicketFor, originOf } from "@/lib/helpdesk/routes";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ number: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const gate = await helpdeskGate("agent");
  if (gate instanceof NextResponse) return gate;
  const found = await loadTicketFor(gate, (await params).number, "work");
  if (found instanceof NextResponse) return found;
  return NextResponse.json(await holdOptions(gate.id, found.ticket.team_id, new URL(req.url).searchParams.get("h12") === "1"));
}

export async function POST(req: Request, { params }: Ctx) {
  const gate = await helpdeskGate("agent");
  if (gate instanceof NextResponse) return gate;
  const found = await loadTicketFor(gate, (await params).number, "work");
  if (found instanceof NextResponse) return found;
  if (!(await hdCan(gate, "tickets.change_status", { teamId: found.ticket.team_id }))) return NextResponse.json({ error: HD_FORBIDDEN }, { status: 403 });
  const b = await readJson(req, 1024);
  if (!b) return badRequest('Send { until: "YYYY-MM-DD" }.');
  try {
    const at = await holdTime(b.until, gate.id, found.ticket.team_id);
    await holdUntil(found.ticket.id, { id: gate.id, name: gate.name || gate.username, role: actorFrom(gate).role ?? null }, at, { origin: originOf(req) });
  } catch (e) {
    if (e instanceof ParkError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
  return NextResponse.json({ ok: true });
}
