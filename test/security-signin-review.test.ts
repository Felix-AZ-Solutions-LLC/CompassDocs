// The sign-in review of December 2026 (after 1.26.0): the fixes that need a
// database.
//
//   F1  COMPASSDOCS_TRUSTED_PROXY_HOPS=0 (no proxy: forwarded addresses are
//       not believed); with no address the throttle is the account's
//       alone; the three session-bound checks (turning two-step off, the
//       current password of a password change, the typed signature) count
//       wrong tries per account, in the database, whatever the address.
//   F2  an address the account signs in from is slowed up to the same
//       ceiling as any other, capped per hour, audited, and answers like
//       any other while the account's budget is delaying.
//   F3  ten wrong two-step codes lock the account's codes until a recovery
//       code or an administrator's reset; the owner is told once.
//   F4  one authenticator code opens one session, however many requests
//       carry it at once.
//   F5  an administrator's password reset clears the account's budget.
//   F6  a first administrator made from the environment with a password the
//       policy refuses has 72 hours to change it.
//   F7  two-step on, off and an administrator's reset end the account's
//       other sessions; turning it on outside the forced step asks for the
//       password; switching SSO only on ends password sessions.
//   F8  a name that is not the one being guessed answers the same whether
//       or not it belongs to the same account.
//
// It runs on a database of its own (created from DATABASE_URL's server and
// dropped afterwards), so the settings and boot steps it changes never
// reach the shared database the other suites use.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/security-signin-review.test.ts

import Module from "node:module";
import path from "node:path";
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { Client } from "pg";

process.env.COMPASSDOCS_SECRET_KEY ||= "7c4f0d5e8a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5";
process.env.COMPASSDOCS_AUDIT_STDOUT = "0";
delete process.env.COMPASSDOCS_DUO_DISABLED;
delete process.env.COMPASSDOCS_SSO_ONLY_DISABLED;
delete process.env.COMPASSDOCS_BASE_URL;
delete process.env.COMPASSDOCS_TRUSTED_PROXY_HOPS;
// The first-administrator tests set these themselves.
delete process.env.COMPASSDOCS_ADMIN_USER;
delete process.env.COMPASSDOCS_ADMIN_PASSWORD;

let currentRequest: Request | null = null;
let currentToken = "";
let ssoOnly = false;
/** Licensed features (the edition stub below): single sign-on, for the SSO only test. */
const edition = { features: ["sso"] as string[] };
const STUBS = path.join(__dirname, "stubs");
const HEADERS_STUB = path.join(STUBS, "next-headers.signin-review.virtual.js");
const EE_STUB = path.join(STUBS, "ee.signin-review.virtual.js");
const EE_REAL = path.join(__dirname, "..", "src", "lib", "ee");
{
  const mk = (file: string, exports: unknown) => {
    const m = new Module(file);
    m.filename = file;
    m.loaded = true;
    m.exports = exports;
    require.cache[file] = m;
  };
  mk(HEADERS_STUB, {
    headers: async () => new Headers(currentRequest?.headers ?? {}),
    cookies: async () => ({
      get: (name: string) => (name === "compass_session" && currentToken ? { name, value: currentToken } : undefined),
      getAll: () => [],
      has: () => false,
    }),
    draftMode: async () => ({ isEnabled: false }),
  });
  const has = (f: string) => edition.features.includes(f);
  mk(EE_STUB, {
    ee: () => ({ present: true, features: edition.features }),
    eePresent: () => true,
    featureEnabled: async (f: string) => has(f),
    featureEnforced: async (f: string) => has(f),
    featureEnabledFrom: (f: string) => has(f),
    featureEnforcedFrom: (f: string) => has(f),
  });
  const loader = Module as unknown as { _resolveFilename: (r: string, p: { filename?: string } | null, ...rest: unknown[]) => string };
  const resolve = loader._resolveFilename;
  loader._resolveFilename = function (request: string, parent: { filename?: string } | null, ...rest: unknown[]) {
    if (request === "next/headers") return HEADERS_STUB;
    if (request === "@/lib/ee") return EE_STUB;
    const from = parent?.filename ? path.dirname(parent.filename) : "";
    if ((request === "./ee" || request === "../ee") && path.resolve(from, request) === EE_REAL) return EE_STUB;
    return resolve.call(this, request, parent, ...rest);
  };
}

/* eslint-disable @typescript-eslint/no-require-imports */
type Db = typeof import("../src/lib/db");
let db: Db;
let routing: typeof import("../src/lib/sign-in-routing");
let auth: typeof import("../src/lib/auth");
let password: typeof import("../src/lib/password");
let guard: typeof import("../src/lib/login-guard");
let totp: typeof import("../src/lib/totp");
let loginRoute: typeof import("../src/app/api/auth/login/route");
let usersRoute: typeof import("../src/app/api/admin/users/[id]/route");
let twoFaRoute: typeof import("../src/app/api/account/2fa/route");
let outbox: typeof import("../src/lib/mail-outbox");
let changePasswordRoute: typeof import("../src/app/api/auth/change-password/route");
let attestation: typeof import("../src/lib/attestation");
let ssoRoute: typeof import("../src/app/api/admin/sso/route");
/* eslint-enable @typescript-eslint/no-require-imports */

const SHARED = process.env.DATABASE_URL;
const NAME = `compassdocs_sir_${Date.now()}`;
const ORIGIN = "https://docs.example.test";
const PW = "Correct-horse-battery-1";
let seq = 0;

