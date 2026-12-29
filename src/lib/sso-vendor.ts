// The identity vendors single sign-on can be set to (0.96; picked on the SSO
// card since 1.24.0). Client-safe: the card and lib/sso-config share it.

/** Which identity vendor this workspace signs in against. Only affects the default authority, the button's words and Google's hd hint; the protocol is OIDC either way. */
export type SsoVendor = "microsoft" | "google" | "generic";

export function asSsoVendor(v: string | null | undefined): SsoVendor {
  return v === "google" || v === "generic" ? v : "microsoft";
}

/** Google's OIDC issuer. */
export const GOOGLE_OIDC_AUTHORITY = "https://accounts.google.com";

// --- The role new single sign-on accounts get (SSO review F8, after 1.26.0) ------
//
// "Create accounts on first sign-in" gives every new account the default
// role, and the setting accepted "admin": everyone the identity provider
// lets through (a whole tenant, a guest, an allowed domain) then became an
// administrator at their first sign-in. The default role can no longer be
// admin: a saved "admin" reads as the highest role below it, and the
// settings routes refuse to save it. An administrator is made by an
// administrator, under Settings, Users.

/** The roles an auto-provisioned account can be given, lowest first. */
export const PROVISION_ROLES = ["viewer", "editor", "approver"] as const;
export type ProvisionRole = (typeof PROVISION_ROLES)[number];

/** A saved default role as it is applied: "admin" is the highest non-admin role, anything unknown is viewer. */
export function provisionRole(saved: string | null | undefined): ProvisionRole {
  if (saved === "admin") return PROVISION_ROLES[PROVISION_ROLES.length - 1];
  return (PROVISION_ROLES as readonly string[]).includes(saved ?? "") ? (saved as ProvisionRole) : "viewer";
}

/** Can this value be saved as the default role? */
export function isProvisionRole(v: unknown): v is ProvisionRole {
  return typeof v === "string" && (PROVISION_ROLES as readonly string[]).includes(v);
}

/** What the settings routes answer when asked to save "admin" as the default role. */
export const PROVISION_ROLE_ERROR =
  "New single sign-on accounts can't be made administrators automatically. Choose viewer, editor or approver, and make someone an administrator under Settings, Users.";

// --- The OIDC authority (SSO review F5, after 1.26.0) ----------------------------

/**
 * Why a custom authority cannot be saved, or null. It is where the client
 * secret and every sign-in are sent, so it must be a well-formed https URL
 * with no credentials in it, and (as OpenID Connect requires of an issuer)
 * no query or fragment. Empty is fine: the vendor's own authority is used.
 */
export function authorityProblem(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  let url: URL;
  try {
    url = new URL(v);
  } catch {
    return "The authority must be a full address, such as https://login.example.com/tenant.";
  }
  if (url.protocol !== "https:") return "The authority must start with https://.";
  if (url.username || url.password) return "The authority can't contain a username or password.";
  if (url.search || url.hash || v.includes("?") || v.includes("#")) return "The authority can't contain a query (?) or a fragment (#).";
  if (!url.hostname || /\s/.test(v) || v.length > 500) return "The authority must be a full address, such as https://login.example.com/tenant.";
  return null;
}

