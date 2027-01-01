// 1.20.32: the outbox for the workspace's email through Microsoft 365.
// Every message the workspace sends through Microsoft 365 (lib/mailer
// sendMail and workspaceTransport: notifications, digests, reminders,
// helpdesk mail, sign-in links) is queued here first and sent by a paced
// worker, so none is dropped because Microsoft asked to slow down. SMTP
// sends as before, on the spot. The pure half (limits, priorities, the
// pacing arithmetic, how a refusal is read) is lib/mail-outbox-shared.
//
//   queue     enqueueOutgoing builds the message to MIME at once (with the
//             same buildMime as a direct send, so attachment files may be
//             deleted afterwards), refuses one over the size limit at once,
//             and stores it SEALED with the master key (lib/secretbox, as
//             the Microsoft 365 client secret is: a message can hold a
//             sign-in link) before anything is tried. Then the worker is
//             kicked: with room in the budget it goes out within seconds.
//   claim     one transaction: the control row (mail_outbox_control) FOR
//             UPDATE, so every claimer in every instance takes its turn;
//             the next queued row by priority then age, FOR UPDATE SKIP
//             LOCKED; the budget (mail_send_ledger: sends in the last 60
//             seconds, the last one, recipients in the last 24 hours) and
//             the pause; a ledger row for the send; the row marked sending.
//             Newsletters (lib/newsletter-delivery) draw from the same
//             budget through takeMailSlot and give way to urgent and
//             ordinary mail, so the combined rate stays under the limit.
//   send      a sign-in first (no answer there: nothing left, try again
//             shortly), then posted_at is stamped and the MIME is posted
//             once. Sent: the body is wiped, the metadata kept 30 days.
//   429/503   the row stays queued with next_attempt_at from Retry-After
//             (at least a minute) and the whole outbox pauses until then:
//             the limit is the mailbox's, not the message's.
//   no answer after the post: Graph's sendMail is not idempotent, so the
//             row becomes `uncertain` and is never sent again by itself. If
//             the app may read the mailbox's Sent Items (it normally may
//             not: a 403 is "unknown"), the tick looks for its Message-ID
//             and settles it. Otherwise an admin chooses Retry or Discard.
//   refusals  one that repeats for everyone (the app may not sign in or
//             send, the mailbox is missing, the settings are incomplete)
//             pauses the outbox with the reason (rows stay queued; tried
//             again after 10 minutes, or at once when the settings are
//             saved); one that is this message's (too large, a bad
//             recipient) fails the row with Microsoft's reason in a
//             sentence (lib/mail-m365-errors). 500 and 502 are tried a few
//             times, then fail.
//   reclaim   a row left `sending` by an instance that died: back to queued
//             when it was never posted, else `uncertain`.
//   notices   workspace admins get one bell notice per pause (per reason,
//             at most daily) and one per burst of failures (at most
//             hourly); System diagnostics shows the outbox.
//   switch    after switching to SMTP the rows still queued go out by SMTP
//             (the From swapped for the SMTP From), unpaced; the switch
//             says how many first, and they can be discarded before.
//
// The worker runs in every instance (instrumentation, every minute, and on
// each enqueue); nothing it logs holds a message or a secret. Server-only.
//
// 1.21.5: Azure Communication Services (lib/mail-acs, chosen by the operator
// with COMPASSDOCS_MAIL_TRANSPORT=acs) goes through the same queue, budget,
// pauses, notices and admin actions, with these differences:
//
//   limits    the configured share of ACS's quota (lib/mail-outbox-shared
//             acsPace): per minute AND per hour, at most 50 recipients and
//             10 MB a message, no daily recipient cap.
//   send      the stored MIME is read back into ACS's JSON (lib/mail-acs-mime)
//             at send time, From the platform's sender; a sign-in first (as
//             for Microsoft 365), then posted_at and our own Operation-Id are
//             stamped, then one POST.
//   accepted  ACS answers 202: the row becomes `accepted` (handed over, the
//             result not known yet) and its operation is looked up later
//             (checkAcceptedAcs: the minute tick and each drain, at most 20 a
//             run, first after ACS's Retry-After or 5 to 60 seconds, then
//             backing off). Succeeded: `sent`. Failed or Canceled: `failed`
//             with ACS's reason. Still running after two hours: `uncertain`.
//             ACS also limits status lookups (60 a minute, 200 an hour per
//             subscription): one lookup per message is the usual case.
//   no answer after the post: `uncertain`, and since the Operation-Id is
//             ours, settleUncertain looks it up (three tries): found, it is
//             settled as above; never found, an admin decides.
//   429       as Microsoft's: everything waits, nothing is failed.

import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { hostname } from "node:os";
import type { PoolClient } from "pg";
import addressparser from "nodemailer/lib/addressparser";
import { pool } from "./db";
import { audit, type AuditActor } from "./audit";
import { openSecret, sealSecret } from "./secretbox";
import { getM365SendConfig, getMailMethod } from "./mail-config";
import { MailSendError, MailTooLargeError, assertSendable, buildMime, findInSentItems, postMimeM365, signInForSend, type OutgoingMail } from "./mail-m365";
import { MAIL_M365_MAX_MIME, MAIL_NOT_SET_UP, bareAddress, cleanFromName, pacedMethod, type MailMethod } from "./mail-m365-shared";
import { ACS_DEFAULT_PER_HOUR, ACS_DEFAULT_PER_MINUTE, MAIL_ACS_MAX_BYTES, MAIL_ACS_MAX_RECIPIENTS, acsConfig, acsSelected } from "./mail-acs-config";
import { decodeWords } from "./mail-acs-mime";
import { isCloud } from "./cloud";
import { countMail } from "./telemetry-hooks";
import type { M365SendConfig } from "./mail-config";
import {
  ACS_NO_RESULT_REASON,
  ACS_UNCERTAIN_REASON,
  DEFAULT_PACE,
  MAIL_DAILY_RECIPIENT_LIMIT,
  acsPace,
  MAIL_MAX_RECIPIENTS,
  MAIL_REFUSAL_ATTEMPTS,
  MAIL_OUTBOX_CLAIM_MS,
  MAIL_OUTBOX_KEEP_DAYS,
  MAIL_RATE_PAUSE_MIN_MS,
  MAIL_REFUSAL_PAUSE_MS,
  MAIL_TRANSIENT_ATTEMPTS,
  PRIORITY,
  UNCERTAIN_REASON,
  UNREADABLE_BODY,
  classifySendError,
  dailyWaitMs,
  mailPriority,
  paceDecision,
  tooManyRecipients,
  transientBackoffMs,
  type MailPriority,
  type OutboxBounce,
  type OutboxList,
  type OutboxListQuery,
  type OutboxListRow,
  type OutboxStatus,
  type OutboxWaiting,
  type OutboxProblem,
  type OutboxView,
  type PaceDecision,
  type PaceLimits,
} from "./mail-outbox-shared";
import { parseTypedRef, ticketRef } from "./helpdesk/ticket-ref";

export interface OutboxMeta {
  /** What the message is ("password_reset", "helpdesk_reply", "digest"…): its priority and its label in the admin's list. */
  kind?: string;
  /** Overrides the kind's priority. */
  priority?: MailPriority;
  /** What it belongs to, so its owner can show where it stands (a desk message: { type: "hd_message", id }). */
  ref?: { type: string; id: number } | null;
  /** 1.25.0: "workspace" (the default): the way chosen under Settings → Email; "desk": the desk's Microsoft 365 connection as the help mailbox. */
  route?: OutboxRoute;
  /** 1.25.0: what it is queued for (default: the workspace's method now; "graph" for the desk route). */
  transport?: OutboxTransport;
  /** 1.25.0: the SMTP envelope sender (lib/mail-config envelopeSenderFor; '' = the From's). */
  envelopeFrom?: string;
  /** 1.25.0: the desk ticket and help address it is about. */
  ticketId?: number | null;
  hdMailboxId?: number | null;
  /** 1.25.0: a desk row whose help address says "If Microsoft 365 fails, send by SMTP". */
  smtpFallback?: boolean;
  /** 1.25.0: From a send-from address: its id, and the From to use when the provider refuses it. */
  sendAddressId?: number | null;
  altFrom?: string;
  /** 1.25.0: kept as a FAILED row with this reason instead of being sent (the caller knows it can't go). */
  failWith?: string;
}

export type OutboxRoute = "workspace" | "desk";
export type OutboxTransport = MailMethod | "graph";

const INSTANCE = `${hostname().slice(0, 40)}:${process.pid}:${randomBytes(3).toString("hex")}`;

// --- Test seams ------------------------------------------------------------------------------

interface TestHooks {
  /** false: enqueue does not start the worker, and no timer is set (a test drains by hand). */
  autoDrain?: boolean;
  limits?: Partial<PaceLimits>;
  /** Replace the POST to Microsoft (the fake Microsoft is used when this is unset). */
  post?: (mime: Buffer, cfg: M365SendConfig) => Promise<void>;
  /** Called after the sign-in and before the claim is stamped as posting (a test takes the claim away here). */
  beforePost?: (id: number) => Promise<void>;
  /** Replace the SMTP send (1.25.0: of every row going by SMTP). */
  smtp?: (raw: Buffer, envelope: { from: string; to: string[] }) => Promise<void>;
}
let hooks: TestHooks = {};
/** Tests: hooks for the worker (null restores everything). */
export function setOutboxForTests(h: TestHooks | null): void {
  hooks = h ?? {};
}
/** The method whose limits apply when none is named: ACS while the operator chose it, else Microsoft 365. */
const currentPaced = (): MailMethod => (acsSelected() ? "acs" : "m365");
function paceFor(method: MailMethod): PaceLimits {
  if (method !== "acs") return DEFAULT_PACE;
  const c = acsConfig();
  return acsPace(c?.perMinute ?? ACS_DEFAULT_PER_MINUTE, c?.perHour ?? ACS_DEFAULT_PER_HOUR);
}
const limits = (method: MailMethod = currentPaced()): PaceLimits => ({ ...paceFor(method), ...(hooks.limits ?? {}) });
/** The service the outbox sends through, as the admins' notices say it. */
const serviceName = (method: MailMethod = currentPaced()) => (method === "acs" ? (isCloud() ? "CompassDocs Cloud's email service" : "Azure Communication Services") : "Microsoft 365");
/**
 * 1.25.0: under the node test runner many test files share one database and
 * every email is in the outbox, so a test process sends only the rows it
 * queued itself (ownRows), and starts no worker by itself unless a test asks
 * for it (`autoDrain: true`): a file's drain never takes another file's mail.
 * Never the case in the app.
 */
const UNDER_TEST = Boolean(process.env.NODE_TEST_CONTEXT);
const ownRows = new Set<number>();
/** Tests: the rows this process queued. */
export function ownOutboxRowsForTests(): number[] {
  return [...ownRows];
}
const autoDrain = () => hooks.autoDrain ?? !UNDER_TEST;

// --- MIME --------------------------------------------------------------------------------------

/** The header block of a message and where its body starts. */
function headerBlock(mime: Buffer): { head: string; rest: Buffer } {
  const at = mime.indexOf("\r\n\r\n");
  if (at < 0) return { head: mime.toString("latin1"), rest: Buffer.alloc(0) };
  return { head: mime.subarray(0, at).toString("latin1"), rest: mime.subarray(at) };
}

/** The header lines grouped with their folded continuations. */
function headerGroups(head: string): string[] {
  const out: string[] = [];
  for (const line of head.split("\r\n")) {
    if (/^[ \t]/.test(line) && out.length) out[out.length - 1] += `\r\n${line}`;
    else out.push(line);
  }
  return out;
}

/** One header's value, unfolded ('' when absent). */
export function mimeHeader(mime: Buffer, name: string): string {
  const want = name.toLowerCase();
  for (const g of headerGroups(headerBlock(mime).head)) {
    const i = g.indexOf(":");
    if (i > 0 && g.slice(0, i).trim().toLowerCase() === want) return g.slice(i + 1).replace(/\r\n[ \t]+/g, " ").trim();
  }
  return "";
}

/** The message with the headers named `names` replaced by `group` (a whole header as nodemailer writes it), where the first stood. */
export function replaceHeader(mime: Buffer, names: string[], group: string): Buffer {
  const { head, rest } = headerBlock(mime);
  const out: string[] = [];
  let placed = false;
  for (const g of headerGroups(head)) {
    const name = g.slice(0, Math.max(0, g.indexOf(":"))).trim().toLowerCase();
    if (names.includes(name)) {
      if (!placed) out.push(group);
      placed = true;
      continue;
    }
    out.push(g);
  }
  if (!placed) out.unshift(group);
  return Buffer.concat([Buffer.from(out.join("\r\n"), "latin1"), rest]);
}

/** The message with its From (and any Sender) replaced by `fromGroup`. */
export const replaceFrom = (mime: Buffer, fromGroup: string): Buffer => replaceHeader(mime, ["from", "sender"], fromGroup);

/** A From or Reply-To header for `value`, encoded as nodemailer encodes one. */
async function headerFor(name: "from" | "reply-to", value: string): Promise<string> {
  const probe = await buildMime({ from: name === "from" ? value : "probe@example.invalid", replyTo: name === "reply-to" ? value : undefined, to: "probe@example.invalid", subject: "", text: "" });
  const g = headerGroups(headerBlock(probe).head).find((x) => x.toLowerCase().startsWith(`${name}:`));
  return g ?? `${name === "from" ? "From" : "Reply-To"}: ${bareAddress(value)}`;
}

