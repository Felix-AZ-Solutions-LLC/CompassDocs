// Helpdesk 1.20.7: "Send replies through Microsoft 365". A help address that
// lives on a connected mailbox can send its tickets' mail through Microsoft
// Graph as that mailbox (POST /users/{mailbox}/sendMail), so replies appear
// in the mailbox's Sent Items. A send-from address picked on the help
// address (lib/helpdesk/send-addresses) wins over it.
//
// The message is the same one SMTP would have carried: nodemailer builds
// the MIME (From, To, Cc, Reply-To with the ticket's plus tag, Subject with
// the thread reference, Message-ID, In-Reply-To, References, our own
// X-CompassDocs-Helpdesk and Auto-Submitted) and Graph takes it whole, as
// base64 text. Exchange may give the message a Message-ID of its own; the
// desk's threading does not depend on ours surviving (the reply address and
// the subject reference are read first, lib/helpdesk/inbound-parse
// findReplyToken). From is the help address: when that is an alias,
// Exchange rewrites it to the mailbox's main address unless the organisation
// has turned on sending from aliases (Set-OrganizationConfig
// -SendFromAliasEnabled $true; off by default). The page says so next to
// the option.
//
// 1.25.0: no silent fallback (D5, D6). A reply is no longer posted here on
// the spot with SMTP as the fallback: lib/helpdesk/email queues it in the
// outbox as a "desk" row and the outbox's worker posts it with the pieces
// below (lib/mail-outbox deliverDesk), which decides what each answer
// means (deskOutcome):
//
//   429, 5xx, no answer at sign-in   tried again through Microsoft 365
//   no answer after the post         uncertain: may have gone
//   sign-in refused, 401, 403, the mailbox gone, the connection removed
//                                    the desk's replies are held (banner,
//                                    one admin notice, Retry all)
//   too large for Graph, a refused recipient   this reply fails
//
// Going by SMTP instead is the help address's own explicit choice ("If
// Microsoft 365 fails, send by SMTP", hd_mailboxes.m365_smtp_fallback, off
// by default). The choice to send through Microsoft 365 at all lives on the
// help address too (hd_mailboxes.m365_send), so a disconnect and reconnect
// keeps it (D2). A refusal is still kept on the link (send_error), shown on
// the Email settings page and audited once per streak. Server-only.

import "server-only";
import nodemailer from "nodemailer";
import { audit } from "../../audit";
import { logEvent } from "../../log";
import { countMail } from "../../telemetry-hooks";
import { hq, hqOne } from "../db-core";
import type { HelpdeskOutgoingMail } from "../email";
import { M365Error, graph, m365Token, userPath, type M365Credentials } from "./graph";
import { getM365Config } from "./mail";

/** Graph refuses requests over about 4 MB; the MIME is sent as base64 (4/3 its size). */
export const M365_SEND_MAX_MIME = 2_900_000;

/** The mail as RFC 822 bytes, built by the same library that sends SMTP. */
export async function buildMime(m: HelpdeskOutgoingMail): Promise<Buffer> {
  const composer = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: "windows" });
  const info = await composer.sendMail({
    from: m.from,
    to: m.to,
    cc: m.cc,
    replyTo: m.replyTo,
    subject: m.subject,
    text: m.text,
    html: m.html,
    messageId: m.messageId,
    references: m.references,
    headers: m.headers,
  });
  return info.message as unknown as Buffer;
}

export interface DeskLink {
  mailbox_id: number;
  /** The help address. */
  address: string;
  m365_address: string;
  /** What Graph is asked by: the mailbox's object ID or sign-in name when one was given, else its address. */
  m365_user: string;
  send_error: string;
}

/** The sentence for a reply over Graph's size limit. */
export function tooLargeSentence(bytes: number): string {
  const mb = (n: number) => (n / 1_000_000).toFixed(1);
  return `This reply is ${mb(bytes)} MB, more than Microsoft 365 takes in one message (about ${mb(M365_SEND_MAX_MIME)} MB). Shorten it and send it again, or turn on "If Microsoft 365 fails, send by SMTP" for this help address.`;
}

export type DeskTarget =
  | { state: "ok"; link: DeskLink }
  /** The help address no longer sends through Microsoft 365 (turned off, a send-from address picked, or the address removed): its admin's explicit choice. */
  | { state: "not_chosen" }
  | { state: "not_connected" | "not_linked"; reason: string };

