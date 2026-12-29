// "Suggest a correction" (1.29.12, lib/directory-corrections): who can suggest what, who can answer, that nothing
// changes by itself, and that a synced detail is corrected where it comes from.
//
// The workspace setting directory_column_visibility is written under the advisory lock the other suites that touch
// it hold (728461), and restored.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/directory-corrections.test.ts

import { call, fixtures, request } from "./support/route-harness";
import { test, describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import type { PoolClient } from "pg";
import { fixtureQuery } from "./support/retry";

/* eslint-disable @typescript-eslint/no-require-imports */
const db = () => require("../src/lib/db") as typeof import("../src/lib/db");
const directory = () => require("../src/lib/directory") as typeof import("../src/lib/directory");
const limits = () => require("../src/lib/rate-limit") as typeof import("../src/lib/rate-limit");
const suggestRoute = () => require("../src/app/api/directory/[id]/corrections/route") as typeof import("../src/app/api/directory/[id]/corrections/route");
const listRoute = () => require("../src/app/api/admin/directory/corrections/route") as typeof import("../src/app/api/admin/directory/corrections/route");
const answerRoute = () => require("../src/app/api/admin/directory/corrections/[id]/route") as typeof import("../src/app/api/admin/directory/corrections/[id]/route");
/* eslint-enable @typescript-eslint/no-require-imports */

const STAMP = `dirfix${Date.now()}`;
const COLUMNS_LOCK = 728461;
const fx = fixtures(STAMP);
const who: Record<string, number> = {};
const key: Record<string, string> = {};
const people: Record<string, number> = {};
let secret = { id: 0, key: "" };
let extension = { id: 0, key: "" };
let lock: PoolClient;
let saved: string | undefined;

const suggest = (as: string | null, person: number | string, body: unknown) =>
  call(suggestRoute().POST, request("POST", "/x", as && key[as], body), { id: String(person) });
const answer = (as: string, id: number, body: unknown) => call(answerRoute().PATCH, request("PATCH", "/x", key[as], body), { id: String(id) });
const waiting = async (person?: number) => {
  const res = await call(listRoute().GET as never, request("GET", "/x", key.keeper), {});
  assert.equal(res.status, 200);
  return (res.body.corrections as any[]).filter((c) => Object.values(people).includes(c.person_id) && (!person || c.person_id === person));
};
const profile = async (id: number) => (await directory().getPersonById(id))!;
const bells = async (user: number, kind: string) =>
  (await fixtureQuery("SELECT title, body, link FROM notifications WHERE user_id = $1 AND kind = $2 ORDER BY id", [user, kind])).rows as { title: string; body: string; link: string }[];
async function settled(check: () => Promise<boolean>) {
  for (let i = 0; i < 100; i++) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.fail("the notice never arrived");
}

describe("suggested corrections", () => {
  before(async () => {
    await db().getSetting("__schema_bootstrap__");
    lock = await db().pool().connect();
    await lock.query("SELECT pg_advisory_lock($1)", [COLUMNS_LOCK]);
    saved = await db().getSetting("directory_column_visibility");
    await db().setSetting("directory_column_visibility", JSON.stringify({ mobile: "admins" }));
    for (const t of ["dana", "eli", "keeper", "bystander"]) key[t] = await fx.session((who[t] = await fx.user(t)));
    // Not an administrator: a role with the one right the directory's people API asks for.
    await fx.grant("Directory keeper", who.keeper, ["directory.person_manage"]);
    const d = directory();
    const f1 = await d.createField({ label: `Home ${STAMP}`, key: `h_${STAMP}`, visibility: "admins" });
    const f2 = await d.createField({ label: "Extension", key: `x_${STAMP}` });
    secret = { id: f1.id, key: f1.key };
    extension = { id: f2.id, key: f2.key };
    people.john = (await d.createPerson({ name: `John ${STAMP}`, phone: "555 0142", mobile: "555 9999", custom: { [secret.key]: "Tucson", [extension.key]: "204" } })).id;
    people.hidden = (await d.createPerson({ name: `Hidden ${STAMP}`, phone: "1" })).id;
    await d.updatePerson(people.hidden, { hidden: true });
    people.synced = (await fixtureQuery(
      "INSERT INTO directory_people (source, external_id, name, phone, synced) VALUES ('graph', $1, $2, '555 0100', $3) RETURNING id",
      [`ext-${STAMP}`, `Synced ${STAMP}`, JSON.stringify({ [extension.key]: "300" })]
    )).rows[0].id;
  });
  beforeEach(() => limits().resetRateLimitsForTests());
  after(async () => {
    if (saved === undefined) await db().pool().query("DELETE FROM settings WHERE key = 'directory_column_visibility'");
    else await db().setSetting("directory_column_visibility", saved);
    await lock.query("SELECT pg_advisory_unlock($1)", [COLUMNS_LOCK]).catch(() => {});
    lock.release();
    await fixtureQuery("DELETE FROM directory_people WHERE id = ANY($1::int[])", [Object.values(people)]);
    for (const f of [secret, extension]) if (f.id) await directory().deleteField(f.id);
    await fx.cleanup();
    await db().pool().end();
  });

  test("anyone who reads the directory can say what is wrong; nothing changes, and the people who edit it are told", async () => {
    const res = await suggest("dana", people.john, { field: "phone", suggested: " 555  0143 ", note: "He moved desks." });
    assert.equal(res.status, 201);
    assert.equal((await profile(people.john)).phone, "555 0142", "never by itself");
    const [c] = await waiting(people.john);
    assert.deepEqual([c.label, c.now, c.suggested, c.note, c.by, c.how], ["Phone", "555 0142", "555 0143", "He moved desks.", `dana ${STAMP}`, "accept"]);
    await settled(async () => (await bells(who.keeper, "directory_correction")).length > 0);
    const [told] = await bells(who.keeper, "directory_correction");
    assert.equal(told.link, `/directory/${people.john}#corrections`);
    assert.ok(!JSON.stringify(told).includes("0143"), "the number isn't in the notice");
    assert.deepEqual(await bells(who.bystander, "directory_correction"), []);
    const log = (await fixtureQuery("SELECT details FROM audit_log WHERE action = 'directory.correction_suggested' AND target_id = $1", [String(people.john)])).rows;
    assert.deepEqual(log.map((l: any) => l.details.field), ["Phone"]);
  });

  test("a second thought replaces the first; the same detail from somebody else is another one", async () => {
    assert.equal((await suggest("dana", people.john, { field: "phone", suggested: "555 0144" })).status, 201);
    assert.equal((await suggest("eli", people.john, { field: "phone", suggested: "555 0144" })).status, 201);
    assert.deepEqual((await waiting(people.john)).map((c) => c.suggested), ["555 0144", "555 0144"]);
  });

  test("a hidden person, a detail kept to administrators and a made-up one all answer alike", async () => {
    assert.equal((await suggest("dana", people.hidden, { field: "phone", suggested: "2" })).status, 404);
    assert.deepEqual((await suggest("dana", people.hidden, { field: "phone", suggested: "2" })).body, (await suggest("dana", 2_000_000_00, { field: "phone", suggested: "2" })).body);
    const made = await suggest("dana", people.john, { field: "nope", suggested: "x" });
    assert.equal(made.status, 400);
    for (const field of ["mobile", secret.key]) {
      const res = await suggest("dana", people.john, { field, suggested: "Tucson" });
      assert.equal(res.status, 400);
      assert.deepEqual(res.body, made.body, `${field} is not even named`);
    }
    assert.equal((await suggest(null, people.john, { field: "phone", suggested: "2" })).status, 401);
  });

  test("it has to say something", async () => {
    for (const body of [{}, { field: "phone" }, { field: "phone", suggested: "555 0142" }, { field: "email", suggested: "john" }, { field: "", suggested: "x" }, { field: "phone", suggested: { a: 1 } }]) {
      assert.equal((await suggest("dana", people.john, body)).status, 400, JSON.stringify(body));
    }
    assert.equal((await suggest("dana", people.john, { field: "", note: "The photo is somebody else." })).status, 201);
    const c = (await waiting(people.john)).find((x) => !x.field);
    assert.deepEqual([c.label, c.how], ["Something else", "edit"]);
    assert.equal((await answer("keeper", c.id, { action: "accept", now: "" })).status, 400, "there is nothing to put in");
    assert.equal((await answer("keeper", c.id, { action: "done" })).status, 200);
  });

  test("only people who may edit the directory read and answer them", async () => {
    const [c] = await waiting(people.john);
    for (const as of ["dana", "bystander"]) {
      assert.equal((await call(listRoute().GET as never, request("GET", "/x", key[as]), {})).status, 403);
      assert.equal((await answer(as, c.id, { action: "accept", now: "555 0142" })).status, 403);
    }
    assert.equal((await profile(people.john)).phone, "555 0142");
  });

  test("accepted in one click, over what the editor saw and nothing newer; everyone who said it hears back", async () => {
    const [c] = await waiting(people.john);
    await directory().updatePerson(people.john, { phone: "555 0150" });
    const late = await answer("keeper", c.id, { action: "accept", now: "555 0142" });
    assert.equal(late.status, 409);
    assert.equal((await profile(people.john)).phone, "555 0150");
    const again = (await waiting(people.john)).find((x) => x.id === c.id);
    assert.deepEqual([again.now, again.was], ["555 0150", "555 0142"], "says it was changed since");
    assert.equal((await answer("keeper", c.id, { action: "accept", now: "555 0150" })).status, 200);
    assert.equal((await profile(people.john)).phone, "555 0144");
    assert.deepEqual(await waiting(people.john), [], "the same suggestion from someone else went with it");
    for (const t of ["dana", "eli"]) {
      await settled(async () => (await bells(who[t], "directory_corrected")).some((b) => /^Done, thanks: John .*'s Phone is corrected$/.test(b.title)));
    }
    assert.equal((await answer("keeper", c.id, { action: "done" })).status, 404, "once");
    const log = (await fixtureQuery("SELECT action FROM audit_log WHERE target_id = $1 AND actor_id = $2 ORDER BY id", [String(people.john), who.keeper])).rows.map((r: any) => r.action);
    assert.deepEqual(log.slice(-2), ["directory.correction_answered", "directory.person_updated"]);
  });

  test("a no comes with a reason, and the reason reaches the person", async () => {
    await suggest("dana", people.john, { field: extension.key, suggested: "205" });
    const [c] = await waiting(people.john);
    assert.equal((await answer("keeper", c.id, { action: "decline" })).status, 400);
    assert.equal((await answer("keeper", c.id, { action: "decline", answer: "204 is right, 205 is the fax." })).status, 200);
    assert.equal((await profile(people.john)).custom[extension.key], "204");
    await settled(async () => (await bells(who.dana, "directory_corrected")).some((b) => b.body === "204 is right, 205 is the fax."));
  });

  test("an added field goes in as the administrator's own value", async () => {
    await suggest("dana", people.john, { field: extension.key, suggested: "206" });
    const [c] = await waiting(people.john);
    assert.equal((await answer("keeper", c.id, { action: "accept", now: "204" })).status, 200);
    assert.equal((await profile(people.john)).manual[extension.key], "206");
  });

  test("what a sync writes is corrected there: never put in here", async () => {
    for (const [field, now] of [["phone", "555 0100"], [extension.key, "300"]]) {
      await suggest("dana", people.synced, { field, suggested: "777" });
      const c = (await waiting(people.synced)).find((x) => x.field === field);
      assert.deepEqual([c.how, c.from], ["source", "Microsoft 365"]);
      const res = await answer("keeper", c.id, { action: "accept", now });
      assert.equal(res.status, 400);
      assert.match(res.body.error, /comes from Microsoft 365/);
      assert.equal((await answer("keeper", c.id, { action: "done" })).status, 200);
    }
    const p = await profile(people.synced);
    assert.deepEqual([p.phone, p.custom[extension.key], p.manual], ["555 0100", "300", {}]);
  });

  test("ten an hour", async () => {
    const codes = [];
    for (let i = 0; i < 11; i++) codes.push((await suggest("eli", people.john, { field: "title", suggested: `T${i}` })).status);
    assert.deepEqual(codes, [...Array(10).fill(201), 429]);
  });
});
