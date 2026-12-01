// 1.20.31: how the workspace's outgoing email is sent, and the Microsoft 365
// half of it (the SMTP half stays lib/smtp-config). One choice for the whole
// workspace, `mail_method`: "smtp" (the default, everything as before) or
// "m365". Both configurations stay stored whichever is chosen, so switching
// back loses nothing.
//
// The Microsoft 365 configuration is settings-table keys like the SMTP
// one: the tenant, the app registration's client ID, its client secret
// (`mail_m365_client_secret`, one of lib/db's SENSITIVE_SETTINGS: sealed
// with the master key on write, write-only to the page), the one sending
// mailbox, an optional display name for From, and what is known about the
// app from its own token (the tenant it signs in to, its enterprise
// application's object ID, whether Entra granted it Mail.Send). The
// one-click setup (enterprise overlay, ee/workspace-mail-setup) also stores
// the secret's end date, for the warning before it expires.
//
// Every save signs in with the credentials first (a refusal refuses the
// save, in Microsoft's words made plain, lib/mail-m365-shared); the
// one-click setup may save before Microsoft has finished activating a new
// app (verify: false). Audited: settings.mail_method (the choice),
// settings.mail_m365 (the configuration: what changed, never the secret),
// settings.mail_m365_secret (a stored secret replaced). Server-only.
//
// 1.21.5: a third method, Azure Communication Services ("acs", lib/mail-acs),
// is the operator's choice (COMPASSDOCS_MAIL_TRANSPORT=acs, lib/mail-acs-config)
// and wins over the stored one while it is set: Settings shows it read-only
// ("Email is sent by CompassDocs Cloud" in cloud mode) and refuses a switch.
// What stays the workspace's is its reply address (`mail_reply_to`): ACS sends
// from the platform's MailFrom address, which takes no replies, so a message
// that names no Reply-To of its own gets this one. Audited as
// settings.mail_reply_to.

import "server-only";
import { getSetting, setSetting, pool } from "./db";
import { audit, type AuditActor } from "./audit";
import { enterpriseLicensed } from "./ee";
import { getSmtpConfig, smtpConfigured, smtpFromPlatform } from "./smtp-config";
import { M365Error, m365TestBase, m365Token } from "./helpdesk/m365/graph";
import { isGuid } from "./helpdesk/m365-mail-shared";
import {
  MAIL_M365_MAX_MIME,
  bareAddress,
  cleanFromName,
  cleanGraphUser,
  cleanSendingMailbox,
  mailM365Problem,
  type MailM365Check,
  type MailM365Input,
  type MailM365View,
  type ChosenMailMethod,
  type MailMethod,
  type MailView,
} from "./mail-m365-shared";
import { m365SendSentence } from "./mail-m365-errors";
import { acsConfig, acsSelected, isBareAddress } from "./mail-acs-config";
import { isCloud } from "./cloud";

const KEYS = {
  method: "mail_method",
  tenant: "mail_m365_tenant",
  clientId: "mail_m365_client_id",
  secret: "mail_m365_client_secret",
  mailbox: "mail_m365_mailbox",
  graphUser: "mail_m365_graph_user",
  secretKeyId: "mail_m365_secret_key_id",
  createdApp: "mail_m365_created_app",
  fromName: "mail_m365_from_name",
  setup: "mail_m365_setup",
  secretExpires: "mail_m365_secret_expires",
  spObjectId: "mail_m365_sp_object_id",
  entraSend: "mail_m365_entra_send",
  check: "mail_m365_check",
  // 1.21.5: where replies go when email leaves from a sender that takes none (Azure Communication Services).
  // 1.25.0: every email that names no Reply-To of its own gets it, whatever the method.
  replyTo: "mail_reply_to",
  // 1.25.0: the SMTP envelope sender (Return-Path) for every email: bounces and out-of-office replies go here.
  bounce: "mail_bounce_address",
  // 1.25.0: the one-click setup saved Microsoft 365 before Microsoft had activated it; the next passing check switches.
  switchPending: "mail_m365_switch_pending",
  // 1.25.0: the SMTP server refused an envelope sender ({ address, error, at }): it is not tried again until the settings change.
  envelopeRefused: "smtp_envelope_refused",
  // 1.25.0: the domain of the desk's Message-IDs, fixed the first time one is made, so a transport switch never splits a thread.
  threadDomain: "mail_thread_domain",
} as const;

/** Every settings key this module writes (tests put them back). */
export const MAIL_CONFIG_KEYS: readonly string[] = Object.values(KEYS);

export class MailConfigError extends Error {
  constructor(
    message: string,
    public status = 400,
    public code = "",
    /** code "confirm": what changes with the switch, for the page to ask about first. */
    public warnings: string[] = []
  ) {
    super(message);
  }
}

