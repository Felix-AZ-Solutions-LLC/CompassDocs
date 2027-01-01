// A reader's read confirmation of one document, worked out for the page that
// shows it: the document's own page and the handbook reader (1.39.0; it was
// written out on both, and the handbook's had no deadline and no reason). What
// it answers seeds the shared AckState, the notice over the text, the control
// in the slim bar and the card after the text, so they name one day and one
// version, wherever the document is read. It only reads. Server-only.

import "server-only";
import {
  getAckVersionInfo,
  getAttestedVersion,
  getCurrentAck,
  getLatestAck,
  getMyAssignment,
  getUserByUsername,
  lastAckDecision,
} from "./db";
import type { AckVersionInfo } from "./db";
import type { AckCardProps } from "@/components/AckCard";
import type { AckReason, AckSeed, PriorConfirmation } from "@/components/AckState";
import { resolvePolicyDefaults } from "./compliance";
import { getComplianceSettings } from "./compliance-settings";
import { dueChip, dueStickyLabel, overdueConfirmCopy, type DueTone } from "./ack-due";
import { formatDate, formatDue } from "./format";
import type { AppSettings } from "./settings";
import type { DocumentWithSpace, DocVersion, SessionUser } from "./types";

/**
 * Read confirmation applies to a published, required, non-branch document
 * when the feature is licensed, and never to a retired one (G3): retiring
 * switches the requirement off in the same UPDATE, but a row re-required
 * by a 1.11.2 binary while rolled back comes back as both, and the card
 * must not sit under the "Retired …" notice.
 */
export function confirmationAsked(licensed: boolean, doc: DocumentWithSpace): boolean {
  return licensed && doc.ack_required === 1 && doc.status === "published" && doc.branch_of === null && doc.ack_retired_at === null;
}

export interface AckView {
  /**
   * The policy asks this person (D1, 1.13.0): an open assignment row, so not
   * removed from the audience and not exempt. Everyone else reads the
   * document as any other; POST /ack answers them 400 as well.
   */
  assigned: boolean;
  seed: AckSeed;
  version: AckVersionInfo;
  /** The card's props but the document's id; null when it isn't shown: not asked, or their role can't record one. */
  card: Omit<AckCardProps, "docId" | "handbookId" | "history"> | null;
  /** The deadline for the notice's sentence ("… by 29 Oct 2026") and for the slim bar. */
  dueBy: string | null;
  dueSticky: { tone: DueTone; label: string } | null;
}