async function adminSql(sql: string): Promise<void> {
  const c = new Client({ connectionString: SHARED });
  await c.connect();
  try {
    await c.query(sql);
  } finally {
    await c.end();
  }
}

before(async () => {
  assert.ok(SHARED, "DATABASE_URL is set");
  await adminSql(`CREATE DATABASE ${NAME}`);
  const url = new URL(SHARED!);
  url.pathname = `/${NAME}`;
  process.env.DATABASE_URL = url.toString();
  /* eslint-disable @typescript-eslint/no-require-imports */
  db = require("../src/lib/db");
  routing = require("../src/lib/sign-in-routing");
  routing.setSignInSetupForTests(() => ({ oidc: null, saml: null, ssoOnly }));
  auth = require("../src/lib/auth");
  password = require("../src/lib/password");
  guard = require("../src/lib/login-guard");
  totp = require("../src/lib/totp");
  loginRoute = require("../src/app/api/auth/login/route");
  usersRoute = require("../src/app/api/admin/users/[id]/route");
  twoFaRoute = require("../src/app/api/account/2fa/route");
  outbox = require("../src/lib/mail-outbox");
  changePasswordRoute = require("../src/app/api/auth/change-password/route");
  attestation = require("../src/lib/attestation");
  ssoRoute = require("../src/app/api/admin/sso/route");
  // Mail is "set up" against a port nothing listens on and never drained: a notice is a queued row, nothing is sent.
  outbox.setOutboxForTests({ autoDrain: false });
  /* eslint-enable @typescript-eslint/no-require-imports */
  await db.getSetting("__schema_bootstrap__");
  for (const [k, v] of [["smtp_host", "127.0.0.1"], ["smtp_port", "1"], ["smtp_secure", "none"], ["smtp_from", "Docs <docs@sir.test>"]]) await db.setSetting(k, v);
});

after(async () => {
  outbox?.setOutboxForTests(null);
  routing?.setSignInSetupForTests(null);
  await db?.pool().end().catch(() => {});
  process.env.DATABASE_URL = SHARED;
  await adminSql(`DROP DATABASE IF EXISTS ${NAME} WITH (FORCE)`).catch(() => {});
});

const q = <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => db.pool().query(sql, params).then((r) => r.rows as T[]);

