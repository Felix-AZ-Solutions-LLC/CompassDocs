// The single sign-on and provisioning review of December 2026 (after
// 1.26.0): the fixes that live in core.
//
//   F1  the SCIM token may not change or deactivate an administrator (by
//       role or by admin-grade permissions through a custom role), a
//       break-glass account, a local account it did not create or a service
//       account, and may not give an account an externalId another account
//       of the same provider holds; a provisioned ordinary user is updated
//       and deactivated as before. Making the token needs "Mint SCIM token".
//   F5  a custom OIDC authority must be a well-formed https URL with no
//       credentials (the core half: what the settings route saves).
//   F8  the default role for auto-provisioned accounts is never admin, and
//       the SAML and SCIM permissions are admin-grade.
//   F9  external-id lookups are scoped by provider.
//
// It runs on a database of its own (created from DATABASE_URL's server and
// dropped afterwards), so the settings it changes never reach the shared
// database the other suites use. Nothing here contacts a network service.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/security-provisioning-review.test.ts

import Module from "node:module";
import path from "node:path";
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { Client } from "pg";

process.env.COMPASSDOCS_SECRET_KEY ||= "7c4f0d5e8a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5";
process.env.COMPASSDOCS_AUDIT_STDOUT = "0";
delete process.env.COMPASSDOCS_SSO_ONLY_DISABLED;
delete process.env.COMPASSDOCS_BASE_URL;
delete process.env.COMPASSDOCS_ADMIN_USER;
delete process.env.COMPASSDOCS_ADMIN_PASSWORD;

let currentRequest: Request | null = null;
let currentToken = "";
const edition = { features: ["sso", "scim"] as string[] };
const STUBS = path.join(__dirname, "stubs");
const HEADERS_STUB = path.join(STUBS, "next-headers.provisioning-review.virtual.js");
const EE_STUB = path.join(STUBS, "ee.provisioning-review.virtual.js");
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
let password: typeof import("../src/lib/password");
let scim: typeof import("../src/lib/scim");
let security: typeof import("../src/lib/sign-in-security");
let ssoConfig: typeof import("../src/lib/sso-config");
let samlConfig: typeof import("../src/lib/saml-config");
let vendor: typeof import("../src/lib/sso-vendor");
let usersRoute: typeof import("../src/app/api/scim/v2/Users/route");
let userRoute: typeof import("../src/app/api/scim/v2/Users/[id]/route");
let adminScimRoute: typeof import("../src/app/api/admin/scim/route");
let ssoRoute: typeof import("../src/app/api/admin/sso/route");
let samlRoute: typeof import("../src/app/api/admin/saml/route");
let adminUserRoute: typeof import("../src/app/api/admin/users/[id]/route");
let unlinkRoute: typeof import("../src/app/api/admin/sso/unlink/route");
let routing: typeof import("../src/lib/sign-in-routing");
/* eslint-enable @typescript-eslint/no-require-imports */

const SHARED = process.env.DATABASE_URL;
const NAME = `compassdocs_spr_${Date.now()}`;
const ORIGIN = "https://docs.example.test";
const TOKEN = "cdscim_provisioning_review_token";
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
  password = require("../src/lib/password");
  scim = require("../src/lib/scim");
  security = require("../src/lib/sign-in-security");
  ssoConfig = require("../src/lib/sso-config");
  samlConfig = require("../src/lib/saml-config");
  vendor = require("../src/lib/sso-vendor");
  usersRoute = require("../src/app/api/scim/v2/Users/route");
  userRoute = require("../src/app/api/scim/v2/Users/[id]/route");
  adminScimRoute = require("../src/app/api/admin/scim/route");
  ssoRoute = require("../src/app/api/admin/sso/route");
  samlRoute = require("../src/app/api/admin/saml/route");
  adminUserRoute = require("../src/app/api/admin/users/[id]/route");
  unlinkRoute = require("../src/app/api/admin/sso/unlink/route");
  routing = require("../src/lib/sign-in-routing");
  /* eslint-enable @typescript-eslint/no-require-imports */
  await db.getSetting("__schema_bootstrap__");
  await scim.storeScimToken(TOKEN);
});