export interface MailActor {
  actor: AuditActor;
  ip?: string | null;
}

export interface M365SendConfig {
  tenant: string;
  clientId: string;
  /** '' = none stored (or unreadable). Never sent to the page. */
  secret: string;
  /** A sealed secret is stored but can't be opened: the server's secret key changed. */
  secretUnreadable: boolean;
  /** The primary email address: the From. */
  mailbox: string;
  /** The sign-in name or object ID Graph is asked by, when it is not the address ('' = the address). */
  graphUser: string;
  /** The Entra id (keyId) of the secret Set up with Microsoft made, so the next run can remove it. */
  secretKeyId: string;
  /** The client ID of the app Set up with Microsoft created ('' when the app was made elsewhere). */
  createdApp: string;
  fromName: string;
  setup: "manual" | "one_click" | "";
  secretExpires: string;
  spObjectId: string;
  entraSend: boolean | null;
  lastCheck: MailM365Check | null;
}

export async function getMailMethod(): Promise<MailMethod> {
  // 1.21.5: the operator's choice wins (lib/mail-acs-config); the stored one is kept for when it is unset.
  if (acsSelected()) return "acs";
  return (await getSetting(KEYS.method)) === "m365" ? "m365" : "smtp";
}

/** 1.21.5: email goes through Azure Communication Services, so the way it is sent is not the admin's to change. */
export const ACS_MANAGED = "Email is sent by CompassDocs Cloud, so how it is sent can't be changed here.";
const ACS_OPERATOR = "Email is sent through Azure Communication Services (COMPASSDOCS_MAIL_TRANSPORT=acs), so how it is sent can't be changed here.";

/** 1.21.5: the workspace's reply address ('' = none set). */
export async function getWorkspaceReplyTo(): Promise<string> {
  return ((await getSetting(KEYS.replyTo)) ?? "").trim();
}

/** Where replies go through ACS: the workspace's reply address, else COMPASSDOCS_ACS_REPLY_TO ('' = nowhere named). */
export async function effectiveReplyTo(): Promise<string> {
  return (await getWorkspaceReplyTo()) || acsConfig()?.replyTo || "";
}

/** 1.25.0: the helpdesk's default help address, lower-cased ('' when the desk lists none, or has no tables). */
async function defaultHelpAddress(): Promise<string> {
  try {
    const r = await pool().query<{ address: string }>("SELECT address FROM hd_mailboxes ORDER BY is_default DESC, position, id LIMIT 1");
    return (r.rows[0]?.address ?? "").trim().toLowerCase();
  } catch {
    return "";
  }
}

/**
 * 1.25.0: where answers to an email that names no Reply-To of its own go
 * (notifications, digests, sign-in links, reports), on every method: the
 * workspace's reply address, else the platform's (ACS), else the
 * helpdesk's default help address. '' when none is known, and only then do
 * answers go to the From address (by SMTP, the relay's mailbox).
 */
export async function workspaceReplyTo(): Promise<string> {
  return (await getWorkspaceReplyTo()) || (acsSelected() ? (acsConfig()?.replyTo ?? "") : "") || (await defaultHelpAddress());
}

/** 1.25.0: the bounce address ('' = none set: each email's help address, else the reply address). */
export async function getBounceAddress(): Promise<string> {
  return ((await getSetting(KEYS.bounce)) ?? "").trim().toLowerCase();
}

/** 1.25.0: save (or, with '', clear) the bounce address. Audited. Answers whether it changed. */
export async function saveBounceAddress(raw: unknown, by: MailActor): Promise<boolean> {
  const v = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (v.length > 254) throw new MailConfigError("That address is too long.");
  if (v && !isBareAddress(v)) throw new MailConfigError("Enter one email address for bounces, such as bounces@yourcompany.com, or leave it empty.");
  const was = await getBounceAddress();
  if (was === v) return false;
  await setSetting(KEYS.bounce, v);
  // A new address is worth trying even where an older one was refused.
  await setSetting(KEYS.envelopeRefused, "");
  await audit({ actor: by.actor, action: "settings.mail_bounce_address", targetType: "settings", targetId: "mail", targetLabel: "Email", details: { from: was || null, to: v || null }, ip: by.ip ?? null });
  return true;
}

export interface EnvelopeRefusal {
  address: string;
  error: string;
  at: string;
}

/** 1.25.0: the envelope sender the SMTP server last refused, if any. */
export async function envelopeRefusal(): Promise<EnvelopeRefusal | null> {
  try {
    const v = JSON.parse((await getSetting(KEYS.envelopeRefused)) || "null");
    return v && typeof v.address === "string" && v.address ? { address: v.address, error: String(v.error ?? ""), at: String(v.at ?? "") } : null;
  } catch {
    return null;
  }
}

