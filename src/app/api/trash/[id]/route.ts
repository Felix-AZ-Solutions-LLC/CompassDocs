import { NextResponse } from "next/server";
import { getTrashedDocument } from "@/lib/db";
import { apiGuard } from "@/lib/api-auth";
import { ipFrom } from "@/lib/audit";
import { mayPreview, NOT_IN_TRASH, purgeFromTrash, restoreFromTrash, type TrashAnswer } from "@/lib/trash";
import type { SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";

const answer = (r: TrashAnswer) => (r.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: r.error }, { status: r.status }));

// What a trashed document says, for the preview (1.29.5): for whoever may
// read a draft in its space, and to anyone else it isn't there.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("editor", "document.restore");
  if (gate instanceof NextResponse) return gate;
  const doc = await getTrashedDocument(Number((await params).id));
  if (!doc || !(await mayPreview(gate as SessionUser, doc.space_id))) return NextResponse.json({ error: NOT_IN_TRASH }, { status: 404 });
  return NextResponse.json({
    doc: { id: doc.id, title: doc.title, type: doc.type, status: doc.status, summary: doc.summary, content: doc.content, author: doc.author, updated_at: doc.updated_at },
  });
}

// Restore a trashed document back to its space. Editors and up, with edit
// rights on the space it returns to.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("editor", "document.restore");
  if (gate instanceof NextResponse) return gate;
  return answer(await restoreFromTrash(gate as SessionUser, Number((await params).id), ipFrom(req)));
}

// Permanently delete a trashed document (irreversible). Admins only.
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("admin", "document.purge");
  if (gate instanceof NextResponse) return gate;
  return answer(await purgeFromTrash(gate as SessionUser, Number((await params).id), ipFrom(req)));
}