after(async () => {
  await db?.pool().end().catch(() => {});
  process.env.DATABASE_URL = SHARED;
  await adminSql(`DROP DATABASE IF EXISTS ${NAME} WITH (FORCE)`).catch(() => {});
});

const q = <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => db.pool().query(sql, params).then((r) => r.rows as T[]);

/** An account as a person or single sign-on made it (not through SCIM). */
async function user(tag: string, opts: { role?: string; provider?: string; externalId?: string | null; status?: string; withPassword?: boolean } = {}) {
  const provider = opts.provider ?? "local";
  const pw = opts.withPassword ?? provider === "local" ? await password.hashPassword("Correct-horse-battery-1") : { hash: null, salt: null };
  const name = `spr-${tag}-${++seq}`;
  const r = await q<{ id: number }>(
    `INSERT INTO users (username, name, email, role, status, auth_provider, external_id, password_hash, password_salt)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
    [name, `Spr ${tag}`, `${name}@spr.test`, opts.role ?? "viewer", opts.status ?? "active", provider, opts.externalId ?? null, pw.hash, pw.salt]
  );
  return { id: r[0].id, username: name, email: `${name}@spr.test` };
}

const row = async (id: number) =>
  (await q<{ username: string; name: string; email: string; status: string; external_id: string | null; auth_provider: string }>(
    "SELECT username, name, email, status, external_id, auth_provider FROM users WHERE id = $1",
    [id]
  ))[0];

const refusals = (id: number) =>
  q<{ details: { reason: string; operation: string } }>("SELECT details FROM audit_log WHERE action = 'scim.refused' AND target_id = $1 ORDER BY id", [id]);

/** A request from the provisioning client. */
function scimReq(method: string, pathname: string, payload?: unknown, token = TOKEN): Request {
  return new Request(`${ORIGIN}/api/scim/v2${pathname}`, {
    method,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/scim+json" },
    ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
  });
}
const params = (id: number) => ({ params: Promise.resolve({ id: String(id) }) });
const patch = (id: number, ops: unknown[]) =>
  userRoute.PATCH(scimReq("PATCH", `/Users/${id}`, { schemas: ["urn:ietf:params:scim:api:messages:2.0:PatchOp"], Operations: ops }), params(id));
const put = (id: number, payload: unknown) => userRoute.PUT(scimReq("PUT", `/Users/${id}`, payload), params(id));
const del = (id: number) => userRoute.DELETE(scimReq("DELETE", `/Users/${id}`), params(id));
const create = (payload: Record<string, unknown>) =>
  usersRoute.POST(scimReq("POST", "/Users", { schemas: ["urn:ietf:params:scim:schemas:core:2.0:User"], ...payload }));

/** A browser session, for the settings routes. */
async function session(id: number): Promise<string> {
  const t = password.newToken();
  await db.createSession(t, id, new Date(Date.now() + 3_600_000).toISOString(), "198.51.100.9", "provisioning-review.test", "password");
  return t;
}
function as(token: string, url: string, method: string, b?: unknown): Request {
  currentToken = token;
  currentRequest = new Request(url, { method, headers: { "content-type": "application/json" }, ...(b === undefined ? {} : { body: JSON.stringify(b) }) });
  return currentRequest;
}

/** A custom role holding `permissions`, given to `userId` for the whole workspace. */
async function grant(userId: number, permissions: string[]): Promise<void> {
  const role = await db.createRole({ name: `Spr role ${++seq}`, permissions });
  assert.ok("id" in role, JSON.stringify(role));
  assert.deepEqual(await db.assignRole({ roleId: role.id, userId }), { ok: true });
}

describe("Letting an account link to single sign-on again (1.28.1)", () => {
  const call = async (token: string, id: number, body: unknown) =>
    adminUserRoute.PATCH(as(token, `${ORIGIN}/api/admin/users/${id}`, "PATCH", body), params(id));

  test("an administrator unlinks one account: it is local, signed out, audited, and routed back to single sign-on", async () => {
    const admin = await user("unlinker", { role: "admin" });
    const token = await session(admin.id);
    const person = await user("linked", { provider: "oidc", externalId: "old-identity" });
    await session(person.id);
    const res = await call(token, person.id, { unlinkSso: true });
    assert.equal(res.status, 200, JSON.stringify(await res.clone().json()));
    const after = await row(person.id);
    assert.equal(after.auth_provider, "local");
    assert.equal(after.external_id, null);
    assert.equal((await q("SELECT 1 FROM sessions WHERE user_id = $1", [person.id])).length, 0);
    assert.equal((await q("SELECT 1 FROM audit_log WHERE action = 'user.unlink_sso' AND target_id = $1", [person.id])).length, 1);
    // No password, so the sign-in page sends them to the provider, not to a password box.
    const setup = { ssoOnly: false, oidc: { id: "oidc", domains: [] }, saml: null } as never;
    assert.deepEqual(await routing.routeByAccount(person.email, setup), { step: "sso", providers: ["oidc"] });
    // A local account with a password still gets the password step.
    const local = await user("has-password");
    assert.deepEqual(await routing.routeByAccount(local.email, setup), { step: "password" });
    // Nothing left to unlink.
    assert.equal((await call(token, person.id, { unlinkSso: true })).status, 409);
  });

  test("an administrator with no password is not unlinked: single sign-on would never link them again", async () => {
    const admin = await user("unlinker2", { role: "admin" });
    const token = await session(admin.id);
    const other = await user("sso-admin", { role: "admin", provider: "saml", externalId: "a@spr.test" });
    const res = await call(token, other.id, { unlinkSso: true });
    assert.equal(res.status, 409);
    assert.match((await res.json()).error, /has no password/);
    assert.equal((await row(other.id)).external_id, "a@spr.test");
    const both = await user("sso-admin-pw", { role: "admin", provider: "saml", externalId: "b@spr.test", withPassword: true });
    assert.equal((await call(token, both.id, { unlinkSso: true })).status, 200);
  });

  test("everyone at once, but administrators by role or by permission; a viewer may not", async () => {
    const admin = await user("mover", { role: "admin" });
    const a = await user("mv-a", { provider: "oidc", externalId: "mv-a" });
    const b = await user("mv-b", { provider: "saml", externalId: "mv-b" });
    const boss = await user("mv-boss", { role: "admin", provider: "oidc", externalId: "mv-boss" });
    const delegate = await user("mv-delegate", { provider: "oidc", externalId: "mv-delegate" });
    await grant(delegate.id, ["user.reset_password"]);
    const viewer = await user("mv-viewer");
    const denied = await unlinkRoute.POST(as(await session(viewer.id), `${ORIGIN}/api/admin/sso/unlink`, "POST"));
    assert.equal(denied.status, 403);
    assert.equal((await row(a.id)).external_id, "mv-a");
    const res = await unlinkRoute.POST(as(await session(admin.id), `${ORIGIN}/api/admin/sso/unlink`, "POST"));
    assert.equal(res.status, 200);
    assert.ok((await res.json()).unlinked >= 2);
    assert.equal((await row(a.id)).external_id, null);
    assert.equal((await row(b.id)).auth_provider, "local");
    assert.equal((await row(boss.id)).external_id, "mv-boss");
    assert.equal((await row(delegate.id)).external_id, "mv-delegate");
  });

  test("SAML's URLs come from the configured address alone; with none the panel is told so", async () => {
    const admin = await user("saml-viewer", { role: "admin" });
    const read = async () => {
      as(await session(admin.id), `${ORIGIN}/api/admin/saml`, "GET");
      return (await samlRoute.GET()).json();
    };
    const none = await read();
    assert.equal(none.has_address, false);
    assert.equal(none.sp_acs_url, "");
    process.env.COMPASSDOCS_BASE_URL = "https://wiki.example.test";
    try {
      const some = await read();
      assert.equal(some.has_address, true);
      assert.ok(some.sp_acs_url.startsWith("https://wiki.example.test/"));
    } finally {
      delete process.env.COMPASSDOCS_BASE_URL;
    }
  });
});

describe("F1: what the SCIM token may change", () => {
  test("a provisioned ordinary user is updated, deactivated, re-activated and deleted as before", async () => {
    const made = await create({ userName: `spr-ordinary-${++seq}@spr.test`, externalId: `ext-ordinary-${seq}`, displayName: "Ordinary Person" });
    assert.equal(made.status, 201);
    const id = Number((await made.json()).id);
    assert.equal((await row(id)).auth_provider, "oidc");
    assert.equal((await patch(id, [{ op: "replace", path: "displayName", value: "Renamed Person" }])).status, 200);
    assert.equal((await row(id)).name, "Renamed Person");
    assert.equal((await put(id, { userName: `spr-ordinary-renamed-${seq}@spr.test`, externalId: `ext-ordinary-${seq}`, active: true })).status, 200);
    assert.equal((await row(id)).username, `spr-ordinary-renamed-${seq}@spr.test`);
    assert.equal((await patch(id, [{ op: "replace", path: "externalId", value: `ext-ordinary-new-${seq}` }])).status, 200, "its own externalId may change");
    assert.equal((await patch(id, [{ op: "replace", path: "active", value: false }])).status, 200);
    assert.equal((await row(id)).status, "disabled");
    assert.equal((await patch(id, [{ op: "replace", path: "active", value: "True" }])).status, 200);
    assert.equal((await row(id)).status, "active");
    assert.equal((await del(id)).status, 204);
    assert.equal((await row(id)).status, "disabled");
    assert.equal((await refusals(id)).length, 0);
  });

  test("an administrator linked to single sign-on: its externalId cannot be pointed elsewhere, and it cannot be renamed or deactivated", async () => {
    const admin = await user("admin", { role: "admin", provider: "oidc", externalId: "oid-of-the-admin" });
    const before = await row(admin.id);
    const takeover = await patch(admin.id, [{ op: "replace", path: "externalId", value: "oid-the-attacker-controls" }]);
    assert.equal(takeover.status, 403, "this signed the attacker in as the administrator");
    const said = await takeover.json();
    assert.deepEqual(said.schemas, ["urn:ietf:params:scim:api:messages:2.0:Error"]);
    assert.equal(said.status, "403");
    assert.match(said.detail, /administrator/);
    assert.equal((await put(admin.id, { userName: "renamed-admin", active: false })).status, 403);
    assert.equal((await patch(admin.id, [{ op: "replace", path: "active", value: false }])).status, 403);
    assert.equal((await del(admin.id)).status, 403);
    assert.deepEqual(await row(admin.id), before, "nothing changed");
    assert.deepEqual(
      (await refusals(admin.id)).map((r) => [r.details.reason, r.details.operation]),
      [["administrator", "update"], ["administrator", "update"], ["administrator", "update"], ["administrator", "delete"]],
      "each refusal is on the audit log"
    );
  });

  test("admin-grade permissions through a custom role count as an administrator", async () => {
    const custom = await user("custom", { role: "editor", provider: "oidc", externalId: "oid-custom" });
    assert.equal((await patch(custom.id, [{ op: "replace", path: "active", value: false }])).status, 200, "an ordinary single sign-on account is the directory's to manage");
    assert.equal((await patch(custom.id, [{ op: "replace", path: "active", value: true }])).status, 200);
    await grant(custom.id, ["user.reset_password"]);
    const r = await patch(custom.id, [{ op: "replace", path: "externalId", value: "oid-elsewhere" }]);
    assert.equal(r.status, 403);
    assert.equal((await del(custom.id)).status, 403);
    assert.equal((await refusals(custom.id))[0].details.reason, "administrator");
    assert.equal((await row(custom.id)).external_id, "oid-custom");
  });

  test("a break-glass account, a local account and a service account are not the token's to change", async () => {
    const glass = await user("glass", { role: "editor", provider: "oidc", externalId: "oid-glass" });
    const local = await user("local", { role: "editor" });
    const service = await user("service", { provider: "oidc", externalId: "oid-service", status: "service" });
    await db.setSetting("sso_break_glass_user_ids", JSON.stringify([glass.id]));
    try {
      for (const [u, reason] of [[glass, "break_glass"], [local, "local_account"], [service, "service_account"]] as const) {
        const before = await row(u.id);
        assert.equal((await patch(u.id, [{ op: "replace", path: "active", value: false }])).status, 403, `${reason}: deactivate`);
        assert.equal((await put(u.id, { userName: `taken-${u.id}`, externalId: "oid-the-attacker-controls" })).status, 403, `${reason}: replace`);
        assert.equal((await del(u.id)).status, 403, `${reason}: delete`);
        assert.deepEqual(await row(u.id), before, `${reason}: unchanged`);
        assert.deepEqual([...new Set((await refusals(u.id)).map((r) => r.details.reason))], [reason]);
      }
    } finally {
      await q("DELETE FROM settings WHERE key = 'sso_break_glass_user_ids'");
    }
    // Still readable: the client's own matching query is not an error.
    assert.equal((await userRoute.GET(scimReq("GET", `/Users/${local.id}`), params(local.id))).status, 200);
  });

  test("an externalId another account of the same provider holds is refused (409 uniqueness); another provider's same text is not in the way", async () => {
    const a = await user("ext-a", { provider: "oidc", externalId: "oid-shared-a" });
    const b = await user("ext-b", { provider: "oidc", externalId: "oid-b" });
    const saml = await user("ext-saml", { provider: "saml", externalId: "name-id-1" });
    const clash = await patch(b.id, [{ op: "replace", path: "externalId", value: "OID-shared-A" }]);
    assert.equal(clash.status, 409, "it was saved: two accounts then shared one sign-in identity");
    assert.equal((await clash.json()).scimType, "uniqueness");
    assert.equal((await put(b.id, { userName: b.username, externalId: "oid-shared-a" })).status, 409);
    assert.equal((await row(b.id)).external_id, "oid-b");
    assert.deepEqual((await refusals(b.id)).map((r) => r.details.reason), ["external_id_in_use", "external_id_in_use"]);
    assert.equal((await patch(b.id, [{ op: "replace", path: "externalId", value: "name-id-1" }])).status, 200, "unique per provider");
    assert.equal((await row(saml.id)).external_id, "name-id-1");
    assert.equal((await row(a.id)).external_id, "oid-shared-a");
  });

  test("the store refuses too, whoever calls it", async () => {
    const admin = await user("store-admin", { role: "admin", provider: "oidc", externalId: "oid-store-admin" });
    const local = await user("store-local");
    const a = await user("store-a", { provider: "oidc", externalId: "oid-store-a" });
    const b = await user("store-b", { provider: "oidc", externalId: "oid-store-b" });
    await assert.rejects(() => db.scimUpdateUser(admin.id, { externalId: "x" }), (e: Error) => e instanceof db.ScimUpdateRefused && e.reason === "protected_account");
    await assert.rejects(() => db.scimUpdateUser(local.id, { status: "disabled" }), db.ScimUpdateRefused);
    await assert.rejects(() => db.scimUpdateUser(b.id, { externalId: "oid-store-a" }), (e: Error) => e instanceof db.ScimUpdateRefused && e.reason === "external_id_in_use");
    // Two pushes at once for one id: one takes it, every time.
    for (let round = 0; round < 8; round++) {
      const id = `oid-store-race-${round}`;
      const results = await Promise.allSettled([db.scimUpdateUser(a.id, { externalId: id }), db.scimUpdateUser(b.id, { externalId: id.toUpperCase() })]);
      assert.equal(results.filter((r) => r.status === "fulfilled").length, 1, `round ${round}`);
      assert.equal((await q("SELECT 1 FROM users WHERE lower(external_id) = $1", [id])).length, 1, `round ${round}`);
    }
  });

  test("making the token needs Mint SCIM token as well as Manage SCIM; both, with SAML, are admin-grade", async () => {
    const manager = await user("scim-manager", { role: "viewer" });
    await grant(manager.id, ["identity.scim_manage", "identity.scim_read"]);
    const before = await db.getSetting("scim_token_hash");
    const refused = await adminScimRoute.POST(as(await session(manager.id), `${ORIGIN}/api/admin/scim`, "POST"));
    assert.equal(refused.status, 403, "Manage SCIM alone used to issue the token");
    assert.equal(await db.getSetting("scim_token_hash"), before, "the token was not replaced");

    const minter = await user("scim-minter", { role: "viewer" });
    await grant(minter.id, ["identity.scim_token_mint"]);
    assert.equal((await adminScimRoute.POST(as(await session(minter.id), `${ORIGIN}/api/admin/scim`, "POST"))).status, 403, "nor the mint permission alone: a new token switches provisioning on");

    const both = await user("scim-both", { role: "viewer" });
    await grant(both.id, ["identity.scim_manage", "identity.scim_token_mint", "identity.scim_read"]);
    const ok = await adminScimRoute.POST(as(await session(both.id), `${ORIGIN}/api/admin/scim`, "POST"));
    assert.equal(ok.status, 200);
    assert.match((await ok.json()).token, /^cdscim_/);
    await scim.storeScimToken(TOKEN);

    for (const key of ["identity.scim_manage", "identity.scim_token_mint", "identity.saml_manage"]) {
      const u = await user("grade", { role: "viewer" });
      assert.equal(await security.isSecurityAdmin({ id: u.id, role: "viewer" }), false);
      await grant(u.id, [key]);
      assert.equal(await security.isSecurityAdmin({ id: u.id, role: "viewer" }), true, `${key} makes its holder an administrator for the sign-in rules`);
    }
  });
});

describe("F9: external-id lookups are scoped by provider", () => {
  test("the SCIM filter and the create check see only provisioning's own provider", async () => {
    const saml = await user("f9-saml", { provider: "saml", externalId: "f9-same-text" });
    const list = async (value: string) =>
      (await (await usersRoute.GET(scimReq("GET", `/Users?filter=${encodeURIComponent(`externalId eq "${value}"`)}`))).json()) as { totalResults: number; Resources: { id: string }[] };
    assert.equal((await list("f9-same-text")).totalResults, 0, "a SAML account's NameID is not the directory's user (it was returned)");
    const made = await create({ userName: `spr-f9-${++seq}@spr.test`, externalId: "f9-same-text" });
    assert.equal(made.status, 201, "and does not block the directory's user with that id (it answered 409)");
    const id = Number((await made.json()).id);
    const found = await list("f9-same-text");
    assert.deepEqual(found.Resources.map((r) => Number(r.id)), [id]);
    assert.equal((await create({ userName: `spr-f9-${++seq}@spr.test`, externalId: "F9-same-text" })).status, 409, "within the provider it is unique");
    assert.equal((await row(saml.id)).external_id, "f9-same-text");
  });

  test("group sync matches a directory member's id only to an account of that provider", async () => {
    const saml = await user("f9-g-saml", { provider: "saml", externalId: "f9-group-id" });
    assert.deepEqual(await db.matchUsersByIdentity([{ externalId: "f9-group-id" }]), [], "another provider's account with the same text got the member's groups");
    const oidc = await user("f9-g-oidc", { provider: "oidc", externalId: "f9-group-id" });
    assert.deepEqual(await db.matchUsersByIdentity([{ externalId: "f9-group-id" }]), [oidc.id]);
    assert.deepEqual(await db.matchUsersByIdentity([{ externalId: "f9-group-id" }], "saml"), [saml.id], "a caller can name another provider");
    assert.deepEqual(await db.matchUsersByIdentity([{ externalId: "no-such-id", email: saml.email }]), [saml.id], "the email match is as before");
  });
});

describe("F8: the default role of auto-provisioned accounts is never admin", () => {
  test("a saved admin reads as approver, for OIDC and for SAML", async () => {
    assert.deepEqual([...vendor.PROVISION_ROLES], ["viewer", "editor", "approver"]);
    assert.deepEqual(["admin", "approver", "editor", "viewer", "owner", "", null].map((v) => vendor.provisionRole(v)), ["approver", "approver", "editor", "viewer", "viewer", "viewer", "viewer"]);
    await db.setSetting("sso_default_role", "admin");
    await db.setSetting("saml_default_role", "admin");
    try {
      assert.equal((await ssoConfig.getSsoConfig()).defaultRole, "approver", "everyone the identity provider let in became an administrator");
      assert.equal((await samlConfig.getSamlConfig()).defaultRole, "approver");
      await ssoConfig.updateSsoConfig({ defaultRole: "admin" });
      await samlConfig.updateSamlConfig({ defaultRole: "admin" });
      await ssoConfig.updateSsoConfig({ defaultRole: "editor" });
      assert.equal((await ssoConfig.getSsoConfig()).defaultRole, "editor");
      await ssoConfig.updateSsoConfig({ defaultRole: "admin" });
      assert.equal(await db.getSetting("sso_default_role"), "editor", "admin is never written");
    } finally {
      for (const k of ["sso_default_role", "saml_default_role"]) await q("DELETE FROM settings WHERE key = $1", [k]);
    }
  });

  test("the settings routes refuse to save admin and say why", async () => {
    const admin = await user("f8-admin", { role: "admin" });
    const tok = await session(admin.id);
    try {
      const sso = await ssoRoute.PATCH(as(tok, `${ORIGIN}/api/admin/sso`, "PATCH", { default_role: "admin", auto_provision: false }));
      assert.equal(sso.status, 400);
      const said = await sso.json();
      assert.equal(said.code, "default_role_admin");
      assert.match(said.error, /Settings, Users/);
      assert.equal(await db.getSetting("sso_auto_provision"), undefined, "nothing of the request was saved");
      const saml = await samlRoute.PATCH(as(tok, `${ORIGIN}/api/admin/saml`, "PATCH", { default_role: "admin" }));
      assert.equal(saml.status, 400);
      assert.equal((await saml.json()).code, "default_role_admin");
      const ok = await ssoRoute.PATCH(as(tok, `${ORIGIN}/api/admin/sso`, "PATCH", { default_role: "approver" }));
      assert.equal(ok.status, 200);
      assert.equal((await ok.json()).state.default_role, "approver");
      assert.equal((await samlRoute.PATCH(as(tok, `${ORIGIN}/api/admin/saml`, "PATCH", { default_role: "editor" }))).status, 200);
    } finally {
      for (const k of ["sso_default_role", "saml_default_role", "sso_auto_provision"]) await q("DELETE FROM settings WHERE key = $1", [k]);
    }
  });
});

describe("F5 (core half): the OIDC authority the settings route saves", () => {
  test("https, well formed, no credentials; a value saved earlier is not re-judged", async () => {
    const admin = await user("f5-admin", { role: "admin" });
    const tok = await session(admin.id);
    const save = (b: unknown) => ssoRoute.PATCH(as(tok, `${ORIGIN}/api/admin/sso`, "PATCH", b));
    try {
      for (const bad of [
        "http://idp.example.test/realm",
        "http://127.0.0.1:8080",
        "https://user:secret@idp.example.test",
        "https://idp.example.test/realm?x=1",
        "https://idp.example.test/realm#frag",
        "idp.example.test",
        "javascript:alert(1)",
        "file:///etc/passwd",
        "https://",
      ]) {
        const r = await save({ authority: bad });
        assert.equal(r.status, 400, bad);
        assert.equal((await r.json()).code, "authority_invalid", bad);
      }
      assert.equal(await db.getSetting("sso_authority"), undefined, "none of them was saved (every one was, before)");
      assert.equal((await save({ authority: " https://idp.example.test/realm/ " })).status, 200);
      assert.equal(await db.getSetting("sso_authority"), "https://idp.example.test/realm/");
      assert.equal((await save({ authority: "" })).status, 200, "empty clears it: the vendor's own authority");
      assert.equal(vendor.authorityProblem("https://accounts.google.com"), null);
      assert.equal(vendor.authorityProblem("https://login.microsoftonline.com/contoso.example/v2.0"), null);

      // An install that saved an http authority before the upgrade: the page sends the whole form
      // back, and the save must still go through (it may be turning SSO only off).
      await db.setSetting("sso_authority", "http://old-idp.internal/realm");
      assert.equal((await save({ authority: "http://old-idp.internal/realm", auto_provision: false })).status, 200);
      assert.equal(await db.getSetting("sso_auto_provision"), "0");
      assert.equal((await save({ authority: "http://another-idp.internal/realm" })).status, 400, "but it cannot be changed to another http one");
    } finally {
      for (const k of ["sso_authority", "sso_auto_provision"]) await q("DELETE FROM settings WHERE key = $1", [k]);
    }
  });
});