/**
 * Where a desk reply for help address `hdMailboxId` goes now: through the
 * mailbox it lives on; or nowhere yet, with the reason (it is held); or the
 * address no longer sends through Microsoft 365 at all.
 */
export async function deskSendTarget(hdMailboxId: number | null): Promise<DeskTarget> {
  if (!hdMailboxId) return { state: "not_chosen" };
  const r = await hqOne<{ address: string; m365_send: boolean; send_address_id: number | null; mailbox_id: number | null; send_error: string | null; m365_address: string | null; m365_user: string | null }>(
    `SELECT b.address, b.m365_send, b.send_address_id, l.mailbox_id, l.send_error, m.address AS m365_address, COALESCE(NULLIF(m.graph_id, ''), m.address) AS m365_user
       FROM hd_mailboxes b LEFT JOIN hd_m365_links l ON l.mailbox_id = b.id LEFT JOIN hd_m365_mailboxes m ON m.id = l.m365_mailbox_id
      WHERE b.id = $1`,
    [hdMailboxId]
  );
  if (!r || !r.m365_send || r.send_address_id) return { state: "not_chosen" };
  const c = await getM365Config();
  if (!(c.tenant && c.client_id && c.secret)) {
    return {
      state: "not_connected",
      reason: "The desk's Microsoft 365 connection was removed or can't be read, so replies can't be sent as the help mailbox. Connect it again under Desk settings, Email, Microsoft 365.",
    };
  }
  if (!r.mailbox_id || !r.m365_address || !r.m365_user) {
    return { state: "not_linked", reason: `${r.address} is no longer on a connected Microsoft 365 mailbox. Connect its mailbox again under Desk settings, Email, Microsoft 365.` };
  }
  return { state: "ok", link: { mailbox_id: r.mailbox_id, address: r.address, m365_address: r.m365_address, m365_user: r.m365_user, send_error: r.send_error ?? "" } };
}

async function credentials(): Promise<M365Credentials> {
  const c = await getM365Config();
  return { tenant: c.tenant, clientId: c.client_id, secret: c.secret };
}

/** The desk app's sign-in, on its own: whatever fails here, nothing was sent yet. */
export async function signInForDesk(): Promise<void> {
  await m365Token(await credentials());
}

/** 1.21.1: counted as mail sent or failed when telemetry is on. */
const post = (creds: M365Credentials, link: Pick<DeskLink, "m365_user">, mime: Buffer) =>
  graph(creds, { method: "POST", path: `${userPath(link.m365_user)}/sendMail`, text: { value: mime.toString("base64"), type: "text/plain" }, what: "send mail as this mailbox" }).then(
    (r) => {
      countMail("m365", true);
      return r;
    },
    (e: unknown) => {
      countMail("m365", false);
      throw e;
    }
  );

/** Post one reply's MIME to Graph as the help mailbox. Throws M365Error (deskOutcome reads it). */
export async function postDeskMime(link: DeskLink, mime: Buffer): Promise<void> {
  await post(await credentials(), link, mime);
}

/** What Microsoft said about a send, for the page and the banner: a 403 names the role to look at. */
const refusal = (e: M365Error) =>
  e.status === 403 ? "Microsoft 365 did not let the app send mail as this mailbox. Check that the Application Mail.Send role covers it (Limit access on this page)." : e.message;

export type DeskOutcome =
  | { kind: "hold"; code: string; reason: string }
  | { kind: "rate" | "transient"; reason: string; retryAfterMs: number | null }
  | { kind: "uncertain" }
  | { kind: "failed"; reason: string };

/**
 * 1.25.0: what a failed desk send means. `posted`: the request to send had
 * left (a missing answer may then mean it went). Anything that every reply
 * would get holds the desk; Microsoft being busy or broken is tried again;
 * a refusal of this one message fails it.
 */
