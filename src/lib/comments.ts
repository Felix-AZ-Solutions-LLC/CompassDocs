// Document comments: workplace-safety rules + @mention notifications.
// Server-only. The rules live here so every write path enforces them:
//   - comments can be disabled workspace-wide (admin setting),
//   - bodies are checked against the admin's restricted-word list,
//   - @mentions notify the mentioned user by email (comment + doc link) AND
//     in the notification inbox (the sidebar bell), with a doc link,
//   - a new comment is told to the people in the thread and to the document's
//     authors (authorsToTell, 1.39.0).

import "server-only";
import { getDocument, pool, type DocComment } from "./db";
import { canSeeDrafts, scopeAllows, spaceScopeFor } from "./access";
import type { DocumentWithSpace, Role } from "./types";
import { notify } from "./notifications";
import { mailConfigured } from "./mail-config";
import { sendMail } from "./mailer";
import { renderEmail } from "./email-templates";

export const COMMENT_MAX_LEN = 4000;

/**
 * Parse the admin's restricted-word list (comma- or newline-separated,
 * case-insensitive). Returns the first restricted term found in `body`, or
 * null. Single words match on word boundaries ("ban" never flags "banana");
 * multi-word phrases match as substrings.
 */
export function findBlockedWord(body: string, blockedList: string): string | null {
  const terms = blockedList
    .split(/[\n,]+/)
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  if (terms.length === 0) return null;
  const lower = body.toLowerCase();
  for (const term of terms) {
    if (/\s/.test(term)) {
      if (lower.includes(term)) return term;
    } else {
      const esc = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (new RegExp(`(^|[^\\p{L}\\p{N}_])${esc}($|[^\\p{L}\\p{N}_])`, "u").test(lower)) return term;
    }
  }
  return null;
}

/** What a comment says, read from a request: the same bounds when it is written and when it is edited. */
export function readComment(payload: { body?: unknown; mention_ids?: unknown }, blockedList: string): { ok: true; body: string; mentionIds: number[] } | { ok: false; error: string } {
  const body = String(payload?.body ?? "").trim();
  if (!body) return { ok: false, error: "Comment is empty." };
  if (body.length > COMMENT_MAX_LEN) return { ok: false, error: `Comments are limited to ${COMMENT_MAX_LEN} characters.` };
  // Workplace-safety: restricted words block the whole comment, with a clear
  // reason so the author can fix it.
  const blocked = findBlockedWord(body, blockedList);
  if (blocked) return { ok: false, error: `Comment contains a restricted word ("${blocked}"). Please rephrase.` };
  // Mentions: ids come from the composer's picker, but we only honor ones
  // whose user is active — and notifications only go to users actually
  // resolvable at save time.
  const raw = Array.isArray(payload?.mention_ids) ? payload.mention_ids : [];
  return { ok: true, body, mentionIds: [...new Set(raw.map(Number).filter((n) => Number.isInteger(n) && n > 0 && n <= 2_147_483_647))].slice(0, 20) };
}

/** The document somebody may read the comments of: they can see it, drafts included only with that right. */
export async function commentableDocument(user: { id: number; role: Role }, id: number): Promise<DocumentWithSpace | null> {
  const doc = Number.isInteger(id) && id > 0 && id <= 2_147_483_647 ? await getDocument(id) : undefined;
  if (!doc || !scopeAllows(await spaceScopeFor(user), doc.space_id)) return null;
  if (doc.status === "draft" && !(await canSeeDrafts(user, doc.space_id))) return null;
  return doc;
}

/**
 * Who should answer a comment (1.39.0): the author of the newest version and
 * whoever wrote the document first, which is its first version's byline:
 * documents.author follows every save. Bylines are names, so a name becomes an
 * account the way a policy's author does (lib/db ACK_AUTHOR): the account
 * itself, or one linked to the directory person of that name. A version saved
 * by the account it names is that account's and no namesake's. Only people who
 * may still read the document, and never the commenter.
 */
