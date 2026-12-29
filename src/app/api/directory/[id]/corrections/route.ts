// "Something here is wrong" on a profile (1.29.12, lib/directory-corrections):
//
//   POST { field, suggested, note } → 201; field "" is something else, with a
//                                     note only. A second one about the same
//                                     detail replaces the first.
//
// Whoever may read the directory, about a person they can open and a detail
// they can see. Nothing on the profile changes; the people who may edit the
// directory are told, and answer.

import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { actorFrom, audit, ipFrom } from "@/lib/audit";
import { getPersonById } from "@/lib/directory";
import { suggestCorrection } from "@/lib/directory-corrections";
import { correctionRateLimited } from "@/lib/rate-limit";
import { getSetting } from "@/lib/db";
import { originForDomain } from "@/lib/workspace-origin";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("viewer", "directory.read");
  if (gate instanceof NextResponse) return gate;
  if (correctionRateLimited(String(gate.id))) {
    return NextResponse.json({ error: "That is a lot of corrections. Wait a while and try again." }, { status: 429 });
  }
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const { id } = await params;
  const person = /^\d{1,9}$/.test(id) ? await getPersonById(Number(id)) : undefined;
  const done = await suggestCorrection(gate, person, body, originForDomain(await getSetting("custom_domain")) ?? undefined);
  if (!done.ok) return NextResponse.json({ error: done.error }, { status: done.status });
  await audit({
    actor: actorFrom(gate),
    action: "directory.correction_suggested",
    targetType: "directory_person",
    targetId: String(person!.id),
    targetLabel: person!.name,
    details: { field: done.label },
    ip: ipFrom(req),
  });
  return NextResponse.json({ ok: true }, { status: 201 });
}
