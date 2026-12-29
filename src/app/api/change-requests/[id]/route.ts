import { NextResponse } from "next/server";
import {
  approveChangeRequest,
  rejectChangeRequest,
  getChangeRequest,
  getDocument,
  changeRequestAckPolicy,
  changeRequestAckReason,
  AckReasonRequiredError,
} from "@/lib/db";
import { ackDecisionRequired, ackReasonUsable, auditedAckPolicy, ACK_POLICY_ERROR } from "@/lib/ack-decision";
import { mailOrigin } from "@/lib/workspace-origin";
import { getComplianceSettings } from "@/lib/compliance-settings";
import { apiGuard } from "@/lib/api-auth";
import { spaceScopeFor, scopeAllows, userHolds } from "@/lib/access";
import { audit, actorFrom, ipFrom, auditAckDecision } from "@/lib/audit";
import { notifyWebhooks } from "@/lib/webhooks";
import { ackOutcomeSentence } from "@/lib/notifications";
import { tellAuthor } from "@/lib/review-notices";
import { ReviewChangedError } from "@/lib/review-seen";
import { REVIEW_NOTE_MAX } from "@/lib/review-shared";
import { notifySpaceSubscribers } from "@/lib/subscriptions";
import type { SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * PATCH /api/change-requests/[id] takes { action, note, ack_policy?,
 * ack_reason? }. On approve, ack_policy ('keep' | 'reset') is the reviewer's
 * own decision for a request that changes the text of a confirmed, published
 * document (A6); without it the submitter's recommendation on the request
 * applies, and when the request carries none either the call is answered 428
 * with the same body the editor's question shows, so the review UI opens it.
 *
 * `note` goes to the author by bell and email (lib/review-notices). `seen`
 * (1.29.13) is the mark GET /api/review/changes-N handed out: with it, a
 * document that changed since is answered 409 with changed: true and nothing
 * is decided; without it the call behaves as it always did.
 */
const alreadyDone = async (id: number) => {
  const now = await getChangeRequest(id);
  const how = now?.status === "approved" ? "approved" : now?.status === "rejected" ? "sent back" : null;
  return NextResponse.json({ error: how ? `This change was already ${how}.` : "Already reviewed or not found.", decided: true }, { status: 409 });
};

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("approver", "change_request.decide");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;

  const { id } = await params;
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const action = body?.action;
  const note = typeof body?.note === "string" ? body.note.trim() : "";
  if (note.length > REVIEW_NOTE_MAX) {
    return NextResponse.json({ error: `Keep the note under ${REVIEW_NOTE_MAX} characters.` }, { status: 400 });
  }
  const seen = typeof body?.seen === "string" ? body.seen.slice(0, 100) : undefined;
  // Snapshot the title/space before the decision mutates the row.
  const cr = await getChangeRequest(Number(id));
  const crDoc = cr ? await getDocument(cr.document_id) : undefined;

  // An approver may only decide change requests for spaces within their scope —
  // otherwise a non-admin approver could enumerate CR ids and publish/reject
  // into a private space they can't see. Also validate the move-on-approve
  // target space (cr.space_id), when the CR relocates the doc.
  if (!cr || !crDoc) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  const scope = await spaceScopeFor(user);
  if (!scopeAllows(scope, crDoc.space_id)) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  const targetSpace = (cr as { space_id?: number | null }).space_id;
  if (targetSpace != null && targetSpace !== crDoc.space_id && !scopeAllows(scope, targetSpace)) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  // Seeing the space is not reviewing for it: apiGuard admitted a holder of
  // change_request.decide from any space, so the key is checked again on the
  // document's own space (and on the space the approval would move it to),
  // as the ack routes check theirs. Without it an approver for space A could
  // approve or reject, and read the 428 numbers of, any request in a space
  // they can merely read.
  const decideOpts = { legacyMin: "approver" as const };
  if (!(await userHolds(user, "change_request.decide", { spaceId: crDoc.space_id, ...decideOpts }))) {
    return NextResponse.json({ error: "You don't have permission for that." }, { status: 403 });
  }
  if (
    targetSpace != null &&
    targetSpace !== crDoc.space_id &&
    !(await userHolds(user, "change_request.decide", { spaceId: targetSpace, ...decideOpts }))
  ) {
    return NextResponse.json({ error: "You don't have permission for that." }, { status: 403 });
  }

  if (action === "approve") {
    // The reviewer's decision about the readers (A6). Only 'keep' or
    // 'reset' is a decision; the literal 'auto' is refused like any other
    // unknown value. The pre-flight runs the shared helper against the live
    // document and the request's proposed title and text: a substantive
    // change to a confirmed, published document with no decision from the
    // reviewer and no recommendation on the request is answered 428 with
    // the numbers the question shows; the submitter's stored 'keep' or
    // 'reset' stands in for the body when the reviewer sent none, with the
    // reviewer's reason over the submitter's. A reset needs a reason of 10
    // characters; a keep follows Program settings' "Require a reason for
    // editorial fixes too" (E4), which the helper applies through
    // keepReasonRequired. A stored recommendation whose reason fails that
    // rule (the v1 and MCP branches store it unchecked) counts as no
    // recommendation: the call is answered 428 with the numbers, so the
    // review UI opens the question with the recommendation pre-selected,
    // never a 400 about a field the reviewer did not send.
    // approveChangeRequest re-derives "substantive" on the locked row and
    // checks the reviewer's reason again before any write.
    const raw = body?.ack_policy;
    if (raw != null && raw !== "keep" && raw !== "reset") {
      return NextResponse.json({ error: ACK_POLICY_ERROR }, { status: 400 });
    }
    const reviewerPolicy: "keep" | "reset" | undefined = raw ?? undefined;
    const reviewerReason = changeRequestAckReason(body?.ack_reason);
    const keepReasonRequired = (await getComplianceSettings()).ack_defaults.keep_reason_required;
    const stored = changeRequestAckPolicy(cr.ack_policy);
    const storedReason = reviewerReason || changeRequestAckReason(cr.ack_reason);
    const decisionBody: { ack_policy?: "keep" | "reset"; ack_reason?: string } =
      reviewerPolicy !== undefined
        ? { ack_policy: reviewerPolicy, ack_reason: reviewerReason }
        : stored !== "auto" && ackReasonUsable(stored, storedReason, { keepReasonRequired })
          ? { ack_policy: stored, ack_reason: storedReason }
          : {};
    const pre = await ackDecisionRequired(
      crDoc,
      { title: cr.title, content: cr.content, status: cr.target_status },
      decisionBody,
      { keepReasonRequired }
    );
    if (pre.refusal) return NextResponse.json(pre.refusal.body, { status: pre.refusal.status });

    // The origin rides on the notice a reset queues (1.10.1), so its links
    // are absolute on a workspace without custom_domain.
    let ok: Awaited<ReturnType<typeof approveChangeRequest>>;
    try {
      ok = await approveChangeRequest(Number(id), user.id, user.name || user.username, note, {
        origin: await mailOrigin(),
        ackPolicy: reviewerPolicy,
        ackReason: reviewerReason,
        ackKeepReasonRequired: keepReasonRequired,
        seen,
      });
    } catch (e) {
      if (e instanceof ReviewChangedError) return NextResponse.json({ error: e.message, changed: true }, { status: 409 });
      if (e instanceof AckReasonRequiredError) {
        return NextResponse.json({ error: e.message }, { status: 400 });
      }
      throw e;
    }
    if (!ok) return alreadyDone(cr.id);
    // The decision taken, when one was, rides on the row as {ack_policy,
    // confirmations_reset} in the scheduler's vocabulary: null when nothing
    // was decided (a metadata-only approval, a draft, no requirement), so a
    // recommendation the approval did not act on is not audited as applied.
    await audit({
      actor: actorFrom(user),
      action: "change_request.approve",
      targetType: "change_request",
      targetId: id,
      details: {
        ack_policy: auditedAckPolicy(ok.ack_outcome),
        confirmations_reset: ok.ack_outcome.confirmations_reset,
        submitted_policy: stored,
      },
      ip: ipFrom(req),
    });
    void notifyWebhooks("change_request.approved", {
      title: cr?.title || `change request #${id}`,
      actor: user.name || user.username,
      note,
      url: `${await mailOrigin()}/review`,
      spaceId: crDoc?.space_id,
      spaceName: crDoc?.space_name,
    });
    // The author hears their change was approved, and what it did to the
    // confirmations when a decision was taken (A6).
    void tellAuthor({
      request: cr,
      reviewer: { id: user.id, name: user.name || user.username },
      decision: "approved",
      note,
      outcome: ackOutcomeSentence(ok.ack_outcome),
    });
    // Subscribers hear about the change landing (the doc may have moved
    // spaces as part of the approval — notify its current space).
    const after = cr ? await getDocument(cr.document_id) : undefined;
    // The confirmation decision the approval took on a confirmed, published
    // document is echoed to the audit log like a PUT's (C1): crDoc is the row
    // before the approval, ok.ack_outcome names the ledger row.
    await auditAckDecision(crDoc, after && { ...after, ack_outcome: ok.ack_outcome }, {
      actor: actorFrom(user),
      ip: ipFrom(req),
    });
    if (after && after.status === "published") {
      void notifySpaceSubscribers({
        spaceId: after.space_id,
        spaceName: after.space_name,
        docId: after.id,
        title: after.title,
        kind: cr!.kind === "publish" ? "published" : "updated",
        actorUserId: cr!.created_by,
        actorName: cr!.author_name,
        origin: await mailOrigin(),
      });
    }
    return NextResponse.json({ ok: true, result: "approved", ack_outcome: ok.ack_outcome });
  }
  if (action === "reject") {
    let ok: boolean;
    try {
      ok = await rejectChangeRequest(cr.id, user.id, note, seen);
    } catch (e) {
      if (e instanceof ReviewChangedError) return NextResponse.json({ error: e.message, changed: true }, { status: 409 });
      throw e;
    }
    if (!ok) return alreadyDone(cr.id);
    await audit({
      actor: actorFrom(user),
      action: "change_request.reject",
      targetType: "change_request",
      targetId: id,
      ip: ipFrom(req),
    });
    void notifyWebhooks("change_request.rejected", {
      title: cr?.title || `change request #${id}`,
      actor: user.name || user.username,
      note,
      url: `${await mailOrigin()}/review`,
      spaceId: crDoc?.space_id,
      spaceName: crDoc?.space_name,
    });
    void tellAuthor({ request: cr, reviewer: { id: user.id, name: user.name || user.username }, decision: "sent back", note });
    return NextResponse.json({ ok: true, result: "rejected" });
  }
  return NextResponse.json({ error: "action must be 'approve' or 'reject'." }, { status: 400 });
}
