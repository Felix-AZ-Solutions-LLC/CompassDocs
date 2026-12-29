// POST   /support/api/requests/[number]/sorted   "This is sorted": the customer closes their own request.
// DELETE /support/api/requests/[number]/sorted   Undo, for 15 minutes: it is as it was (lib/helpdesk/sorted).
//   → 200 { status }. 409 with the sentence to show when it can't be.
// Customer portal (1.29.7). Only the request's own contact: another
// customer's number, and one theirs was joined with, are 404s. 20 a minute
// with their replies. The audit row carries the contact's id, never their
// address (as a rating does: anonymising drops it).

import { contactTicket, portalGate, portalHookOrigin, portalNotFound, portalReplyLimited } from "@/lib/helpdesk/portal";
import { portalJson, portalNumber } from "@/lib/helpdesk/portal-http";
import { contactsOwn, markSorted, undoSorted } from "@/lib/helpdesk/sorted";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ number: string }> };

async function run(req: Request, { params }: Ctx, back: boolean): Promise<Response> {
  const gate = await portalGate(req, { write: true });
  if (gate instanceof Response) return gate;
  const { contact } = gate;
  const n = portalNumber((await params).number);
  const reached = n ? await contactTicket(contact.id, n) : undefined;
  const t = reached ? await contactsOwn(contact.id, reached.id) : undefined;
  if (!t) return portalNotFound();
  if (portalReplyLimited(contact.id)) return portalJson({ error: "Too many changes. Wait a moment and try again." }, 429);
  const by = { userId: null, contactId: contact.id, name: (contact.name || contact.email).slice(0, 200) };
  const ctx = { origin: await portalHookOrigin() };
  const r = back ? await undoSorted(t.id, by, ctx) : await markSorted(t, by, ctx);
  if (!r.ok) return portalJson({ error: r.error }, r.status);
  await audit({ actor: { name: "Customer portal" }, action: back ? "helpdesk.request.sorted_undone" : "helpdesk.request.sorted", targetType: "helpdesk_ticket", targetId: t.id, targetLabel: `#${n}`, details: { number: n, contact_id: contact.id }, ip: null });
  return portalJson({ status: r.status });
}

export const POST = (req: Request, ctx: Ctx) => run(req, ctx, false);
export const DELETE = (req: Request, ctx: Ctx) => run(req, ctx, true);
