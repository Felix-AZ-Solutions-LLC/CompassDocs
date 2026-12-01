// GET  /api/helpdesk/admin/portal/notices → { notices, topics }
// POST /api/helpdesk/admin/portal/notices  NoticeInput → 201 { notice, unknown_requests }
//
// Desk settings → Customer portal → Notices (1.23.0, the front door):
// announcements and maintenance notices on the Help Center, separate from
// core's internal announcements. Each is shown from its start (or at once)
// until its end or until someone ends it, on the home and, when it names
// topics, on those topics' pages and articles; linked requests show "Part
// of …" on Your requests. `topics` names the public categories the
// selection can link (the Help Center's rule run as if it were on).
// Desk capability settings.manage. Audited as helpdesk.portal.notice_*.

import { NextResponse } from "next/server";
import { audit, actorFrom, ipFrom } from "@/lib/audit";
import { readJson } from "@/lib/helpdesk/access";
import { hdCapGate } from "@/lib/helpdesk/roles";
import { badRequest } from "@/lib/helpdesk/routes";
import { getHelpCentreSettings, helpCentreAdminCategories } from "@/lib/helpdesk/help-centre";
import { cleanNoticeInput, createNotice, listNotices } from "@/lib/helpdesk/help-front";

export const dynamic = "force-dynamic";

export async function GET() {
  const gate = await hdCapGate("settings.manage");
  if (gate instanceof NextResponse) return gate;
  const [notices, cats] = await Promise.all([listNotices(), helpCentreAdminCategories(await getHelpCentreSettings()).catch(() => [])]);
  return NextResponse.json({ notices, topics: cats.map((c) => ({ key: c.key, name: c.name })) });
}

export async function POST(req: Request) {
  const gate = await hdCapGate("settings.manage");
  if (gate instanceof NextResponse) return gate;
  const b = await readJson(req, 16 * 1024);
  const input = cleanNoticeInput(b);
  if (!input.ok) return badRequest(input.error);
  const { notice, unknownRequests } = await createNotice(input.value, gate.id);
  await audit({
    actor: actorFrom(gate),
    action: "helpdesk.portal.notice_created",
    targetType: "helpdesk_portal_notice",
    targetId: notice.id,
    targetLabel: notice.title,
    details: { kind: notice.kind, starts_at: notice.starts_at, ends_at: notice.ends_at, topics: notice.topics.length, requests: notice.requests.length },
    ip: ipFrom(req),
  });
  return NextResponse.json({ notice, unknown_requests: unknownRequests }, { status: 201 });
}
