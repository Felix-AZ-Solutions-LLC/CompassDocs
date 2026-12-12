// Two demotions at the same moment cannot leave the workspace with no
// administrator (tokens review, F8).
//
// /api/admin/users/[id] counted the other administrators, then made the
// change, on separate connections. Two requests that each demote, disable or
// delete a different one of the last two administrators both counted the
// other as still there and both went through: nobody could administer users
// again without database surgery. The count now runs inside the
// transaction that makes the change, after the administrators' user rows
// are locked (lib/authz lockRecoveryHolders), so the second request waits
// for the first and then sees what it did.
//
// This file needs to decide who the workspace's last administrators are, so
// it runs against a database of its own, created here and dropped at the
// end (as test/account-email.test.ts and test/ack-boot.test.ts do; needs a
// DATABASE_URL whose role may CREATE DATABASE). The shared test database is
// not touched.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/sec-last-admin.test.ts

import { call, request } from "./support/route-harness";
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { Client } from "pg";

const BASE = process.env.DATABASE_URL ?? "";
const SCRATCH = `compass_lastadmin_${Date.now()}_${process.pid}`;
const scratchUrl = (() => {
  if (!BASE) return "";
  const u = new URL(BASE);
  u.pathname = `/${SCRATCH}`;
  return u.toString();
})();
// Before anything opens the pool: this process works in the scratch database only.
if (scratchUrl) {
  process.env.DATABASE_URL = scratchUrl;
  process.env.COMPASSDOCS_DB_URL = scratchUrl;
}

/* eslint-disable @typescript-eslint/no-require-imports */
const db = () => require("../src/lib/db") as typeof import("../src/lib/db");
const authz = () => require("../src/lib/authz") as typeof import("../src/lib/authz");
const password = () => require("../src/lib/password") as typeof import("../src/lib/password");
const route = () => require("../src/app/api/admin/users/[id]/route") as typeof import("../src/app/api/admin/users/[id]/route");
/* eslint-enable @typescript-eslint/no-require-imports */

async function admin<T>(fn: (c: Client) => Promise<T>): Promise<T> {
  const c = new Client({ connectionString: BASE });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}

let a = 0;
let b = 0;
let sessionA = "";
let sessionB = "";
let seq = 0;

const admins = async () => authz().countGlobalUserAdmins(db().pool());
const stateOf = async (id: number) => (await db().pool().query<{ role: string; status: string }>("SELECT role, status FROM users WHERE id = $1", [id])).rows[0];

/** Exactly two active administrators, A and B, each signed in; everyone else is a viewer. */
async function twoAdmins(): Promise<void> {
  const p = db().pool();
  await p.query("UPDATE users SET role = 'viewer' WHERE role = 'admin'");
  const tag = `la${++seq}`;
  const rows = (await p.query<{ id: number }>(`INSERT INTO users (username, name, email, role, status) VALUES ($1, 'Admin A', $2, 'admin', 'active'), ($3, 'Admin B', $4, 'admin', 'active') RETURNING id`, [`${tag}-a`, `${tag}-a@example.test`, `${tag}-b`, `${tag}-b@example.test`])).rows;
  [a, b] = [rows[0].id, rows[1].id];
  const expires = new Date(Date.now() + 3_600_000).toISOString();
  sessionA = password().newToken();
  sessionB = password().newToken();
  await db().createSession(sessionA, a, expires);
  await db().createSession(sessionB, b, expires);
  assert.equal(await admins(), 2, "two people can administer users");
}

const patch = (session: string, target: number, body: Record<string, unknown>) => call(route().PATCH, request("PATCH", `/api/admin/users/${target}`, session, body), { id: String(target) });
const del = (session: string, target: number) => call(route().DELETE, request("DELETE", `/api/admin/users/${target}`, session), { id: String(target) });

