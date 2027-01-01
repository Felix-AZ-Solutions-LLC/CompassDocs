import "server-only";

// File requests (1.29.1): a file the Claude connector is waiting for, for one
// document or ticket, from one person. Three kinds (lib/file-requests-schema):
//
//   ask      the person's open CompassDocs tab shows a tray asking for it.
//            No token: their own signed-in session is what answers.
//   command  the assistant uploads the file itself: a curl command with a
//            one-time token, good for ten minutes.
//   link     the /upload/<token> page of request_upload, the last resort.
//
// What makes a token safe to hand to an assistant or put in a chat: it does
// one thing (add one file to the one target it was made for), it reads
// nothing, it lives minutes, only its SHA-256 is stored, and it is spent in
// the UPDATE that claims it. A file that is refused (too large, a kind that
// can't be attached) gives the claim back, so a slip doesn't cost a new link.
// Whether the person may still write to the target is checked again when the
// file arrives (lib/file-intake).

import { createHash, randomBytes } from "node:crypto";
import { pool } from "./db";
import { FILE_REQUEST_MINUTES } from "./file-requests-shared";
import type { WaitingFile } from "./file-requests-shared";
import { ticketRef } from "./helpdesk/ticket-ref";

export type FileRequestKind = "ask" | "command" | "link";
export type TicketAs = "note" | "draft" | "request";
/** What to put in a document's text: nothing, the picture or a link to the file, its text as a code block (with or without the file). */
export type BodyMode = "none" | "show" | "code" | "code_only";
export type BodyPosition = "append" | "top";

export interface FileRequest {
  id: number;
  kind: FileRequestKind;
  user_id: number;
  document_id: number | null;
  ticket_id: number | null;
  ticket_as: TicketAs | "";
  accept: "image" | "any";
  filename: string;
  note: string;
  body_mode: BodyMode;
  position: BodyPosition;
  alt: string;
  created_at: string;
  expires_at: string;
  used_at: string | null;
  closed_at: string | null;
  last_error: string;
  result: Record<string, unknown> | null;
}

/** Never the token hash: nothing that reads a request needs it. */
const COLS =
  "id, kind, user_id, document_id, ticket_id, ticket_as, accept, filename, note, body_mode, position, alt, created_at, expires_at, used_at, closed_at, last_error, result";

/** Files one person can be asked for at a time. */
export const WAITING_MAX = 5;

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

export class TooManyWaitingError extends Error {
  constructor() {
    super(`CompassDocs is already waiting for ${WAITING_MAX} files from this person. Let them send or dismiss those first (file_status lists them).`);
  }
}

export interface NewFileRequest {
  kind: FileRequestKind;
  userId: number;
  documentId?: number | null;
  ticketId?: number | null;
  ticketAs?: TicketAs | "";
  accept?: "image" | "any";
  filename?: string;
  note?: string;
  bodyMode?: BodyMode;
  position?: BodyPosition;
  alt?: string;
}

/**
 * Open a request. The token comes back once, here, and is null for 'ask'.
 * Asking again for the same file on the same target renews the one that is
 * waiting, so a repeated call never stacks the tray.
 */
