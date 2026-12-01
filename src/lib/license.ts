// Offline enterprise license verification.
//
// A license is a signed token: base64url(payloadJSON) + "." + base64url(sig),
// signed with the vendor's Ed25519 private key. The matching PUBLIC key is
// embedded below (safe to ship — it can only verify, not mint). Verification is
// fully offline: no phone-home, works air-gapped.
//
// This gate lives in the open-source core so the Community edition honors it
// too. The gate has two independent questions:
//   1. Presence  — is the enterprise CODE in this build at all? (see lib/ee.ts)
//   2. License   — does a valid signed license grant this feature?
// A feature is active only when BOTH are true. Core always fails OPEN: an absent
// or expired license only disables enterprise features, never core.
//
// Server-only.

import { verify } from "node:crypto";
import { getSetting } from "./db";
import { INCLUDED_AGENTS } from "./agent-allowance";
import { isCloud, licensePullConfig, platformValue } from "./cloud";
import { trialEndsAtOf } from "./plan-shared";

// Vendor Ed25519 public key (SPKI PEM). This is the production CompassDocs
// license-signing public key; the matching private key lives only in the vendor
// signing portal. Safe to ship — it can only verify, never mint.
const PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEA3zj2D3VLyIij/SovtpZWwY1xFrX8F6n876GPISVnxE0=
-----END PUBLIC KEY-----`;

// Days a license keeps working past its expiry (soft grace) before features
// switch off — avoids a renewal-paperwork lapse breaking, e.g., SSO.
export const GRACE_DAYS = 14;

/**
 * The grace a licence gets past its expiry (1.24.0). A CompassDocs Cloud
 * trial's licence (its `cloudPlan` claim carries `trialEndsAt`) runs to the
 * trial's end and stops there: no grace, so an unconverted trial ends on
 * its day. Only in cloud mode, where the claim means anything; every other
 * licence, and every self-hosted install, keeps GRACE_DAYS.
 */
export function licenseGraceDays(license: Pick<License, "cloudPlan">, env: Record<string, string | undefined> = process.env): number {
  return isCloud(env) && trialEndsAtOf(license.cloudPlan) ? 0 : GRACE_DAYS;
}

export type EntitlementFeature =
  | "sso"
  | "scim"
  | "audit_export"
  | "priority_support"
  | "directory_sync"
  | "policy_ack"
  | "training"
  | "helpdesk";

export interface License {
  /** Opaque license id (for a future revocation list). */
  id: string;
  /** Customer / organization name. */
  customer: string;
  /** Marketing plan label (e.g. "enterprise"). */
  plan: string;
  /** Granted feature entitlements. */
  features: EntitlementFeature[];
  /** Seat (active-user) allowance; 0 = unlimited. */
  seats: number;
  /**
   * Helpdesk agent allowance. Read it with agentsClaim(), never directly:
   * absent (keys minted before agent allowances) or -1 means unlimited, a
   * positive integer is the allowance (the 3 included plus any bought), and
   * anything else is invalid and reads as the 3 included.
   */
  agents?: number;
  /** ISO date the license was issued. */
  issued: string;
  /** ISO date the license expires. */
  expires: string;
  /**
   * 1.21.3: the CompassDocs Cloud workspace the license is for
   * (COMPASSDOCS_WORKSPACE_ID). A license fetched from the console
   * (lib/license-pull) is accepted only when it names this workspace.
   */
  workspace?: string;
  /**
   * 1.22.0: the CompassDocs Cloud plan the licence sells (its limits, its
   * renewal). Read it with lib/plan-shared parsePlanClaim, never directly:
   * missing, partial or malformed reads as no plan. Only a cloud-mode
   * workspace reads it (lib/plan); everywhere else it is ignored.
   */
  cloudPlan?: unknown;
}

export type LicenseState =
  | { status: "none" }
  | { status: "invalid"; reason: string }
  | { status: "active"; license: License; daysLeft: number }
  | { status: "grace"; license: License; daysLeft: number }
  | { status: "expired"; license: License };

function daysBetween(from: Date, to: Date): number {
  return Math.ceil((to.getTime() - from.getTime()) / 86_400_000);
}

/** Parse + cryptographically verify a raw license token. Never throws. */
export function parseLicense(raw: string): { license?: License; error?: string } {
  const token = (raw || "").trim();
  if (!token) return {};
  const [body, sig] = token.split(".");
  if (!body || !sig) return { error: "Malformed license." };
  try {
    const payload = Buffer.from(body, "base64url");
    if (!verify(null, payload, PUBLIC_KEY, Buffer.from(sig, "base64url"))) {
      return { error: "Signature does not match — check the key or reissue." };
    }
    const lic = JSON.parse(payload.toString()) as License;
    if (!lic.customer || !Array.isArray(lic.features) || !lic.expires) {
      return { error: "License is missing required fields." };
    }
    return { license: lic };
  } catch (e: any) {
    return { error: `Could not read license: ${e?.message || e}` };
  }
}

/** Interpret a verified license against the current date. */
export function evaluate(raw: string, now = new Date()): LicenseState {
  const { license, error } = parseLicense(raw);
  if (error) return { status: "invalid", reason: error };
  if (!license) return { status: "none" };

  const expires = new Date(license.expires);
  const graceEnd = new Date(expires.getTime() + licenseGraceDays(license) * 86_400_000);
  if (now <= expires) return { status: "active", license, daysLeft: daysBetween(now, expires) };
  if (now <= graceEnd) return { status: "grace", license, daysLeft: daysBetween(now, graceEnd) };
  return { status: "expired", license };
}

// --- The license from the console (1.21.3, lib/license-pull) ---------------------

/** The setting that keeps the last good license fetched from the console (so a restart survives a console outage). */
export const CLOUD_LICENSE_SETTING = "license_cloud";

type Parse = (raw: string) => { license?: License; error?: string };

/** Does license `a` rank at or above `b`: it runs at least as long, and, running as long, was issued no earlier? */
export function licenseRanksAbove(a: Pick<License, "issued" | "expires">, b: Pick<License, "issued" | "expires">): boolean {
  const ae = Date.parse(a.expires);
  const be = Date.parse(b.expires);
  if (ae !== be) return ae > be;
  return Date.parse(a.issued) >= Date.parse(b.issued);
}

/** A license string that verifies (parse) and names `workspaceId`; null otherwise. */
export function workspaceLicense(raw: string | null | undefined, workspaceId: string, parse: Parse = parseLicense): License | null {
  const token = raw?.trim();
  if (!token || !workspaceId) return null;
  const { license } = parse(token);
  return license && license.workspace === workspaceId ? license : null;
}

export interface LicenseCandidates {
  /** The saved key (Settings → License). */
  stored?: string | null;
  /** The last good license from the console (CLOUD_LICENSE_SETTING). */
  managed?: string | null;
  /** COMPASSDOCS_LICENSE_KEY in cloud mode (the platform's bootstrap). */
  platform?: string | null;
  /** COMPASSDOCS_LICENSE_KEY self-hosted. */
  envKey?: string | null;
  /** The workspace a console license must name, when the console is the source (licensePullConfig); else null. */
  pullWorkspace?: string | null;
}

/**
 * Which license string is in force, given every candidate. With the console
 * configured (cloud mode, COMPASSDOCS_LICENSE_URL): the console's last good
 * license when it verifies, names this workspace and ranks at or above the
 * platform's bootstrap (licenseRanksAbove); otherwise exactly as before
 * 1.21.3: the platform's variable (cloud mode), the saved key, the
 * variable. Pure: `parse` is only ever this module's own parseLicense in the
 * app; whatever is chosen is verified again by evaluate().
 */
export function pickLicenseKey(c: LicenseCandidates, parse: Parse = parseLicense): string {
  const platform = c.platform?.trim() || "";
  const managed = c.managed?.trim() || "";
  if (managed && c.pullWorkspace) {
    const m = workspaceLicense(managed, c.pullWorkspace, parse);
    if (m) {
      const p = platform ? parse(platform).license : undefined;
      if (!p || licenseRanksAbove(m, p)) return managed;
    }
  }
  return platform || c.stored?.trim() || c.envKey?.trim() || "";
}

/** The candidates as this process sees them: the saved ones given, the environment's read now. */
export function licenseCandidates(stored: string | null | undefined, managed?: string | null): LicenseCandidates {
  const pull = licensePullConfig();
  return {
    stored,
    managed: pull ? managed : null,
    platform: platformValue("COMPASSDOCS_LICENSE_KEY"),
    envKey: process.env.COMPASSDOCS_LICENSE_KEY,
    pullWorkspace: pull?.workspaceId ?? null,
  };
}

// One pick remembered per set of inputs: lib/ee and lib/license-enforcement ask on every request.
let pickMemo: { key: string; until: number; out: string } | null = null;

/**
 * The license string in force, given the saved one (and, 1.21.3, the
 * console's last good one): the saved key, else COMPASSDOCS_LICENSE_KEY.
 * 1.21.0: in cloud mode (lib/cloud) the variable, when set, is the
 * platform's and wins over a saved key. 1.21.3: with the console configured,
 * its license wins over the variable when it is at least as new
 * (pickLicenseKey).
 */
export function effectiveLicenseKey(stored: string | null | undefined, managed?: string | null): string {
  const c = licenseCandidates(stored, managed);
  if (!c.managed) return pickLicenseKey(c);
  const memoKey = JSON.stringify([c.stored ?? "", c.managed, c.platform ?? "", c.pullWorkspace]);
  const now = Date.now();
  if (pickMemo && pickMemo.key === memoKey && now < pickMemo.until) return pickMemo.out;
  const out = pickLicenseKey(c);
  pickMemo = { key: memoKey, until: now + 60_000, out };
  return out;
}

/** The saved key and, with the console configured, its last good license (one query). */
async function savedLicenses(): Promise<{ stored?: string; managed?: string }> {
  if (!licensePullConfig()) return { stored: await getSetting("license_key") };
  const [stored, managed] = await Promise.all([getSetting("license_key"), getSetting(CLOUD_LICENSE_SETTING)]);
  return { stored, managed };
}

/** The effective license string: settings value, else the env var (lib/cloud: the console's, then the platform's first). */
export async function licenseKey(): Promise<string> {
  const { stored, managed } = await savedLicenses();
  return effectiveLicenseKey(stored, managed);
}

/**
 * Where the effective license comes from (for the admin UI). "platform":
 * cloud mode's variable (read-only); "cloud" (1.21.3): the console's, fetched
 * from COMPASSDOCS_LICENSE_URL (read-only).
 */
export async function licenseSource(): Promise<"cloud" | "platform" | "settings" | "env" | "none"> {
  const { stored, managed } = await savedLicenses();
  if (managed?.trim() && effectiveLicenseKey(stored, managed) === managed.trim()) return "cloud";
  if (platformValue("COMPASSDOCS_LICENSE_KEY")) return "platform";
  if (stored?.trim()) return "settings";
  if (process.env.COMPASSDOCS_LICENSE_KEY?.trim()) return "env";
  return "none";
}

export async function licenseState(): Promise<LicenseState> {
  return evaluate(await licenseKey());
}

// Features every Enterprise licence carries, whether or not the key lists
// them. Keys issued before 1.19 predate the helpdesk, and Enterprise
// includes it, so an upgrade must not find it locked.
const ENTERPRISE_IMPLIES: EntitlementFeature[] = ["helpdesk"];

/** The features a verified licence grants: the key's list, plus what its
 *  plan always includes. */
export function effectiveFeatures(license: Pick<License, "plan" | "features">): EntitlementFeature[] {
  const listed = Array.isArray(license.features) ? license.features : [];
  const plan = String(license.plan || "").trim().toLowerCase();
  if (plan !== "enterprise") return listed;
  return [...listed, ...ENTERPRISE_IMPLIES.filter((f) => !listed.includes(f))];
}

/** True when a valid (active or in-grace) license grants `feature`. */
export async function licenseGrants(feature: EntitlementFeature): Promise<boolean> {
  const s = await licenseState();
  if (s.status !== "active" && s.status !== "grace") return false;
  return effectiveFeatures(s.license).includes(feature);
}

/** Seat check. Returns { ok, limit } — limit 0 means unlimited. */
export async function withinSeatLimit(activeUsers: number): Promise<{ ok: boolean; limit: number }> {
  const s = await licenseState();
  const limit = s.status === "active" || s.status === "grace" ? s.license.seats : 0;
  return { ok: limit === 0 || activeUsers <= limit, limit };
}

// --- Helpdesk agents ----------------------------------------------------------

/** Helpdesk agents every licence with the helpdesk includes (client-safe, in lib/agent-allowance). */
export { INCLUDED_AGENTS };

/** How a customer adds helpdesk agents: the docs explain the Manage subscription link in the licence email (new purchases go through the pricing page). */
export const BUY_AGENTS_URL = "https://docs.compassdocs.io/admin/license/#helpdesk-agents";

/** The `agents` value that means unlimited, if unlimited is ever sold. */
export const UNLIMITED_AGENTS = -1;

/**
 * The agent allowance a licence's `agents` claim grants; null = unlimited.
 *
 *   absent (undefined)      unlimited: keys minted before agent allowances
 *                           (existing customers keep unlimited agents)
 *   -1                      unlimited, explicitly
 *   a positive integer      that many agents
 *   anything else           INVALID: 0, other negatives, fractions, numbers
 *                           past 2^53, strings, null, NaN. Reads as the 3
 *                           included agents.
 *
 * Why invalid reads as 3 and never as unlimited: the claim is signed, so an
 * invalid value can only come from a mint path that went wrong (an add-on
 * line merged badly, a price without `agents` metadata writing 0). Reading
 * it as unlimited would fail open on exactly the keys that were sold with
 * a limit; reading it as 3 grants what every helpdesk licence includes, and
 * nobody loses desk access over it, because the limit only refuses new
 * additions (setDeskAgent) and never removes anyone. JSON `null` is a
 * present-but-invalid claim, not an absent one.
 */
export function agentsClaim(license: Pick<License, "agents">): number | null {
  if (!("agents" in license) || license.agents === undefined) return null;
  const v: unknown = license.agents;
  if (v === UNLIMITED_AGENTS) return null;
  if (typeof v === "number" && Number.isSafeInteger(v) && v > 0) return v;
  return INCLUDED_AGENTS;
}

/**
 * The agent allowance in force for a licence state; null = unlimited (no
 * limit is enforced). Only an active licence limits agents: in grace the
 * limit is not enforced (core fails open while a renewal is sorted out),
 * and with no, an invalid or an expired licence the helpdesk itself is off
 * (community builds don't have it), so there is nothing to count against.
 */
export function agentAllowanceFor(s: LicenseState): number | null {
  return s.status === "active" ? agentsClaim(s.license) : null;
}

/** The helpdesk agent allowance in force now; null = unlimited. */
export async function agentAllowance(): Promise<number | null> {
  return agentAllowanceFor(await licenseState());
}

export interface AgentLimit {
  /** The allowance in force (agentAllowanceFor); null = nothing is enforced. */
  allowed: number | null;
  /** The key's own allowance (agentsClaim) whatever the state; null = unlimited, or no licence. */
  licensed: number | null;
}

/** Both readings of a licence state: what is enforced, and what the key says (for display, e.g. in grace). */
export function agentLimitFor(s: LicenseState): AgentLimit {
  return { allowed: agentAllowanceFor(s), licensed: "license" in s ? agentsClaim(s.license) : null };
}

/** agentLimitFor the licence now (one licence read). */
export async function agentLimit(): Promise<AgentLimit> {
  return agentLimitFor(await licenseState());
}
