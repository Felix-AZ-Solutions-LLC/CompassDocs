import { NextResponse } from "next/server";
import { getDocument, getSpaceById, getSpaceCategory, getTrashedDocument, updateDocument, ackSummary, deleteDocument, restoreDocument } from "@/lib/db";
import { mailOrigin } from "@/lib/workspace-origin";
import { apiGuard } from "@/lib/api-auth";
import { audit, actorFrom, ipFrom } from "@/lib/audit";
import { notifyWebhooks } from "@/lib/webhooks";
import { notifySpaceSubscribers } from "@/lib/subscriptions";
import { canPublishDirectly, spaceScopeFor, scopeAllows, canEditSpace, userHolds } from "@/lib/access";
import { REVIEW_INTERVALS, setReviewSchedule } from "@/lib/reviews";
import { docChangedSince, placesBefore, putDocumentBack, putPlacesBack, putReviewBack, textHash } from "@/lib/take-back";
import type { DocBefore, DocumentsBefore } from "@/lib/take-back";
import { openUndo, sealUndo, UNDO_EXPIRED } from "@/lib/undo-token";
import type { SpaceCategory } from "@/lib/db";
import type { DocType, DocStatus, DocumentWithSpace, SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const TYPES: DocType[] = ["sop", "technical", "policy", "knowledge"];
const STATUSES: DocStatus[] = ["draft", "published"];
const ACTIONS = new Set(["move", "status", "type", "add_tag", "remove_tag", "category", "review", "trash"]);
const MAX_IDS = 200;

// Bulk metadata operations from the space table view: move, set status/type,
// add/remove a tag, and since 1.29.5 category, review schedule and Trash. Applies the same per-document rules as single-doc edits —
// space scope, edit rights, and the approval workflow (a change that affects
// live content needs publish rights; ineligible docs are skipped, not forced).
//
// Undo (1.29.0): every change but a publish answers with `undo`, a signed
// token of what each changed document was; `{ action: "undo", token }` puts
// those values back under the same rules (lib/take-back). A publish offers
// none: its notices have gone out. A document moved to the Trash is in the
// token only where this person may also restore it.
//
// Trash asks for what trashing one document asks for (document.delete_draft,
// document.delete_published for a published one), and a review schedule for
// document.review_manage, each in the document's own space.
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
  let category: SpaceCategory | null | undefined;
  let review: number | null = null;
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
  } else if (action === "category") {
    // A category is one space's: documents elsewhere are skipped.
    if (body?.category_id === null) category = null;
    else {
      category = Number.isInteger(body?.category_id) && body.category_id > 0 && body.category_id <= 2_147_483_647 ? await getSpaceCategory(body.category_id) : undefined;
      if (!category || !scopeAllows(scope, category.space_id)) {
        return NextResponse.json({ error: "That category isn't available." }, { status: 400 });
      }
    }
  } else if (action === "review") {
    if (body?.interval_days !== null && !REVIEW_INTERVALS.includes(body?.interval_days)) {
      return NextResponse.json({ error: `interval_days must be null or one of: ${REVIEW_INTERVALS.join(", ")}.` }, { status: 400 });
    }
    review = body.interval_days;
  } else if (action !== "trash") {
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
    const refused = await refusal(user, scope, doc, action, newStatus, action === "move" ? targetSpaceId : undefined);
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

    if (action === "category" && category && category.space_id !== doc.space_id) {
      skipped.push({ id, title: doc.title, reason: "in another space" });
      continue;
    }
    if (action === "category" && (doc.category_id ?? null) === (category?.id ?? null)) {
      skipped.push({ id, title: doc.title, reason: "already there" });
      continue;
    }
    if (action === "review") {
      const was = { days: doc.review_interval_days ?? null, due: stamp(doc.review_due_at), reminded: stamp(doc.review_reminded_at) };
      if (review === null && was.days === null) {
        skipped.push({ id, title: doc.title, reason: "has no review schedule" });
        continue;
      }
      await setReviewSchedule(doc.id, review);
      updated++;
      before.docs.push({ id: doc.id, at: doc.updated_at, author: doc.author, review: { ...was, now: stamp((await getDocument(doc.id))?.review_due_at) } });
      continue;
    }
    if (action === "trash") {
      if (!(await deleteDocument(doc.id, { id: user.id, name: actorName }))) {
        skipped.push({ id, title: `#${id}`, reason: NOT_FOUND });
        continue;
      }
      updated++;
      // One row each, as trashing them one at a time writes: the log is searched by document.
      await audit({ actor: actorFrom(user), action: "document.delete", targetType: "document", targetId: doc.id, targetLabel: doc.title, details: { via: "bulk", space: doc.space_name }, ip: ipFrom(req) });
      if (await userHolds(user, "document.restore", { spaceId: doc.space_id, legacyMin: "editor" })) {
        before.docs.push({ id: doc.id, at: doc.updated_at, author: doc.author, trashed: true });
      }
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
      category_id: action === "category" ? category?.id ?? null : undefined,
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
      else if (action === "category") was.category = doc.category_id ?? null;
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

  // A trash wrote one row for each document already.
  if (action !== "trash") {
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
        ...(action === "category" ? { category: category?.name ?? null } : {}),
        ...(action === "review" ? { interval_days: review } : {}),
      },
      ip: ipFrom(req),
    });
  }

  // For a trash, `undoable` says how many of them the Undo covers.
  return NextResponse.json({
    updated,
    skipped: skipped.slice(0, 50),
    ...(before.docs.length ? { undo: sealUndo("documents", user.id, before), undoable: before.docs.length } : {}),
  });
}

