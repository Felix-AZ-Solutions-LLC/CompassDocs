import { NextResponse } from "next/server";
import { createSuggestion, getDocument } from "@/lib/db";
import { mailOrigin } from "@/lib/workspace-origin";
import { apiGuard } from "@/lib/api-auth";
import { notifyWebhooks } from "@/lib/webhooks";
import { canSeeDrafts, scopeAllows, spaceScopeFor, userHolds } from "@/lib/access";
import type { SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const gate = await apiGuard("viewer", "suggestion.create");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const text = String(body?.body ?? "").trim();
  if (!text) return NextResponse.json({ error: "A suggestion message is required." }, { status: 400 });

  let documentId: number | null = null;
  if (body?.document_id != null) {
    const doc = await getDocument(Number(body.document_id));
    // Tokens review F3: a suggestion is attached only to a document its
    // writer can read, by the check document feedback uses (the space, a
    // draft only with the draft right there, never a working copy). Before,
    // any id was taken: the answer told whether the document existed, the
    // suggestion landed in that space's review queue, and the webhook went
    // out with the document's title. F4: suggestion.create is a per-space
    // permission, so it is asked for this document's space.
    const visible =
      !!doc &&
      scopeAllows(await spaceScopeFor(user), doc.space_id) &&
      (doc.status !== "draft" || (await canSeeDrafts(user, doc.space_id))) &&
      !doc.branch_of &&
      (await userHolds(user, "suggestion.create", { spaceId: doc.space_id, legacyMin: "viewer" }));
    if (!doc || !visible) return NextResponse.json({ error: "Document not found." }, { status: 404 });
    documentId = doc.id;
  }

  const id = await createSuggestion({
    document_id: documentId,
    proposed_title: String(body?.proposed_title ?? "").trim(),
    body: text,
    created_by: user.id,
  });
  const doc = documentId ? await getDocument(documentId) : undefined;
  void notifyWebhooks("suggestion.created", {
    title: doc?.title || String(body?.proposed_title ?? "").trim(),
    actor: user.name || user.username,
    note: text.length > 140 ? text.slice(0, 137) + "…" : text,
    url: doc ? `${await mailOrigin()}/doc/${doc.id}` : await mailOrigin(),
    spaceId: doc?.space_id,
    spaceName: doc?.space_name,
  });
  return NextResponse.json({ ok: true, id }, { status: 201 });
}
