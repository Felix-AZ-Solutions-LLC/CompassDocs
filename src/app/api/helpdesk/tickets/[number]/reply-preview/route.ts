// POST /api/helpdesk/tickets/[number]/reply-preview  { body } → { to, subject, html }
//        1.29.8: the email this reply would send, from the same template and code (lib/helpdesk/notify previewReplyEmail),
//        for the reply box's Preview. `to` is null when the requester has no address. Nothing is stored or sent.
// Agents who work the ticket and may reply on it (tickets.reply_public or tickets.reply_needs_review). 60 a minute.

import { NextResponse } from "next/server";
import { hdRateLimited, helpdeskGate, readJson, tooMany } from "@/lib/helpdesk/access";
import { MESSAGE_LIMITS } from "@/lib/helpdesk/messages";
import { previewReplyEmail } from "@/lib/helpdesk/notify";
import { HD_FORBIDDEN, hdCan } from "@/lib/helpdesk/roles";
import { badRequest, loadTicketFor, notFound, textField } from "@/lib/helpdesk/routes";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ number: string }> }) {
  const gate = await helpdeskGate("agent");
  if (gate instanceof NextResponse) return gate;
  if (hdRateLimited(`hd-reply-preview:${gate.id}`, 60, 60_000)) return tooMany();
  const found = await loadTicketFor(gate, (await params).number, "work");
  if (found instanceof NextResponse) return found;
  const teamId = found.ticket.team_id;
  if (!(await hdCan(gate, "tickets.reply_public", { teamId })) && !(await hdCan(gate, "tickets.reply_needs_review", { teamId }))) {
    return NextResponse.json({ error: HD_FORBIDDEN }, { status: 403 });
  }
  const b = await readJson(req, 128 * 1024);
  const body = b ? textField(b.body, MESSAGE_LIMITS.body) : null;
  if (body === null) return badRequest("The message is too long.");
  const r = await previewReplyEmail(found.ticket.id, gate.name || gate.username, body);
  return r ? NextResponse.json(r, { headers: { "Cache-Control": "no-store" } }) : notFound();
}
