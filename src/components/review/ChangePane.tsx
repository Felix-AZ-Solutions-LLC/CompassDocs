"use client";

// One change to approve (1.29.13): the change first, open, with how big it
// is, then the note and the buttons. What approving does to the readers'
// confirmations is on the chips (./standing); approving a change to the text
// of a confirmed document asks the editor's own question first
// (ReconfirmModal), with the submitter's recommendation pre-selected, and a
// 428 from the route (this page's reckoning missed it) asks the same.

import Link from "next/link";
import { Check, Undo2 } from "lucide-react";
import { Button } from "@/components/Button";
import { chipClass } from "@/components/Chip";
import { DocDiff } from "@/components/DocDiff";
import { MarkdownView } from "@/components/MarkdownView";
import { RelativeTime } from "@/components/RelativeTime";
import { assessRefusal, fetchReconfirmContext, reconfirmDialog, returnFocus, revFromLabel, type AckDecisionRefusalBody, type ReconfirmResult, type ReconfirmText } from "@/components/ReconfirmModal";
import { useFormatDate } from "@/components/SettingsProvider";
import { toast } from "@/components/Toasts";
import type { ChangeDetail } from "@/lib/review-shared";
import { PaneCard, TextBox, useDecision, useNote, type PaneActions } from "./pane";
import { approvedToast, placesOf, sizeOf, standingOf } from "./standing";

/** "1 confirmation" / "42 confirmations". */
const confirmations = (n: number) => `${n} confirmation${n === 1 ? "" : "s"}`;

