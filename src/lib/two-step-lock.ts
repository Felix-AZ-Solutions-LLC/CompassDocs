import "server-only";
import { clearWrongTotpCodes, countWrongTotpCode, TOTP_WRONG_CODE_LIMIT } from "./db";
import { audit } from "./audit";

// The cap on wrong two-step codes (sign-in review F3). Wrong codes were
// only slowed by the sign-in throttle, never capped: with the password,
// about 29 guesses an hour for as long as it took. Now each wrong code is
// counted on the account (lib/db countWrongTotpCode: in the database, so
// whatever the address, the replica or a restart), and at
// TOTP_WRONG_CODE_LIMIT the account's authenticator codes are refused.
//
// The way back: one of the account's recovery codes (it signs in and
// lifts the lock), or an administrator's "Reset two-step sign-in" under
// Settings, Users (the person then sets it up again). A right code or a
// recovery code before the limit starts the count again.
//
// The owner is told once, when the lock engages: by email, under the
// security mail that is always sent (lib/notify-policy-shared
// "security_password"), and the audit log records it.

export { TOTP_WRONG_CODE_LIMIT };

/** Are the account's authenticator codes locked? */
export function twoStepCodesLocked(failedCodes: number | null | undefined): boolean {
  return (Number(failedCodes) || 0) >= TOTP_WRONG_CODE_LIMIT;
}

/** What the person is told while their codes are locked. */
export const TWO_STEP_LOCKED_ERROR =
  "Too many wrong codes were entered for this account, so authenticator codes are locked. Enter one of your recovery codes, or ask an administrator to reset two-step sign-in.";

/** One code about to be checked: counted already (beginTwoStepCode). */
export interface TwoStepTry {
  /** The account's codes are locked: an authenticator code is not even checked; a recovery code still is. */
  locked: boolean;
  /** This is the last try before the lock: if it is wrong, the lock engages. */
  last: boolean;
}

/**
 * Count a code before it is checked, in one conditional write, so a burst
 * of guesses sent at once cannot all be checked before the first is
 * counted. The caller then reports the outcome: twoStepCodeRight clears
 * the count, twoStepCodeWrong keeps it.
 */
export async function beginTwoStepCode(userId: number): Promise<TwoStepTry> {
  const n = await countWrongTotpCode(userId);
  return { locked: n > TOTP_WRONG_CODE_LIMIT, last: n === TOTP_WRONG_CODE_LIMIT };
}

/**
 * The code was wrong. True when the account's codes are now locked. When
 * this try engaged the lock it is audited and the owner is told, once (the
 * count stops at the limit, so exactly one try is ever the last).
 */
export async function twoStepCodeWrong(
  user: { id: number; username: string; name?: string | null; email?: string | null; role?: string },
  attempt: TwoStepTry,
  ctx: { ip?: string | null; via: "sign_in" | "turn_off" }
): Promise<boolean> {
  if (!attempt.last) return attempt.locked;
  await audit({
    actor: { id: user.id, name: user.name || user.username, role: user.role as never },
    action: "auth.two_step_locked",
    targetType: "user",
    targetId: user.id,
    targetLabel: user.username,
    details: { wrong_codes: TOTP_WRONG_CODE_LIMIT, via: ctx.via },
    ip: ctx.ip ?? null,
  });
  await tellOwner(user).catch((e) => console.error("[auth] could not send the two-step lock notice:", e));
  return true;
}

/** A right authenticator code or a recovery code: the count starts again, and a lock is lifted. */
export async function twoStepCodeRight(userId: number): Promise<void> {
  await clearWrongTotpCodes(userId);
}

async function tellOwner(user: { id: number; username: string; email?: string | null }): Promise<void> {
  const to = (user.email || "").trim();
  if (!to) return;
  const { mailConfigured } = await import("./mail-config");
  if (!(await mailConfigured())) return;
  const [{ routeEmail }, { sendMail }, { mailOrigin }] = await Promise.all([import("./notify-policy"), import("./mailer"), import("./workspace-origin")]);
  const origin = await mailOrigin();
  const subject = "Authenticator codes are locked for your CompassDocs account";
  const text = [
    `${TOTP_WRONG_CODE_LIMIT} wrong two-step sign-in codes in a row were entered for your CompassDocs account (${user.username}), after its correct password.`,
    "",
    "Authenticator codes are now refused for this account. To sign in, enter one of your recovery codes where the code is asked for, or ask an administrator to reset two-step sign-in for you.",
    "",
    "If this was not you, someone knows your password: change it as soon as you are signed in (Account, Password).",
    ...(origin ? ["", `${origin}/login`] : []),
  ].join("\n");
  await routeEmail(user.id, "security_password", { title: subject, body: "Enter a recovery code to sign in, or ask an administrator to reset two-step sign-in.", link: "/account/security" }, () =>
    sendMail([to], subject, text, undefined, undefined, undefined, { kind: "security_notice" })
  );
}
