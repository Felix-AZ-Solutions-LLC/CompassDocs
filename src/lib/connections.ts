// Settings → Connections (1.24.0): the server half. Every connection to
// Microsoft or Google, read from the settings each feature's own page keeps,
// for the person asking. Read-only; nothing here signs in anywhere or calls
// a vendor. A row the person could not open is not in the answer at all (the
// Integrations hub rule): settings rows need the page's settings section,
// desk rows a licensed helpdesk and the desk's settings.manage.
//
// Microsoft is up to six app registrations in the customer's own Entra
// tenant, each with a client secret Entra lets live 24 months at most:
// single sign-on (and SCIM, made from the same app), directory sync,
// workspace email, the desk's help mailboxes, Intune and the Teams bot. A
// one-click setup records the secret's expiry when it mints it; a secret
// pasted by hand has none on record ("Expiry not recorded").
//
// Google is the OAuth client for sign-in, a custom SAML app (its signing
// certificate's end date is read from the certificate), the Workspace
// directory sync's service account, Google Chat webhooks, Google's SMTP
// relay for outgoing mail, and Cloud Storage as a backup destination.
//
// Server-only.

import "server-only";
import { X509Certificate } from "node:crypto";
import { getSetting } from "./db";
import { reachableSettingsSections } from "./auth";
import { featureEnabled } from "./ee";
import { isCloud } from "./cloud";
import type { SessionUser } from "./types";
import {
  UNKNOWN_EXPIRY_HELP,
  entraCredentialsHref,
  expiringKeys,
  expiryDay,
  type ConnectionExpiry,
  type ConnectionRow,
  type ConnectionsView,
} from "./connections-shared";

export const CONNECTIONS_SECTION = "/admin/connections";

/**
 * Intune's own app registration's secret expiry (1.24.0): written by the
 * one-click setup (ee/intune-setup) as {"client_id", "expires"}, and used
 * only while Intune still signs in as that client, so a secret entered by
 * hand later for another app never shows the old date.
 */
export const INTUNE_SECRET_EXPIRES_SETTING = "intune_secret_expires";

/** Intune's recorded expiry for `clientId`, or null. */
export function intuneExpiryFor(raw: string | null | undefined, clientId: string): string | null {
  try {
    const v = JSON.parse(String(raw ?? ""));
    if (typeof v?.client_id !== "string" || v.client_id.toLowerCase() !== clientId.trim().toLowerCase()) return null;
    return expiryDay(typeof v.expires === "string" ? v.expires : "");
  } catch {
    return null;
  }
}

const secret = (date: string | null | undefined, help = UNKNOWN_EXPIRY_HELP): ConnectionExpiry => {
  const d = expiryDay(date);
  return d ? { kind: "date", date: d, what: "Client secret" } : { kind: "unknown", date: null, what: "Client secret", help };
};

