// Helpdesk outbound email (1.19.0): every hd_* template goes out through
// here, so each mail of a ticket carries the same threading:
//
//   Reply-To     help+hd-<token>@yourcompany.com, when an inbound address is
//                set and inbound email is on (the plus tag survives every
//                provider's routing and every mail client's reply). 1.20.2:
//                the address is the ticket's mailbox (lib/helpdesk/mailboxes)
//   From         1.20.2: mail to the requester and the people copied goes
//                out under the ticket's mailbox. 1.20.5: From the send-from
//                address the mailbox picked (lib/helpdesk/send-addresses),
//                else the workspace transport's address; under the
//                send-from address's own name when it has one, else the
//                mailbox's. Reply-To does not follow the From: it is always
//                the mailbox's address plus the token, so answers come back
//                into the desk. No envelope sender is set, so the SMTP MAIL
//                FROM follows the From header and SPF alignment holds
//                either way. A provider that refuses the send-from address
//                gets the same mail from the workspace address under the
//                same name; the refusal is recorded on the send-from
//                address and audited once. Agent-only notices keep the
//                workspace address under the default mailbox's name.
//   Subject      "… [#1047 ref:<token>]" through the template's
//                {{thread_ref}}, appended when an override dropped it
//   Message-ID   <hd.<token>.<random>@domain>, References the ticket's root
//                <hd.<token>.root@domain>, so a reply's In-Reply-To names
//                the ticket even when the client rewrote the subject
//
// The token is hd_tickets.reply_token: 16 random [a-z0-9] characters minted
// on the first mail (ensureReplyToken), unique, never derived from the
// number, so knowing #1047 is not enough to write into it; the inbound side
// still checks the sender may (lib/helpdesk/inbound).
//
// The transport is the workspace's (lib/mailer workspaceTransport, by the
// method chosen under Settings → Notifications → Email: SMTP or, 1.20.31,
// Microsoft 365); helpdesk mail needs headers the shared sendMail does not
// take (Reply-To, Message-ID, References).
//
// 1.20.32: through Microsoft 365 a mail is accepted into the workspace's
// outbox (lib/mail-outbox) and sent by its paced worker: a reply to a
// requester and a portal sign-in link go first (urgent), agents' notices
// next, report digests last. An agent's public reply carries its message
// id, so a copy that later fails or may not have gone out shows on that
// message in the ticket, with Send again (lib/helpdesk/messages
// mailState). By SMTP everything is as before: sent on the spot, with the
// send-from address and its fallback on a refused sender (sendAsMailbox).
// The test mails on the Email settings page are always sent at once. Tests
// swap the transport with setHelpdeskTransportForTests. Mail is never sent
// while a database client is held: callers run this after their
// transaction.
//
// 1.25.0 (the email audit's D5 to D10):
//
//   one outbox    every desk mail is queued in the outbox, by SMTP too, so
//                 each has a row (transport, route, From, Message-ID, the
//                 ticket and message), a delivery line on the agent's reply
//                 and Retry. A send-from address the provider refuses is
//                 handled by the outbox's worker (alt_from), as it was here.
//   desk route    a help address set to send through the desk's Microsoft
//                 365 connection is queued as a "desk" row and never goes
//                 another way unless the address says so ("If Microsoft 365
//                 fails, send by SMTP", off by default): refused replies are
//                 held with a banner (lib/mail-outbox deliverDesk). That holds
//                 while the connection is removed or redone too (D6).
//   Reply-To      always: the ticket's help address with its plus token on
//                 ticket mail (whether or not inbound mail is set up: it is
//                 still the help address), the bare help address on an
//                 agent-only notice, the workspace's reply address on mail
//                 with no help address (D7).
//   envelope      by SMTP the envelope sender is the bounce address, else the
//                 ticket's help address, never the relay's From (D7).
//   Message-ID    its domain is fixed once (lib/mail-config mailThreadDomain),
//                 so a switch of transport never changes a thread's root (D10).
// Server-only.

