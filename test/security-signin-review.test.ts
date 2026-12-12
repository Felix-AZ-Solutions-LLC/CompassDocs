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
const STUBS = path.join(__dirname, "stubs");
const HEADERS_STUB = path.join(STUBS, "next-headers.signin-review.virtual.js");
{
  const m = new Module(HEADERS_STUB);
  m.filename = HEADERS_STUB;
  m.loaded = true;
  m.exports = {
    headers: async () => new Headers(currentRequest?.headers ?? {}),
    cookies: async () => ({
      get: (name: string) => (name === "compass_session" && currentToken ? { name, value: currentToken } : undefined),
      getAll: () => [],
      has: () => false,
    }),
    draftMode: async () => ({ isEnabled: false }),
  };
  require.cache[HEADERS_STUB] = m;
  const loader = Module as unknown as { _resolveFilename: (r: string, p: unknown, ...rest: unknown[]) => string };
  const resolve = loader._resolveFilename;
  loader._resolveFilename = function (request: string, parent: unknown, ...rest: unknown[]) {
    if (request === "next/headers") return HEADERS_STUB;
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
  /* eslint-enable @typescript-eslint/no-require-imports */
  await db.getSetting("__schema_bootstrap__");
});

after(async () => {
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