/** A PEM or bare base64 certificate's last day (YYYY-MM-DD), or null when it doesn't parse. */
export function certificateEnd(pemOrB64: string): string | null {
  const raw = pemOrB64.trim();
  if (!raw) return null;
  const pem = raw.includes("BEGIN CERTIFICATE") ? raw : `-----BEGIN CERTIFICATE-----\n${raw.replace(/\s+/g, "").replace(/(.{64})/g, "$1\n")}\n-----END CERTIFICATE-----`;
  try {
    const end = new Date(new X509Certificate(pem).validTo);
    return Number.isNaN(end.getTime()) ? null : end.toISOString().slice(0, 10);
  } catch {
    return null;
  }
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const GOOGLE_SMTP = new Set(["smtp-relay.gmail.com", "smtp.gmail.com"]);
const GCS_HOST = "storage.googleapis.com";

/** Every connection the person may open, in page order, with the ones to warn about. */
export async function connectionsView(user: SessionUser, now: Date = new Date()): Promise<ConnectionsView> {
  const reach = new Set(await reachableSettingsSections(user));
  const may = (section: string) => reach.has(section);
  let desk = false;
  try {
    if (await featureEnabled("helpdesk")) desk = await (await import("./helpdesk/roles")).hdCan(user, "settings.manage");
  } catch {
    desk = false;
  }

  const microsoft: ConnectionRow[] = [];
  const google: ConnectionRow[] = [];
  const add = async (list: ConnectionRow[], allowed: boolean, read: () => Promise<ConnectionRow>, fallback: Pick<ConnectionRow, "key" | "vendor" | "name" | "purpose" | "href">) => {
    if (!allowed) return;
    try {
      list.push(await read());
    } catch (e) {
      console.error(`[connections] ${fallback.key}:`, e instanceof Error ? e.message : e);
      list.push({ ...fallback, status: "attention", facts: "", note: "Couldn't read its settings. Open it to check.", expiry: null, vendorHref: null });
    }
  };

  // --- Microsoft ---------------------------------------------------------------------------------

  const { getSsoConfig } = await import("./sso-config");
  const sso = may("/admin/sso") ? await getSsoConfig() : null;

  const msSso = { key: "ms_sso", vendor: "microsoft", name: "Single sign-on", purpose: "Sign in with Microsoft, and SCIM provisioning when it was set up from the same app.", href: "/admin/sso#oidc" } as const;
  await add(microsoft, may("/admin/sso"), async () => {
    const c = sso!;
    const entra = c.vendor === "microsoft" && !c.authority;
    if (!entra || !c.clientId || !c.tenant) {
      return { ...msSso, status: "not_set_up", facts: c.vendor === "google" ? "Sign-in uses Google." : c.authority ? "Sign-in uses another OIDC provider." : "", note: "", expiry: null, vendorHref: null };
    }
    return {
      ...msSso,
      status: c.clientSecret ? "connected" : "attention",
      facts: `Tenant ${c.tenant} · app ${c.clientId}${c.enabled ? "" : " · not on the sign-in page"}`,
      note: c.clientSecret ? "" : "No client secret is saved.",
      expiry: secret(await getSetting("sso_secret_expires")),
      vendorHref: entraCredentialsHref(c.clientId),
    };
  }, msSso);

  const msDir = { key: "ms_directory", vendor: "microsoft", name: "Directory sync", purpose: "People, photos and groups from Microsoft 365 into the directory.", href: "/admin/directory/sync" } as const;
  await add(microsoft, may("/admin/directory"), async () => {
    const { getDirectoryGraphConfig, getDirectorySyncStatus } = await import("./directory-config");
    const [c, last, exp] = await Promise.all([getDirectoryGraphConfig(), getDirectorySyncStatus(), getSetting("directory_graph_secret_expires")]);
    if (!c.tenant || !c.clientId || !c.clientSecret) return { ...msDir, status: "not_set_up", facts: "", note: "", expiry: null, vendorHref: null };
    const failed = last && last.ok === false;
    return {
      ...msDir,
      status: failed ? "attention" : "connected",
      facts: `Tenant ${c.tenant} · app ${c.clientId}${last?.ok && typeof last.count === "number" ? ` · ${plural(last.count, "person", "people")} at the last sync` : ""}`,
      note: failed ? last?.error || "The last sync failed." : "",
      expiry: secret(exp),
      vendorHref: entraCredentialsHref(c.clientId),
    };
  }, msDir);

  const msMail = { key: "ms_workspace_mail", vendor: "microsoft", name: "Workspace email", purpose: "Notifications, digests and sign-in links sent from a Microsoft 365 mailbox.", href: "/admin/notifications/email#microsoft-365" } as const;
  await add(microsoft, may("/admin/notifications"), async () => {
    const { getM365SendConfig, m365SendConfigured } = await import("./mail-config");
    const c = await getM365SendConfig();
    if (!c.clientId || !c.tenant) return { ...msMail, status: "not_set_up", facts: "", note: "", expiry: null, vendorHref: null };
    const ok = m365SendConfigured(c) && !c.secretUnreadable;
    return {
      ...msMail,
      status: ok ? "connected" : "attention",
      facts: `${c.mailbox || "No mailbox"} · app ${c.clientId}`,
      note: c.secretUnreadable ? "The saved secret can't be opened: the server's secret key changed. Enter it again." : ok ? "" : "Not fully set up.",
      expiry: secret(c.secretExpires),
      vendorHref: entraCredentialsHref(c.clientId),
    };
  }, msMail);

  const msHelp = { key: "ms_help_mailboxes", vendor: "microsoft", name: "Help mailboxes", purpose: "The desk reads its help addresses straight from Microsoft 365.", href: "/desk/settings/email#microsoft-365" } as const;
  await add(microsoft, desk, async () => {
    const { getM365Config } = await import("./helpdesk/m365/mail");
    const c = await getM365Config();
    if (!c.tenant || !c.client_id) return { ...msHelp, status: "not_set_up", facts: "", note: "", expiry: null, vendorHref: null };
    return {
      ...msHelp,
      status: c.secret ? (c.verified ? "connected" : "attention") : "attention",
      facts: `Tenant ${c.tenant} · app ${c.client_id}`,
      note: !c.secret ? "No client secret is saved." : c.verified ? "" : "Microsoft hasn't confirmed the app yet. Open it and press Test.",
      expiry: secret(c.secret_expires),
      vendorHref: entraCredentialsHref(c.client_id),
    };
  }, msHelp);

  const msIntune = { key: "ms_intune", vendor: "microsoft", name: "Microsoft Intune", purpose: "Devices from Intune for the desk's asset lookups.", href: "/desk/settings/integrations/intune" } as const;
  await add(microsoft, desk, async () => {
    const { getAssetSettings } = await import("./helpdesk/assets");
    const it = (await getAssetSettings()).intune;
    if (!it?.on) return { ...msIntune, status: "not_set_up", facts: "", note: "", expiry: null, vendorHref: null };
    if (!it.secret) {
      // An install from before 1.20.2 signs Intune in with the directory sync's app: its secret is that one.
      return { ...msIntune, status: "attention", facts: "Uses the directory sync app", note: "Intune needs an app registration of its own.", expiry: null, vendorHref: null };
    }
    return {
      ...msIntune,
      status: "connected",
      facts: `Tenant ${it.tenant ?? ""} · app ${it.client_id ?? ""}`,
      note: "",
      expiry: secret(intuneExpiryFor(await getSetting(INTUNE_SECRET_EXPIRES_SETTING), it.client_id ?? "")),
      vendorHref: entraCredentialsHref(it.client_id ?? ""),
    };
  }, msIntune);

  const msTeams = { key: "ms_teams_bot", vendor: "microsoft", name: "Teams bot", purpose: "The desk's bot in Microsoft Teams: raise requests, approvals and replies.", href: "/desk/settings/integrations/chat" } as const;
  await add(microsoft, desk, async () => {
    const { getChatSettings } = await import("./helpdesk/chat/settings");
    const t = (await getChatSettings()).teams;
    if (!t.app_id || !t.secret) return { ...msTeams, status: "not_set_up", facts: "", note: "", expiry: null, vendorHref: null };
    return {
      ...msTeams,
      status: "connected",
      facts: `Bot app ${t.app_id}${t.tenant_id ? ` · tenant ${t.tenant_id}` : ""}`,
      note: "",
      expiry: secret(null, "The bot's secret is entered by hand, so CompassDocs doesn't know when it expires. Entra shows it on the bot app's Certificates & secrets page."),
      vendorHref: entraCredentialsHref(t.app_id),
    };
  }, msTeams);

  // --- Google ------------------------------------------------------------------------------------

  const gSso = { key: "google_sso", vendor: "google", name: "Sign in with Google", purpose: "Single sign-on through an OAuth client in your Google Cloud project.", href: "/admin/sso#oidc" } as const;
  await add(google, may("/admin/sso"), async () => {
    const c = sso!;
    if (c.vendor !== "google" || !c.clientId) return { ...gSso, status: "not_set_up", facts: c.vendor === "microsoft" && !c.authority && c.clientId ? "Sign-in uses Microsoft." : "", note: "", expiry: null, vendorHref: null };
    const domains = c.allowedDomains;
    return {
      ...gSso,
      status: c.clientSecret ? "connected" : "attention",
      facts: `${domains.length ? domains.join(", ") : "Any domain"} · client ${c.clientId}${c.enabled ? "" : " · not on the sign-in page"}`,
      note: c.clientSecret ? (domains.length ? "" : "No Workspace domain: Google can't offer only your accounts.") : "No client secret is saved.",
      expiry: { kind: "none", date: null, what: "Client secret" },
      vendorHref: "https://console.cloud.google.com/auth/clients",
    };
  }, gSso);

  const gSaml = { key: "google_saml", vendor: "google", name: "Google SAML app", purpose: "Single sign-on through a custom SAML app in the Google Admin console.", href: "/admin/sso#saml" } as const;
  await add(google, may("/admin/sso"), async () => {
    const { getSamlConfig, samlCertBody } = await import("./saml-config");
    const c = await getSamlConfig();
    const isGoogle = /^https:\/\/accounts\.google\.com\/o\/saml2(\?|$)/.test(c.idpIssuer.trim());
    if (!isGoogle) return { ...gSaml, status: "not_set_up", facts: c.idpIssuer ? "SAML uses another identity provider." : "", note: "", expiry: null, vendorHref: null };
    const end = certificateEnd(c.idpCert);
    // Set up (switched on or not): the sign-on URL, the issuer and a certificate.
    const complete = Boolean(c.idpSsoUrl && c.idpIssuer && samlCertBody(c.idpCert));
    return {
      ...gSaml,
      status: complete ? "connected" : "attention",
      facts: `${c.allowedDomains.length ? c.allowedDomains.join(", ") : "Any domain"}${c.enabled ? "" : " · not on the sign-in page"}`,
      note: complete ? "" : "Not fully set up.",
      expiry: end ? { kind: "date", date: end, what: "Signing certificate" } : { kind: "unknown", date: null, what: "Signing certificate", help: "The certificate doesn't parse. Download the metadata from Google again." },
      vendorHref: "https://admin.google.com/ac/apps/unified",
    };
  }, gSaml);

  const gDir = { key: "google_directory", vendor: "google", name: "Directory sync", purpose: "People and groups from Google Workspace into the directory.", href: "/admin/directory/sync#google" } as const;
  await add(google, may("/admin/directory"), async () => {
    const { getDirectoryGoogleConfig, getGoogleSyncStatus, googleDirectoryConfigured, serviceAccountClientId } = await import("./directory-google-config");
    const [c, last] = await Promise.all([getDirectoryGoogleConfig(), getGoogleSyncStatus()]);
    if (!googleDirectoryConfigured(c)) return { ...gDir, status: "not_set_up", facts: "", note: "", expiry: null, vendorHref: null };
    const failed = last && last.ok === false;
    return {
      ...gDir,
      status: failed ? "attention" : "connected",
      facts: `As ${c.adminEmail} · service account ${serviceAccountClientId(c.serviceAccount) || "key"}${last?.ok && typeof last.count === "number" ? ` · ${plural(last.count, "person", "people")} at the last sync` : ""}`,
      note: failed ? last?.error || "The last sync failed." : "",
      expiry: {
        kind: "unknown",
        date: null,
        what: "Service account key",
        help: "Service account keys don't expire unless your organization's policy gives them a lifetime. Google Cloud shows it on the service account's Keys tab.",
      },
      vendorHref: "https://console.cloud.google.com/iam-admin/serviceaccounts",
    };
  }, gDir);

  const gChat = { key: "google_chat", vendor: "google", name: "Google Chat webhooks", purpose: "Approval and policy notices posted to Google Chat spaces.", href: "/admin/notifications#webhooks" } as const;
  await add(google, may("/admin/notifications"), async () => {
    const { listWebhooks } = await import("./db");
    const hooks = (await listWebhooks()).filter((h) => h.format === "google_chat");
    if (!hooks.length) return { ...gChat, status: "not_set_up", facts: "", note: "", expiry: null, vendorHref: null };
    const failing = hooks.filter((h) => h.enabled === 1 && (h.last_status ?? "").startsWith("failed"));
    return {
      ...gChat,
      status: failing.length ? "attention" : "connected",
      facts: `${plural(hooks.length, "webhook")}: ${hooks.map((h) => h.name || "Unnamed").join(", ")}`,
      note: failing.length ? `${plural(failing.length, "webhook")} failed the last delivery.` : "",
      expiry: null,
      vendorHref: null,
    };
  }, gChat);

  const gSmtp = { key: "google_smtp", vendor: "google", name: "Gmail SMTP relay", purpose: "Outgoing email through Google Workspace's SMTP relay.", href: "/admin/notifications/email#smtp" } as const;
  await add(google, may("/admin/notifications") && !isCloud(), async () => {
    const { getSmtpConfig, smtpConfigured } = await import("./smtp-config");
    const c = await getSmtpConfig();
    if (!GOOGLE_SMTP.has(c.host.trim().toLowerCase())) return { ...gSmtp, status: "not_set_up", facts: "", note: "", expiry: null, vendorHref: null };
    return {
      ...gSmtp,
      status: smtpConfigured(c) ? "connected" : "attention",
      facts: `${c.host}:${c.port} · from ${c.from || "no From address"}`,
      note: smtpConfigured(c) ? "" : "Not fully set up.",
      expiry: null,
      vendorHref: "https://admin.google.com/ac/apps/gmail/routing",
    };
  }, gSmtp);

  const gGcs = { key: "google_gcs", vendor: "google", name: "Cloud Storage backups", purpose: "Every backup mirrored to a Google Cloud Storage bucket.", href: "/admin/backups#destinations" } as const;
  await add(google, may("/admin/backups") && !isCloud(), async () => {
    const { getS3Config } = await import("./backup-config");
    const { isGcsEndpoint } = await import("./backup-s3");
    const c = await getS3Config();
    if (!c || !isGcsEndpoint(c.endpoint)) return { ...gGcs, status: "not_set_up", facts: "", note: "", expiry: null, vendorHref: null };
    return {
      ...gGcs,
      status: "connected",
      facts: `Bucket ${c.bucket}${c.prefix ? `/${c.prefix}` : ""} · HMAC key ${c.accessKeyId.slice(0, 8)}…`,
      note: "",
      expiry: { kind: "none", date: null, what: "HMAC key" },
      vendorHref: "https://console.cloud.google.com/storage/settings;tab=interoperability",
    };
  }, gGcs);

  return { microsoft, google, expiring: expiringKeys([...microsoft, ...google], now) };
}
