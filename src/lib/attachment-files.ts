import "server-only";

// A document's files after they are attached (1.29.3): checked on the way in,
// replaced and renamed behind the same address, and served so that nobody
// keeps seeing the old one.
//
// Replacing a file changes what people read without touching the text, so it
// is held to what a change of text is:
//
//   who       attaching and deleting here (attachment.upload and
//             attachment.delete, and editing the space); on a page that is
//             live, or set to go live, publish rights in its space too. A
//             file has no place on a change request, so somebody whose edits
//             go to review adds the new file beside the old one instead.
//   history   the document gets a version that says so, with its text
//             unchanged, and the earlier file is kept with it: an earlier
//             version of the page still shows the file it had (?at=).
//   confirmed never on a page people are asked to confirm, or have confirmed.
//             A confirmation is of a version, and the record would point at a
//             file its reader never saw. There the new file is attached and
//             linked in the text, and saving asks who confirms again.

import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { canEditSpace, canPublishDirectly, scopeAllows, spaceScopeFor, userHolds } from "./access";
import { isPdf } from "./attached-pdf";
import { readFormCapped } from "./body-reader";
import { getAttachment, getDocument, pool } from "./db";
import { getAppSettings } from "./settings-store";
import { openUndo, sealUndo } from "./undo-token";
import { deleteUpload, isInlineImage, isInlineVideo, safeExt, saveUpload, sniffImage, uploadReadStream } from "./uploads";
import type { Attachment, DocumentWithSpace, SessionUser } from "./types";

/** The most characters a file's name keeps. */
export const FILENAME_MAX = 255;

/** A refusal in words, with its status, for the route to answer. */
export class FileChangeRefused extends Error {
  constructor(
    message: string,
    readonly status = 400
  ) {
    super(message);
  }
}

// --- On the way in --------------------------------------------------------------------

export interface IncomingFile {
  buf: Buffer;
  filename: string;
  mime: string;
  ext: string;
}

/** The file of an upload request, held to the workspace's limits: the same for a new attachment and for a replacement. */
export async function readIncomingFile(req: Request): Promise<IncomingFile> {
  const { max_attachment_mb, max_video_mb } = await getAppSettings();
  // What kind of file it is shows only once it is read, so reading stops at the larger of the two limits.
  const mostMb = Math.max(max_video_mb, max_attachment_mb);
  const form = await readFormCapped(req, mostMb * 1024 * 1024);
  if (form === "too-large") throw new FileChangeRefused(`File exceeds the ${mostMb} MB limit.`, 413);
  if (!form) throw new FileChangeRefused("Expected a file upload.");
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) throw new FileChangeRefused("No file provided.");
  // Videos get their own (larger) cap — screen recordings dwarf documents.
  const isVideo = (file.type || "").startsWith("video/");
  const capMb = isVideo ? mostMb : max_attachment_mb;
  if (file.size > capMb * 1024 * 1024) throw new FileChangeRefused(`File exceeds the ${capMb} MB ${isVideo ? "video " : ""}limit.`, 413);
  const ext = safeExt(file.name);
  return {
    buf: Buffer.from(await file.arrayBuffer()),
    filename: (file.name || `file${ext}`).slice(0, FILENAME_MAX),
    mime: file.type || "application/octet-stream",
    ext,
  };
}

// --- Who, and on which page -------------------------------------------------------------

/** The attachment and its document, for somebody who may attach files there; a page they can't see answers like no page. */
export async function editableAttachment(user: SessionUser, id: number): Promise<{ att: Attachment; doc: DocumentWithSpace }> {
  const att = Number.isInteger(id) && id > 0 && id <= 2_147_483_647 ? await getAttachment(id) : undefined;
  const doc = att ? await getDocument(att.document_id) : undefined;
  if (!att || !doc || !scopeAllows(await spaceScopeFor(user), doc.space_id)) throw new FileChangeRefused("Not found.", 404);
  if (!(await canEditSpace(user, doc.space_id)) || !(await userHolds(user, "attachment.upload", { spaceId: doc.space_id }))) {
    throw new FileChangeRefused("You don't have edit access to this space.", 403);
  }
  return { att, doc };
}

