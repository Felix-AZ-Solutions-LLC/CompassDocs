// Helpdesk inbound email (1.19.0): POST /api/helpdesk/inbound/<secret>.
// An email provider's inbound parse (Postmark, SendGrid, Mailgun, or any
// service that can POST the generic JSON) forwards each message here; this
// decides what it becomes.
//
//   1. The secret in the path must equal helpdesk_settings.inbound_secret
//      (timing-safe; anything else is a 404, so the URL is the credential).
//      Unlicensed: 402. Rate limits: 300 a minute for the endpoint, 20 per
//      sender per 10 minutes (429; providers retry later).
//   2. Auto-replies, bounces, list mail and our own outbound mail are
//      dropped (200, so the provider does not retry): two helpdesks must
//      never mail each other forever. A Message-ID seen before is a
//      provider retry: dropped as a duplicate.
//      A bounce of an email the workspace sent is first recorded on that
//      email (outcome bounce_recorded; lib/helpdesk/bounce parses it,
//      lib/helpdesk/bounce-record matches it to the outbox by Message-ID
//      and recipient), so the reply's delivery line and Outbox → Sent say
//      it came back. It opens no ticket and sends nothing. A bounce that
//      matches no sent email is dropped as automatic mail, as before.
//   3. The sender is matched to an active account by address, but only
//      when the mail provider's verdict shows the From domain authenticated
//      (DMARC pass, or SPF / DKIM pass aligned with it; see
//      lib/helpdesk/intake/email-rules authVerdict). With no verdict at all
//      the address is trusted only when Desk -> Settings -> Email "Trust
//      sender addresses without SPF/DKIM results" is on (off by default); a
//      failing verdict is never trusted. Unverified mail is mail from
//      outside the workspace: no account, the Outside senders rule applies,
//      and it is never added to an existing ticket.
//      A reply token (Reply-To plus tag, subject reference or In-Reply-To;
//      see lib/helpdesk/email) names a ticket: the verified requester's or
//      an agent's reply (one who may work it) is added to it, with the
//      quoted history cut; an agent's reply to an internal-note notice is
//      added as an internal note. A closed ticket gets a follow-up ticket
//      instead.
//   4. Otherwise a new ticket (source email): the team whose email alias
//      the mail was sent to, else the team of the listed address it was
//      sent to (1.20.2, lib/helpdesk/mailboxes: any listed address is
//      accepted on this one webhook, the ticket remembers which, and mail
//      to none of them counts as the default address), else the first
//      team. Rules, request types and automations run after, as before.
//      Mail From one of our own addresses that also carries a Message-ID
//      of ours (its own, In-Reply-To or References) or Auto-Submitted is
//      dropped as a loop and audited; From alone is not enough, that mail
//      is handled like any other. Someone with no account
//      is refused unless Outside senders is on (Desk → Settings → Email);
//      the refusal is logged and audited (helpdesk.inbound.rejected) and no
//      mail is sent back, since the From of unsolicited mail is easily
//      forged and a bounce would land on whoever was impersonated.
//      1.20.6: a meeting invite in the mail (a text/calendar part or an
//      .ics attachment) fills in the ticket's event; an update for the same
//      meeting updates it and a cancellation marks it cancelled, never
//      closing the ticket (lib/helpdesk/desk-calendar).
//   5. Attachments go to the helpdesk attachment store after the message
//      exists (count, size and type limits here; the store enforces its
//      own); the ones not added are listed in a note on the ticket.
//
// The body is text only: the text part, or the HTML part walked into text,
// escaped as markdown (lib/helpdesk/inbound-parse). 1.20.8: the HTML part
// itself is kept beside the message as it arrived, quoted history and
// forwarded content included, for the desk's "View original"
// (lib/helpdesk/email-html), with its inline pictures mapped to the
// attachments stored from the same email.
//
// 1.20.25 (Desk settings → Email → Who can write in; both this webhook and
// the Microsoft 365 intake, which runs every message through here):
//   - the per-sender limit is the workspace's own (5-200, default 20);
//   - trusted senders (addresses and @domains) whose From PASSED the sender
//     check are never dropped as automatic mail and are held to a 300-per-
//     10-minutes ceiling instead of the limit; loops, duplicates and the
//     sender check itself still apply (an unverified From is not trusted,
//     whatever "Trust sender addresses without SPF or DKIM results" says);
//   - a verified account whose role can't use Get help is, while Outside
//     senders is on, taken in as the outside sender it then is (unlinked,
//     name and address kept), with an internal note and an audit entry
//     (helpdesk.inbound.taken_in_unlinked); off, it is dropped as before;
//   - every answer carries `why` (a reason code, the header's name, the
//     account, the ticket a duplicate matched) for "Last messages", never in
//     the body a webhook provider sees;
//   - `overrides` is "Take in anyway" (lib/helpdesk/m365/mail): the one rule
//     that dropped a message is skipped for it; never loop protection or a
//     blocked portal contact.
// Server-only.

import "server-only";
import { timingSafeEqual } from "node:crypto";
import { getSetting, setSetting } from "../db";
import { logEvent } from "../log";
import { audit } from "../audit";
import { sniffImage } from "../uploads";
import { hq, hqOne } from "./db-core";
import { getHelpdeskSettings } from "./settings";
import { canUseHelpdesk, canWorkTicket, helpdeskLicensed } from "./access";
import { escapeInline } from "./macros";
import { mdInline } from "./md-inline";
import { isNoteNoticeMessageId } from "./email";
import { emailAuthVerdict } from "./intake/email-rules";
import {
  INBOUND_MAX_BODY_BYTES,
  InboundParseError,
  InboundTooLargeError,
  autoGeneratedSignal,
  cleanSubject,
  findReplyToken,
  inboundBody,
  parseInboundRequest,
  type InboundEmail,
  type InboundFile,
} from "./inbound-parse";
import { INBOUND_SENDER_LIMITS, clampPerSenderLimit, cleanTrustedSenders, perSenderLimitProblem, trustedSenderListed } from "./inbound-senders-shared";
import { HD_FILE_TYPES, HD_IMAGE_EXTS, attachmentMaxBytes } from "./attachments";
import { HD_ATTACHMENT_MB } from "./attachments-shared";
import { cidKey } from "./email-html-sanitize";
import type { HdAttachment, HdTicketRow } from "./types";
import type { Role } from "../types";
import { ticketRef } from "./ticket-ref";

// --- Limits ----------------------------------------------------------------------

export const INBOUND_LIMITS = {
  files: 10,
  /**
   * All of one email's files together, and so the most one can be, whatever Desk settings → Attachments allows: the
   * largest message Exchange Online can be set to take. An email's files are held in memory until they are stored.
   */
  totalBytes: 150 * 1024 * 1024,
  /** Images smaller than this may be signature icons: see planAttachments. */
  tinyImageBytes: 4 * 1024,
  tinyImages: 20,
  perMinute: 300,
  /** The default per-sender limit (1.20.25: Desk settings → Email changes it, INBOUND_SENDER_LIMITS). */
  perSender: INBOUND_SENDER_LIMITS.perSender,
  perSenderWindowMs: INBOUND_SENDER_LIMITS.windowMinutes * 60_000,
} as const;

