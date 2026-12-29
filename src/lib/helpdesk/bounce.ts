// Bounce handling, the pure half: tell whether an inbound email is a bounce
// (a delivery status notification, "DSN"; Exchange calls it an "NDR") and
// read what it says. No database, no network: lib/helpdesk/bounce-record
// matches it to the email it is about and records it.
//
// A bounce comes back to the help address (the Return-Path and Reply-To of
// ticket mail) and enters the desk's inbound pipeline like any other mail,
// through the webhook or a Microsoft 365 mailbox. What it looks like depends
// on who wrote it and who hands it over:
//
//   RFC 3464    multipart/report; report-type=delivery-status, with a
//               message/delivery-status part (Action, Status,
//               Final-Recipient, Diagnostic-Code) and the original message
//               or its headers (message/rfc822, text/rfc822-headers).
//               Postfix, Gmail, Exchange, sendmail.
//   Exim        one plain text message with X-Failed-Recipients and the
//               original message copied into the text.
//   Exchange    the same report, marked X-MS-Exchange-Message-Is-Ndr; read
//               through Microsoft Graph its body is HTML that holds the
//               server's answer and the original message's headers.
//
// The inbound providers flatten a message: the headers, a text and an HTML
// body, and the other parts as attachments. So everything here is looked for
// in more than one place: the headers, the report's parts when they come as
// files, and the text.
//
// Nothing here is trusted. Anyone can write a bounce, so parseBounce only
// says what the message claims; whether it is recorded is decided by the
// match against the outbox (lib/helpdesk/bounce-record).

import { htmlToText, parseMessageIds, parseRawHeaderList, type InboundEmail, type InboundFile } from "./inbound-parse";

export type BounceKind = "failed" | "delayed";

export interface ParsedBounce {
  /** "failed": the email was returned. "delayed": the server is still trying. */
  kind: BounceKind;
  /** The addresses the bounce names, lower-cased, once each. Empty when it names none. */
  recipients: string[];
  /** The enhanced status code ("5.1.1"), '' when there is none. */
  status: string;
  /** One plain sentence for the agent (bounceReason). */
  reason: string;
  /** The mail server's own diagnostic: one line, at most BOUNCE_DETAIL_MAX characters. A stranger's text: show it as text only. */
  detail: string;
  /** Message-IDs the original email may have had: no angle brackets, lower-cased, once each. */
  messageIds: string[];
}

/** The server's diagnostic is cut here. */
export const BOUNCE_DETAIL_MAX = 300;
/** At most this much of the text, and of each report part, is read. */
const TEXT_CAP = 200_000;
const PART_CAP = 100_000;
const MAX_RECIPIENTS = 50;
const MAX_MESSAGE_IDS = 20;

/** The plain reason for a status code. */
export function bounceReason(kind: BounceKind, status: string): string {
  if (kind === "delayed") return "Delivery is delayed; the mail server is still trying.";
  if (status === "5.1.1" || status === "5.1.10") return "The address doesn't exist.";
  if (status === "5.2.2") return "The mailbox is full.";
  if (status === "5.2.3" || status === "5.3.4") return "The message was too large for the recipient.";
  if (/^5\.4\./.test(status)) return "The recipient's mail server couldn't be reached.";
  if (/^5\.7\./.test(status)) return "The recipient's mail server refused it.";
  return "The recipient's mail server returned it.";
}

// --- Is it a bounce? --------------------------------------------------------------

/** Subjects mail servers give a bounce or a delay notice (a leading "[External]" tag is skipped). */
const BOUNCE_SUBJECT =
  /^\s*(?:\[[^\]]{1,40}\]\s*)*(?:undeliverable|undelivered mail|delivery status notification|mail delivery (?:failed|failure|subsystem)|returned mail|failure notice|delivery (?:has )?failed|delivery failure|delivery (?:is )?delayed|delayed mail|message delayed|warning: (?:message|could not send))/i;
/** The ones that say "not yet", not "no". Only at the start: "Undeliverable: Delayed shipment" is a failure. */
const DELAY_SUBJECT =
  /^\s*(?:\[[^\]]{1,40}\]\s*)*(?:delivery status notification \(delay\)|delivery (?:is )?delayed|delayed mail|message delayed|warning: (?:message|could not send))/i;
