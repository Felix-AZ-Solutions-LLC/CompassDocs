// POST /support/api/requests/triage  { text }
//   → { type_id, subject, article, assisted }
// New request from free text (1.23.0, the front door): the assistant
// suggests one of the request types the portal offers and a subject; an
// article that might fix it comes from the Help Center's own search (public
// articles only). The person can always change the type. Signed in, same-
// origin (portalGate). Rate-limited per network address and per contact;
// off, paused, capped, limited or failed answers assisted: false and the
// page opens the type picker as before. The text is never stored here (it
// becomes the request's description only when the person sends it).

import { ipFrom } from "@/lib/audit";
import { getHelpCentreSettings } from "@/lib/helpdesk/help-centre";
import { getPortalAi, portalAiLimited, triageRequest } from "@/lib/helpdesk/help-front";
import { offeredTypes, portalGate } from "@/lib/helpdesk/portal";
import { portalJson, readSmallJson } from "@/lib/helpdesk/portal-http";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const gate = await portalGate(req, { write: true });
  if (gate instanceof Response) return gate;
  const b = await readSmallJson(req, 16 * 1024);
  if (!b || typeof b.text !== "string") return portalJson({ error: "Describe what you need." }, 400);
  const [hc, ai, types] = await Promise.all([getHelpCentreSettings(), getPortalAi(), offeredTypes(gate.settings)]);
  const none = { type_id: null, subject: "", article: null, assisted: false };
  if (!ai.enabled || portalAiLimited(ipFrom(req) ?? "unknown", gate.contact.id)) return portalJson(none);
  try {
    return portalJson(await triageRequest(b.text, types, { hc, portal: gate.settings, ai }));
  } catch {
    return portalJson(none);
  }
}