/** 1.25.0: the SMTP server refused `address` as the envelope sender: mail goes with the From's until the settings change. */
export async function recordEnvelopeRefusal(address: string, error: string): Promise<void> {
  const was = await envelopeRefusal();
  if (was?.address === address) return;
  await setSetting(KEYS.envelopeRefused, JSON.stringify({ address, error: error.replace(/\s+/g, " ").trim().slice(0, 300), at: new Date().toISOString() }));
  await audit({ actor: { name: "Email" }, action: "settings.mail_bounce_refused", targetType: "settings", targetId: "mail", targetLabel: "Email", details: { address, error: error.slice(0, 300) } }).catch(() => {});
}

/** 1.25.0: the SMTP settings changed: the next email tries the bounce address again. */
export async function clearEnvelopeRefusal(): Promise<void> {
  if (await envelopeRefusal()) await setSetting(KEYS.envelopeRefused, "");
}

/**
 * 1.25.0: the SMTP envelope sender (Return-Path) for one email, where
 * bounces, delay notices and most out-of-office replies go: the bounce
 * address, else the help address the email is about, else the reply
 * address. Never chosen to be the relay's From. '' only when none of those
 * is known (or the server refused the one that would be used), and the
 * From is the envelope sender then, as before 1.25.0.
 */
export async function envelopeSenderFor(helpAddress?: string | null): Promise<string> {
  const help = typeof helpAddress === "string" && isBareAddress(helpAddress.trim()) ? helpAddress.trim().toLowerCase() : "";
  const pick = (await getBounceAddress()) || help || bareAddress(await workspaceReplyTo());
  if (!pick) return "";
  return (await envelopeRefusal())?.address === pick ? "" : pick;
}

/**
 * 1.25.0: the domain of the desk's Message-IDs (<hd.TOKEN.…@domain> and the
 * thread's root). Fixed the first time one is made, from the address mail
 * went out from then (what earlier mail of open tickets already carries), so
 * switching how mail is sent never changes a thread's root (D10).
 */
export async function mailThreadDomain(fromAddress: string): Promise<string> {
  const saved = ((await getSetting(KEYS.threadDomain)) ?? "").trim().toLowerCase();
  if (saved) return saved;
  const d = (fromAddress.match(/@([A-Za-z0-9.-]+)/)?.[1] ?? "").toLowerCase();
  if (!d) return "compassdocs.local";
  await pool().query("INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING", [KEYS.threadDomain, d]);
  return ((await getSetting(KEYS.threadDomain)) ?? "").trim().toLowerCase() || d;
}

/** Save (or, with '', clear) the workspace's reply address. Audited. Answers whether it changed. */
export async function saveWorkspaceReplyTo(raw: unknown, by: MailActor): Promise<boolean> {
  const v = typeof raw === "string" ? raw.trim() : "";
  if (v.length > 254) throw new MailConfigError("That address is too long.");
  if (v && !isBareAddress(v)) throw new MailConfigError("Enter one email address for replies, such as help@yourcompany.com, or leave it empty.");
  const was = await getWorkspaceReplyTo();
  if (was === v) return false;
  await setSetting(KEYS.replyTo, v);
  await audit({ actor: by.actor, action: "settings.mail_reply_to", targetType: "settings", targetId: "mail", targetLabel: "Email", details: { from: was || null, to: v || null }, ip: by.ip ?? null });
  return true;
}

export async function getM365SendConfig(): Promise<M365SendConfig> {
  const [tenant, clientId, secret, sealed, mailbox, fromName, setup, secretExpires, spObjectId, entraSend, check, graphUser, secretKeyId, createdApp] = await Promise.all([
    getSetting(KEYS.tenant),
    getSetting(KEYS.clientId),
    getSetting(KEYS.secret).catch(() => ""),
    pool()
      .query<{ value: string }>("SELECT value FROM settings WHERE key = $1", [KEYS.secret])
      .then((r) => r.rows[0]?.value ?? "", () => ""),
    getSetting(KEYS.mailbox),
    getSetting(KEYS.fromName),
    getSetting(KEYS.setup),
    getSetting(KEYS.secretExpires),
    getSetting(KEYS.spObjectId),
    getSetting(KEYS.entraSend),
    getSetting(KEYS.check),
    getSetting(KEYS.graphUser),
    getSetting(KEYS.secretKeyId),
    getSetting(KEYS.createdApp),
  ]);
  // A row is there but it does not open (lib/secretbox answers ''): the master key it was sealed with is gone.
  const secretUnreadable = Boolean(sealed) && !secret;
  let lastCheck: MailM365Check | null = null;
  try {
    const v = check ? JSON.parse(check) : null;
    if (v && typeof v.at === "string" && typeof v.ok === "boolean" && typeof v.message === "string") {
      lastCheck = { at: v.at, ok: v.ok, message: v.message, limited: typeof v.limited === "boolean" ? v.limited : null, other: typeof v.other === "string" ? v.other : "" };
    }
  } catch {
    lastCheck = null;
  }
  return {
    tenant: tenant?.trim() || "",
    clientId: clientId?.trim() || "",
    secret: secret || "",
    secretUnreadable,
    mailbox: mailbox?.trim() || "",
    graphUser: graphUser?.trim() || "",
    secretKeyId: secretKeyId?.trim() || "",
    createdApp: createdApp?.trim() || "",
    fromName: fromName?.trim() || "",
    setup: setup === "one_click" || setup === "manual" ? setup : "",
    secretExpires: secretExpires?.trim() || "",
    spObjectId: spObjectId?.trim() || "",
    entraSend: entraSend === "1" ? true : entraSend === "0" ? false : null,
    lastCheck,
  };
}