/** Who a bounce is from: the mail system itself. Exchange Online's is "MicrosoftExchange" and a long hex id. */
const DAEMON_SENDER = /^(?:mailer-daemon|postmaster|microsoftexchange[0-9a-f]{16,})@/i;

const hasHeader = (email: Pick<InboundEmail, "headers">, name: string) => Object.prototype.hasOwnProperty.call(email.headers ?? {}, name);
const typeOf = (f: InboundFile) => f.type.trim().toLowerCase().split(";")[0].trim();
const head = (f: InboundFile) => f.data.subarray(0, PART_CAP).toString("utf8");

/** Where a report's parts can be: among the attachments, or read apart from them (InboundEmail.reportParts). */
const partsOf = (email: Pick<InboundEmail, "files" | "reportParts">): InboundFile[] => [...(email.reportParts ?? []), ...(email.files ?? [])].slice(0, 40);

/** A message/delivery-status part, by its type, or by its first lines when the provider lost the type. */
function isStatusPart(f: InboundFile): boolean {
  const type = typeOf(f);
  if (type === "message/delivery-status" || type === "message/global-delivery-status") return true;
  if (type && type !== "text/plain" && type !== "application/octet-stream") return false;
  return /^\s*(?:reporting-mta|final-recipient|original-recipient)\s*:/im.test(f.data.subarray(0, 2000).toString("latin1"));
}

/** The original message, or only its headers. */
function isOriginalPart(f: InboundFile): boolean {
  const type = typeOf(f);
  return type === "message/rfc822" || type === "text/rfc822-headers" || type === "message/global" || type === "message/global-headers";
}

/**
 * What marks the message as a bounce, as a short name, or null. Read from
 * the headers, the sender and the subject (and the files, when there are
 * any), so it works on a message read without its body.
 *
 * The message ITSELF has to be the report (security review, input F10): its
 * own Content-Type is multipart/report, it carries a header only a mail
 * system writes (X-Failed-Recipients, Exchange's Is-Ndr), or a mail system
 * sent it (mailer-daemon, postmaster) with a bounce's subject or a
 * delivery-status part. A delivery-status part alone says nothing about the
 * message that carries it: a person who replies "this is what I got back,
 * see attached" forwards one, and their reply is a reply. Read as a bounce
 * it would have been recorded against the email the attachment names and
 * dropped, never reaching the ticket.
 */