/** Bare addresses in a To or Cc value (an array, or one comma-separated string), lower-cased, once each (nodemailer's parser, as the MIME was built with). */
export function addressList(v: string | string[] | undefined | null): string[] {
  const parts = Array.isArray(v) ? v : [String(v ?? "")];
  const out: string[] = [];
  for (const p of parts) {
    for (const a of addressparser(String(p ?? ""), { flatten: true })) {
      const addr = (a.address ?? "").trim().toLowerCase();
      // As lenient as the parser: a quoted local part ("john doe"@x) is an address too.
      if (/^.+@[^@\s<>]+$/.test(addr) && !/[<>\r\n]/.test(addr) && !out.includes(addr)) out.push(addr);
    }
  }
  return out;
}

/**
 * The message From the CURRENT sending mailbox. A message is built with the
 * mailbox of the moment it was queued; if the admin changed the mailbox
 * since, Exchange would refuse the old From (SendAsDenied) for every one of
 * them. So the From's address is swapped for the mailbox's (its name kept),
 * and a Reply-To that was the old mailbox follows it. Anything else (a
 * newsletter sender's Reply-To, a help address's) is left as it is.
 */
export async function fromForMailbox(mime: Buffer, mailbox: string, fromName = ""): Promise<Buffer> {
  const mb = mailbox.trim().toLowerCase();
  if (!mb) return mime;
  const was = addressparser(decodeWords(mimeHeader(mime, "from")), { flatten: true })[0];
  const old = (was?.address ?? "").trim().toLowerCase();
  if (old === mb) return mime;
  const name = cleanFromName(was?.name ?? "") || cleanFromName(fromName);
  let out = replaceHeader(mime, ["from", "sender"], await headerFor("from", name ? `"${name}" <${mailbox}>` : mailbox));
  const rt = addressparser(decodeWords(mimeHeader(out, "reply-to")), { flatten: true });
  if (old && rt.length === 1 && (rt[0].address ?? "").toLowerCase() === old) {
    const rtName = cleanFromName(rt[0].name ?? "");
    out = replaceHeader(out, ["reply-to"], await headerFor("reply-to", rtName ? `"${rtName}" <${mailbox}>` : mailbox));
  }
  return out;
}

// --- Queueing ----------------------------------------------------------------------------------

/**
 * Queue one message built from its parts. Refuses one over the size limit
 * at once (MailTooLargeError), as a direct send would. Answers the row's id.
 */
export async function enqueueOutgoing(m: OutgoingMail, meta: OutboxMeta = {}): Promise<number> {
  const mime = await buildMime(m);
  const raw = [...(Array.isArray(m.to) ? m.to : [m.to]), ...(m.cc ? [m.cc] : [])].filter((x) => String(x ?? "").trim());
  return enqueueMime(mime, { recipients: raw, subject: m.subject }, meta);
}

/** The most recipients one queued message may have: what Graph takes in one send, and never more than the day's cap. */
export const recipientCap = (method: MailMethod = currentPaced()) => Math.min(method === "acs" ? MAIL_ACS_MAX_RECIPIENTS : MAIL_MAX_RECIPIENTS, limits(method).safeCap);

/** 1.25.0: what a message is queued for when the caller does not say: the workspace's method now. */
async function currentTransport(): Promise<OutboxTransport> {
  return acsSelected() ? "acs" : getMailMethod();
}

/**
 * Queue one built message. `recipients` as the caller gave them (bare
 * addresses or "Name <a@b>"). Refused at once: too large for what it goes
 * through, no recipients, more recipients than one send may have.
 * Recipients given but none an address (or `meta.failWith`): kept as a
 * FAILED row with the reason, so the admin sees it in the Outbox (and the
 * desk on its message), not only the log.
 *
 * 1.25.0: every email comes here, by every transport (meta.transport, else
 * the workspace's method now): by SMTP it is sent within seconds, as the
 * worker is kicked at once and SMTP is not paced.
 */
export async function enqueueMime(mime: Buffer, info: { recipients: string[]; subject: string }, meta: OutboxMeta = {}): Promise<number> {
  const route: OutboxRoute = meta.route === "desk" ? "desk" : "workspace";
  const transport: OutboxTransport = route === "desk" ? "graph" : (meta.transport ?? (await currentTransport()));
  // 1.21.5: each service's own limits (ACS: 10 MB and 50 recipients; Microsoft 365: about 2.9 MB and 500). SMTP: the server's own.
  if (transport === "acs" && mime.length > MAIL_ACS_MAX_BYTES) {
    const { acsTooLargeSentence } = await import("./mail-acs");
    throw new MailTooLargeError(mime.length, acsTooLargeSentence(mime.length));
  }
  if (transport === "m365" && mime.length > MAIL_M365_MAX_MIME) throw new MailTooLargeError(mime.length);
  const given = info.recipients.map((r) => String(r ?? "").trim()).filter(Boolean);
  if (!given.length) throw new MailSendError("This email has no recipients.", 400, "no_recipients");
  const rcpt = addressList(given);
  if (transport !== "smtp") {
    const cap = transport === "graph" ? MAIL_MAX_RECIPIENTS : recipientCap(transport);
    if (rcpt.length > cap) throw new MailSendError(tooManyRecipients(rcpt.length, cap, transport === "acs" ? "acs" : "m365"), 400, "too_many_recipients");
  }
  const failWith = rcpt.length === 0 ? NO_USABLE_RECIPIENT : (meta.failWith ?? "");
  const priority = meta.priority ?? mailPriority(meta.kind);
  const shown = (rcpt.length === 0 ? given : rcpt).join(", ").slice(0, 4000);
  const from = addressparser(decodeWords(mimeHeader(mime, "from")), { flatten: true })[0]?.address ?? "";
  const r = await pool().query<{ id: string }>(
    `INSERT INTO mail_outbox (priority, kind, recipient_count, recipients, rcpt, subject, message_id, mime, size, ref_type, ref_id, status, last_error,
                              route, transport, from_addr, envelope_from, ticket_id, hd_mailbox_id, smtp_fallback, send_address_id, alt_from)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22) RETURNING id`,
    [
      priority,
      (meta.kind ?? "").slice(0, 60),
      Math.max(1, rcpt.length),
      shown,
      rcpt,
      info.subject.replace(/[\r\n]+/g, " ").trim().slice(0, 300),
      mimeHeader(mime, "message-id").slice(0, 400),
      sealSecret(mime.toString("base64")),
      mime.length,
      meta.ref?.type ?? null,
      meta.ref?.id ?? null,
      failWith ? "failed" : "queued",
      failWith,
      route,
      transport,
      from.trim().toLowerCase().slice(0, 320),
      (meta.envelopeFrom ?? "").trim().toLowerCase().slice(0, 320),
      meta.ticketId ?? null,
      meta.hdMailboxId ?? null,
      meta.smtpFallback === true,
      meta.sendAddressId ?? null,
      (meta.altFrom ?? "").slice(0, 400),
    ]
  );
  const id = Number(r.rows[0].id);
  if (UNDER_TEST) ownRows.add(id);
  if (failWith) {
    console.error(`[mail-outbox] #${id} failed: ${failWith}`);
    await noticeFailures();
  } else if (autoDrain()) kickOutbox();
  return id;
}

const NO_USABLE_RECIPIENT = "None of this email's recipients is an email address, so it can't be sent. Check the addresses it was sent to.";

// --- The budget ----------------------------------------------------------------------------------

async function controlRow(client: PoolClient): Promise<{ pausedMs: number | null; nowMs: number }> {
  const q = () => client.query<{ paused_ms: number | null }>("SELECT (extract(epoch FROM paused_until) * 1000)::float8 AS paused_ms FROM mail_outbox_control WHERE id = 1 FOR UPDATE");
  let r = await q();
  if (!r.rows[0]) {
    await client.query("INSERT INTO mail_outbox_control (id) VALUES (1) ON CONFLICT (id) DO NOTHING");
    r = await q();
  }
  // The time once the lock is held (a claim may have waited for it), so no send another claimer just made is "in the future".
  const now = (await client.query<{ now_ms: number }>("SELECT (extract(epoch FROM clock_timestamp()) * 1000)::float8 AS now_ms")).rows[0];
  const row = r.rows[0];
  return { pausedMs: row?.paused_ms == null ? null : Number(row.paused_ms), nowMs: Number(now?.now_ms ?? Date.now()) };
}

/**
 * The budget's answer for one more send, inside a claim's transaction (the
 * control row is locked). Wall-clock time (clock_timestamp), not the
 * transaction's start, since a claim may wait for the lock.
 */
async function budget(client: PoolClient, nowMs: number, pausedMs: number | null, recipients: number, priority: MailPriority, lim: PaceLimits = limits()): Promise<PaceDecision> {
  const s = (
    await client.query<{ last_ms: number | null; day: number; minute: number[] | null }>(
      `SELECT (extract(epoch FROM max(at)) * 1000)::float8 AS last_ms,
              COALESCE(sum(recipients), 0)::int AS day,
              array_agg((extract(epoch FROM at) * 1000)::float8 ORDER BY at) FILTER (WHERE at > clock_timestamp() - interval '60 seconds') AS minute
         FROM mail_send_ledger WHERE at > clock_timestamp() - interval '24 hours'`
    )
  ).rows[0];
  // 1.21.5: an hourly limit (ACS) needs the hour's sends too.
  const hour = Number.isFinite(lim.perHour)
    ? (
        // Only the hour's last perHour sends matter (the oldest of them is the one that must age out).
        await client.query<{ at_ms: number }>(
          `SELECT at_ms FROM (SELECT (extract(epoch FROM at) * 1000)::float8 AS at_ms FROM mail_send_ledger
              WHERE at > clock_timestamp() - interval '60 minutes' ORDER BY at DESC LIMIT $1) last ORDER BY at_ms`,
          [Math.min(lim.perHour, 1_000_000)]
        )
      ).rows.map((x) => Number(x.at_ms))
    : undefined;
  const d = paceDecision(
    { nowMs, pausedUntilMs: pausedMs, lastAtMs: s?.last_ms == null ? null : Number(s.last_ms), minute: (s?.minute ?? []).map(Number), dayRecipients: Number(s?.day ?? 0), hour },
    recipients,
    priority,
    lim
  );
  if (d.ok || d.why !== "daily") return d;
  const sends = (
    await client.query<{ at_ms: number; recipients: number }>(
      "SELECT (extract(epoch FROM at) * 1000)::float8 AS at_ms, recipients FROM mail_send_ledger WHERE at > clock_timestamp() - interval '24 hours' ORDER BY at"
    )
  ).rows.map((x) => ({ atMs: Number(x.at_ms), recipients: Number(x.recipients) }));
  return { ok: false, why: "daily", waitMs: dailyWaitMs(sends, nowMs, recipients, priority === PRIORITY.urgent ? lim.urgentCap : lim.safeCap) };
}

async function inTx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    const out = await fn(client);
    await client.query("COMMIT");
    return out;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

const takeLedger = async (client: PoolClient, recipients: number, source: string) =>
  Number((await client.query<{ id: string }>("INSERT INTO mail_send_ledger (at, recipients, source) VALUES (clock_timestamp(), $1, $2) RETURNING id", [recipients, source.slice(0, 40)])).rows[0].id);

/**
 * A send outside the outbox (a newsletter recipient, lib/newsletter-delivery)
 * takes its slot from the same budget: answered ok (and counted, `slotId`)
 * or how long to wait. Bulk mail gives way while urgent or ordinary mail is
 * waiting. A send that then reaches nothing gives its slot back
 * (releaseMailSlot).
 */
export async function takeMailSlot(opts: { recipients?: number; priority?: MailPriority; source: string }): Promise<PaceDecision & { slotId?: number }> {
  const recipients = Math.max(1, opts.recipients ?? 1);
  const priority = opts.priority ?? PRIORITY.bulk;
  const d = await inTx(async (client) => {
    const { pausedMs, nowMs } = await controlRow(client);
    if (priority > PRIORITY.urgent) {
      const ahead = await client.query("SELECT 1 FROM mail_outbox WHERE status = 'queued' AND priority < $1 AND next_attempt_at <= clock_timestamp() LIMIT 1", [priority]);
      if (ahead.rowCount) return { ok: false, why: "gap", waitMs: Math.max(1_000, limits().gapMs) } as PaceDecision;
    }
    const answer = await budget(client, nowMs, pausedMs, recipients, priority);
    if (!answer.ok) return answer;
    return { ...answer, slotId: await takeLedger(client, recipients, opts.source) };
  });
  if (!d.ok && d.why === "gap" && autoDrain()) kickOutbox();
  return d;
}

/** Give back a slot whose send reached nothing (Microsoft refused it, asked to slow down, or never heard it). */
export async function releaseMailSlot(slotId: number | null | undefined): Promise<void> {
  if (slotId) await pool().query("DELETE FROM mail_send_ledger WHERE id = $1", [slotId]);
}

// --- Pause and notices -----------------------------------------------------------------------------

/** Microsoft asked to slow down: everything waits at least a minute (shared with newsletters). */
export async function pauseOutboxForRate(retryAfterMs: number | null | undefined, reason: string): Promise<Date> {
  const ms = Math.max(MAIL_RATE_PAUSE_MIN_MS, Math.min(retryAfterMs ?? MAIL_RATE_PAUSE_MIN_MS, 3_600_000));
  const r = await pool().query<{ until: Date }>(
    `UPDATE mail_outbox_control SET
        pause_kind = CASE WHEN pause_kind = 'refusal' AND paused_until > now() THEN pause_kind ELSE 'rate' END,
        pause_reason = CASE WHEN pause_kind = 'refusal' AND paused_until > now() THEN pause_reason ELSE $2 END,
        rate_until = GREATEST(COALESCE(rate_until, now()), now() + ($1 || ' milliseconds')::interval),
        paused_until = GREATEST(COALESCE(paused_until, now()), now() + ($1 || ' milliseconds')::interval),
        updated_at = now()
      WHERE id = 1 RETURNING paused_until AS until`,
    [String(ms), reason.slice(0, 500)]
  );
  // (A timestamp may come back as text, by lib/db's parsers.)
  return r.rows[0]?.until ? new Date(r.rows[0].until) : new Date(Date.now() + ms);
}

