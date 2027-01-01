import "server-only";

// Files the Claude connector adds to documents and tickets (1.29.1): any
// kind, by every way that isn't "the model types out base64". The picture
// path (add_image) keeps its own module, lib/image-intake, and its own rules.
//
// The ways in (lib/mcp/file-tools, /api/file-requests, /api/upload-tickets)
// all end in placeFile() here, so each one gets the same checks:
//
//   who     the person the connector acts for, asked again when the file
//           arrives: what the app's own upload asks for a document
//           (attachment.upload, and editing that space) or a ticket (working
//           it with the right desk capability, or it being their own
//           request), plus the workspace's Claude connector level on tickets.
//   what    the workspace's own limits: the attachment (or video) size for a
//           document; the desk's size, allowed kinds and daily quota for a
//           ticket.
//   where   a document: an attachment, and optionally the picture, a link or
//           a code block in the text. A published page whose edits go to
//           review gets the file at once and the text change in the queue.
//           A ticket: an internal note, or a file waiting with a reply
//           draft. Nothing here is sent to a requester. A person's own
//           request: their own message, as when they attach it in Get help.
//
// Every file is audited with where it came from. Addresses are recorded by
// host only (a signed address is a credential), and upload tokens never.

import { audit, auditAckDecision, actorFrom } from "./audit";
import { canEditSpace, scopeAllows, spaceScopeFor, userHolds } from "./access";
import { createAttachment, getAttachment, deleteAttachmentRow, getChangeRequest, getDocument, pool, rejectChangeRequest, updateDocument } from "./db";
import { asText, codeLanguage, extOf, fenced, isPictureName, isVideoName, recordedType } from "./file-kinds";
import { CLAUDE_UNDO_HOURS } from "./file-requests-shared";
import type { BodyMode, BodyPosition, TicketAs } from "./file-requests";
import { imageAltText, INTAKE_FETCH_MS } from "./image-intake";
import { placeImage, textNeedsReview } from "./image-place";
import { readResponseCapped, safeFetch } from "./safe-fetch";
import { getAppSettings } from "./settings-store";
import { deleteUpload, safeExt, saveUpload, sniffImage } from "./uploads";
import type { Role } from "./types";
import type { HdTicket } from "./helpdesk/types";
import { ticketRef } from "./helpdesk/ticket-ref";

/** The person a file is added as: an API user or a signed-in session. */
export interface Placer {
  id: number;
  role: Role;
  name: string;
  username: string;
  email: string;
}

type Doc = NonNullable<Awaited<ReturnType<typeof getDocument>>>;

export type FileTarget = { kind: "document"; doc: Doc } | { kind: "ticket"; ticket: HdTicket; as: TicketAs };

/** A refusal in words for whoever sent the file; `status` for the HTTP routes. */
export class FileRefused extends Error {
  constructor(
    message: string,
    readonly status = 400
  ) {
    super(message);
  }
}

const MB = 1024 * 1024;

/** The most text a tool call may carry as a file: far more than a script or an export, far less than an argument that stalls the client. */
export const TEXT_FILE_MAX = 512 * 1024;
/** The longest text put into a page as a code block; past it a page stops being readable. */
export const CODE_BLOCK_MAX = 64 * 1024;

const sizeOf = (n: number) => (n < 1024 ? `${n} bytes` : n < MB ? `${Math.round(n / 1024)} KB` : `${(n / MB).toFixed(1)} MB`);

// --- Who ---------------------------------------------------------------------------

/** The document, when this person may attach files to it in the app; the same refusals as add_image. */
export async function documentTarget(user: Placer, id: unknown): Promise<FileTarget> {
  const n = Number(id);
  const doc = Number.isInteger(n) && n > 0 ? await getDocument(n) : undefined;
  if (!doc || !scopeAllows(await spaceScopeFor(user), doc.space_id)) throw new FileRefused(`No document with id ${String(id)}.`, 404);
  if (!(await userHolds(user, "attachment.upload", { spaceId: doc.space_id }))) {
    throw new FileRefused("You don't have permission to upload files to this document. Ask an admin for authoring access.", 403);
  }
  if (!(await canEditSpace(user, doc.space_id))) throw new FileRefused("You don't have edit access to this document's space.", 403);
  return { kind: "document", doc };
}