import "server-only";
import { randomBytes, randomInt } from "node:crypto";
import { getSmtpConfig } from "../smtp-config";
import { envelopeSenderFor, getMailMethod, mailConfigured, mailThreadDomain, workspaceFrom, workspaceReplyTo } from "../mail-config";
import { workspaceTransport } from "../mailer";
import { renderEmail } from "../email-templates";
import { getUserById } from "../db";
import { logEvent } from "../log";
import { hq, hqOne } from "./db-core";
import { isSenderRejection, smtpErrorLine } from "../mail-smtp-errors";
import { cleanMailboxAddress, cleanMailboxName, effectiveFromName } from "./mailboxes-shared";
import { HD_PRIORITY_LABEL } from "./types";
import type { HdPriority } from "./types";
import { ticketRef, ticketRefText, type RefTicket } from "./ticket-ref";

// --- Tokens and references -------------------------------------------------------

const TOKEN_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

/** 16 characters of [a-z0-9] (about 82 bits), each uniform (randomInt, not a byte mod 36). */
export function newReplyToken(): string {
  let s = "";
  for (let i = 0; i < 16; i++) s += TOKEN_ALPHABET[randomInt(TOKEN_ALPHABET.length)];
  return s;
}

/**
 * The ticket's reply token, minting one the first time (one UPDATE that
 * keeps a token another writer set first). Null when the ticket is gone.
 */
export async function ensureReplyToken(ticketId: number): Promise<string | null> {
  const cur = await hqOne<{ reply_token: string | null }>("SELECT reply_token FROM hd_tickets WHERE id = $1", [ticketId]);
  if (!cur) return null;
  if (cur.reply_token) return cur.reply_token;
  for (let i = 0; i < 3; i++) {
    try {
      const row = await hqOne<{ reply_token: string }>(
        "UPDATE hd_tickets SET reply_token = COALESCE(reply_token, $2) WHERE id = $1 RETURNING reply_token",
        [ticketId, newReplyToken()]
      );
      return row?.reply_token ?? null;
    } catch (e) {
      // A unique clash on the token (vanishingly rare): try another.
      if (i === 2) throw e;
    }
  }
  return null;
}

/** "[#1047 ref:k7q2xz9m4pqa1b2c]", a step's "[#1047-4 ref:…]": the subject's thread reference. Only the token finds the ticket (inbound-parse). */
export function threadRef(t: RefTicket, token: string): string {
  return `[${ticketRef(t)} ref:${token}]`;
}

/**
 * The plus-addressed reply address for a ticket: help@x.com becomes
 * help+hd-<token>@x.com. An address that already has a plus tag keeps its
 * local part before the tag. Null when there is no usable address.
 */
export function replyToAddress(inboundAddress: string, token: string): string | null {
  const m = inboundAddress.trim().toLowerCase().match(/^([^\s@+]+)(?:\+[^\s@]*)?@([^\s@]+\.[^\s@]+)$/);
  if (!m) return null;
  return `${m[1]}+hd-${token}@${m[2]}`;
}

function domainOf(address: string): string {
  const m = address.match(/@([A-Za-z0-9.-]+)/);
  return m ? m[1].toLowerCase() : "compassdocs.local";
}

/** The Message-ID of one outbound mail of a ticket, and the root every mail references. */
export function threadMessageIds(token: string, fromAddress: string): { messageId: string; root: string } {
  const domain = domainOf(fromAddress);
  return {
    messageId: `<hd.${token}.${randomBytes(6).toString("hex")}@${domain}>`,
    root: `<hd.${token}.root@${domain}>`,
  };
}

/**
 * The template of the internal-note notice (agent S3): it goes to agents
 * only, so it carries no Reply-To and no subject reference (a reply-all
 * must not land on the public thread), and its own Message-ID shape.
 */
export const HD_NOTE_NOTICE_TEMPLATE = "hd_internal_note";

/**
 * Agent-only notices that go out like the internal-note notice: no Reply-To,
 * no subject reference, a note-notice Message-ID, so an agent's reply to one
 * becomes an internal note and never a public reply to the requester.
 * 1.19.4 (area C6, lib/helpdesk/share): hd_shared, which carries one
 * agent's private message to another.
 */
// 1.20.6 (lib/helpdesk/desk-calendar-reminders): hd_event_reminder, a reminder to the agents who set an event up.
export const HD_AGENT_ONLY_TEMPLATES: ReadonlySet<string> = new Set([HD_NOTE_NOTICE_TEMPLATE, "hd_shared", "hd_event_reminder"]);

/** The Message-ID of an internal-note notice: <hd-note-<token>-<random>@domain>. */
export function noteNoticeMessageId(token: string, fromAddress: string): string {
  return `<hd-note-${token}-${randomBytes(6).toString("hex")}@${domainOf(fromAddress)}>`;
}

