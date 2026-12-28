// GET /support/api/messages/[id]/original?inline=1   an email the contact
//   sent, as they sent it, for the frame on their request's page (lib/
//   helpdesk/email-html-own; ?images=1 shows https pictures). Only a public
//   email of their own on a request they can read; 404 for anything else.
// Customer portal.

import { messageId, ownOriginal } from "@/lib/helpdesk/email-html-own";
import { contactOwnEmail, portalGate, portalNotFound } from "@/lib/helpdesk/portal";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await portalGate(req);
  if (gate instanceof Response) return gate;
  const id = messageId((await params).id);
  if (!id) return portalNotFound();
  return ownOriginal(req, id, `c${gate.contact.id}`, () => contactOwnEmail(gate.contact, id));
}