export async function createFileRequest(input: NewFileRequest): Promise<{ request: FileRequest; token: string | null }> {
  const minutes = FILE_REQUEST_MINUTES[input.kind];
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    if (input.kind === "ask") {
      // One at a time per person, so two calls together can't pass the limit.
      await client.query("SELECT pg_advisory_xact_lock(728351, $1)", [input.userId]);
      const waiting = await client.query<FileRequest>(
        `SELECT ${COLS} FROM file_requests
          WHERE kind = 'ask' AND user_id = $1 AND used_at IS NULL AND closed_at IS NULL AND expires_at > now()`,
        [input.userId]
      );
      const same = waiting.rows.find(
        (r) =>
          r.document_id === (input.documentId ?? null) &&
          r.ticket_id === (input.ticketId ?? null) &&
          r.ticket_as === (input.ticketAs ?? "") &&
          r.filename === (input.filename ?? "")
      );
      if (same) {
        const { rows } = await client.query<FileRequest>(
          `UPDATE file_requests SET expires_at = now() + make_interval(mins => $2::int), note = $3, body_mode = $4, position = $5, alt = $6
            WHERE id = $1 RETURNING ${COLS}`,
          [same.id, minutes, input.note ?? "", input.bodyMode ?? "none", input.position ?? "append", input.alt ?? ""]
        );
        await client.query("COMMIT");
        return { request: rows[0], token: null };
      }
      if (waiting.rows.length >= WAITING_MAX) throw new TooManyWaitingError();
    }
    // 'cdu_' (CompassDocs upload) so a secret scanner can name one that leaks.
    const token = input.kind === "ask" ? null : `${input.kind === "command" ? "cdu_" : ""}${randomBytes(24).toString("base64url")}`;
    const { rows } = await client.query<FileRequest>(
      `INSERT INTO file_requests (kind, token_hash, user_id, document_id, ticket_id, ticket_as, accept, filename, note, body_mode, position, alt, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, now() + make_interval(mins => $13::int))
       RETURNING ${COLS}`,
      [
        input.kind,
        token && hash(token),
        input.userId,
        input.documentId ?? null,
        input.ticketId ?? null,
        input.ticketAs ?? "",
        input.accept ?? "any",
        (input.filename ?? "").slice(0, 255),
        (input.note ?? "").slice(0, 2000),
        input.bodyMode ?? "none",
        input.position ?? "append",
        (input.alt ?? "").slice(0, 300),
        minutes,
      ]
    );
    await client.query("COMMIT");
    return { request: rows[0], token };
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/** The request behind a token of this kind, without spending it. */
export async function requestByToken(kind: "command" | "link", token: string): Promise<FileRequest | undefined> {
  if (!token || token.length > 200) return undefined;
  const { rows } = await pool().query<FileRequest>(`SELECT ${COLS} FROM file_requests WHERE kind = $1 AND token_hash = $2`, [kind, hash(token)]);
  return rows[0];
}

/** One of a person's own requests; someone else's reads as none. */
export async function requestOf(userId: number, id: number): Promise<FileRequest | undefined> {
  if (!Number.isInteger(id) || id <= 0 || id > 2_147_483_647) return undefined;
  const { rows } = await pool().query<FileRequest>(`SELECT ${COLS} FROM file_requests WHERE id = $1 AND user_id = $2`, [id, userId]);
  return rows[0];
}

/** A person's requests of the last day, newest first (file_status without an id). */
export async function recentRequestsOf(userId: number): Promise<FileRequest[]> {
  const { rows } = await pool().query<FileRequest>(
    `SELECT ${COLS} FROM file_requests WHERE user_id = $1 AND created_at > now() - interval '1 day' ORDER BY id DESC LIMIT 10`,
    [userId]
  );
  return rows;
}

export type FileRequestState = "waiting" | "uploading" | "arrived" | "dismissed" | "expired" | "failed";

/** A claim this old without a result is one the server never finished (a restart mid-upload). */
const STUCK_MS = 15 * 60_000;

export function requestState(r: FileRequest, now = Date.now()): FileRequestState {
  if (r.result) return "arrived";
  if (r.used_at) return now - new Date(r.used_at).getTime() > STUCK_MS ? "failed" : "uploading";
  if (r.closed_at) return "dismissed";
  return new Date(r.expires_at).getTime() <= now ? "expired" : "waiting";
}

/**
 * Take a request, once. The UPDATE is the lock: of two uploads at the same
 * moment one gets the row and the other nothing, and expiry and Dismiss are
 * checked in the same statement.
 */
export async function claimRequest(id: number): Promise<boolean> {
  const r = await pool().query(
    "UPDATE file_requests SET used_at = now(), last_error = '' WHERE id = $1 AND used_at IS NULL AND closed_at IS NULL AND expires_at > now()",
    [id]
  );
  return (r.rowCount ?? 0) > 0;
}

/** The file was refused: the request is open again (until its time), and file_status says why. */
export async function releaseRequest(id: number, error: string): Promise<void> {
  await pool().query("UPDATE file_requests SET used_at = NULL, last_error = $2 WHERE id = $1 AND result IS NULL", [id, error.slice(0, 500)]);
}

export async function completeRequest(id: number, result: Record<string, unknown>): Promise<void> {
  await pool().query("UPDATE file_requests SET result = $2::jsonb, last_error = '' WHERE id = $1", [id, JSON.stringify(result)]);
}

/** The person said no. True when it was still waiting. */
export async function dismissRequest(userId: number, id: number): Promise<boolean> {
  const r = await pool().query(
    "UPDATE file_requests SET closed_at = now() WHERE id = $1 AND user_id = $2 AND kind = 'ask' AND used_at IS NULL AND closed_at IS NULL",
    [id, userId]
  );
  return (r.rowCount ?? 0) > 0;
}

/**
 * The files a person is being asked for, oldest first. The first query is one
 * partial-index probe that finds nothing for almost everyone; it rides on the
 * bell's own minute (GET /api/notifications), so waiting for a file adds no
 * request of its own to anybody else.
 */
export async function waitingFilesFor(userId: number): Promise<WaitingFile[]> {
  const { rows } = await pool().query<{
    id: number;
    filename: string;
    note: string;
    ticket_as: TicketAs | "";
    body_mode: BodyMode;
    expires_at: string;
    document_id: number | null;
    title: string | null;
    trashed: boolean;
    status: string;
    publish_at: string | null;
    space_id: number;
    number: number | null;
    step_ref: string | null;
  }>(
    `SELECT r.id, r.filename, r.note, r.ticket_as, r.body_mode, r.expires_at, r.document_id, d.title, d.deleted_at IS NOT NULL AS trashed, d.status, d.publish_at, d.space_id, t.number, t.step_ref
       FROM file_requests r
       LEFT JOIN documents d ON d.id = r.document_id
       LEFT JOIN hd_tickets t ON t.id = r.ticket_id
      WHERE r.kind = 'ask' AND r.user_id = $1 AND r.used_at IS NULL AND r.closed_at IS NULL AND r.expires_at > now()
      ORDER BY r.id`,
    [userId]
  );
  if (!rows.length) return [];
  // The titles are shown and the outcome promised under the person's rights as they are now: a page in a space they
  // lost is not named here, and one whose edits they send to review says so.
  const [{ getUserById }, { scopeAllows, spaceScopeFor }, { textNeedsReview }] = await Promise.all([import("./db"), import("./access"), import("./image-place")]);
  const user = await getUserById(userId);
  if (!user) return [];
  const scope = await spaceScopeFor(user);
  const open = rows.filter((r) => r.document_id === null || (!r.trashed && scopeAllows(scope, r.space_id)));
  if (!open.length) return [];
  const review = new Set<number>();
  for (const r of open) if (r.document_id !== null && r.body_mode !== "none" && (await textNeedsReview(user, r))) review.add(r.id);
  const { getAppSettings } = await import("./settings-store");
  const docMb = (await getAppSettings()).max_attachment_mb;
  const deskMb = open.some((r) => r.document_id === null) ? (await (await import("./helpdesk/attachments")).attachmentMaxBytes()) / 1024 / 1024 : 0;
  return open.map((r) => ({
    id: r.id,
    filename: r.filename,
    note: r.note,
    expires_at: r.expires_at,
    max_mb: r.document_id === null ? deskMb : docMb,
    ...(r.document_id !== null
      ? { target: r.title ?? "a document", target_url: `/doc/${r.document_id}`, outcome: r.body_mode === "none" ? "It is added to the page's attachments." : review.has(r.id) ? "It is added to the page's attachments. Showing it in the text waits for an approver." : "It is added to the page's attachments and its text." }
      : r.ticket_as === "request"
        ? { target: `your request ${ticketRef({ number: r.number!, step_ref: r.step_ref })}`, target_url: `/help/requests/${r.number}`, outcome: "It goes on your request, as your message." }
        : {
            target: `ticket ${ticketRef({ number: r.number!, step_ref: r.step_ref })}`,
            target_url: `/desk/tickets/${r.number}`,
            outcome: r.ticket_as === "draft" ? "It waits with the reply draft; nothing is sent." : "It is added as an internal note. The requester doesn't see it.",
          }),
  }));
}

/** The sweep: requests over a week old. The attachments they made are not touched. */
export async function sweepFileRequests(): Promise<number> {
  const r = await pool().query("DELETE FROM file_requests WHERE expires_at < now() - interval '7 days'");
  return r.rowCount ?? 0;
}
