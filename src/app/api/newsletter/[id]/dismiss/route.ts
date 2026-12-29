import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { dismissNewsletter, newsletterIsFor, undismissNewsletter } from "@/lib/db";
import type { SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";

// Hide a sent newsletter from this user's dashboard: the people it was sent
// to, module access or not. It stays in News.
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard();
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;

  const { id } = await params;
  const nid = Number(id);
  if (!Number.isInteger(nid) || nid < 1 || nid > 2_147_483_647 || !(await newsletterIsFor(nid, user.id))) {
    return NextResponse.json({ error: "Newsletter not found." }, { status: 404 });
  }
  await dismissNewsletter(user.id, nid);
  return NextResponse.json({ ok: true });
}

// The notice's Undo (1.29.11).
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard();
  if (gate instanceof NextResponse) return gate;
  const { id } = await params;
  await undismissNewsletter((gate as SessionUser).id, Number(id));
  return NextResponse.json({ ok: true });
}
