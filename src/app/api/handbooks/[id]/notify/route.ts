import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { answer, notFound, pathId } from "@/lib/handbook-api";
import { readersToTell, tellReaders } from "@/lib/handbook-notice";

export const dynamic = "force-dynamic";

// Telling a handbook's readers (1.29.9, lib/handbook-notice).
//
//   GET  → { people, told_at }: how many a note would reach (everyone who can
//          open the handbook once it is published, but the caller) and when
//          they were last told.
//   POST → { people, already }: a note about the change just saved, by bell
//          and email as each reader has chosen. Once per save: a second press
//          answers `already` and sends nothing. 409 on a draft. The note about
//          publishing goes with POST …/publish { publish: true, notify: true }.
//
// For someone who may edit the handbook (404 or 403 otherwise). Audited as
// handbook.readers_told.

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const gate = await apiGuard("admin", "handbook.manage");
  if (gate instanceof NextResponse) return gate;
  const id = pathId((await ctx.params).id);
  if (!id) return notFound();
  return answer(() => readersToTell(gate, id));
}

export async function POST(req: Request, ctx: Ctx) {
  const gate = await apiGuard("admin", "handbook.manage");
  if (gate instanceof NextResponse) return gate;
  const id = pathId((await ctx.params).id);
  if (!id) return notFound();
  return answer(async () => {
    const { people, already } = await tellReaders(gate, id, "changed", req);
    return { people, already };
  });
}
