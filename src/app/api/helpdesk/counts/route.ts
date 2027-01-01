// GET /api/helpdesk/counts   the desk rail's view and team counts and the
//   headline tiles (open, overdue, first-reply median, satisfaction) in the
//   caller's scope → HdCounts. 1.41.0: counted in cards, as the person's lists
//   show them (lib/helpdesk/queue-cards).
// Helpdesk 1.19.0 (helpdesk.agent).

import { NextResponse } from "next/server";
import { helpdeskGate } from "@/lib/helpdesk/access";
import { queueCardsFor } from "@/lib/helpdesk/queue-cards";
import { countViews } from "@/lib/helpdesk/tickets";

export const dynamic = "force-dynamic";

export async function GET() {
  const gate = await helpdeskGate("agent");
  if (gate instanceof NextResponse) return gate;
  return NextResponse.json(await countViews(gate, await queueCardsFor(gate.id)));
}
