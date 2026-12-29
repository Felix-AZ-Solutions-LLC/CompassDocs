// Several users at once (1.29.14, POST /api/admin/users/bulk, lib/users-bulk):
// a role, Disable, a group; who may, who is left alone, one audit row each,
// and Undo.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/users-bulk.test.ts

process.env.COMPASSDOCS_SECRET_KEY ||= "5b".repeat(32);

import { call, people, stamp, type Person } from "./support/help-harness";
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/lib/db";
import { fixtureQuery } from "./support/retry";
import { skippedInWords } from "../src/lib/users-bulk-shared";

const S = stamp("bulk");
const P = people(S);
const q = async (sql: string, args: unknown[] = []) => (await pool().query(sql, args)).rows;
let admin: Person, second: Person, groups: Person, a: Person, b: Person, c: Person, group: number, synced: number;

const bulk = async (who: Person | null, json: object, origin?: string) => {
  const { POST } = await import("../src/app/api/admin/users/bulk/route");
  return call(POST, "/api/admin/users/bulk", { cookie: who?.cookie, json, ...(origin ? { origin } : {}) });
};
const state = async () => (await q("SELECT id, role, status FROM users WHERE id = ANY($1) ORDER BY id", [[a.id, b.id, c.id]])).map((u) => `${u.role} ${u.status}`);
const members = async () => (await q("SELECT user_id FROM group_members WHERE group_id = $1 ORDER BY user_id", [group])).map((r) => r.user_id);

before(async () => {
  admin = await P.person("admin", "Ada Admin");
  second = await P.person("second", "Sam Second");
  groups = await P.person("groups", "Gus Groups");
  [a, b, c] = [await P.person("a", "Ana A"), await P.person("b", "Ben B"), await P.person("c", "Cy C")];
  for (const p of [admin, second]) await fixtureQuery("UPDATE users SET role = 'admin' WHERE id = $1", [p.id]);
  // Someone who may only look after groups.
  const role = (await q("INSERT INTO roles (key, name, description) VALUES ($1, $1, '') RETURNING id", [`${S}-groups`]))[0].id;
  await q("INSERT INTO role_permissions (role_id, permission) VALUES ($1, 'group.update'), ($1, 'group.read')", [role]);
  await q("INSERT INTO role_assignments (role_id, user_id, scope_type) VALUES ($1, $2, 'global')", [role, groups.id]);
  group = (await q("INSERT INTO groups (name) VALUES ($1) RETURNING id", [`${S} group`]))[0].id;
  synced = (await q("INSERT INTO groups (name, source) VALUES ($1, 'entra') RETURNING id", [`${S} synced`]))[0].id;
});
after(async () => {
  await q("DELETE FROM groups WHERE name LIKE $1", [`${S}%`]);
  await P.cleanUp();
  await q("DELETE FROM roles WHERE key LIKE $1", [`${S}%`]);
});

describe("who may", () => {
  test("each action asks for the right one change asks for", async () => {
    const ids = [a.id, b.id];
    assert.equal((await bulk(null, { action: "disable", ids })).status, 401);
    assert.equal((await bulk(admin, { action: "disable", ids }, "https://evil.example")).status, 403);
    for (const json of [{ action: "role", ids, role: "editor" }, { action: "disable", ids }]) {
      assert.equal((await bulk(a, json)).status, 403);
      assert.equal((await bulk(groups, json)).status, 403, "group.update is not user.update_role");
    }
    assert.equal((await bulk(a, { action: "group", ids, group_id: group })).status, 403);
    assert.deepEqual(await state(), ["viewer active", "viewer active", "viewer active"]);
    const r = await bulk(groups, { action: "group", ids, group_id: group });
    assert.equal(r.status, 200);
    assert.equal((await bulk(groups, { undo: r.body.undo })).status, 200);
  });

  test("bounded and checked", async () => {
    for (const json of [{ action: "disable", ids: [] }, { action: "disable", ids: ["1"] }, { action: "disable", ids: Array.from({ length: 201 }, (_, i) => i + 1) }, { action: "role", ids: [a.id], role: "owner" }, { action: "group", ids: [a.id], group_id: synced }, { action: "delete", ids: [a.id] }]) {
      assert.equal((await bulk(admin, json)).status, 400, JSON.stringify(json).slice(0, 80));
    }
    assert.equal((await bulk(admin, { action: "group", ids: [a.id], group_id: 999999999 })).status, 404);
  });
});