/**
 * The ticket, and what this person may do with a file on it. `as` undefined
 * picks for them: an internal note when they work the ticket, their own
 * message when it is their request. A ticket they can't see answers like one
 * that doesn't exist.
 */
export async function ticketTarget(user: Placer, rawNumber: unknown, as?: TicketAs): Promise<FileTarget> {
  const [{ helpdeskLicensed, HD_LICENCE_ERROR, hdHolds, ticketRelation }, { getTicketByNumber }, { ticketNumberFor }, { hdCan, HD_FORBIDDEN }, connector] = await Promise.all([
    import("./helpdesk/access"),
    import("./helpdesk/tickets"),
    import("./helpdesk/ticket-lookup"),
    import("./helpdesk/roles"),
    import("./helpdesk/claude-connector"),
  ]);
  if (!(await helpdeskLicensed())) throw new FileRefused(HD_LICENCE_ERROR, 402);
  const level = await connector.getClaudeLevel();
  if (connector.HD_CLAUDE_LEVEL_RANK[level] < connector.HD_CLAUDE_LEVEL_RANK.notes) {
    throw new FileRefused(`This workspace's Claude connector is set to "${connector.HD_CLAUDE_LEVEL_LABEL[level]}", so Claude can't add files in the helpdesk (Desk settings → Claude connector). Nothing was saved.`, 403);
  }
  const number = await ticketNumberFor(rawNumber);
  const t = number ? await getTicketByNumber(number) : undefined;
  const relation = t ? await ticketRelation(user, t) : null;
  if (!t || !relation) throw new FileRefused(`No ticket #${String(rawNumber).trim().replace(/^#/, "")} that you can see.`, 404);
  const own = t.requester_id === user.id;
  const want: TicketAs = as ?? (relation === "agent" ? "note" : "request");
  if (want === "request") {
    // hd_reply_to_request's own rules: the requester, or someone copied who doesn't work the ticket.
    if (!own && relation === "agent") throw new FileRefused(`${ticketRef(t)} isn't this person's own request. Add the file as an internal note or to the reply draft.`, 409);
    if (!own && relation !== "cc") throw new FileRefused(`${ticketRef(t)} isn't this person's own request.`, 403);
    if (!(await hdHolds(user, "helpdesk.request"))) throw new FileRefused(HD_FORBIDDEN, 403);
    if (t.status === "closed") throw new FileRefused("This request is closed. Raise a new one with hd_create_request.", 409);
  } else {
    if (relation !== "agent") throw new FileRefused(`Only an agent who works ${ticketRef(t)} can do that. On the person's own request, use ticket_as "my_request".`, 403);
    const teamId = t.team_id;
    const may =
      want === "note"
        ? await hdCan(user, "tickets.internal_note", { teamId })
        : (await hdCan(user, "tickets.reply_public", { teamId })) || (await hdCan(user, "tickets.reply_needs_review", { teamId }));
    if (!may) throw new FileRefused(`${HD_FORBIDDEN} (${want === "note" ? "Add internal notes" : "Reply to the requester"})`, 403);
  }
  const locked = await (await import("./helpdesk/merge")).mergedLock(t);
  if (locked) throw new FileRefused(locked, 409);
  return { kind: "ticket", ticket: t, as: want };
}

/** The target of a stored request, checked again for this person. */
export async function targetOfRequest(user: Placer, r: { document_id: number | null; ticket_id: number | null; ticket_as: TicketAs | "" }): Promise<FileTarget> {
  if (r.document_id !== null) return documentTarget(user, r.document_id);
  const { getTicketRow } = await import("./helpdesk/tickets");
  const t = r.ticket_id !== null ? await getTicketRow(r.ticket_id) : undefined;
  if (!t) throw new FileRefused("That ticket no longer exists.", 410);
  return ticketTarget(user, t.number, r.ticket_as || undefined);
}

