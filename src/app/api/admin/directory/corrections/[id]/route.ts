// Answer a suggested correction (1.29.12, lib/directory-corrections):
//
//   PATCH { action: "accept", now }      put it in; `now` is the value the
//                                        editor saw, and a 409 says it changed
//         { action: "done" }             corrected some other way (in Microsoft
//                                        365, in the editor)
//         { action: "decline", answer }  why not, in a few words
//
// For whoever may edit the directory, as its people API. The person who
// suggested it is told.

import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { actorFrom, audit, ipFrom } from "@/lib/audit";
import { answerCorrection } from "@/lib/directory-corrections";
import type { CorrectionAnswer } from "@/lib/directory-corrections-shared";
import { getSetting } from "@/lib/db";
import { originForDomain } from "@/lib/workspace-origin";

export const dynamic = "force-dynamic";

const ACTIONS: CorrectionAnswer[] = ["accept", "done", "decline"];

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("admin", "directory.person_manage");
  if (gate instanceof NextResponse) return gate;
  const { id } = await params;
  const body = (await req.json().catch(() => null)) as { action?: unknown; answer?: unknown; now?: unknown } | null;
  const action = ACTIONS.find((a) => a === body?.action);
  if (!/^\d{1,9}$/.test(id) || !action) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const done = await answerCorrection(gate, Number(id), { ...body, action }, originForDomain(await getSetting("custom_domain")) ?? undefined);
  if (!done.ok) return NextResponse.json({ error: done.error }, { status: done.status });
  const about = { actor: actorFrom(gate), targetType: "directory_person", targetId: String(done.person.id), targetLabel: done.person.name, ip: ipFrom(req) };
  await audit({ ...about, action: "directory.correction_answered", details: { field: done.label, answer: action, suggestions: done.answered } });
  if (action === "accept") {
    await audit({ ...about, action: "directory.person_updated", details: { keys: [done.field], source: done.person.source, via: "suggested correction" } });
  }
  return NextResponse.json({ ok: true });
}
