import { NextResponse } from "next/server";
import { getDocument, getSpaceById, updateDocument, ackSummary } from "@/lib/db";
import { mailOrigin } from "@/lib/workspace-origin";
import { apiGuard } from "@/lib/api-auth";
import { audit, actorFrom, ipFrom } from "@/lib/audit";
import { notifyWebhooks } from "@/lib/webhooks";
import { notifySpaceSubscribers } from "@/lib/subscriptions";
import { canPublishDirectly, spaceScopeFor, scopeAllows, canEditSpace } from "@/lib/access";
import { docChangedSince, placesBefore, putDocumentBack, putPlacesBack, textHash } from "@/lib/take-back";
import type { DocBefore, DocumentsBefore } from "@/lib/take-back";
import { openUndo, sealUndo, UNDO_EXPIRED } from "@/lib/undo-token";
import type { DocType, DocStatus, DocumentWithSpace, SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const TYPES: DocType[] = ["sop", "technical", "policy", "knowledge"];
const STATUSES: DocStatus[] = ["draft", "published"];
const ACTIONS = new Set(["move", "status", "type", "add_tag", "remove_tag"]);
const MAX_IDS = 200;

// Bulk metadata operations from the space table view: move, set status/type,
// add/remove a tag. Applies the same per-document rules as single-doc edits —
// space scope, edit rights, and the approval workflow (a change that affects
// live content needs publish rights; ineligible docs are skipped, not forced).
//
// Undo (1.29.0): every change but a publish answers with `undo`, a signed
// token of what each changed document was; `{ action: "undo", token }` puts
// those values back under the same rules (lib/take-back). A publish offers
// none: its notices have gone out.
export async function POST(req: Request) {
  const gate = await apiGuard("editor", "document.update");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const action = String(body?.action || "");
  if (action === "undo") return undo(req, user, body?.token);
  if (!ACTIONS.has(action)) {
    return NextResponse.json({ error: "Unknown bulk action." }, { status: 400 });
  }
  const ids: number[] = Array.isArray(body?.ids)
    ? [...new Set<number>(body.ids.map(Number).filter((n: number) => Number.isInteger(n) && n > 0))]
    : [];
  if (ids.length === 0) return NextResponse.json({ error: "No documents selected." }, { status: 400 });
  if (ids.length > MAX_IDS) {
    return NextResponse.json({ error: `At most ${MAX_IDS} documents per operation.` }, { status: 400 });
  }

  // Validate the action's parameter once, up front.
  const scope = await spaceScopeFor(user);
  let targetSpaceId: number | undefined;
  let newStatus: DocStatus | undefined;
  let newType: DocType | undefined;
  let tag: string | undefined;
  if (action === "move") {
    targetSpaceId = Number(body?.space_id);
    if (
      !Number.isInteger(targetSpaceId) ||
      !(await getSpaceById(targetSpaceId)) ||
      !scopeAllows(scope, targetSpaceId)
    ) {
      return NextResponse.json({ error: "That space isn't available." }, { status: 400 });
    }
    if (!(await canEditSpace(user, targetSpaceId))) {
      return NextResponse.json(
        { error: "You don't have edit access to the target space." },
        { status: 403 }
      );
    }
  } else if (action === "status") {
    if (!STATUSES.includes(body?.status)) {
      return NextResponse.json({ error: "Status must be draft or published." }, { status: 400 });
    }
    newStatus = body.status;
  } else if (action === "type") {
    if (!TYPES.includes(body?.type)) {
      return NextResponse.json({ error: "Unknown document type." }, { status: 400 });
    }
    newType = body.type;
  } else {
    tag = String(body?.tag || "").trim();
    if (!tag || tag.length > 40 || tag.includes(",")) {
      return NextResponse.json({ error: "A single tag (no commas, max 40 chars) is required." }, { status: 400 });
    }
  }

  const actorName = user.name || user.username;

  let updated = 0;
  const skipped: Skipped[] = [];
  const undoable = newStatus !== "published";
  const before: DocumentsBefore = { of: action, docs: [], places: action === "move" ? await placesBefore(ids) : [] };

  for (const id of ids) {
    const doc = await getDocument(id);
    const refused = await refusal(user, scope, doc, newStatus, action === "move" ? targetSpaceId : undefined);
    if (refused || !doc) {
      skipped.push({ id, title: refused === NOT_FOUND ? `#${id}` : doc?.title ?? `#${id}`, reason: refused ?? NOT_FOUND });
      continue;
    }

    let tags = doc.tags;
    if (action === "add_tag" && tag) {
      if (doc.tags.some((t) => t.toLowerCase() === tag.toLowerCase())) {
        skipped.push({ id, title: doc.title, reason: "already tagged" });
        continue;
      }
      tags = [...doc.tags, tag];
    }
    if (action === "remove_tag" && tag) {
      const next = doc.tags.filter((t) => t.toLowerCase() !== tag!.toLowerCase());
      if (next.length === doc.tags.length) {
        skipped.push({ id, title: doc.title, reason: "not tagged" });
        continue;
      }
      tags = next;
    }
    if (action === "status" && doc.status === newStatus) {
      skipped.push({ id, title: doc.title, reason: "already " + newStatus });
      continue;
    }
    if (action === "move" && doc.space_id === targetSpaceId) {
      skipped.push({ id, title: doc.title, reason: "already there" });
      continue;
    }

    // Publishing a draft that asks for read confirmations, whose text has
    // drifted from the version people confirmed, is a decision (keep or
    // re-ask, with a change note) that bulk cannot take for them. Skip it
    // and say why; the single-document publish asks the question (A2).
    if (
      action === "status" &&
      newStatus === "published" &&
      doc.ack_required === 1 &&
      doc.status !== "published"
    ) {
      const summary = await ackSummary(doc.id, { baseline: true });
      const drifted =
        !summary.baseline ||
        summary.baseline.content !== doc.content ||
        summary.baseline.title !== doc.title;
      if (drifted) {
        skipped.push({
          id: doc.id,
          title: doc.title,
          reason: "requires a re-confirmation decision; publish it individually",
        });
        continue;
      }
    }

    // Pass ONLY the fields this action changes — never a content snapshot,
    // so a concurrent editor save can't be clobbered by our stale read.
    const updatedDoc = await updateDocument(doc.id, {
      type: action === "type" ? newType : undefined,
      status: action === "status" ? newStatus : undefined,
      tags: action === "add_tag" || action === "remove_tag" ? tags : undefined,
      space_id: action === "move" ? targetSpaceId : undefined,
      author: actorName,
      versionNote: "Bulk edit",
      ackSource: "bulk",
      ackActor: { id: user.id, name: actorName },
      ackOrigin: await mailOrigin(),
    });
    updated++;
    if (undoable && updatedDoc) {
      const was: DocBefore = { id: doc.id, at: updatedDoc.updated_at, author: doc.author };
      if (action === "status") Object.assign(was, { status: doc.status, text: textHash(doc) });
      else if (action === "type") was.type = doc.type;
      else if (action === "move") Object.assign(was, { space_id: doc.space_id, category_id: doc.category_id });
      else was.tags = doc.tags;
      before.docs.push(was);
    }

    // A bulk publish is still a publish: fire the same notifications as the
    // single-document route so channels and subscribers hear about it.
    if (action === "status" && newStatus === "published" && doc.status === "draft" && updatedDoc) {
      void notifyWebhooks("document.published", {
        title: updatedDoc.title,
        actor: actorName,
        url: `${await mailOrigin()}/doc/${updatedDoc.id}`,
        spaceId: updatedDoc.space_id,
        spaceName: updatedDoc.space_name,
      });
      void notifySpaceSubscribers({
        spaceId: updatedDoc.space_id,
        spaceName: updatedDoc.space_name,
        docId: updatedDoc.id,
        title: updatedDoc.title,
        kind: "published",
        actorUserId: user.id,
        actorName,
        origin: await mailOrigin(),
      });
    }
  }

  await audit({
    actor: actorFrom(user),
    action: "document.bulk_" + action,
    targetType: "document",
    details: {
      requested: ids.length,
      updated,
      skipped: skipped.length,
      ...(targetSpaceId ? { space_id: targetSpaceId } : {}),
      ...(newStatus ? { status: newStatus } : {}),
      ...(newType ? { type: newType } : {}),
      ...(tag ? { tag } : {}),
    },
    ip: ipFrom(req),
  });

  return NextResponse.json({
    updated,
    skipped: skipped.slice(0, 50),
    ...(before.docs.length ? { undo: sealUndo("documents", user.id, before) } : {}),
  });
}

interface Skipped {
  id: number;
  title: string;
  reason: string;
}

const NOT_FOUND = "not found";

/** The rules every document of a bulk change (and of its Undo) is held to; undefined when this person may change it. */
async function refusal(
  user: SessionUser,
  scope: Awaited<ReturnType<typeof spaceScopeFor>>,
  doc: DocumentWithSpace | undefined,
  newStatus: DocStatus | undefined,
  toSpaceId?: number
): Promise<string | undefined> {
  // Invisible docs (missing, trashed, or in a space outside the caller's
  // scope) are reported as not found — same as the single-doc route.
  if (!doc || !scopeAllows(scope, doc.space_id)) return NOT_FOUND;
  if (doc.branch_of) return "draft branches can't be bulk-edited";
  if (!(await canEditSpace(user, doc.space_id))) return "no edit access";
  // The approval rule from single-doc edits: touching live content (already
  // published, or publishing now) needs publish rights. Bulk never queues
  // change requests — it skips instead, so nothing happens invisibly.
  if ((doc.status === "published" || newStatus === "published") && !(await canPublishDirectly(user, doc.space_id))) {
    return "needs publish rights";
  }
  // Moved live, or with a publish date set, it is live for the target space's readers.
  const live = doc.status === "published" || newStatus === "published" || doc.publish_at != null;
  if (toSpaceId !== undefined && toSpaceId !== doc.space_id && live && !(await canPublishDirectly(user, toSpaceId))) {
    return "needs publish rights in the target space";
  }
  return undefined;
}

/**
 * Put back what the token says each document was: the same rights as the
 * change itself, plus edit rights where a moved document returns to. A
 * document changed since stays as it is and is reported. No webhook, no
 * subscriber notice, no read-confirmation decision: the state is the one
 * people had a moment ago.
 */
async function undo(req: Request, user: SessionUser, token: unknown) {
  const before = openUndo<DocumentsBefore>(token, "documents", user.id);
  if (!before) return NextResponse.json({ error: UNDO_EXPIRED }, { status: 409 });
  const scope = await spaceScopeFor(user);
  const restored: number[] = [];
  const skipped: Skipped[] = [];
  let title = "";

  for (const was of before.docs) {
    const doc = await getDocument(was.id);
    let reason = await refusal(user, scope, doc, was.status, was.space_id);
    if (!reason && was.space_id !== undefined) {
      if (!(await getSpaceById(was.space_id)) || !scopeAllows(scope, was.space_id)) reason = "its space isn't available";
      else if (!(await canEditSpace(user, was.space_id))) reason = "no edit access to its space";
    }
    if (!reason && doc) reason = docChangedSince(doc, was);
    if (!reason && !(await putDocumentBack(was))) reason = "changed since";
    if (reason) {
      skipped.push({ id: was.id, title: !doc || reason === NOT_FOUND ? `#${was.id}` : doc.title, reason });
      continue;
    }
    restored.push(was.id);
    title = doc!.title;
  }
  const at_top = await putPlacesBack(before.places, new Set(restored));

  await audit({
    actor: actorFrom(user),
    action: "document.change_undone",
    targetType: "document",
    ...(before.docs.length === 1 && restored.length === 1 ? { targetId: restored[0], targetLabel: title } : {}),
    details: {
      change: before.of,
      restored: restored.length,
      skipped: skipped.length,
      ...(before.docs.length > 1 ? { ids: restored } : {}),
      ...(at_top ? { left_at_top_level: at_top } : {}),
    },
    ip: ipFrom(req),
  });
  return NextResponse.json({ restored: restored.length, skipped: skipped.slice(0, 50), at_top });
}