export function bounceSignal(email: Pick<InboundEmail, "headers" | "from" | "subject" | "files" | "reportParts">): string | null {
  const type = (email.headers?.["content-type"] ?? "").toLowerCase();
  if (type.includes("multipart/report") && /report-type\s*=\s*"?delivery-status/.test(type)) return "multipart/report";
  const daemon = DAEMON_SENDER.test(email.from?.email ?? "");
  if (daemon && partsOf(email).some(isStatusPart)) return "message/delivery-status";
  if (hasHeader(email, "x-failed-recipients")) return "X-Failed-Recipients";
  if (hasHeader(email, "x-ms-exchange-message-is-ndr")) return "X-MS-Exchange-Message-Is-Ndr";
  if (daemon && BOUNCE_SUBJECT.test(email.subject ?? "")) return "a mail system's sender address";
  return null;
}

/** Whether the message looks like a bounce at all (lib/helpdesk/m365/mail asks before it reads more of it). */
export function looksLikeBounce(email: Pick<InboundEmail, "headers" | "from" | "subject" | "files" | "reportParts">): boolean {
  return bounceSignal(email) !== null;
}

// --- The report's fields ----------------------------------------------------------

interface StatusGroup {
  action: string;
  status: string;
  recipients: string[];
  diagnostic: string;
  /** A Final-Recipient was read (the next one starts a new group). */
  final: boolean;
}

/** One address in a value such as "rfc822; cara@example.com" or "<cara@example.com>". */
const ADDRESS = /[A-Za-z0-9._%+'-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?/;
const ADDRESSES = new RegExp(ADDRESS.source, "g");
const ENHANCED = /(?<![\d.])([245]\.\d{1,3}\.\d{1,3})(?![\d.])/;
/** An SMTP answer with its enhanced code: "550 5.1.1 …", "550-5.1.1 …", "554 #5.4.1". */
const SMTP_ANSWER = /(?:^|[\s:'"(<[])[45]\d\d[ -]#?([45]\.\d{1,3}\.\d{1,3})(?![\d.])/m;

/**
 * The SMTP answer a bounce quotes in its text, from its code to the end of
 * its line ('' when there is none). Mail systems wrap it onto indented
 * lines, so those are joined first.
 */
function answerInText(notice: string): string {
  const flat = notice.replace(/\n[ \t]+(?=\S)/g, " ");
  const m = SMTP_ANSWER.exec(flat);
  if (!m) return "";
  const start = m.index + m[0].search(/[45]\d\d/);
  const end = flat.indexOf("\n", start);
  // (Cut before the trailing quote is taken off: a stranger's line can be very long.)
  return flat
    .slice(start, Math.min(end < 0 ? flat.length : end, start + 1000))
    .trimEnd()
    .replace(/['"]{1,5}$/, "");
}

/** Lower-cased, without the quote or full stop a sentence put around it. */
const cleanAddress = (v: string) => v.trim().toLowerCase().replace(/^['.]+|['.]+$/g, "");

/**
 * The per-recipient groups of a delivery-status part: for each recipient its
 * Action, Status and Diagnostic-Code. Groups are split by blank lines, and
 * by a new recipient field where a provider ran them together.
 */
function statusGroups(text: string): StatusGroup[] {
  const groups: StatusGroup[] = [];
  const open = (): StatusGroup => {
    const g: StatusGroup = { action: "", status: "", recipients: [], diagnostic: "", final: false };
    groups.push(g);
    return g;
  };
  for (const block of text.slice(0, PART_CAP).replace(/\r\n?/g, "\n").split(/\n[ \t]*\n/)) {
    // The group being read. A blank line always ends it.
    let cur: StatusGroup | undefined;
    for (const [name, value] of parseRawHeaderList(block)) {
      if (name === "original-recipient" || name === "final-recipient") {
        const started = cur && (cur.action !== "" || cur.status !== "" || (name === "final-recipient" ? cur.final : cur.recipients.length > 0));
        if (!cur || started) cur = open();
        const addr = cleanAddress(value.replace(/^[^;]{0,40};/, "").match(ADDRESS)?.[0] ?? "");
        if (addr && !cur.recipients.includes(addr)) cur.recipients.push(addr);
        if (name === "final-recipient") cur.final = true;
      } else if (name === "action") {
        cur ??= open();
        if (!cur.action) cur.action = (value.trim().toLowerCase().match(/^[a-z]+/)?.[0] ?? "").slice(0, 20);
      } else if (name === "status") {
        const code = value.match(ENHANCED)?.[1];
        if (!code) continue;
        cur ??= open();
        if (!cur.status) cur.status = code;
      } else if (name === "diagnostic-code") {
        cur ??= open();
        if (!cur.diagnostic) cur.diagnostic = value.replace(/^[a-z0-9.-]{1,20};\s*/i, "");
      }
    }
  }
  return groups.filter((g) => g.action || g.status);
}

type Verdict = "failed" | "delayed" | "ok" | "";

/** What one group says: its Action first, its Status when it has no Action. */
function groupVerdict(g: StatusGroup): Verdict {
  if (g.action === "failed") return "failed";
  if (g.action === "delayed") return "delayed";
  if (g.action === "delivered" || g.action === "relayed" || g.action === "expanded") return "ok";
  if (g.status.startsWith("5.")) return "failed";
  if (g.status.startsWith("4.")) return "delayed";
  if (g.status.startsWith("2.")) return "ok";
  return "";
}

// --- The text ---------------------------------------------------------------------

/**
 * Where a bounce starts its copy of the original message: recipients are not
 * looked for below it. (Written so a long run of dashes or spaces is read
 * once: the text is a stranger's.)
 */
const ORIGINAL_COPY =
  /^[ \t>]*(?:-+[ \t]*(?:original message\b|this is a copy of the message|below this line is a copy|the header of the original message|message header follows)|original message headers|received:|return-path:|message-id:)/im;

/** The body as text: the text part, else the HTML part walked into text. Capped. */
function bodyText(email: InboundEmail): string {
  const text = email.text.trim() ? email.text : email.html.trim() ? htmlToText(email.html) : "";
  return text.slice(0, TEXT_CAP).replace(/\r\n?/g, "\n");
}

/** One line, no control or invisible formatting characters (text direction marks among them), at most BOUNCE_DETAIL_MAX. */
function oneLine(v: string): string {
  return v
    .replace(/\p{Cf}+/gu, "")
    .replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, BOUNCE_DETAIL_MAX);
}

/** The Message-IDs in a header's value ("<a@b> <c@d>", or one bare id), added once each, lower-cased. */
function addIds(out: string[], raw: string): void {
  for (const found of parseMessageIds(raw.slice(0, 20_000))) {
    const id = found.trim().toLowerCase();
    if (id.includes("@") && !out.includes(id) && out.length < MAX_MESSAGE_IDS) out.push(id);
  }
}

/** Every "Message-ID: <…>" in a text (also Gmail's X-Original-Message-ID), folded lines included. */
function idsInText(out: string[], text: string): void {
  for (const m of text.matchAll(/(?:^|[\n\s>])(?:x-original-|original-)?message-id:\s{0,20}(<[^<>\s]{1,500}>)/gi)) addIds(out, m[1]);
}

// --- The parser -------------------------------------------------------------------

/**
 * Read a bounce. Null when the message is not one: ordinary mail, an
 * out-of-office or other auto-reply, a read receipt, and a report that says
 * the email was delivered, relayed or expanded (a success report).
 */
export function parseBounce(email: InboundEmail): ParsedBounce | null {
  if (!bounceSignal(email)) return null;
  const files = partsOf(email);
  const statusParts = files.filter(isStatusPart).map(head);
  const originals = files.filter(isOriginalPart).map(head);
  const body = bodyText(email);
  const cut = body.search(ORIGINAL_COPY);
  const notice = cut >= 0 ? body.slice(0, cut) : body;

  // The report's own fields: from its delivery-status part, else from the text a provider flattened it into.
  let groups = statusParts.flatMap(statusGroups);
  if (!groups.length) groups = statusGroups(notice);
  const failed = groups.filter((g) => groupVerdict(g) === "failed");
  const delayed = groups.filter((g) => groupVerdict(g) === "delayed");
  const ok = groups.filter((g) => groupVerdict(g) === "ok");
  // Delivered, relayed or expanded, and nothing failed or delayed: a success report.
  if (!failed.length && !delayed.length && ok.length) return null;
  // No explicit field: the subject says whether it is a delay.
  const kind: BounceKind = failed.length ? "failed" : delayed.length ? "delayed" : DELAY_SUBJECT.test(email.subject) ? "delayed" : "failed";
  const picked = failed.length ? failed : delayed;

  // The server's own line: the Diagnostic-Code, else the SMTP answer quoted in the text.
  const detail = oneLine(picked.find((g) => g.diagnostic)?.diagnostic || answerInText(notice));

  // The status code: the Status field, else the one in the server's line (when it fits the kind).
  let status = picked.find((g) => g.status)?.status ?? "";
  if (!status) {
    const code = detail.match(SMTP_ANSWER)?.[1] ?? "";
    if (code.startsWith(kind === "failed" ? "5." : "4.")) status = code;
  }

  // Who it is about: the report's recipients, the X-Failed-Recipients header, else addresses in the notice.
  const recipients: string[] = [];
  const add = (a: string) => {
    const addr = cleanAddress(a);
    if (addr && !recipients.includes(addr) && recipients.length < MAX_RECIPIENTS) recipients.push(addr);
  };
  for (const g of picked) g.recipients.forEach(add);
  if (!recipients.length) for (const a of (email.headers["x-failed-recipients"] ?? "").slice(0, 4000).match(ADDRESSES) ?? []) add(a);
  if (!recipients.length) {
    // Never the bounce's own sender or the address it was sent to.
    const own = new Set([email.from.email, ...email.to.map((a) => a.email), ...email.cc.map((a) => a.email), ...email.recipients].map((a) => a.toLowerCase()));
    for (const a of notice.match(ADDRESSES) ?? []) {
      const addr = cleanAddress(a);
      if (!own.has(addr) && !/^(?:mailer-daemon|postmaster)@/.test(addr)) add(addr);
      if (recipients.length >= 20) break;
    }
  }

  // Which email it is about: the thread headers, the original message's own header, the text.
  const messageIds: string[] = [];
  for (const id of [email.inReplyTo, ...email.references]) addIds(messageIds, id);
  for (const o of originals) {
    const end = o.search(/\r?\n\r?\n/);
    for (const [name, value] of parseRawHeaderList(end >= 0 ? o.slice(0, end) : o)) if (name === "message-id") addIds(messageIds, value);
  }
  for (const s of statusParts) idsInText(messageIds, s);
  idsInText(messageIds, body);
  const self = email.messageId.trim().toLowerCase();

  return { kind, recipients, status, reason: bounceReason(kind, status), detail, messageIds: messageIds.filter((id) => id !== self) };
}

// --- The report's parts in a raw message ------------------------------------------

const REPORT_PART = /^content-type:[ \t]*(message\/delivery-status|message\/global-delivery-status|message\/rfc822|message\/global-headers|message\/global|text\/rfc822-headers)\b/gim;

const decodeQp = (s: string) =>
  Buffer.from(
    s.replace(/=\r?\n/g, "").replace(/=([0-9A-Fa-f]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16))),
    "latin1"
  );

/**
 * The parts of a raw message (its MIME) a bounce is read from: the
 * delivery-status part and the original message or its headers, as files.
 * Microsoft Graph hands a message over as a body and attachments, and a
 * report's parts are not sure to be either, so the Microsoft 365 intake
 * reads the MIME of a message that looks like a bounce and takes these from
 * it (InboundEmail.reportParts). One pass over the text; each part runs from
 * the blank line after its header to the next boundary line, which for the
 * original message is always past its headers.
 */
export function reportPartsFromMime(mime: Buffer, maxParts = 6): InboundFile[] {
  const text = mime.toString("latin1");
  const out: InboundFile[] = [];
  const re = new RegExp(REPORT_PART.source, "gim");
  for (let m = re.exec(text); m && out.length < maxParts; m = re.exec(text)) {
    const pos = m.index;
    const lf = text.indexOf("\n\n", pos);
    const crlf = text.indexOf("\r\n\r\n", pos);
    if (lf < 0 && crlf < 0) break;
    const bodyStart = crlf >= 0 && (lf < 0 || crlf < lf) ? crlf + 4 : lf + 2;
    // The part's header block: from the boundary or blank line before it to the blank line after it.
    const before = Math.max(text.lastIndexOf("\n--", pos), text.lastIndexOf("\n\n", pos), text.lastIndexOf("\n\r\n", pos), 0);
    const headers = text.slice(before, bodyStart).replace(/\r?\n[ \t]+/g, " ");
    const next = text.indexOf("\n--", bodyStart - 1);
    const raw = text.slice(bodyStart, next < 0 ? text.length : next).slice(0, PART_CAP * 2);
    const encoding = (headers.match(/^content-transfer-encoding:[ \t]*([a-z0-9-]+)/im)?.[1] ?? "7bit").toLowerCase();
    const data = encoding === "base64" ? Buffer.from(raw.replace(/[^A-Za-z0-9+/=]/g, ""), "base64") : encoding === "quoted-printable" ? decodeQp(raw) : Buffer.from(raw, "latin1");
    if (data.length) out.push({ name: "", type: m[1].toLowerCase(), data: data.subarray(0, PART_CAP) });
    re.lastIndex = Math.max(re.lastIndex, bodyStart);
  }
  return out;
}