/**
 * A refusal every message would get: pause with the reason (never shorter
 * than a slow-down already running); tell the admins once per reason (at
 * most daily).
 */
export async function pauseOutboxForRefusal(reason: string): Promise<void> {
  const text = reason.replace(/\s+/g, " ").trim().slice(0, 500);
  const r = await pool().query<{ tell: boolean }>(
    `WITH old AS (SELECT noticed_reason, noticed_at FROM mail_outbox_control WHERE id = 1 FOR UPDATE)
     UPDATE mail_outbox_control c SET
        paused_until = GREATEST(COALESCE(c.paused_until, now()), now() + ($2 || ' milliseconds')::interval),
        pause_reason = $1, pause_kind = 'refusal', updated_at = now(),
        noticed_reason = $1,
        noticed_at = CASE WHEN old.noticed_reason <> $1 OR old.noticed_at IS NULL OR old.noticed_at < now() - interval '24 hours' THEN now() ELSE old.noticed_at END
       FROM old WHERE c.id = 1
     RETURNING (old.noticed_reason <> $1 OR old.noticed_at IS NULL OR old.noticed_at < now() - interval '24 hours') AS tell`,
    [text, String(MAIL_REFUSAL_PAUSE_MS)]
  );
  console.error(`[mail-outbox] paused: ${text}`);
  if (r.rows[0]?.tell) await noticeAdmins("Email is paused", `Email through ${serviceName()} is paused: ${text} Messages wait in the outbox and go out once it is fixed.`);
}

const RATE_REASON = "Microsoft 365 asked this mailbox to slow down.";

/** What is left of the pause once a refusal is over: Microsoft's own slow-down, if it still runs. */
const LIFT_REFUSAL = `paused_until = CASE WHEN rate_until > now() THEN rate_until ELSE NULL END,
        pause_kind = CASE WHEN rate_until > now() THEN 'rate' ELSE '' END,
        pause_reason = CASE WHEN rate_until > now() THEN '${RATE_REASON}' ELSE '' END`;

/**
 * Lift the pause and let waiting rows go now. `onlyRefusal` (the settings
 * were saved, a check passed, the admin pressed Try now): only a pause for
 * a refusal is lifted, and Microsoft's own slow-down is kept (lifting it
 * early only earns another 429). Without it (the method changed),
 * everything is lifted.
 */
export async function resumeOutbox(opts: { onlyRefusal?: boolean } = {}): Promise<void> {
  const r = opts.onlyRefusal
    ? await pool().query(`UPDATE mail_outbox_control SET ${LIFT_REFUSAL}, updated_at = now() WHERE id = 1 AND pause_kind = 'refusal'`)
    : await pool().query("UPDATE mail_outbox_control SET paused_until = NULL, rate_until = NULL, pause_reason = '', pause_kind = '', updated_at = now() WHERE id = 1");
  if (opts.onlyRefusal && !r.rowCount) return;
  await pool().query("UPDATE mail_outbox SET next_attempt_at = now(), updated_at = now() WHERE status = 'queued' AND next_attempt_at > now()");
  if (autoDrain()) kickOutbox();
}

async function noticeFailures(): Promise<void> {
  const r = await pool().query(
    "UPDATE mail_outbox_control SET failure_notice_at = now() WHERE id = 1 AND (failure_notice_at IS NULL OR failure_notice_at < now() - interval '1 hour') RETURNING 1"
  );
  if (!r.rowCount) return;
  const n = (await pool().query<{ n: number }>("SELECT count(*)::int AS n FROM mail_outbox WHERE status IN ('failed', 'uncertain') AND updated_at > now() - interval '1 hour'")).rows[0]?.n ?? 1;
  await noticeAdmins(
    n === 1 ? "An email wasn't sent" : `${n} emails weren't sent`,
    `${n === 1 ? "An email" : `${n} emails`} failed or may not have gone out. Open Settings, Notifications, Email, Outbox to see why, then retry or discard ${n === 1 ? "it" : "them"}.`
  );
}

let noticeForTests: ((title: string, body: string) => void) | null = null;
/** Tests: see the admin notices (they are still sent). */
export function setOutboxNoticeSpyForTests(fn: typeof noticeForTests): void {
  noticeForTests = fn;
}

async function noticeAdmins(title: string, body: string, link = "/admin/notifications/email#outbox"): Promise<void> {
  noticeForTests?.(title, body);
  try {
    const { notify } = await import("./notifications");
    const ids = (await pool().query<{ id: number }>("SELECT id FROM users WHERE role = 'admin' AND status = 'active'")).rows.map((x) => x.id);
    await notify(ids, { kind: "service_status", event: "mail_outbox", title, body, link });
  } catch (e) {
    console.error("[mail-outbox] could not notify the admins:", e instanceof Error ? e.message : String(e));
  }
}

// --- The worker ------------------------------------------------------------------------------------

type Claim = { kind: "row"; id: number } | { kind: "wait"; waitMs: number } | { kind: "none"; nextMs: number | null };


/**
 * The next row to send. 1.25.0: the workspace's paced methods (Microsoft
 * 365, ACS) take their budget and pause as before; a workspace row by SMTP
 * and a desk row (its own mailbox's limits, its own hold) never wait for
 * them, so SMTP still goes out within seconds while Microsoft asks the
 * workspace's mailbox to slow down.
 */
async function claimNext(method: MailMethod): Promise<Claim> {
  return inTx(async (client) => {
    const { pausedMs, nowMs } = await controlRow(client);
    const pick = async (workspace: boolean) =>
      (
        await client.query<{ id: string; priority: number; recipient_count: number; route: string }>(
          `SELECT id, priority, recipient_count, route FROM mail_outbox
            WHERE status = 'queued' AND next_attempt_at <= clock_timestamp()
              AND (route = 'desk' AND (smtp_fallback OR NOT ${ROW_HELD("mail_outbox")}) ${workspace ? "OR route <> 'desk'" : ""})
              ${UNDER_TEST ? "AND id = ANY($1::bigint[])" : ""}
            ORDER BY priority, id LIMIT 1 FOR UPDATE SKIP LOCKED`,
          UNDER_TEST ? [[...ownRows]] : []
        )
      ).rows[0];
    let row = await pick(true);
    let ledgerId: number | null = null;
    let wait: number | null = null;
    // Microsoft 365's limits are the mailbox's, ACS's the subscription's; SMTP and the desk's own mailboxes are not paced by them.
    if (row && row.route !== "desk" && pacedMethod(method)) {
      const d = await budget(client, nowMs, pausedMs, row.recipient_count, row.priority as MailPriority, limits(method));
      if (d.ok) ledgerId = await takeLedger(client, row.recipient_count, "outbox");
      else {
        wait = d.waitMs;
        row = await pick(false);
      }
    }
    if (!row) {
      if (wait !== null) return { kind: "wait", waitMs: wait } as Claim;
      const next = (
        await client.query<{ ms: number | null }>(
          `SELECT (extract(epoch FROM min(next_attempt_at) - clock_timestamp()) * 1000)::float8 AS ms FROM mail_outbox
            WHERE status = 'queued' AND (route <> 'desk' OR smtp_fallback OR NOT ${ROW_HELD("mail_outbox")}) ${UNDER_TEST ? "AND id = ANY($1::bigint[])" : ""}`,
          UNDER_TEST ? [[...ownRows]] : []
        )
      ).rows[0];
      return { kind: "none", nextMs: next?.ms == null ? null : Math.max(0, Number(next.ms)) } as Claim;
    }
    await client.query(
      "UPDATE mail_outbox SET status = 'sending', claimed_at = clock_timestamp(), claimed_by = $2, posted_at = NULL, attempts = attempts + 1, ledger_id = $3, updated_at = now() WHERE id = $1",
      [row.id, INSTANCE, ledgerId]
    );
    return { kind: "row", id: Number(row.id) } as Claim;
  });
}

const oneLine = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/\s+/g, " ").trim().slice(0, 500);

/** Every write a worker makes about its claim holds only while the claim is still its own (a reclaim, a Retry or a Discard wins). */
const MINE = "status = 'sending' AND claimed_by = $2";

/** Give back the claim's budget slot: nothing reached Microsoft. */
async function releaseLedger(ledgerId: number | null): Promise<void> {
  if (ledgerId) await pool().query("DELETE FROM mail_send_ledger WHERE id = $1", [ledgerId]);
}

/**
 * 1.25.0: a sent message's body is kept (sealed) this many days, so it can
 * be sent again (Resend); then wiped. What holds a sign-in link or a code is
 * wiped the moment it is sent, as before: never resent, asked for again.
 */
export const MAIL_SENT_BODY_KEEP_DAYS = 7;
const WIPE_ON_SEND = ["password_reset", "sign_in_link", "verification", "invite"];

async function markSent(id: number, route: OutboxRoute = "workspace", hdMailboxId: number | null = null): Promise<boolean> {
  const r = await pool().query(
    `UPDATE mail_outbox SET status = 'sent', sent_at = now(), mime = CASE WHEN kind = ANY($3::text[]) THEN NULL ELSE mime END, last_error = '', claimed_by = NULL, claimed_at = NULL,
            ledger_id = NULL, updated_at = now() WHERE id = $1 AND ${MINE} RETURNING id`,
    [id, INSTANCE, WIPE_ON_SEND]
  );
  // 1.25.0: a desk reply that went through: the desk's Microsoft 365 works again.
  if (route === "desk") {
    if (r.rowCount) await liftDeskHold({ onlyIfHeld: true, hdMailboxId });
    return Boolean(r.rowCount);
  }
  // Sending works again: a pause for a refusal is over (Microsoft's own slow-down is kept), and the next refusal is news.
  await pool().query(
    `UPDATE mail_outbox_control SET noticed_reason = '', updated_at = now(),
        paused_until = CASE WHEN pause_kind = 'refusal' THEN (CASE WHEN rate_until > now() THEN rate_until ELSE NULL END) ELSE paused_until END,
        pause_reason = CASE WHEN pause_kind = 'refusal' THEN (CASE WHEN rate_until > now() THEN '${RATE_REASON}' ELSE '' END) ELSE pause_reason END,
        pause_kind = CASE WHEN pause_kind = 'refusal' THEN (CASE WHEN rate_until > now() THEN 'rate' ELSE '' END) ELSE pause_kind END
      WHERE id = 1 AND (pause_kind = 'refusal' OR noticed_reason <> '')`
  );
  return Boolean(r.rowCount);
}

interface ClaimedRow {
  id: number;
  attempts: number;
  transient_attempts: number;
  refusals: number;
  refused_at: Date | string | null;
  signin_failures: number;
  ledger_id: number | null;
  rcpt: string[];
  /** 1.25.0 */
  route: OutboxRoute;
  transport: string;
  from_addr: string;
  envelope_from: string;
  hd_mailbox_id: number | null;
  smtp_fallback: boolean;
  send_address_id: number | null;
  alt_from: string;
}

const CLAIMED_COLS =
  "mime, attempts, transient_attempts, refusals, refused_at, signin_failures, ledger_id, rcpt, route, transport, from_addr, envelope_from, hd_mailbox_id, smtp_fallback, send_address_id, alt_from";

/** Back to the queue, if the claim is still ours; `release`: nothing reached Microsoft, so the budget slot is given back. */
async function requeue(row: ClaimedRow, waitMs: number, error: string, opts: { release?: boolean; set?: string } = {}): Promise<boolean> {
  const r = await pool().query(
    `UPDATE mail_outbox SET status = 'queued', next_attempt_at = now() + ($3 || ' milliseconds')::interval, last_error = $4, claimed_by = NULL, claimed_at = NULL,
            posted_at = NULL, ledger_id = NULL, updated_at = now()${opts.set ? `, ${opts.set}` : ""}
      WHERE id = $1 AND ${MINE} RETURNING id`,
    [row.id, INSTANCE, String(Math.max(0, Math.round(waitMs))), error]
  );
  if (!r.rowCount) return false;
  if (opts.release) await releaseLedger(row.ledger_id);
  return true;
}

/** Failed or uncertain, if the claim is still ours. A failed send reached nothing: its slot is given back; an uncertain one may have. */
async function settle(row: ClaimedRow, status: "failed" | "uncertain", error: string): Promise<boolean> {
  const r = await pool().query(
    `UPDATE mail_outbox SET status = $3, last_error = $4, claimed_by = NULL, claimed_at = NULL, ledger_id = NULL, updated_at = now() WHERE id = $1 AND ${MINE} RETURNING id`,
    [row.id, INSTANCE, status, error]
  );
  if (!r.rowCount) return false;
  if (status === "failed") await releaseLedger(row.ledger_id);
  console.error(`[mail-outbox] #${row.id} ${status}: ${error}`);
  await noticeFailures();
  return true;
}

