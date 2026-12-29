// What approving a change does to its readers' confirmations (A6, 1.11.0), worked out as the route's pre-flight
// does, so the chips say it before anyone decides.

import { assessChange, type ChangeAssessment } from "@/components/ReconfirmModal";
import { people } from "@/components/compliance/copy";
import { changeSummary, describeChange } from "@/lib/diff";
import { changedPlaces, placesLabel, type ChangeDetail } from "@/lib/review-shared";

export type Standing =
  | { kind: "none" }
  | { kind: "metadata" }
  | { kind: "unaffected" }
  | { kind: "recommend"; policy: "keep" | "reset"; assessed: ChangeAssessment }
  | { kind: "undecided"; assessed: ChangeAssessment };

export function standingOf(cr: ChangeDetail): Standing {
  const { live, ack } = cr;
  if (!ack || cr.target_status !== "published") return { kind: "none" };
  const versionWorthy = cr.content !== live.content || cr.title !== live.title;
  if (!versionWorthy && live.status === "published") return { kind: "metadata" };
  const base = ack.baseline ?? { title: live.title, content: live.content };
  if (cr.content === base.content && cr.title === base.title) return { kind: "unaffected" };
  const assessed = assessChange({
    baseline: ack.baseline,
    loaded: { title: live.title, content: live.content },
    next: { title: cr.title, content: cr.content },
    baselineLabel: ack.rev != null ? `v${ack.rev}` : undefined,
  });
  if (cr.ack_policy === "keep" || cr.ack_policy === "reset") return { kind: "recommend", policy: cr.ack_policy, assessed };
  return { kind: "undecided", assessed };
}

/** How big the change is, in one sentence: against the text people confirmed where there is one, else against the live text. */
export function sizeOf(cr: ChangeDetail, standing: Standing): string {
  if (standing.kind === "recommend" || standing.kind === "undecided") return standing.assessed.hint;
  return describeChange(changeSummary(cr.live.content, cr.content, { oldTitle: cr.live.title, newTitle: cr.title }));
}

/** The heading over the diff. */
export function placesOf(cr: ChangeDetail): string {
  const text = changedPlaces(cr.live.content, cr.content);
  const n = (text ?? 0) + (cr.title !== cr.live.title ? 1 : 0) + cr.meta.length + (cr.moves_to ? 1 : 0);
  return text === null ? "What changes" : placesLabel(n);
}

/** The toast after an approval, from the route's ack_outcome. */
export function approvedToast(outcome: { substantive?: boolean; reset?: boolean; confirmations_reset?: number; decision_id?: number | null } | undefined): string {
  if (!outcome || !outcome.substantive || outcome.decision_id == null) return "Approved.";
  if (!outcome.reset) return "Approved. Confirmations kept.";
  const n = outcome.confirmations_reset ?? 0;
  return n === 0 ? "Approved. Everyone will be asked to re-confirm." : `Approved. ${people(n)} will be asked to re-confirm.`;
}
