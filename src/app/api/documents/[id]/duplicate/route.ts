// POST /api/documents/[id]/duplicate   { space_id? }: a copy, as a draft
//   (1.29.3, lib/duplicate-document). Anyone who can read the document may
//   copy it into a space they write in: this one when space_id is left out.
//   → 201 { doc: { id, title, space_id, space_name }, files, missing }

import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { canEditSpace, canSeeDrafts, scopeAllows, spaceScopeFor, userHolds } from "@/lib/access";
import { actorFrom, audit, ipFrom } from "@/lib/audit";
import { getDocument, getSpaceById, isTrainingDeckDoc } from "@/lib/db";
import { duplicateDocument } from "@/lib/duplicate-document";

export const dynamic = "force-dynamic";

const notFound = () => NextResponse.json({ error: "Not found." }, { status: 404 });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("editor", "document.create");
  if (gate instanceof NextResponse) return gate;

  const id = Number((await params).id);
  const source = Number.isInteger(id) && id > 0 && id <= 2_147_483_647 ? await getDocument(id) : undefined;
  const scope = await spaceScopeFor(gate);
  if (!source || !scopeAllows(scope, source.space_id)) return notFound();
  if (source.status === "draft" && !(await canSeeDrafts(gate, source.space_id))) return notFound();
  if (source.branch_of !== null) return NextResponse.json({ error: "This is a draft branch. Duplicate the original instead." }, { status: 400 });
  // A deck's text carries its questions with the answers, which the page leaves out for readers.
  if ((await isTrainingDeckDoc(source.id)) && !(await canEditSpace(gate, source.space_id))) {
    return NextResponse.json({ error: "This is a training deck, so only people who can edit it can duplicate it." }, { status: 403 });
  }

  const body = (await req.json().catch(() => null)) as { space_id?: unknown } | null;
  const target = body?.space_id === undefined || body.space_id === null ? source.space_id : Number(body.space_id);
  if (!Number.isInteger(target) || target <= 0 || target > 2_147_483_647 || !scopeAllows(scope, target) || !(await getSpaceById(target))) {
    return NextResponse.json({ error: "That space isn't available." }, { status: 400 });
  }
  if (!(await canEditSpace(gate, target)) || !(await userHolds(gate, "document.create", { spaceId: target }))) {
    return NextResponse.json({ error: "You don't have edit access to that space." }, { status: 403 });
  }

  const files = await userHolds(gate, "attachment.upload", { spaceId: target });
  const made = await duplicateDocument(source, { spaceId: target, actor: { id: gate.id, name: gate.name || gate.username }, files });
  await audit({
    actor: actorFrom(gate),
    action: "document.duplicate",
    targetType: "document",
    targetId: made.doc.id,
    targetLabel: made.doc.title,
    details: { from: source.id, files: made.files, ...(made.missing.length ? { files_missing: made.missing.length } : {}) },
    ip: ipFrom(req),
  });
  const { doc } = made;
  return NextResponse.json(
    { doc: { id: doc.id, title: doc.title, space_id: doc.space_id, space_name: doc.space_name }, files: made.files, missing: made.missing },
    { status: 201 }
  );
}