/** Whether a Message-ID (with or without angle brackets) is one of our internal-note notices. */
export function isNoteNoticeMessageId(id: string): boolean {
  return /^<?hd-note-/i.test(id.trim());
}

// --- Origin ----------------------------------------------------------------------

/**
 * Before 1.20.27 routes handed their request's origin here and it was
 * remembered for later mail. Nothing is remembered any more (security
 * review app M1); kept so an older caller still compiles.
 */
export function rememberOrigin(_origin: string | undefined | null): void {}

/**
 * The links' origin: the workspace's configured address (lib/workspace-origin:
 * the custom domain, else COMPASSDOCS_BASE_URL), else '' (relative links).
 *
 * 1.20.27 (security review app M1): `given` (a route's request origin,
 * from Host / X-Forwarded-Host) is never used and never remembered. Mail
 * that a stranger's request causes ("new ticket" to the agents) must not
 * link to a host that stranger chose.
 */
export async function helpdeskOrigin(_given?: string | null): Promise<string> {
  const { workspaceOrigin } = await import("../workspace-origin");
  return (await workspaceOrigin()) ?? "";
}

/** Where each audience lands. */
export const hdLinks = {
  request: (number: number) => `/help/requests/${number}`,
  ticket: (number: number) => `/desk/tickets/${number}`,
  approvals: () => "/help/approvals",
  requests: () => "/help/requests",
};

// --- Transport -------------------------------------------------------------------

export interface HelpdeskOutgoingMail {
  to: string;
  /** Comma-separated: the people copied on the request (1.19.1, lib/helpdesk/ccs). */
  cc?: string;
  from: string;
  replyTo?: string;
  subject: string;
  text: string;
  html: string;
  messageId?: string;
  references?: string;
  headers: Record<string, string>;
}

export type HelpdeskTransport = (mail: HelpdeskOutgoingMail) => Promise<void>;

/** 1.20.32: what a mail is, for the workspace's Microsoft 365 outbox (lib/mail-outbox): its kind, and the desk message it belongs to. */
type MailMeta = import("../mail-outbox").OutboxMeta;

let testTransport: HelpdeskTransport | null = null;

/** Tests: capture mail instead of sending it (null restores SMTP). */
export function setHelpdeskTransportForTests(t: HelpdeskTransport | null): void {
  testTransport = t;
}

/**
 * The workspace's transport for helpdesk mail (1.20.31: by the method chosen
 * under Settings → Notifications → Email, lib/mailer workspaceTransport:
 * SMTP, or Microsoft 365 as the one sending mailbox).
 *
 * Through Microsoft 365 the desk never sends From any address but the
 * sending mailbox: Exchange often accepts a From the mailbox may not send as
 * (202) and bounces it later (5.7.60), so a customer's reply would be
 * recorded as sent and never arrive, with no refusal to fall back on. So a
 * help address's send-from address is not used then (`m365only`): the mail
 * leaves From the sending mailbox under the help address's name, Reply-To
 * the help address (with the ticket's token), and answers still come back.
 * A true From is the desk's own Microsoft 365 mailbox connection (1.20.7,
 * lib/helpdesk/m365/send), which is tried first as before.
 */
type Transport = {
  /** Queued in the outbox with `meta` (1.25.0: by SMTP too). The tests' own transport: sent now. */
  send: (mail: HelpdeskOutgoingMail, meta?: MailMeta) => Promise<void>;
  /** Sent now whatever the method (the settings page's test mails). */
  sendNow: HelpdeskTransport;
  from: string;
  m365only?: boolean;
};

async function smtpTransport(): Promise<Transport | null> {
  if (testTransport) {
    const from = (await workspaceFrom().catch(() => "")) || (await getSmtpConfig()).from;
    const t = testTransport;
    return { send: (m) => t(m), sendNow: t, from: from || "helpdesk@example.test", m365only: (await getMailMethod().catch(() => "smtp")) !== "smtp" };
  }
  const t = await workspaceTransport();
  if (!t) return null;
  // 1.21.5: Azure Communication Services sends from one MailFrom address too, so the same holds.
  return { from: t.from, send: (m, meta) => t.send(m, meta), sendNow: (m) => t.sendNow(m), m365only: t.method !== "smtp" };
}

/** Whether helpdesk mail can go out at all (the chosen mail method set up, or a test transport). */
export async function helpdeskMailReady(): Promise<boolean> {
  if (testTransport) return true;
  return mailConfigured();
}