/** Whole calendar months from one moment to another, at least one ("It has been 12 months since…"). */
function monthsBetween(fromIso: string, toIso: string): number {
  const from = new Date(fromIso);
  const to = new Date(toIso);
  let months = (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + (to.getUTCMonth() - from.getUTCMonth());
  if (to.getUTCDate() < from.getUTCDate()) months -= 1;
  return Math.max(1, months);
}

/** The reset that explains a lapse: a ledger row, or the per-person ask read off the reader's own row (D4). */
interface LapseRow {
  decided_at: string;
  decided_by_name: string;
  reason: string;
  source: string;
  scope?: "all" | "users";
}

/** `versions` newest first, as listVersions gives them; `canSubmit` and `signature` are the caller's to decide, a handbook has rules of its own. */
export async function ackView({
  user,
  doc,
  versions,
  canSubmit,
  signature: asksSignature,
  fmt,
}: {
  user: SessionUser;
  doc: DocumentWithSpace;
  versions: DocVersion[];
  /** They may record one: document.ack_submit here. */
  canSubmit: boolean;
  /** A typed signature is asked (C2). */
  signature: boolean;
  /** The workspace's settings for this reader (settingsForUser). */
  fmt: AppSettings;
}): Promise<AckView> {
  const [myAck, version, myRow] = await Promise.all([getCurrentAck(doc.id, user.id), getAckVersionInfo(doc.id), getMyAssignment(doc.id, user.id)]);
  const shown = canSubmit && myRow !== null;
  // The re-confirmation view (B3): when no confirmation counts but the
  // reader has one that lapsed, the page works out what they confirmed
  // (getLatestAck, the version inferred for rows from before 1.10.0),
  // which versions came since, the text they confirmed (getAttestedVersion,
  // C5) and why they are asked again: the newest reset since they
  // confirmed, from the ledger, or the newest version's note when the
  // ledger has no row for it (a reset from before 1.10.0 left none). The
  // texts travel to the card as props, so no endpoint serves them.
  const priorAck = !myAck ? await getLatestAck(doc.id, user.id) : undefined;
  const confirmedVersionId = priorAck?.version_id ?? null;
  const revOf = new Map(versions.map((v, i) => [v.id, versions.length - i]));
  const changesSince = confirmedVersionId !== null ? versions.filter((v) => v.id > confirmedVersionId) : [];
  // Which reset is this reader's (D4, 1.13.0): when their own row's cycle
  // started after the document marker, a per-person ask restarted it, and
  // the ledger row stamped at that instant (scope 'users') is the reason.
  // A cycle restarted without one (a return to the audience) or a cycle no
  // later than the marker reads the newest whole-audience reset (scope
  // 'all'), so nobody is shown another person's per-person reason after a
  // reset of everyone.
  const rowCycleLater = Boolean(
    myRow && new Date(myRow.cycle_started_at).getTime() > new Date(doc.ack_revision_at).getTime()
  );
  const personalAsk = rowCycleLater && myRow?.asked_again ? myRow.asked_again : null;
  const [baselineVersion, lapseDecision] = priorAck
    ? await Promise.all([
        confirmedVersionId !== null ? getAttestedVersion(confirmedVersionId) : Promise.resolve(undefined),
        personalAsk
          ? Promise.resolve<LapseRow>({ ...personalAsk, source: "manual", scope: "users" })
          : lastAckDecision(doc.id, { outcome: "reset", scope: "all" }),
      ])
    : [undefined, null];
  const baseline =
    baselineVersion && baselineVersion.document_id === doc.id
      ? { title: baselineVersion.title, content: baselineVersion.content }
      : null;
  const newestSince = changesSince[0];
  // Only a reset taken after the person confirmed can be why they are asked
  // again; an older row belongs to a lapse they already dealt with.
  const lapseRow =
    priorAck && lapseDecision && new Date(lapseDecision.decided_at).getTime() >= new Date(priorAck.acknowledged_at).getTime()
      ? lapseDecision
      : null;
  const ackReason: AckReason | null =
    priorAck && lapseRow
      ? lapseRow.source === "recurrence"
        ? { kind: "recurrence", months: monthsBetween(priorAck.acknowledged_at, lapseRow.decided_at) }
        : {
            kind: lapseRow.scope === "users" ? "person" : lapseRow.source === "manual" ? "manual" : "edit",
            at: lapseRow.decided_at,
            by: lapseRow.decided_by_name || newestSince?.author || "",
            note: lapseRow.reason,
          }
      : newestSince
        ? { kind: "edit", at: newestSince.created_at, by: newestSince.author, note: newestSince.note }
        : null;
  const prior: PriorConfirmation | null = priorAck
    ? {
        ackedAt: priorAck.acknowledged_at,
        versionId: confirmedVersionId,
        rev: priorAck.rev,
        inferred: priorAck.version_inferred,
        changed: changesSince.length > 0,
        reason: ackReason,
      }
    : null;
  // The reader's deadline (E1, 1.13.0), from their own row and measured
  // with the policy's grace (the cascade), formatted here in the reader's
  // date format and the workspace zone so the card, the strip and the
  // sticky bar name one day: the card's chip and its overdue sentence, the
  // sticky bar's short chip, and the " by 29 Oct 2026" the strip's sentence
  // gains. All of them leave with the pending state (dueChip answers null
  // once a confirmation counts).
  const dueDefaults = shown && myRow?.due_at ? (await resolvePolicyDefaults(doc.id)).values : null;
  const dueRow = { due_at: myRow?.due_at ?? null, acknowledged_at: myAck?.acknowledged_at ?? null };
  // The deadline ends a day in the workspace's zone (lib/ack-due endOfDayIn): its day,
  // and the days left to it, are counted there, the same for every reader (formatDue).
  const dueFmt = (iso: string) => formatDue(iso, fmt);
  const dueNow = new Date();
  const dueZone = fmt.workspace_timezone || fmt.timezone || "UTC";
  const dueChipFor = dueDefaults ? dueChip(dueRow, dueDefaults, dueFmt, dueNow, dueZone) : null;
  const dueCue =
    dueChipFor && myRow?.due_at
      ? {
          tone: dueChipFor.tone,
          label: dueChipFor.label,
          overdueCopy: dueChipFor.tone === "error" ? overdueConfirmCopy(myRow.due_at, dueFmt) : null,
        }
      : null;
  const dueStickyWords = dueDefaults ? dueStickyLabel(dueRow, dueDefaults, dueNow, dueZone) : null;
  const dueSticky = dueChipFor && dueStickyWords ? { tone: dueChipFor.tone, label: dueStickyWords } : null;
  const dueBy = dueChipFor && myRow?.due_at ? dueFmt(myRow.due_at) : null;
  // The typed signature (C2): whether the reader's account has a password to
  // re-enter (a local account); an SSO account signs with its name and is
  // identified by its session. Read only when the card will ask, never echoed
  // to the client beyond the yes/no.
  const signature = shown && asksSignature;
  const localAccount = signature ? Boolean((await getUserByUsername(user.username))?.password_hash) : false;
  // The reader confirms the text on screen, which is the newest version:
  // POST /ack must cite it (409 otherwise). It is the marker's version too
  // except after a kept edit (A2), when the marker stays behind.
  const rev = version.latest_rev ?? version.rev ?? null;

  return {
    assigned: myRow !== null,
    version,
    seed: {
      ackedAt: myAck?.acknowledged_at ?? null,
      ackedVersionId: myAck?.version_id ?? null,
      ackedRev: myAck?.rev ?? null,
      versionId: version.latest_version_id ?? version.version_id ?? doc.ack_version_id,
      rev,
      canSubmit,
      prior,
    },
    dueBy,
    dueSticky,
    card: shown
      ? {
          // The name a signature must match (lib/attestation compares
          // against the same fallback) and the printed line's subject.
          readerName: user.name || user.username,
          // The policy's own confirmation statement (C2), else the workspace default (E4).
          statement: doc.ack_statement ?? (await getComplianceSettings()).compliance_statement_default,
          signature,
          localAccount,
          signedName: myAck?.signed_name ?? null,
          // The policy's dates (G1): "Effective 1 Jan 2026 · re-confirm yearly".
          effectiveAt: doc.ack_effective_at,
          recertMonths: doc.ack_recert_months,
          due: dueCue,
          // The newest version's provenance (C6), the one the reader
          // confirms: the stamped publisher over the byline, and the
          // approver when a change request carried it. A document with no
          // versions has every field blank, so the line still renders
          // without the clause.
          meta: {
            rev,
            publishedLabel: formatDate(version.latest_created_at ?? version.created_at ?? doc.updated_at, fmt),
            author: version.latest_published_by_name || version.latest_author || version.author || doc.author,
            approvedBy: version.latest_approved_by_name || undefined,
          },
          // The re-confirmation view (B3): the text on screen, the text the
          // reader confirmed and the versions in between.
          current: { title: doc.title, content: doc.content },
          baseline,
          changesSince: changesSince.map((v) => ({ id: v.id, rev: revOf.get(v.id) ?? 0, note: v.note, author: v.author, createdAt: v.created_at })),
        }
      : null,
  };
}