interface Skipped {
  id: number;
  title: string;
  reason: string;
}

const NOT_FOUND = "not found";

const stamp = (at: string | Date | null | undefined): string | null => (at == null ? null : new Date(at).toISOString());

/** The rules every document of a bulk change (and of its Undo) is held to; undefined when this person may change it. */
async function refusal(
  user: SessionUser,
  scope: Awaited<ReturnType<typeof spaceScopeFor>>,
  doc: DocumentWithSpace | undefined,
  action: string,
  newStatus: DocStatus | undefined,
  toSpaceId?: number
): Promise<string | undefined> {
  // Invisible docs (missing, trashed, or in a space outside the caller's
  // scope) are reported as not found — same as the single-doc route.
  if (!doc || !scopeAllows(scope, doc.space_id)) return NOT_FOUND;
  if (doc.branch_of) return "draft branches can't be bulk-edited";
  if (!(await canEditSpace(user, doc.space_id))) return "no edit access";
  // The two that have a right of their own, as they do one document at a time.
  if (action === "review") {
    return (await userHolds(user, "document.review_manage", { spaceId: doc.space_id, legacyMin: "editor" })) ? undefined : "needs the right to set reviews";
  }
  if (action === "trash") {
    const live = doc.status === "published";
    const may = await userHolds(user, live ? "document.delete_published" : "document.delete_draft", { spaceId: doc.space_id, legacyMin: live ? "approver" : "editor" });
    return may ? undefined : "needs the right to delete it";
  }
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
    if (was.trashed) {
      const back = await untrash(user, scope, was.id);
      if ("reason" in back) skipped.push({ id: was.id, title: `#${was.id}`, reason: back.reason });
      else {
        restored.push(was.id);
        title = back.title;
        await audit({ actor: actorFrom(user), action: "document.restore", targetType: "document", targetId: was.id, targetLabel: back.title, details: { undo: true }, ip: ipFrom(req) });
      }
      continue;
    }
    const doc = await getDocument(was.id);
    let reason = await refusal(user, scope, doc, before.of, was.status, was.space_id);
    if (!reason && was.space_id !== undefined) {
      if (!(await getSpaceById(was.space_id)) || !scopeAllows(scope, was.space_id)) reason = "its space isn't available";
      else if (!(await canEditSpace(user, was.space_id))) reason = "no edit access to its space";
    }
    if (!reason && was.review) {
      if (!(await putReviewBack(was.id, was.review))) reason = "changed since";
    } else {
      if (!reason && doc) reason = docChangedSince(doc, was);
      if (!reason && !(await putDocumentBack(was))) reason = "changed since";
    }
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

/** One document out of the Trash again: the rights POST /api/trash/[id] asks for. */
async function untrash(user: SessionUser, scope: Awaited<ReturnType<typeof spaceScopeFor>>, id: number): Promise<{ title: string } | { reason: string }> {
  const doc = await getTrashedDocument(id);
  if (!doc || !scopeAllows(scope, doc.space_id)) return { reason: "no longer in the Trash" };
  if (!(await canEditSpace(user, doc.space_id)) || !(await userHolds(user, "document.restore", { spaceId: doc.space_id, legacyMin: "editor" }))) {
    return { reason: "needs the right to restore it" };
  }
  return (await restoreDocument(id)) ? { title: doc.title } : { reason: "no longer in the Trash" };
}
