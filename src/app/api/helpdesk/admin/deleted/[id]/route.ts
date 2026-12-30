// POST /api/helpdesk/admin/deleted/[id]   { undo?: true }
// 1.29.14: put a deleted desk setting back (lib/helpdesk/deleted-settings). The rights are those of
// deleting it, checked again against where it was shared; anything else is a 404. `undo` is the
// notice's button: right after deleting, by the same person, it comes back exactly as it was. From
// the list a rule or a request type comes back switched off ({ off: true }). 409 with a sentence when
// its team or desk department is gone. Audited as helpdesk.<kind>.restored.

import { NextResponse } from "next/server";
import { audit, actorFrom, ipFrom } from "@/lib/audit";
import { readJson } from "@/lib/helpdesk/access";
import { hdAnyCapGate } from "@/lib/helpdesk/roles";
import { restoreDeletedSetting } from "@/lib/helpdesk/deleted-settings";
import { ALL_DELETED_SETTINGS_CAPS } from "../caps";

export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await hdAnyCapGate(ALL_DELETED_SETTINGS_CAPS);
  if (gate instanceof NextResponse) return gate;
  const raw = (await ctx.params).id;
  const id = /^\d{1,9}$/.test(raw) ? Number(raw) : 0;
  const body = await readJson(req, 1024);
  const r = await restoreDeletedSetting(gate, id, { undo: body?.undo === true });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  await audit({
    actor: actorFrom(gate),
    action: `helpdesk.${r.kind}.restored`,
    targetType: `helpdesk_${r.kind}`,
    targetId: r.id,
    targetLabel: r.title,
    details: { ...(r.off ? { off: true } : {}), ...(r.slug ? { slug: r.slug } : {}) },
    ip: ipFrom(req),
  });
  return NextResponse.json(r);
}
