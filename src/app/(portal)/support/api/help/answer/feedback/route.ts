// POST /support/api/help/answer/feedback  { id, token, helpful } → { ok }
// "Did this answer it?" on the assistant's answer (1.23.0): one Yes or No
// per answer, from the browser that holds the answer's token (only its
// hash is kept). Counts only: no question, contact or address is stored.
// Same-origin, 60 a minute per network address, 404 while the Help Center
// is off.

import { ipFrom } from "@/lib/audit";
import { helpCentreOpen, helpJourneyLimited } from "@/lib/helpdesk/help-centre";
import { voteOnAnswer } from "@/lib/helpdesk/help-front";
import { portalNotFound, portalOriginRejection } from "@/lib/helpdesk/portal";
import { portalJson, readSmallJson } from "@/lib/helpdesk/portal-http";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!(await helpCentreOpen())) return portalNotFound();
  const cross = portalOriginRejection(req);
  if (cross) return cross;
  if (helpJourneyLimited(ipFrom(req) ?? "unknown")) return portalJson({ error: "Too many requests. Wait a moment and try again." }, 429);
  const b = await readSmallJson(req, 1024);
  if (!b || typeof b.helpful !== "boolean") return portalJson({ error: "Say whether it helped." }, 400);
  return portalJson({ ok: await voteOnAnswer(Number(b.id), b.token, b.helpful) });
}
