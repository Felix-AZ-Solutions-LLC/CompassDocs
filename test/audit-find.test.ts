// The audit log by person and by word (1.29.14, lib/audit-search): the same
// answers with the index and while it is being built, words in the page's own
// language, only people who are in the log, the rights of the page, and an
// export that holds what the page shows.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/audit-find.test.ts

import { call, request, fixtures } from "./support/route-harness";
import { edition } from "./support/ee-stub";
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import type { AuditExportOptions } from "../src/ee-contract";
import { actionsNamed, auditWords } from "../src/lib/audit-search";
import { auditQueryOf, readAuditFilters } from "../src/lib/audit-filters";

/* eslint-disable @typescript-eslint/no-require-imports */
const db = () => require("../src/lib/db") as typeof import("../src/lib/db");
const log = () => require("../src/lib/audit") as typeof import("../src/lib/audit");
const search = () => require("../src/lib/audit-search") as typeof import("../src/lib/audit-search");
const listRoute = () => require("../src/app/api/admin/audit/route") as { GET: any };
const peopleRoute = () => require("../src/app/api/admin/audit/people/route") as { GET: any };
const exportRoute = () => require("../src/app/api/admin/audit/export/route") as { GET: any };
/* eslint-enable @typescript-eslint/no-require-imports */

const STAMP = `auditfind${Date.now()}`;
const fx = fixtures(STAMP);
let admin = 0;
let dana = 0;
let reader = 0;
let nobody = 0;

const labels = async (opts: Parameters<ReturnType<typeof log>["listAuditLog"]>[0]) => (await log().listAuditLog({ limit: 200, ...opts })).rows.map((r) => r.target_label);
const get = (route: { GET: any }, path: string, as: string) => call(route.GET, request("GET", path, as));

before(async () => {
  await db().getSetting("__schema_bootstrap__");
  admin = await fx.user("Tom", "admin");
  dana = await fx.user("Dana", "admin");
  reader = await fx.user("reader");
  nobody = await fx.user("nobody");
  await fx.grant("auditor", reader, ["audit.read"]);
  const add = (id: number | null, name: string, action: string, label: string, details: Record<string, unknown> | null = null) =>
    log().audit({ actor: id ? { id, name, role: "admin" } : null, action, targetType: "macro", targetLabel: label, details });
  await add(admin, `Tom ${STAMP}`, "helpdesk.macro.created", `${STAMP} Password-reset`, { to: "dana@acme.example" });
  await add(dana, `Dana ${STAMP}`, "document.trash", `${STAMP} Old_policy`);
  await add(dana, `Dana ${STAMP}`, "user.role_change", `${STAMP} José's role`, { from: "viewer", to: "editor" });
  await add(null, "system", "backup.failed", `${STAMP} nightly`);
});
after(async () => {
  await db().pool().query("DELETE FROM audit_log WHERE target_label LIKE $1", [`${STAMP}%`]);
  await fx.cleanup();
  await db().pool().end();
});

test("a query is split into words the way the log is", () => {
  assert.deepEqual(auditWords("  Dana@Acme.example  o'neil "), ["dana", "acme", "example", "o", "neil"]);
  assert.deepEqual(auditWords("a ' :* | & ! \\ (b)"), ["a", "b"], "nothing of the search language gets through");
  assert.equal(auditWords("x ".repeat(4000) + "y").length, 1);
  assert.ok(actionsNamed("trash").includes("document.trash"), "Moved document to Trash");
});

test("an address only ever becomes filters it knows", () => {
  const f = readAuditFilters(new URLSearchParams("who=12&q=%20gone%20&from=2026-01-02&to=x&category=user"));
  assert.deepEqual(f, { category: "user", from: "2026-01-02", to: "", who: "12", q: "gone" });
  assert.deepEqual(auditQueryOf(f), { category: "user", from: "2026-01-02T00:00:00Z", actorId: 12, q: "gone" });
  assert.deepEqual(auditQueryOf(readAuditFilters({ who: "system" })), { system: true });
  for (const who of ["0", "-1", "1 or 1", "9999999999", "SYSTEM"]) assert.deepEqual(auditQueryOf(readAuditFilters({ who })), {});
});

const CASES: [string, string[]][] = [
  [`${STAMP} password`, [`${STAMP} Password-reset`]],
  [`${STAMP} reset`, [`${STAMP} Password-reset`]],
  [`${STAMP} acme`, [`${STAMP} Password-reset`]],
  [`${STAMP} polic`, [`${STAMP} Old_policy`]],
  [`${STAMP} olicy`, []],
  [`${STAMP} JOSÉ`, [`${STAMP} José's role`]],
  [`${STAMP} moved trash`, [`${STAMP} Old_policy`]],
  [`${STAMP} changed role`, [`${STAMP} José's role`]],
  [`${STAMP} % _`, [`${STAMP} nightly`, `${STAMP} José's role`, `${STAMP} Old_policy`, `${STAMP} Password-reset`]],
];