export function deskOutcome(e: unknown, posted: boolean): DeskOutcome {
  if (!(e instanceof M365Error)) return posted ? { kind: "uncertain" } : { kind: "transient", reason: e instanceof Error ? e.message : String(e), retryAfterMs: null };
  const lc = e.code.toLowerCase();
  if (e.kind === "auth") return { kind: "hold", code: "signin", reason: e.message };
  if (!e.answered) {
    if (e.kind === "blocked") return { kind: "hold", code: "blocked", reason: e.message };
    return posted ? { kind: "uncertain" } : { kind: "transient", reason: e.message, retryAfterMs: null };
  }
  if (e.status === 429) return { kind: "rate", reason: e.message, retryAfterMs: e.retryAfterMs };
  if (e.status >= 500) return { kind: "transient", reason: e.message, retryAfterMs: e.retryAfterMs };
  if (e.status === 401) return { kind: "hold", code: "signin", reason: e.message };
  if (e.status === 403 || lc === "errorsendasdenied") return { kind: "hold", code: "forbidden", reason: refusal(e) };
  if (e.status === 404 || lc === "errorinvaliduser" || lc === "resourcenotfound" || lc === "mailboxnotenabledforrestapi" || lc === "mailboxnotsupportedforrestapi") {
    return { kind: "hold", code: "mailbox", reason: e.message };
  }
  if (e.kind === "blocked") return { kind: "hold", code: "blocked", reason: e.message };
  return { kind: "failed", reason: e.message };
}

/** Microsoft refused a reply: kept on the link for the page (audited once per streak). */
export async function recordDeskRefusal(link: Pick<DeskLink, "mailbox_id" | "address" | "m365_address">, error: string): Promise<void> {
  const text = error.replace(/\s+/g, " ").trim().slice(0, 500);
  const prev = await hqOne<{ was: string }>(
    `UPDATE hd_m365_links l SET send_error = $2, send_error_at = now(), updated_at = now() FROM (SELECT send_error FROM hd_m365_links WHERE mailbox_id = $1) old
      WHERE l.mailbox_id = $1 RETURNING old.send_error AS was`,
    [link.mailbox_id, text]
  );
  logEvent("warn", "helpdesk.m365_send_refused", { address: link.address, mailbox: link.m365_address, error: text });
  if (prev && prev.was === "") {
    await audit({
      actor: { name: "Microsoft 365 mail" },
      action: "helpdesk.m365.send_refused",
      targetType: "helpdesk_mailbox",
      targetId: link.mailbox_id,
      targetLabel: link.address,
      details: { address: link.address, mailbox: link.m365_address, error: text, fallback: "held" },
    });
  }
}

/** A reply went through: the refusal kept on the link is over. */
export async function clearDeskRefusal(link: Pick<DeskLink, "mailbox_id" | "send_error">): Promise<void> {
  if (link.send_error) await hq("UPDATE hd_m365_links SET send_error = '', send_error_at = NULL, updated_at = now() WHERE mailbox_id = $1", [link.mailbox_id]);
}

const quoteName = (name: string, address: string) => {
  const clean = name.replace(/["\r\n<>]/g, "").trim();
  return clean ? `"${clean}" <${address}>` : address;
};

/**
 * The Email settings page's "Send test" for a help address that sends
 * through Microsoft 365: a short mail to `to`, exactly as a reply would
 * leave. No fallback: Microsoft's refusal is the answer. Null when the
 * address does not send through Microsoft 365 (the SMTP test applies).
 */
export async function sendM365TestMail(box: { id: number; address: string; name: string }, to: string): Promise<{ ok: boolean; from: string; error?: string } | null> {
  const target = await deskSendTarget(box.id);
  if (target.state !== "ok") return null;
  const link = target.link;
  const line = `This test was sent through Microsoft 365 as ${link.m365_address}. Replies about tickets on ${box.address} go out the same way and appear in that mailbox's Sent Items.`;
  const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  try {
    const mime = await buildMime({
      to,
      from: quoteName(box.name, box.address),
      replyTo: box.address,
      subject: `Test from ${box.address}`,
      text: `${line}\n\nIf it reached you, the address is set up. Nothing was added to the desk.`,
      html: `<p>${esc(line)}</p><p>If it reached you, the address is set up. Nothing was added to the desk.</p>`,
      headers: { "Auto-Submitted": "auto-generated", "X-CompassDocs-Helpdesk": "1" },
    });
    await post(await credentials(), link, mime);
  } catch (e) {
    const error = e instanceof M365Error ? refusal(e) : "The test could not be sent.";
    if (e instanceof M365Error && e.answered && e.status !== 429 && e.status < 500) await recordDeskRefusal(link, error).catch(() => {});
    return { ok: false, from: link.m365_address, error };
  }
  await clearDeskRefusal(link).catch(() => {});
  // A test that went through is as good a sign as a reply that did: what waited for it may go now.
  await (await import("../../mail-outbox")).liftDeskHold({ onlyIfHeld: true }).catch(() => {});
  return { ok: true, from: link.m365_address };
}
