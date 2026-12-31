// Appearance & workspace settings — pure types, defaults, and validators.
// This module has NO server-only imports so it is safe to import from client
// components. The DB-backed read/write helpers live in `settings-store.ts`.

import { DEFAULT_DARK_STYLE, sanitizeDarkStyle, type DarkStyle } from "./dark-style";
import { DEFAULT_LOGO_LOOK, isLogoLook, type LogoLook } from "./logo-look";

export type DateFormat = "medium" | "long" | "iso" | "us" | "eu";
export type TimeFormat = "12h" | "24h";

/**
 * How the bundled reverse proxy terminates TLS for the custom domain:
 * - `auto`     — automatic HTTPS via Let's Encrypt (public domain required)
 * - `internal` — self-signed cert from Caddy's internal CA (LAN / testing)
 * - `custom`   — bring your own certificate (PEM)
 * - `off`      — plain HTTP only (terminate TLS elsewhere, e.g. a load balancer)
 */
export type TlsMode = "auto" | "internal" | "custom" | "off";
export const TLS_MODES: TlsMode[] = ["auto", "internal", "custom", "off"];

/**
 * When the session cookie is marked `Secure` (HTTPS-only). Browsers never send a
 * Secure cookie back over plain HTTP, so getting this wrong causes a login loop.
 * - `auto`   — match the request: Secure over HTTPS, not over plain HTTP. Safe
 *              default that "just works" whether or not you've set up TLS yet.
 * - `always` — always require HTTPS (strict). Choose this once you have a cert.
 * - `never`  — never mark Secure (plain-HTTP-only deployments).
 */
export type SecureCookieMode = "auto" | "always" | "never";
export const SECURE_COOKIE_MODES: SecureCookieMode[] = ["auto", "always", "never"];

export interface AppSettings {
  /** Displayed in the bar across the top, login screen, and browser title. */
  company_name: string;
  /** Optional logo (an image URL or a data: URL). Empty → default compass mark. */
  logo_url: string;
  /** How the logo sits in the bar across the top (1.33.0, lib/logo-look). */
  logo_look: LogoLook;
  /** The full word logo the bar can show in place of the name. "" = none. Set by its upload only (lib/brand-logo). */
  wordmark_url: string;
  /** Workspace accent color (hex) — re-tints the whole compass palette. */
  accent_color: string;
  /**
   * The dark style (1.20.35, lib/dark-style) for everyone who has not chosen
   * their own, and for the portal, the help centre and sign-in pages.
   */
  dark_style: DarkStyle;
  /**
   * IANA timezone used to render absolute timestamps (e.g. "America/New_York").
   * The workspace's in a stored value; the viewer's own once settingsForUser
   * (lib/format) has resolved it for a person (lib/zone).
   */
  timezone: string;
  /**
   * Set by settingsForUser only: the workspace's zone, for what is a
   * workspace rule rather than a moment (a deadline's day, lib/format
   * formatDue). Never stored.
   */
  workspace_timezone?: string;
  /** How calendar dates are formatted. */
  date_format: DateFormat;
  /** 12-hour (with AM/PM) or 24-hour clock. */
  time_format: TimeFormat;
  /** Idle session timeout in minutes before a signed-in user is logged out. */
  session_timeout_minutes: number;
  /** Days to keep documents in the Trash before auto-purging (0 = forever). */
  trash_retention_days: number;
  /** Automatic full-database backup cadence. */
  backup_frequency: BackupFrequency;
  /** How many local backups to keep before pruning the oldest. */
  backup_keep: number;
  /** Maximum size of a single document attachment, in megabytes. */
  max_attachment_mb: number;
  /** Separate (larger) cap for video uploads — screen recordings are big. */
  max_video_mb: number;
  /** Custom domain served by the bundled reverse proxy (empty = none). */
  custom_domain: string;
  /** How the reverse proxy obtains/uses a TLS certificate for that domain. */
  tls_mode: TlsMode;
  /** Optional contact email for Let's Encrypt expiry notices (auto mode). */
  tls_email: string;
  /** When the session cookie is marked Secure (HTTPS-only). See SecureCookieMode. */
  secure_cookies: SecureCookieMode;
  /** Document comments on/off for the whole workspace. */
  comments_enabled: boolean;
  /** Words/phrases (one per line or comma-separated) rejected in comments. */
  comments_blocked_words: string;
  /** Nested pages (sub-pages under a parent document). Off by default. */
  nested_pages_enabled: boolean;
  /** Automatic backlinks + [[ link autocomplete in the editor. Off by default. */
  backlinks_enabled: boolean;
}

