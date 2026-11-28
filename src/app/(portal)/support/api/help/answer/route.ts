// POST /support/api/help/answer  { q }
//   → { kind: "answer", id, token, paragraphs, sources, disclaimer }
//   | { kind: "none" }          no public article answers it
//   | { kind: "unavailable" }   off, paused, capped, limited or failed
// The Help Center's assistant (1.23.0, the front door): an answer grounded
// ONLY in public articles (lib/helpdesk/help-front answerForPortal, through
// publicArticleScope), with numbered citations into that list. Public: no
// sign-in. Same-origin only. 404 while the Help Center or the portal is
// off. Rate-limited per network address (an IPv6 /64) and, when signed in,
// per contact; a limited request reads as "unavailable", which the page
// shows as plain search (a silent fallback). The question is never stored.

import { ipFrom } from "@/lib/audit";
import { getHelpCentreSettings, helpCentreOpen } from "@/lib/helpdesk/help-centre";
import { answerForPortal, getPortalAi, portalAiLimited } from "@/lib/helpdesk/help-front";
import { currentPortalContact, getPortalSettings, portalNotFound, portalOriginRejection } from "@/lib/helpdesk/portal";
import { portalJson, readSmallJson } from "@/lib/helpdesk/portal-http";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const [hc, portal] = await Promise.all([getHelpCentreSettings(), getPortalSettings()]);
  if (!(await helpCentreOpen({ hc, portal }))) return portalNotFound();
  const cross = portalOriginRejection(req);
  if (cross) return cross;
  const ai = await getPortalAi();
  if (!ai.enabled) return portalJson({ kind: "unavailable" });
  const b = await readSmallJson(req, 2048);
  if (!b || typeof b.q !== "string") return portalJson({ error: "Send the question." }, 400);
  const contact = await currentPortalContact(portal).catch(() => null);
  if (portalAiLimited(ipFrom(req) ?? "unknown", contact?.id ?? null)) return portalJson({ kind: "unavailable", limited: true });
  try {
    return portalJson(await answerForPortal(b.q, { hc, portal, ai }));
  } catch {
    return portalJson({ kind: "unavailable" });
  }
}