describe("the last administrator", { skip: !BASE }, () => {
  before(async () => {
    await admin((c) => c.query(`CREATE DATABASE ${SCRATCH}`));
    await db().getSetting("__schema_bootstrap__"); // boots the schema in the scratch database
  });

  after(async () => {
    await db().pool().end().catch(() => {});
    await admin((c) => c.query(`DROP DATABASE IF EXISTS ${SCRATCH} WITH (FORCE)`));
  });

  test("each administrator demotes the other at the same moment: one goes through, one is refused, one administrator is left", async () => {
    for (let round = 0; round < 8; round++) {
      await twoAdmins();
      const [x, y] = await Promise.all([patch(sessionA, b, { role: "editor" }), patch(sessionB, a, { role: "editor" })]);
      const statuses = [x.status, y.status].sort();
      assert.equal(await admins(), 1, `round ${round}: somebody can still administer users (answers ${statuses.join(", ")})`);
      // One refusal (the request that came second), or two when each request's session check saw the other's change first.
      assert.ok(statuses.includes(400) || statuses.includes(403) || statuses.includes(401), `round ${round}: not both went through (${statuses.join(", ")})`);
      const refused = [x, y].find((r) => r.status === 400);
      if (refused) assert.equal(refused.body.error, "That would leave nobody able to administer users.");
    }
  });

  test("the same for two accounts disabled at once, and for a removal racing a demotion", async () => {
    for (let round = 0; round < 4; round++) {
      await twoAdmins();
      await Promise.all([patch(sessionA, b, { status: "disabled" }), patch(sessionB, a, { status: "disabled" })]);
      assert.equal(await admins(), 1, `disable, round ${round}`);

      await twoAdmins();
      await Promise.all([del(sessionA, b), patch(sessionB, a, { role: "viewer" })]);
      assert.equal(await admins(), 1, `delete and demote, round ${round}`);

      await twoAdmins();
      await Promise.all([del(sessionA, b), del(sessionB, a)]);
      assert.equal(await admins(), 1, `two removals, round ${round}`);
    }
  });

  test("the guarded change itself: concurrent calls, exactly one LastAdminError, nothing half done", async () => {
    const { LastAdminError } = authz();
    for (let round = 0; round < 8; round++) {
      await twoAdmins();
      const results = await Promise.allSettled([db().updateUser(a, { role: "editor" }, { guardLastAdmin: true }), db().updateUser(b, { role: "editor" }, { guardLastAdmin: true })]);
      const refused = results.filter((r) => r.status === "rejected");
      assert.equal(refused.length, 1, `round ${round}: exactly one is refused`);
      assert.ok((refused[0] as PromiseRejectedResult).reason instanceof LastAdminError);
      assert.deepEqual([(await stateOf(a)).role, (await stateOf(b)).role].sort(), ["admin", "editor"]);
      assert.equal(await admins(), 1);
    }
  });

  test("one at a time, the rule is what it was", async () => {
    await twoAdmins();
    const first = await patch(sessionA, b, { role: "approver" });
    assert.equal(first.status, 200, "with another administrator left, a demotion goes through");
    assert.equal((await stateOf(b)).role, "approver");
    const last = await patch(sessionA, a, { role: "viewer" });
    assert.equal(last.status, 400, "the last one cannot be demoted");
    assert.equal(last.body.error, "That would leave nobody able to administer users.");
    assert.equal((await patch(sessionA, a, { status: "disabled" })).status, 400, "nor disabled");
    assert.equal((await stateOf(a)).role, "admin");
    assert.equal((await stateOf(a)).status, "active");
    // A change that takes no administrator away is not held to it.
    assert.equal((await patch(sessionA, b, { role: "editor" })).status, 200);
    assert.equal(await admins(), 1);
  });

  test("the lock: a second transaction waits for the first, and then counts what the first did", async () => {
    await twoAdmins();
    const first = await db().pool().connect();
    const second = await db().pool().connect();
    try {
      await first.query("BEGIN");
      await authz().lockRecoveryHolders(first);
      await second.query("BEGIN");
      let got = false;
      const waiting = authz().lockRecoveryHolders(second).then(() => {
        got = true;
      });
      await new Promise((r) => setTimeout(r, 300));
      assert.equal(got, false, "the second transaction is waiting for the administrators' rows");
      await first.query("UPDATE users SET role = 'viewer' WHERE id = $1", [a]);
      await first.query("COMMIT");
      await waiting;
      assert.equal(await authz().countGlobalUserAdmins(second, b), 0, "it now sees that A is gone: demoting B would leave nobody");
      await second.query("ROLLBACK");
    } finally {
      first.release();
      second.release();
    }
  });
});
