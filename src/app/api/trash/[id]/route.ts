import { NextResponse } from "next/server";
import { getDocument, restoreDocument, purgeDocument, getTrashedDocumentSpaceId } from "@/lib/db";
import { apiGuard } from "@/lib/api-auth";
import { audit, actorFrom, ipFrom } from "@/lib/audit";
import { canEditSpace, scopeAllows, spaceScopeFor } from "@/lib/access";
import type { SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";

// Restore a trashed document back to its space. Editors and up, with edit
// rights on the space it returns to.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("editor", "document.restore");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;

  const { id } = await params;
  const spaceId = await getTrashedDocumentSpaceId(Number(id));
  if (!spaceId) return NextResponse.json({ error: "Not found in Trash." }, { status: 404 });
  // canEditSpace is visibility-blind (see access.ts), so check space scope
  // first — otherwise an editor could restore documents into a private space
  // they cannot see.
  if (!scopeAllows(await spaceScopeFor(user), spaceId)) {
    return NextResponse.json({ error: "Not found in Trash." }, { status: 404 });
  }
  if (!(await canEditSpace(user, spaceId))) {
    return NextResponse.json(
      { error: "You don't have edit access to this space." },
      { status: 403 }
    );
  }

  const ok = await restoreDocument(Number(id));
  if (!ok) return NextResponse.json({ error: "Not found in Trash." }, { status: 404 });
  // 1.29.0: from the Trash and from a notice's Undo alike (it was never logged before).
  await audit({
    actor: actorFrom(user),
    action: "document.restore",
    targetType: "document",
    targetId: Number(id),
    targetLabel: (await getDocument(Number(id)))?.title,
    ip: ipFrom(req),
  });
  return NextResponse.json({ ok: true });
}

// Permanently delete a trashed document (irreversible). Admins only.
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("admin", "document.purge");
  if (gate instanceof NextResponse) return gate;

  const { id } = await params;
  const ok = await purgeDocument(Number(id));
  if (!ok) return NextResponse.json({ error: "Not found in Trash." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
