import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { answer, notFound, pathId } from "@/lib/handbook-api";
import { findInHandbook } from "@/lib/handbook-search";

export const dynamic = "force-dynamic";

// Find inside one handbook (1.29.9).
//
//   GET ?q= → { documents: FoundDocument[] }: the handbook's documents that
//       have the words, best first, each with up to three places. The list
//       searched is what the caller reads in this handbook and nothing else.
//       404 for a handbook they can't open.

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, ctx: Ctx) {
  const gate = await apiGuard("viewer");
  if (gate instanceof NextResponse) return gate;
  const id = pathId((await ctx.params).id);
  if (!id) return notFound();
  const q = new URL(req.url).searchParams.get("q") ?? "";
  return answer(async () => ({ documents: await findInHandbook(gate, id, q) }));
}
