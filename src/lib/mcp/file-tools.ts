// The Claude connector's file tools (1.29.1): add_file, file_status and
// request_upload, for documents and helpdesk tickets. add_image stays in the
// connector's route, unchanged. What each file may do is lib/file-intake's;
// this module turns tool arguments into it and says, in the descriptions,
// which way to choose. The order matters: the assistant sends the file
// itself whenever it can, asks the person's open tab when it can't, and
// gives out a link only when there is no tab.
//
// Read-only tokens never reach a tool (the route refuses them), and no tool
// here sends anything to a requester.
// Server-only.

import { audit, actorFrom } from "../audit";
import { userHolds } from "../access";
import { textNeedsReview } from "../image-place";
import {
  documentTarget,
  fetchFile,
  FileRefused,
  limitFor,
  placeFile,
  targetLabel,
  targetPath,
  TEXT_FILE_MAX,
  ticketTarget,
  cleanName,
  type FileTarget,
  type PlaceOptions,
} from "../file-intake";
import { extOf, isBinaryName, uploadCommand } from "../file-kinds";
import { createFileRequest, recentRequestsOf, requestOf, requestState, TooManyWaitingError, type BodyMode, type BodyPosition, type FileRequest, type TicketAs } from "../file-requests";
import { FILE_REQUEST_MINUTES } from "../file-requests-shared";
import { connectorFileRateLimited } from "../rate-limit";
import type { User } from "../types";
import { ticketRef } from "../helpdesk/ticket-ref";

type Args = Record<string, any>;
interface Ctx {
  origin: string;
  ip: string | null;
}

const HOW = ["content", "url", "command", "ask_person"] as const;
type How = (typeof HOW)[number];

const TICKET_AS: Record<string, TicketAs> = { internal_note: "note", draft_reply: "draft", my_request: "request" };

const TARGET = {
  doc_id: { type: "number", description: "The document the file belongs to. Give this or ticket." },
  ticket: { type: "number", description: "A helpdesk ticket or request number (#4127 → 4127), instead of doc_id. Needs the Helpdesk." },
  ticket_as: {
    type: "string",
    enum: Object.keys(TICKET_AS),
    description:
      "With ticket: internal_note (the default for an agent; only agents see it), draft_reply (waits with the reply draft you saved with hd_draft_reply, or a new one; an agent sends it), my_request (the person's OWN request; the default for a requester; their own message, seen by the helpdesk). No choice sends anything to a requester.",
  },
};

