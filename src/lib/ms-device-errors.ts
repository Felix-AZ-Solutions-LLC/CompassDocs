// A Microsoft device-code sign-in that Conditional Access blocked (1.24.0).
// Client-safe and pure: components/MsDeviceSetup reads a setup's error answer
// with it, and the tests pin the codes.
//
// Every one-click Microsoft setup (SSO, SCIM, directory sync, Intune, help
// mailboxes, workspace email) signs a tenant admin in once with the OAuth
// device-code flow. Microsoft recommends blocking that flow with Conditional
// Access ("Authentication flows" condition), and hardened tenants, common in
// school districts, do. The sign-in then fails with AADSTS53003
// ("BlockedByConditionalAccess") or one of its relatives: the 530xx codes are
// Conditional Access and security-defaults refusals (53000 a non-compliant
// device, 53001 not domain-joined, 53002 not an approved app, 53003 blocked,
// 53004 MFA registration blocked by risk, 530035 security defaults, 530036
// the flow's protocol tracking, and so on).
//
// The enterprise overlay (ee/ms-device-setup, from core 1.24.0) answers such
// a refusal with `code: "conditional_access"`. An older overlay passes
// Microsoft's own words instead ("AADSTS53003: Access has been blocked by
// Conditional Access policies…"), which this recognizes too, so the page
// says it plainly either way.

/** The answer code the overlay sends for a sign-in Conditional Access blocked. */
export const CONDITIONAL_ACCESS_CODE = "conditional_access";

/** An AADSTS code in the 530xx family (53000–53099, 530000–530999): Conditional Access or security defaults. */
export function isConditionalAccessCode(code: number): boolean {
  return Number.isInteger(code) && ((code >= 53000 && code <= 53099) || (code >= 530000 && code <= 530999));
}

const AADSTS = /AADSTS(\d{5,6})/g;

/** The AADSTS codes in a message, in order ("AADSTS53003: …" → [53003]). */
export function aadstsCodes(text: string): number[] {
  return [...String(text || "").matchAll(AADSTS)].map((m) => Number(m[1]));
}

/**
 * Did Microsoft refuse the device-code sign-in because of Conditional Access?
 * Reads either side's shape: a token-endpoint error ({ error, error_description,
 * error_codes }) or a setup's answer ({ error, code }).
 */
export function blockedByConditionalAccess(body: unknown): boolean {
  if (!body || typeof body !== "object") return false;
  const b = body as Record<string, unknown>;
  if (b.code === CONDITIONAL_ACCESS_CODE) return true;
  if (Array.isArray(b.error_codes) && b.error_codes.some((c) => isConditionalAccessCode(Number(c)))) return true;
  const text = [b.error_description, b.error, b.microsoft].filter((v) => typeof v === "string").join(" ");
  if (aadstsCodes(text).some(isConditionalAccessCode)) return true;
  return /\bconditional access\b/i.test(text);
}
