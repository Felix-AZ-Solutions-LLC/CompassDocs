// GET /api/helpdesk/tickets/[number]/steps → HdStepsView
// The steps of a request (or of the request a step's ticket belongs to, with
// `here` on that step): the Steps tab (lib/helpdesk/steps-view). 404 when the
// ticket has no workflow, or the viewer works none of it. Helpdesk 1.41.0.

import { NextResponse } from "next/server";
import { helpdeskGate } from "@/lib/helpdesk/access";
import { getStepsView } from "@/lib/helpdesk/steps-view";
import { parseTicketNumber } from "@/lib/helpdesk/tickets";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ number: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const gate = await helpdeskGate("agent");
  if (gate instanceof NextResponse) return gate;
  const number = parseTicketNumber((await params).number);
  const view = number === null ? null : await getStepsView(gate, number);
  if (!view) return NextResponse.json({ error: "Not found." }, { status: 404 });
  return NextResponse.json(view);
}