/** 1.20.25: a trusted sender's hard ceiling per INBOUND_LIMITS.perSenderWindowMs, in place of the per-sender limit. */
export const INBOUND_TRUSTED_CEILING = INBOUND_SENDER_LIMITS.trustedCeiling;

/** The largest file taken from an email: the desk's limit, within what one email can carry. */
export async function inboundFileBytes(): Promise<number> {
  return Math.min(await attachmentMaxBytes(), INBOUND_LIMITS.totalBytes);
}

export interface AttachmentPlan {
  accept: { file: InboundFile; name: string; mime: string }[];
  /** "name (why)" for the note. */
  refused: string[];
}

function extOf(name: string): string {
  const m = name.toLowerCase().match(/\.[a-z0-9]{1,8}$/);
  return m ? m[0] : "";
}

/** A 1 or 2 pixel wide or high PNG or GIF: a tracking pixel or a spacer, never something a person sent. */
function isSpacer(buf: Buffer): boolean {
  const kind = sniffImage(buf)?.mime;
  if (kind === "image/png" && buf.length >= 24) return Math.min(buf.readUInt32BE(16), buf.readUInt32BE(20)) <= 2;
  if (kind === "image/gif" && buf.length >= 10) return Math.min(buf.readUInt16LE(6), buf.readUInt16LE(8)) <= 2;
  return false;
}

/** What an operating system or a browser would run, whatever the file is called. */
function looksRunnable(buf: Buffer): boolean {
  const head = buf.subarray(0, 512).toString("latin1");
  return /^(?:MZ|\x7fELF|#!)/.test(head) || /^\s*<(?:!doctype|html|script|svg|\?xml)/i.test(head);
}

/**
 * Which attachments to keep: a type people may upload to a ticket (lib/helpdesk/attachments HD_FILE_TYPES) whose
 * content agrees, within the count and size limits. A picture is known by its bytes, so one with no extension or an
 * unusual one ("image", ".jfif") is kept and named for what it is. Everything left out is in `refused`, with the
 * reason, for the ticket's note, except what nobody sent on purpose: a spacer pixel, and a signature icon (under
 * 4 KB, with a Content-ID) the email's HTML never shows. `html` is the email's HTML part. Pure.
 */
export function planAttachments(files: InboundFile[], html = "", fileBytes: number = HD_ATTACHMENT_MB.usual * 1024 * 1024): AttachmentPlan {
  const plan: AttachmentPlan = { accept: [], refused: [] };
  const shown = html.toLowerCase();
  let total = 0;
  let tiny = 0;
  for (const f of files) {
    let name = (f.name || "attachment").replace(/[\u0000-\u001f\\/]/g, "_").slice(0, 200);
    if (f.refuse) {
      plan.refused.push(`${name} (${f.refuse})`);
      continue;
    }
    let ext = extOf(name);
    const image = sniffImage(f.data);
    if (image && !HD_FILE_TYPES[ext]) {
      ext = image.ext;
      name = `${name.slice(0, 190)}${ext}`;
    }
    const mime = HD_FILE_TYPES[ext];
    const small = !!image && f.data.length < INBOUND_LIMITS.tinyImageBytes;
    if (small && (isSpacer(f.data) || (f.contentId && !shown.includes(`cid:${cidKey(f.contentId)}`)))) continue;
    if (!mime) {
      plan.refused.push(`${name} (file type not allowed)`);
      continue;
    }
    if (f.data.length === 0) {
      plan.refused.push(`${name} (empty)`);
      continue;
    }
    if (f.data.length > fileBytes) {
      plan.refused.push(`${name} (larger than ${Math.round(fileBytes / 1024 / 1024)} MB)`);
      continue;
    }
    if (!contentAgrees(ext, f.data)) {
      plan.refused.push(`${name} (the content is not a ${ext.slice(1).toUpperCase()} file)`);
      continue;
    }
    // A signature's icons don't use up the ten places for files.
    if (small ? tiny >= INBOUND_LIMITS.tinyImages : plan.accept.length - tiny >= INBOUND_LIMITS.files) {
      if (!small) plan.refused.push(`${name} (more than ${INBOUND_LIMITS.files} attachments)`);
      continue;
    }
    if (total + f.data.length > INBOUND_LIMITS.totalBytes) {
      plan.refused.push(`${name} (over ${INBOUND_LIMITS.totalBytes / 1024 / 1024} MB in total)`);
      continue;
    }
    total += f.data.length;
    if (small) tiny++;
    plan.accept.push({ file: f, name, mime: image && HD_IMAGE_EXTS.has(ext) ? image.mime : HD_IMAGE_EXTS.has(ext) ? "application/octet-stream" : mime });
  }
  return plan;
}

const TEXT_EXTS = new Set([".txt", ".log", ".csv", ".md", ".json", ".rtf", ".eml"]);

function contentAgrees(ext: string, buf: Buffer): boolean {
  // A photo saved under another picture's name (an iPhone's HEIC called .jpg) is kept as a download, as an upload is.
  if (HD_IMAGE_EXTS.has(ext)) return sniffImage(buf) !== null || (!looksRunnable(buf) && buf.subarray(4, 8).toString("latin1") === "ftyp");
  if (ext === ".pdf") return buf.subarray(0, 5).toString("latin1") === "%PDF-";
  if ([".docx", ".xlsx", ".pptx", ".odt", ".ods", ".odp"].includes(ext)) return buf.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  // A zip: with files, empty, or the first part of a split one. Kept closed: the desk never opens it.
  if (ext === ".zip") return buf.subarray(0, 2).toString("latin1") === "PK" && ["\x03\x04", "\x05\x06", "\x07\x08"].includes(buf.subarray(2, 4).toString("latin1"));
  // 1.20.28: an Outlook .msg is an OLE compound file, as the old Office formats are.
  if ([".doc", ".xls", ".ppt", ".msg"].includes(ext)) return buf.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]));
  // Photos the browser can't draw, sound and video: downloads only, so all that matters is that nothing would run them.
  if (!TEXT_EXTS.has(ext)) return !looksRunnable(buf);
  // Text: no NUL bytes in the first 8 KB, and nothing that starts like markup a browser would run.
  const head = buf.subarray(0, 8192);
  if (head.includes(0)) return false;
  const text = head.toString("utf8");
  if (/^\s*<(!doctype|html|script|svg)/i.test(text)) return false;
  // 1.20.28: an .eml starts with its header lines ("Received: …", "From: …"; an mbox copy with "From "), never markup.
  if (ext === ".eml") return /^(?:\uFEFF)?(?:From |[\x21-\x39\x3b-\x7e]{1,76}:)/.test(text);
  return true;
}

// --- Store (lib/helpdesk/attachments) ----------------------------------------------

export interface InboundAttachmentStore {
  save(input: { buf: Buffer; filename: string; mime: string; ticketId?: number | null; userId?: number | null }): Promise<HdAttachment>;
  bind(ids: number[], ticketId: number, messageId: number): Promise<HdAttachment[]>;
}

