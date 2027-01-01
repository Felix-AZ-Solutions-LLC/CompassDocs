// PATCH /api/helpdesk/checklist-items/[id]   → { item }
//       { done } | { cant: "why" | null } | { note } | { assignee_id: id | null | "owner" } | { team_id } | { due }
//       One checklist item, by someone who works its ticket (or its step), or whose item it is: theirs by name, or
//       their team's. Who has only the item may tick it, note on it, say it can't be done, take it and give it back;
//       anything else is 403, and the ticket stays closed to them. 404 for everyone else. Audited as every tick is.
// Helpdesk 1.43.0 (lib/helpdesk/checklist-items), for My steps.

import { NextResponse } from "next/server";
import { ipFrom } from "@/lib/audit";
import { helpdeskGate, readJson } from "@/lib/helpdesk/access";
import { changeItemAs, checkItemPatch, itemFor } from "@/lib/helpdesk/checklist-items";
import { ChecklistError } from "@/lib/helpdesk/checklists";
import { badRequest, notFound } from "@/lib/helpdesk/routes";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  const gate = await helpdeskGate("agent");
  if (gate instanceof NextResponse) return gate;
  const ref = await itemFor(gate, (await params).id);
  if (!ref) return notFound();
  const patch = checkItemPatch(await readJson(req, 16 * 1024));
  if (!patch.ok) return badRequest(patch.error);
  try {
    return NextResponse.json({ item: await changeItemAs(gate, ref, patch.value, { ip: ipFrom(req) }) });
  } catch (e) {
    if (e instanceof ChecklistError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
