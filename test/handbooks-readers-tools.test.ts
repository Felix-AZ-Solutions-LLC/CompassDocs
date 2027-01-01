// Handbooks (1.29.9), the server side: telling readers, who still has to
// confirm (names, Remind, CSV), a copy, find inside, and where a person
// stopped. Rights first: every route is asked by a reader outside the
// audience, a reader inside it, an editor of one of its spaces only, a group
// lead, and the workspace's handbook manager and administrator-like roles.
//
// No administrator account, for the reason test/handbooks.test.ts gives: an
// administrator reads every private space, so joins every audience. Roles
// here hold exactly the permission under test. lib/mailer is stubbed for the
// two libraries that send, so an email is a row in `sent`.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/handbooks-readers-tools.test.ts

import "./support/ee-stub";
import { call, fixtures, request } from "./support/route-harness";
import { edition } from "./support/ee-stub";
import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fixtureQuery } from "./support/retry";
import { holdComplianceSettings, type ComplianceSettingsLock } from "./support/compliance-lock";

const sent: { to: string[]; subject: string; text: string; kind: string }[] = [];
{
  // The loaded module's exports are swapped before the libraries under test load.
  const swap = (name: string, over: Record<string, unknown>) => {
    const file = require.resolve(path.join(__dirname, "..", "src", "lib", `${name}.ts`));
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const real = require(file) as Record<string, unknown>;
    require.cache[file]!.exports = { ...real, ...over };
  };
  swap("mail-config", { mailConfigured: async () => true });
  swap("mailer", {
    sendMail: async (to: string[], subject: string, text: string, _html: string, _a: unknown, _b: unknown, opts: { kind: string }) => {
      sent.push({ to, subject, text, kind: opts.kind });
    },
  });
}

/* eslint-disable @typescript-eslint/no-require-imports */
const db = require("../src/lib/db") as typeof import("../src/lib/db");
const hb = require("../src/lib/handbooks") as typeof import("../src/lib/handbooks");
const notice = require("../src/lib/handbook-notice") as typeof import("../src/lib/handbook-notice");
const people = require("../src/lib/handbook-people") as typeof import("../src/lib/handbook-people");
const place = require("../src/lib/handbook-place") as typeof import("../src/lib/handbook-place");
const prefs = require("../src/lib/notify-policy") as typeof import("../src/lib/notify-policy");
const { emptyPrefs } = require("../src/lib/notify-policy-shared") as typeof import("../src/lib/notify-policy-shared");
const { copyTitle } = require("../src/lib/handbook-shared") as typeof import("../src/lib/handbook-shared");
const api = {
  notify: require("../src/app/api/handbooks/[id]/notify/route") as typeof import("../src/app/api/handbooks/[id]/notify/route"),
  people: require("../src/app/api/handbooks/[id]/people/route") as typeof import("../src/app/api/handbooks/[id]/people/route"),
  duplicate: require("../src/app/api/handbooks/[id]/duplicate/route") as typeof import("../src/app/api/handbooks/[id]/duplicate/route"),
  search: require("../src/app/api/handbooks/[id]/search/route") as typeof import("../src/app/api/handbooks/[id]/search/route"),
  place: require("../src/app/api/handbooks/[id]/place/route") as typeof import("../src/app/api/handbooks/[id]/place/route"),
  publish: require("../src/app/api/handbooks/[id]/publish/route") as typeof import("../src/app/api/handbooks/[id]/publish/route"),
};
/* eslint-enable @typescript-eslint/no-require-imports */

const STAMP = `hbtools${Date.now()}`;
const fx = fixtures(STAMP);
const uid: Record<string, number> = {};
const session: Record<string, string> = {};
const doc: Record<string, number> = {};
const roleIds: number[] = [];
const groups: Record<string, number> = {};
let spaceA = 0; // private: gA
let spaceB = 0; // private: gB
let handbook = 0; // workspace handbook, audience: the Readers group; docs of A and B
let lock: ComplianceSettingsLock | null = null;

const user = (tag: string) => ({ id: uid[tag], role: "viewer" as const, name: `${tag} ${STAMP}`, username: `${STAMP}-${tag}` });