describe("words", () => {
  test("before the index is built, and after: the same answers, newest first", async () => {
    // (Another suite's start may have built it already; without it the log is read.)
    for (const [q, want] of CASES) assert.deepEqual(await labels({ q }), want, `before: ${q}`);
    await search().ensureAuditIndex();
    await search().ensureAuditIndex();
    assert.equal(await search().auditIndexReady(), true);
    assert.equal(await search().auditIndexReady(search().AUDIT_ACTOR_INDEX), true);
    for (const [q, want] of CASES) assert.deepEqual(await labels({ q }), want, `after: ${q}`);
  });

  test("a build that was cut short is finished at the next start", async () => {
    await db().pool().query("UPDATE pg_index SET indisvalid = false WHERE indexrelid = to_regclass('idx_audit_words')");
    assert.equal(await search().auditIndexReady(), false);
    assert.deepEqual(await labels({ q: `${STAMP} polic` }), [`${STAMP} Old_policy`]);
    await search().ensureAuditIndex();
    assert.equal(await search().auditIndexReady(), true);
  });

  test("with a person, a category, days and pages", async () => {
    assert.deepEqual(await labels({ q: STAMP, actorId: dana }), [`${STAMP} José's role`, `${STAMP} Old_policy`]);
    assert.deepEqual(await labels({ q: STAMP, system: true }), [`${STAMP} nightly`]);
    assert.deepEqual(await labels({ q: STAMP, category: "user" }), [`${STAMP} José's role`]);
    assert.deepEqual(await labels({ q: STAMP, to: "2020-01-01T00:00:00Z" }), []);
    const second = await log().listAuditLog({ q: STAMP, limit: 1, offset: 1 });
    assert.deepEqual([second.total, second.rows.map((r) => r.target_label)], [4, [`${STAMP} José's role`]]);
    assert.match(String(second.rows[0].at), /^\d{4}-.*Z$/);
    assert.equal((second.rows[0].details as { to: string }).to, "editor");
    assert.equal("key" in second.rows[0], false);
  });
});

describe("rights", () => {
  test("the list and the names need audit.read; the names are only of people in the log", async () => {
    const as = await fx.session(reader);
    const list = await get(listRoute(), `/api/admin/audit?q=${STAMP}&who=${dana}`, as);
    assert.deepEqual([list.status, list.body.total], [200, 2]);
    const people = await get(peopleRoute(), `/api/admin/audit/people?q=${STAMP}`, as);
    const names = people.body.people.map((p: { name: string }) => p.name);
    assert.ok(names.includes(`Dana ${STAMP}`) && names.includes(`Tom ${STAMP}`));
    assert.ok(!names.includes(`nobody ${STAMP}`), "never someone the log doesn't name");
    assert.deepEqual(Object.keys(people.body.people[0]).sort(), ["id", "name"]);
    const none = await fx.session(nobody);
    assert.equal((await get(listRoute(), "/api/admin/audit", none)).status, 403);
    assert.equal((await get(peopleRoute(), "/api/admin/audit/people?q=a", none)).status, 403);
  });

  test("the export asks for what the page shows, and says so in the log", async () => {
    let asked: AuditExportOptions | null = null;
    const e = edition as unknown as { features: string[]; exportAuditLog?: unknown };
    const was = { features: e.features, exportAuditLog: e.exportAuditLog };
    e.features = ["audit_export"];
    e.exportAuditLog = async (o: AuditExportOptions) => ((asked = o), new Response("ok"));
    try {
      const as = await fx.session(admin);
      const r = await get(exportRoute(), `/api/admin/audit/export?format=json&q=${STAMP}&who=${dana}&category=user&from=2026-01-01`, as);
      assert.equal(r.status, 200, r.text);
      assert.deepEqual({ ...asked! }, { format: "json", category: "user", actorId: dana, system: undefined, q: STAMP, from: "2026-01-01T00:00:00Z", to: undefined });
      const { format: _f, ...filters } = asked!;
      const got: string[] = [];
      for await (const rows of log().iterAuditLog(filters, 1)) got.push(...rows.map((x) => x.target_label!));
      assert.deepEqual(got, [`${STAMP} José's role`], "what the overlay's exporter reads with them");
      const row = (await db().pool().query("SELECT details FROM audit_log WHERE action = 'audit.export' AND actor_id = $1 ORDER BY id DESC LIMIT 1", [admin])).rows[0];
      assert.deepEqual([row.details.q, row.details.actor_id], [STAMP, dana]);
      assert.equal((await get(exportRoute(), "/api/admin/audit/export", await fx.session(reader))).status, 403, "reading is not exporting");
    } finally {
      Object.assign(e, was);
    }
  });
});