/**
 * Complete enough to send. A secret that is stored but unreadable counts:
 * sends then fail with SECRET_UNREADABLE instead of being skipped as
 * "not set up", so the admin hears about it.
 */
export function m365SendConfigured(c: Pick<M365SendConfig, "tenant" | "clientId" | "secret" | "mailbox"> & { secretUnreadable?: boolean }): boolean {
  return Boolean(c.tenant && c.clientId && (c.secret || c.secretUnreadable) && c.mailbox);
}

export const SECRET_UNREADABLE = "The stored client secret can't be read: the server's secret key changed. Paste the client secret again.";

/** What Graph is asked by for the sending mailbox: its sign-in name or object ID when given, else its address. */
export const graphUserOf = (c: Pick<M365SendConfig, "mailbox" | "graphUser">) => c.graphUser || c.mailbox;

/** Whether `method`'s configuration is complete enough to send. */
export async function methodConfigured(method: MailMethod): Promise<boolean> {
  if (method === "acs") return acsConfig() !== null;
  return method === "m365" ? m365SendConfigured(await getM365SendConfig()) : smtpConfigured(await getSmtpConfig());
}

/** Whether the workspace can send email at all: the CHOSEN method is set up. Every "is email on?" check asks this. */
export async function mailConfigured(): Promise<boolean> {
  return methodConfigured(await getMailMethod());
}

/**
 * The workspace's own From for the chosen method ('' when it is not set
 * up): the SMTP From address, or the Microsoft 365 sending mailbox under
 * its display name.
 */
export async function workspaceFrom(): Promise<string> {
  const method = await getMailMethod();
  // 1.21.5: the platform's MailFrom address; its display name is the sender username's, set in Azure.
  if (method === "acs") return acsConfig()?.sender ?? "";
  if (method === "m365") {
    const c = await getM365SendConfig();
    if (!m365SendConfigured(c)) return "";
    const name = cleanFromName(c.fromName);
    return name ? `"${name}" <${c.mailbox}>` : c.mailbox;
  }
  const s = await getSmtpConfig();
  return smtpConfigured(s) ? s.from : "";
}

/** Set up with Microsoft can run here: an Enterprise build with a current licence. */
export async function oneClickMailAvailable(): Promise<boolean> {
  try {
    return await enterpriseLicensed();
  } catch {
    return false;
  }
}

export function m365View(c: M365SendConfig): MailM365View {
  return {
    tenant: c.tenant,
    client_id: c.clientId,
    has_secret: Boolean(c.secret) || c.secretUnreadable,
    secret_unreadable: c.secretUnreadable,
    mailbox: c.mailbox,
    graph_user: c.graphUser,
    from_name: c.fromName,
    setup: c.setup,
    secret_expires: c.secretExpires,
    sp_object_id: c.spObjectId,
    entra_send: c.entraSend,
    configured: m365SendConfigured(c),
    last_check: c.lastCheck,
  };
}

export async function mailView(): Promise<MailView> {
  const [method, smtp, m365, oneClick] = await Promise.all([getMailMethod(), getSmtpConfig(), getM365SendConfig(), oneClickMailAvailable()]);
  const smtpOk = smtpConfigured(smtp);
  const acs = method === "acs" ? acsConfig() : null;
  return {
    method,
    configured: method === "acs" ? acs !== null : method === "m365" ? m365SendConfigured(m365) : smtpOk,
    acs:
      method === "acs"
        ? {
            sender: acs?.sender ?? "",
            endpoint_host: acs ? new URL(acs.endpoint).host : "",
            auth: acs?.auth.kind === "key" ? "connection_string" : "managed_identity",
            reply_to: await getWorkspaceReplyTo(),
            reply_to_default: acs?.replyTo ?? "",
            per_minute: acs?.perMinute ?? 0,
            per_hour: acs?.perHour ?? 0,
            cloud: isCloud(),
          }
        : null,
    // 1.21.0: `platform`: set by the platform (cloud mode), shown read-only.
    smtp: { host: smtp.host, port: smtp.port, secure: smtp.secure, user: smtp.user, has_pass: Boolean(smtp.pass), from: smtp.from, configured: smtpOk, platform: smtpFromPlatform() },
    m365: m365View(m365),
    one_click: oneClick ? "available" : "enterprise",
    test_base: m365TestBase(),
    // 1.25.0: where answers and bounces go, on every method (D7), and a switch waiting for its first passing check (D4).
    replies: {
      reply_to: await getWorkspaceReplyTo(),
      reply_to_used: await workspaceReplyTo(),
      bounce: await getBounceAddress(),
      envelope_refused: await envelopeRefusal(),
    },
    switch_pending: await m365SwitchPending(),
  };
}