describe("what happens", () => {
  test("a role for several: not the caller's own, audited for each, and back again", async () => {
    await q("UPDATE users SET role = 'approver' WHERE id = $1", [b.id]);
    const r = await bulk(admin, { action: "role", role: "editor", ids: [a.id, b.id, c.id, admin.id, 999999999] });
    assert.equal(r.status, 200);
    assert.equal(r.body.changed, 3);
    assert.deepEqual(r.body.skipped.map((s: { name: string }) => s.name), ["Ada Admin"]);
    assert.deepEqual(await state(), ["editor active", "editor active", "editor active"]);
    const rows = await q("SELECT target_id, details FROM audit_log WHERE action = 'user.role_change' AND actor_id = $1 ORDER BY id", [admin.id]);
    assert.deepEqual(rows.map((x) => [Number(x.target_id), (typeof x.details === "string" ? JSON.parse(x.details) : x.details).from]), [[a.id, "viewer"], [b.id, "approver"], [c.id, "viewer"]]);

    // Cy was given something else since: left alone, and named.
    await q("UPDATE users SET role = 'admin' WHERE id = $1", [c.id]);
    assert.equal((await bulk(second, { undo: r.body.undo })).status, 409, "only by whoever made the change");
    const back = await bulk(admin, { undo: r.body.undo });
    assert.deepEqual([back.body.changed, back.body.skipped.map((s: { name: string }) => s.name)], [2, ["Cy C"]]);
    assert.deepEqual(await state(), ["viewer active", "approver active", "admin active"]);
    await q("UPDATE users SET role = 'viewer' WHERE id = ANY($1)", [[b.id, c.id]]);
  });

  test("disabled: signed out, not the caller, and active again with Undo", async () => {
    const r = await bulk(admin, { action: "disable", ids: [a.id, b.id, admin.id] });
    assert.deepEqual([r.body.changed, r.body.skipped.length], [2, 1]);
    assert.deepEqual(await state(), ["viewer disabled", "viewer disabled", "viewer active"]);
    assert.equal((await q("SELECT count(*)::int AS n FROM sessions WHERE user_id = ANY($1)", [[a.id, b.id]]))[0].n, 0);
    assert.equal((await bulk(admin, { action: "disable", ids: [a.id] })).body.same, 1);
    const back = await bulk(admin, { undo: r.body.undo });
    assert.equal(back.body.changed, 2);
    assert.deepEqual(await state(), ["viewer active", "viewer active", "viewer active"]);
    assert.equal((await q("SELECT count(*)::int AS n FROM audit_log WHERE action IN ('user.disable', 'user.enable') AND actor_id = $1", [admin.id]))[0].n, 4);
  });

  test("one's own account can't be disabled on its own either", async () => {
    const { PATCH } = await import("../src/app/api/admin/users/[id]/route");
    const r = await call(PATCH, `/api/admin/users/${admin.id}`, { method: "PATCH", cookie: admin.cookie, json: { status: "disabled" } }, { id: String(admin.id) });
    assert.equal(r.status, 400);
  });

  test("a group: only who wasn't in it goes in, and only they come out", async () => {
    await q("INSERT INTO group_members (group_id, user_id) VALUES ($1, $2)", [group, a.id]);
    const r = await bulk(admin, { action: "group", ids: [a.id, b.id, c.id], group_id: group });
    assert.deepEqual([r.body.changed, r.body.same], [2, 1]);
    assert.deepEqual(await members(), [a.id, b.id, c.id].sort((x, y) => x - y));
    assert.equal((await bulk(admin, { undo: r.body.undo })).body.changed, 2);
    assert.deepEqual(await members(), [a.id]);
  });

  test("the last who can administer users stays, whichever way several are changed", async () => {
    const { setRoles, disableUsers } = await import("../src/lib/users-bulk");
    // Everyone else who can is set aside for a moment, in a workspace that is this test's own.
    const others = (await q("SELECT id FROM users WHERE role = 'admin' AND status = 'active' AND id <> ALL($1)", [[admin.id, second.id]])).map((r) => r.id);
    await q("UPDATE users SET status = 'disabled' WHERE id = ANY($1)", [others]);
    try {
      const outsider = { id: a.id, name: "Ana A", username: "a", role: "viewer" } as never;
      const r = await disableUsers(outsider, [admin.id, second.id], null);
      assert.deepEqual([r.changed, r.skipped.map((s) => s.name)], [1, ["Sam Second"]]);
      const d = await setRoles(outsider, [second.id], "viewer", null);
      assert.equal(d.changed, 0);
    } finally {
      await q("UPDATE users SET status = 'active' WHERE id = ANY($1)", [[...others, admin.id]]);
    }
  });
});

test("who was left alone, in a sentence a reason", () => {
  assert.equal(skippedInWords([]), "");
  const s = (name: string, reason: string) => ({ name, reason });
  assert.equal(skippedInWords([s("Ana", "x."), s("Ben", "y."), s("Cy", "x.")]), "Ana, Cy: x. Ben: y.");
  assert.equal(skippedInWords(["A", "B", "C", "D"].map((n) => s(n, "x."))), "A, B and 2 more: x.");
});
