import { NextResponse } from "next/server";
import {
  getDocument,
  getSpaceById,
  updateDocument,
  deleteDocument,
  createChangeRequest,
  AckReasonRequiredError,
} from "@/lib/db";
import { apiGuard } from "@/lib/api-auth";
import { mailOrigin } from "@/lib/workspace-origin";
import { audit, auditAckDecision, actorFrom, ipFrom } from "@/lib/audit";
import { notifyWebhooks } from "@/lib/webhooks";
import { notifyCrSubmitted } from "@/lib/notifications";
import { notifySpaceSubscribers } from "@/lib/subscriptions";
import { getComplianceSettings } from "@/lib/compliance-settings";
import { userHolds, canPublishDirectly, canSeeDrafts, spaceScopeFor, scopeAllows, canEditSpace } from "@/lib/access";
import type { DocType, DocStatus, SessionUser } from "@/lib/types";
import { parseAppliesTo, parseSummaryPoints } from "@/lib/handbooks";
import { policyFactsChanges, setPolicyFacts } from "@/lib/policy-facts";
import type { PolicyFactsPatch } from "@/lib/policy-facts";
import { textHash } from "@/lib/take-back";
import type { DocumentsBefore } from "@/lib/take-back";
import { sealUndo } from "@/lib/undo-token";

export const dynamic = "force-dynamic";

const TYPES: DocType[] = ["sop", "technical", "policy", "knowledge"];
const STATUSES: DocStatus[] = ["draft", "published"];
/** The change note's length limit, the same as the editor's field (ReconfirmModal NOTE_MAX). */
const ACK_REASON_MAX = 500;

/** Two timestamps (ISO strings, Dates or null) name the same instant, or are both unset. */
function sameInstant(a: string | Date | null | undefined, b: string | Date | null | undefined): boolean {
  if (a == null || b == null) return a == null && b == null;
  return new Date(a).getTime() === new Date(b).getTime();
}

