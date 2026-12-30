import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { jsonBody, notFound, pathId } from "@/lib/handbook-api";
import { keepHandbookPlace } from "@/lib/handbook-place";

export const dynamic = "force-dynamic";

// Where the caller stopped reading (1.29.9).
//
//   POST { doc_id, heading? } → 204: their own place in this handbook, the
//        latest only, for "Continue" on their next visit. No route reads it
//        back and nobody else ever sees it. 404 unless the published handbook
//        opens that document to them.

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: Request, ctx: Ctx) {
  const gate = await apiGuard("viewer");
  if (gate instanceof NextResponse) return gate;
  const id = pathId((await ctx.params).id);
  if (!id || id > 2147483647) return notFound();
  const b = await jsonBody(req);
  if ("denied" in b) return b.denied;
  const { doc_id, heading } = (b.body ?? {}) as { doc_id?: unknown; heading?: unknown };
  if (typeof doc_id !== "number" || !Number.isSafeInteger(doc_id) || doc_id <= 0 || doc_id > 2147483647) {
    return NextResponse.json({ error: "'doc_id' must be a document id." }, { status: 400 });
  }
  if (heading !== undefined && typeof heading !== "string") return NextResponse.json({ error: "'heading' must be text." }, { status: 400 });
  if (!(await keepHandbookPlace(gate.id, id, doc_id, (heading ?? "").replace(/\0/g, "")))) return notFound();
  return new NextResponse(null, { status: 204 });
}