/** What to do with a send that did not go through. `posted`: the request may have left. */
async function handleFailure(row: ClaimedRow, e: unknown, posted: boolean, method: MailMethod = "m365"): Promise<void> {
  const msg = oneLine(e);
  let outcome = classifySendError(e as { status?: number; code?: string; kind?: string; name?: string });
  // Nothing left (the sign-in got no answer): try again with a growing wait (1, 2, 4… up to 10 minutes), its slot given back.
  if (!posted && outcome === "uncertain") {
    await requeue(row, Math.min(10 * 60_000, transientBackoffMs(row.signin_failures + 1)), msg, { release: true, set: "signin_failures = signin_failures + 1" });
    return;
  }
  if (!(e instanceof MailSendError) && !(e instanceof Error && e.name === "MailTooLargeError")) outcome = posted ? "uncertain" : "transient";
  switch (outcome) {
    case "rate": {
      // Not counted as an attempt: Microsoft took nothing and said when to come back.
      const err = e as MailSendError;
      const until = await pauseOutboxForRate(err.retryAfterMs, msg);
      await requeue(row, Math.max(MAIL_RATE_PAUSE_MIN_MS, until.getTime() - Date.now()), msg, { release: true });
      return;
    }
    case "repeat": {
      // Refused again although other mail went out since its last refusal: the refusal is this message's own.
      if (row.refusals > 0 && row.refused_at) {
        const since = await pool().query("SELECT 1 FROM mail_outbox WHERE status = 'sent' AND sent_at > $1 LIMIT 1", [row.refused_at]);
        if (since.rowCount) {
          await settle(row, "failed", msg);
          return;
        }
      }
      const n = row.refusals + 1;
      if (n >= MAIL_REFUSAL_ATTEMPTS) {
        await settle(row, "failed", `${msg} (refused ${n} times)`);
        return pauseOutboxForRefusal(msg);
      }
      // Rotate: back of the line, past the pause's end, so another message is the next one tried.
      await requeue(row, MAIL_REFUSAL_PAUSE_MS * n + 60_000, msg, { release: true, set: "refusals = refusals + 1, refused_at = now()" });
      return pauseOutboxForRefusal(msg);
    }
    case "uncertain":
      await settle(row, "uncertain", method === "acs" ? ACS_UNCERTAIN_REASON : UNCERTAIN_REASON);
      return;
    case "transient": {
      const n = row.transient_attempts + 1;
      if (n >= MAIL_TRANSIENT_ATTEMPTS) {
        await pool().query(`UPDATE mail_outbox SET transient_attempts = $3 WHERE id = $1 AND ${MINE}`, [row.id, INSTANCE, n]);
        await settle(row, "failed", msg);
        return;
      }
      await requeue(row, transientBackoffMs(n), msg, { release: true, set: "transient_attempts = transient_attempts + 1" });
      return;
    }
    default:
      await settle(row, "failed", msg);
  }
}

/** Stamp the claim as about to post, if it is still ours (refreshing it). False: someone took it back; send nothing. */
async function stampPosting(id: number, providerOp = ""): Promise<boolean> {
  const r = await pool().query(`UPDATE mail_outbox SET posted_at = clock_timestamp(), claimed_at = clock_timestamp(), provider_op = $3 WHERE id = $1 AND ${MINE} RETURNING id`, [id, INSTANCE, providerOp]);
  return Boolean(r.rowCount);
}

async function deliver(id: number, method: MailMethod): Promise<void> {
  const found = (await pool().query<Omit<ClaimedRow, "id"> & { mime: string | null }>(`SELECT ${CLAIMED_COLS} FROM mail_outbox WHERE id = $1 AND ${MINE}`, [id, INSTANCE])).rows[0];
  if (!found) return;
  const row: ClaimedRow = {
    ...found,
    id,
    ledger_id: found.ledger_id == null ? null : Number(found.ledger_id),
    rcpt: found.rcpt ?? [],
    route: found.route === "desk" ? "desk" : "workspace",
    hd_mailbox_id: found.hd_mailbox_id == null ? null : Number(found.hd_mailbox_id),
    send_address_id: found.send_address_id == null ? null : Number(found.send_address_id),
  };
  const b64 = found.mime ? openSecret(found.mime) : "";
  if (!b64) {
    await settle(row, "failed", UNREADABLE_BODY);
    return;
  }
  let mime: Buffer = Buffer.from(b64, "base64");
  // 1.25.0: through the desk's own Microsoft 365 connection, as the help mailbox.
  if (row.route === "desk") return deliverDesk(row, mime);
  // A workspace row goes the way chosen now; what it went through is kept on the row.
  const queuedFor = row.transport;
  if (row.transport !== method) await pool().query(`UPDATE mail_outbox SET transport = $3 WHERE id = $1 AND ${MINE}`, [id, INSTANCE, method]);
  if (method === "smtp") return deliverSmtp(row, mime, queuedFor);
  if (method === "acs") return deliverAcs(row, mime);
  const cfg = await getM365SendConfig();
  try {
    assertSendable(cfg, mime);
    // From the mailbox as it is now, not as it was when the message was queued.
    mime = await fromForMailbox(mime, cfg.mailbox, cfg.fromName);
    assertSendable(cfg, mime);
    if (!hooks.post) await signInForSend(cfg);
  } catch (e) {
    return handleFailure(row, e, false);
  }
  await hooks.beforePost?.(id);
  if (!(await stampPosting(id))) return;
  try {
    await (hooks.post ?? postMimeM365)(mime, cfg);
  } catch (e) {
    return handleFailure(row, e, true);
  }
  await markSent(id);
}

// --- The desk's own Microsoft 365 (1.25.0) ----------------------------------------------------
//
// A reply about a ticket whose help address sends through the desk's
// Microsoft 365 connection (lib/helpdesk/m365/send) is queued here as a
// "desk" row and posted to Graph as the help mailbox. Nothing about it ever
// leaves another way unless its help address says so ("If Microsoft 365
// fails, send by SMTP", off by default):
//
//   429, 5xx, no answer at sign-in   kept, tried again through Microsoft 365
//             with a growing wait (Retry-After when Microsoft gives one).
//   no answer after the post         uncertain (it may have gone): an admin
//             or the agent decides, as for the workspace's mail.
//   the app's sign-in refused, 401, 403, the mailbox gone, the connection
//             removed or the address no longer on a connected mailbox:
//             every desk reply would get it, so the desk is put ON HOLD with
//             the reason: desk rows wait, a red banner shows in the desk and
//             on the ticket, the admins get one notice, and Retry all (or
//             fixing it: saving the connection, connecting the mailbox)
//             sends them. It tries once more by itself every 10 minutes.
//   too large for Graph (about 2.9 MB of MIME; Graph has no upload session
//             for a whole message): failed with the reason.
//
// With the address's SMTP fallback on, a reply that would be held or failed
// goes the workspace's way instead, From the workspace address under the
// help address's name, and its row says so.

const DESK_HOLD_RETRY_MS = 10 * 60_000;
/** 5xx answers to a desk send are tried this many times in all (1, 2, 4… up to 30 minutes apart), then the reply fails. */
export const DESK_TRANSIENT_ATTEMPTS = 8;
export const DESK_UNCERTAIN_REASON =
  "Microsoft 365 didn't answer, so this reply may have gone out. Look in the help mailbox's Sent Items, then send it again or discard it.";

export interface DeskHold {
  /** The reason, in Microsoft's words made plain ("support@acme.com: Microsoft 365 did not let the app send mail as this mailbox…" for one address). */
  reason: string;
  code: string;
  since: string;
  retry_at: string | null;
  /** Replies waiting for it. */
  waiting: number;
  /** The help addresses held one by one (a 403 for one mailbox); [] when the whole desk is (its sign-in, the connection). */
  addresses: string[];
}

/** Sign-in and connection refusals hold every desk reply; a refusal of one mailbox (403, gone) holds that help address's replies only. */
const DESK_WIDE = new Set(["signin", "not_connected", "blocked"]);

/** A desk row that waits now: the whole desk is held, or its help address is (until the next try by itself). */
const ROW_HELD = (t: string) =>
  `(COALESCE((SELECT desk_hold_reason <> '' AND desk_retry_at > clock_timestamp() FROM mail_outbox_control WHERE id = 1), false)
    OR EXISTS (SELECT 1 FROM hd_mailboxes hb WHERE hb.id = ${t}.hd_mailbox_id AND hb.m365_hold <> '' AND hb.m365_retry_at > clock_timestamp()))`;

/** SQL: a queued desk row is shown as held (whatever the time of the next try by itself), and why. For lib/helpdesk/messages and the Sent list. */
export const HELD_SQL = {
  held: (o: string) =>
    `(${o}.status = 'queued' AND ${o}.route = 'desk' AND NOT ${o}.smtp_fallback
      AND (COALESCE((SELECT desk_hold_reason <> '' FROM mail_outbox_control WHERE id = 1), false)
           OR EXISTS (SELECT 1 FROM hd_mailboxes hb WHERE hb.id = ${o}.hd_mailbox_id AND hb.m365_hold <> '')))`,
  reason: (o: string) =>
    `COALESCE(NULLIF((SELECT desk_hold_reason FROM mail_outbox_control WHERE id = 1), ''), (SELECT NULLIF(hb.m365_hold, '') FROM hd_mailboxes hb WHERE hb.id = ${o}.hd_mailbox_id), ${o}.last_error)`,
};

/**
 * Bounce handling (lib/helpdesk/bounce-record): SQL for a row that was sent
 * and came back. The bounce counts while it is about the row's last send: a
 * Retry queues the row again (queued_at moves), and what came back before
 * is history. For lib/helpdesk/messages and the Sent list.
 */
export const BOUNCE_SQL = {
  /** The row has a bounce that counts ("failed" or "delayed"). */
  live: (o: string) => `(${o}.bounce_kind <> '' AND ${o}.bounced_at >= ${o}.queued_at AND ${o}.status IN ('sent', 'accepted', 'uncertain'))`,
  /** The bounce as JSON (an OutboxBounce), NULL when none counts. */
  json: (o: string) =>
    `CASE WHEN ${BOUNCE_SQL.live(o)} THEN json_build_object('kind', ${o}.bounce_kind, 'rcpt', ${o}.bounce_rcpt, 'status', ${o}.bounce_status,
                 'reason', ${o}.bounce_reason, 'detail', ${o}.bounce_detail, 'at', ${o}.bounced_at) END`,
};

/** The desk's hold, if any: the whole desk's, else the help addresses held one by one (with how many replies wait for it). */
export async function deskHold(): Promise<DeskHold | null> {
  const r = (
    await pool().query<{ desk_hold_reason: string; desk_hold_code: string; desk_hold_at: Date | null; desk_retry_at: Date | null }>(
      "SELECT desk_hold_reason, desk_hold_code, desk_hold_at, desk_retry_at FROM mail_outbox_control WHERE id = 1"
    )
  ).rows[0];
  const boxes = (
    await pool()
      .query<{ id: number; address: string; m365_hold: string; m365_hold_at: Date | null; m365_retry_at: Date | null }>(
        "SELECT id, address, m365_hold, m365_hold_at, m365_retry_at FROM hd_mailboxes WHERE m365_hold <> '' ORDER BY m365_hold_at, id"
      )
      .catch(() => ({ rows: [] as { id: number; address: string; m365_hold: string; m365_hold_at: Date | null; m365_retry_at: Date | null }[] }))
  ).rows;
  if (!r?.desk_hold_reason && !boxes.length) return null;
  const wide = Boolean(r?.desk_hold_reason);
  const n =
    (
      await pool().query<{ n: number }>(
        "SELECT count(*)::int AS n FROM mail_outbox WHERE route = 'desk' AND status IN ('queued', 'sending') AND NOT smtp_fallback AND ($1 OR hd_mailbox_id = ANY($2::int[]))",
        [wide, boxes.map((b) => b.id)]
      )
    ).rows[0]?.n ?? 0;
  const first = boxes[0];
  const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null);
  return {
    reason: wide ? r.desk_hold_reason : `${first.address}${boxes.length > 1 ? ` and ${boxes.length - 1} more` : ""}: ${first.m365_hold}`,
    code: wide ? r.desk_hold_code : "mailbox",
    since: (wide ? iso(r.desk_hold_at) : iso(first.m365_hold_at)) ?? new Date().toISOString(),
    retry_at: wide ? iso(r.desk_retry_at) : iso(first.m365_retry_at),
    waiting: n,
    addresses: wide ? [] : boxes.map((b) => b.address),
  };
}

/**
 * Hold desk replies with `reason`: every one (the app's sign-in, the
 * connection), or only help address `hdMailboxId`'s (Microsoft refused that
 * mailbox). The admins hear once per reason (at most daily); audited once
 * per hold.
 */
