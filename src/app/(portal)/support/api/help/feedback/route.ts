// POST /support/api/help/feedback  { article, helpful } → { ok }
// "Was this helpful?" on a Help Center article (1.23.0): counted without
// people, like the views (lib/helpdesk/help-front countArticleFeedback: two
// numbers per article per day; one network address counts an article once
// in 30 minutes, in memory). Only a public article counts. Same-origin, 60
// a minute per network address, 404 while the Help Center is off.

import { ipFrom } from "@/lib/audit";
import { getHelpCentreSettings, helpCentreOpen, helpJourneyLimited } from "@/lib/helpdesk/help-centre";
import { countArticleFeedback } from "@/lib/helpdesk/help-front";
import { getPortalSettings, portalNotFound, portalOriginRejection } from "@/lib/helpdesk/portal";
import { portalJson, readSmallJson } from "@/lib/helpdesk/portal-http";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const [hc, portal] = await Promise.all([getHelpCentreSettings(), getPortalSettings()]);
  if (!(await helpCentreOpen({ hc, portal }))) return portalNotFound();
  const cross = portalOriginRejection(req);
  if (cross) return cross;
  const ip = ipFrom(req) ?? "unknown";
  if (helpJourneyLimited(ip)) return portalJson({ error: "Too many requests. Wait a moment and try again." }, 429);
  const b = await readSmallJson(req, 1024);
  if (!b || typeof b.helpful !== "boolean") return portalJson({ error: "Say whether it helped." }, 400);
  return portalJson({ ok: await countArticleFeedback(Number(b.article), b.helpful, ip, { hc, portal }) });
}
