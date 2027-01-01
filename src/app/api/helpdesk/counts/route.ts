// GET /api/helpdesk/counts   the desk rail's view and team counts and the
//   headline tiles (open, overdue, first-reply median, satisfaction) in the
//   caller's scope, and their own steps due today (1.43.0) → HdCounts. 1.41.0:
//   counted in cards, as the person's lists show them (lib/helpdesk/queue-cards).
// Helpdesk 1.19.0 (helpdesk.agent).

import { NextResponse } from "next/server";
import { helpdeskGate } from "@/lib/helpdesk/access";
import { myWorkDue } from "@/lib/helpdesk/checklist-items";
import { queueCardsFor } from "@/lib/helpdesk/queue-cards";
import { countViews } from "@/lib/helpdesk/tickets";

export const dynamic = "force-dynamic";

export async function GET() {
  const gate = await helpdeskGate("agent");
  if (gate instanceof NextResponse) return gate;
  const [counts, steps_due] = await Promise.all([queueCardsFor(gate.id).then((cards) => countViews(gate, cards)), myWorkDue(gate.id)]);
  return NextResponse.json({ ...counts, steps_due });
}