/**
 * What changes for people when email starts going out through Microsoft 365
 * from `mailbox` (the saved one when omitted): the From of the workspace's
 * mail, the helpdesk's send-from addresses (never used through Microsoft
 * 365, see lib/helpdesk/email), and the size limit that scheduled exports
 * and newsletters with files run into. Empty when nothing changes or the
 * switch is to SMTP.
 */
export async function methodSwitchWarnings(target: MailMethod, mailbox?: string): Promise<string[]> {
  if (target !== "m365") return [await switchSentence("smtp"), ...(await smtpSwitchWarnings())];
  const mb = (cleanSendingMailbox(mailbox) ?? (await getM365SendConfig()).mailbox).toLowerCase();
  if (!mb) return [await switchSentence("m365", mailbox)];
  // 1.25.0 (D3): the first sentence always says what the switch does, so the page always asks.
  const out: string[] = [await switchSentence("m365", mb)];
  try {
    const r = (await pool().query<{ n: number }>(
      `SELECT count(*)::int AS n FROM hd_mailboxes b JOIN hd_send_addresses a ON a.id = b.send_address_id WHERE lower(a.address) <> $1`,
      [mb]
    )).rows;
    const n = r[0]?.n ?? 0;
    if (n > 0) {
      out.push(
        `${n === 1 ? "1 help address sends" : `${n} help addresses send`} replies from a send-from address. Through Microsoft 365, desk replies go out from ${mb} under the help address's name, and answers still come back to the help address. For replies that leave as the help address itself, connect its mailbox under Desk settings → Email → Microsoft 365.`
      );
    }
  } catch {
    /* no helpdesk tables: nothing to say */
  }
  let exports = 0;
  try {
    const { listExportPresets } = await import("./directory-export-config");
    exports = (await listExportPresets()).filter((p) => p.schedule.frequency !== "off" && p.schedule.recipients.length).length;
  } catch {
    exports = 0;
  }
  const files = await pool()
    .query<{ n: number }>("SELECT count(DISTINCT f.newsletter_id)::int AS n FROM newsletter_files f JOIN newsletters n ON n.id = f.newsletter_id WHERE n.status <> 'sent'")
    .then((r) => r.rows, () => [{ n: 0 }]);
  if (exports || (files[0]?.n ?? 0)) {
    const mb2 = (MAIL_M365_MAX_MIME / 1_000_000).toFixed(1);
    out.push(
      `Through Microsoft 365 one email can be at most ${mb2} MB with its attachments.${exports ? ` ${exports === 1 ? "A scheduled directory export is" : `${exports} scheduled directory exports are`} emailed as an attachment: a larger one is not sent, and its run log says why.` : ""}${(files[0]?.n ?? 0) ? " Newsletters with attached files over that size are not sent." : ""}`
    );
  }
  return out;
}

/**
 * 1.25.0 (D3): the sentence every switch opens with, what changes for
 * everyone: all email goes the other way, from the other address. Help
 * addresses that send through the desk's own Microsoft 365 connection are
 * not affected, and it says so when there are any.
 */
async function switchSentence(target: ChosenMailMethod, mailbox?: string): Promise<string> {
  const smtp = await getSmtpConfig();
  const smtpFrom = smtpConfigured(smtp) ? bareAddress(smtp.from) : "";
  const mb = (cleanSendingMailbox(mailbox) ?? (await getM365SendConfig()).mailbox).toLowerCase();
  const what = "All email from CompassDocs (notifications, reminders, digests, newsletters, sign-in links and helpdesk replies)";
  const sentence =
    target === "smtp"
      ? `${what} goes out by SMTP${smtpFrom ? ` from ${smtpFrom}` : ""} instead of through Microsoft 365${mb ? ` as ${mb}` : ""}.`
      : `${what} goes out through Microsoft 365${mb ? ` as ${mb}` : ""} instead of by SMTP${smtpFrom ? ` from ${smtpFrom}` : ""}.`;
  let desk = 0;
  try {
    desk =
      (
        await pool().query<{ n: number }>(
          "SELECT count(*)::int AS n FROM hd_mailboxes b JOIN hd_m365_links l ON l.mailbox_id = b.id WHERE b.m365_send AND b.send_address_id IS NULL"
        )
      ).rows[0]?.n ?? 0;
  } catch {
    desk = 0;
  }
  return desk
    ? `${sentence} ${desk === 1 ? "The help address that sends" : `The ${desk} help addresses that send`} through the desk's own Microsoft 365 connection ${desk === 1 ? "keeps" : "keep"} doing so.`
    : sentence;
}