export const FILE_TOOL_DEFS = [
  {
    name: "add_file",
    description:
      `Put any file on a document or a helpdesk ticket, without giving the person an upload link. Pick how, first one that fits: ` +
      `(1) "content": you have the text or can write it: scripts, code, SQL, JSON, YAML, config, CSV, Markdown, logs, SVG, HTML. Send it as plain text in content, never base64, up to ${TEXT_FILE_MAX / 1024} KB. ` +
      `(2) "url": the file has a public web address: PDF, Word, Excel, zip, picture, anything. The server fetches it. ` +
      `(3) "command": you can run commands where the file is (Claude Code, a sandbox, a terminal). You get a one-time curl command, good for ${FILE_REQUEST_MINUTES.command} minutes; run it yourself. The person does nothing. ` +
      `(4) "ask_person": the file exists only in this conversation or on the person's device (you can see an attached PDF or a pasted screenshot, but you have no bytes to send). Their open CompassDocs tab shows a small box asking for it, with drop, paste and Choose a file. ` +
      `Only when they have no CompassDocs tab and can't open one, use request_upload for a link. ` +
      `The file becomes a normal attachment, marked as added by Claude, with Undo on the page. For a picture that should show in a document you can also use add_image.`,
    inputSchema: {
      type: "object",
      properties: {
        ...TARGET,
        how: { type: "string", enum: HOW, description: "How the file gets there; see above. May be left out when you send content or source_url." },
        filename: { type: "string", description: "The file's name with its ending, e.g. backup.sh or quote.pdf. Needed for every way but url, where the server's own name is used if you leave it out." },
        content: { type: "string", description: 'With "content": the whole file as plain text, exactly as it should be saved.' },
        source_url: { type: "string", description: 'With "url": a public https address that returns the file itself, not a page about it.' },
        in_text: {
          type: "string",
          enum: ["none", "show", "code", "code_only"],
          description:
            "What to put in the page's text (or the note's, on a ticket) besides the attachment: none (default); show = the picture, or a link to the file; code = its text as a code block in the right language, with the file attached; code_only = the code block and no attachment. If this person's edits to a published page need approval, the text change goes to review and the file is attached at once.",
        },
        position: { type: "string", enum: ["append", "top"], description: "With in_text on a document: at the end (default) or the beginning of the text." },
        alt: { type: "string", description: "What a picture shows, for people who can't see it." },
        note: { type: "string", description: "On a ticket: words to go with the file. On a document: a short change note for the version history." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "file_status",
    description:
      'Did a file arrive? For add_file with how "command" or "ask_person", and request_upload: pass the request_id you got. Answers waiting, uploading, arrived (with where it is), dismissed (the person said no: don\'t ask again unless they want to), expired or failed, and why an earlier try was refused. Check when the person says they sent it, or before you say it is done; don\'t poll in a loop. Without request_id: this person\'s requests of the last day.',
    inputSchema: {
      type: "object",
      properties: { request_id: { type: "number", description: "From add_file or request_upload." } },
      additionalProperties: false,
    },
  },
  {
    name: "request_upload",
    description:
      `Last resort: a link the person opens to drop one file. Try add_file first, in every one of its ways; use this only when the person has no CompassDocs tab open and can't open one, for example because the file is on a phone that isn't signed in. The link works once, for this one document or ticket, and expires in an hour. By default it takes a picture and places it in the document's text; name a filename to ask for any other kind of file. Show the person the link. Nothing further is needed from you after they drop the file.`,
    inputSchema: {
      type: "object",
      properties: {
        ...TARGET,
        filename: { type: "string", description: "The file you are waiting for, e.g. quote.pdf. Leave out for a picture (PNG, JPEG, GIF, WebP)." },
        insert: {
          type: "string",
          enum: ["none", "append", "top"],
          description: 'Where a dropped picture goes in the document\'s text. Default "append"; for any other file the default is "none".',
        },
        alt: { type: "string", description: "Alt text for the image. Optional." },
        note: { type: "string", description: "On a ticket: words to go with the file. Optional." },
      },
      additionalProperties: false,
    },
  },
];

const NAMES = new Set(FILE_TOOL_DEFS.map((d) => d.name));
export const isFileTool = (name: string) => NAMES.has(name);

function toolText(text: string, isError = false) {
  return { content: [{ type: "text", text }], isError };
}
const toolJson = (value: unknown) => toolText(JSON.stringify(value, null, 2));

export async function callFileTool(user: User, name: string, args: Args, ctx: Ctx) {
  const a: Args = args && typeof args === "object" && !Array.isArray(args) ? args : {};
  try {
    if (name === "file_status") return await fileStatus(user, a, ctx);
    if (connectorFileRateLimited(String(user.id))) return toolText("Too many files at once. Wait a minute and try again.", true);
    if (name === "add_file") return await addFile(user, a, ctx);
    return await requestUpload(user, a, ctx);
  } catch (e) {
    if (e instanceof FileRefused || e instanceof TooManyWaitingError) return toolText(e.message, true);
    throw e;
  }
}

async function targetFrom(user: User, a: Args): Promise<FileTarget> {
  const doc = a.doc_id !== undefined && a.doc_id !== null;
  const ticket = a.ticket !== undefined && a.ticket !== null;
  if (doc === ticket) throw new FileRefused("Say where the file goes: doc_id for a document, or ticket for a helpdesk ticket. One of the two.");
  if (doc) return documentTarget(user, a.doc_id);
  if (a.ticket_as !== undefined && !Object.hasOwn(TICKET_AS, String(a.ticket_as))) throw new FileRefused("ticket_as is internal_note, draft_reply or my_request.");
  return ticketTarget(user, a.ticket, a.ticket_as === undefined ? undefined : TICKET_AS[String(a.ticket_as)]);
}

const HOW_HELP =
  'Say how the file gets here: "content" (send its text), "url" (the server fetches source_url), "command" (you run a curl command where the file is), or "ask_person" (their open CompassDocs tab asks for it: for a file that is only in this conversation).';

async function addFile(user: User, a: Args, ctx: Ctx) {
  const how: How | undefined = HOW.includes(a.how) ? a.how : a.how !== undefined ? undefined : typeof a.content === "string" ? "content" : a.source_url ? "url" : undefined;
  if (!how) return toolText(HOW_HELP, true);
  if (a.in_text !== undefined && !["none", "show", "code", "code_only"].includes(a.in_text)) return toolText("in_text is none, show, code or code_only.", true);
  const target = await targetFrom(user, a);
  const body: BodyMode = a.in_text ?? "none";
  const position: BodyPosition = a.position === "top" ? "top" : "append";
  const named = String(a.filename ?? "").trim() ? await cleanName(a.filename, "") : "";
  if (!named && how !== "url") return toolText("Give the file a name with its ending in filename, e.g. backup.sh.", true);
  const opts: Omit<PlaceOptions, "source"> = { body, position, alt: String(a.alt ?? "").slice(0, 300), note: String(a.note ?? ""), origin: ctx.origin, ip: ctx.ip };

  if (how === "content") {
    if (typeof a.content !== "string" || !a.content) return toolText('With how "content", put the file\'s text in content.', true);
    if (isBinaryName(named)) {
      return toolText(`${extOf(named)} files aren't text, so their content can't be typed out. Use "url" if it has a web address, "command" if you can run commands where it is, or "ask_person" if it is only in this conversation.`, true);
    }
    const buf = Buffer.from(a.content, "utf8");
    if (a.content.includes("\u0000")) return toolText('That isn\'t plain text. Use "command", "url" or "ask_person" for a binary file.', true);
    if (buf.length > TEXT_FILE_MAX) {
      return toolText(`That is ${Math.round(buf.length / 1024)} KB of text; content takes up to ${TEXT_FILE_MAX / 1024} KB. If you can run commands, save it to a file and use how "command".`, true);
    }
    return toolJson({ ok: true, ...(await placeFile(user, target, { buf, filename: named }, { ...opts, source: "content" })) });
  }

  if (how === "url") {
    const got = await fetchFile(a.source_url, target, named);
    return toolJson({ ok: true, ...(await placeFile(user, target, got, { ...opts, source: "url", host: got.host })) });
  }

  const max = await limitFor(target, named);
  const { request, token } = await createFileRequest({
    kind: how === "command" ? "command" : "ask",
    userId: user.id,
    ...targetIds(target),
    filename: named,
    note: opts.note,
    bodyMode: body,
    position,
    alt: opts.alt,
  });
  const common = { ok: true, request_id: request.id, filename: named, for: targetLabel(target), max_mb: Math.round(max / 1024 / 1024), expires_at: request.expires_at };
  if (how === "command") {
    return toolJson({
      ...common,
      command: uploadCommand(`${ctx.origin}/api/file-requests/upload`, token!, named),
      next:
        "Run this yourself, in the folder the file is in (or change the path after -T). It works once, for this one file and place, within " +
        `${FILE_REQUEST_MINUTES.command} minutes, and can't read anything. A refused upload (too large, a kind that can't be attached) says why and can be tried again. The answer says when the file is in place. Don't show the command to the person or save it: it is a key. If this machine can't reach ${ctx.origin}, use how "ask_person".`,
    });
  }
  return toolJson({
    ...common,
    state: "waiting",
    open_url: `${ctx.origin}${targetPath(target)}`,
    next:
      `Tell the person: "Drop ${named} into CompassDocs: your open tab has a box asking for it." Any CompassDocs page or the desk shows it when they switch to that tab; if none is open, open_url shows it too. It closes after an hour. ` +
      "When they say it's done, call file_status with this request_id.",
  });
}

function targetIds(target: FileTarget) {
  return target.kind === "document" ? { documentId: target.doc.id } : { ticketId: target.ticket.id, ticketAs: target.as };
}

function statusOut(r: FileRequest) {
  const state = requestState(r);
  return {
    request_id: r.id,
    how: r.kind === "ask" ? "ask_person" : r.kind,
    ...(r.filename ? { filename: r.filename } : {}),
    state,
    ...(r.result ?? {}),
    ...(state === "waiting" ? { expires_at: r.expires_at } : {}),
    ...(r.last_error && state !== "arrived" ? { last_try_refused: r.last_error } : {}),
  };
}

async function fileStatus(user: User, a: Args, _ctx: Ctx) {
  if (a.request_id === undefined || a.request_id === null) {
    return toolJson({ requests: (await recentRequestsOf(user.id)).map(statusOut) });
  }
  const r = await requestOf(user.id, Number(a.request_id));
  if (!r) return toolText(`No file request ${String(a.request_id)} of yours.`, true);
  return toolJson(statusOut(r));
}

async function requestUpload(user: User, a: Args, ctx: Ctx) {
  const target = await targetFrom(user, a);
  const filename = String(a.filename ?? "").trim() ? await cleanName(a.filename, "") : "";
  // Without a filename, and on a document: the picture link it has always been.
  const picture = target.kind === "document" && !filename;
  // A picture link puts the picture in the text when it is used, so the right to edit is asked for now, as it always was.
  if (target.kind === "document" && (picture || a.insert === "append" || a.insert === "top") && !(await userHolds(user, "document.update", { spaceId: target.doc.space_id }))) {
    throw new FileRefused("You don't have permission to add images. Ask an admin for authoring access.", 403);
  }
  const insert = ["none", "append", "top"].includes(a.insert) ? (a.insert as "none" | BodyPosition) : picture ? "append" : "none";
  const { request, token } = await createFileRequest({
    kind: "link",
    userId: user.id,
    ...targetIds(target),
    accept: picture ? "image" : "any",
    filename,
    note: String(a.note ?? ""),
    bodyMode: insert === "none" ? "none" : "show",
    position: insert === "top" ? "top" : "append",
    alt: String(a.alt ?? ""),
  });
  const review = target.kind === "document" && insert !== "none" && (await textNeedsReview(user, target.doc));
  const link = `${ctx.origin}/upload/${token}`;
  await audit({
    actor: actorFrom(user),
    action: "attachment.link_created",
    targetType: target.kind === "document" ? "document" : "helpdesk_ticket",
    targetId: target.kind === "document" ? target.doc.id : target.ticket.id,
    targetLabel: target.kind === "document" ? target.doc.title : `${ticketRef(target.ticket)} ${target.ticket.subject}`.slice(0, 200),
    details: { via: "mcp", request_id: request.id, ...(filename ? { filename } : {}) },
    ip: ctx.ip,
  });
  return toolJson({
    ok: true,
    upload_url: link,
    request_id: request.id,
    expires_at: request.expires_at,
    ...(target.kind === "document" ? { document: target.doc.title } : { ticket: target.ticket.number }),
    note:
      `Show this link to the person and ask them to open it and drop the ${picture ? "image" : "file"} in: ${link} ` +
      `It works once, for this ${target.kind}, and expires in an hour. ` +
      // The drop follows the approval rule the person's own edits follow (lib/image-place).
      (review
        ? `The ${picture ? "image" : "file"} is attached when they drop it; this document is published (or set to publish) and their role requires approval, so showing it in the text is queued for an approver to review. `
        : `The ${picture ? "image is attached and placed" : "file is added"} automatically when they drop it. `) +
      "You do not need to call anything else afterwards.",
  });
}