let storeOverride: InboundAttachmentStore | null = null;
/** Tests: a store of their own (null restores A's). */
export function setInboundAttachmentStoreForTests(s: InboundAttachmentStore | null): void {
  storeOverride = s;
}

async function attachmentStore(): Promise<InboundAttachmentStore> {
  if (storeOverride) return storeOverride;
  const mod = await import("./attachments");
  return { save: mod.saveHelpdeskAttachment, bind: (ids, ticketId, messageId) => mod.attachToMessage(ids, ticketId, messageId) };
}

// --- Rate limits -----------------------------------------------------------------

const buckets = new Map<string, { count: number; resetAt: number }>();

function limited(key: string, max: number, windowMs: number, now = Date.now()): boolean {
  let w = buckets.get(key);
  if (!w || now >= w.resetAt) {
    w = { count: 0, resetAt: now + windowMs };
    buckets.set(key, w);
  }
  w.count++;
  if (buckets.size > 10_000) for (const [k, v] of buckets) if (now >= v.resetAt) buckets.delete(k);
  return w.count > max;
}

/** Tests: forget the counters. */
export function resetInboundRateLimitsForTests(): void {
  buckets.clear();
}

// --- Sender authentication setting ---------------------------------------------------

/**
 * Settings key of the email channel's sender-authentication choice. Kept
 * apart from helpdesk_settings (whose shape lib/helpdesk/settings owns).
 */
export const HD_INBOUND_AUTH_KEY = "helpdesk_inbound_auth";

export interface InboundAuthSettings {
  /**
   * Mail whose provider reports no SPF, DKIM or DMARC result at all is
   * matched to the account of its From address. Off by default: anyone can
   * write any From address. A failing result is never trusted.
   */
  trust_unverified_senders: boolean;
  /**
   * 1.20.25: trusted senders (lib/helpdesk/inbound-senders-shared): whole
   * addresses and "@domain" entries whose mail, once it passes the sender
   * check, is never dropped as automatic mail and is held to
   * INBOUND_TRUSTED_CEILING instead of the per-sender limit.
   */
  trusted_senders: string[];
  /** 1.20.25: the per-sender limit, messages per INBOUND_LIMITS.perSenderWindowMs (both the webhook's and the Microsoft 365 intake's). */
  per_sender_limit: number;
}

export async function getInboundAuthSettings(): Promise<InboundAuthSettings> {
  try {
    const raw = await getSetting(HD_INBOUND_AUTH_KEY);
    const v = raw ? JSON.parse(raw) : {};
    return {
      trust_unverified_senders: v?.trust_unverified_senders === true,
      trusted_senders: cleanTrustedSenders(v?.trusted_senders).list,
      per_sender_limit: clampPerSenderLimit(v?.per_sender_limit),
    };
  } catch {
    return { trust_unverified_senders: false, trusted_senders: [], per_sender_limit: INBOUND_LIMITS.perSender };
  }
}

/** Save the choices; answers which changed (the keys, for the audit). Throws InboundSettingsError on a value it would not keep. */
export async function saveInboundAuthSettings(patch: Partial<Record<keyof InboundAuthSettings, unknown>>): Promise<{ settings: InboundAuthSettings; changed: (keyof InboundAuthSettings)[]; added: string[]; removed: string[] }> {
  const before = await getInboundAuthSettings();
  const next: InboundAuthSettings = { ...before };
  if (patch.trust_unverified_senders !== undefined) next.trust_unverified_senders = patch.trust_unverified_senders === true;
  if (patch.trusted_senders !== undefined) {
    const r = cleanTrustedSenders(patch.trusted_senders);
    if (r.problem) throw new InboundSettingsError(r.problem);
    next.trusted_senders = r.list;
  }
  if (patch.per_sender_limit !== undefined) {
    const problem = perSenderLimitProblem(patch.per_sender_limit);
    if (problem) throw new InboundSettingsError(problem);
    next.per_sender_limit = Number(patch.per_sender_limit);
  }
  const added = next.trusted_senders.filter((s) => !before.trusted_senders.includes(s));
  const removed = before.trusted_senders.filter((s) => !next.trusted_senders.includes(s));
  const changed: (keyof InboundAuthSettings)[] = [];
  if (next.trust_unverified_senders !== before.trust_unverified_senders) changed.push("trust_unverified_senders");
  if (added.length || removed.length || next.trusted_senders.join() !== before.trusted_senders.join()) changed.push("trusted_senders");
  if (next.per_sender_limit !== before.per_sender_limit) changed.push("per_sender_limit");
  if (changed.length) await setSetting(HD_INBOUND_AUTH_KEY, JSON.stringify(next));
  return { settings: next, changed, added, removed };
}

export class InboundSettingsError extends Error {}

/**
 * 1.20.25: whether this mail's sender is a trusted sender: listed, AND its
 * From address passed the sender check (Exchange's internal stamp, or an
 * aligned SPF / DKIM / DMARC pass). "Trust sender addresses without SPF or
 * DKIM results" does not extend to this: an unverified From never gets the
 * exemption, whatever the list says.
 */
export function isTrustedSender(email: InboundEmail, list: readonly string[]): boolean {
  return list.length > 0 && trustedSenderListed(email.from.email, list) && emailAuthVerdict(email).ok;
}

/** The per-sender limit this mail is held to (a trusted sender's is the hard ceiling). */
export function perSenderLimitFor(trusted: boolean, settings: Pick<InboundAuthSettings, "per_sender_limit">): number {
  return trusted ? INBOUND_TRUSTED_CEILING : settings.per_sender_limit;
}

// --- The handler -----------------------------------------------------------------

export type InboundOutcome =
  | "created"
  | "appended"
  | "follow_up"
  | "ignored_auto"
  | "ignored_loop"
  // A bounce of an email the workspace sent, recorded on that email (lib/helpdesk/bounce-record). No ticket, no reply.
  | "bounce_recorded"
  | "duplicate"
  | "rejected_outside_sender"
  | "rejected_not_permitted"
  | "inbound_off"
  // An automated sender of an email integration (lib/helpdesk/intake/email).
  | "alert_created"
  | "alert_updated"
  | "alert_reopened"
  | "alert_resolved"
  | "alert_ignored"
  | "alert_rejected";

export interface InboundResult {
  status: number;
  body: { ok: boolean; outcome?: InboundOutcome; ticket?: number; error?: string };
  /**
   * 1.20.25: why mail was dropped or put off, for the Microsoft 365 intake's "Last messages" (never sent back to a
   * webhook provider: the route answers `body` only). A short code, a safe detail (a header's name, never its text),
   * the account it concerns and the ticket a duplicate matched.
   */
  why?: InboundWhy;
}

export interface InboundWhy {
  /** loop | auto | bounce | duplicate | sender_limit | outside_sender | unverified_sender | portal_blocked | not_permitted | unlinked_not_permitted | integration */
  code: string;
  detail?: string;
  userId?: number;
  ticket?: number;
}

