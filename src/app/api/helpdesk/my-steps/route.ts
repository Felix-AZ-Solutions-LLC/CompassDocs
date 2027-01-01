// GET /api/helpdesk/my-steps → { mine, team, more } (lib/helpdesk/my-work-shared HdMyWork)
//     Every open step of a request and checklist item that is the caller's, and the ones in their teams nobody has.
//     Late first. An item or step that is theirs on a ticket they can't open comes with its words and the ticket's
//     number and subject, and no more. Helpdesk 1.43.0 (lib/helpdesk/checklist-items myWork).

import { NextResponse } from "next/server";
import { helpdeskGate } from "@/lib/helpdesk/access";
import { myWork } from "@/lib/helpdesk/checklist-items";

export const dynamic = "force-dynamic";

export async function GET() {
  const gate = await helpdeskGate("agent");
  if (gate instanceof NextResponse) return gate;
  return NextResponse.json(await myWork(gate), { headers: { "Cache-Control": "no-store" } });
}
