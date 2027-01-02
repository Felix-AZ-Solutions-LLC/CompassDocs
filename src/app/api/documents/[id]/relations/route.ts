import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { draftScopeFor, spaceScopeFor, canEditSpace } from "@/lib/access";
import { visibleDoc } from "@/lib/visible-doc";
import { actorFrom, audit, ipFrom } from "@/lib/audit";
import { relationsFor, addRelation, removeRelation, RELATION_KINDS } from "@/lib/relations";
import type { LinkRecord, RelationKind } from "@/lib/relations";
import { findScopeFor } from "@/lib/handbook-visibility";
import type { NextRequest } from "next/server";
import type { SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";

// Typed document relationships. Viewing follows document visibility; managing
// requires the editor role plus edit rights on the document's space. The
// "direction" field controls which side of a directional kind this doc is on:
// "out" = this doc → target (this doc is a procedure for the target),
// "in"  = target → this doc (the target is a procedure for this doc).
// Handbooks 1.18.0 (H6): the list leaves out handbook-only documents the
// caller does not look after, as the document page's Related does.

/** The audit row of a link made or taken away here, in the connector's words (lib/mcp/link-tool). */
function record(req: NextRequest, user: SessionUser, doc: { id: number; title: string }, change: "link_added" | "link_removed", link: LinkRecord) {
  return audit({
    actor: actorFrom(user),
    action: "document.update",
    targetType: "document",
    targetId: doc.id,
    targetLabel: doc.title,
    details: { [change]: link },
    ip: ipFrom(req),
  });
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("viewer", "document.relation_read");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;
  const { id } = await params;
  const doc = await visibleDoc(user, Number(id));
  if (!doc) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const relations = await relationsFor(
    doc.id,
    await spaceScopeFor(user),
    await draftScopeFor(user),
    await findScopeFor(user) // Handbooks 1.18.0 (H6)
  );
  return NextResponse.json({ relations });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("editor", "document.relation_manage");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;
  const { id } = await params;
  const doc = await visibleDoc(user, Number(id));
  if (!doc) return NextResponse.json({ error: "Not found." }, { status: 404 });
  if (!(await canEditSpace(user, doc.space_id))) {
    return NextResponse.json({ error: "You don't have edit access to this space." }, { status: 403 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const kind = RELATION_KINDS.find((k) => k.kind === body?.kind)?.kind as RelationKind | undefined;
  if (!kind) return NextResponse.json({ error: "Unknown relation kind." }, { status: 400 });

  const target = await visibleDoc(user, Number(body?.target_id));
  if (!target) return NextResponse.json({ error: "Target document not found." }, { status: 404 });
  if (target.id === doc.id) {
    return NextResponse.json({ error: "A document can't relate to itself." }, { status: 400 });
  }

  // Directional kinds can be authored from either side.
  const direction = body?.direction === "in" ? "in" : "out";
  const [from, to] = direction === "in" ? [target.id, doc.id] : [doc.id, target.id];
  const created = await addRelation(from, to, kind, user.id);
  if (!created) {
    return NextResponse.json({ error: "These documents are already linked this way." }, { status: 409 });
  }
  await record(req, user, doc, "link_added", { kind, target_id: target.id, target: target.title, direction });
  const relations = await relationsFor(
    doc.id,
    await spaceScopeFor(user),
    await draftScopeFor(user),
    await findScopeFor(user) // Handbooks 1.18.0 (H6)
  );
  return NextResponse.json({ ok: true, relations }, { status: 201 });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("editor", "document.relation_manage");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;
  const { id } = await params;
  const doc = await visibleDoc(user, Number(id));
  if (!doc) return NextResponse.json({ error: "Not found." }, { status: 404 });
  if (!(await canEditSpace(user, doc.space_id))) {
    return NextResponse.json({ error: "You don't have edit access to this space." }, { status: 403 });
  }

  const rid = Number(req.nextUrl.searchParams.get("rid"));
  const was = rid ? await removeRelation(rid, doc.id) : null;
  if (!was) return NextResponse.json({ error: "Link not found." }, { status: 404 });
  await record(req, user, doc, "link_removed", was);
  const relations = await relationsFor(
    doc.id,
    await spaceScopeFor(user),
    await draftScopeFor(user),
    await findScopeFor(user) // Handbooks 1.18.0 (H6)
  );
  return NextResponse.json({ ok: true, relations });
}
