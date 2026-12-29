// GET /api/helpdesk/requests/[number]/version   → { v }: a mark that changes
//   when what this person sees of the request changes (lib/helpdesk/
//   request-version). An open request page asks it (components/helpdesk/
//   help/live-request) and loads the request only when it moved.
// Helpdesk 1.29.7 (helpdesk.request). The same people as the request itself,
// 404 for anyone else. 40 a minute per person.

import { NextResponse } from "next/server";
import { hdRateLimited, helpdeskGate, tooMany } from "@/lib/helpdesk/access";
import { loadTicketFor } from "@/lib/helpdesk/routes";
import { requestVersion } from "@/lib/helpdesk/request-version";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ number: string }> }) {
  const gate = await helpdeskGate("request");
  if (gate instanceof NextResponse) return gate;
  if (hdRateLimited(`hd-version:${gate.id}`, 40, 60_000)) return tooMany();
  const found = await loadTicketFor(gate, (await params).number, "see");
  if (found instanceof NextResponse) return found;
  return NextResponse.json({ v: await requestVersion(found.ticket.id, "staff") }, { headers: { "cache-control": "no-store" } });
}
