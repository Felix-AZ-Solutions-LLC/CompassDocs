// The identity vendors single sign-on can be set to (0.96; picked on the SSO
// card since 1.24.0). Client-safe: the card and lib/sso-config share it.

/** Which identity vendor this workspace signs in against. Only affects the default authority, the button's words and Google's hd hint; the protocol is OIDC either way. */
export type SsoVendor = "microsoft" | "google" | "generic";

export function asSsoVendor(v: string | null | undefined): SsoVendor {
  return v === "google" || v === "generic" ? v : "microsoft";
}

/** Google's OIDC issuer. */
export const GOOGLE_OIDC_AUTHORITY = "https://accounts.google.com";