export async function authorsToTell(doc: Pick<DocumentWithSpace, "id" | "author">, commenterId: number): Promise<number[]> {
  const { rows } = await pool().query<{ id: number; role: Role }>(
    `WITH ends AS (
       (SELECT author, published_by FROM doc_versions WHERE document_id = $1 ORDER BY id DESC LIMIT 1)
       UNION ALL
       (SELECT author, published_by FROM doc_versions WHERE document_id = $1 ORDER BY id LIMIT 1)
       UNION ALL
       SELECT $2::text, NULL WHERE NOT EXISTS (SELECT 1 FROM doc_versions WHERE document_id = $1)
     ), byline AS (
       SELECT e.author, (SELECT p.id FROM users p WHERE p.id = e.published_by AND e.author IN (p.name, p.username)) AS account FROM ends e
     )
     SELECT DISTINCT u.id, u.role FROM byline b JOIN users u ON u.status = 'active' AND u.id <> $3 AND (
       u.id = b.account
       OR (b.account IS NULL AND b.author <> '' AND (
         b.author IN (u.name, u.username)
         OR EXISTS (SELECT 1 FROM directory_people p WHERE p.id = u.directory_person_id AND p.name = b.author)
         OR EXISTS (SELECT 1 FROM users a WHERE a.directory_person_id = u.directory_person_id AND a.name = b.author))))`,
    [doc.id, doc.author, commenterId]
  );
  const may = await Promise.all(rows.map((u) => commentableDocument(u, doc.id)));
  return rows.filter((_, i) => may[i]).map((u) => u.id);
}

export interface MentionTarget {
  id: number;
  name: string;
  email: string;
  email_notifications: number;
}

/**
 * Notify each mentioned user: an email with the comment text + a link to the
 * document, and a dashboard announcement visible only to them with the same
 * link. Fire-and-forget from the write path (call with `void`); every failure
 * is logged, none block the comment.
 */
export async function notifyMentions(input: {
  targets: MentionTarget[];
  comment: Pick<DocComment, "body">;
  authorId: number;
  authorName: string;
  docId: number;
  docTitle: string;
  orgName: string;
  origin: string;
}): Promise<void> {
  const url = `${input.origin}/doc/${input.docId}#comments`;
  const excerpt =
    input.comment.body.length > 500 ? input.comment.body.slice(0, 500) + "…" : input.comment.body;

  const mailReady = await mailConfigured();

  // Same message for every target, so render the template once.
  let mail: { subject: string; text: string; html: string } | null = null;
  if (mailReady) {
    try {
      mail = await renderEmail(
        "mention",
        {
          author_name: input.authorName,
          doc_title: input.docTitle,
          comment: input.comment.body,
          doc_url: url,
          org_name: input.orgName,
          manage_url: `${input.origin}/account/notifications`,
        },
        input.origin
      );
    } catch (e) {
      console.error("Mention email render failed:", e);
    }
  }

  // Inbox notification (the bell) for everyone mentioned, in one shot.
  await notify(
    input.targets.filter((t) => t.id !== input.authorId).map((t) => t.id),
    {
      kind: "mention",
      title: `${input.authorName} mentioned you`,
      body: `In "${input.docTitle}": ${excerpt}`,
      link: `/doc/${input.docId}#comments`,
      actorName: input.authorName,
      origin: input.origin,
    }
  );

  // Email (1.19.0, lib/notify-policy): the workspace policy and the
  // person's mention-email choice, which before 1.19 was the master switch.
  const { emailGate } = await import("./notify-policy");
  const gate = await emailGate(
    input.targets.filter((t) => t.id !== input.authorId).map((t) => t.id),
    "mention"
  );
  for (const target of input.targets) {
    if (target.id === input.authorId) continue; // self-mentions don't notify

    if (!mail || !target.email) continue;
    try {
      const sent = mail;
      await gate.route(
        target.id,
        { title: `${input.authorName} mentioned you`, body: `In "${input.docTitle}": ${excerpt}`, link: `/doc/${input.docId}#comments` },
        () => sendMail([target.email], sent.subject, sent.text, sent.html, undefined, undefined, { kind: "mention" })
      );
    } catch (e) {
      console.error(`Mention email to ${target.email} failed:`, e);
    }
  }
}