/** 1.20.25: a rule "Take in anyway" skips for one message (lib/helpdesk/m365/mail takeInM365Anyway). Never loop protection, never a blocked portal contact. */
export type InboundOverride = "auto" | "not_permitted" | "outside_sender";

function secretMatches(given: string, stored: string): boolean {
  if (!stored || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(stored);
  return a.length === b.length && timingSafeEqual(a, b);
}

interface Sender {
  id: number;
  name: string;
  username: string;
  email: string;
  role: Role;
}

async function findSender(email: string): Promise<Sender | undefined> {
  if (!email) return undefined;
  return hqOne<Sender>(
    "SELECT id, name, username, email, role FROM users WHERE lower(email) = $1 AND status = 'active' ORDER BY id LIMIT 1",
    [email.toLowerCase()]
  );
}

/**
 * The team the mail was addressed to by its email alias (a full address or
 * just the local part), else `mailboxTeamId` (1.20.2: the team of the listed
 * address the mail was sent to, when that team still exists), else the
 * first team.
 */
export async function teamForRecipients(addresses: string[], mailboxTeamId: number | null = null): Promise<number | null> {
  const teams = await hq<{ id: number; email_alias: string }>("SELECT id, email_alias FROM hd_teams ORDER BY position, id");
  const lower = addresses.map((a) => a.toLowerCase());
  for (const t of teams) {
    const alias = t.email_alias.trim().toLowerCase();
    if (!alias) continue;
    const hit = alias.includes("@")
      ? lower.includes(alias)
      : lower.some((a) => a.split("@")[0].split("+")[0] === alias);
    if (hit) return t.id;
  }
  if (mailboxTeamId && teams.some((t) => t.id === mailboxTeamId)) return mailboxTeamId;
  return teams[0]?.id ?? null;
}

const reply = (status: number, body: InboundResult["body"], why?: InboundWhy): InboundResult => ({ status, body, ...(why ? { why } : {}) });

/**
 * Handle one provider POST. `secret` is the path segment; `providerHint`
 * the `?provider=` the admin put on the URL ('' = recognise it); `origin`
 * the links' origin for the notices the new message sends.
 */
export async function handleInbound(req: Request, secret: string, opts: { providerHint?: string; origin?: string; ip?: string | null } = {}): Promise<InboundResult> {
  const settings = await getHelpdeskSettings();
  if (!secretMatches(secret, settings.inbound_secret)) return reply(404, { ok: false, error: "Not found." });
  if (!(await helpdeskLicensed())) return reply(402, { ok: false, error: "The helpdesk is not included in your license." });
  if (limited("inbound:all", INBOUND_LIMITS.perMinute, 60_000)) return reply(429, { ok: false, error: "Too many messages. Try again shortly." });
  const length = Number(req.headers.get("content-length") || 0);
  if (length > INBOUND_MAX_BODY_BYTES) return reply(413, { ok: false, error: "The message is too large." });

  let email: InboundEmail;
  try {
    // The cap holds for a chunked body too (no Content-Length): read through it.
    email = await parseInboundRequest(req, opts.providerHint ?? "", INBOUND_MAX_BODY_BYTES);
  } catch (e) {
    if (e instanceof InboundTooLargeError) return reply(413, { ok: false, error: "The message is too large." });
    if (e instanceof InboundParseError) return reply(400, { ok: false, error: e.message });
    throw e;
  }
  return processInboundEmail(email, { origin: opts.origin, ip: opts.ip ?? null, outsideSenders: settings.outside_senders });
}

/** Tests: run just before a reply is added to its ticket (to commit a merge in between). Null removes it. */
let beforeAppendForTests: ((ticketId: number) => Promise<void>) | null = null;
export function setInboundBeforeAppendForTests(fn: typeof beforeAppendForTests): void {
  beforeAppendForTests = fn;
}

/** addMessage refused the reply because its ticket was merged meanwhile, before writing anything. */
async function mergeRaced(e: unknown): Promise<boolean> {
  const { HdTicketError } = await import("./tickets");
  return e instanceof HdTicketError && e.status === 409 && e.messageUnsent === true;
}

const OUR_MESSAGE_ID = /^<?hd(?:\.[a-z0-9]{16}\.|-note-[a-z0-9]{16}-)/i;

/**
 * What marks a mail as one of the desk's own besides its From address: a
 * Message-ID of ours (<hd.TOKEN.…@…>, <hd-note-TOKEN-…@…>) as its own or in
 * In-Reply-To / References, or an Auto-Submitted header. Null when nothing
 * does.
 */
export function ownMailSignal(email: Pick<InboundEmail, "messageId" | "inReplyTo" | "references" | "headers">): "message_id" | "thread" | "auto_submitted" | null {
  if (OUR_MESSAGE_ID.test((email.messageId ?? "").trim())) return "message_id";
  if ([email.inReplyTo ?? "", ...(email.references ?? [])].some((id) => OUR_MESSAGE_ID.test(id.trim()))) return "thread";
  const auto = (email.headers?.["auto-submitted"] ?? "").trim().toLowerCase();
  if (auto && auto !== "no") return "auto_submitted";
  return null;
}

/** Everything after parsing (tests call it with an InboundEmail of their own). */
export async function processInboundEmail(
  email: InboundEmail,
  opts: {
    origin?: string;
    ip?: string | null;
    outsideSenders?: boolean;
    trustUnverified?: boolean;
    /** Internal: the one retry after a merge raced the reply (not counted against the sender again, never retried again). */
    mergeRetry?: boolean;
    /** 1.20.25: the rules "Take in anyway" skips for this one message (an admin's explicit choice, audited by the caller). */
    overrides?: readonly InboundOverride[];
  } = {}
): Promise<InboundResult> {
  const overrides = new Set(opts.overrides ?? []);
  // 1.20.25: "Take in anyway" for mail from outside the workspace is Outside senders on, for this one message.
  const outsideSenders = overrides.has("outside_sender") || (opts.outsideSenders ?? (await getHelpdeskSettings()).outside_senders);
  if (email.headers["x-compassdocs-helpdesk"]) return reply(200, { ok: true, outcome: "ignored_loop" }, { code: "loop", detail: "the desk's own header" });
  // 1.20.2: mail From one of our own addresses (a listed mailbox or a ticket
  // reply address) is our own mail coming back, or a forward loop between
  // two of them, only when something else says so too: a Message-ID of ours
  // on it or in its thread headers, or Auto-Submitted. (Our own header was
  // answered one line up.) The address alone proves nothing: a colleague
  // writing as the shared mailbox, or a group that rewrites From, is real
  // mail and goes on as any other. A dropped one is audited.
  const mailboxes = await import("./mailboxes");
  const loop = ownMailSignal(email);
  if (loop && (await mailboxes.isOwnAddress(email.from.email))) {
    logEvent("info", "helpdesk.inbound_ignored", { reason: "own_address", signal: loop, from: email.from.email, provider: email.provider });
    await audit({
      actor: { name: "inbound email" },
      action: "helpdesk.inbound.rejected",
      targetType: "helpdesk_inbound",
      targetLabel: email.from.email,
      details: { reason: "own_address_loop", signal: loop, from: email.from.email, subject: email.subject.slice(0, 200), provider: email.provider },
      ip: opts.ip ?? null,
    }).catch(() => {});
    return reply(200, { ok: true, outcome: "ignored_loop" }, { code: "loop", detail: "own_address" });
  }
  // A monitoring tool's mail from an address an email integration lists is
  // an alert, auto-generated or not (SPF/DKIM must pass when reported).
  const { intakeFromEmail } = await import("./intake/email");
  const machine = await intakeFromEmail(email, { origin: opts.origin, ip: opts.ip ?? null });
  if (machine) return reply(machine.status, machine.body, machine.body.outcome === "alert_ignored" || machine.body.outcome === "alert_rejected" ? { code: "integration" } : undefined);
  // 1.20.25: the workspace's sender settings (trusted senders, the per-sender limit), and the sender check, read
  // before the automatic-mail rule: a trusted sender (listed AND verified) is exempt from it and from the limit.
  const authSettings = await getInboundAuthSettings();
  const verdict = emailAuthVerdict(email);
  const trusted = isTrustedSender(email, authSettings.trusted_senders);
  // A bounce of an email the workspace sent (lib/helpdesk/bounce): recorded on that email's outbox row, so the desk
  // shows it came back. Only when it names an email that went out and one of its recipients (lib/helpdesk/bounce-record:
  // the match is the check, a bounce is easy to forge). It opens no ticket, adds nothing to one and sends nothing back.
  // One that matches nothing goes on as before: dropped below as the automatic mail it is. Not asked for a message an
  // admin chose to take in anyway.
  if (!overrides.has("auto")) {
    const bounce = (await import("./bounce")).parseBounce(email);
    const recorded = bounce ? await (await import("./bounce-record")).recordBounce(bounce, { origin: opts.origin, ip: opts.ip ?? null, provider: email.provider }) : null;
    if (bounce && recorded) {
      logEvent("info", "helpdesk.inbound_bounce", { kind: recorded.kind, ticket: recorded.ticket, changed: recorded.changed, from: email.from.email, provider: email.provider });
      // (The ticket is for "Last messages" only, in `why`: never in the body a webhook provider sees.)
      return reply(200, { ok: true, outcome: "bounce_recorded" }, { code: "bounce", detail: recorded.kind, ...(recorded.ticket ? { ticket: recorded.ticket } : {}) });
    }
  }
  const auto = autoGeneratedSignal(email);
  if (auto && !trusted && !overrides.has("auto")) {
    logEvent("info", "helpdesk.inbound_ignored", { reason: "auto", signal: auto, from: email.from.email, provider: email.provider });
    return reply(200, { ok: true, outcome: "ignored_auto" }, { code: "auto", detail: auto });
  }
  if (email.messageId) {
    const seen = await hqOne<{ number: number | null }>(
      "SELECT t.number FROM hd_messages m LEFT JOIN hd_tickets t ON t.id = m.ticket_id WHERE m.email_message_id = $1 LIMIT 1",
      [email.messageId.slice(0, 500)]
    );
    // (The ticket it matched is for "Last messages" only, in `why`: never in the body a webhook provider sees.)
    if (seen) return reply(200, { ok: true, outcome: "duplicate" }, { code: "duplicate", ...(seen.number ? { ticket: seen.number } : {}) });
  }
  // (An admin's "Take in anyway" is one message they chose: not held to the sender's limit.)
  if (!opts.mergeRetry && !overrides.size && limited(`inbound:from:${email.from.email}`, perSenderLimitFor(trusted, authSettings), INBOUND_LIMITS.perSenderWindowMs)) {
    return reply(429, { ok: false, error: "Too many messages from this sender. Try again later." }, { code: "sender_limit", detail: trusted ? "trusted" : "" });
  }

  // Who wrote it: the From address counts only when the provider's verdict
  // authenticates its domain (or, with no verdict at all, when the admin
  // chose to trust addresses). Anything else is an outside sender.
  const trustUnverified = opts.trustUnverified ?? authSettings.trust_unverified_senders;
  const verified = verdict.ok || (verdict.state === "none" && trustUnverified);
  const claimed = await findSender(email.from.email);
  let sender = verified ? claimed : undefined;
  if (claimed && !verified) {
    logEvent("warn", "helpdesk.inbound_unverified", { from: email.from.email, provider: email.provider, state: verdict.state, verdict: verdict.reason });
  }
  const authorName = sender ? sender.name || sender.username : email.from.name || email.from.email;
  const author = { id: sender?.id ?? null, name: authorName.slice(0, 200), email: email.from.email };
  const messageId = email.messageId ? email.messageId.slice(0, 500) : null;

  // A reply to a ticket?
  const token = findReplyToken(email);
  // 1.19.2 (agent W5, lib/helpdesk/reply-all): no token, but a verified
  // sender's In-Reply-To/References name an email that opened (or was added
  // to) a ticket: a colleague's Reply all before the desk answered. The
  // same authority rules as a token reply follow.
  const replyAllTicketId = !token && verified ? await (await import("./reply-all")).ticketForReplyAll(email) : null;
  // 1.20.6 (lib/helpdesk/desk-calendar): a meeting invite the mail carries (a text/calendar part or an .ics
  // attachment). A new ticket gets its event from it. An update or a cancellation of a meeting some open ticket's
  // event came from (the same UID), from that ticket's own verified requester, belongs to that ticket even when the
  // mail names no thread: Outlook and Google send those as new mail. The same authority rules as a token reply follow.
  // 1.20.34: the meeting's organiser (the ORGANIZER the first invite named) counts as well as the requester, and the
  // match is scoped to the help address the mail was sent to when it names a listed one (lib/helpdesk/mailboxes).
  const calendar = await import("./desk-calendar");
  const invite = await calendar.inviteFromEmail(email);
  const inviteBox = !token && verified && invite && !replyAllTicketId ? await mailboxes.mailboxForInbound(email) : null;
  const inviteTicketId =
    !replyAllTicketId && !token && verified && invite
      ? await calendar.ticketForInviteUid(invite.uid, { id: sender?.id ?? null, email: email.from.email }, {
          ...(inviteBox?.matched ? { mailboxId: inviteBox.mailbox.id } : {}),
          // As the organiser: only on the sender check itself (never "trust addresses without results").
          organiserOk: verdict.ok,
        })
      : null;
  const threadTicketId = replyAllTicketId ?? inviteTicketId;
  let followUpOf: number | null = null;
  // 1.19.1 review (lib/helpdesk/portal-hooks): the portal contact whose
  // closed ticket this follows up; the follow-up opens as their portal ticket.
  let portalFollowUp: { contactId: number; teamId: number | null } | null = null;
  // 1.19.4 (C7): a reply to a ticket in the recycle bin opens a new ticket, never naming the binned one.
  let binnedReply = false;
  // 1.20.2: the closed (or binned) ticket a follow-up continues: its address stands in when the mail names none.
  let followUpMailboxId: number | null = null;
  if (token && !verified) {
    // Never into an existing ticket on an unverified From: the token is in
    // every copy of the thread, so anyone on it could write as anyone.
    logEvent("info", "helpdesk.inbound_unverified_reply", { from: email.from.email, state: verdict.state });
  } else if (token || threadTicketId) {
    const replied = threadTicketId
      ? await hqOne<HdTicketRow>("SELECT * FROM hd_tickets WHERE id = $1", [threadTicketId])
      : await hqOne<HdTicketRow>("SELECT * FROM hd_tickets WHERE reply_token = $1", [token]);
    // A merged ticket's thread replies into the ticket it was merged into,
    // where its requester counts as one (1.19.1, lib/helpdesk/merge).
    const t = replied ? await (await import("./merge")).mergedReplyTarget(replied) : undefined;
    // 1.19.4 (C7): a reply to a ticket in the recycle bin opens a new ticket below (as an
    // unthreaded mail does); it never restores the binned one or adds to it.
    const binned = !!(replied?.deleted_at || t?.deleted_at);
    followUpMailboxId = t?.mailbox_id ?? replied?.mailbox_id ?? null;
    if (binned) {
      binnedReply = true;
      logEvent("info", "helpdesk.inbound_binned_reply", { ticket: t?.number ?? replied?.number, from: email.from.email });
      // A portal contact's own request: a portal follow-up, as for a closed one (Outside senders doesn't apply).
      if (!sender) {
        for (const x of [t, replied]) {
          if (!x?.portal_contact_id) continue;
          const portal = await (await import("./portal-hooks")).portalReplyAuthority(x, email.from.email, { binned: true });
          if (portal?.allowed && portal.contactId) {
            portalFollowUp = { contactId: portal.contactId, teamId: x.team_id };
            break;
          }
        }
      }
    }
    if (t && replied && !binned) {
      const reqOf = (x: HdTicketRow) =>
        (sender && x.requester_id === sender.id) ||
        (!sender && x.requester_id === null && outsideSenders && x.requester_email.toLowerCase() === email.from.email);
      // 1.19.1 (agent V6, lib/helpdesk/portal-hooks): on a customer-portal
      // ticket only its own contact (verified above, no account, not
      // blocked) is the requester, whatever Outside senders says; so is the
      // contact of a portal ticket merged into this one. Only while the
      // portal is open and admits the address (else null: the rules below).
      // A blocked contact is refused as a CC too.
      const portal = sender ? null : await (await import("./portal-hooks")).portalReplyAuthority(t, email.from.email);
      const isRequester = portal ? portal.allowed : reqOf(t) || (replied !== t && reqOf(replied));
      const isAgent = !isRequester && sender ? await canWorkTicket(sender, t) : false;
      // 1.19.1 (agent V3, lib/helpdesk/ccs): someone copied on the request
      // (an account, or an outside address while outside senders are on)
      // replies as the requester does. Verified senders only, as above.
      const isCc =
        !isRequester && !isAgent && !portal?.blocked && (sender || outsideSenders)
          ? await import("./ccs").then((m) => m.isCcAuthor(t.id, sender?.id ?? null, email.from.email))
          : false;
      // 1.20.34 (lib/helpdesk/desk-calendar): the meeting's organiser, writing about the meeting this ticket's event came
      // from (the same UID), whose From passed the sender check itself (verdict.ok): their update or cancellation is
      // applied. Not being the requester, their mail is kept as an agents-only note, never as the requester's message.
      const isOrganiser =
        !isRequester && !isAgent && !isCc && !portal?.blocked && verdict.ok && !!invite && (await calendar.isInviteOrganiser(t.id, invite.uid, email.from.email));
      // An invite for this same meeting from someone it may come from moves or cancels the event and leaves a parked
      // ticket parked (lib/helpdesk/desk-calendar-park follows the event), unless the mail also carries a message a
      // person wrote: then the ticket wakes so it is seen. Anyone else's message wakes it as usual.
      const inviteTrusted = Boolean(isRequester || isAgent || isOrganiser);
      const sameMeeting = !!invite && (await calendar.ticketHasInvite(t.id, invite.uid));
      const { inviteMessageText } = await import("./desk-calendar-ics");
      const inviteSaid = invite && sameMeeting && inviteTrusted ? inviteMessageText(inboundBody(email, { reply: true }), invite, cleanSubject(email.subject)) : "";
      if (isRequester || isAgent || isCc || isOrganiser) {
        if (t.status === "closed") {
          followUpOf = t.number;
          if (portal?.allowed && portal.contactId) portalFollowUp = { contactId: portal.contactId, teamId: t.team_id };
        } else {
          const { addMessage } = await import("./messages");
          // An agent answering an internal-note notice (agent S3's
          // hd_internal_note mail) writes an internal note, never to the requester.
          const toNote = Boolean(isAgent) && [email.inReplyTo, ...email.references].some((id) => isNoteNoticeMessageId(id));
          // 1.20.20: an agent's emailed reply while someone else holds the reply lock is kept as an internal note
          // (lib/helpdesk/reply-lock), never sent to the requester and never lost: asked first, and again if the
          // lock was taken between the question and the append (addMessage's own check refuses it then).
          const lockedBy = isAgent && !toNote ? await (await import("./reply-lock")).replyLockCheck(t.id, author.id) : null;
          const asNote = async (holder: string) => ({
            kind: "internal" as const,
            body: `${(await import("./reply-lock-shared")).emailedWhileLocked(mdInline(holder))}\n\n${inboundBody(email, { reply: true }) || "_(empty reply)_"}`,
          });
          const append = async (what: { kind: "public" | "internal"; body: string }) =>
            addMessage(
              t.id,
              { ...what, author, via: "email", asRequester: Boolean(isRequester || isCc), email_message_id: messageId, sender_verified: verdict.ok, keepParked: sameMeeting && inviteTrusted && !inviteSaid },
              {
                origin: opts.origin,
                actorId: author.id,
                actorName: author.name,
                // 1.19.2 (agent W5): a reply-all already reached its own To/Cc; the notice mails them no copy.
                directRecipients: threadTicketId ? (await import("./reply-all")).directRecipients(email) : undefined,
              }
            );
          await beforeAppendForTests?.(t.id);
          let r: Awaited<ReturnType<typeof addMessage>>;
          try {
            r = await append(
              lockedBy
                ? await asNote(lockedBy.holder.name)
                : isOrganiser
                  ? { kind: "internal", body: `${mdInline(author.name)} (the meeting's organizer) wrote, with an update to the meeting:\n\n${inboundBody(email, { reply: true }) || "_(empty email)_"}` }
                  : { kind: toNote ? "internal" : "public", body: inboundBody(email, { reply: true }) || "_(empty reply)_" }
            );
          } catch (e) {
            const lockHolder = (e as { extra?: { code?: unknown; holder?: { name?: string } } } | null)?.extra;
            if (lockHolder?.code === "reply_locked") {
              r = await append(await asNote(lockHolder.holder?.name || "someone else"));
            } else {
              // 1.19.1: a merge committed between the lookup above and the
              // message (tickets assertNotMergedTx, before anything was
              // written). Once: the whole decision again, so the thread now
              // leads to the kept ticket under the checks any reply there
              // meets (requester, agent, CC; closed: a follow-up). Anything
              // else fails as before.
              if (opts.mergeRetry || !(await mergeRaced(e))) throw e;
              logEvent("info", "helpdesk.inbound_merge_retry", { ticket: t.number, from: email.from.email });
              return processInboundEmail(email, { ...opts, outsideSenders, trustUnverified, mergeRetry: true });
            }
          }
          if (r) await keepFromEmail(email, t.id, r.message.id, author.id);
          // 1.20.6: the invite it carried updates or cancels the ticket's event, or fills it in when there is none.
          if (r && invite) await calendar.applyInviteToTicket(t.id, invite, { name: author.name, email: email.from.email, trusted: inviteTrusted, verified: verdict.ok }, { origin: opts.origin });
          // 1.20.34: the organiser wrote a message with their update: a parked ticket wakes so it is read (their note
          // is agents-only, so it doesn't wake the ticket as a requester's message would).
          if (r && isOrganiser && inviteSaid) {
            await (await import("./desk-calendar-park")).wakeTicket(t.id, { id: null, name: "Helpdesk" }, { why: "message", origin: opts.origin }).catch((e) =>
              logEvent("error", "helpdesk.park_wake_failed", { ticket: t.number, step: "organiser_message", error: e instanceof Error ? e.message : String(e) })
            );
          }
          // 1.19.4 (C7): binned between the lookup and the append (addMessage found no live row): a new ticket below.
          if (r || !(await (await import("./recycle-bin-guard")).ticketIsBinned({ id: t.id }))) {
            return reply(200, { ok: true, outcome: "appended", ticket: t.number });
          }
        }
      } else {
        // Somebody who is neither the requester, a CC nor an agent of it:
        // their mail becomes a ticket of their own, never a message on
        // somebody else's.
        logEvent("info", "helpdesk.inbound_not_on_ticket", { ticket: t.number, from: email.from.email });
      }
    }
  }

  // A new ticket.
  // 1.20.25: a verified account whose role can't use Get help, while mail from outside the workspace is accepted (or
  // an admin chose "Take in anyway"): its NEW ticket is taken in as the outside sender it then is, unlinked (its name
  // and address kept), with an internal note saying why, so it never sees the ticket in Get help (requester by account
  // only). Decided here, after the reply rules above, which are exactly as before: an agent's or a requester's emailed
  // reply is still added to its ticket. Outside senders off: dropped below, as before.
  let unlinked: Sender | undefined;
  if (sender && (outsideSenders || overrides.has("not_permitted")) && !(await canUseHelpdesk(sender))) {
    unlinked = sender;
    sender = undefined;
    author.id = null;
    author.name = (email.from.name || unlinked.name || unlinked.username || email.from.email).slice(0, 200);
    logEvent("info", "helpdesk.inbound_unlinked", { reason: "not_permitted", from: email.from.email });
  }
  // 1.19.1 (agent V6): a blocked customer-portal contact opens nothing by email either.
  if (!sender && (outsideSenders || unlinked) && (await (await import("./portal-hooks")).portalContactBlocked(email.from.email))) {
    logEvent("warn", "helpdesk.inbound_rejected", { reason: "portal_contact_blocked", from: email.from.email, provider: email.provider });
    return reply(200, { ok: true, outcome: "rejected_outside_sender" }, { code: "portal_blocked" });
  }
  // 1.20.2: the listed address the mail was sent to (else the thread's, else
  // the default) is the ticket's mailbox, and its team the fallback before
  // the first team.
  const recipients = [...email.to.map((a) => a.email), ...email.cc.map((a) => a.email), ...email.recipients];
  const box = await mailboxes.mailboxForInbound(email);
  const threadBox = box && !box.matched && followUpMailboxId ? await mailboxes.getMailbox(followUpMailboxId) : undefined;
  const mailbox = threadBox ?? box?.mailbox ?? null;
  if (portalFollowUp) {
    const { createPortalFollowUp } = await import("./portal-hooks");
    const body = followUpOf !== null ? `_Follow-up to #${followUpOf}, which was closed._\n\n${inboundBody(email, { reply: true })}` : inboundBody(email, { reply: true });
    const teamId = (await teamForRecipients(recipients, mailbox?.team_id ?? null)) ?? portalFollowUp.teamId;
    const ticket = await createPortalFollowUp(
      portalFollowUp.contactId,
      {
        subject: (cleanSubject(email.subject) || "(no subject)").slice(0, 300),
        body,
        name: author.name,
        email: email.from.email,
        teamId,
        emailMessageId: messageId,
        closedNumber: followUpOf,
        mailboxId: mailbox?.id ?? null,
        senderVerified: verdict.ok,
      },
      { origin: opts.origin }
    );
    const first = await hqOne<{ id: number }>("SELECT id FROM hd_messages WHERE ticket_id = $1 AND kind <> 'system' ORDER BY created_at, id LIMIT 1", [ticket.id]);
    if (first) await keepFromEmail(email, ticket.id, first.id, null);
    return reply(200, { ok: true, outcome: "follow_up", ticket: ticket.number });
  }
  if (!sender && !outsideSenders && !unlinked) {
    const reason = claimed ? "unverified_sender" : "outside_sender";
    logEvent("warn", "helpdesk.inbound_rejected", { reason, from: email.from.email, provider: email.provider });
    await audit({
      actor: { name: "inbound email" },
      action: "helpdesk.inbound.rejected",
      targetType: "helpdesk_inbound",
      targetLabel: email.from.email,
      details: {
        reason,
        from: email.from.email,
        subject: email.subject.slice(0, 200),
        provider: email.provider,
        ...(claimed ? { sender_check: verdict.state, verdict: verdict.reason.slice(0, 200) } : {}),
      },
      ip: opts.ip ?? null,
    });
    return reply(200, { ok: true, outcome: "rejected_outside_sender" }, claimed ? { code: "unverified_sender", userId: claimed.id } : { code: "outside_sender" });
  }
  if (sender && !(await canUseHelpdesk(sender))) {
    logEvent("warn", "helpdesk.inbound_rejected", { reason: "not_permitted", from: email.from.email });
    await audit({
      actor: { id: sender.id, name: authorName, role: sender.role },
      action: "helpdesk.inbound.rejected",
      targetType: "helpdesk_inbound",
      targetLabel: email.from.email,
      details: { reason: "not_permitted", from: email.from.email, provider: email.provider },
      ip: opts.ip ?? null,
    });
    return reply(200, { ok: true, outcome: "rejected_not_permitted" }, { code: "not_permitted", userId: sender.id });
  }

  const teamId = await teamForRecipients(recipients, mailbox?.team_id ?? null);
  // A reply's quoted thread stays out (1.19.4: so a binned conversation never comes back in a new ticket).
  let body = inboundBody(email, { reply: followUpOf !== null || binnedReply });
  if (followUpOf !== null) body = `_Follow-up to #${followUpOf}, which was closed._\n\n${body}`;
  // 1.20.6: an invite with no subject line takes the meeting's own title.
  const subject = cleanSubject(email.subject) || invite?.summary || "(no subject)";
  const { createTicket } = await import("./tickets");
  const ticket = await createTicket(
    {
      subject: subject.slice(0, 300),
      body: body || "_(empty email)_",
      requester: { id: sender?.id ?? null, name: author.name, email: email.from.email },
      via: "email",
      source: "email",
      team_id: teamId,
      mailbox_id: mailbox?.id ?? null,
      email_message_id: messageId,
      // 1.20.33: the sender check, for a rule that trusts the sender (lib/helpdesk/automations, "from the message"):
      // only a real, aligned pass (verdict.ok); an address trusted without a verdict (trust_unverified_senders) is not.
      sender_verified: verdict.ok,
    },
    { origin: opts.origin, actorId: author.id, actorName: author.name }
  );
  const first = await hqOne<{ id: number }>(
    "SELECT id FROM hd_messages WHERE ticket_id = $1 AND kind <> 'system' ORDER BY created_at, id LIMIT 1",
    [ticket.id]
  );
  if (first) await keepFromEmail(email, ticket.id, first.id, author.id);
  // 1.20.6: a meeting invite fills in the ticket's event (lib/helpdesk/desk-calendar applyInviteToTicket; never throws).
  if (invite) {
    const applied = await calendar.applyInviteToTicket(ticket.id, invite, { name: author.name, email: email.from.email, verified: verdict.ok }, { origin: opts.origin });
    // 1.20.34 (lib/helpdesk/desk-calendar-park): the acknowledgement and the ticket_created rules have run (createTicket);
    // now the ticket parks itself until its event is due, when Desk settings → Event calendar says so. Too close: it stays open.
    // Only for mail whose sender passed the check, or a workspace account: anyone can send an invite for 2099.
    if (applied === "added") await (await import("./desk-calendar-park")).autoPark(ticket.id, "invite", { origin: opts.origin, senderTrusted: verdict.ok || !!sender });
  }
  // The mail's Cc become the request's CCs (1.19.1, agent V3), only when the
  // sender is verified; outside addresses only while outside senders are on.
  if (verified) {
    const { ccsFromInbound } = await import("./ccs");
    await ccsFromInbound(ticket.id, email, { userId: sender?.id ?? null, name: author.name }, { outsideSenders }).catch((e) =>
      logEvent("error", "helpdesk.inbound_cc_failed", { ticket: ticket.number, error: e instanceof Error ? e.message : String(e) })
    );
  }
  if (unlinked) {
    // 1.20.25: why the ticket names no account, and where that is changed. Audited as the account's own mail.
    const { addSystemMessage } = await import("./messages");
    await addSystemMessage(
      ticket.id,
      `${mdInline(unlinked.name || unlinked.username)}'s account can't use Get help, so this ticket isn't linked to them: they can't see it in Get help, and they're answered by email as someone outside the workspace. To link their future requests, [give them a role that includes Get help](/admin/users).`,
      { internal: true }
    ).catch((e) => logEvent("error", "helpdesk.inbound_note_failed", { ticket: ticket.number, error: e instanceof Error ? e.message : String(e) }));
    await audit({
      actor: { id: unlinked.id, name: unlinked.name || unlinked.username, role: unlinked.role },
      action: "helpdesk.inbound.taken_in_unlinked",
      targetType: "helpdesk_ticket",
      targetId: ticket.id,
      targetLabel: `${ticketRef(ticket)}`,
      details: { reason: "not_permitted", from: email.from.email, provider: email.provider, ticket: ticket.number, ...(overrides.has("not_permitted") && !outsideSenders ? { taken_in_anyway: true } : {}) },
      ip: opts.ip ?? null,
    }).catch(() => {});
  } else if (claimed && !sender) {
    const { addSystemMessage } = await import("./messages");
    await addSystemMessage(
      ticket.id,
      verdict.state === "none"
        ? "The sender's address belongs to a workspace account, but the mail provider reported no SPF, DKIM or DMARC result, so this was treated as mail from outside the workspace. Check with them before acting on it."
        : `The sender's address belongs to a workspace account, but it failed the sender check (${mdInline(verdict.reason.slice(0, 200))}), so this was treated as mail from outside the workspace. It may be forged.`,
      { internal: true }
    );
  }
  return reply(
    200,
    { ok: true, outcome: followUpOf !== null ? "follow_up" : "created", ticket: ticket.number },
    unlinked ? { code: "unlinked_not_permitted", userId: unlinked.id, ticket: ticket.number } : undefined
  );
}

/** 1.20.8: the email's attachments, then its HTML part with its inline pictures mapped to them (lib/helpdesk/email-html). */
async function keepFromEmail(email: InboundEmail, ticketId: number, messageId: number, userId: number | null): Promise<void> {
  const cids = await storeAttachments(email, ticketId, messageId, userId);
  if (email.html.trim()) await (await import("./email-html")).storeOriginalHtml(messageId, email, cids);
}

/**
 * Save the attachments that pass, bind them to the message, and note the
 * ones that did not. Answers the Content-IDs of the stored ones (1.20.8:
 * the inline pictures "View original" draws).
 */
async function storeAttachments(email: InboundEmail, ticketId: number, messageId: number, userId: number | null): Promise<Map<string, number>> {
  const cids = new Map<string, number>();
  if (!email.files.length) return cids;
  const plan = planAttachments(email.files, email.html, await inboundFileBytes());
  const refused = [...plan.refused];
  const saved: number[] = [];
  const store = await attachmentStore();
  for (const a of plan.accept) {
    try {
      const att = await store.save({ buf: a.file.data, filename: a.name, mime: a.mime, ticketId, userId });
      saved.push(att.id);
      if (a.file.contentId) cids.set(a.file.contentId, att.id);
    } catch (e) {
      refused.push(`${a.name} (${e instanceof Error ? e.message : "could not be stored"})`);
    }
  }
  if (saved.length) {
    try {
      const bound = await store.bind(saved, ticketId, messageId);
      // The message lists its files (what the conversation renders).
      if (bound.length) {
        await hq("UPDATE hd_messages SET attachments = attachments || $2::jsonb WHERE id = $1", [messageId, JSON.stringify(bound)]);
      }
    } catch (e) {
      logEvent("error", "helpdesk.inbound_attach_failed", { ticket_id: ticketId, error: e instanceof Error ? e.message : String(e) });
    }
  }
  if (refused.length) {
    const { addSystemMessage } = await import("./messages");
    const list = refused.slice(0, 20).map((r) => `- ${escapeInline(r)}`).join("\n");
    await addSystemMessage(
      ticketId,
      `${refused.length === 1 ? "1 attachment was" : `${refused.length} attachments were`} not added from the email:\n\n${list}`
    );
  }
  return cids;
}