export const ATTACHMENT_MB_MIN = 1;
export const ATTACHMENT_MB_MAX = 200;

export type BackupFrequency = "off" | "daily" | "weekly";
export const BACKUP_FREQUENCIES: BackupFrequency[] = ["off", "daily", "weekly"];
export const BACKUP_KEEP_MIN = 1;
export const BACKUP_KEEP_MAX = 90;

export const SETTINGS_DEFAULTS: AppSettings = {
  company_name: "CompassDocs",
  logo_url: "",
  logo_look: DEFAULT_LOGO_LOOK,
  wordmark_url: "",
  accent_color: "#2e75bd",
  dark_style: DEFAULT_DARK_STYLE,
  // The fallback only: setup stores the zone of the browser the workspace
  // was created in (api/setup), and a workspace set up before that keeps
  // what it has.
  timezone: "UTC",
  date_format: "medium",
  time_format: "24h",
  session_timeout_minutes: 480, // 8 hours
  trash_retention_days: 30,
  backup_frequency: "off",
  backup_keep: 7,
  max_attachment_mb: 10,
  max_video_mb: 200,
  custom_domain: "",
  tls_mode: "auto",
  tls_email: "",
  secure_cookies: "auto",
  comments_enabled: true,
  comments_blocked_words: "",
  nested_pages_enabled: false,
  backlinks_enabled: false,
};

export const DATE_FORMATS: DateFormat[] = ["medium", "long", "iso", "us", "eu"];

export const DATE_FORMAT_LABEL: Record<DateFormat, string> = {
  medium: "Jul 12, 2026 (medium)",
  long: "July 12, 2026 (long)",
  iso: "2026-07-12 (ISO)",
  us: "07/12/2026 (US)",
  eu: "12/07/2026 (European)",
};

export const SESSION_TIMEOUT_MIN = 5;
export const SESSION_TIMEOUT_MAX = 43200; // 30 days

export const TRASH_RETENTION_MIN = 0; // 0 = keep forever
export const TRASH_RETENTION_MAX = 3650; // 10 years

export const LOGO_MAX_LEN = 500_000; // generous, allows a small embedded data: URL

// A DNS hostname like `docs.example.com` (no scheme, port, or path). Used to
// validate the custom domain before handing it to the reverse proxy.
const DOMAIN_RE =
  /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** Normalize a domain to a bare lowercase hostname, or "" if not valid. */
export function normalizeDomain(raw: string): string {
  const d = (raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .split("/")[0] // drop any path (a split, not /\/.*$/, which backtracks on a run of slashes)
    .replace(/:\d+$/, "");
  return DOMAIN_RE.test(d) ? d : "";
}

// The Let's Encrypt contact email (1.20.29, review M2). It is written into
// the Caddy config as `tls <email>`, so it must be one plain token: no
// whitespace, braces, quotes, # or anything else Caddyfile syntax reads.
const TLS_EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;

/** A contact email the proxy config can carry: "" for none, the trimmed address, or null when it isn't one. */
export function validTlsEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim();
  if (!v) return "";
  return v.length <= 254 && TLS_EMAIL_RE.test(v) ? v : null;
}