async function holdDesk(code: string, reason: string, hdMailboxId: number | null): Promise<void> {
  const text = reason.replace(/\s+/g, " ").trim().slice(0, 500);
  let fresh = false;
  let label = text;
  if (!DESK_WIDE.has(code) && hdMailboxId) {
    const b = (
      await pool().query<{ fresh: boolean; address: string }>(
        `WITH old AS (SELECT m365_hold FROM hd_mailboxes WHERE id = $1 FOR UPDATE)
         UPDATE hd_mailboxes b SET m365_hold = $2, m365_hold_at = CASE WHEN old.m365_hold = '' THEN now() ELSE COALESCE(b.m365_hold_at, now()) END,
                m365_retry_at = now() + ($3 || ' milliseconds')::interval
           FROM old WHERE b.id = $1 RETURNING (old.m365_hold = '') AS fresh, b.address`,
        [hdMailboxId, text, String(DESK_HOLD_RETRY_MS)]
      )
    ).rows[0];
    fresh = Boolean(b?.fresh);
    label = b ? `${b.address}: ${text}` : text;
    await pool().query("UPDATE mail_outbox SET last_error = $1, updated_at = now() WHERE route = 'desk' AND status = 'queued' AND NOT smtp_fallback AND hd_mailbox_id = $2", [text, hdMailboxId]);
  } else {
    const w = (
      await pool().query<{ fresh: boolean }>(
        `WITH old AS (SELECT desk_hold_reason FROM mail_outbox_control WHERE id = 1 FOR UPDATE)
         UPDATE mail_outbox_control c SET desk_hold_reason = $1, desk_hold_code = $2,
                desk_hold_at = CASE WHEN old.desk_hold_reason = '' THEN now() ELSE COALESCE(c.desk_hold_at, now()) END,
                desk_retry_at = now() + ($3 || ' milliseconds')::interval, updated_at = now()
           FROM old WHERE c.id = 1 RETURNING (old.desk_hold_reason = '') AS fresh`,
        [text, code.slice(0, 40), String(DESK_HOLD_RETRY_MS)]
      )
    ).rows[0];
    fresh = Boolean(w?.fresh);
    await pool().query("UPDATE mail_outbox SET last_error = $1, updated_at = now() WHERE route = 'desk' AND status = 'queued' AND NOT smtp_fallback", [text]);
  }
  console.error(`[mail-outbox] desk replies held: ${label}`);
  if (fresh) {
    await audit({
      actor: { name: "Microsoft 365 mail" },
      action: "helpdesk.m365.replies_held",
      targetType: "helpdesk_settings",
      targetId: "m365_mail",
      targetLabel: "Email: Microsoft 365",
      details: { code, reason: text, help_address: label === text ? null : label.slice(0, label.indexOf(":")) },
    }).catch(() => {});
  }
  const tell = (
    await pool().query<{ tell: boolean }>(
      `WITH old AS (SELECT desk_noticed_reason, desk_noticed_at FROM mail_outbox_control WHERE id = 1 FOR UPDATE)
       UPDATE mail_outbox_control c SET desk_noticed_reason = $1,
              desk_noticed_at = CASE WHEN old.desk_noticed_reason <> $1 OR old.desk_noticed_at IS NULL OR old.desk_noticed_at < now() - interval '24 hours' THEN now() ELSE old.desk_noticed_at END
         FROM old WHERE c.id = 1
       RETURNING (old.desk_noticed_reason <> $1 OR old.desk_noticed_at IS NULL OR old.desk_noticed_at < now() - interval '24 hours') AS tell`,
      [label.slice(0, 500)]
    )
  ).rows[0]?.tell;
  if (tell) {
    await noticeAdmins(
      "Helpdesk replies are waiting",
      `Microsoft 365 refused to send helpdesk replies: ${label} Nothing was sent another way. The replies wait in the outbox and go out once it is fixed, or when an agent presses Retry all in the desk.`,
      "/desk/settings/email#microsoft-365"
    );
  }
}

/**
 * Lift holds and send what waited, now. Without `hdMailboxId` (Retry all, a
 * saved connection, a connected mailbox): every hold. With it (a reply of
 * that help address went through): the desk's own and that address's.
 * `onlyIfHeld`: nothing to do unless something was held.
 */
export async function liftDeskHold(opts: { onlyIfHeld?: boolean; hdMailboxId?: number | null } = {}): Promise<boolean> {
  const wide = await pool().query(
    "UPDATE mail_outbox_control SET desk_hold_reason = '', desk_hold_code = '', desk_hold_at = NULL, desk_retry_at = NULL, desk_noticed_reason = '', updated_at = now() WHERE id = 1 AND desk_hold_reason <> '' RETURNING 1"
  );
  const boxes = await pool()
    .query("UPDATE hd_mailboxes SET m365_hold = '', m365_hold_at = NULL, m365_retry_at = NULL WHERE m365_hold <> '' AND ($1::int IS NULL OR id = $1) RETURNING id", [opts.hdMailboxId ?? null])
    .catch(() => ({ rowCount: 0 }));
  const lifted = Boolean(wide.rowCount || boxes.rowCount);
  if (opts.onlyIfHeld && !lifted) return false;
  await pool().query("UPDATE mail_outbox SET next_attempt_at = now(), updated_at = now() WHERE route = 'desk' AND status = 'queued' AND next_attempt_at > now()");
  if (autoDrain()) kickOutbox();
  return lifted;
}

/**
 * 1.25.0: Retry all, from the desk's banner: the holds are lifted and every
 * reply waiting for the desk's Microsoft 365 goes now, each once; one whose
 * help address no longer sends through Microsoft 365 goes the workspace's
 * way. Answers how many. Audited (helpdesk.mail_retry_all).
 */
export async function retryAllDesk(by: { actor: AuditActor; ip?: string | null }): Promise<number> {
  const hold = await deskHold();
  const n = (
    await pool().query(
      `UPDATE mail_outbox SET next_attempt_at = now(), signin_failures = 0, transient_attempts = 0, refusals = 0, updated_at = now()
        WHERE route = 'desk' AND status = 'queued' RETURNING id`
    )
  ).rowCount ?? 0;
  await liftDeskHold();
  await audit({
    actor: by.actor,
    action: "helpdesk.mail_retry_all",
    targetType: "helpdesk_settings",
    targetId: "m365_mail",
    targetLabel: "Email: Microsoft 365",
    details: { replies: n, was: hold?.reason ?? null },
    ip: by.ip ?? null,
  });
  return n;
}

/** Why a desk row of help address `hdMailboxId` waits now ('' = it does not). */
async function deskHeldFor(hdMailboxId: number | null): Promise<string> {
  const r = (
    await pool().query<{ reason: string }>(
      `SELECT COALESCE(NULLIF((SELECT desk_hold_reason FROM mail_outbox_control WHERE id = 1), ''), (SELECT NULLIF(m365_hold, '') FROM hd_mailboxes WHERE id = $1), '') AS reason`,
      [hdMailboxId]
    )
  ).rows[0];
  return r?.reason ?? "";
}

/**
 * A desk row that goes the workspace's way instead: From the workspace
 * address under the help address's name (Reply-To and the thread headers
 * stay), its envelope sender the help address, queued again at once, and a
 * note saying why. False when the workspace can't send at all (it stays a
 * desk row then).
 */
async function rerouteDesk(row: ClaimedRow, mime: Buffer, note: string): Promise<boolean> {
  const { workspaceFrom, envelopeSenderFor, getMailMethod: method } = await import("./mail-config");
  const ws = await workspaceFrom();
  if (!ws) return false;
  const was = addressparser(decodeWords(mimeHeader(mime, "from")), { flatten: true })[0];
  const name = cleanFromName(was?.name ?? "");
  const addr = bareAddress(ws);
  const out = replaceFrom(mime, await headerFor("from", name ? `"${name}" <${addr}>` : addr));
  const r = await pool().query(
    `UPDATE mail_outbox SET route = 'workspace', transport = $3, mime = $4, size = $5, from_addr = $6, envelope_from = $7, note = $8, last_error = '',
            status = 'queued', next_attempt_at = now(), claimed_by = NULL, claimed_at = NULL, posted_at = NULL, ledger_id = NULL, transient_attempts = 0, signin_failures = 0, updated_at = now()
      WHERE id = $1 AND ${MINE} RETURNING id`,
    [row.id, INSTANCE, acsSelected() ? "acs" : await method(), sealSecret(out.toString("base64")), out.length, addr, await envelopeSenderFor(row.from_addr), note.slice(0, 500)]
  );
  if (r.rowCount && autoDrain()) kickOutbox();
  return Boolean(r.rowCount);
}

/** Every desk reply would be refused the same way: hold the desk (or, with the address's fallback on, send this one the workspace's way). */
async function deskRefused(row: ClaimedRow, mime: Buffer, code: string, reason: string): Promise<void> {
  if (row.smtp_fallback && (await rerouteDesk(row, mime, `Microsoft 365 refused it (${reason}) Sent the workspace's way instead, as this help address allows.`))) return;
  await holdDesk(code, reason, row.hd_mailbox_id);
  // It waits for the hold (lifting it sends it at once); never sooner, so nothing can spin on a refusal.
  await requeue(row, DESK_HOLD_RETRY_MS, reason, { set: "refusals = refusals + 1, refused_at = now()" });
}

/** This reply can't go through Microsoft 365 at all (too large, refused for itself): failed, or with the address's fallback on, the workspace's way. */
async function deskFailed(row: ClaimedRow, mime: Buffer, reason: string): Promise<void> {
  if (row.smtp_fallback && (await rerouteDesk(row, mime, `Microsoft 365 couldn't take it (${reason}) Sent the workspace's way instead, as this help address allows.`))) return;
  await settle(row, "failed", reason);
}

async function deliverDesk(row: ClaimedRow, mime: Buffer): Promise<void> {
  const desk = await import("./helpdesk/m365/send");
  const target = await desk.deskSendTarget(row.hd_mailbox_id);
  if (target.state === "not_chosen") {
    // The admin chose another way for this address since: that choice is explicit, so it is followed.
    if (await rerouteDesk(row, mime, "This help address no longer sends through Microsoft 365, so the reply went out the workspace's way.")) return;
    await settle(row, "failed", "This help address no longer sends through Microsoft 365, and the workspace's email isn't set up, so the reply can't go out. Set up email, then Retry.");
    return;
  }
  if (target.state !== "ok") return deskRefused(row, mime, target.state, target.reason);
  const held = await deskHeldFor(row.hd_mailbox_id);
  if (held && row.smtp_fallback && (await rerouteDesk(row, mime, `Microsoft 365 is refusing replies (${held}) Sent the workspace's way instead, as this help address allows.`))) return;
  if (mime.length > desk.M365_SEND_MAX_MIME) return deskFailed(row, mime, desk.tooLargeSentence(mime.length));
  try {
    await desk.signInForDesk();
  } catch (e) {
    const o = desk.deskOutcome(e, false);
    if (o.kind === "hold" || o.kind === "failed") {
      await desk.recordDeskRefusal(target.link, o.reason).catch(() => {});
      return deskRefused(row, mime, o.kind === "hold" ? o.code : "signin", o.reason);
    }
    // No answer, 429 or 5xx from the sign-in: nothing left; again, through Microsoft 365, with a growing wait.
    const after = o.kind === "rate" || o.kind === "transient" ? (o.retryAfterMs ?? 0) : 0;
    await requeue(row, Math.max(after, Math.min(DESK_HOLD_RETRY_MS, transientBackoffMs(row.signin_failures + 1))), oneLine(e), { set: "signin_failures = signin_failures + 1" });
    return;
  }
  await hooks.beforePost?.(row.id);
  if (!(await stampPosting(row.id))) return;
  try {
    await desk.postDeskMime(target.link, mime);
  } catch (e) {
    const o = desk.deskOutcome(e, true);
    switch (o.kind) {
      case "uncertain":
        await settle(row, "uncertain", DESK_UNCERTAIN_REASON);
        return;
      case "rate":
        // Microsoft took nothing and said when to come back: not counted against the reply.
        await requeue(row, Math.max(MAIL_RATE_PAUSE_MIN_MS, Math.min(o.retryAfterMs ?? MAIL_RATE_PAUSE_MIN_MS, 3_600_000)), o.reason);
        return;
      case "transient": {
        const n = row.transient_attempts + 1;
        if (n >= DESK_TRANSIENT_ATTEMPTS) {
          await pool().query(`UPDATE mail_outbox SET transient_attempts = $3 WHERE id = $1 AND ${MINE}`, [row.id, INSTANCE, n]);
          return deskFailed(row, mime, `${o.reason} (tried ${n} times)`);
        }
        await requeue(row, Math.max(o.retryAfterMs ?? 0, transientBackoffMs(n)), o.reason, { set: "transient_attempts = transient_attempts + 1" });
        return;
      }
      case "hold":
        await desk.recordDeskRefusal(target.link, o.reason).catch(() => {});
        return deskRefused(row, mime, o.code, o.reason);
      default:
        return deskFailed(row, mime, o.reason);
    }
  }
  await markSent(row.id, "desk", row.hd_mailbox_id);
  await desk.clearDeskRefusal(target.link).catch(() => {});
}

// --- Azure Communication Services (1.21.5) -----------------------------------------------------

const ACS_NOT_SET_UP = "Azure Communication Services isn't set up: set COMPASSDOCS_ACS_ENDPOINT and COMPASSDOCS_ACS_SENDER.";
/** The first look at an accepted send's result: ACS's Retry-After, within these bounds. */
const ACS_FIRST_CHECK_MIN_MS = 5_000;
const ACS_FIRST_CHECK_MAX_MS = 60_000;
/** Then looked at again after these waits (the last one repeats). */
const ACS_CHECK_BACKOFF_MS = [30_000, 60_000, 120_000, 300_000, 600_000, 900_000, 1_800_000];
/** Still running this long after it was handed over: uncertain, for an admin. */
const ACS_RESULT_GIVE_UP_MS = 2 * 3_600_000;
/** Lookups in one run (ACS limits them: 60 a minute, 200 an hour per subscription). */
const ACS_CHECKS_PER_RUN = 20;

/** One message through ACS: read back into ACS's JSON, a sign-in, then one POST with our own Operation-Id. */
async function deliverAcs(row: ClaimedRow, mime: Buffer): Promise<void> {
  const cfg = acsConfig();
  if (!cfg) {
    await requeue(row, MAIL_REFUSAL_PAUSE_MS, ACS_NOT_SET_UP, { release: true });
    return pauseOutboxForRefusal(ACS_NOT_SET_UP);
  }
  const acs = await import("./mail-acs");
  let req: Awaited<ReturnType<typeof acs.acsRequestFor>>;
  try {
    const { effectiveReplyTo } = await import("./mail-config");
    req = acs.acsRequestFor(mime, cfg, { rcpt: row.rcpt, replyTo: await effectiveReplyTo() });
    await acs.acsSignIn(cfg);
  } catch (e) {
    return handleFailure(row, e, false, "acs");
  }
  const operationId = randomUUID();
  await hooks.beforePost?.(row.id);
  if (!(await stampPosting(row.id, operationId))) return;
  let op: Awaited<ReturnType<typeof acs.postAcsEmail>>;
  try {
    op = await acs.postAcsEmail(req, cfg, operationId);
    countMail("acs", true);
  } catch (e) {
    countMail("acs", false);
    return handleFailure(row, e, true, "acs");
  }
  if (op.status === "Succeeded") {
    await markSent(row.id);
    return;
  }
  if (op.status === "Failed" || op.status === "Canceled") {
    await settle(row, "failed", acs.operationSentence(op));
    return;
  }
  const firstMs = Math.min(ACS_FIRST_CHECK_MAX_MS, Math.max(ACS_FIRST_CHECK_MIN_MS, op.retryAfterMs ?? 10_000));
  // Handed over: the budget slot stays spent (ACS counted it), the claim ends, the result is looked up later.
  await pool().query(
    `UPDATE mail_outbox SET status = 'accepted', provider_op = $3, provider_check_at = now() + ($4 || ' milliseconds')::interval, settle_checks = 0,
            last_error = '', claimed_by = NULL, claimed_at = NULL, ledger_id = NULL, updated_at = now()
      WHERE id = $1 AND ${MINE}`,
    [row.id, INSTANCE, op.id, String(firstMs)]
  );
  scheduleKick(firstMs);
}

