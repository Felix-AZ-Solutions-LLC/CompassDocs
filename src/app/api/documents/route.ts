import { NextResponse } from "next/server";
import { createDocument, getSpaceBySlug, listSpaces } from "@/lib/db";
import { mailOrigin } from "@/lib/workspace-origin";
import { apiGuard } from "@/lib/api-auth";
import { audit, actorFrom, ipFrom } from "@/lib/audit";
import { notifyWebhooks } from "@/lib/webhooks";
import { notifySpaceSubscribers } from "@/lib/subscriptions";
import { canPublishDirectly, spaceScopeFor, scopeAllows, canEditSpace } from "@/lib/access";
import { readFacts, setPolicyFacts } from "@/lib/document-details";
import type { DocType, DocStatus, SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";

const TYPES: DocType[] = ["sop", "technical", "policy", "knowledge"];
const STATUSES: DocStatus[] = ["draft", "published"];

function normalizeTags(input: unknown): string[] {
  if (Array.isArray(input)) return input.map((t) => String(t).trim()).filter(Boolean);
  if (typeof input === "string")
    return input
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
  return [];
}

export async function POST(req: Request) {
  const gate = await apiGuard("editor", "document.create");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const title = String(body?.title ?? "").trim();
  if (!title) return NextResponse.json({ error: "Title is required." }, { status: 400 });

  const scope = await spaceScopeFor(user);
  let spaceId: number | undefined;
  if (body?.space_id) spaceId = Number(body.space_id);
  else if (body?.space_slug) spaceId = (await getSpaceBySlug(String(body.space_slug)))?.id;
  if (!spaceId) spaceId = (await listSpaces(scope))[0]?.id;
  if (!spaceId || !scopeAllows(scope, spaceId)) {
    return NextResponse.json({ error: "No space available." }, { status: 400 });
  }
  if (!(await canEditSpace(user, spaceId))) {
    return NextResponse.json(
      { error: "You don't have edit access to this space." },
      { status: 403 }
    );
  }

  const type: DocType = TYPES.includes(body?.type) ? body.type : "knowledge";
  const requested: DocStatus = STATUSES.includes(body?.status) ? body.status : "draft";

  // Editors in strict mode can't publish directly — new docs start as drafts.
  const canPublish = await canPublishDirectly(user, spaceId);
  const status: DocStatus = requested === "published" && !canPublish ? "draft" : requested;

  // In short and Applies to, checked before anything is made, as in a save of
  // one that exists: whoever may not publish made a draft just now.
  const facts = readFacts(body, { status }, canPublish);
  if (facts.refusal) return NextResponse.json({ error: facts.refusal.error }, { status: facts.refusal.status });

  const doc = await createDocument({
    space_id: spaceId,
    title,
    type,
    status,
    content: String(body?.content ?? ""),
    summary: String(body?.summary ?? "").trim(),
    tags: normalizeTags(body?.tags),
    author: user.name || user.username,
    category_id: Number.isInteger(body?.category_id) ? body.category_id : null,
    cover: body?.cover === true,
  });
  if (Object.keys(facts.changes).length > 0) {
    await setPolicyFacts(doc.id, facts.changes);
    Object.assign(doc, facts.changes);
  }

  // Nested pages: optional parent (validated — same space, depth cap, no
  // branches). Only honored when the feature is enabled. The doc is already
  // created at this point, so a bad parent degrades to a warning, not a 400.
  let parentWarning: string | undefined;
  if (Number.isInteger(body?.parent_id)) {
    const { getAppSettings } = await import("@/lib/settings-store");
    if ((await getAppSettings()).nested_pages_enabled) {
      const { setParent } = await import("@/lib/doc-tree");
      parentWarning = await setParent(doc.id, Number(body.parent_id));
      if (!parentWarning) doc.parent_id = Number(body.parent_id);
    }
  }

  if (status === "published") {
    void notifyWebhooks("document.published", {
      title: doc.title,
      actor: user.name || user.username,
      url: `${await mailOrigin()}/doc/${doc.id}`,
      spaceId: doc.space_id,
      spaceName: doc.space_name,
    });
    void notifySpaceSubscribers({
      spaceId: doc.space_id,
      spaceName: doc.space_name,
      docId: doc.id,
      title: doc.title,
      kind: "published",
      actorUserId: user.id,
      actorName: user.name || user.username,
      origin: await mailOrigin(),
    });
  }
  await audit({
    actor: actorFrom(user),
    action: status === "published" ? "document.publish" : "document.create",
    targetType: "document",
    targetId: doc.id,
    targetLabel: doc.title,
    details: Object.keys(facts.changes).length > 0 ? { ...facts.changes } : undefined,
    ip: ipFrom(req),
  });

  return NextResponse.json(
    { doc, downgraded: status !== requested, parentWarning, can_publish: canPublish },
    { status: 201 }
  );
}
