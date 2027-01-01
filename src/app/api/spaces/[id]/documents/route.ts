import { NextResponse } from "next/server";
import { scopeAllows, spaceScopeFor } from "@/lib/access";
import { apiGuard } from "@/lib/api-auth";
import { getSpaceById } from "@/lib/db";
import { spaceList } from "@/lib/space-list";
import { listFor } from "@/lib/space-list-for";
import { readListQuery } from "@/lib/space-list-shared";
import type { SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";

// A space's documents, a page at a time, for the layouts of its page (1.37.0):
//
//   GET ?list=cards|table|rows|tags|index & show= type= group= sort= & offset= limit=
//     → { docs, under?, rows, next, handbooks }   (lib/space-list-shared ListPage)
//
// What the page itself would show this person, by the same rule (listFor): a
// space they can't see is not found, drafts are listed only for who may read
// them there, and handbook-only documents only for who looks after the space.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("viewer", "space.tree_read");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;
  const { id } = await params;
  const space = /^[1-9]\d{0,8}$/.test(id) ? await getSpaceById(Number(id)) : undefined;
  if (!space || !scopeAllows(await spaceScopeFor(user), space.id)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const query = readListQuery(new URL(req.url).searchParams);
  return NextResponse.json(await spaceList(await listFor(user, space.id), query, query), { headers: { "Cache-Control": "private, no-store" } });
}