/**
 * 1.20.32: switching to SMTP with mail still waiting in the Microsoft 365
 * outbox (lib/mail-outbox). The simplest behaviour that loses nothing and
 * sends nothing twice: the waiting messages go out by SMTP after the switch
 * (From the SMTP From, to the same people, as they were built), and the
 * admin can discard them under Outbox first. Failed and uncertain ones stay
 * in the list for Retry (by the method chosen then) or Discard.
 */
async function smtpSwitchWarnings(): Promise<string[]> {
  if ((await getMailMethod()) !== "m365") return [];
  const { outboxWaiting } = await import("./mail-outbox");
  // 1.25.0: only what waits for the workspace's Microsoft 365 (desk replies keep their own way).
  const n = await outboxWaiting("workspace");
  if (!n) return [];
  const smtp = await getSmtpConfig();
  const from = smtpConfigured(smtp) ? ` from ${bareAddress(smtp.from)}` : "";
  return [
    `${n === 1 ? "1 email is" : `${n} emails are`} still waiting in the Microsoft 365 outbox. After the switch ${n === 1 ? "it goes" : "they go"} out by SMTP${from}. To drop ${n === 1 ? "it" : "them"} instead, discard ${n === 1 ? "it" : "them"} under Outbox first.`,
  ];
}

/**
 * Choose how mail is sent. Refused (409) when that method is not set up:
 * nothing would go out; and (409, code "confirm", with the warnings) until
 * `confirm` is true. 1.25.0 (D3): every switch asks first, since every
 * switch changes how all email goes out (methodSwitchWarnings always opens
 * with that sentence); only `force` (tests, the server's own repair) skips it.
 */
export async function setMailMethod(method: MailMethod, by: MailActor, opts: { force?: boolean; confirm?: boolean } = {}): Promise<boolean> {
  if (acsSelected()) throw new MailConfigError(isCloud() ? ACS_MANAGED : ACS_OPERATOR, 409, "cloud_managed");
  const from = await getMailMethod();
  if (from === method) return false;
  if (!opts.force && !(await methodConfigured(method))) {
    throw new MailConfigError(method === "m365" ? "Set up Microsoft 365 first: nothing could be sent with it yet." : "Set up SMTP first: nothing could be sent with it yet.", 409, "not_set_up");
  }
  if (!opts.force && !opts.confirm) {
    const warnings = await methodSwitchWarnings(method);
    if (warnings.length) throw new MailConfigError("Switching changes how some email goes out. Confirm to switch.", 409, "confirm", warnings);
  }
  await setSetting(KEYS.method, method);
  await setSetting(KEYS.switchPending, "");
  await audit({ actor: by.actor, action: "settings.mail_method", targetType: "settings", targetId: "mail", targetLabel: "Email", details: { from, to: method }, ip: by.ip ?? null });
  // 1.20.32: whatever waits in the outbox goes now, by the method chosen (lib/mail-outbox).
  await (await import("./mail-outbox")).resumeOutbox().catch(() => {});
  return true;
}

/** What a token says about the app, kept for the page (which lock-down commands apply). */
async function recordTokenFacts(claims: { tid: string; oid: string; roles: string[] }): Promise<void> {
  if (claims.oid && isGuid(claims.oid)) await setSetting(KEYS.spObjectId, claims.oid);
  await setSetting(KEYS.entraSend, entraGrantsSend(claims.roles) ? "1" : "0");
}

/** Mail.Send (or a wider mail permission that includes sending) granted in Entra: the app reaches every mailbox. */
export function entraGrantsSend(roles: readonly string[]): boolean {
  return roles.some((r) => r === "Mail.Send" || r === "Mail.Send.All" || r === "Mail-Advanced.ReadWrite.All");
}

/** Keep the outcome of a check (diagnostics, Check connection), and what the token said, for the page. */
export async function recordM365Check(check: MailM365Check, claims?: { tid: string; oid: string; roles: string[] } | null): Promise<void> {
  await setSetting(KEYS.check, JSON.stringify(check));
  if (claims) await recordTokenFacts(claims).catch(() => {});
}