async function newDoc(tag: string, spaceId: number, content: string, extra: { status?: "draft" | "published"; type?: "policy" | "knowledge" } = {}) {
  const d = await db.createDocument({
    space_id: spaceId,
    title: `${tag} ${STAMP}`,
    type: extra.type ?? "policy",
    status: extra.status ?? "published",
    content,
    summary: "",
    tags: [],
    author: "test",
  });
  fx.docIds.push(d.id);
  doc[tag] = d.id;
  return d.id;
}

async function role(tag: string, permissions: string[], to: string, spaceId?: number) {
  const r = await db.createRole({ name: `${STAMP} ${tag}`, permissions: permissions as never });
  assert.ok("id" in r, `role ${tag}`);
  roleIds.push(r.id);
  await db.assignRole({ roleId: r.id, userId: uid[to], ...(spaceId ? { spaceId } : {}) });
}

const input = (over: Partial<import("../src/lib/handbooks").HandbookInput> = {}) => ({
  title: `${STAMP} Handbook 2026`,
  space_id: null,
  introduction: "Welcome.",
  audience: "groups" as const,
  group_ids: [groups.readers],
  confirm_whole: true,
  require_signature: false,
  ...over,
});

const bells = async (link: string, kind: string) =>
  (await db.pool().query<{ user_id: number; title: string; body: string }>("SELECT user_id, title, body FROM notifications WHERE link = $1 AND kind = $2 ORDER BY user_id", [link, kind])).rows;
const get = (route: (r: any, c: any) => Promise<any>, tag: string, id: number, qs = "") =>
  call(route, request("GET", `/x${qs}`, session[tag]), { id: String(id) });
const post = (route: (r: any, c: any) => Promise<any>, tag: string, id: number, body: unknown = {}) =>
  call(route, request("POST", "/x", session[tag], body), { id: String(id) });

/** Wait for the notes a route sent after answering. */
async function settled(check: () => Promise<boolean>) {
  for (let i = 0; i < 100; i++) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.fail("the notes never arrived");
}

before(async () => {
  lock = await holdComplianceSettings();
  await db.getSetting("__schema_bootstrap__");
  const space = async (name: string) => {
    const id = (
      await fixtureQuery("INSERT INTO spaces (name, slug, icon, description, visibility) VALUES ($1, $2, '📁', '', 'private') RETURNING id", [`${name} ${STAMP}`, `${STAMP}-${name}`])
    ).rows[0].id as number;
    fx.spaceIds.push(id);
    return id;
  };
  spaceA = await space("a");
  spaceB = await space("b");
  // boss: every handbook. edA: handbooks of space A only. In the audience: ann, ben, cyd, lead.
  // lead leads Team (ann). out: outside. desk: compliance.program_read. sender: program_manage too.
  for (const tag of ["boss", "edA", "ann", "ben", "cyd", "lead", "out", "desk", "chief", "gone"]) {
    uid[tag] = await fx.user(tag);
    session[tag] = await fx.session(uid[tag]);
  }
  await fixtureQuery("UPDATE users SET name = '=HYPERLINK(\"x\")' WHERE id = $1", [uid.ben]);
  await fixtureQuery("UPDATE users SET status = 'disabled' WHERE id = $1", [uid.gone]);
  for (const g of ["a", "b", "readers", "team"]) groups[g] = (await db.createGroup({ name: `${STAMP} ${g}` })).id;
  for (const t of ["edA", "boss"]) await db.addGroupMember(groups.a, uid[t]);
  await db.addGroupMember(groups.b, uid.boss);
  for (const t of ["ann", "ben", "cyd", "lead", "gone", "boss"]) await db.addGroupMember(groups.readers, uid[t]);
  for (const t of ["ann", "out"]) await db.addGroupMember(groups.team, uid[t]);
  await db.pool().query("INSERT INTO group_leads (group_id, user_id) VALUES ($1, $2)", [groups.team, uid.lead]);
  await db.setSpaceGroups(spaceA, [groups.a]);
  await db.setSpaceGroups(spaceB, [groups.b]);
  await role("Handbooks everywhere", ["handbook.manage"], "boss");
  await role("Handbooks of A", ["handbook.manage"], "edA", spaceA);
  await role("Program read", ["compliance.program_read", "handbook.manage"], "desk");
  await role("Program", ["compliance.program_read", "compliance.program_manage", "compliance.export", "handbook.manage"], "chief");

  await newDoc("Leave", spaceA, "# Leave\n\nWelcome.\n\n## Vacation days\n\nEveryone gets 25 vacation days.\n\n## Scope\n\nStaff.\n\n## Scope\n\nContractors ask their zebrafish.");
  await newDoc("Remote", spaceB, "Work from home on two days. The zebrafish stays in the office.");
  await newDoc("Draft", spaceA, "zebrafish draft");
  await newDoc("Elsewhere", spaceB, "zebrafish outside the handbook");

  const h = await hb.createHandbook(user("boss"), input());
  handbook = h.id;
  await hb.setHandbookContents(user("boss"), handbook, {
    sections: [
      { id: h.sections[0].id, title: "Time", doc_ids: [doc.Leave, doc.Draft] },
      { title: "Place", doc_ids: [doc.Remote] },
    ],
  });
  // Unpublished after it was added: it keeps its place, and no reader sees it.
  await db.updateDocument(doc.Draft, { status: "draft" });
});

