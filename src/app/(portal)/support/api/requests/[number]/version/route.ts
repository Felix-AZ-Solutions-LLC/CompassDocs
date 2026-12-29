// GET /support/api/requests/[number]/version   → { v }: a mark that changes
//   when what this customer sees of their request changes (lib/helpdesk/
//   request-version: never an internal note or a held reply). The open page
//   asks it and refreshes only when it moved.
// Customer portal (1.29.7). Their own requests only, 404 otherwise. 40 a
// minute per contact. Asking doesn't keep them signed in: a page left open
// on a shared computer still runs out.

import { contactTicket, portalGate, portalNotFound } from "@/lib/helpdesk/portal";
import { portalJson, portalNumber } from "@/lib/helpdesk/portal-http";
import { requestVersion } from "@/lib/helpdesk/request-version";
import { hdRateLimited } from "@/lib/helpdesk/access";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ number: string }> }) {
  const gate = await portalGate(req, { quiet: true });
  if (gate instanceof Response) return gate;
  if (hdRateLimited(`portal-version:${gate.contact.id}`, 40, 60_000)) return portalJson({ error: "Too many requests. Wait a moment and try again." }, 429);
  const n = portalNumber((await params).number);
  const t = n ? await contactTicket(gate.contact.id, n) : undefined;
  if (!t) return portalNotFound();
  return portalJson({ v: await requestVersion(t.id, "customer") });
}