const CONFIRMED = "People confirm that they read this page, so a file on it can't change behind its link. Add the new file, link it in the text and save: there you choose whether everyone confirms again.";
const CONFIRMED_ELSEWHERE = "Another page that people confirm shows this file, so it can't change behind its link. Add the new file beside it instead.";
const NEEDS_REVIEW = "This page is published and your edits go to review, which a file can't. Add the new file beside this one, and change the link in the text.";

/** Live for readers now, or by itself on a date already set. */
const isLive = (doc: Pick<DocumentWithSpace, "status" | "publish_at">) => doc.status === "published" || doc.publish_at != null;

/** A document whose confirmations a changed file would falsify: people are asked now, or a record exists. */
const CONFIRMED_SQL = `((d.ack_required = 1 AND d.status = 'published' AND d.deleted_at IS NULL)
  OR EXISTS (SELECT 1 FROM acknowledgements a WHERE a.document_id = d.id))`;

/**
 * Why the files of this page can't be replaced by this person, in words, or
 * null. The Attachments panel asks it for the whole page; the route asks
 * again, with the file, which another confirmed page may show.
 */
export async function replaceRefusal(user: SessionUser, doc: DocumentWithSpace, attachmentId?: number): Promise<{ error: string; status: number } | null> {
  if (!(await userHolds(user, "attachment.delete", { spaceId: doc.space_id }))) {
    return { error: "Replacing a file takes the right to delete attachments here.", status: 403 };
  }
  const own = await pool().query(`SELECT 1 FROM documents d WHERE d.id = $1 AND ${CONFIRMED_SQL}`, [doc.id]);
  if (own.rowCount) return { error: CONFIRMED, status: 409 };
  if (isLive(doc) && !(await canPublishDirectly(user, doc.space_id))) return { error: NEEDS_REVIEW, status: 403 };
  if (attachmentId !== undefined) {
    const address = `/api/attachments/${attachmentId}`;
    const other = await pool().query(
      `SELECT 1 FROM documents d WHERE d.id <> $1 AND d.content LIKE $2 AND d.content ~ $3 AND ${CONFIRMED_SQL} LIMIT 1`,
      [doc.id, `%${address}%`, `${address}([^0-9]|$)`]
    );
    if (other.rowCount) return { error: CONFIRMED_ELSEWHERE, status: 409 };
  }
  return null;
}

// --- Replace --------------------------------------------------------------------------------

interface ReplaceUndo {
  id: number;
  /** The attachment_versions row to put back. */
  row: number;
  /** The file the replacement stored: anything else there now is a later change. */
  stored: string;
}

const actorName = (user: SessionUser) => user.name || user.username;

