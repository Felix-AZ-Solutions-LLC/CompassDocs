// POST /api/helpdesk/admin/request-types/reorder   { id, before } or { id, after }   the id of the type beside it
// 1.29.14: the order the types show in Get help, the customer portal and the desk's pickers. The
// neighbor is named, never a number, so two people moving at once each get what they asked. Both must
// be types the caller manages: theirs swap places among the positions they already hold, and the ones
// they can't change (other departments', All departments') keep theirs. Answers `back`, the same request that
// puts it where it was, for Undo. Audited as helpdesk.request_type.reordered.

import { NextResponse } from "next/server";
import { audit, actorFrom, ipFrom } from "@/lib/audit";
import { readJson } from "@/lib/helpdesk/access";
import { withTx } from "@/lib/helpdesk/db-core";
import { moveRequestTypeTx } from "@/lib/helpdesk/request-types";
import { deskDepartmentGate, mayManageDept } from "@/lib/helpdesk/desk-departments";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const g = await deskDepartmentGate("request_types");
  if (g instanceof NextResponse) return g;
  const body = await readJson<{ id?: unknown; before?: unknown; after?: unknown }>(req, 1024);
  const n = (v: unknown) => (Number.isInteger(v) && (v as number) > 0 ? (v as number) : null);
  const id = n(body?.id);
  const before = n(body?.before);
  const after = n(body?.after);
  const beside = before ?? after;
  if (!id || !beside || (before && after) || id === beside) {
    return NextResponse.json({ error: "Send the request type and the one it goes before or after." }, { status: 400 });
  }
  const moved = await withTx((c) => moveRequestTypeTx(c, id, before ? { before } : { after: beside }, (t) => mayManageDept(g.access, t.desk_department_id)));
  if (!moved) return NextResponse.json({ error: "One of the two was deleted, or isn't yours to move. Reload to see the order now." }, { status: 409 });
  if (moved.changed) {
    await audit({
      actor: actorFrom(g.user),
      action: "helpdesk.request_type.reordered",
      targetType: "helpdesk_request_type",
      targetId: id,
      targetLabel: moved.title,
      details: before ? { before } : { after: beside },
      ip: ipFrom(req),
    });
  }
  return NextResponse.json({ ok: true, moved: moved.changed, ...(moved.back ? { back: moved.back } : {}) });
}