/** Sent, from a row that is no longer claimed (accepted, or uncertain and found). */
async function resolveSent(id: number, from: "accepted" | "uncertain"): Promise<boolean> {
  const r = await pool().query(
    `UPDATE mail_outbox SET status = 'sent', sent_at = COALESCE(posted_at, now()), mime = CASE WHEN kind = ANY($3::text[]) THEN NULL ELSE mime END, last_error = '', provider_check_at = NULL, updated_at = now()
      WHERE id = $1 AND status = $2 RETURNING id`,
    [id, from, WIPE_ON_SEND]
  );
  return Boolean(r.rowCount);
}

/** Failed with ACS's reason (or uncertain, given up on), from a row that is no longer claimed. */
async function resolveProblem(id: number, from: "accepted" | "uncertain", status: "failed" | "uncertain", reason: string): Promise<void> {
  const r = await pool().query(
    `UPDATE mail_outbox SET status = $3, last_error = $4, provider_check_at = NULL, settle_checks = CASE WHEN $3 = 'uncertain' THEN 3 ELSE settle_checks END, updated_at = now()
      WHERE id = $1 AND status = $2 RETURNING id`,
    [id, from, status, reason.slice(0, 1000)]
  );
  if (!r.rowCount) return;
  console.error(`[mail-outbox] #${id} ${status}: ${reason}`);
  await noticeFailures();
}

type AcsLookup = Awaited<ReturnType<typeof import("./mail-acs").getAcsOperation>>;

/** What a looked-up operation means for a row in `from`. Answers false while it is still running. */
async function applyOperation(id: number, from: "accepted" | "uncertain", op: AcsLookup): Promise<boolean> {
  if (op.status === "Succeeded") {
    await resolveSent(id, from);
    return true;
  }
  if (op.status === "Failed" || op.status === "Canceled") {
    const { operationSentence } = await import("./mail-acs");
    await resolveProblem(id, from, "failed", operationSentence(op));
    return true;
  }
  return false;
}

/**
 * Look up the result of sends ACS accepted whose time has come (at most
 * ACS_CHECKS_PER_RUN, each row leased for two minutes so one instance looks
 * at a time). A 429 puts every waiting look off by its Retry-After. Answers
 * how many were settled. Never throws for one row.
 */
export async function checkAcceptedAcs(): Promise<number> {
  const cfg = acsConfig();
  if (!cfg) return 0;
  const rows = (
    await pool().query<{ id: string; provider_op: string; settle_checks: number; posted_ms: number | null }>(
      `UPDATE mail_outbox SET provider_check_at = now() + interval '2 minutes'
        WHERE id IN (SELECT id FROM mail_outbox WHERE status = 'accepted' AND provider_check_at <= now() ORDER BY provider_check_at LIMIT $1 FOR UPDATE SKIP LOCKED)
        RETURNING id, provider_op, settle_checks, (extract(epoch FROM posted_at) * 1000)::float8 AS posted_ms`,
      [ACS_CHECKS_PER_RUN]
    )
  ).rows;
  if (!rows.length) return 0;
  const { getAcsOperation } = await import("./mail-acs");
  let settled = 0;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const id = Number(r.id);
    const later = async (ms: number, note = "") =>
      pool().query(
        `UPDATE mail_outbox SET settle_checks = settle_checks + 1, provider_check_at = now() + ($2 || ' milliseconds')::interval, last_error = $3, updated_at = now() WHERE id = $1 AND status = 'accepted'`,
        [id, String(ms), note.slice(0, 500)]
      );
    const tooOld = r.posted_ms != null && Date.now() - Number(r.posted_ms) > ACS_RESULT_GIVE_UP_MS;
    const backoff = ACS_CHECK_BACKOFF_MS[Math.min(r.settle_checks, ACS_CHECK_BACKOFF_MS.length - 1)];
    try {
      const op = await getAcsOperation(r.provider_op, cfg);
      if (await applyOperation(id, "accepted", op)) settled++;
      else if (tooOld) await resolveProblem(id, "accepted", "uncertain", ACS_NO_RESULT_REASON);
      else await later(Math.max(backoff, op.retryAfterMs ?? 0));
    } catch (e) {
      const err = e as { status?: number; retryAfterMs?: number | null; code?: string };
      if (err.status === 429) {
        // ACS's status lookups are limited too: this one and every other in the run wait.
        const ms = Math.max(MAIL_RATE_PAUSE_MIN_MS, err.retryAfterMs ?? MAIL_RATE_PAUSE_MIN_MS);
        const ids = rows.slice(i).map((x) => x.id);
        await pool().query("UPDATE mail_outbox SET provider_check_at = now() + ($2 || ' milliseconds')::interval WHERE id = ANY($1::bigint[]) AND status = 'accepted'", [ids, String(ms)]);
        break;
      }
      if (tooOld) await resolveProblem(id, "accepted", "uncertain", ACS_NO_RESULT_REASON);
      else await later(backoff, err.code === "not_found" ? "" : oneLine(e));
    }
  }
  return settled;
}

/**
 * An uncertain row that went to ACS (no answer to the POST): its operation
 * is ours, so it is looked up. Found and finished: settled; found and still
 * running: accepted (looked up again like the rest); not found: another look
 * a minute later, three in all, then it waits for an admin.
 */
async function settleUncertainAcs(): Promise<number> {
  const cfg = acsConfig();
  if (!cfg) return 0;
  const rows = (
    await pool().query<{ id: string; provider_op: string }>(
      `SELECT id, provider_op FROM mail_outbox WHERE status = 'uncertain' AND settle_checks < 3 AND provider_op <> ''
          AND updated_at < now() - interval '1 minute' ORDER BY id LIMIT 5`
    )
  ).rows;
  if (!rows.length) return 0;
  const { getAcsOperation } = await import("./mail-acs");
  let settled = 0;
  for (const r of rows) {
    const id = Number(r.id);
    try {
      const op = await getAcsOperation(r.provider_op, cfg);
      if (await applyOperation(id, "uncertain", op)) settled++;
      else {
        await pool().query(
          "UPDATE mail_outbox SET status = 'accepted', last_error = '', settle_checks = 0, provider_check_at = now() + interval '30 seconds', updated_at = now() WHERE id = $1 AND status = 'uncertain'",
          [id]
        );
      }
    } catch (e) {
      if ((e as { status?: number }).status === 429) break;
      await pool().query("UPDATE mail_outbox SET settle_checks = settle_checks + 1, updated_at = now() WHERE id = $1 AND status = 'uncertain'", [id]);
    }
  }
  return settled;
}

/**
 * One message by SMTP (1.25.0: every workspace row while SMTP is chosen;
 * before, only the rows left after a switch). A row queued for another
 * method (left after a switch to SMTP) goes From the SMTP From; one queued
 * for SMTP keeps its From (a send-from address, a newsletter's sender).
 *
 * The envelope sender (Return-Path) is the row's: the bounce address, the
 * help address or the reply address (lib/mail-config envelopeSenderFor),
 * so bounces and out-of-office answers never land in the relay's mailbox.
 * A server that refuses it as MAIL FROM gets the same message with the
 * From's address instead (and that address is not offered again until the
 * settings change, lib/mail-config recordEnvelopeRefusal). A provider that
 * refuses a send-from address itself gets the same message From the
 * workspace address under the same name (`alt_from`), and the refusal is
 * kept on the send-from address, as before 1.25.0 (lib/helpdesk/email).
 */
async function deliverSmtp(row: ClaimedRow, mime: Buffer, queuedFor: string): Promise<void> {
  const { getSmtpConfig, smtpConfigured } = await import("./smtp-config");
  const cfg = await getSmtpConfig();
  if (!hooks.smtp && !smtpConfigured(cfg)) {
    await requeue(row, MAIL_REFUSAL_PAUSE_MS, MAIL_NOT_SET_UP);
    return;
  }
  const smtpFrom = cfg.from || "compassdocs@localhost";
  const leftover = queuedFor !== "smtp";
  const raw = leftover ? replaceFrom(mime, await headerFor("from", smtpFrom)) : mime;
  const from = leftover ? bareAddress(smtpFrom) : row.from_addr || bareAddress(smtpFrom);
  if (!row.rcpt.length) {
    await settle(row, "failed", NO_USABLE_RECIPIENT);
    return;
  }
  const custom = row.envelope_from && row.envelope_from !== from ? row.envelope_from : "";
  // In order; the first that the server takes is the one sent. A refusal of anything but the sender stops here.
  const tries: { raw: Buffer; from: string; envelope: string; alt: boolean }[] = [];
  if (custom) tries.push({ raw, from, envelope: custom, alt: false });
  tries.push({ raw, from, envelope: from, alt: false });
  if (!leftover && row.alt_from && row.send_address_id) {
    const altRaw = replaceFrom(mime, await headerFor("from", row.alt_from));
    const altAddr = bareAddress(row.alt_from);
    if (custom) tries.push({ raw: altRaw, from: altAddr, envelope: custom, alt: true });
    tries.push({ raw: altRaw, from: altAddr, envelope: altAddr, alt: true });
  }
  // Stamped before the hand-over: a crash in the middle is taken back as uncertain, never sent again by itself.
  if (!(await stampPosting(row.id))) return;
  const { isSenderRejection, smtpErrorLine } = await import("./mail-smtp-errors");
  const send = async (t: (typeof tries)[number]) => {
    const envelope = { from: t.envelope, to: row.rcpt };
    if (hooks.smtp) await hooks.smtp(t.raw, envelope);
    else {
      const { smtpTransportFor } = await import("./mailer");
      await smtpTransportFor(cfg).sendMail({ envelope, raw: t.raw });
    }
  };
  let lastError: unknown = null;
  const refused: { from: string; envelope: string; error: string }[] = [];
  for (const t of tries) {
    try {
      await send(t);
    } catch (e) {
      lastError = e;
      if (!isSenderRejection(e)) break;
      refused.push({ from: t.from, envelope: t.envelope, error: smtpErrorLine(e) });
      continue;
    }
    // Sent. What the refusals before it showed: an envelope sender the same From went out without, a send-from address the server won't take.
    const envRefused = refused.find((x) => x.from === t.from && x.envelope !== t.envelope);
    if (envRefused) await (await import("./mail-config")).recordEnvelopeRefusal(envRefused.envelope, envRefused.error).catch(() => {});
    const notes: string[] = [];
    if (t.alt) {
      const why = refused.find((x) => x.from === from)?.error ?? "";
      await (await import("./helpdesk/send-addresses")).recordSendAddressFailure(row.send_address_id!, why, from).catch(() => {});
      notes.push(`Your mail provider refused ${from} as the sender, so it went out from ${t.from}.`);
    } else if (row.send_address_id) {
      await (await import("./helpdesk/send-addresses")).clearSendAddressFailure(row.send_address_id).catch(() => {});
    }
    if (t.envelope !== row.envelope_from && row.envelope_from) notes.push(`The SMTP server refused ${row.envelope_from} as the bounce address; bounces go to ${t.envelope}.`);
    if (leftover) notes.push(`Queued for ${queuedFor === "acs" ? "Azure Communication Services" : "Microsoft 365"}; sent by SMTP after the switch.`);
    await pool().query(`UPDATE mail_outbox SET from_addr = $3, envelope_from = $4, note = left(btrim(note || ' ' || $5), 500) WHERE id = $1 AND ${MINE}`, [row.id, INSTANCE, t.from, t.envelope, notes.join(" ")]);
    await markSent(row.id);
    return;
  }
  const code = Number((lastError as { responseCode?: unknown })?.responseCode ?? 0);
  const n = row.transient_attempts + 1;
  if (code >= 500 || n >= MAIL_TRANSIENT_ATTEMPTS) {
    await settle(row, "failed", oneLine(lastError));
    return;
  }
  await requeue(row, transientBackoffMs(n), oneLine(lastError), { set: "transient_attempts = transient_attempts + 1" });
}

let draining = false;
let again = false;
let timer: ReturnType<typeof setTimeout> | null = null;
let timerAt = 0;

function scheduleKick(ms: number): void {
  if (!autoDrain() || ms > 65_000) return; // the minute tick picks up anything later
  const at = Date.now() + ms;
  if (timer && timerAt <= at) return;
  if (timer) clearTimeout(timer);
  timerAt = at;
  timer = setTimeout(() => {
    timer = null;
    kickOutbox();
  }, Math.max(20, ms + 20));
  timer.unref?.();
}

/** Start the worker in this instance (no-op while it runs; it looks again when done). Never throws. */
export function kickOutbox(): void {
  if (draining) {
    again = true;
    return;
  }
  void drain().catch((e) => console.error("[mail-outbox] worker error:", oneLine(e)));
}

