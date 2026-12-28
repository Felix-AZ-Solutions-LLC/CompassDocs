// The last email or username used to sign in on this browser (1.16.0),
// offered back on the next visit: prefilled into an empty field, never
// submitted, with "Not you? Use another account" to forget it. Kept in
// localStorage only (never a cookie, never sent), for 180 days. When that
// sign-in used a password, that is remembered too, so a local account goes
// straight to its password next time (the sign-in page asks the server
// nothing, which would tell anyone which accounts exist). Every access is
// guarded: storage can be blocked or full. Client-safe.

const KEY = "compass-sign-in-identifier";
const MAX_AGE_MS = 180 * 24 * 60 * 60 * 1000;
// A clock a little ahead when it was written is tolerated; a future-dated entry would never expire.
const SKEW_MS = 24 * 60 * 60 * 1000;

function valid(id: unknown): id is string {
  // eslint-disable-next-line no-control-regex
  return typeof id === "string" && id.length > 0 && id.length <= 254 && !/[\u0000-\u001f\u007f]/.test(id);
}

interface Remembered {
  id: string;
  /** The last sign-in with it on this browser used a password, not single sign-on. */
  password: boolean;
}

export function readRemembered(now = Date.now()): Remembered | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { id?: unknown; at?: unknown; pw?: unknown };
    const at = v?.at;
    if (!valid(v?.id) || typeof at !== "number" || !Number.isFinite(at) || now - at > MAX_AGE_MS || at - now > SKEW_MS) {
      window.localStorage.removeItem(KEY);
      return null;
    }
    return { id: v.id, password: v.pw === true };
  } catch {
    return null;
  }
}

export function readRememberedIdentifier(now = Date.now()): string | null {
  return readRemembered(now)?.id ?? null;
}

export function rememberIdentifier(id: string, now = Date.now(), password = false): void {
  if (!valid(id)) return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ id, at: now, ...(password ? { pw: true } : {}) }));
  } catch {
    // storage blocked or full: nothing to remember
  }
}

export function forgetIdentifier(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // nothing to forget
  }
}
