// GET /api/helpdesk/my-messages/[id]/original?inline=1   an email the caller
//   sent, as they sent it, for the frame in Get help (lib/helpdesk/
//   email-html-own; ?images=1 shows https pictures). Only a public email the
//   caller wrote, on a request they can still see; 404 for anything else.
// helpdesk.request.

import { NextResponse } from "next/server";
import { helpdeskGate } from "@/lib/helpdesk/access";
import { hqOne } from "@/lib/helpdesk/db-core";
import { messageId, ownOriginal } from "@/lib/helpdesk/email-html-own";
import { loadTicketFor, notFound } from "@/lib/helpdesk/routes";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await helpdeskGate("request");
  if (gate instanceof NextResponse) return gate;
  const id = messageId((await params).id);
  if (!id) return notFound();
  return ownOriginal(req, id, `u${gate.id}`, async () => {
    const m = await hqOne<{ number: number }>(
      `SELECT t.number FROM hd_messages m JOIN hd_tickets t ON t.id = m.ticket_id
        WHERE m.id = $1 AND m.author_id = $2 AND m.kind = 'public' AND m.via = 'email'
          AND COALESCE(m.review_state, '') NOT IN ('pending', 'returned')`,
      [id, gate.id]
    );
    return !!m && !((await loadTicketFor(gate, String(m.number), "see")) instanceof NextResponse);
  });
}