export function targetLabel(target: FileTarget): string {
  if (target.kind === "document") return target.doc.title;
  return target.as === "request" ? `your request ${ticketRef(target.ticket)}` : `ticket ${ticketRef(target.ticket)}`;
}

export function targetPath(target: FileTarget): string {
  if (target.kind === "document") return `/doc/${target.doc.id}`;
  return target.as === "request" ? `/help/requests/${target.ticket.number}` : `/desk/tickets/${target.ticket.number}`;
}

// --- What --------------------------------------------------------------------------

/** The largest file this target takes, bytes. */
export async function limitFor(target: FileTarget, filename: string): Promise<number> {
  if (target.kind === "ticket") return (await import("./helpdesk/attachments")).attachmentMaxBytes();
  const { max_attachment_mb, max_video_mb } = await getAppSettings();
  // The app's own rule: a video has its own, larger limit.
  return (isVideoName(filename) ? Math.max(max_attachment_mb, max_video_mb) : max_attachment_mb) * MB;
}

export const tooLarge = (max: number) => new FileRefused(`That file is over the ${Math.round(max / MB)} MB limit for files here.`, 413);

/** A name safe to store and show: no folders, no control characters. */
export async function cleanName(raw: unknown, fallback = "file"): Promise<string> {
  const { cleanFilename } = await import("./helpdesk/attachments");
  const name = cleanFilename(String(raw ?? ""));
  return name === "file" ? fallback : name;
}

/** The name a server gave the file: Content-Disposition, else the last part of the address. */
function nameFromResponse(res: Response, url: string): string {
  const cd = res.headers.get("content-disposition") ?? "";
  const star = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/.exec(cd)?.[1];
  const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(cd)?.[1];
  const last = (() => {
    try {
      return new URL(url).pathname.split("/").filter(Boolean).pop() ?? "";
    } catch {
      return "";
    }
  })();
  for (const raw of [star, plain, last]) {
    if (!raw) continue;
    try {
      return decodeURIComponent(raw.trim());
    } catch {
      return raw.trim();
    }
  }
  return "";
}

/**
 * A file by its web address, fetched by the server: add_image's own
 * protections (lib/safe-fetch: public targets only, each redirect checked
 * again, the connection pinned to the checked address), its time limit, and
 * its silence about why an address couldn't be reached.
 */
export async function fetchFile(rawUrl: unknown, target: FileTarget, wantedName: string): Promise<{ buf: Buffer; filename: string; host: string }> {
  const url = String(rawUrl ?? "").trim();
  let host = "";
  try {
    const u = new URL(url);
    if (u.protocol === "https:" || u.protocol === "http:") host = u.hostname;
  } catch {
    /* below */
  }
  if (!host) throw new FileRefused("`source_url` must be a full web address, starting https://.");
  let res: Response;
  try {
    res = await safeFetch(url, { headers: { accept: "*/*" }, signal: AbortSignal.timeout(INTAKE_FETCH_MS) });
  } catch {
    throw new FileRefused("Couldn't fetch that address. It must be a public https address that returns the file directly. For a file on the machine you run commands on, use how: \"command\".");
  }
  const giveUp = () => res.body?.cancel().catch(() => {});
  if (!res.ok) {
    void giveUp();
    throw new FileRefused(`That address returned ${res.status}. It must return the file itself, without signing in.`);
  }
  const filename = await cleanName(wantedName || nameFromResponse(res, url), "download");
  const type = (res.headers.get("content-type") ?? "").toLowerCase();
  // A sign-in or preview page instead of the file is the usual way this goes wrong.
  if (/^\s*(text\/html|application\/xhtml)/.test(type) && ![".html", ".htm", ".xhtml"].includes(extOf(filename))) {
    void giveUp();
    throw new FileRefused("That address returned a web page, not the file. Use the direct download address; if it needs signing in, use how: \"command\" or how: \"ask_person\".");
  }
  const max = await limitFor(target, filename);
  const buf = await readResponseCapped(res, max).catch(() => undefined);
  if (buf === undefined) throw new FileRefused("The file didn't arrive whole. Try again.");
  if (buf === null) throw tooLarge(max);
  return { buf, filename, host };
}

