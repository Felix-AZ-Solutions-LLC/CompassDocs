// GET /api/helpdesk/tickets/[number]/why   → { runs: TicketWhy[] } (lib/helpdesk/rules-page-shared)
// "Why did this happen?": the rules that ran on this ticket in the last 30 days, newest first, each
// with what held and what it did, in that day's words. 1.44.0. Agents who can work the ticket; `key`
// (the way to the rule) only for someone who may open it on the Rules page.

import { NextResponse } from "next/server";
import { helpdeskGate } from "@/lib/helpdesk/access";
import { loadTicketFor } from "@/lib/helpdesk/routes";
import { ticketWhy } from "@/lib/helpdesk/rules-page";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ number: string }> }) {
  const gate = await helpdeskGate("agent");
  if (gate instanceof NextResponse) return gate;
  const loaded = await loadTicketFor(gate, (await ctx.params).number, "work");
  if (loaded instanceof NextResponse) return loaded;
  return NextResponse.json({ runs: await ticketWhy(gate, loaded.ticket.id) });
}
