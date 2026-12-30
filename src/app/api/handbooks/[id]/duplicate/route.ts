import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { answer, jsonBody, notFound, pathId } from "@/lib/handbook-api";
import { duplicateHandbook, HANDBOOK_TITLE_MAX, HANDBOOK_TITLE_REQUIRED, normaliseHandbookTitle } from "@/lib/handbooks";

export const dynamic = "force-dynamic";

// A copy of a handbook, as a draft (1.29.9).
//
//   POST { title } → 201 { handbook, left_out }: the introduction, the owner
//        and audience, the confirmation switches, the sections and their
//        documents. Never its confirmations, its published state, what its
//        readers were told, or its address. `left_out` counts documents that
//        couldn't come along (unpublished, retired, or in a space the caller
//        can't add from). For someone who may edit the original (404 or 403
//        otherwise). Audited as handbook.duplicated.

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: Request, ctx: Ctx) {
  const gate = await apiGuard("admin", "handbook.manage");
  if (gate instanceof NextResponse) return gate;
  const id = pathId((await ctx.params).id);
  if (!id) return notFound();
  const b = await jsonBody(req);
  if ("denied" in b) return b.denied;
  const title = normaliseHandbookTitle((b.body as { title?: unknown } | null)?.title);
  if (!title || title.length > HANDBOOK_TITLE_MAX) return NextResponse.json({ error: HANDBOOK_TITLE_REQUIRED }, { status: 400 });
  return answer(() => duplicateHandbook(gate, id, { title }, req), 201);
}