export function ChangePane({ detail: cr, shownAgain, ...actions }: { detail: ChangeDetail; /** The document changed while this was open, and this is it now. */ shownAgain: boolean } & PaneActions) {
  const fmt = useFormatDate();
  const words = useNote(`changes-${cr.id}`);
  const { busy, send } = useDecision(actions);
  const standing = standingOf(cr);
  const n = cr.ack?.current ?? 0;
  const next: ReconfirmText = { title: cr.title, content: cr.content };
  const sameText = cr.content === cr.live.content && cr.title === cr.live.title;

  /** The question about the readers, with the recommendation (or the guess) pre-selected and the note prefilled. */
  const ask = (ack: { current: number; eligible: number; rev: number | null; baseline: ReconfirmText | null }, hint: string, suggested: "keep" | "reset") =>
    reconfirmDialog({
      mode: "approve",
      docId: cr.document_id,
      docTitle: cr.document_title || cr.title,
      current: ack.current,
      eligible: ack.eligible,
      rev: ack.rev,
      baseline: ack.baseline ?? cr.live,
      next,
      hint,
      suggested,
      initialNote: cr.ack_reason || cr.note || "",
      keepReasonRequired: cr.keep_reason_required,
    });

  async function approve() {
    let decision: ReconfirmResult | undefined;
    if (standing.kind === "recommend" || standing.kind === "undecided") {
      // Awaited before anything is busy (STYLEGUIDE §Overlays): Cancel leaves the page as it was.
      const answer = await ask(cr.ack!, standing.assessed.hint, standing.kind === "recommend" ? standing.policy : standing.assessed.suggested);
      if (!answer) return;
      decision = answer;
    }
    await sendApprove(decision, false);
  }

  async function sendApprove(decision: ReconfirmResult | undefined, retried: boolean) {
    // The button that was pressed: the 428 question opens while it is disabled, so focus is handed back by hand.
    const opener = document.activeElement;
    const res = await send("approve", `/api/change-requests/${cr.id}`, "PATCH", {
      action: "approve",
      note: words.note,
      seen: cr.seen,
      ...(decision ? { ack_policy: decision.policy, ack_reason: decision.note } : {}),
    });
    if (!res) return returnFocus(opener);
    if (res.status === 428) {
      const body = (await res.json().catch(() => ({}))) as AckDecisionRefusalBody & { error?: string };
      if (retried) return toast("error", body.error || "Couldn't approve this change.");
      const ctx = await fetchReconfirmContext(cr.document_id);
      const assessed = assessRefusal(body, { baseline: ctx?.baseline ?? null, loaded: cr.live, next });
      const answer = await ask(
        {
          current: body.confirmations ?? ctx?.current ?? 0,
          eligible: body.eligible ?? ctx?.eligible ?? 0,
          rev: revFromLabel(body.baseline) ?? ctx?.rev ?? null,
          baseline: ctx?.baseline ?? null,
        },
        assessed.hint,
        cr.ack_policy === "keep" || cr.ack_policy === "reset" ? cr.ack_policy : assessed.suggested
      );
      returnFocus(opener);
      if (answer) await sendApprove(answer, true);
      return;
    }
    const data = (await res.json().catch(() => ({}))) as { ack_outcome?: Parameters<typeof approvedToast>[0] };
    toast("ok", approvedToast(data.ack_outcome));
    words.draft.clear();
    actions.onDone();
  }

  async function sendBack() {
    if (!cr.own && !words.need(`Say what needs to change, so ${cr.author_name} can fix it.`)) return;
    const res = await send("back", `/api/change-requests/${cr.id}`, "PATCH", { action: "reject", note: words.note, seen: cr.seen });
    if (!res) return;
    toast("ok", cr.own ? "Sent back." : `Sent back to ${cr.author_name}.`);
    words.draft.clear();
    actions.onDone();
  }

  return (
    <PaneCard
      label={cr.title}
      headingRef={actions.headingRef}
      chips={
        <>
          <span className={chipClass("warn")}>{cr.publish ? "Publish request" : "Edit"}</span>
          {standing.kind === "recommend" && standing.policy === "reset" && <span className={chipClass("warn")}>Resets {confirmations(n)}</span>}
          {standing.kind === "recommend" && standing.policy === "keep" && <span className={chipClass("info")}>Keeps {confirmations(n)} (editorial)</span>}
          {standing.kind === "undecided" && (
            <span className={chipClass("warn")} data-tt="The submitter gave no recommendation. Approve opens the question." data-tt-wrap="" tabIndex={0}>
              Decision needed. {confirmations(n)}
            </span>
          )}
          {standing.kind === "metadata" && <span className={chipClass("info")}>Metadata only. Confirmations unaffected</span>}
          {standing.kind === "unaffected" && (
            <span className={chipClass("info")} data-tt="The proposed text equals the version people confirmed." data-tt-wrap="" tabIndex={0}>
              Confirmations unaffected
            </span>
          )}
          {cr.moves_to && (
            <span className={chipClass("info")} data-tt="Approving also moves the document to this space." data-tt-wrap="" tabIndex={0}>
              → moves to {cr.moves_to}
            </span>
          )}
          {cr.goes_public && (
            <span className={chipClass("ok")} data-tt="This space is public: approved changes can be read on the internet without signing in." data-tt-wrap="" tabIndex={0}>
              🌐 Goes public
            </span>
          )}
        </>
      }
      about={
        <>
          Sent by {cr.own ? "you" : cr.author_name}, <RelativeTime value={cr.created_at} /> · {cr.space} ·{" "}
          <Link href={`/doc/${cr.document_id}`} className="link">
            Open the document
          </Link>
        </>
      }
    >
      {cr.note && <p className="break-words text-sm italic text-slate-600">“{cr.note}”</p>}
      {standing.kind === "recommend" && (
        <p className="break-words text-sm text-slate-700">
          {cr.author_name} recommends: {standing.policy === "keep" ? "editorial fix" : "material change"}.{cr.ack_reason ? ` "${cr.ack_reason}"` : ""}
        </p>
      )}
      {shownAgain && (
        <p role="status" className="notice-info rounded-lg border px-3 py-2 text-sm">
          The document changed while you were reading, so nothing was decided. This is the change as it is now.
        </p>
      )}
      {cr.edited_since && (
        <p className="notice-warn rounded-lg border px-3 py-2 text-sm">
          {cr.edited_since.by} edited the document on {fmt.dateTime(cr.edited_since.at)}, after this was sent. Approving puts this version in its place; what that edit added shows below as removed.
        </p>
      )}

      <section aria-label="What changes" className="space-y-2">
        <h3 className="text-sm font-semibold text-slate-900">{sameText && cr.publish ? "What gets published" : placesOf(cr)}</h3>
        {!(sameText && cr.publish) && <p className="text-sm text-slate-600">{sizeOf(cr, standing)}</p>}
        {cr.meta.length > 0 && (
          <dl className="space-y-1 text-sm">
            {cr.meta.map((m) => (
              <div key={m.label} className="flex flex-wrap gap-x-2">
                <dt className="font-medium text-slate-700">{m.label}</dt>
                <dd className="min-w-0 break-words text-slate-600">
                  <del className="text-slate-500">{m.from}</del> → <ins className="no-underline">{m.to}</ins>
                </dd>
              </div>
            ))}
          </dl>
        )}
        {sameText ? (
          cr.publish && (
            <TextBox label="The document">
              <div className="p-4">
                <MarkdownView content={cr.content} docKey={`review-${cr.id}`} checklistProgress={false} />
              </div>
            </TextBox>
          )
        ) : (
          <TextBox label="The change">
            <DocDiff oldText={cr.live.content} newText={cr.content} oldTitle={cr.live.title} newTitle={cr.title} docKey={`review-${cr.id}`} />
          </TextBox>
        )}
      </section>

      {cr.can ? (
        <div className="space-y-3 border-t border-slate-200 pt-4">
          {words.field(cr.own ? "Note" : `Note to ${cr.author_name}`, cr.own ? "You sent this yourself, so nobody is told." : "Needed to send it back. It goes with your answer, by bell and email.")}
          <div className="flex flex-wrap gap-2">
            <Button icon={<Check />} busy={busy === "approve"} disabled={busy !== ""} onClick={() => void approve()}>
              Approve
            </Button>
            <Button variant="secondary" icon={<Undo2 />} busy={busy === "back"} disabled={busy !== ""} onClick={() => void sendBack()}>
              Send back
            </Button>
          </div>
        </div>
      ) : (
        <p className="border-t border-slate-200 pt-4 text-sm text-slate-500">{cr.why_not}</p>
      )}
    </PaneCard>
  );
}