/** A From with the helpdesk's display name over the configured address. */
function fromWithName(configured: string, name: string): string {
  const addr = configured.match(/<([^>]+)>/)?.[1] ?? configured.trim();
  const clean = name.replace(/["\r\n<>]/g, "").trim();
  return clean ? `"${clean}" <${addr}>` : configured;
}

/** The bare address of a configured From ("Name <a@b>" or "a@b"), lower-cased. */
function bareAddress(configured: string): string {
  return (configured.match(/<([^>]+)>/)?.[1] ?? configured).trim().toLowerCase();
}

/** What a mail provider said when it refused a mail, in one line. */
const providerError = smtpErrorLine;

/** 1.20.5; 1.25.0: lives in lib/mail-smtp-errors, shared with the outbox's SMTP sends. */
export { isSenderRejection };

/**
 * Hand one mail to the transport From the send-from address its mailbox
 * picked (1.20.5; `mail.from` is the workspace address under the same
 * name). A permanent refusal of that address (isSenderRejection) sends the
 * same mail from the workspace address and records the refusal on the
 * send-from address; a refusal of that too fails, as any failed send does.
 * Any other failure fails as it is, with no second send: the first one may
 * have gone through, and the address is not to blame.
 *
 * 1.25.0: the mail is queued in the outbox and the outbox's worker does the
 * above (alt_from, send_address_id); only the tests' own transport still
 * sends here, on the spot. A help address that sends through the desk's
 * Microsoft 365 connection is queued as a desk row instead (queueForDesk).
 */
async function sendAsMailbox(
  transport: Transport,
  mail: HelpdeskOutgoingMail,
  who: { name: string; address: string; sendFrom: boolean; sendAddressId?: number; fromAddress?: string; sendFromFailing?: boolean; mailboxId?: number | null; m365?: boolean },
  meta: MailMeta = {}
): Promise<void> {
  // 1.20.7: a help address on a connected Microsoft 365 mailbox may send its tickets' mail through Microsoft Graph
  // (never an agent's own notice, never when a send-from address is picked). 1.25.0: through the outbox, no fallback.
  if (who.m365 && who.mailboxId && !who.sendFrom && (await (await import("./m365/state")).m365State()).sendVia.has(who.mailboxId)) {
    await queueForDesk(mail, { ...who, mailboxId: who.mailboxId }, meta);
    return;
  }
  // The stored address went through cleanMailboxAddress when it was saved; it is checked again before it becomes a header.
  // Through Microsoft 365, never From a send-from address (see smtpTransport).
  const picked = who.sendFrom && who.sendAddressId && !transport.m365only ? cleanMailboxAddress(who.fromAddress) : null;
  const own = picked && picked !== bareAddress(transport.from) ? fromWithName(picked, who.name) : null;
  if (!own) {
    await transport.send(mail, meta);
    return;
  }
  if (!testTransport) {
    // The worker tries the send-from address, then the workspace address under the same name (lib/mail-outbox deliverSmtp).
    await transport.send({ ...mail, from: own }, { ...meta, sendAddressId: who.sendAddressId, altFrom: mail.from });
    return;
  }
  try {
    await transport.send({ ...mail, from: own });
  } catch (e) {
    if (!isSenderRejection(e)) throw e;
    await transport.send(mail);
    await (await import("./send-addresses")).recordSendAddressFailure(who.sendAddressId!, providerError(e), who.address).catch(() => {});
    return;
  }
  if (who.sendFromFailing) await (await import("./send-addresses")).clearSendAddressFailure(who.sendAddressId!).catch(() => {});
}

/**
 * 1.25.0: one mail for a help address that sends through the desk's
 * Microsoft 365 connection, queued as a "desk" row: From the help address
 * under its name, posted to Graph as its mailbox by the outbox's worker,
 * which holds it (never sends it another way) when Microsoft refuses,
 * unless the address allows SMTP then.
 */
async function queueForDesk(mail: HelpdeskOutgoingMail, who: { name: string; address: string; mailboxId: number }, meta: MailMeta): Promise<void> {
  const from = cleanMailboxAddress(who.address);
  if (!from) throw new Error("The help address can't be used as a From.");
  const { buildMime } = await import("./m365/send");
  const mime = await buildMime({ ...mail, from: fromWithName(from, who.name) });
  const box = await hqOne<{ m365_smtp_fallback: boolean }>("SELECT m365_smtp_fallback FROM hd_mailboxes WHERE id = $1", [who.mailboxId]);
  const { enqueueMime } = await import("../mail-outbox");
  await enqueueMime(mime, { recipients: [mail.to, ...(mail.cc ? [mail.cc] : [])], subject: mail.subject }, { ...meta, route: "desk", hdMailboxId: who.mailboxId, smtpFallback: box?.m365_smtp_fallback === true });
}

const escHtml = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** One test mail, no fallback: the provider's refusal is the answer, in its own words. */
async function sendTestMail(
  transport: Transport,
  m: { to: string; from: string; shown: string; replyTo?: string; subject: string; line: string }
): Promise<{ ok: boolean; from: string; error?: string; senderRejected?: boolean }> {
  try {
    await transport.sendNow({
      to: m.to,
      from: m.from,
      ...(m.replyTo ? { replyTo: m.replyTo } : {}),
      subject: m.subject,
      text: `${m.line}\n\nIf it reached you, the address is set up. Nothing was added to the desk.`,
      html: `<p>${escHtml(m.line)}</p><p>If it reached you, the address is set up. Nothing was added to the desk.</p>`,
      headers: { "Auto-Submitted": "auto-generated", "X-CompassDocs-Helpdesk": "1" },
    });
    return { ok: true, from: m.shown };
  } catch (e) {
    return { ok: false, from: m.shown, error: providerError(e), senderRejected: isSenderRejection(e) };
  }
}

const NO_MAIL = "Outgoing mail isn't set up yet. Set it up in Settings, Notifications, Email first.";
const M365_NO_SEND_FROM = (mailbox: string) =>
  `Email goes out through Microsoft 365, so replies are sent from ${mailbox} under the help address's name and send-from addresses are not used. For replies that leave as the help address itself, connect its mailbox under Microsoft 365 on this page.`;

/**
 * The Email settings page's "Send test" for one help address: a short mail
 * to `to` exactly as a reply would leave (From the send-from address it
 * picked, else the workspace address; under the name a reply carries;
 * Reply-To the help address). No fallback here: the provider's refusal is
 * the answer, in its own words. `senderRejected` says the failure was a
 * refusal of the From address (isSenderRejection), the only kind that is
 * kept on the send-from address.
 */
export async function sendMailboxTestMail(
  box: { id: number; address: string; name: string; send_address?: string | null; send_address_name?: string | null },
  to: string
): Promise<{ ok: boolean; from: string; error?: string; senderRejected?: boolean }> {
  const transport = await smtpTransport().catch(() => null);
  if (!transport) return { ok: false, from: "", error: NO_MAIL };
  const picked = transport.m365only ? null : cleanMailboxAddress(box.send_address);
  const name = effectiveFromName(box.name, picked ? box.send_address_name : null);
  const shown = picked ?? bareAddress(transport.from);
  const line =
    picked === box.address
      ? `This test was sent from ${box.address}. Replies about tickets on this address go out the same way.`
      : `This test was sent from ${shown} under the name "${name}". Replies about tickets on ${box.address} go out the same way, and answers come back to ${box.address}.`;
  return sendTestMail(transport, { to, from: fromWithName(picked ?? transport.from, name), shown, replyTo: box.address, subject: `Test from ${box.address}`, line });
}

/**
 * 1.20.5: "Send a test" for one send-from address: a short mail to `to`
 * From that address, under its own name (`fallbackName`, the name of a help
 * address that sends from it, when it has none). It tells whether the mail
 * provider allows the address. No Reply-To, no fallback.
 */
export async function sendSendAddressTestMail(
  sender: { address: string; name: string },
  to: string,
  fallbackName = ""
): Promise<{ ok: boolean; from: string; error?: string; senderRejected?: boolean }> {
  const transport = await smtpTransport().catch(() => null);
  if (!transport) return { ok: false, from: "", error: NO_MAIL };
  const address = cleanMailboxAddress(sender.address);
  if (!address) return { ok: false, from: "", error: "That is not an email address." };
  if (transport.m365only && address !== bareAddress(transport.from)) {
    // Nothing is sent and nothing is recorded on the address: it is not refused, it is not used.
    return { ok: false, from: address, error: M365_NO_SEND_FROM(bareAddress(transport.from)) };
  }
  const name = cleanMailboxName(sender.name) || cleanMailboxName(fallbackName);
  const line = `This test was sent from ${address} through your workspace mail server. Your mail provider accepted the address, so help addresses can send replies from it.`;
  return sendTestMail(transport, { to, from: name ? fromWithName(address, name) : address, shown: address, subject: `Test from ${address}`, line });
}

// --- Sending ---------------------------------------------------------------------

export interface HelpdeskThread {
  ticketId: number;
  number: number;
  /** 1.41.0: a step's number ("1003-4"), which the subject names. */
  step_ref?: string;
  /** The ticket's team: its mail renders with scope "hd_team:<id>" (a team's own header and signature, agent G). */
  teamId?: number | null;
  /** 1.20.32: the agent's public reply this mail carries: its email's fate shows on that message (lib/mail-outbox). */
  messageId?: number | null;
}

/** 1.20.32: the outbox kind of a desk mail: replies to requesters and sign-in links are urgent, report digests bulk. */
export function helpdeskMailKind(templateKey: string, toRequester: boolean): string {
  if (templateKey === "hd_portal_link") return "sign_in_link";
  if (templateKey === "hd_report_digest") return "helpdesk_report";
  if (toRequester && (templateKey === "hd_reply" || templateKey === "hd_request_received")) return "helpdesk_reply";
  return "helpdesk_notice";
}

/** Sends under way (most are started after a commit and not awaited by their caller). */
const inFlight = new Set<Promise<boolean>>();

/**
 * Tests: resolves once every send already under way has finished, its
 * writes back to the send-from address or Microsoft 365 link included
 * (test/support/mail-lock waits for this before another file may change
 * the workspace's mail configuration).
 */
export async function helpdeskMailSettledForTests(): Promise<void> {
  while (inFlight.size) await Promise.allSettled([...inFlight]);
}

/**
 * Render one hd_* template and send it to one address, threaded on the
 * ticket when `thread` is given. `opts.cc` puts the people copied on the
 * request on Cc (public replies only; never an internal-note notice).
 * Answers whether it was handed to SMTP; never throws (a failure is logged).
 */
export function sendHelpdeskTemplate(
  to: string,
  templateKey: string,
  vars: Record<string, string>,
  thread?: HelpdeskThread | null,
  origin?: string,
  opts: { cc?: string[]; /** "agent": an agent's own notice, which keeps the workspace address and the default mailbox's name (1.20.2). */ audience?: "requester" | "agent" } = {}
): Promise<boolean> {
  const sending = sendTemplateNow(to, templateKey, vars, thread, origin, opts);
  inFlight.add(sending);
  const done = () => void inFlight.delete(sending);
  sending.then(done, done);
  return sending;
}

async function sendTemplateNow(
  to: string,
  templateKey: string,
  vars: Record<string, string>,
  thread: HelpdeskThread | null | undefined,
  origin: string | undefined,
  opts: { cc?: string[]; audience?: "requester" | "agent" }
): Promise<boolean> {
  const address = to.trim();
  if (!address || !/^[^\s@<>]+@[^\s@<>]+$/.test(address)) return false;
  // 1.19.4 (C7): nothing is sent about a ticket in the recycle bin.
  if (thread && (await (await import("./recycle-bin-guard")).ticketIsBinned({ id: thread.ticketId }))) return false;
  try {
    let transport = await smtpTransport();
    // 1.25.0: a help address that sends through the desk's own Microsoft 365 needs no workspace email to reply (below).
    if (!transport && !(thread && opts.audience !== "agent" && !HD_AGENT_ONLY_TEMPLATES.has(templateKey))) return false;
    const base = await helpdeskOrigin(origin);
    let token: string | null = null;
    const note = HD_AGENT_ONLY_TEMPLATES.has(templateKey);
    const v: Record<string, string> = { ...vars };
    if (thread) {
      token = await ensureReplyToken(thread.ticketId);
      if (token && !note && !("thread_ref" in v)) v.thread_ref = threadRef({ number: thread.number, step_ref: thread.step_ref }, token);
    }
    if (note) v.thread_ref = "";
    v.thread_ref ??= "";
    // 1.20.2: whose name and address the mail carries. The ticket's mailbox
    // for the requester and the people copied; the default for the rest.
    const who = await (await import("./mailboxes")).outboundIdentity(thread && !note && opts.audience !== "agent" ? thread.ticketId : null);
    if (!transport) {
      // Nothing set up under Settings → Email: only a help address on the desk's Microsoft 365 can still answer.
      const desk = who.mailboxId && !who.sendFrom && (await (await import("./m365/state")).m365State()).sendVia.has(who.mailboxId);
      const own = cleanMailboxAddress(who.address);
      if (!desk || !own) return false;
      transport = { from: own, send: async () => Promise.reject(new Error(NO_MAIL)), sendNow: async () => Promise.reject(new Error(NO_MAIL)) };
    }
    // Links in vars are paths; the mail needs them absolute.
    for (const k of Object.keys(v)) if (/_url$/.test(k) && v[k].startsWith("/")) v[k] = `${base}${v[k]}`;
    const cc = note
      ? []
      : [...new Set((opts.cc ?? []).map((a) => a.trim().toLowerCase()))].filter((a) => a !== address.toLowerCase() && /^[^\s@<>,;"]+@[^\s@<>,;"]+$/.test(a));
    // The team's own template variant (lib/email-parts), and the recipient:
    // a workspace user's name fills {{recipient_name}}; an outside address
    // gets no "Manage your notifications" link (agent H2). A mail with people
    // on Cc is everyone's copy: no one's name in the greeting and no
    // manage link (1.19.1).
    const scope = thread?.teamId ? `hd_team:${thread.teamId}` : null;
    const rendered = cc.length
      ? await renderEmail(templateKey, v, base, { scope, manageLink: false })
      : await renderEmail(templateKey, v, base, { scope, recipientEmail: address });
    let subject = rendered.subject.replace(/[\r\n]+/g, " ").replace(/\s{2,}/g, " ").trim();
    if (thread && token && !note && !subject.includes(`ref:${token}`)) subject = `${subject} ${threadRef({ number: thread.number, step_ref: thread.step_ref }, token)}`;
    const mail: HelpdeskOutgoingMail = {
      to: address,
      from: fromWithName(transport.from, who.name),
      subject: subject.slice(0, 400),
      text: rendered.text,
      html: rendered.html,
      // Our own mail must never open a ticket when it bounces back in.
      headers: { "Auto-Submitted": "auto-generated", "X-CompassDocs-Helpdesk": "1" },
    };
    if (cc.length) mail.cc = cc.slice(0, 50).join(", ");
    // 1.25.0 (D10): one domain for the thread's ids whatever the mail goes through, fixed the first time.
    const idsFrom = `x@${await mailThreadDomain(transport.from)}`;
    const help = cleanMailboxAddress(who.address);
    if (thread && token && note) {
      // An internal-note notice: grouped under the ticket's root, but an id
      // of its own and no plus token, so a reply to it is recognised and kept
      // internal (lib/helpdesk/inbound). 1.25.0: Reply-To the help address
      // itself, so an answer reaches the desk and never the relay's mailbox.
      const root = threadMessageIds(token, idsFrom).root;
      mail.messageId = noteNoticeMessageId(token, idsFrom);
      mail.references = root;
      mail.headers["In-Reply-To"] = root;
    } else if (thread && token) {
      const ids = threadMessageIds(token, idsFrom);
      mail.messageId = ids.messageId;
      mail.references = ids.root;
      mail.headers["In-Reply-To"] = ids.root;
      // 1.20.7: a help address read through Microsoft 365 takes replies with the inbound webhook off too.
      // 1.25.0 (D7): every ticket mail names the help address and the ticket, whatever is set up: it is where answers belong.
      const reply = help ? replyToAddress(help, token) : null;
      if (reply) mail.replyTo = reply;
    }
    // A private note from one agent to another (hd_shared) is answered to that agent: a reply must not land in the desk.
    if (templateKey === "hd_shared" && /^\d+$/.test(v.sharer_id ?? "")) {
      const sharer = await hqOne<{ email: string }>("SELECT email FROM users WHERE id = $1 AND status = 'active'", [Number(v.sharer_id)]);
      if (sharer?.email && /^[^\s@<>,;"]+@[^\s@<>,;"]+$/.test(sharer.email)) mail.replyTo = sharer.email;
    }
    if (!mail.replyTo) mail.replyTo = help || (await workspaceReplyTo()) || undefined;
    const toRequester = !note && opts.audience !== "agent";
    const meta: MailMeta = {
      kind: helpdeskMailKind(templateKey, toRequester),
      ref: thread?.messageId && toRequester ? { type: "hd_message", id: thread.messageId } : null,
      ticketId: thread?.ticketId ?? null,
      hdMailboxId: who.mailboxId ?? null,
      // 1.25.0 (D7): by SMTP, bounces go to the bounce address or this help address, never to the relay's mailbox.
      envelopeFrom: await envelopeSenderFor(help),
    };
    await sendAsMailbox(transport, mail, { ...who, m365: Boolean(thread && !note && opts.audience !== "agent") }, meta);
    return true;
  } catch (e) {
    logEvent("error", "helpdesk.email_failed", { template: templateKey, error: e instanceof Error ? e.message : String(e) });
    return false;
  }
}

interface TicketVarsRow {
  id: number;
  number: number;
  step_ref: string;
  team_id: number | null;
  subject: string;
  requester_id: number | null;
  requester_name: string;
  priority: HdPriority;
  team_name: string | null;
  assignee_name: string | null;
}

/** The ticket tags every hd_* template shares, for a ticket number. */
export async function ticketTemplateVars(
  number: number,
  audience: "requester" | "agent"
): Promise<{ thread: HelpdeskThread; vars: Record<string, string>; requesterId: number | null } | null> {
  const t = await hqOne<TicketVarsRow>(
    `SELECT t.id, t.number, t.step_ref, t.team_id, t.subject, t.requester_id, t.requester_name, t.priority,
            tm.name AS team_name, u.name AS assignee_name
       FROM hd_tickets t
       LEFT JOIN hd_teams tm ON tm.id = t.team_id
       LEFT JOIN users u ON u.id = t.assignee_id
      WHERE t.number = $1`,
    [number]
  );
  if (!t) return null;
  return {
    thread: { ticketId: t.id, number: t.number, step_ref: t.step_ref, teamId: t.team_id },
    requesterId: t.requester_id,
    vars: {
      ticket_number: ticketRefText(t),
      subject: t.subject,
      requester_name: t.requester_name || "Someone",
      team_name: t.team_name || "The helpdesk",
      priority_label: HD_PRIORITY_LABEL[t.priority] ?? t.priority,
      agent_name: t.assignee_name || "The helpdesk",
      ticket_url: audience === "requester" ? hdLinks.request(t.number) : hdLinks.ticket(t.number),
    },
  };
}

/**
 * Send one hd_* template to a workspace user (agent F's notification
 * preferences call this for the email channel; they have already decided
 * the person wants it). `vars.ticket_number` threads the mail on that
 * ticket and fills the ticket tags the caller left out (subject, team,
 * priority, the link for that audience). Answers whether it went out.
 */
export async function sendHelpdeskEmail(
  userId: number,
  templateKey: string,
  vars: Record<string, string>,
  origin?: string
): Promise<boolean> {
  const user = await getUserById(userId).catch(() => null);
  if (!user || user.status !== "active" || !user.email) return false;
  const number = Number(vars.ticket_number);
  let thread: HelpdeskThread | null = null;
  let merged = { ...vars };
  let forRequester = false;
  if (Number.isInteger(number) && number > 0) {
    const base = await ticketTemplateVars(number, "agent");
    if (base) {
      thread = base.thread;
      // The requester of this ticket follows it in Get help; anyone else in the desk.
      forRequester = base.requesterId === userId && templateKey !== "hd_assigned" && templateKey !== "hd_sla_warning" && templateKey !== "hd_sla_breach" && templateKey !== "hd_event_reminder";
      const links: Record<string, string> = forRequester ? { ticket_url: hdLinks.request(number) } : {};
      merged = { ...base.vars, ...links, ...vars };
    }
  }
  // The requester's copy goes out under the ticket's mailbox; an agent's notice is unchanged (1.20.2).
  return sendHelpdeskTemplate(user.email, templateKey, merged, thread, origin, { audience: forRequester ? "requester" : "agent" });
}

/** Active users' addresses by id (one query). */
export async function userEmails(ids: number[]): Promise<Map<number, { email: string; name: string }>> {
  const map = new Map<number, { email: string; name: string }>();
  if (!ids.length) return map;
  const rows = await hq<{ id: number; email: string; name: string; username: string }>(
    "SELECT id, email, name, username FROM users WHERE id = ANY($1) AND status = 'active'",
    [ids]
  );
  for (const r of rows) map.set(r.id, { email: r.email, name: r.name || r.username });
  return map;
}