after(async () => {
  const p = db.pool();
  const ids = (await p.query<{ id: number }>("SELECT id FROM handbooks WHERE title LIKE $1", [`%${STAMP}%`])).rows.map((r) => r.id);
  await fixtureQuery("DELETE FROM audit_log WHERE target_type = 'handbook' AND target_id = ANY($1)", [ids.map(String)]);
  await fixtureQuery("DELETE FROM notifications WHERE user_id = ANY($1)", [fx.userIds]);
  await fixtureQuery("DELETE FROM handbook_confirmations WHERE user_id = ANY($1)", [fx.userIds]);
  await fixtureQuery("DELETE FROM handbooks WHERE id = ANY($1)", [ids]);
  await fixtureQuery("DELETE FROM role_assignments WHERE role_id = ANY($1)", [roleIds]);
  for (const id of roleIds) await db.deleteRole(id);
  await fixtureQuery("DELETE FROM groups WHERE id = ANY($1)", [Object.values(groups)]);
  await fx.cleanup();
  await p.end();
  await lock?.release();
});

describe("telling a handbook's readers", () => {
  test("only its editors are told how many a note reaches, and nobody is told of a draft", async () => {
    for (const tag of ["out", "ann", "lead"]) assert.equal((await get(api.notify.GET, tag, handbook)).status, 403, tag);
    // An editor of space A who isn't a reader can't open this draft at all.
    assert.equal((await get(api.notify.GET, "edA", handbook)).status, 404);
    const r = await get(api.notify.GET, "boss", handbook);
    // ann, ben, cyd, lead: not the disabled account, and not the person who sends it.
    assert.deepEqual(r.body, { people: 4, told_at: null });
    assert.equal((await post(api.notify.POST, "boss", handbook)).status, 409);
  });

  test("publishing tells them once, by bell and email as each has chosen", async () => {
    await prefs.saveUserNotifyPrefs(uid.ben, { ...emptyPrefs(), channels: { handbook_published: { email: false } } });
    await prefs.saveUserNotifyPrefs(uid.cyd, { ...emptyPrefs(), channels: { handbook_published: { bell: false } } });
    sent.length = 0;
    assert.equal((await post(api.publish.POST, "boss", handbook, { publish: true, notify: "yes" })).status, 400);
    const r = await post(api.publish.POST, "boss", handbook, { publish: true, notify: true });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.body.told, 4);
    const link = `/handbooks/${handbook}`;
    await settled(async () => sent.length >= 3 && (await bells(link, "handbook_published")).length >= 3);
    const rows = await bells(link, "handbook_published");
    assert.deepEqual(rows.map((x) => x.user_id).sort(), [uid.ann, uid.ben, uid.lead].sort());
    assert.match(rows[0].title, /published the handbook/);
    assert.match(rows[0].body, /confirm it/);
    assert.deepEqual(sent.map((m) => m.to.join()).sort(), ["ann", "cyd", "lead"].map((t) => `${STAMP}-${t}@example.test`).sort());
    assert.ok(sent.every((m) => m.kind === "handbook" && m.to.length === 1));
    // Two presses for one publish: the second finds it told.
    const again = await notice.tellReaders(user("boss"), handbook, "published");
    assert.deepEqual([again.people, again.already], [0, true]);
    await again.sending;
    assert.equal(sent.length, 3);
    assert.ok((await get(api.notify.GET, "boss", handbook)).body.told_at);
  });

  test("a saved change is told once per save", async () => {
    await hb.updateHandbook(user("boss"), handbook, input({ introduction: "Welcome back." }));
    sent.length = 0;
    const [a, b] = await Promise.all([notice.tellReaders(user("boss"), handbook, "changed"), notice.tellReaders(user("boss"), handbook, "changed")]);
    await Promise.all([a.sending, b.sending]);
    assert.deepEqual([a.already, b.already].sort(), [false, true]);
    assert.equal(sent.length, 3);
    assert.match(sent[0].subject, /changed|updated|Handbook/);
    for (const tag of ["ann", "out", "edA"]) assert.ok([403, 404].includes((await post(api.notify.POST, tag, handbook)).status), tag);
  });

  test("a space handbook's note reaches only people who can read the space", async () => {
    const h = await hb.createHandbook(user("edA"), input({ title: `${STAMP} Space A`, space_id: spaceA, audience: "groups", group_ids: [groups.readers, groups.a] }));
    // Of the readers group only boss reads space A; edA is the sender.
    assert.equal((await notice.readersToTell(user("edA"), h.id)).people, 1);
  });

  test("publishing without asking tells nobody", async () => {
    await hb.publishHandbook(user("boss"), handbook, false);
    const before = (await db.pool().query("SELECT count(*)::int AS n FROM handbook_notices WHERE handbook_id = $1", [handbook])).rows[0].n;
    const r = await post(api.publish.POST, "boss", handbook, { publish: true });
    assert.equal("told" in r.body, false);
    assert.equal((await db.pool().query("SELECT count(*)::int AS n FROM handbook_notices WHERE handbook_id = $1", [handbook])).rows[0].n, before);
  });
});