function normalizeTags(input: unknown): string[] | undefined {
  if (input === undefined) return undefined;
  if (Array.isArray(input)) return input.map((t) => String(t).trim()).filter(Boolean);
  if (typeof input === "string")
    return input
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
  return [];
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("viewer", "document.read");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;

  const { id } = await params;
  const doc = await getDocument(Number(id));
  if (!doc) return NextResponse.json({ error: "Not found." }, { status: 404 });
  if (!scopeAllows(await spaceScopeFor(user), doc.space_id)) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  if (doc.status === "draft" && !(await canSeeDrafts(user, doc.space_id))) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  return NextResponse.json({ doc });
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("editor", "document.update");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;

  const { id } = await params;
  const existing = await getDocument(Number(id));
  if (!existing) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const scope = await spaceScopeFor(user);
  if (!scopeAllows(scope, existing.space_id)) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  if (!(await canEditSpace(user, existing.space_id))) {
    return NextResponse.json(
      { error: "You don't have edit access to this space." },
      { status: 403 }
    );
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  // Optional move to another space — the target must exist, be visible to the
  // editor (private spaces they aren't granted look nonexistent), and be one
  // they hold edit rights on.
  let targetSpaceId = existing.space_id;
  if (body?.space_id !== undefined && body.space_id !== null) {
    const sid = Number(body.space_id);
    if (!Number.isInteger(sid) || !(await getSpaceById(sid)) || !scopeAllows(scope, sid)) {
      return NextResponse.json({ error: "That space isn't available." }, { status: 400 });
    }
    if (sid !== existing.space_id && !(await canEditSpace(user, sid))) {
      return NextResponse.json(
        { error: "You don't have edit access to the target space." },
        { status: 403 }
      );
    }
    targetSpaceId = sid;
  }
  const moving = targetSpaceId !== existing.space_id;

  // Optimistic-concurrency guard: the editor sends the updated_at it loaded.
  // If the document changed underneath (someone else saved first), refuse with
  // 409 instead of silently last-write-winning their work away. Older clients
  // that don't send the token keep the historical behavior.
  if (typeof body?.base_updated_at === "string" && body.base_updated_at) {
    const base = new Date(body.base_updated_at).getTime();
    const current = new Date(existing.updated_at).getTime();
    if (Number.isFinite(base) && Number.isFinite(current) && current > base) {
      return NextResponse.json(
        {
          conflict: true,
          error: `This document was updated by ${existing.author} while you were editing. Review the latest version before saving again.`,
          current_updated_at: existing.updated_at,
          current_author: existing.author,
        },
        { status: 409 }
      );
    }
  }

  // Resolve the proposed next state, falling back to the current values.
  const proposed = {
    title: typeof body?.title === "string" && body.title.trim() ? body.title.trim() : existing.title,
    content: typeof body?.content === "string" ? body.content : existing.content,
    summary: typeof body?.summary === "string" ? body.summary.trim() : existing.summary,
    type: (TYPES.includes(body?.type) ? body.type : existing.type) as DocType,
    status: (STATUSES.includes(body?.status) ? body.status : existing.status) as DocStatus,
    tags: normalizeTags(body?.tags) ?? existing.tags,
  };

  // A change "affects live content" if the doc is already published, if this
  // edit would publish it, or if the draft is armed with a scheduled publish —
  // its content WILL go live unreviewed when the schedule fires, so the same
  // approval rule applies. Those are the changes that require approval.
  const affectsLive =
    existing.status === "published" ||
    proposed.status === "published" ||
    (existing.status === "draft" && existing.publish_at != null);
  // A move puts live text in front of the target space's readers, so it needs
  // publish rights there as well (1.29.0); without them it waits for review.
  const canPublish =
    (await canPublishDirectly(user, existing.space_id)) &&
    (!moving || (await canPublishDirectly(user, targetSpaceId)));

  // Scheduled publish / auto-unpublish. Validated and authorized BEFORE any
  // write, so a bad date or missing right rejects the request while the
  // document is still untouched. Firing a schedule bypasses the review queue
  // by design, so setting one requires publish rights; clearing is always
  // allowed for anyone who can edit.
  const schedulePatch: { publishAt?: string | null; archiveAt?: string | null } = {};
  for (const [key, field] of [
    ["publish_at", "publishAt"],
    ["archive_at", "archiveAt"],
  ] as const) {
    if (body?.[key] === undefined) continue;
    if (body[key] === null || body[key] === "") {
      schedulePatch[field] = null;
      continue;
    }
    const when = new Date(String(body[key]));
    if (Number.isNaN(when.getTime())) {
      return NextResponse.json({ error: `Invalid ${key.replace("_", " ")} date.` }, { status: 400 });
    }
    if (!canPublish) {
      return NextResponse.json(
        { error: "Scheduling a publish or unpublish needs publish rights." },
        { status: 403 }
      );
    }
    schedulePatch[field] = when.toISOString();
  }

  // Handbooks 1.18.0 (H6): the policy page's "In short" points and "Applies
  // to". Parsed and bounded here, before any write. They are reader-facing
  // text with no place on a change request, so on live content (published,
  // or a draft armed to publish on schedule) they need publish rights, like
  // a schedule, rather than being dropped from a queued edit. On a plain
  // draft they are written to the draft even when its publish is queued for
  // review: they go live only when an approver publishes it. A save that
  // leaves them as they are is never refused.
  const factsPatch: PolicyFactsPatch = {};
  if (body?.summary_points !== undefined) {
    const parsed = parseSummaryPoints(body.summary_points);
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
    factsPatch.summary_points = parsed.value;
  }
  if (body?.applies_to !== undefined) {
    const parsed = parseAppliesTo(body.applies_to);
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
    factsPatch.applies_to = parsed.value;
  }
  const factsChanges = policyFactsChanges(
    { summary_points: existing.summary_points ?? [], applies_to: existing.applies_to ?? "" },
    factsPatch
  );
  const factsLive =
    existing.status === "published" || (existing.status === "draft" && existing.publish_at != null);
  if (Object.keys(factsChanges).length > 0 && factsLive && !canPublish) {
    return NextResponse.json(
      { error: "Changing In short or Applies to on a published document needs publish rights." },
      { status: 403 }
    );
  }

  // What to do with existing confirmations if this save changes the text of
  // a confirmed document (A2): 'keep' or 'reset' with a change note of 10+
  // characters, or nothing, which is 'auto' and follows the document's edit
  // default (A5: 'ask' and 'reset' reset, 'material' keeps a change that
  // looks editorial). Only an absent field means 'auto': the literal string
  // is not part of the public vocabulary and is refused like any other
  // unknown value. The policy is checked here, before the review queue and
  // the direct save alike, and the reason inside updateDocument, before any
  // write, so a refused save leaves the document untouched. The keep side's
  // note follows the workspace's "Require a reason for editorial fixes too"
  // (E4); the reset side always needs one. The reason is capped at the
  // dialog's own limit so the ledger, the audit echo and the CSV cells stay
  // bounded whatever client sent it.
  const ackPolicyRaw = body?.ack_policy;
  if (ackPolicyRaw != null && ackPolicyRaw !== "keep" && ackPolicyRaw !== "reset") {
    return NextResponse.json({ error: "ack_policy must be 'keep' or 'reset'." }, { status: 400 });
  }
  const ackPolicy: "keep" | "reset" | "auto" = ackPolicyRaw ?? "auto";
  const ackReason =
    typeof body?.ack_reason === "string" ? body.ack_reason.trim().slice(0, ACK_REASON_MAX) : "";

  // 1.29.4: Ctrl S saves and stays. Text still being written is never sent to
  // the reviewers by it: the editor is told that this save goes to review and
  // nothing is written. "Submit for review" sends it.
  if (affectsLive && !canPublish && body?.stay === true) {
    return NextResponse.json({ needs_review: true });
  }

  if (affectsLive && !canPublish) {
    // Handbooks 1.18.0 (H6): only reachable for a plain draft (see above):
    // its facts are written now and published with it on approval.
    if (Object.keys(factsChanges).length > 0) {
      await setPolicyFacts(existing.id, factsChanges);
      await audit({
        actor: actorFrom(user),
        action: "document.update",
        targetType: "document",
        targetId: existing.id,
        targetLabel: existing.title,
        details: { ...factsChanges },
        ip: ipFrom(req),
      });
    }
    // Editor in strict mode: queue a change request; leave the live doc
    // untouched. The editor's choice travels with the request as the
    // submitter's recommendation (A6); the approver decides at approval.
    const kind = existing.status === "draft" ? "publish" : "edit";
    const crId = await createChangeRequest({
      document_id: existing.id,
      kind,
      title: proposed.title,
      content: proposed.content,
      summary: proposed.summary,
      tags: proposed.tags,
      type: proposed.type,
      target_status: "published",
      note: String(body?.versionNote ?? "").trim(),
      created_by: user.id,
      space_id: moving ? targetSpaceId : null,
      ack_policy: ackPolicy,
      ack_reason: ackReason,
    });
    await audit({
      actor: actorFrom(user),
      action: "change_request.submit",
      targetType: "document",
      targetId: existing.id,
      targetLabel: proposed.title,
      details: { kind },
      ip: ipFrom(req),
    });
    void notifyCrSubmitted({
      spaceId: existing.space_id,
      title: proposed.title,
      actorId: user.id,
      actorName: user.name || user.username,
      origin: await mailOrigin(),
    });
    void notifyWebhooks("change_request.submitted", {
      title: proposed.title,
      kind,
      actor: user.name || user.username,
      url: `${await mailOrigin()}/review`,
      spaceId: existing.space_id,
      spaceName: existing.space_name,
    });
    return NextResponse.json({ pending: true, changeRequestId: crId, docId: existing.id });
  }

  const ackKeepReasonRequired = (await getComplianceSettings()).ack_defaults.keep_reason_required;

  // Otherwise apply directly (draft edit, or a privileged/open-mode change).
  let doc: Awaited<ReturnType<typeof updateDocument>>;
  try {
    doc = await updateDocument(existing.id, {
      ...proposed,
      space_id: targetSpaceId,
      category_id:
        body?.category_id === null || Number.isInteger(body?.category_id)
          ? body.category_id
          : undefined,
      author: user.name || user.username,
      versionNote: String(body?.versionNote ?? "").trim() || "Edited",
      ackPolicy,
      ackActor: { id: user.id, name: user.name || user.username },
      ackReason,
      ackSource: "edit",
      ackKeepReasonRequired,
      ackOrigin: await mailOrigin(),
      continueEdit: body?.continue_edit === true,
    });
  } catch (e) {
    if (e instanceof AckReasonRequiredError) {
      return NextResponse.json({ error: e.message }, { status: 400 });
    }
    throw e;
  }
  const ackOutcome = doc?.ack_outcome;
  // For an editor that stays open (1.29.4): in another space the rights may be others.
  const mayPublish = moving ? await canPublishDirectly(user, targetSpaceId) : canPublish;
  // A save that changed nothing in the document is answered with the
  // unchanged document: no subscriber notice, no webhook, no audit row
  // claiming an edit that did not happen. The schedule and parent writes
  // below are separate records: they still apply, and when one of them did
  // change something that write is audited even though the text was not
  // touched (a schedule set is the one PUT that bypasses the review queue).
  const changed = ackOutcome ? ackOutcome.changed : true;
  const sideChanges: Record<string, unknown> = {};

  // Apply the (pre-validated) schedule changes. The editor sends both fields
  // on every save, so only a value that differs from the stored one counts.
  if (Object.keys(schedulePatch).length > 0) {
    const { setDocSchedule } = await import("@/lib/doc-schedule");
    await setDocSchedule(existing.id, schedulePatch);
    const schedule: Record<string, string | null> = {};
    if (schedulePatch.publishAt !== undefined && !sameInstant(schedulePatch.publishAt, existing.publish_at)) {
      schedule.publish_at = schedulePatch.publishAt;
    }
    if (schedulePatch.archiveAt !== undefined && !sameInstant(schedulePatch.archiveAt, existing.archive_at)) {
      schedule.archive_at = schedulePatch.archiveAt;
    }
    if (Object.keys(schedule).length > 0) sideChanges.schedule = schedule;
    // The answer is what is saved now: the editor may stay open on it (1.29.4).
    if (doc) {
      if (schedulePatch.publishAt !== undefined) doc.publish_at = schedulePatch.publishAt;
      if (schedulePatch.archiveAt !== undefined) doc.archive_at = schedulePatch.archiveAt;
    }
  }

  // Nested pages: parent changes are organizational metadata and apply
  // directly (like categories), gated on the workspace toggle.
  let parentWarning: string | undefined;
  if (body?.parent_id !== undefined && (body.parent_id === null || Number.isInteger(body.parent_id))) {
    const { getAppSettings } = await import("@/lib/settings-store");
    if ((await getAppSettings()).nested_pages_enabled) {
      const { setParent } = await import("@/lib/doc-tree");
      const nextParent = body.parent_id === null ? null : Number(body.parent_id);
      parentWarning = await setParent(existing.id, nextParent);
      if (parentWarning === undefined && (existing.parent_id ?? null) !== nextParent) {
        sideChanges.parent_id = nextParent;
        if (doc) doc.parent_id = nextParent;
      }
    }
  }

  // Handbooks 1.18.0 (H6): the policy page's facts, validated above.
  if (Object.keys(factsChanges).length > 0) {
    await setPolicyFacts(existing.id, factsChanges);
    Object.assign(sideChanges, factsChanges);
    if (doc) Object.assign(doc, factsChanges);
  }

  if (!changed) {
    if (Object.keys(sideChanges).length > 0) {
      await audit({
        actor: actorFrom(user),
        action: "document.update",
        targetType: "document",
        targetId: existing.id,
        targetLabel: proposed.title,
        details: sideChanges,
        ip: ipFrom(req),
      });
    }
    return NextResponse.json({ doc, parentWarning, ack_outcome: ackOutcome, can_publish: mayPublish });
  }

  const published = existing.status !== "published" && proposed.status === "published";
  if (published) {
    void notifyWebhooks("document.published", {
      title: proposed.title,
      actor: user.name || user.username,
      url: `${await mailOrigin()}/doc/${existing.id}`,
      spaceId: doc?.space_id ?? existing.space_id,
      spaceName: doc?.space_name ?? existing.space_name,
    });
  }
  // One editing run, one notice (1.29.4): the followers were told a few
  // minutes ago, and their link opens the text as it is now.
  if (doc && doc.status === "published" && (published || !doc.continued)) {
    void notifySpaceSubscribers({
      spaceId: doc.space_id,
      spaceName: doc.space_name,
      docId: doc.id,
      title: doc.title,
      kind: published ? "published" : "updated",
      actorUserId: user.id,
      actorName: user.name || user.username,
      origin: await mailOrigin(),
    });
  }
  await audit({
    actor: actorFrom(user),
    action: published ? "document.publish" : "document.update",
    targetType: "document",
    targetId: existing.id,
    targetLabel: proposed.title,
    details: Object.keys(sideChanges).length > 0 ? sideChanges : undefined,
    ip: ipFrom(req),
  });
  // The confirmation decision, when one was taken (the text of a confirmed,
  // published document changed): the ledger row is the record, the audit
  // entry is its echo with the same version, counts and reason (C1).
  await auditAckDecision(existing, doc, { actor: actorFrom(user), ip: ipFrom(req) });

  // Undo of an Unpublish (1.29.0): offered only when unpublishing is all this
  // save did, so putting the status back is putting everything back. Sent to
  // /api/documents/bulk as { action: "undo", token }.
  let undo: string | undefined;
  if (
    doc &&
    existing.status === "published" &&
    doc.status === "draft" &&
    doc.title === existing.title &&
    doc.content === existing.content &&
    doc.summary === existing.summary &&
    doc.type === existing.type &&
    doc.tags.join(",") === existing.tags.join(",") &&
    doc.space_id === existing.space_id &&
    (doc.category_id ?? null) === (existing.category_id ?? null) &&
    !schedulePatch.publishAt &&
    Object.keys(sideChanges).every((k) => k === "schedule")
  ) {
    const before: DocumentsBefore = {
      of: "status",
      docs: [
        {
          id: existing.id,
          at: doc.updated_at,
          author: existing.author,
          status: "published",
          text: textHash(existing),
          archive_at: existing.archive_at ?? null,
        },
      ],
      places: [],
    };
    undo = sealUndo("documents", user.id, before);
  }
  return NextResponse.json({ doc, parentWarning, ack_outcome: ackOutcome, can_publish: mayPublish, ...(undo ? { undo } : {}) });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("editor", "document.delete_draft");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;

  const { id } = await params;
  const doc = await getDocument(Number(id));
  if (!doc) return NextResponse.json({ error: "Not found." }, { status: 404 });
  if (!scopeAllows(await spaceScopeFor(user), doc.space_id)) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  if (!(await canEditSpace(user, doc.space_id))) {
    return NextResponse.json(
      { error: "You don't have edit access to this space." },
      { status: 403 }
    );
  }

  // The guard above admitted this request on `document.delete_draft`. Taking
  // down something already live is the stronger right, so it is asked for
  // separately — and NOT via the publish helper, which treats open approval
  // mode as consent. Open mode means "no review step for publishing", not
  // "anyone may delete live content".
  if (
    doc.status === "published" &&
    !(await userHolds(user, "document.delete_published", {
      spaceId: doc.space_id,
      legacyMin: "approver",
    }))
  ) {
    return NextResponse.json(
      { error: "You don't have permission to delete a published document." },
      { status: 403 }
    );
  }

  await deleteDocument(doc.id, { id: user.id, name: user.name || user.username });
  await audit({
    actor: actorFrom(user),
    action: "document.delete",
    targetType: "document",
    targetId: doc.id,
    targetLabel: doc.title,
    ip: ipFrom(req),
  });
  // Whether this person may also take it out of the Trash: Undo is offered only then.
  const restorable = await userHolds(user, "document.restore", { spaceId: doc.space_id, legacyMin: "editor" });
  return NextResponse.json({ ok: true, restorable });
}