export interface SaveM365Options {
  setup?: "manual" | "one_click";
  /** false: save without signing in (the one-click setup, while Microsoft is still activating a new app). */
  verify?: boolean;
  /** The one-click setup: the tenant the app was made in, its service principal and the secret's end date. */
  tenantId?: string;
  spObjectId?: string;
  secretExpires?: string;
  /** After a good save, choose Microsoft 365 for the workspace's mail. */
  use?: boolean;
  /** The admin saw methodSwitchWarnings and confirmed. */
  confirm?: boolean;
  /** The one-click setup: the Entra id of the secret it made, and whether it created the app. */
  secretKeyId?: string;
  createdApp?: boolean;
  /**
   * 1.25.0 (D4): with verify: false, the admin asked for Microsoft 365 (and
   * confirmed the switch) but Microsoft has not activated the app yet: the
   * next Check connection that passes switches (completePendingM365Switch).
   */
  switchWhenVerified?: boolean;
}

/**
 * Save the Microsoft 365 configuration, after signing in with it (unless
 * verify: false). An empty secret keeps the stored one while the tenant
 * and the client ID are unchanged. The tenant kept is the one the token
 * signs in to. Answers the page's view of it, and whether it signed in.
 */
export async function saveM365SendConfig(raw: MailM365Input, by: MailActor, opts: SaveM365Options = {}): Promise<{ view: MailM365View; verified: boolean; changed: string[]; method_changed: boolean }> {
  const cur = await getM365SendConfig();
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const tenantTyped = str(raw.tenant).toLowerCase();
  const clientId = str(raw.client_id).toLowerCase();
  const appSame = Boolean(cur.secret) && cur.clientId === clientId && (cur.tenant === tenantTyped || !tenantTyped);
  const mailboxTyped = cleanSendingMailbox(raw.mailbox) ?? "";
  const graphUserTyped = raw.graph_user === undefined ? cur.graphUser : cleanGraphUser(raw.graph_user);
  // Where mail comes from is part of what the secret vouches for: a new sending mailbox takes the secret again.
  const sameApp = appSame && mailboxTyped === cur.mailbox && graphUserTyped === cur.graphUser;
  if (appSame && !sameApp && !str(raw.secret)) {
    throw new MailConfigError("Enter the client secret again to change the sending mailbox (or run Set up with Microsoft). Whoever changes where email comes from must hold the app's secret.", 400, "secret_needed");
  }
  if (cur.secretUnreadable && !str(raw.secret)) throw new MailConfigError(SECRET_UNREADABLE, 400, "secret_needed");
  const problem = mailM365Problem({ ...raw, tenant: tenantTyped || (sameApp ? cur.tenant : ""), client_id: clientId }, sameApp);
  if (problem) throw new MailConfigError(problem);
  const secret = str(raw.secret) || cur.secret;
  const mailbox = mailboxTyped;
  const graphUser = graphUserTyped;
  if (opts.use && !opts.confirm && (await getMailMethod()) !== "m365") {
    const warnings = await methodSwitchWarnings("m365", mailbox);
    if (warnings.length) throw new MailConfigError("Switching changes how some email goes out. Confirm to switch.", 409, "confirm", warnings);
  }
  const fromName = raw.from_name === undefined ? cur.fromName : cleanFromName(raw.from_name);
  let tenant = tenantTyped || cur.tenant;
  const setup = opts.setup ?? "manual";
  if (setup === "one_click") {
    const tid = (opts.tenantId ?? "").trim().toLowerCase();
    if (!isGuid(tid) || tenant !== tid) throw new MailConfigError("The app registration's tenant must be the ID of the tenant it was created in.");
  }

  let verified = false;
  let claims: { tid: string; oid: string; roles: string[] } | null = null;
  if (opts.verify !== false) {
    try {
      claims = (await m365Token({ tenant, clientId, secret }, true)).claims;
      verified = true;
      if (claims.tid) tenant = claims.tid;
    } catch (e) {
      if (e instanceof M365Error) throw new MailConfigError(m365SendSentence(e, mailbox), e.kind === "auth" ? 409 : 502, e.kind === "auth" ? "signin" : "unreachable");
      throw e;
    }
  }

  const changed: string[] = [];
  if (cur.tenant !== tenant) changed.push("tenant");
  if (cur.clientId !== clientId) changed.push("client_id");
  if (cur.secret !== secret) changed.push("secret");
  if (cur.mailbox !== mailbox) changed.push("mailbox");
  if (cur.graphUser !== graphUser) changed.push("graph_user");
  if (cur.fromName !== fromName) changed.push("from_name");
  const appChanged = changed.includes("tenant") || changed.includes("client_id");

  const writes: [string, string][] = [
    [KEYS.tenant, tenant],
    [KEYS.clientId, clientId],
    [KEYS.mailbox, mailbox],
    [KEYS.graphUser, graphUser],
    [KEYS.fromName, fromName],
    [KEYS.setup, changed.length || !cur.setup ? setup : cur.setup],
  ];
  if (cur.secret !== secret) writes.push([KEYS.secret, secret]);
  // The end date is known for a secret the one-click setup made; a secret pasted by hand has none here.
  if (opts.secretExpires !== undefined) writes.push([KEYS.secretExpires, opts.secretExpires]);
  else if (cur.secret !== secret) writes.push([KEYS.secretExpires, ""]);
  // The secret's id in Entra is known only for one the one-click setup made; a secret pasted by hand forgets it.
  if (opts.secretKeyId !== undefined) writes.push([KEYS.secretKeyId, opts.secretKeyId]);
  else if (cur.secret !== secret) writes.push([KEYS.secretKeyId, ""]);
  if (opts.createdApp) writes.push([KEYS.createdApp, clientId]);
  else if (appChanged) writes.push([KEYS.createdApp, ""]);
  if (claims) {
    if (claims.oid && isGuid(claims.oid)) writes.push([KEYS.spObjectId, claims.oid]);
    writes.push([KEYS.entraSend, entraGrantsSend(claims.roles) ? "1" : "0"]);
  } else if (appChanged) {
    writes.push([KEYS.spObjectId, isGuid(opts.spObjectId ?? "") ? opts.spObjectId!.toLowerCase() : ""], [KEYS.entraSend, ""]);
  }
  // A check of another app or mailbox says nothing about this one.
  if (appChanged || changed.includes("mailbox") || changed.includes("secret")) writes.push([KEYS.check, ""]);
  for (const [k, v] of writes) await setSetting(k, v);

  await audit({
    actor: by.actor,
    action: "settings.mail_m365",
    targetType: "settings",
    targetId: "mail",
    targetLabel: "Email: Microsoft 365",
    // What changed, the tenant, app and mailbox; never the secret.
    details: { created: !cur.clientId, changed, tenant, client_id: clientId, mailbox, setup, verified, entra_send: claims ? entraGrantsSend(claims.roles) : null, ...(opts.secretExpires ? { secret_expires: opts.secretExpires } : {}) },
    ip: by.ip ?? null,
  });
  if (cur.secret && cur.secret !== secret) {
    await audit({
      actor: by.actor,
      action: "settings.mail_m365_secret",
      targetType: "settings",
      targetId: "mail",
      targetLabel: "Email: Microsoft 365",
      details: { client_id: clientId, setup, ...(opts.secretExpires ? { secret_expires: opts.secretExpires } : {}) },
      ip: by.ip ?? null,
    });
  }
  let methodChanged = false;
  // 1.25.0 (D4): saved before Microsoft activated the app: remember the switch the admin asked for, for the next passing check.
  const pending = opts.verify === false && opts.switchWhenVerified === true && !opts.use && (await getMailMethod()) !== "m365";
  await setSetting(KEYS.switchPending, pending ? "1" : "");
  if (opts.use) methodChanged = await setMailMethod("m365", by, { confirm: true });
  // 1.20.32: new settings may be what a paused outbox was waiting for: try again now.
  else await (await import("./mail-outbox")).resumeOutbox({ onlyRefusal: true }).catch(() => {});
  return { view: m365View(await getM365SendConfig()), verified, changed, method_changed: methodChanged };
}