async function drain(): Promise<{ sent: number; waitMs: number | null }> {
  draining = true;
  let handled = 0;
  let waitMs: number | null = null;
  try {
    // 1.21.5: the results ACS owes us first (cheap when there are none).
    if (acsSelected()) {
      await checkAcceptedAcs().catch((e) => console.error("[mail-outbox] ACS result lookup failed:", oneLine(e)));
      const next = (await pool().query<{ ms: number | null }>("SELECT (extract(epoch FROM min(provider_check_at) - clock_timestamp()) * 1000)::float8 AS ms FROM mail_outbox WHERE status = 'accepted'")).rows[0];
      if (next?.ms != null) scheduleKick(Math.max(0, Number(next.ms)));
    }
    for (let i = 0; i < 1000; i++) {
      again = false;
      const method = await getMailMethod();
      const c = await claimNext(method);
      if (c.kind === "row") {
        await deliver(c.id, method);
        handled++;
        continue;
      }
      waitMs = c.kind === "wait" ? c.waitMs : c.nextMs;
      if (waitMs !== null) scheduleKick(waitMs);
      if (!again) break;
    }
  } finally {
    draining = false;
  }
  if (again && autoDrain()) kickOutbox();
  return { sent: handled, waitMs };
}

/** Tests: run the worker now and wait for it (handled rows; how long until the next could go). */
export async function drainOutboxForTests(): Promise<{ sent: number; waitMs: number | null }> {
  while (draining) await new Promise((r) => setTimeout(r, 10));
  return drain();
}

/** A row left `sending` by an instance that died: back to queued when it was never posted, else uncertain. */
export async function reclaimStale(olderThanMs = MAIL_OUTBOX_CLAIM_MS): Promise<{ requeued: number; uncertain: number }> {
  const r = await pool().query<{ status: string; old_ledger: string | null }>(
    `WITH stale AS (
       SELECT id, ledger_id FROM mail_outbox
        WHERE status = 'sending' AND claimed_at < clock_timestamp() - ($1 || ' milliseconds')::interval FOR UPDATE SKIP LOCKED)
     UPDATE mail_outbox m SET
        status = CASE WHEN m.posted_at IS NULL THEN 'queued' ELSE 'uncertain' END,
        last_error = CASE WHEN m.posted_at IS NULL THEN m.last_error ELSE $2 END,
        next_attempt_at = now(), claimed_by = NULL, claimed_at = NULL, ledger_id = NULL, updated_at = now()
       FROM stale WHERE m.id = stale.id
     RETURNING m.status, CASE WHEN m.status = 'queued' THEN stale.ledger_id END AS old_ledger`,
    [String(olderThanMs), UNCERTAIN_REASON]
  );
  // Never posted: nothing reached Microsoft, so the budget slot goes back.
  const give = r.rows.map((x) => x.old_ledger).filter((x): x is string => x != null);
  if (give.length) await pool().query("DELETE FROM mail_send_ledger WHERE id = ANY($1::bigint[])", [give]);
  const uncertain = r.rows.filter((x) => x.status === "uncertain").length;
  if (uncertain) await noticeFailures();
  return { requeued: r.rows.length - uncertain, uncertain };
}

/**
 * Uncertain rows the app may be able to settle: a message with its
 * Message-ID in the mailbox's Sent Items went out. Three looks at most, a
 * minute apart; an app that may not read the mailbox (the usual case)
 * answers "unknown" and the row waits for an admin.
 */
export async function settleUncertain(): Promise<number> {
  const method = await getMailMethod();
  if (method === "acs") return settleUncertainAcs();
  if (method !== "m365") return 0;
  const rows = (
    await pool().query<{ id: string; message_id: string }>(
      `SELECT id, message_id FROM mail_outbox WHERE status = 'uncertain' AND settle_checks < 3 AND message_id <> '' AND route = 'workspace' AND transport IN ('m365', '')
          AND updated_at < now() - interval '1 minute' ORDER BY id LIMIT 5`
    )
  ).rows;
  let settled = 0;
  const cfg = rows.length ? await getM365SendConfig() : null;
  for (const r of rows) {
    const found = await findInSentItems(r.message_id, cfg ?? undefined);
    if (found === "found") {
      await pool().query(
        "UPDATE mail_outbox SET status = 'sent', sent_at = COALESCE(posted_at, now()), mime = CASE WHEN kind = ANY($2::text[]) THEN NULL ELSE mime END, last_error = '', updated_at = now() WHERE id = $1 AND status = 'uncertain'",
        [r.id, WIPE_ON_SEND]
      );
      settled++;
    } else {
      // Not there (yet): look again a minute later. Not readable: stop looking.
      await pool().query("UPDATE mail_outbox SET settle_checks = CASE WHEN $2 THEN 3 ELSE settle_checks + 1 END, updated_at = now() WHERE id = $1", [r.id, found === "unknown"]);
    }
  }
  return settled;
}

/**
 * Sent, discarded, failed and uncertain rows after 30 days, and the budget's
 * rows after a day (lib/db runDbMaintenance). 1.25.0: a sent message's body
 * after MAIL_SENT_BODY_KEEP_DAYS (it is kept that long for Resend).
 */
export async function pruneOutbox(): Promise<void> {
  await pool().query(`UPDATE mail_outbox SET mime = NULL WHERE status = 'sent' AND mime IS NOT NULL AND sent_at < now() - make_interval(days => ${MAIL_SENT_BODY_KEEP_DAYS})`);
  await pool().query(`DELETE FROM mail_outbox WHERE status IN ('sent', 'discarded', 'failed', 'uncertain') AND updated_at < now() - make_interval(days => ${MAIL_OUTBOX_KEEP_DAYS})`);
  await pool().query("DELETE FROM mail_send_ledger WHERE at < now() - interval '25 hours'");
}

/** The minute tick (instrumentation): take back dead claims, settle what can be, and send. Never throws. */
export async function outboxTick(): Promise<void> {
  try {
    await reclaimStale();
    await settleUncertain();
    // 1.21.5: sends ACS accepted whose result can no longer be looked up (ACS is no longer chosen): uncertain after two hours, for an admin.
    if (!acsConfig()) {
      await pool().query(
        `UPDATE mail_outbox SET status = 'uncertain', last_error = $1, settle_checks = 3, provider_check_at = NULL, updated_at = now()
          WHERE status = 'accepted' AND posted_at < now() - interval '2 hours'`,
        [ACS_NO_RESULT_REASON]
      );
    }
    // 1.21.5: ACS results are looked up by the worker each time it runs (drain), which this starts.
    kickOutbox();
  } catch (e) {
    console.error("[mail-outbox] tick error:", oneLine(e));
  }
}

// --- The admin's view and actions ------------------------------------------------------------------

export async function outboxView(): Promise<OutboxView> {
  const [method, counts, day, ctl, problems, waiting] = await Promise.all([
    getMailMethod(),
    pool().query<{ queued: number; urgent: number; sent_hour: number; problems: number }>(
      `SELECT count(*) FILTER (WHERE status IN ('queued', 'sending', 'accepted'))::int AS queued,
              count(*) FILTER (WHERE status = 'queued' AND priority = 0)::int AS urgent,
              count(*) FILTER (WHERE status = 'sent' AND sent_at > now() - interval '1 hour')::int AS sent_hour,
              count(*) FILTER (WHERE status IN ('failed', 'uncertain'))::int AS problems
         FROM mail_outbox`
    ),
    pool().query<{ n: number }>("SELECT COALESCE(sum(recipients), 0)::int AS n FROM mail_send_ledger WHERE at > now() - interval '24 hours'"),
    pool().query<{ paused_until: Date | null; pause_reason: string; pause_kind: string }>("SELECT paused_until, pause_reason, pause_kind FROM mail_outbox_control WHERE id = 1"),
    pool().query<{ id: string; status: "failed" | "uncertain"; kind: string; subject: string; recipients: string; recipient_count: number; created_at: Date; updated_at: Date; last_error: string; has_body: boolean }>(
      `SELECT id, status, kind, subject, recipients, recipient_count, created_at, updated_at, last_error, mime IS NOT NULL AS has_body
         FROM mail_outbox WHERE status IN ('failed', 'uncertain') ORDER BY updated_at DESC, id DESC LIMIT 50`
    ),
    pool().query<{ id: string; status: "queued" | "sending"; kind: string; priority: number; subject: string; recipients: string; recipient_count: number; queued_at: Date; next_attempt_at: Date; last_error: string }>(
      `SELECT id, CASE WHEN status = 'accepted' THEN 'sending' ELSE status END AS status, kind, priority, subject, recipients, recipient_count, queued_at,
              COALESCE(provider_check_at, next_attempt_at) AS next_attempt_at,
              CASE WHEN status = 'accepted' THEN 'Handed to Azure Communication Services; waiting for its result.' ELSE last_error END AS last_error
         FROM mail_outbox WHERE status IN ('queued', 'sending', 'accepted') ORDER BY priority, id LIMIT 50`
    ),
  ]);
  const c = counts.rows[0];
  const p = ctl.rows[0];
  const hold = await deskHold();
  const pausedNow = p && p.paused_until && new Date(p.paused_until).getTime() > Date.now();
  const lim = limits(pacedMethod(method) ? method : "m365");
  return {
    m365: method === "m365",
    method,
    per_hour: Number.isFinite(lim.perHour) ? lim.perHour : null,
    queued: c?.queued ?? 0,
    queued_urgent: c?.urgent ?? 0,
    sent_last_hour: c?.sent_hour ?? 0,
    day_recipients: day.rows[0]?.n ?? 0,
    daily_limit: MAIL_DAILY_RECIPIENT_LIMIT,
    daily_cap: lim.safeCap,
    per_minute: lim.perMinute,
    paused: pausedNow ? { until: new Date(p.paused_until!).toISOString(), reason: p.pause_reason, kind: p.pause_kind === "refusal" ? "refusal" : "rate" } : null,
    desk_hold: hold,
    problems: problems.rows.map(
      (r): OutboxProblem => ({
        id: Number(r.id),
        status: r.status,
        kind: r.kind,
        subject: r.subject,
        recipients: r.recipients.length > 300 ? `${r.recipients.slice(0, 300)}…` : r.recipients,
        recipient_count: r.recipient_count,
        created_at: new Date(r.created_at).toISOString(),
        updated_at: new Date(r.updated_at).toISOString(),
        reason: r.last_error,
        can_retry: r.has_body,
      })
    ),
    problems_total: c?.problems ?? 0,
    waiting: waiting.rows.map(
      (r): OutboxWaiting => ({
        id: Number(r.id),
        status: r.status,
        kind: r.kind,
        priority: r.priority as MailPriority,
        subject: r.subject,
        recipients: r.recipients.length > 300 ? `${r.recipients.slice(0, 300)}…` : r.recipients,
        recipient_count: r.recipient_count,
        queued_at: new Date(r.queued_at).toISOString(),
        next_attempt_at: new Date(r.next_attempt_at).toISOString(),
        reason: r.last_error,
      })
    ),
  };
}

export class OutboxError extends Error {
  constructor(
    message: string,
    public status = 400
  ) {
    super(message);
  }
}

/** Retry a failed or uncertain message: queued again with the body it was built with, its counts from zero. Audited (unless `audited: false`, when the caller audits). */
export async function retryOutboxMessage(id: number, by: { actor: AuditActor; ip?: string | null }, opts: { audited?: boolean } = {}): Promise<{ was: string; kind: string; subject: string; recipient_count: number }> {
  const r = await pool().query<{ was: string; kind: string; subject: string; recipient_count: number }>(
    `WITH old AS (SELECT id, status FROM mail_outbox WHERE id = $1 FOR UPDATE)
     UPDATE mail_outbox m SET status = 'queued', next_attempt_at = now(), queued_at = now(), last_error = '', settle_checks = 0, attempts = 0, transient_attempts = 0,
            refusals = 0, refused_at = NULL, signin_failures = 0, claimed_by = NULL, claimed_at = NULL, posted_at = NULL, ledger_id = NULL,
            provider_op = '', provider_check_at = NULL, updated_at = now()
       FROM old WHERE m.id = old.id AND old.status IN ('failed', 'uncertain') AND m.mime IS NOT NULL
     RETURNING old.status AS was, m.kind, m.subject, m.recipient_count`,
    [id]
  );
  const row = r.rows[0];
  if (!row) throw new OutboxError("That email can't be retried: it was sent, discarded, or its body is gone.", 409);
  if (opts.audited !== false) {
    await audit({
      actor: by.actor,
      action: "settings.mail_outbox_retry",
      targetType: "settings",
      targetId: "mail",
      targetLabel: "Email outbox",
      details: { id, was: row.was, kind: row.kind, subject: row.subject.slice(0, 200), recipients: row.recipient_count },
      ip: by.ip ?? null,
    });
  }
  if (autoDrain()) kickOutbox();
  return row;
}

/** A Message-ID for a Resend: the same left part (a desk reply's token stays, so an answer still threads) and a new tail. */
function resentMessageId(old: string): string {
  const m = old.trim().match(/^<([^@<>\s]+)@([^<>\s]+)>$/);
  const tail = randomBytes(5).toString("hex");
  return m ? `<${m[1]}.r${tail}@${m[2]}>` : `<resend.${tail}@compassdocs.local>`;
}

/**
 * 1.25.0: Resend a message that was sent: a NEW row with the same body (and
 * a new Message-ID, so a mail system that already has the first copy does
 * not drop the second as a duplicate), queued at once by the way its route
 * goes now. The first row stays as it was. The page asks first: the
 * recipient gets it twice. Audited (unless `audited: false`, when the caller
 * audits).
 */