/** A request's body, read up to `max` bytes and no further; null when it is longer. */
export async function readBody(req: Request, max: number): Promise<Buffer | null> {
  if (Number(req.headers.get("content-length") || 0) > max) return null;
  if (!req.body) return Buffer.alloc(0);
  const reader = req.body.getReader();
  const chunks: Buffer[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}

// --- Where -------------------------------------------------------------------------

/** How the file reached us, for the audit log: the tool's text, an address, the assistant's upload, the tray, the link. */
export type FileSource = "content" | "url" | "command" | "ask_person" | "link";

export interface PlaceOptions {
  body: BodyMode;
  position: BodyPosition;
  alt: string;
  /** Words to go with the file: the note's or message's text on a ticket, the change note on a document's text. */
  note: string;
  source: FileSource;
  /** The host a file was fetched from. */
  host?: string;
  origin: string;
  ip: string | null;
}

export interface Placed {
  added: string;
  size: number;
  target: string;
  /** Said to the assistant (and, shortened, to the person who dropped the file). */
  message: string;
  [key: string]: unknown;
}

/** Put a file where it belongs. Refusals are FileRefused, before anything is saved. */
export async function placeFile(user: Placer, target: FileTarget, file: { buf: Buffer; filename: string }, opts: PlaceOptions): Promise<Placed> {
  if (!file.buf.length) throw new FileRefused("The file is empty.");
  const max = await limitFor(target, file.filename);
  if (file.buf.length > max) throw tooLarge(max);
  return target.kind === "document" ? placeOnDocument(user, target.doc, file, opts) : placeOnTicket(user, target.ticket, target.as, file, opts);
}

const auditSource = (opts: PlaceOptions) => ({ via: "mcp", source: opts.source, ...(opts.host ? { host: opts.host } : {}) });

async function placeOnDocument(user: Placer, doc: Doc, file: { buf: Buffer; filename: string }, opts: PlaceOptions): Promise<Placed> {
  const picture = sniffImage(file.buf);
  if (!picture && isPictureName(file.filename)) {
    throw new FileRefused("That file is named like a picture but isn't one (PNG, JPEG, GIF or WebP). If it came from an address, that may have returned an error page.");
  }
  // A picture's bytes decide its ending, as add_image does.
  let filename = file.filename;
  if (picture && !(isPictureName(filename) && (extOf(filename) === picture.ext || (picture.ext === ".jpg" && [".jpeg", ".jfif"].includes(extOf(filename)))))) {
    filename = `${filename}${picture.ext}`.slice(-255);
  }

  // What goes in the text, decided before anything is stored.
  let body = opts.body;
  const text = body === "code" || body === "code_only" ? asText(file.buf) : null;
  let why = "";
  if (body === "code" || body === "code_only") {
    const refusal =
      text === null
        ? "it isn't a text file"
        : Buffer.byteLength(text) > CODE_BLOCK_MAX
          ? `it is longer than ${sizeOf(CODE_BLOCK_MAX)}`
          : doc.ack_required === 1 && doc.status === "published"
            ? "people have confirmed this page's text: ask the person whether they should confirm again, then use update_doc with ack_policy and ack_reason"
            : "";
    if (refusal && body === "code_only") throw new FileRefused(`The code block wasn't added: ${refusal}. Nothing was saved.`);
    if (refusal) {
      why = ` The code block wasn't added: ${refusal}.`;
      body = "none";
    }
  }

  let att: Awaited<ReturnType<typeof createAttachment>> | null = null;
  if (body !== "code_only") {
    const stored = await saveUpload(file.buf, picture ? picture.ext : safeExt(filename));
    try {
      att = await createAttachment({
        document_id: doc.id,
        filename,
        stored_name: stored,
        mime_type: picture ? picture.mime : recordedType(filename),
        size: file.buf.length,
        created_by: user.id,
        added_via: "claude",
      });
    } catch (e) {
      await deleteUpload(stored);
      throw e;
    }
  }

  const url = att ? `/api/attachments/${att.id}` : null;
  const label = imageAltText(opts.alt.trim() || filename);
  const markdown =
    body === "code" || body === "code_only" ? fenced(text!, codeLanguage(filename) ?? "") : picture ? `![${label}](${url})` : `[${imageAltText(filename)}](${url})`;

  let inText: BodyResult = { placed: false };
  if (body !== "none") {
    inText = await addToText(user, doc.id, markdown, opts, picture ? "Added image" : `Added ${filename}`, !!picture);
    // Also while it waits for an approver: once approved it is this file's text, and Undo has to find it.
    if ((inText.placed || inText.review) && att) await notePlacedMarkdown(att.id, markdown, inText.review);
  }

  await audit({
    actor: actorFrom(user),
    action: att ? "attachment.upload" : "document.update",
    targetType: "document",
    targetId: doc.id,
    targetLabel: doc.title,
    details: {
      ...auditSource(opts),
      filename,
      size: file.buf.length,
      ...(att ? { mime: att.mime_type, attachment_id: att.id } : {}),
      inserted: inText.placed,
      ...(inText.review ? { change_request_id: inText.review } : {}),
    },
    ip: opts.ip,
  });

  const what = body === "code" || body === "code_only" ? "code block" : picture ? "picture" : "link";
  const where = inText.placed
    ? att
      ? ` The ${what} is in the page's text too.`
      : ""
    : inText.review
      ? ` This page is published (or set to publish) and edits by this person go to review, so the ${what} waits in the review queue.`
      : inText.refused
        ? ` The ${what} wasn't added to the text: ${inText.refused}`
        : body === "none" && !why
          ? " The page's text was not changed."
          : "";
  const saved = att ? `${filename} is in the attachments of "${doc.title}".` : inText.placed ? `The code is on the page "${doc.title}" as a code block; no file was attached.` : `The code block for "${doc.title}" was not placed yet.`;
  return {
    added: filename,
    size: file.buf.length,
    target: doc.title,
    document_id: doc.id,
    ...(att ? { attachment_id: att.id, url } : {}),
    ...(att && !inText.placed ? { markdown } : {}),
    in_text: inText.placed,
    ...(inText.review ? { pending_review: true, change_request_id: inText.review } : {}),
    page_url: `${opts.origin}/doc/${doc.id}`,
    message: `${saved}${where}${why}`,
  };
}

interface BodyResult {
  placed: boolean;
  /** The change request the text change waits in. */
  review?: number;
  refused?: string;
}

/** Add to a page's text under the app's own rules for an edit: who may edit, and which edits wait for review. */
async function addToText(user: Placer, docId: number, markdown: string, opts: PlaceOptions, what: string, picture: boolean): Promise<BodyResult> {
  const fresh = await getDocument(docId);
  if (!fresh) return { placed: false, refused: "the page no longer exists." };
  if (!(await userHolds(user, "document.update", { spaceId: fresh.space_id }))) return { placed: false, refused: "this person can't edit pages here." };
  // The one rule for text nobody can be asked about (lib/image-place): on a published page a person who may not
  // publish in that page's space gets the change queued for an approver, and the live text stays as it is.
  const placing = await placeImage({
    documentId: fresh.id,
    actor: { id: user.id, name: user.name || user.username, role: user.role },
    markdown,
    insert: opts.position,
    source: opts.source === "link" ? "ticket" : picture ? "image" : "mcp",
    note: (opts.note.trim() || what).slice(0, 500),
    via: opts.source === "link" ? "upload-link" : "mcp",
    origin: opts.origin,
    ip: opts.ip,
  });
  return placing.changeRequestId ? { placed: false, review: placing.changeRequestId } : placing.placed ? { placed: true } : { placed: false, refused: "the page no longer exists." };
}

/**
 * Remember what a file put in the page's text, so Undo can take exactly that
 * out, and the change request it waits in when an approver decides first.
 */
export async function notePlacedMarkdown(attachmentId: number, markdown: string, changeRequestId: number | null = null): Promise<void> {
  await pool().query("UPDATE attachments SET placed_markdown = $2, placed_request_id = $3 WHERE id = $1", [attachmentId, markdown, changeRequestId]);
}

async function placeOnTicket(user: Placer, t: HdTicket, as: TicketAs, file: { buf: Buffer; filename: string }, opts: PlaceOptions): Promise<Placed> {
  const [{ uploadLimited, messagePostLimited }, hdFiles, { quotaRefusal }, { addMessage, MESSAGE_LIMITS }, drafts, { hq }, { HdTicketError }] = await Promise.all([
    import("./helpdesk/access"),
    import("./helpdesk/attachments"),
    import("./helpdesk/attachment-parts"),
    import("./helpdesk/messages"),
    import("./helpdesk/drafts"),
    import("./helpdesk/db-core"),
    import("./helpdesk/tickets"),
  ]);
  if (uploadLimited(user.id) || messagePostLimited(user.id)) throw new FileRefused("Too many requests. Wait a moment and try again.", 429);
  const over = await quotaRefusal(user.id, file.buf.length);
  if (over) throw new FileRefused(over, 429);

  // Tickets take a fixed list of kinds, none a browser or a computer would run. A script is still worth
  // attaching, so one that is plain text goes in as text: backup.sh becomes backup.sh.txt.
  let { filename } = file;
  const text = asText(file.buf);
  const ext = extOf(filename);
  let renamed = "";
  if (text !== null && !hdFiles.HD_FILE_TYPES[ext] && codeLanguage(filename) !== null) {
    filename = `${filename.slice(0, 196)}.txt`;
    renamed = ` Tickets don't take ${ext || "that kind of"} files, so it was saved as ${filename}.`;
  }

  let words = opts.note.trim();
  let why = "";
  if (opts.body === "code" || opts.body === "code_only") {
    const block = text === null ? "" : fenced(text, codeLanguage(file.filename) ?? "");
    const together = [words, block].filter(Boolean).join("\n\n");
    if (block && Buffer.byteLength(block) <= CODE_BLOCK_MAX && together.length <= MESSAGE_LIMITS.body) words = together;
    else if (opts.body === "code_only") throw new FileRefused(`${text === null ? "It isn't a text file" : "It is too long for a message"}, so it can't go in as a code block. Attach it instead. Nothing was saved.`);
    else why = text === null ? " It isn't text, so there is no code block." : " It is too long for a code block, so only the file was added.";
  }
  if (words.length > MESSAGE_LIMITS.body) throw new FileRefused("The note is too long.");

  // A draft first: a file needs one to wait with, and a full one is refused before anything is stored.
  const existing = as === "draft" ? await drafts.pendingDraftOf(t.id, user.id) : undefined;
  if (existing && opts.body !== "code_only" && existing.files.length >= hdFiles.ATTACHMENT_LIMITS.perMessage) {
    throw new FileRefused(`The reply draft already has ${existing.files.length} files, the most one message takes.`, 409);
  }

  let att: Awaited<ReturnType<typeof hdFiles.saveHelpdeskAttachment>> | null = null;
  if (opts.body !== "code_only") {
    try {
      att = await hdFiles.saveHelpdeskAttachment({ buf: file.buf, filename, ticketId: t.id, userId: user.id });
    } catch (e) {
      if (e instanceof hdFiles.AttachmentRejectedError) throw new FileRefused(e.message, 415);
      throw e;
    }
  }

  const ref: Record<string, number> = {};
  try {
    if (as === "draft") {
      let id = existing?.id;
      if (id === undefined) id = (await drafts.createReplyDraft(t.id, words, user.id, "claude")).id;
      else if (words) await hq("UPDATE hd_reply_drafts SET body = left(concat_ws(E'\\n\\n', NULLIF(body, ''), $2::text), $3) WHERE id = $1", [id, words, drafts.DRAFT_LIMITS.body]);
      if (att) await hq("UPDATE hd_attachments SET draft_id = $2 WHERE id = $1", [att.id, id]);
      ref.draft_id = id;
    } else {
      const res = await addMessage(
        t.id,
        {
          kind: as === "note" ? "internal" : "public",
          body: words,
          author: { id: user.id, name: user.name || user.username, email: user.email },
          via: "mcp",
          asRequester: as === "request",
          attachments: att ? [att] : [],
        },
        { origin: opts.origin }
      );
      if (!res) throw new FileRefused("That ticket no longer exists.", 410);
      if (att) await hdFiles.attachToMessage([att.id], t.id, res.message.id, { userId: user.id });
      ref.message_id = res.message.id;
    }
  } catch (e) {
    if (att) {
      const gone = await hq<{ stored_name: string }>("DELETE FROM hd_attachments WHERE id = $1 AND message_id IS NULL RETURNING stored_name", [att.id]);
      for (const r of gone) await deleteUpload(r.stored_name);
    }
    if (e instanceof HdTicketError) throw new FileRefused(e.message, e.status);
    throw e;
  }

  await audit({
    actor: actorFrom(user),
    action: "helpdesk.file.added",
    targetType: "helpdesk_ticket",
    targetId: t.id,
    targetLabel: `${ticketRef(t)} ${t.subject}`.slice(0, 200),
    details: { ...auditSource(opts), number: t.number, as, filename: att?.name ?? file.filename, size: file.buf.length, ...ref },
    ip: opts.ip,
  });
  const name = att?.name ?? file.filename;
  const message =
    as === "note"
      ? `${name} is on ${ticketRef(t)} as an internal note. Only agents see it.`
      : as === "draft"
        ? `${name} waits with the reply draft on ${ticketRef(t)}. Nothing was sent: an agent checks the draft and sends it from the desk.`
        : `${name} is on the person's request ${ticketRef(t)}, as their own message.`;
  return {
    added: name,
    size: file.buf.length,
    target: `${ticketRef(t)}`,
    ticket: t.number,
    ticket_as: as === "request" ? "my_request" : as === "note" ? "internal_note" : "draft_reply",
    ...ref,
    ...(as === "draft" ? { sent: false } : {}),
    ticket_url: `${opts.origin}${as === "request" ? `/help/requests/${t.number}` : `/desk/tickets/${t.number}`}`,
    message: `${message}${renamed}${why}`,
  };
}

// --- "Added by Claude for ..." and Undo ----------------------------------------------

export interface ClaudeAdded {
  /** The person it was added for. */
  name: string;
  user_id: number | null;
  at: string;
  /** Undo is offered for a day; Delete is always there. */
  undo: boolean;
}

/** The files on a document the connector added, by attachment id. */
export async function claudeAddedOn(documentId: number): Promise<Record<number, ClaudeAdded>> {
  const { rows } = await pool().query<{ id: number; user_id: number | null; name: string; at: string; undo: boolean }>(
    `SELECT a.id, a.created_by AS user_id, COALESCE(NULLIF(u.name, ''), u.username, '') AS name, a.created_at AS at,
            a.created_at > now() - make_interval(hours => $2::int) AS undo
       FROM attachments a LEFT JOIN users u ON u.id = a.created_by
      WHERE a.document_id = $1 AND a.added_via = 'claude'`,
    [documentId, CLAUDE_UNDO_HOURS]
  );
  return Object.fromEntries(rows.map(({ id, ...r }) => [id, r]));
}

/**
 * Take back a file the connector added: the file goes, and so does exactly
 * the text it put in the page, if it still stands there unchanged.
 *
 * Why not lib/undo-token, as every notice's Undo uses: that token lives in
 * the browser that made the change, for 15 minutes. This change was made by
 * the connector, with no browser there to hand one to, and the person may see
 * the page hours later. So the record is the attachment's own row (added_via,
 * placed_markdown, placed_request_id, created_at), written by the server when
 * the file came, and offered for a day. A client names only the file: what is
 * put back is never the client's to say, which is what the token is for too.
 *
 * The approval rule holds here as it does on the way in, in the document's
 * own space: someone whose edits go to review can't take text out of a live
 * page this way. A placement still waiting for an approver is withdrawn, so
 * nobody approves a link to a file that is gone.
 */
export async function undoClaudeFile(user: Placer, attachmentId: number, ctx: { origin: string; ip: string | null }): Promise<{ filename: string; text_removed: boolean }> {
  const att = await getAttachment(attachmentId);
  const doc = att ? await getDocument(att.document_id) : undefined;
  if (!att || !doc || !scopeAllows(await spaceScopeFor(user), doc.space_id)) throw new FileRefused("Not found.", 404);
  if (!(await userHolds(user, "attachment.delete", { spaceId: doc.space_id })) || !(await canEditSpace(user, doc.space_id))) {
    throw new FileRefused("You don't have edit access to this space.", 403);
  }
  if (att.added_via !== "claude") throw new FileRefused("Claude didn't add that file. Delete it instead.", 409);
  if (Date.now() - new Date(att.created_at).getTime() > CLAUDE_UNDO_HOURS * 3_600_000) throw new FileRefused("That was more than a day ago. Delete the file instead.", 409);

  const placed = att.placed_markdown ?? "";
  const next = placed ? withoutBlock(doc.content, placed) : null;
  const waiting = att.placed_request_id ? await getChangeRequest(att.placed_request_id) : undefined;
  const withdraw = waiting?.status === "pending" ? waiting : null;
  if (withdraw && withdraw.created_by !== user.id && !(await userHolds(user, "change_request.decide", { spaceId: doc.space_id }))) {
    throw new FileRefused("This file waits for review with someone else's change. An approver decides about it.", 409);
  }
  if (next !== null) {
    if (!(await userHolds(user, "document.update", { spaceId: doc.space_id })) || (await textNeedsReview(user, doc))) {
      throw new FileRefused("The page's text shows this file, and your edits to a published page go to review. Take it out of the text first, then delete the file.", 409);
    }
    const saved = await updateDocument(doc.id, {
      content: next,
      author: user.name || user.username,
      versionNote: `Removed ${att.filename}, added by Claude`.slice(0, 500),
      ackPolicy: "keep",
      ackReason: `Removed ${att.filename}, added by Claude`.slice(0, 500),
      ackKeepReasonRequired: false,
      ackSource: "edit",
      ackActor: { id: user.id, name: user.name || user.username },
      ackOrigin: ctx.origin,
    });
    await auditAckDecision(doc, saved, { actor: actorFrom(user), ip: ctx.ip });
  }
  if (withdraw && (await rejectChangeRequest(withdraw.id, user.id, `${att.filename} was taken back.`))) {
    await audit({
      actor: actorFrom(user),
      action: "change_request.reject",
      targetType: "document",
      targetId: doc.id,
      targetLabel: doc.title,
      details: { change_request_id: withdraw.id, withdrawn: true, filename: att.filename },
      ip: ctx.ip,
    });
  }
  const row = await deleteAttachmentRow(att.id);
  if (!row) throw new FileRefused("Not found.", 404);
  await deleteUpload(row.stored_name);
  await audit({
    actor: actorFrom(user),
    action: "attachment.undo",
    targetType: "document",
    targetId: doc.id,
    targetLabel: doc.title,
    details: { filename: att.filename, added_for: att.created_by, text_removed: next !== null },
    ip: ctx.ip,
  });
  return { filename: att.filename, text_removed: next !== null };
}

/** `content` without `block` where it stands on lines of its own, or null when it no longer does. */
export function withoutBlock(content: string, block: string): string | null {
  // The last one: an "append" put it after anything that happens to read the same.
  for (let i = content.lastIndexOf(block); i >= 0; i = i === 0 ? -1 : content.lastIndexOf(block, i - 1)) {
    const end = i + block.length;
    if ((i > 0 && content[i - 1] !== "\n") || (end < content.length && content[end] !== "\n")) continue;
    const before = content.slice(0, i).trimEnd();
    const after = content.slice(end).replace(/^\n+/, "");
    return before && after ? `${before}\n\n${after}` : before ? `${before}\n` : after;
  }
  return null;
}
