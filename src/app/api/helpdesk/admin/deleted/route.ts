// GET /api/helpdesk/admin/deleted?kind=macro|automation|request_type|workflow|canned
// 1.29.14: the desk settings deleted in the last 30 days that this person may put back
// (lib/helpdesk/deleted-settings): their name, who deleted them and when. Whoever could delete
// one can see it here; someone else's own macro or canned response is never listed.

import { NextResponse } from "next/server";
import { hdAnyCapGate } from "@/lib/helpdesk/roles";
import { listDeletedSettings } from "@/lib/helpdesk/deleted-settings";
import { DELETED_SETTING_KINDS, type DeletedSettingKind } from "@/lib/helpdesk/deleted-settings-shared";
import { DELETED_SETTINGS_CAPS } from "./caps";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const kind = new URL(req.url).searchParams.get("kind") as DeletedSettingKind;
  if (!DELETED_SETTING_KINDS.includes(kind)) return NextResponse.json({ error: "Say which kind of setting." }, { status: 400 });
  const gate = await hdAnyCapGate([...DELETED_SETTINGS_CAPS[kind]]);
  if (gate instanceof NextResponse) return gate;
  return NextResponse.json({ deleted: await listDeletedSettings(gate, kind) });
}