export async function resendOutboxMessage(id: number, by: { actor: AuditActor; ip?: string | null }, opts: { audited?: boolean } = {}): Promise<{ id: number; kind: string; subject: string; recipient_count: number }> {
  const src = (
    await pool().query<{ id: string; mime: string | null; status: string; kind: string; subject: string; recipients: string; rcpt: string[]; recipient_count: number; priority: number; message_id: string;
      ref_type: string | null; ref_id: string | null; route: string; from_addr: string; envelope_from: string; ticket_id: number | null; hd_mailbox_id: number | null; smtp_fallback: boolean; send_address_id: number | null; alt_from: string }>(
      "SELECT * FROM mail_outbox WHERE id = $1",
      [id]
    )
  ).rows[0];
  const b64 = src?.status === "sent" && src.mime ? openSecret(src.mime) : "";
  if (!src || !b64) throw new OutboxError(`That email can't be sent again: it wasn't sent, or its content is gone (a sent email's content is kept ${MAIL_SENT_BODY_KEEP_DAYS} days, a sign-in link's not at all).`, 409);
  const messageId = resentMessageId(src.message_id || mimeHeader(Buffer.from(b64, "base64"), "message-id"));
  const mime = replaceHeader(Buffer.from(b64, "base64"), ["message-id"], `Message-ID: ${messageId}`);
  const route: OutboxRoute = src.route === "desk" ? "desk" : "workspace";
  const transport = route === "desk" ? "graph" : await currentTransport();
  const r = await pool().query<{ id: string }>(
    `INSERT INTO mail_outbox (priority, kind, recipient_count, recipients, rcpt, subject, message_id, mime, size, ref_type, ref_id, status,
                              route, transport, from_addr, envelope_from, ticket_id, hd_mailbox_id, smtp_fallback, send_address_id, alt_from, resent_from)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'queued', $12, $13, $14, $15, $16, $17, $18, $19, $20, $21) RETURNING id`,
    [
      src.priority,
      src.kind,
      src.recipient_count,
      src.recipients,
      src.rcpt,
      src.subject,
      messageId,
      sealSecret(mime.toString("base64")),
      mime.length,
      src.ref_type,
      src.ref_id,
      route,
      transport,
      src.from_addr,
      src.envelope_from,
      src.ticket_id,
      src.hd_mailbox_id,
      src.smtp_fallback,
      src.send_address_id,
      src.alt_from,
      id,
    ]
  );
  const newId = Number(r.rows[0].id);
  if (UNDER_TEST) ownRows.add(newId);
  if (opts.audited !== false) {
    await audit({
      actor: by.actor,
      action: "settings.mail_outbox_resend",
      targetType: "settings",
      targetId: "mail",
      targetLabel: "Email outbox",
      details: { id, new_id: newId, kind: src.kind, subject: src.subject.slice(0, 200), recipients: src.recipient_count },
      ip: by.ip ?? null,
    });
  }
  if (autoDrain()) kickOutbox();
  return { id: newId, kind: src.kind, subject: src.subject, recipient_count: src.recipient_count };
}

/** How the Sent list's search box is read: "#1047" (or "1047") is a ticket number too. */
const likeOf = (v: string) => `%${v.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
const LIST_PAGE = 50;

/**
 * 1.25.0: the Outbox's Sent tab: every email (newest first, LIST_PAGE at a
 * time, `before` an id for the next page), searchable by recipient, subject
 * and ticket (#1047), filtered by where it stands. Never a body.
 */
export async function outboxList(query: OutboxListQuery = {}): Promise<OutboxList> {
  const q = (query.q ?? "").trim().slice(0, 200);
  // A ticket's number, or a workflow step's ("#1047-4").
  const ticket = parseTypedRef(q);
  const status = query.status ?? "all";
  const where: string[] = ["true"];
  const args: unknown[] = [];
  const arg = (v: unknown) => {
    args.push(v);
    return `$${args.length}`;
  };
  if (q) {
    const like = arg(likeOf(q));
    where.push(`(o.recipients ILIKE ${like} OR o.subject ILIKE ${like} OR o.from_addr ILIKE ${like}${ticket ? (ticket.kind === "number" ? ` OR t.number = ${arg(ticket.number)}` : ` OR t.step_ref = ${arg(ticket.ref)}`) : ""})`);
  }
  if (status === "sent") where.push("o.status = 'sent'");
  // Sent, and it came back or is delayed (the row's chip says which).
  else if (status === "bounced") where.push(BOUNCE_SQL.live("o"));
  else if (status === "problems") where.push("o.status IN ('failed', 'uncertain')");
  else if (status === "waiting") where.push("o.status IN ('queued', 'sending', 'accepted')");
  if (query.before && Number.isSafeInteger(query.before)) where.push(`o.id < ${arg(query.before)}`);
  let rows: OutboxRawListRow[];
  try {
    rows = (
      await pool().query<OutboxRawListRow>(
        `SELECT o.id, o.status, o.kind, o.subject, o.recipients, o.recipient_count, o.transport, o.route, o.from_addr, o.message_id, o.created_at, o.sent_at,
                o.attempts, CASE WHEN ${HELD_SQL.held("o")} THEN ${HELD_SQL.reason("o")} ELSE o.last_error END AS last_error, o.note,
                o.mime IS NOT NULL AS has_body, o.smtp_fallback, ${HELD_SQL.held("o")} AS held, t.number AS ticket_number, t.step_ref AS ticket_ref, ${BOUNCE_SQL.json("o")} AS bounce
           FROM mail_outbox o LEFT JOIN hd_tickets t ON t.id = o.ticket_id
          WHERE ${where.join(" AND ")}
          ORDER BY o.id DESC LIMIT ${LIST_PAGE + 1}`,
        args
      )
    ).rows;
  } catch (e) {
    // No helpdesk tables (they are made with the schema, so this is only a broken install): the same list without ticket numbers.
    if ((e as { code?: string }).code !== "42P01") throw e;
    rows = (
      await pool().query<OutboxRawListRow>(
        `SELECT o.*, o.last_error, o.mime IS NOT NULL AS has_body, false AS held, NULL::int AS ticket_number, NULL::text AS ticket_ref, ${BOUNCE_SQL.json("o")} AS bounce FROM mail_outbox o WHERE ${where.join(" AND ").replace(/ OR t\.(number|step_ref) = \$\d+/, "")} ORDER BY o.id DESC LIMIT ${LIST_PAGE + 1}`,
        args
      )
    ).rows;
  }
  const more = rows.length > LIST_PAGE;
  const page = rows.slice(0, LIST_PAGE);
  return {
    rows: page.map((r): OutboxListRow => {
      const st = r.status as OutboxStatus;
      const isHeld = r.held === true;
      return {
        id: Number(r.id),
        status: isHeld ? "held" : st,
        kind: r.kind,
        subject: r.subject,
        recipients: r.recipients.length > 300 ? `${r.recipients.slice(0, 300)}…` : r.recipients,
        recipient_count: r.recipient_count,
        transport: (r.transport || "") as OutboxListRow["transport"],
        route: r.route === "desk" ? "desk" : "workspace",
        from: r.from_addr,
        message_id: r.message_id,
        ticket_number: r.ticket_number == null ? null : Number(r.ticket_number),
        ticket_ref: r.ticket_ref || null,
        created_at: new Date(r.created_at).toISOString(),
        sent_at: r.sent_at ? new Date(r.sent_at).toISOString() : null,
        attempts: r.attempts,
        error: st === "sent" ? "" : r.last_error,
        note: r.note,
        bounce: outboxBounce(r.bounce),
        can_retry: r.has_body && (st === "failed" || st === "uncertain"),
        can_resend: r.has_body && st === "sent",
        can_discard: st === "failed" || st === "uncertain" || st === "queued",
      };
    }),
    more,
    next_before: more ? Number(page[page.length - 1].id) : null,
  };
}

interface OutboxRawListRow {
  id: string;
  status: string;
  kind: string;
  subject: string;
  recipients: string;
  recipient_count: number;
  transport: string;
  route: string;
  from_addr: string;
  message_id: string;
  created_at: Date;
  sent_at: Date | null;
  attempts: number;
  last_error: string;
  note: string;
  has_body: boolean;
  smtp_fallback: boolean;
  held: boolean;
  ticket_number: number | null;
  ticket_ref: string | null;
  bounce: unknown;
}

/** A row's bounce as the pages read it (BOUNCE_SQL.json), or null. Every field is checked: the text in it came from outside. */
export function outboxBounce(raw: unknown): OutboxBounce | null {
  const b = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  if (!b || (b.kind !== "failed" && b.kind !== "delayed")) return null;
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
  const at = new Date(text(b.at, 60));
  return {
    kind: b.kind,
    rcpt: Array.isArray(b.rcpt) ? b.rcpt.filter((a): a is string => typeof a === "string").slice(0, 50) : [],
    status: text(b.status, 12),
    reason: text(b.reason, 200),
    detail: text(b.detail, 300),
    at: Number.isNaN(at.getTime()) ? "" : at.toISOString(),
  };
}

/** Discard a failed, uncertain or waiting message: never sent, its body wiped. Audited. */
export async function discardOutboxMessage(id: number, by: { actor: AuditActor; ip?: string | null }): Promise<void> {
  const r = await pool().query<{ was: string; kind: string; subject: string; recipient_count: number }>(
    `WITH old AS (SELECT id, status FROM mail_outbox WHERE id = $1 FOR UPDATE)
     UPDATE mail_outbox m SET status = 'discarded', mime = NULL, claimed_by = NULL, claimed_at = NULL, updated_at = now()
       FROM old WHERE m.id = old.id AND old.status IN ('failed', 'uncertain', 'queued')
     RETURNING old.status AS was, m.kind, m.subject, m.recipient_count`,
    [id]
  );
  const row = r.rows[0];
  if (!row) throw new OutboxError("That email can't be discarded: it is being sent, or it was sent or discarded already.", 409);
  await audit({
    actor: by.actor,
    action: "settings.mail_outbox_discard",
    targetType: "settings",
    targetId: "mail",
    targetLabel: "Email outbox",
    details: { id, was: row.was, kind: row.kind, subject: row.subject.slice(0, 200), recipients: row.recipient_count },
    ip: by.ip ?? null,
  });
}

/**
 * Discard every message still waiting in the queue (not one being sent this
 * moment): never sent, bodies wiped. The way out before a switch to SMTP, or
 * of a queue an admin no longer wants. Audited once, with the count.
 */
export async function discardAllWaiting(by: { actor: AuditActor; ip?: string | null }): Promise<number> {
  const r = await pool().query<{ id: string }>(
    "UPDATE mail_outbox SET status = 'discarded', mime = NULL, updated_at = now() WHERE status = 'queued' RETURNING id"
  );
  const n = r.rowCount ?? 0;
  await audit({ actor: by.actor, action: "settings.mail_outbox_discard_all", targetType: "settings", targetId: "mail", targetLabel: "Email outbox", details: { discarded: n }, ip: by.ip ?? null });
  return n;
}

/** How many messages are still waiting (queued or being sent): the switch away from Microsoft 365 says so. */
export async function outboxWaiting(route?: OutboxRoute): Promise<number> {
  try {
    return (
      (
        await pool().query<{ n: number }>("SELECT count(*)::int AS n FROM mail_outbox WHERE status IN ('queued', 'sending') AND ($1::text IS NULL OR route = $1)", [route ?? null])
      ).rows[0]?.n ?? 0
    );
  } catch {
    return 0;
  }
}

/**
 * 1.20.32: the desk's Send again on a reply (lib/helpdesk/messages): every
 * copy of it that failed or may not have gone out is queued again with the
 * body it was built with. Answers how many; audited as the agent's.
 */
export async function resendForRef(
  ref: { type: string; id: number },
  by: { actor: AuditActor; ip?: string | null },
  /** The desk's ticket, for the audit row. */
  ticket?: { id: number; number: number; step_ref: string; subject?: string },
  /** 1.25.0: with nothing failed or uncertain, send the copies that went out again (the agent was asked first). */
  opts: { sent?: boolean } = {}
): Promise<number> {
  const rows = (
    await pool().query<{ id: string }>("SELECT id FROM mail_outbox WHERE ref_type = $1 AND ref_id = $2 AND status IN ('failed', 'uncertain') AND mime IS NOT NULL ORDER BY id", [ref.type, ref.id])
  ).rows;
  const done: { id: number; was: string }[] = [];
  for (const r of rows) {
    try {
      const row = await retryOutboxMessage(Number(r.id), by, { audited: false });
      done.push({ id: Number(r.id), was: row.was });
    } catch (e) {
      if (!(e instanceof OutboxError)) throw e;
    }
  }
  if (!done.length && opts.sent) {
    // The latest sent copy of each recipient list, once each (a reply and its Send again are one copy to the same people).
    const sent = (
      await pool().query<{ id: string }>(
        `SELECT DISTINCT ON (recipients) id FROM mail_outbox WHERE ref_type = $1 AND ref_id = $2 AND status = 'sent' AND mime IS NOT NULL ORDER BY recipients, id DESC`,
        [ref.type, ref.id]
      )
    ).rows;
    for (const r of sent) {
      try {
        await resendOutboxMessage(Number(r.id), by, { audited: false });
        done.push({ id: Number(r.id), was: "sent" });
      } catch (e) {
        if (!(e instanceof OutboxError)) throw e;
      }
    }
  }
  if (done.length) {
    await audit({
      actor: by.actor,
      action: "helpdesk.reply_mail_resent",
      targetType: ticket ? "helpdesk_ticket" : "settings",
      targetId: ticket ? ticket.id : "mail",
      targetLabel: ticket ? `${ticketRef(ticket)}${ticket.subject ? ` ${ticket.subject.slice(0, 120)}` : ""}` : "Email outbox",
      details: { ticket: ticket?.number ?? null, message: ref.id, emails: done.map((d) => d.id), was: done.map((d) => d.was) },
      ip: by.ip ?? null,
    });
  }
  return done.length;
}