async function user(tag: string, opts: { role?: string; password?: string | null; provider?: string } = {}) {
  let hash: string | null = null;
  let salt: string | null = null;
  if (opts.password !== null) ({ hash, salt } = await password.hashPassword(opts.password ?? PW));
  const name = `sir-${tag}-${++seq}`;
  const r = await q<{ id: number }>(
    `INSERT INTO users (username, name, email, role, auth_provider, password_hash, password_salt) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
    [name, `Sir ${tag}`, `${name}@sir.test`, opts.role ?? "viewer", opts.provider ?? "local", hash, salt]
  );
  return { id: r[0].id, username: name, name: `Sir ${tag}`, email: `${name}@sir.test` };
}

async function session(id: number, method: string | null = "password", ip = "198.51.100.9"): Promise<string> {
  const t = password.newToken();
  await db.createSession(t, id, new Date(Date.now() + 3_600_000).toISOString(), ip, "signin-review.test", method as never);
  return t;
}

function as(token: string, url: string, init: RequestInit = {}): Request {
  currentToken = token;
  currentRequest = new Request(url, init);
  return currentRequest;
}

const body = (method: string, b: unknown, ip = "203.0.113.20"): RequestInit => ({
  method,
  headers: { "content-type": "application/json", "x-forwarded-for": ip },
  body: JSON.stringify(b),
});

const audits = (action: string, where = "true", params: unknown[] = []) =>
  q<{ details: Record<string, unknown> | null; target_id: number | null; ip: string | null }>(
    `SELECT details, target_id, ip FROM audit_log WHERE action = '${action}' AND ${where} ORDER BY id`,
    params
  );

const post = (u: string, p: string, ip: string, extra: Record<string, unknown> = {}) =>
  loginRoute.POST(as("", `${ORIGIN}/api/auth/login`, body("POST", { username: u, password: p, ...extra }, ip)));

async function reboot(): Promise<void> {
  (globalThis as { __compassInit?: unknown }).__compassInit = undefined;
  await db.getSetting("__schema_bootstrap__");
}

// First in the file: it needs the database before any account exists.
describe("F6: a first administrator made from the environment", () => {
  const expiry = async (name: string) =>
    (await q<{ hours: number | null; must: number }>(
      "SELECT extract(epoch FROM temp_password_expires_at - now()) / 3600 AS hours, must_change_password AS must FROM users WHERE username = $1",
      [name]
    ))[0];

  test("with a password the policy refuses: it must be changed within 72 hours, and a restart alone never renews it", async () => {
    assert.equal((await q<{ n: number }>("SELECT count(*)::int AS n FROM users"))[0].n, 0, "no account yet");
    process.env.COMPASSDOCS_ADMIN_USER = "sir-first";
    process.env.COMPASSDOCS_ADMIN_PASSWORD = "short1";
    try {
      await reboot();
      const made = await expiry("sir-first");
      assert.equal(made.must, 1);
      assert.ok(Number(made.hours) > 71 && Number(made.hours) <= 72, `expires in 72 hours (${made.hours})`);
      const first = await auth.login("sir-first", "short1");
      assert.ok(first && "token" in first, "it signs in within the 72 hours");

      // Never changed, and the 72 hours pass.
      await q("UPDATE users SET temp_password_expires_at = now() - interval '1 minute' WHERE username = 'sir-first'");
      assert.deepEqual(await auth.login("sir-first", "short1"), { refused: "temp_expired" });
      await reboot();
      assert.deepEqual(await auth.login("sir-first", "short1"), { refused: "temp_expired" }, "a restart with the same password changes nothing");

      // The way back: whoever runs the server sets a different password and restarts.
      process.env.COMPASSDOCS_ADMIN_PASSWORD = "A-much-better-password-1";
      await reboot();
      const renewed = await expiry("sir-first");
      assert.equal(renewed.must, 0, "a password the policy accepts is not temporary");
      assert.equal(renewed.hours, null);
      const ok = await auth.login("sir-first", "A-much-better-password-1");
      assert.ok(ok && "token" in ok, "the new password signs in");
      assert.equal((await audits("user.first_admin_password_renewed")).length, 1, "on the audit log");

      // Once another account exists, an administrator resets passwords; the environment no longer does.
      await user("f6-second", { role: "admin" });
      await q("UPDATE users SET must_change_password = 1, temp_password_expires_at = now() - interval '1 minute' WHERE username = 'sir-first'");
      process.env.COMPASSDOCS_ADMIN_PASSWORD = "Yet-another-password-22";
      await reboot();
      assert.deepEqual(await auth.login("sir-first", "Yet-another-password-22"), null, "not taken");
      assert.equal((await audits("user.first_admin_password_renewed")).length, 1);
    } finally {
      delete process.env.COMPASSDOCS_ADMIN_USER;
      delete process.env.COMPASSDOCS_ADMIN_PASSWORD;
      await q("UPDATE users SET must_change_password = 0, temp_password_expires_at = NULL WHERE username = 'sir-first'");
    }
  });
});

describe("F5: an administrator's password reset", () => {
  test("clears the account's sign-in budget, which is kept under the account's id", async () => {
    const admin = await user("f5-admin", { role: "admin" });
    const target = await user("f5-target");
    const tok = await session(admin.id);
    // A stranger spends the account's budget from many addresses.
    for (let i = 0; i < 12; i++) guard.beginLoginAttempt(target.username, `198.18.5.${i + 1}`, { account: target.id, known: false });
    assert.ok(guard.loginRetryAfter(target.username, "198.18.6.1", { account: target.id, known: false }) > 0, "the account is delayed");
    const r = await usersRoute.PATCH(as(tok, `${ORIGIN}/api/admin/users/${target.id}`, body("PATCH", { resetPassword: "A-new-temporary-pass-1" })), {
      params: Promise.resolve({ id: String(target.id) }),
    });
    assert.equal(r.status, 200);
    assert.equal(guard.loginRetryAfter(target.username, "198.18.6.1", { account: target.id, known: false }), 0, "the reset cleared it");
    const signedIn = await post(target.username, "A-new-temporary-pass-1", "198.18.6.1");
    assert.equal(signedIn.status, 200, "the owner signs in with the new password at once");
  });
});

/** An account with an authenticator set up; `secret` makes its codes. */
async function withTotp(tag: string, opts: { role?: string } = {}) {
  const u = await user(tag, opts);
  const secret = totp.generateTotpSecret();
  await db.setPendingTotpSecret(u.id, secret);
  await db.enableTotp(u.id, []);
  return { ...u, secret };
}

describe("F4: one authenticator code opens one session", () => {
  test("two sign-ins sent at once with the same code: one signs in, the other is asked again", async () => {
    const u = await withTotp("f4");
    const code = totp.totpCode(u.secret);
    const results = await Promise.all([auth.login(u.username, PW, code), auth.login(u.username, PW, code)]);
    const signedIn = results.filter((r) => r && "token" in r).length;
    const asked = results.filter((r) => r && "totp_required" in r).length;
    assert.equal(signedIn, 1, "exactly one session");
    assert.equal(asked, 1, "the other is refused");
    assert.equal((await q("SELECT 1 FROM sessions WHERE user_id = $1", [u.id])).length, 1);
    assert.equal(await db.recordTotpStep(u.id, 1), false, "an older step is never recorded over a newer one");
  });
});

describe("F3: wrong two-step codes are capped", () => {
  const WRONG = "000000";
  const wrong = (u: { secret: string }) => (totp.totpCode(u.secret) === WRONG ? "111111" : WRONG);
  const failed = async (id: number) => (await q<{ n: number }>("SELECT totp_failed_codes AS n FROM users WHERE id = $1", [id]))[0].n;
  const notices = (email: string) => q("SELECT 1 FROM mail_outbox WHERE kind = 'security_notice' AND recipients LIKE $1", [`%${email}%`]);
  const recovery = async (id: number, code: string) => {
    const { createHash } = await import("node:crypto");
    await q("UPDATE users SET totp_recovery = $1 WHERE id = $2", [JSON.stringify([createHash("sha256").update(code).digest("hex")]), id]);
  };

  test("nine wrong codes and then the right one: signed in, and the count starts again", async () => {
    const u = await withTotp("f3-nine");
    for (let i = 0; i < 9; i++) assert.deepEqual(await auth.login(u.username, PW, wrong(u)), { totp_required: true });
    assert.equal(await failed(u.id), 9);
    const ok = await auth.login(u.username, PW, totp.totpCode(u.secret));
    assert.ok(ok && "token" in ok);
    assert.equal(await failed(u.id), 0);
  });

  test("the tenth wrong code locks the account's codes: even the right code is refused, the owner is told once, and it is audited", async () => {
    const u = await withTotp("f3-lock");
    for (let i = 0; i < 9; i++) await auth.login(u.username, PW, wrong(u), { ip: "198.18.30.1" });
    assert.equal((await audits("auth.two_step_locked", "target_id = $1", [u.id])).length, 0);
    assert.deepEqual(await auth.login(u.username, PW, wrong(u), { ip: "198.18.30.1" }), { totp_required: true, locked: true }, "the tenth says so");
    for (let i = 0; i < 3; i++) assert.deepEqual(await auth.login(u.username, PW, wrong(u)), { totp_required: true, locked: true });
    assert.deepEqual(await auth.login(u.username, PW, totp.totpCode(u.secret)), { totp_required: true, locked: true }, "the right code is refused too");
    assert.deepEqual(await auth.login(u.username, PW), { totp_required: true, locked: true }, "and the code step says so before any code");
    assert.equal(await failed(u.id), 10, "nothing more is counted");
    const rows = await audits("auth.two_step_locked", "target_id = $1", [u.id]);
    assert.equal(rows.length, 1, "audited once");
    assert.deepEqual(rows[0].details, { wrong_codes: 10, via: "sign_in" });
    assert.equal(rows[0].ip, "198.18.30.1");
    assert.equal((await notices(u.email)).length, 1, "one notice to the owner");

    // The sign-in form says what to do.
    const res = await post(u.username, PW, "198.18.30.2", { totp_code: totp.totpCode(u.secret) });
    assert.equal(res.status, 401);
    const said = await res.json();
    assert.equal(said.code, "two_step_locked");
    assert.match(said.error, /recovery code/);

    // The way back, one: a recovery code signs in and lifts the lock.
    await recovery(u.id, "abcd-efgh");
    const viaRecovery = await auth.login(u.username, PW, "abcd-efgh");
    assert.ok(viaRecovery && "token" in viaRecovery, "a recovery code signs in");
    assert.equal(await failed(u.id), 0);
    await q("UPDATE users SET totp_last_step = 0 WHERE id = $1", [u.id]);
    const again = await auth.login(u.username, PW, totp.totpCode(u.secret));
    assert.ok(again && "token" in again, "and authenticator codes work again");
  });

  test("the way back, two: an administrator's reset of two-step sign-in", async () => {
    const admin = await user("f3-admin", { role: "admin" });
    const u = await withTotp("f3-reset");
    for (let i = 0; i < 10; i++) await auth.login(u.username, PW, wrong(u));
    assert.deepEqual(await auth.login(u.username, PW, totp.totpCode(u.secret)), { totp_required: true, locked: true });
    const r = await usersRoute.PATCH(as(await session(admin.id), `${ORIGIN}/api/admin/users/${u.id}`, body("PATCH", { reset2fa: true })), {
      params: Promise.resolve({ id: String(u.id) }),
    });
    assert.equal(r.status, 200);
    assert.equal(await failed(u.id), 0);
    const ok = await auth.login(u.username, PW);
    assert.ok(ok && "token" in ok, "signs in with the password and sets two-step up again");
  });

  test("guesses sent at once are each counted before any is checked: one try left means one code checked", async () => {
    const u = await withTotp("f3-burst");
    await q("UPDATE users SET totp_failed_codes = 9 WHERE id = $1", [u.id]);
    const results = await Promise.all(Array.from({ length: 6 }, () => auth.login(u.username, PW, wrong(u))));
    assert.equal(results.filter((r) => r && "locked" in r).length, 6, "the one that used the last try, and the five that met the lock");
    assert.equal(await failed(u.id), 10);
    assert.equal((await audits("auth.two_step_locked", "target_id = $1", [u.id])).length, 1, "the lock engaged once");
    assert.equal((await notices(u.email)).length, 1);
  });

  test("turning two-step off with wrong codes counts toward the same cap", async () => {
    const u = await withTotp("f3-off");
    await q("UPDATE users SET totp_failed_codes = 8 WHERE id = $1", [u.id]);
    const tok = await session(u.id, "password_totp");
    const off = (code: string, ip: string) => twoFaRoute.POST(as(tok, `${ORIGIN}/api/account/2fa`, body("POST", { action: "disable", code }, ip)));
    assert.equal((await off(wrong(u), "198.18.31.1")).status, 400);
    const tenth = await off(wrong(u), "198.18.31.2");
    assert.equal((await tenth.json()).code, "two_step_locked");
    assert.equal((await off(totp.totpCode(u.secret), "198.18.31.3")).status, 400, "locked: the right code no longer turns it off");
    assert.equal((await audits("auth.two_step_locked", "target_id = $1", [u.id]))[0]?.details?.via, "turn_off");
    await recovery(u.id, "wxyz-1234");
    assert.equal((await off("wxyz-1234", "198.18.31.4")).status, 200, "a recovery code does");
  });
});

describe("F2: an address the account signs in from", () => {
  test("is slowed up to the same ceiling as any other, takes twenty failures an hour, then is refused until the hour ends", (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
    const account = 7_200_000 + ++seq;
    const ip = "198.18.20.1";
    const ctx = { account, known: true };
    const started = Date.now();
    let counted = 0;
    let longestWait = 0;
    const engagedAt: number[] = [];
    let capWait = 0;
    // Someone at (or forging) the known address guesses as fast as the queue allows.
    for (let i = 0; i < 400 && Date.now() - started < 59 * 60_000; i++) {
      const a = guard.beginLoginAttempt("victim", ip, ctx);
      if (a.wait > 0) {
        longestWait = Math.max(longestWait, a.wait);
        if (counted === 20) {
          capWait = a.wait;
          break;
        }
        t.mock.timers.tick(a.wait * 1000);
        continue;
      }
      counted++;
      if (a.laneLockEngaged) engagedAt.push(counted);
      assert.equal(a.lockEngaged, !!a.laneLockEngaged, "audited when the delays begin and when the cap is reached");
      t.mock.timers.tick(a.slowMs ?? 0);
    }
    assert.equal(counted, 20, "twenty failures were let through (it was about 360 an hour)");
    assert.deepEqual(engagedAt, [5, 20]);
    assert.ok(longestWait >= 4 * 60, `the delay grew to minutes, as for any address (${longestWait} s)`);
    const left = Math.ceil((started + 3_600_000 - Date.now()) / 1000);
    assert.ok(capWait > 0 && Math.abs(capWait - left) <= 1, `refused until the hour ends (${capWait} s of ${left} s)`);
    assert.equal(guard.loginRetryAfter("victim", ip, ctx), capWait);
    // The hour ends: it starts again.
    t.mock.timers.tick(capWait * 1000 + 1000);
    assert.equal(guard.beginLoginAttempt("victim", ip, ctx).wait, 0);
  });

  test("the cap is the known address's own, and an administrator's reset or a sign-in clears it", () => {
    const account = 7_300_000 + ++seq;
    const lane = () => guard.beginLoginAttempt("victim2", "198.18.21.1", { account, known: true });
    // A stranger spends the account's budget from fifty addresses: the owner's address is not refused.
    for (let i = 0; i < 50; i++) guard.beginLoginAttempt("victim2", `198.18.22.${i + 1}`, { account, known: false });
    const owner = lane();
    assert.equal(owner.wait, 0, "the owner's address still gets through");
    assert.ok((owner.cover ?? 0) > 0, "and a wrong password there would be answered like anywhere else");
    guard.refundLoginAttempt(owner, true);
    assert.equal(lane().wait, 0, "a sign-in cleared its queue");
    guard.clearIdentifierThrottle(account);
    assert.equal(guard.loginRetryAfter("victim2", "198.18.23.1", { account, known: false }), 0, "the reset cleared the budget");
    assert.equal(lane().cover, 0);
  });

  test("answers like any other address while the account's budget is delaying: a wrong password gets the same 429, the right one signs in", async (t) => {
    // The clock stands still, so the budget's first delay (one second) does not run out between two requests on a slow machine.
    t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
    const owner = await user("f2-owner");
    const home = "198.18.24.1";
    await q("INSERT INTO audit_log (actor_id, actor_name, action, ip, at) VALUES ($1, 'x', 'auth.login', $2, now() - interval '3 days')", [owner.id, home]);
    for (let i = 0; i < 12; i++) await post(owner.username, "wrong-password-1", `198.18.25.${i + 1}`);
    const stranger = await post(owner.username, "wrong-password-1", "198.18.26.1");
    const known = await post(owner.username, "wrong-password-1", home);
    assert.equal(stranger.status, 429);
    assert.equal(known.status, 429, "the known address is told the same (it was 401: the oracle)");
    assert.ok(known.headers.get("retry-after"));
    const [a, b] = [await stranger.json(), await known.json()];
    const shape = (m: { error: string }) => m.error.replace(/\d+/g, "N");
    assert.equal(shape(b), shape(a), "the same sentence");
    assert.deepEqual(Object.keys(b), Object.keys(a));
    assert.equal((await post(owner.username, PW, home)).status, 200, "and the owner still signs in from home");
  });

  test("the audit log says when a known address began to be delayed", async () => {
    const owner = await user("f2-audit");
    const home = "198.18.27.1";
    await session(owner.id, "password", home);
    for (let i = 0; i < 5; i++) assert.equal((await post(owner.username, "wrong-password-1", home)).status, 401);
    const rows = await audits("auth.lockout", "ip = $1", [home]);
    assert.equal(rows.length, 1);
    assert.deepEqual(rows[0].details, { scope: "account", address: "known" });
  });
});

describe("F1: COMPASSDOCS_TRUSTED_PROXY_HOPS=0, no proxy in front", () => {
  test("a forged X-Forwarded-For is not an address: the account's budget holds whatever it says, nobody else is locked, and no forged address reaches the audit log", async (t) => {
    // The clock stands still, so the budget's first delay (one second) does not run out between two requests on a slow machine.
    t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
    const victim = await user("f1-hops");
    const bystander = await user("f1-bystander");
    process.env.COMPASSDOCS_TRUSTED_PROXY_HOPS = "0";
    try {
      const statuses: number[] = [];
      for (let i = 0; i < 12; i++) statuses.push((await post(victim.username, "wrong-password-1", `198.18.90.${i + 1}`)).status);
      assert.deepEqual(statuses.slice(0, 10), Array(10).fill(401), "ten wrong passwords are checked");
      assert.deepEqual(statuses.slice(10), [429, 429], "then the account waits, whatever address each request names");
      assert.equal((await post(bystander.username, PW, "198.18.90.99")).status, 200, "another account signs in: nothing was locked for everyone");
      const rows = await q<{ ip: string | null }>(
        "SELECT DISTINCT ip FROM audit_log WHERE action = 'auth.login_failed' AND at > now() - interval '1 minute' AND ip LIKE '198.18.90.%'"
      );
      assert.equal(rows.length, 0, "the audit log holds none of the forged addresses");
      assert.equal(await db.knownSignInAddress(bystander.id, "198.18.90.99"), false, "and a forged address never becomes a known one");
    } finally {
      delete process.env.COMPASSDOCS_TRUSTED_PROXY_HOPS;
      guard.clearIdentifierThrottle(victim.id);
    }
  });
});

describe("F1: the checks a session makes of its own account are counted per account, in the database", () => {
  const counters = async (id: number) =>
    (await q<{ n: number; locked: boolean }>("SELECT reauth_failed AS n, coalesce(reauth_locked_until > now(), false) AS locked FROM users WHERE id = $1", [id]))[0];
  const change = (tok: string, current: string, ip: string) =>
    changePasswordRoute.POST(as(tok, `${ORIGIN}/api/auth/change-password`, body("POST", { currentPassword: current, newPassword: "Brand-new-pass-12" }, ip)));
  /** Every request names another address, as a client can when port 3000 is reached without a proxy. */
  let n = 0;
  const forged = () => `198.18.${100 + (++n >> 8)}.${n & 255}`;

  test("the current password of a password change: five wrong tries from five addresses, and the sixth is refused wherever it comes from", async () => {
    const u = await user("f1-change");
    const stolen = await session(u.id);
    const other = await session(u.id);
    for (let i = 0; i < 5; i++) assert.equal((await change(stolen, "Not-the-password-1", forged())).status, 400, `try ${i + 1}`);
    const sixth = await change(stolen, "Not-the-password-1", forged());
    assert.equal(sixth.status, 429, "it used to get five more tries per address, for ever");
    assert.ok(Number(sixth.headers.get("retry-after")) > 800);
    assert.equal((await change(other, PW, forged())).status, 429, "the right password waits too, from any session");
    assert.deepEqual(await counters(u.id), { n: 5, locked: true }, "kept in the database: a restart or another replica sees it");
    const lock = await audits("auth.lockout", "target_id = $1", [u.id]);
    assert.equal(lock.length, 1);
    assert.equal(lock[0].details?.scope, "account");

    // Nothing else is touched: both sessions are still signed in, and the owner can sign in.
    for (const t of [stolen, other]) {
      currentToken = t;
      assert.equal((await auth.currentSession())?.user.id, u.id);
    }
    assert.equal((await post(u.username, PW, forged())).status, 200, "sign-in never reads this counter");

    // The way back: it ends by itself after 15 minutes.
    await q("UPDATE users SET reauth_locked_until = now() - interval '1 second', reauth_window_at = now() - interval '16 minutes' WHERE id = $1", [u.id]);
    assert.equal((await change(other, PW, forged())).status, 200);
    assert.deepEqual(await counters(u.id), { n: 0, locked: false }, "and a right answer clears the count");
  });

  test("the typed signature", async () => {
    const u = await user("f1-sign");
    const sign = (pw: string) => attestation.verifyAttestation(u, { signed_name: u.name, password: pw }, { ip: forged() });
    for (let i = 0; i < 5; i++) {
      const r = await sign("Not-the-password-1");
      assert.ok(!r.ok && r.status === 409);
      assert.equal(!r.ok && r.lock_engaged, i === 4, "the fifth says the lock engaged");
    }
    const sixth = await sign(PW);
    assert.ok(!sixth.ok && sixth.status === 429 && sixth.code === "locked", "refused from a sixth address, right password or not");
    assert.equal((await counters(u.id)).locked, true);
  });

  test("the code that turns two-step sign-in off", async () => {
    const u = await withTotp("f1-off");
    const tok = await session(u.id, "password_totp");
    const off = (code: string) => twoFaRoute.POST(as(tok, `${ORIGIN}/api/account/2fa`, body("POST", { action: "disable", code }, forged())));
    const wrong = totp.totpCode(u.secret) === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) assert.equal((await off(wrong)).status, 400);
    assert.equal((await off(wrong)).status, 429);
    assert.equal((await off(totp.totpCode(u.secret))).status, 429, "the right code waits as well");
    assert.equal((await q<{ e: number }>("SELECT totp_enabled AS e FROM users WHERE id = $1", [u.id]))[0].e, 1, "two-step is still on");
    assert.equal((await audits("auth.lockout", "target_id = $1", [u.id]))[0]?.details?.via, "two_step_off");
  });

  test("a burst sent at once gets five checks between them, and an administrator's reset clears the count", async () => {
    const admin = await user("f1-admin", { role: "admin" });
    const u = await user("f1-burst");
    const results = await Promise.all(
      Array.from({ length: 12 }, () => attestation.verifyAttestation(u, { signed_name: u.name, password: "Not-the-password-1" }, { ip: forged() }))
    );
    assert.equal(results.filter((r) => !r.ok && r.status === 409).length, 5, "five were checked");
    assert.equal(results.filter((r) => !r.ok && r.status === 429).length, 7);
    const r = await usersRoute.PATCH(as(await session(admin.id), `${ORIGIN}/api/admin/users/${u.id}`, body("PATCH", { resetPassword: "A-new-temporary-pass-1" })), {
      params: Promise.resolve({ id: String(u.id) }),
    });
    assert.equal(r.status, 200);
    assert.deepEqual(await counters(u.id), { n: 0, locked: false });
  });
});

describe("F7: the two-step lifecycle", () => {
  const twoFa = (tok: string, b: unknown, ip = "198.18.40.1") => twoFaRoute.POST(as(tok, `${ORIGIN}/api/account/2fa`, body("POST", b, ip)));
  const alive = async (tok: string) => (await q("SELECT 1 FROM sessions WHERE md5(token) = $1", [db.sessionSid(tok)])).length === 1;

  test("setting it up from Account, Security asks for the current password", async () => {
    const u = await user("f7-setup");
    const tok = await session(u.id);
    const none = await twoFa(tok, { action: "setup" });
    assert.equal(none.status, 400, "a session alone could set up an authenticator before");
    assert.equal((await none.json()).code, "password_required");
    const bad = await twoFa(tok, { action: "setup", password: "Not-the-password-1" });
    assert.equal(bad.status, 400);
    assert.equal((await bad.json()).code, "password_incorrect");
    assert.equal((await audits("auth.login_failed", "target_id = $1", [u.id]))[0]?.details?.via, "two_step_setup");
    assert.equal((await db.getTotpState(u.id))?.secret, null, "no secret was prepared");
    const ok = await twoFa(tok, { action: "setup", password: PW });
    assert.equal(ok.status, 200);
    assert.ok((await ok.json()).secret);
    assert.equal((await (await twoFaRoute.GET()).json()).password_needed, true);
  });

  test("the wrong password there is counted on the account: five tries, whatever the address", async () => {
    const u = await user("f7-guess");
    const tok = await session(u.id);
    for (let i = 0; i < 5; i++) assert.equal((await twoFa(tok, { action: "setup", password: "Not-the-password-1" }, `198.18.41.${i + 1}`)).status, 400);
    assert.equal((await twoFa(tok, { action: "setup", password: PW }, "198.18.41.99")).status, 429);
  });

  test("the forced set-up step and an account without a password are not asked", async () => {
    const forced = await user("f7-forced");
    const sso = await user("f7-sso", { password: null, provider: "oidc" });
    await db.setSetting("require_two_step", "everyone");
    try {
      const tok = await session(forced.id, "password");
      currentToken = tok;
      assert.equal((await auth.currentSession())?.pending, "two_step", "this session owes the step");
      assert.equal((await twoFa(tok, { action: "setup" })).status, 200, "its password was typed at sign-in, moments ago");
    } finally {
      await q("DELETE FROM settings WHERE key = 'require_two_step'");
    }
    const ssoTok = await session(sso.id, "sso");
    assert.equal((await twoFa(ssoTok, { action: "setup" })).status, 200, "no password to ask for");
    assert.equal((await (await twoFaRoute.GET()).json()).password_needed, false);
  });

  test("turning it on ends the account's other sessions, and so does turning it off; this session stays", async () => {
    const u = await user("f7-onoff");
    const mine = await session(u.id);
    const other = await session(u.id);
    const setup = await (await twoFa(mine, { action: "setup", password: PW })).json();
    const on = await twoFa(mine, { action: "enable", code: totp.totpCode(setup.secret) });
    assert.equal(on.status, 200);
    assert.equal((await on.json()).other_sessions, 1);
    assert.equal(await alive(other), false, "a session opened with the password alone does not outlive the change");
    assert.equal(await alive(mine), true);

    const second = await session(u.id, "password_totp");
    const off = await twoFa(mine, { action: "disable", code: totp.totpCode(setup.secret) });
    assert.equal(off.status, 200);
    assert.equal(await alive(second), false);
    assert.equal(await alive(mine), true);
    const rows = await q<{ action: string; details: { other_sessions: number } }>(
      "SELECT action, details FROM audit_log WHERE actor_id = $1 AND action IN ('auth.2fa_enabled', 'auth.2fa_disabled') ORDER BY id",
      [u.id]
    );
    assert.deepEqual(rows.map((r) => [r.action, r.details.other_sessions]), [["auth.2fa_enabled", 1], ["auth.2fa_disabled", 1]]);
  });

  test("an administrator's reset ends the account's sessions; resetting their own keeps the session they are using", async () => {
    const admin = await withTotp("f7-admin", { role: "admin" });
    const u = await withTotp("f7-target");
    const adminTok = await session(admin.id, "password_totp");
    const adminOther = await session(admin.id, "password_totp");
    const targetTok = await session(u.id, "password_totp");
    const reset = (id: number) =>
      usersRoute.PATCH(as(adminTok, `${ORIGIN}/api/admin/users/${id}`, body("PATCH", { reset2fa: true })), { params: Promise.resolve({ id: String(id) }) });
    assert.equal((await reset(u.id)).status, 200);
    assert.equal(await alive(targetTok), false, "the account's sessions end with its second factor");
    assert.equal((await reset(admin.id)).status, 200);
    assert.equal(await alive(adminOther), false);
    assert.equal(await alive(adminTok), true, "the administrator is not signed out of the page they are on");
  });

  test("switching SSO only on ends the password sessions already open, except the break-glass accounts' and the administrator's own", async () => {
    const acting = await user("f7-acting", { role: "admin" });
    const glass = await user("f7-glass", { role: "admin" });
    const editor = await user("f7-editor", { role: "editor" });
    const linked = await user("f7-linked", { provider: "oidc" });
    const actingTok = await session(acting.id);
    const glassTok = await session(glass.id, "password_totp");
    const editorPw = await session(editor.id);
    const editorOld = await session(editor.id, null);
    const linkedSso = await session(linked.id, "sso");
    const linkedPw = await session(linked.id);
    const keys = ["sso_enabled", "sso_tenant", "sso_client_id", "sso_client_secret", "sso_only", "sso_break_glass_user_ids"];
    for (const [k, v] of [["sso_enabled", "1"], ["sso_tenant", "contoso.example"], ["sso_client_id", "client"], ["sso_client_secret", "secret"]]) await db.setSetting(k, v);
    routing.setSignInSetupForTests(null);
    const patch = (b: unknown) => ssoRoute.PATCH(as(actingTok, `${ORIGIN}/api/admin/sso`, body("PATCH", b)));
    try {
      assert.equal((await routing.signInSetup()).ssoOnly, false);
      const r = await patch({ sso_only: true, break_glass_user_ids: [glass.id] });
      assert.equal(r.status, 200);
      assert.equal((await routing.signInSetup()).ssoOnly, true);
      assert.equal(await alive(editorPw), false, "a password session stayed signed in for up to 30 days before");
      assert.equal(await alive(editorOld), false, "one from before sessions recorded how they were opened");
      assert.equal(await alive(linkedPw), false);
      assert.equal(await alive(linkedSso), true, "a single sign-on session is what the rule asks for");
      assert.equal(await alive(glassTok), true, "a break-glass account may still use its password");
      assert.equal(await alive(actingTok), true, "the administrator who switched it on can still turn it off");
      const [row] = (await audits("settings.sso", "actor_id = $1", [acting.id])).slice(-1);
      assert.ok(Number(row.details?.password_sessions_ended) >= 3, JSON.stringify(row.details));
      // Saving again while it is on ends nothing more.
      const again = await session(glass.id, "password_totp");
      assert.equal((await patch({ sso_only: true })).status, 200);
      assert.equal(await alive(again), true);
    } finally {
      routing.setSignInSetupForTests(() => ({ oidc: null, saml: null, ssoOnly }));
      for (const k of keys) await q("DELETE FROM settings WHERE key = $1", [k]);
    }
  });
});

describe("F8: a refusal never says that two names are one account", () => {
  // The clock stands still in both tests, so the budget's first delay (one second after ten failures)
  // does not run out between two requests.
  test("with the account's budget spent through its username, its email answers exactly as an email nobody has; the budget still holds", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
    const owner = await user("f8-owner");
    const nobody = `sir-f8-nobody-${++seq}@sir.test`;
    // A stranger guesses at the username from many addresses until the account's budget is delaying.
    for (let i = 0; i < 12; i++) await post(owner.username, "wrong-password-1", `198.18.80.${i + 1}`);
    assert.equal((await post(owner.username, "wrong-password-1", "198.18.81.1")).status, 429, "the username itself waits, as any name guessed at twelve times does");

    // The probe: one try with each email, from a fresh address each.
    const linked = await post(owner.email, "wrong-password-1", "198.18.81.2");
    const unlinked = await post(nobody, "wrong-password-1", "198.18.81.3");
    assert.equal(unlinked.status, 401);
    assert.equal(linked.status, 401, "it was 429: the account's budget showing through its other name");
    assert.deepEqual(await linked.json(), await unlinked.json(), "the same answer");

    // The budget is not weakened: the right password through the email is not checked either.
    const right = await post(owner.email, PW, "198.18.81.4");
    assert.equal(right.status, 401);
    assert.equal((await q("SELECT 1 FROM sessions WHERE user_id = $1", [owner.id])).length, 0, "no session");
    const [row] = (await audits("auth.login_failed", "ip = '198.18.81.4'")).slice(-1);
    assert.deepEqual(row.details, { not_checked: "account_delayed" }, "the audit log says the attempt was not checked");

    // Both emails then run into their own budgets at the same count.
    const until429 = async (name: string, net: number) => {
      for (let i = 0; i < 20; i++) if ((await post(name, "wrong-password-1", `198.18.${net}.${i + 10}`)).status === 429) return i;
      return -1;
    };
    const a = await until429(nobody, 82);
    assert.ok(a >= 0, "an email nobody has is refused after its own ten failures");
    const other = await user("f8-other");
    for (let i = 0; i < 12; i++) await post(other.username, "wrong-password-1", `198.18.84.${i + 1}`);
    await post(other.email, "wrong-password-1", "198.18.85.1");
    assert.equal(await until429(other.email, 86), a, "and an account's email after exactly as many: nothing to tell them apart");
  });

  test("the way back is unchanged: an address the account signs in from still gets in, and an administrator's reset clears everything", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
    const admin = await user("f8-admin", { role: "admin" });
    const owner = await user("f8-home");
    const home = "198.18.87.1";
    await session(owner.id, "password", home);
    for (let i = 0; i < 12; i++) await post(owner.username, "wrong-password-1", `198.18.88.${i + 1}`);
    assert.equal((await post(owner.email, PW, home)).status, 200, "from home, with either name");
    for (let i = 0; i < 12; i++) await post(owner.username, "wrong-password-1", `198.18.89.${i + 1}`);
    assert.equal((await post(owner.email, PW, "198.18.89.99")).status, 401, "from a new address the account is still held");
    const r = await usersRoute.PATCH(as(await session(admin.id), `${ORIGIN}/api/admin/users/${owner.id}`, body("PATCH", { resetPassword: "A-new-temporary-pass-1" })), {
      params: Promise.resolve({ id: String(owner.id) }),
    });
    assert.equal(r.status, 200);
    assert.equal((await post(owner.email, "A-new-temporary-pass-1", "198.18.89.100")).status, 200, "after the reset, the email signs in from anywhere");
    assert.equal((await post(owner.username, "A-new-temporary-pass-1", "198.18.89.101")).status, 200, "and so does the username");
  });
});

