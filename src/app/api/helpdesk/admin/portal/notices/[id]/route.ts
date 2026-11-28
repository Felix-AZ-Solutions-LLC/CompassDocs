// PATCH  /api/helpdesk/admin/portal/notices/[id]  NoticeInput | { ended: boolean } → { notice, unknown_requests? }
// DELETE /api/helpdesk/admin/portal/notices/[id]                              → { ok }
//
// One Help Center notice (1.23.0): change it, end it now (it stops showing
// at once) or bring it back, or delete it. Desk capability settings.manage.
// Audited as helpdesk.portal.notice_updated, _ended and _deleted.

import { NextResponse } from "next/server";
import { audit, actorFrom, ipFrom } from "@/lib/audit";
import { readJson } from "@/lib/helpdesk/access";
import { hdCapGate } from "@/lib/helpdesk/roles";
import { badRequest } from "@/lib/helpdesk/routes";
import { cleanNoticeInput, deleteNotice, endNotice, getNotice, updateNotice } from "@/lib/helpdesk/help-front";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

function idOf(raw: string): number | null {
  return /^[1-9]\d{0,9}$/.test(raw) && Number(raw) <= 2_147_483_647 ? Number(raw) : null;
}

export async function PATCH(req: Request, ctx: Ctx) {
  const gate = await hdCapGate("settings.manage");
  if (gate instanceof NextResponse) return gate;
  const id = idOf((await ctx.params).id);
  const before = id ? await getNotice(id) : null;
  if (!id || !before) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const b = await readJson(req, 16 * 1024);
  if (!b) return badRequest("Send the notice as JSON.");
  if (typeof b.ended === "boolean" && Object.keys(b).length === 1) {
    const notice = await endNotice(id, b.ended);
    await audit({ actor: actorFrom(gate), action: "helpdesk.portal.notice_ended", targetType: "helpdesk_portal_notice", targetId: id, targetLabel: before.title, details: { ended: b.ended }, ip: ipFrom(req) });
    return NextResponse.json({ notice });
  }
  const input = cleanNoticeInput(b);
  if (!input.ok) return badRequest(input.error);
  const r = await updateNotice(id, input.value);
  if (!r) return NextResponse.json({ error: "Not found." }, { status: 404 });
  await audit({ actor: actorFrom(gate), action: "helpdesk.portal.notice_updated", targetType: "helpdesk_portal_notice", targetId: id, targetLabel: r.notice.title, ip: ipFrom(req) });
  return NextResponse.json({ notice: r.notice, unknown_requests: r.unknownRequests });
}

export async function DELETE(req: Request, ctx: Ctx) {
  const gate = await hdCapGate("settings.manage");
  if (gate instanceof NextResponse) return gate;
  const id = idOf((await ctx.params).id);
  const before = id ? await getNotice(id) : null;
  if (!id || !before || !(await deleteNotice(id))) return NextResponse.json({ error: "Not found." }, { status: 404 });
  await audit({ actor: actorFrom(gate), action: "helpdesk.portal.notice_deleted", targetType: "helpdesk_portal_notice", targetId: id, targetLabel: before.title, ip: ipFrom(req) });
  return NextResponse.json({ ok: true });
}
