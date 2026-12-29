// Content review reminders: mark a document for periodic re-review and get
// nudged when it's due, so knowledge doesn't quietly go out of date. A
// document with an interval has a due date; "mark as reviewed" (or any real
// content edit) pushes the due date a full interval out. When a review comes
// due, approvers get one email per document (via the editable review_due
// template) and due docs surface on the dashboard and the doc page.

import "server-only";
import { pool } from "./db";
import { mailOrigin } from "./workspace-origin";

async function q<T = any>(sql: string, params: any[] = []): Promise<T[]> {
  return (await pool().query(sql, params)).rows as T[];
}

export const REVIEW_INTERVALS = [30, 60, 90, 180, 365];

/** Set (interval in days) or clear (null) a document's review schedule. */
export async function setReviewSchedule(docId: number, intervalDays: number | null): Promise<void> {
  if (intervalDays === null) {
    await q(
      `UPDATE documents SET review_interval_days = NULL, review_due_at = NULL,
         review_reminded_at = NULL WHERE id = $1`,
      [docId]
    );
    return;
  }
  // A fresh schedule starts a full interval from now; changing the interval
  // on an existing schedule re-anchors from now as well (simplest to reason
  // about: "review every N days, starting today").
  await q(
    `UPDATE documents SET review_interval_days = $2,
       review_due_at = now() + make_interval(days => $2),
       review_reminded_at = NULL
     WHERE id = $1`,
    [docId, intervalDays]
  );
}

/** Record an explicit review: due date moves a full interval out. */
export async function markReviewed(docId: number, reviewerName: string): Promise<boolean> {
  const r = await pool().query(
    `UPDATE documents SET last_reviewed_at = now(), last_reviewed_by = $2,
       review_due_at = now() + make_interval(days => review_interval_days),
       review_reminded_at = NULL
     WHERE id = $1 AND review_interval_days IS NOT NULL`,
    [docId, reviewerName]
  );
  return (r.rowCount ?? 0) > 0;
}

/** A document's review dates before somebody said it is still correct, and the due date that set. */
export interface ReviewedBefore {
  id: number;
  due: string;
  reminded: string | null;
  last_at: string | null;
  last_by: string | null;
  now: string;
}

const SAME_MOMENT = (column: string, param: string) => `date_trunc('milliseconds', ${column}) = date_trunc('milliseconds', ${param}::timestamptz)`;

/**
 * "Still correct" (1.29.13): markReviewed for a published document that is due
 * at exactly `due`, the date the person was shown. Null when it isn't any
 * more: someone else checked it, or edited it, first. One of two presses at
 * the same moment finds the other's date and gets null.
 */
export async function confirmStillCorrect(docId: number, due: string, reviewerName: string): Promise<ReviewedBefore | null> {
  const rows = await q<ReviewedBefore>(
    `WITH was AS (
       SELECT id, review_due_at, review_reminded_at, last_reviewed_at, last_reviewed_by FROM documents
        WHERE id = $1 AND deleted_at IS NULL AND branch_of IS NULL AND status = 'published'
          AND review_interval_days IS NOT NULL AND review_due_at <= now() AND ${SAME_MOMENT("review_due_at", "$2")}
        FOR UPDATE)
     UPDATE documents d SET last_reviewed_at = now(), last_reviewed_by = $3,
       review_due_at = now() + make_interval(days => d.review_interval_days), review_reminded_at = NULL
     FROM was WHERE d.id = was.id
     RETURNING d.id, was.review_due_at AS due, was.review_reminded_at AS reminded, was.last_reviewed_at AS last_at, was.last_reviewed_by AS last_by, d.review_due_at AS now`,
    [docId, due, reviewerName]
  );
  return rows[0] ?? null;
}

