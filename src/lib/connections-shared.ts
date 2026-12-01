// Settings → Connections (1.24.0, Google Workspace parity R1): the client-safe
// half. One row per connection CompassDocs has to Microsoft or Google, as the
// page shows it: what it is for, whether it is set up, its tenant or client,
// and the expiry of the secret, key or certificate it signs in with. The
// server half (lib/connections) reads each from the settings its own page
// keeps; this module holds the shapes and the expiry rules. Pure.
//
// Read-only in R1: each row links to the page that manages it ("Renew" there
// when the secret is close to expiry). The Microsoft track's one "Renew
// secrets" action and Connect for Google come in later releases.

export type ConnectionVendor = "microsoft" | "google";

export type ConnectionKey =
  // Microsoft: the up to six Entra app registrations, each with its own secret.
  | "ms_sso"
  | "ms_directory"
  | "ms_workspace_mail"
  | "ms_help_mailboxes"
  | "ms_intune"
  | "ms_teams_bot"
  // Google
  | "google_sso"
  | "google_saml"
  | "google_directory"
  | "google_chat"
  | "google_smtp"
  | "google_gcs";

export type ConnectionStatus = "connected" | "not_set_up" | "attention";

/** Where a credential's expiry stands: known (a date), not recorded (typed by hand), or none (it doesn't expire). */
export type ExpiryKind = "date" | "unknown" | "none";

export interface ConnectionExpiry {
  kind: ExpiryKind;
  /** YYYY-MM-DD when kind is "date". */
  date: string | null;
  /** What expires, in words ("Client secret", "Signing certificate", "Service account key"). */
  what: string;
  /** For "unknown": where to find it, in a sentence (the chip's tooltip and the row's note). */
  help?: string;
}

export interface ConnectionRow {
  key: ConnectionKey;
  vendor: ConnectionVendor;
  /** "Single sign-on", "Directory sync" … */
  name: string;
  /** One sentence: what it is for. */
  purpose: string;
  status: ConnectionStatus;
  /** One fact line (the tenant, the client ID, a count), "" when there is none. */
  facts: string;
  /** Why it needs a look (attention), "" otherwise. */
  note: string;
  expiry: ConnectionExpiry | null;
  /** The page that manages it (its renew link). */
  href: string;
  /** The vendor's own page for its credential (Entra's Certificates & secrets), when known. */
  vendorHref: string | null;
}

export interface ConnectionsView {
  microsoft: ConnectionRow[];
  google: ConnectionRow[];
  /** The rows whose credential expires within EXPIRY_WARN_DAYS or has expired, most urgent first (keys). */
  expiring: ConnectionKey[];
}

/** From this many days before expiry a secret is "Expires soon" (and the page's notice names it). */
export const EXPIRY_WARN_DAYS = 30;

const DAY_MS = 86_400_000;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** "2027-03-14" from a stored expiry ("2027-03-14" or an ISO time), or null when it isn't one. */
export function expiryDay(raw: string | null | undefined): string | null {
  const v = String(raw ?? "").trim().slice(0, 10);
  if (!ISO_DAY.test(v)) return null;
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? null : v;
}

/** Whole days from `now`'s UTC day to `day` (negative once it has passed). */
export function daysUntil(day: string, now: Date): number {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((Date.parse(`${day}T00:00:00Z`) - today) / DAY_MS);
}

export type ExpiryState = "expired" | "soon" | "ok" | "unknown" | "none";

/** Where an expiry stands today. The day itself still works: it is "soon" (0 days), and "expired" from the day after. */
export function expiryState(e: ConnectionExpiry | null, now: Date): ExpiryState {
  if (!e) return "none";
  if (e.kind === "none") return "none";
  if (e.kind === "unknown" || !e.date) return "unknown";
  const d = daysUntil(e.date, now);
  if (d < 0) return "expired";
  if (d <= EXPIRY_WARN_DAYS) return "soon";
  return "ok";
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "14 Mar 2027" (UTC). */
export function shortDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** The expiry chip's words and tone (STYLEGUIDE §Status chips). */
export function expiryChip(e: ConnectionExpiry | null, now: Date): { tone: "ok" | "warn" | "error" | "neutral"; text: string } | null {
  const s = expiryState(e, now);
  if (!e) return null;
  if (s === "none") return { tone: "neutral", text: "Doesn't expire" };
  if (s === "unknown") return { tone: "neutral", text: "Expiry not recorded" };
  const d = daysUntil(e.date!, now);
  if (s === "expired") return { tone: "error", text: `Expired ${shortDay(e.date!)}` };
  if (s === "soon") return { tone: "warn", text: d === 0 ? "Expires today" : `Expires in ${d} ${d === 1 ? "day" : "days"}` };
  return { tone: "ok", text: `Expires ${shortDay(e.date!)}` };
}

/** The rows to warn about, most urgent first: expired, then the nearest expiry. */
export function expiringKeys(rows: ConnectionRow[], now: Date): ConnectionKey[] {
  return rows
    .filter((r) => r.status !== "not_set_up" && ["expired", "soon"].includes(expiryState(r.expiry, now)))
    .sort((a, b) => Date.parse(a.expiry!.date!) - Date.parse(b.expiry!.date!))
    .map((r) => r.key);
}

/** Entra's Certificates & secrets page for an app registration, by its application (client) ID. */
export function entraCredentialsHref(clientId: string): string | null {
  const id = clientId.trim().toLowerCase();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)
    ? `https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationMenuBlade/~/Credentials/appId/${id}`
    : null;
}

/** "A secret entered by hand: its expiry is on the app's Certificates & secrets page in Entra." */
export const UNKNOWN_EXPIRY_HELP =
  "Entered by hand, so CompassDocs doesn't know when it expires. Entra shows it on the app's Certificates & secrets page; Microsoft allows 24 months at most.";