describe("who still has to confirm", () => {
  test("names go to the compliance desk and, for their own people, to a lead", async () => {
    for (const [tag, status] of [["out", 404], ["edA", 404], ["ann", 403], ["boss", 403]] as const) {
      assert.equal((await get(api.people.GET, tag, handbook)).status, status, tag);
      assert.equal((await post(api.people.POST, tag, handbook)).status, status, tag);
      assert.equal((await get(api.people.GET, tag, handbook, "?format=csv")).status, status, tag);
    }
    const all = await get(api.people.GET, "chief", handbook);
    assert.equal(all.status, 200, all.text);
    assert.equal(all.body.scope, "all");
    assert.deepEqual(all.body.rows.map((r: any) => r.id).sort(), [uid.ann, uid.ben, uid.boss, uid.cyd, uid.lead].sort());
    assert.deepEqual([all.body.waiting, all.body.confirmed], [5, 0]);
    assert.deepEqual(all.body.can, { remind: true, csv: true });
    // The desk that only reads: names, no Remind, no CSV.
    const desk = await get(api.people.GET, "desk", handbook);
    assert.deepEqual(desk.body.can, { remind: false, csv: false });
    assert.equal((await post(api.people.POST, "desk", handbook)).status, 403);
    assert.equal((await get(api.people.GET, "desk", handbook, "?format=csv")).status, 403);
    // The lead: ann, who is in the team and the audience; never "out", who is only in the team.
    const team = await get(api.people.GET, "lead", handbook);
    assert.equal(team.body.scope, "team");
    assert.deepEqual(team.body.rows.map((r: any) => r.id), [uid.ann]);
    assert.equal(team.body.rows[0].email, "", "a lead's page shows no addresses");
    assert.equal((await get(api.people.GET, "lead", handbook, "?q=example.test")).body.rows.length, 0);
    assert.equal((await get(api.people.GET, "chief", handbook, "?q=example.test")).body.rows.length, 5);
    assert.deepEqual([team.body.waiting, team.body.confirmed], [1, 0]);
    assert.deepEqual(team.body.can, { remind: true, csv: false });
    assert.equal((await get(api.people.GET, "lead", handbook, "?format=csv")).status, 403);
  });

  test("the list says whose names each person opens, and a lead's numbers are their own people's", async () => {
    const row = async (tag: string) => (await people.withPeopleAccess(user(tag), await hb.listHandbooks(user(tag)))).find((h) => h.id === handbook)!;
    assert.equal((await row("chief")).people, "all");
    assert.equal((await row("boss")).people, null);
    assert.ok((await row("boss")).progress, "the editor keeps the bar");
    assert.equal((await row("ann")).people, null);
    const lead = await row("lead");
    assert.equal(lead.people, "team");
    assert.equal(lead.progress, null);
    assert.deepEqual(lead.team_progress, { audience: 1, confirmed: 0, pct: 0 });
  });

  test("a lead reminds their own people once per interval, and nobody else", async () => {
    // Somebody they aren't shown is absent, whoever they are.
    assert.equal((await post(api.people.POST, "lead", handbook, { user_ids: [uid.ben] })).status, 404);
    assert.equal((await post(api.people.POST, "lead", handbook, { user_ids: ["1"] })).status, 400);
    const first = await post(api.people.POST, "lead", handbook, { user_ids: [uid.ann] });
    assert.deepEqual(first.body, { reminded: 1, skipped: 0 });
    const second = await post(api.people.POST, "lead", handbook, { user_ids: [uid.ann] });
    assert.equal(second.status, 429);
    assert.match(second.body.error, /was reminded earlier today/);
    const row = (await get(api.people.GET, "lead", handbook)).body.rows[0];
    assert.equal(row.may_remind, false);
    assert.match(row.why_not, /reminded/);
    // Past the hour, before the interval: still not the lead; the program manager may.
    await fixtureQuery("UPDATE handbook_reminders SET reminded_at = now() - interval '2 hours' WHERE handbook_id = $1", [handbook]);
    assert.equal((await post(api.people.POST, "lead", handbook, { user_ids: [uid.ann] })).status, 429);
  });

  test("a confirmation moves a person over, and Remind all reaches the rest, once an hour", async () => {
    const items = (await db.listHandbookItemRows([handbook])).filter((i) => i.live);
    assert.ok(await hb.recordHandbookConfirmation({ handbook_id: handbook, user_id: uid.cyd, fingerprint: hb.handbookFingerprint(items) }));
    const r = await get(api.people.GET, "chief", handbook, "?show=confirmed");
    assert.deepEqual(r.body.rows.map((x: any) => x.id), [uid.cyd]);
    assert.deepEqual([r.body.waiting, r.body.confirmed], [4, 1]);
    assert.equal((await post(api.people.POST, "chief", handbook, { user_ids: [uid.cyd] })).status, 409);
    sent.length = 0;
    const [a, b] = await Promise.all([
      people.remindHandbookPeople(user("chief"), handbook, null),
      people.remindHandbookPeople(user("chief"), handbook, null),
    ]);
    await Promise.all([a.sending, b.sending]);
    assert.equal(a.reminded + b.reminded, 4, "each person once between two presses");
    assert.equal(sent.length, 4);
    assert.ok(sent.every((m) => new RegExp(`/handbooks/${handbook}(?![\\d/])`).test(m.text)), "the mail opens the handbook at its start, not its confirm page");
    assert.equal((await bells(`/handbooks/${handbook}`, "ack_due")).filter((x) => x.user_id === uid.cyd).length, 0);
    assert.equal((await post(api.people.POST, "chief", handbook)).body.reminded, 0);
  });

  test("the CSV holds everyone, and a name never runs as a formula", async () => {
    const r = await get(api.people.GET, "chief", handbook, "?format=csv");
    assert.equal(r.status, 200);
    const lines = r.text.split("\n");
    assert.equal(lines[0].replace(/^\ufeff/, ""), people.HANDBOOK_PEOPLE_CSV_HEADER);
    assert.equal(lines.length, 6);
    assert.ok(lines.some((l) => l.includes("'=HYPERLINK")), r.text);
    assert.ok(!/(^|,)"?=/m.test(r.text), r.text);
    const log = await db.pool().query("SELECT action FROM audit_log WHERE target_type = 'handbook' AND target_id = $1", [String(handbook)]);
    for (const a of ["handbook.readers_told", "handbook.people_reminded", "handbook.people_exported"]) assert.ok(log.rows.some((x: any) => x.action === a), a);
  });

  test("no license, no names; a handbook that asks nobody has none", async () => {
    edition.features = [];
    try {
      assert.equal((await get(api.people.GET, "chief", handbook)).status, 402);
      assert.equal((await post(api.people.POST, "chief", handbook)).status, 402);
    } finally {
      edition.features = ["policy_ack"];
    }
    const h = await hb.createHandbook(user("chief"), input({ title: `${STAMP} Asks nobody`, confirm_whole: false }));
    assert.equal((await get(api.people.GET, "chief", h.id)).status, 409);
  });
});

describe("find inside a handbook", () => {
  const find = async (tag: string, q: string, id = handbook) => get(api.search.GET, tag, id, `?q=${encodeURIComponent(q)}`);

  test("a reader finds its documents, and nothing that isn't in it", async () => {
    const r = await find("ann", "zebrafish");
    assert.equal(r.status, 200, r.text);
    // ann reads neither space: the handbook opens both. Not the draft in it, not the document outside.
    assert.deepEqual(r.body.documents.map((d: any) => d.doc_id).sort(), [doc.Leave, doc.Remote].sort());
    const leave = r.body.documents.find((d: any) => d.doc_id === doc.Leave);
    assert.equal(leave.section, "Time");
    assert.equal(leave.places[0].heading, "Scope");
    assert.equal(leave.places[0].anchor, "scope-2", "the second Scope, as the page numbers it");
    assert.ok(leave.places[0].parts.some((p: any) => p.hit && p.text === "zebrafish"));
    assert.deepEqual((await find("ann", "  ")).body.documents, []);
    assert.deepEqual((await find("ann", "nosuchword")).body.documents, []);
  });

  test("everyday words count here too", async () => {
    const r = await find("ann", "PTO");
    assert.equal(r.body.documents[0]?.doc_id, doc.Leave, r.text);
    assert.equal(r.body.documents[0].places[0].anchor, "vacation-days");
  });

  test("nobody outside the audience searches it", async () => {
    for (const tag of ["out", "edA"]) assert.equal((await find(tag, "zebrafish")).status, 404, tag);
    assert.equal((await call(api.search.GET, request("GET", "/x?q=zebrafish", null), { id: String(handbook) })).status, 401);
  });
});

describe("where a person stopped", () => {
  test("their own, the latest, of a published handbook they read", async () => {
    assert.equal((await post(api.place.POST, "ann", handbook, { doc_id: doc.Leave, heading: "scope" })).status, 204);
    assert.equal((await post(api.place.POST, "ann", handbook, { doc_id: doc.Remote })).status, 204);
    const mine = await place.handbookPlace(uid.ann, handbook);
    assert.deepEqual([mine?.doc_id, mine?.heading], [doc.Remote, ""]);
    assert.equal(await place.handbookPlace(uid.ben, handbook), null);
    // Not a reader, not in the handbook, a draft in it, and nonsense.
    assert.equal((await post(api.place.POST, "out", handbook, { doc_id: doc.Leave })).status, 404);
    assert.equal((await post(api.place.POST, "ann", handbook, { doc_id: doc.Elsewhere })).status, 404);
    assert.equal((await post(api.place.POST, "ann", handbook, { doc_id: doc.Draft })).status, 404);
    assert.equal((await post(api.place.POST, "ann", handbook, { doc_id: "1" })).status, 400);
    assert.equal((await post(api.place.POST, "ann", handbook, { doc_id: doc.Leave, heading: 4 })).status, 400);
  });

  test("continueAt: the place, else the next to confirm, else nothing", () => {
    const items = [{ doc_id: 1 }, { doc_id: 2 }, { doc_id: 3 }];
    const none = new Map<number, string>();
    assert.equal(place.continueAt(items, none, null), null);
    assert.deepEqual(place.continueAt(items, none, { doc_id: 2, heading: "x" }), { doc_id: 2, heading: "x" });
    assert.equal(place.continueAt(items, none, { doc_id: 1, heading: "" }), null, "the very start is not a place");
    assert.deepEqual(place.continueAt(items, none, { doc_id: 1, heading: "x" }), { doc_id: 1, heading: "x" });
    assert.equal(place.continueAt(items, none, { doc_id: 9, heading: "x" }), null, "no longer in it");
    const states = new Map([[1, "confirmed"], [2, "confirmed"], [3, "needed"]]);
    assert.deepEqual(place.continueAt(items, states, { doc_id: 2, heading: "x" }), { doc_id: 3, heading: "" });
    assert.deepEqual(place.continueAt(items, states, null), { doc_id: 3, heading: "" });
    assert.equal(place.continueAt(items, new Map([[3, "confirmed"]]), { doc_id: 3, heading: "x" }), null, "finished");
  });
});

describe("a copy", () => {
  test("copyTitle: next year's edition, else a copy", () => {
    assert.equal(copyTitle("Employee Handbook 2026"), "Employee Handbook 2027");
    assert.equal(copyTitle("2025/2026 rules"), "2025/2027 rules");
    assert.equal(copyTitle("Employee Handbook"), "Copy of Employee Handbook");
    assert.equal(copyTitle("Order 120261"), "Copy of Order 120261");
    assert.ok(copyTitle("x".repeat(160)).length <= 160);
  });

  test("a draft with the same texts, sections and documents, and none of the record", async () => {
    for (const [tag, status] of [["out", 403], ["ann", 403], ["edA", 404]] as const) {
      assert.equal((await post(api.duplicate.POST, tag, handbook, { title: `${STAMP} no` })).status, status, tag);
    }
    assert.equal((await post(api.duplicate.POST, "boss", handbook, { title: " " })).status, 400);
    const r = await post(api.duplicate.POST, "boss", handbook, { title: `${STAMP} Handbook 2027` });
    assert.equal(r.status, 201, r.text);
    const copy = r.body.handbook;
    assert.notEqual(copy.id, handbook);
    assert.equal(copy.status, "draft");
    assert.equal(copy.introduction, "Welcome back.");
    assert.equal(copy.confirm_whole, true);
    assert.deepEqual(copy.sections.map((s: any) => [s.title, s.items.map((i: any) => i.doc_id)]), [["Time", [doc.Leave]], ["Place", [doc.Remote]]]);
    assert.equal(r.body.left_out, 1, "the unpublished one stays behind, counted");
    const p = db.pool();
    for (const t of ["handbook_confirmations", "handbook_notices", "handbook_reminders", "handbook_places"]) {
      assert.equal((await p.query(`SELECT count(*)::int AS n FROM ${t} WHERE handbook_id = $1`, [copy.id])).rows[0].n, 0, t);
    }
    assert.equal((await get(api.people.GET, "ann", copy.id)).status, 404, "a reader doesn't see the draft");
  });

  test("an editor copies only documents they could add themselves", async () => {
    // edA's own handbook, into which the workspace's manager put a document of space B.
    const h = await hb.createHandbook(user("edA"), input({ title: `${STAMP} A's`, space_id: spaceA, audience: "all", group_ids: [], confirm_whole: false }));
    await fixtureQuery("INSERT INTO handbook_items (handbook_id, section_id, document_id, position) VALUES ($1, $2, $3, 0), ($1, $2, $4, 1)", [h.id, h.sections[0].id, doc.Leave, doc.Remote]);
    const r = await hb.duplicateHandbook(user("edA"), h.id, { title: `${STAMP} A's copy` });
    assert.deepEqual(r.handbook.sections[0].items.map((i) => i.doc_id), [doc.Leave]);
    assert.equal(r.left_out, 1);
  });
});