/** 1.25.0 (D4): a switch to Microsoft 365 waits for its first passing check. */
export async function m365SwitchPending(): Promise<boolean> {
  return (await getSetting(KEYS.switchPending)) === "1" && (await getMailMethod()) !== "m365";
}

/**
 * 1.25.0 (D4): Check connection passed after a one-click setup that saved
 * before Microsoft had activated the app: make Microsoft 365 the way mail is
 * sent now, as the admin asked when the setup started (and confirmed the
 * switch's warnings then). Answers whether it switched. Audited as any
 * switch (settings.mail_method), with `after: "check"`.
 */
export async function completePendingM365Switch(by: MailActor): Promise<boolean> {
  if ((await getSetting(KEYS.switchPending)) !== "1") return false;
  await setSetting(KEYS.switchPending, "");
  if (acsSelected() || (await getMailMethod()) === "m365") return false;
  return setMailMethod("m365", by, { confirm: true });
}

/** What the one-click setup must know before it touches Entra: the app this workspace already uses, if any. */
export async function m365SendSetupState(): Promise<{ tenant: string; clientId: string; mailbox: string; secretKeyId: string; createdApp: string; entraSend: boolean | null }> {
  const c = await getM365SendConfig();
  return { tenant: c.tenant, clientId: c.clientId, mailbox: c.mailbox, secretKeyId: c.secretKeyId, createdApp: c.createdApp, entraSend: c.entraSend };
}