/** Undo of "Still correct": the dates as they were. False when the due date moved again since. */
export async function takeReviewBack(was: ReviewedBefore): Promise<boolean> {
  const r = await pool().query(
    `UPDATE documents SET review_due_at = $2::timestamptz, review_reminded_at = $3::timestamptz, last_reviewed_at = $4::timestamptz, last_reviewed_by = $5
     WHERE id = $1 AND deleted_at IS NULL AND ${SAME_MOMENT("review_due_at", "$6")}`,
    [was.id, was.due, was.reminded, was.last_at, was.last_by, was.now]
  );
  return (r.rowCount ?? 0) > 0;
}

/**
 * Email approvers/admins about reviews that just came due (one email per
 * document, sent once per due-cycle). Driven by the hourly scheduler tick.
 */
export async function remindDueReviews(): Promise<void> {
  // Claim atomically so concurrent instances can't double-send.
  const due = await q<{
    id: number;
    title: string;
    space_id: number;
    space_name: string;
    review_due_at: string;
  }>(
    `UPDATE documents d SET review_reminded_at = now()
     FROM spaces s
     WHERE s.id = d.space_id
       AND d.review_due_at IS NOT NULL AND d.review_due_at <= now()
       AND (d.review_reminded_at IS NULL OR d.review_reminded_at < d.review_due_at)
       AND d.deleted_at IS NULL AND d.branch_of IS NULL AND d.status = 'published'
     RETURNING d.id, d.title, d.space_id, s.name AS space_name, d.review_due_at`
  );
  if (due.length === 0) return;

  // Inbox notifications for approvers who can see the space — independent of
  // SMTP being configured.
  {
    const { listApproverIdsForSpace } = await import("./db");
    const { notify } = await import("./notifications");
    for (const doc of due) {
      try {
        await notify(await listApproverIdsForSpace(doc.space_id, 0), {
          kind: "review_due",
          title: `"${doc.title}" is due for content review`,
          body: `In ${doc.space_name}`,
          link: `/doc/${doc.id}`,
        });
      } catch (e) {
        console.error(`[reviews] inbox reminder for doc ${doc.id} failed:`, e);
      }
    }
  }

  const { mailConfigured } = await import("./mail-config");
  if (!(await mailConfigured())) return;

  // Per-user routing (1.19.0, lib/notify-policy): approvers can turn
  // review-reminder emails off or into a digest (Account → Notifications)
  // while keeping the inbox nudge, unless the workspace decides for them.
  const { emailGate } = await import("./notify-policy");
  const candidates = await q<{ id: number; email: string }>(
    `SELECT id, email FROM users
     WHERE status = 'active' AND role IN ('approver', 'admin')
       AND email IS NOT NULL AND email <> ''`
  );
  const gate = await emailGate(candidates.map((r) => r.id), "review_due");
  const recipients = candidates.filter((r) => gate.allows(r.id));
  if (recipients.length === 0) return;

  const { renderEmail } = await import("./email-templates");
  const { sendMail } = await import("./mailer");
  const { getAppSettings } = await import("./settings-store");
  const { formatDue } = await import("./format");
  const settings = await getAppSettings();
  // No request context in the scheduler: the configured custom domain is the
  // best origin we have (links degrade to relative paths without one).
  const origin = await mailOrigin();

  for (const doc of due) {
    try {
      const { subject, text, html } = await renderEmail(
        "review_due",
        {
          doc_title: doc.title,
          space_name: doc.space_name,
          due_date: formatDue(doc.review_due_at, settings),
          doc_url: `${origin}/doc/${doc.id}`,
        },
        origin
      );
      for (const r of recipients) {
        try {
          await gate.route(r.id, { title: `"${doc.title}" is due for content review`, body: `In ${doc.space_name}`, link: `/doc/${doc.id}` }, () =>
            sendMail([r.email], subject, text, html, undefined, undefined, { kind: "review" })
          );
        } catch (e) {
          console.error(`[reviews] reminder to ${r.email} failed:`, e);
        }
      }
    } catch (e) {
      console.error(`[reviews] reminder for doc ${doc.id} failed:`, e);
    }
  }
}