/** True if `tz` is an IANA timezone the runtime understands. */
export function isValidTimeZone(tz: string): boolean {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function clampTimeout(n: number): number {
  if (!Number.isFinite(n)) return SETTINGS_DEFAULTS.session_timeout_minutes;
  return Math.min(SESSION_TIMEOUT_MAX, Math.max(SESSION_TIMEOUT_MIN, Math.round(n)));
}

export function clampRetention(n: number): number {
  if (!Number.isFinite(n)) return SETTINGS_DEFAULTS.trash_retention_days;
  return Math.min(TRASH_RETENTION_MAX, Math.max(TRASH_RETENTION_MIN, Math.round(n)));
}

/** Coerce a raw key→value map into a fully-populated, valid AppSettings. */
export function normalizeSettings(raw: Record<string, string>): AppSettings {
  return {
    comments_enabled: raw.comments_enabled === undefined ? SETTINGS_DEFAULTS.comments_enabled : raw.comments_enabled === "1",
    comments_blocked_words: (raw.comments_blocked_words ?? "").slice(0, 5000),
    nested_pages_enabled: raw.nested_pages_enabled === "1",
    backlinks_enabled: raw.backlinks_enabled === "1",
    company_name: (raw.company_name ?? "").trim() || SETTINGS_DEFAULTS.company_name,
    logo_url: (raw.logo_url ?? SETTINGS_DEFAULTS.logo_url).trim(),
    logo_look: isLogoLook(raw.logo_look) ? raw.logo_look : SETTINGS_DEFAULTS.logo_look,
    wordmark_url: (raw.wordmark_url ?? "").trim(),
    accent_color: /^#[0-9a-fA-F]{6}$/.test(raw.accent_color ?? "")
      ? raw.accent_color.toLowerCase()
      : SETTINGS_DEFAULTS.accent_color,
    dark_style: sanitizeDarkStyle(raw.dark_style) ?? SETTINGS_DEFAULTS.dark_style,
    timezone: isValidTimeZone(raw.timezone ?? "") ? raw.timezone : SETTINGS_DEFAULTS.timezone,
    date_format: DATE_FORMATS.includes(raw.date_format as DateFormat)
      ? (raw.date_format as DateFormat)
      : SETTINGS_DEFAULTS.date_format,
    time_format: raw.time_format === "12h" ? "12h" : SETTINGS_DEFAULTS.time_format,
    session_timeout_minutes: raw.session_timeout_minutes
      ? clampTimeout(Number(raw.session_timeout_minutes))
      : SETTINGS_DEFAULTS.session_timeout_minutes,
    trash_retention_days:
      raw.trash_retention_days !== undefined
        ? clampRetention(Number(raw.trash_retention_days))
        : SETTINGS_DEFAULTS.trash_retention_days,
    backup_frequency: BACKUP_FREQUENCIES.includes(raw.backup_frequency as BackupFrequency)
      ? (raw.backup_frequency as BackupFrequency)
      : SETTINGS_DEFAULTS.backup_frequency,
    backup_keep: raw.backup_keep
      ? clampBackupKeep(Number(raw.backup_keep))
      : SETTINGS_DEFAULTS.backup_keep,
    max_attachment_mb: raw.max_attachment_mb
      ? clampAttachmentMb(Number(raw.max_attachment_mb))
      : SETTINGS_DEFAULTS.max_attachment_mb,
    max_video_mb: raw.max_video_mb
      ? clampVideoMb(Number(raw.max_video_mb))
      : SETTINGS_DEFAULTS.max_video_mb,
    custom_domain: normalizeDomain(raw.custom_domain ?? ""),
    tls_mode: TLS_MODES.includes(raw.tls_mode as TlsMode)
      ? (raw.tls_mode as TlsMode)
      : SETTINGS_DEFAULTS.tls_mode,
    // 1.20.29 (review M2): it lands in the proxy config, so only a plain address.
    tls_email: validTlsEmail(raw.tls_email ?? "") ?? "",
    secure_cookies: SECURE_COOKIE_MODES.includes(raw.secure_cookies as SecureCookieMode)
      ? (raw.secure_cookies as SecureCookieMode)
      : SETTINGS_DEFAULTS.secure_cookies,
  };
}

export function clampBackupKeep(n: number): number {
  if (!Number.isFinite(n)) return SETTINGS_DEFAULTS.backup_keep;
  return Math.min(BACKUP_KEEP_MAX, Math.max(BACKUP_KEEP_MIN, Math.round(n)));
}

export function clampAttachmentMb(n: number): number {
  if (!Number.isFinite(n)) return SETTINGS_DEFAULTS.max_attachment_mb;
  return Math.min(ATTACHMENT_MB_MAX, Math.max(ATTACHMENT_MB_MIN, Math.round(n)));
}

/** Video cap: 1 MB – 2 GB (uploads stream to disk; the cap is a policy knob). */
export function clampVideoMb(n: number): number {
  if (!Number.isFinite(n)) return SETTINGS_DEFAULTS.max_video_mb;
  return Math.min(2048, Math.max(1, Math.round(n)));
}