/** Put another file behind the same address. Answers what was there, and a token that puts it back. */
export async function replaceAttachment(user: SessionUser, id: number, file: IncomingFile): Promise<{ was: Attachment; now: Attachment; doc: DocumentWithSpace; undo?: string }> {
  const { att, doc } = await editableAttachment(user, id);
  const refused = await replaceRefusal(user, doc, att.id);
  if (refused) throw new FileChangeRefused(refused.error, refused.status);

  // Where the page shows it, it still has to be something the page can show.
  let { mime, ext } = file;
  if (isInlineImage(att.mime_type)) {
    const picture = sniffImage(file.buf);
    if (!picture) throw new FileChangeRefused("Replace a picture with a PNG, JPEG, GIF or WebP picture, so it still shows where the page uses it.");
    ({ mime, ext } = picture);
  } else if (isInlineVideo(att.mime_type) && !isInlineVideo(mime)) {
    throw new FileChangeRefused("Replace a video with an MP4, WebM, OGG or MOV video, so it still plays where the page uses it.");
  }

  const stored = await saveUpload(file.buf, ext);
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    // Under the document's own lock: nobody turns read confirmation on, or confirms, in between.
    await client.query("SELECT 1 FROM documents WHERE id = $1 FOR UPDATE", [doc.id]);
    const was = (await client.query<Attachment>("SELECT * FROM attachments WHERE id = $1 FOR UPDATE", [att.id])).rows[0];
    if (!was) throw new FileChangeRefused("Not found.", 404);
    if ((await client.query(`SELECT 1 FROM documents d WHERE d.id = $1 AND ${CONFIRMED_SQL}`, [doc.id])).rowCount) throw new FileChangeRefused(CONFIRMED, 409);
    const note = was.filename === file.filename ? `Replaced the file ${was.filename}` : `Replaced the file ${was.filename} with ${file.filename}`;
    const version = await client.query<{ id: number }>(
      `INSERT INTO doc_versions (document_id, title, content, author, note, published_by, published_by_name)
       SELECT id, title, content, $2, $3, $4, $2 FROM documents WHERE id = $1 RETURNING id`,
      [doc.id, actorName(user), note.slice(0, 500), user.id]
    );
    const row = await client.query<{ id: number }>(
      `INSERT INTO attachment_versions (attachment_id, version_id, filename, stored_name, mime_type, size, created_by, origin, replaced_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
      [
        was.id,
        version.rows[0].id,
        was.filename,
        was.stored_name,
        was.mime_type,
        was.size,
        was.created_by,
        JSON.stringify({ added_via: was.added_via ?? "", placed_markdown: was.placed_markdown ?? "", placed_request_id: was.placed_request_id ?? null }),
        user.id,
      ]
    );
    // It is this person's file now: "Added by Claude" and its Undo went with the old one.
    const now = await client.query<Attachment>(
      `UPDATE attachments SET filename = $2, stored_name = $3, mime_type = $4, size = $5, created_by = $6,
              added_via = '', placed_markdown = '', placed_request_id = NULL
        WHERE id = $1 RETURNING *`,
      [was.id, file.filename, stored, mime, file.buf.length, user.id]
    );
    await client.query("COMMIT");
    const undo: ReplaceUndo = { id: was.id, row: row.rows[0].id, stored };
    return { was, now: now.rows[0], doc, undo: sealUndo("attachment", user.id, undo) };
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    await deleteUpload(stored);
    throw e;
  } finally {
    client.release();
  }
}

/** Put the earlier file back, exactly: its name, its bytes, where it came from, and no version that says otherwise. */
export async function undoReplace(user: SessionUser, id: number, token: unknown): Promise<{ now: Attachment; doc: DocumentWithSpace } | null> {
  const t = openUndo<ReplaceUndo>(token, "attachment", user.id);
  if (!t || t.id !== id) return null;
  const { att, doc } = await editableAttachment(user, id);
  const refused = await replaceRefusal(user, doc, att.id);
  if (refused) throw new FileChangeRefused(refused.error, refused.status);
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT 1 FROM documents WHERE id = $1 FOR UPDATE", [doc.id]);
    if ((await client.query(`SELECT 1 FROM documents d WHERE d.id = $1 AND ${CONFIRMED_SQL}`, [doc.id])).rowCount) throw new FileChangeRefused(CONFIRMED, 409);
    const row = (
      await client.query<{ version_id: number }>(
        `DELETE FROM attachment_versions v USING attachments a
          WHERE v.id = $1 AND a.id = $2 AND v.attachment_id = a.id AND a.stored_name = $3 RETURNING v.*`,
        [t.row, id, t.stored]
      )
    ).rows[0] as Record<string, any> | undefined;
    if (!row) throw new FileChangeRefused("Someone has changed this file since. Nothing was undone.", 409);
    const origin = (row.origin ?? {}) as { added_via?: string; placed_markdown?: string; placed_request_id?: number | null };
    const now = await client.query<Attachment>(
      `UPDATE attachments SET filename = $2, stored_name = $3, mime_type = $4, size = $5, created_by = $6,
              added_via = $7, placed_markdown = $8, placed_request_id = $9
        WHERE id = $1 RETURNING *`,
      [id, row.filename, row.stored_name, row.mime_type, row.size, row.created_by, origin.added_via ?? "", origin.placed_markdown ?? "", origin.placed_request_id ?? null]
    );
    // The version only said "Replaced the file". One that something else has come to rest on stays.
    await client.query(
      `DELETE FROM doc_versions v WHERE v.id = $1 AND v.document_id = $2
          AND NOT EXISTS (SELECT 1 FROM doc_versions n WHERE n.document_id = v.document_id AND n.id > v.id)
          AND NOT EXISTS (SELECT 1 FROM documents d WHERE d.ack_version_id = v.id)`,
      [row.version_id, doc.id]
    );
    await client.query("COMMIT");
    await deleteUpload(t.stored);
    return { now: now.rows[0], doc };
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

// --- Rename -----------------------------------------------------------------------------------

/**
 * The name to store: one line, no folders, and the ending the file has. The
 * ending says what opens it, so a rename never changes it: "Guide" and
 * "Guide.docx" on a PDF become "Guide.pdf" and "Guide.docx.pdf".
 */
export function renamed(raw: string, current: string): string | null {
  const base = (raw.split(/[\\/]/).pop() ?? "")
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069"<>|*?:]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const ext = safeExt(current);
  const stem = ext && base.toLowerCase().endsWith(ext) ? base.slice(0, -ext.length).trim() : base;
  if (!stem || /^\.+$/.test(stem)) return null;
  return `${stem.slice(0, FILENAME_MAX - ext.length)}${ext}`;
}

export async function renameAttachment(user: SessionUser, id: number, raw: unknown): Promise<{ was: string; now: Attachment; doc: DocumentWithSpace }> {
  const { att, doc } = await editableAttachment(user, id);
  if (typeof raw !== "string" || raw.length > 1000) throw new FileChangeRefused("Enter a name.");
  const name = renamed(raw, att.filename);
  if (!name) throw new FileChangeRefused("Enter a name.");
  const r = await pool().query<Attachment>("UPDATE attachments SET filename = $2 WHERE id = $1 RETURNING *", [att.id, name]);
  if (!r.rows[0]) throw new FileChangeRefused("Not found.", 404);
  return { was: att.filename, now: r.rows[0], doc };
}

// --- On the page ------------------------------------------------------------------------------

/** Show an attached PDF on the page, or don't. The rights to attach a file here. */
export async function showOnPage(user: SessionUser, id: number, on: unknown): Promise<{ now: Attachment; doc: DocumentWithSpace }> {
  const { att, doc } = await editableAttachment(user, id);
  if (typeof on !== "boolean") throw new FileChangeRefused("Say whether to show it.");
  if (!isPdf(att)) throw new FileChangeRefused("Only a PDF can be shown on the page.");
  const r = await pool().query<Attachment>("UPDATE attachments SET on_page = $2 WHERE id = $1 RETURNING *", [att.id, on]);
  if (!r.rows[0]) throw new FileChangeRefused("Not found.", 404);
  return { now: r.rows[0], doc };
}

// --- Earlier files ------------------------------------------------------------------------------

/** The files an attachment had before: what goes with it when it is deleted. */
export async function earlierStoredNames(attachmentId: number): Promise<string[]> {
  const r = await pool().query<{ stored_name: string }>("SELECT stored_name FROM attachment_versions WHERE attachment_id = $1", [attachmentId]);
  return r.rows.map((x) => x.stored_name);
}

export interface ServedFile {
  filename: string;
  stored_name: string;
  mime_type: string;
  size: number;
}

/** The file an attachment had when a version of a document was saved; undefined when it is the one it has now. */
export async function fileAsOf(attachmentId: number, versionId: number): Promise<ServedFile | undefined> {
  const r = await pool().query<ServedFile>(
    "SELECT filename, stored_name, mime_type, size FROM attachment_versions WHERE attachment_id = $1 AND version_id > $2 ORDER BY version_id LIMIT 1",
    [attachmentId, versionId]
  );
  return r.rows[0];
}

export interface ReplacedFile {
  /** The version that says the file was replaced. */
  version_id: number;
  attachment_id: number;
  /** Its name before. */
  filename: string;
}

/** Every replacement on a document, oldest first (Version history). */
export async function replacedFiles(documentId: number): Promise<ReplacedFile[]> {
  const r = await pool().query<ReplacedFile>(
    `SELECT v.version_id, v.attachment_id, v.filename FROM attachment_versions v
       JOIN attachments a ON a.id = v.attachment_id WHERE a.document_id = $1 ORDER BY v.version_id`,
    [documentId]
  );
  return r.rows;
}

// --- Serving --------------------------------------------------------------------------------------

/**
 * A stored file as an answer. The address of a file outlives its bytes since
 * they can be replaced, so a browser may keep a copy but asks each time
 * whether it is still the one (`no-cache` with an ETag, a 304 while it is),
 * and a video that was replaced while playing starts over rather than
 * joining two files (If-Range). Null when the store has no such file.
 */
export function serveFile(req: Request, file: ServedFile, extra: Record<string, string> = {}): { res: Response; whole: boolean } | null {
  const inline = isInlineImage(file.mime_type) || isInlineVideo(file.mime_type);
  // Hashed: the stored name itself is nobody's to know. The name is in it, so a rename reaches a kept copy.
  const etag = `"${createHash("sha256").update(`${file.stored_name}\n${file.mime_type}\n${file.filename}`).digest("base64url").slice(0, 27)}"`;
  const headers: Record<string, string> = {
    "Content-Type": inline ? file.mime_type : "application/octet-stream",
    "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private, no-cache",
    ETag: etag,
    "Accept-Ranges": "bytes",
    ...extra,
  };
  const held = req.headers.get("if-none-match");
  if (held && held.split(",").some((t) => t.trim().replace(/^W\//, "") === etag || t.trim() === "*")) {
    return { res: new Response(null, { status: 304, headers }), whole: false };
  }

  // Byte-range support (video seeking; Safari refuses to play without it): "start-", "start-end", or the suffix form "-lastN".
  const ifRange = req.headers.get("if-range");
  const m = ifRange && ifRange.trim() !== etag ? null : /^bytes=(\d*)-(\d*)$/.exec((req.headers.get("range") ?? "").trim());
  if (m && (m[1] || m[2])) {
    const start = m[1] ? Number(m[1]) : Math.max(0, file.size - Number(m[2]));
    const end = m[1] && m[2] ? Math.min(Number(m[2]), file.size - 1) : file.size - 1;
    if (!Number.isFinite(start) || start >= file.size || start > end) {
      return { res: new Response(null, { status: 416, headers: { "Content-Range": `bytes */${file.size}` } }), whole: false };
    }
    const part = uploadReadStream(file.stored_name, { start, end });
    if (!part) return null;
    return {
      res: new Response(Readable.toWeb(part) as unknown as ReadableStream, {
        status: 206,
        headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${file.size}`, "Content-Length": String(end - start + 1) },
      }),
      whole: false,
    };
  }
  const stream = uploadReadStream(file.stored_name);
  if (!stream) return null;
  return { res: new Response(Readable.toWeb(stream) as unknown as ReadableStream, { headers: { ...headers, "Content-Length": String(file.size) } }), whole: true };
}

/** A FileChangeRefused, or a server with no room left for files, as the route's answer; anything else goes on up. */
export function refusalResponse(e: unknown): NextResponse {
  if (e instanceof FileChangeRefused) return NextResponse.json({ error: e.message }, { status: e.status });
  if (["ENOSPC", "EDQUOT"].includes((e as { code?: string } | null)?.code ?? "")) {
    console.warn("[uploads] the disk for uploaded files is full");
    return NextResponse.json({ error: "The server's disk for files is full, so this file wasn't saved. Ask your administrator to make room." }, { status: 507 });
  }
  throw e;
}
