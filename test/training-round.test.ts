// A training from the day it is assigned to the auditor's file: assigned by
// name, by group and by being new; read slide by slide; failed, taken again,
// passed and confirmed; due soon, late, a week late; taken again next year;
// and the same facts in the person's record, the matrix, the files and the
// audit package. The quiz's own rules are in training-quiz-score, the
// signature in training-signature, who may see a deck in sec-training-scope.
//
// The sweeps ask the database what time it is, so a day that has to have
// passed is a row's own date moved back, counted from now.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/training-round.test.ts

import { edition } from "./support/ee-stub";
import { call, fixtures, request } from "./support/route-harness";
import { until } from "./support/help-harness";
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import JSZip from "jszip";

/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
const db = () => require("../src/lib/db") as typeof import("../src/lib/db");
const training = () => require("../src/lib/training") as typeof import("../src/lib/training");
const route = (path: string): any => require(`../src/app/api/training/${path}/route`);
/* eslint-enable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */

const STAMP = `round${Date.now()}`;
const fx = fixtures(STAMP);
const QUIZ = ["Who calls the fire brigade?", "Where do we meet?", "Which door?", "What about the lift?", "When is the drill?"]
  .map((q) => `:::quiz\nQ: ${q}\n- [ ] No\n- [x] Yes\n:::`)
  .join("\n\n");
const FIRE = `# Fire safety\n\nRead this.\n\n## Where to go\n\nThe car park.\n\n${QUIZ}`;
const answers = (right: number) => Array.from({ length: 5 }, (_, i) => [i < right ? 1 : 0]);
const DAY = 86_400_000;

const who: Record<"manager" | "ana" | "ben" | "cy" | "dee", { id: number; session: string }> = {} as never;
let space = 0;
let other = 0;
let fireDoc = 0;
let fire = 0;
const editionBefore = [...edition.features];

const q = async (sql: string, args: unknown[] = []) => (await db().pool().query(sql, args)).rows;
const as = (p: keyof typeof who, method: string, path: string, body?: unknown, id?: number) =>
  call(route(path)[method], request(method, `/api/training/${path.replace("[id]", String(id))}`, who[p].session, body), id ? { id: String(id) } : {});
const file = (path: string, id?: number) =>
  call(route(path).GET, request("GET", `/api/training/${path.replace("[id]", String(id))}?format=csv`, who.manager.session), id ? { id: String(id) } : {});
/** The rows of a CSV whose cells hold no commas of their own (none here do). */
const table = (text: string) => {
  const [head, ...rows] = text.trim().split("\n").map((l) => l.split(",").map((c) => c.replace(/^"|"$/g, "")));
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
};

const row = async (deck: number, p: keyof typeof who) => (await q("SELECT * FROM training_assignments WHERE deck_id = $1 AND user_id = $2", [deck, who[p].id]))[0];
const open = async (p: keyof typeof who) => ({
  badge: await db().countMyOpenTraining(who[p].id),
  list: ((await as(p, "GET", "my")).body.items as { assignment_id: number; title: string; completed_at: string | null }[]),
});
const bells = async (p: keyof typeof who, title: string) =>
  (await q("SELECT title, body FROM notifications WHERE user_id = $1 AND title LIKE $2 ORDER BY id", [who[p].id, title])) as { title: string; body: string }[];
/** The bell rings after the answer: wait until it has rung `n` times. */
const rings = async (p: keyof typeof who, title: string, n: number) => {
  await until(`${n} × "${title}" for ${p}`, async () => (await bells(p, title)).length >= n);
  return bells(p, title);
};
const move = (id: number, set: string) => q(`UPDATE training_assignments SET ${set} WHERE id = $1`, [id]);

async function deck(title: string, body: string, settings: Record<string, unknown>, inSpace = space): Promise<{ doc: number; id: number }> {
  const doc = await fx.doc(inSpace, title, "published", body);
  const made = await as("manager", "POST", "decks", { document_id: doc, due_days: settings.due_days ?? null, assign_new_members: settings.assign_new_members === true });
  assert.equal(made.status, 201, made.text);
  const set = await as("manager", "PATCH", "decks/[id]", settings, made.body.id);
  assert.equal(set.status, 200, set.text);
  return { doc, id: made.body.id };
}

before(async () => {
  edition.features = ["training"];
  await db().getSetting("__schema_bootstrap__");
  space = await fx.space("Safety");
  other = await fx.space("Warehouse");
  for (const p of ["manager", "ana", "ben", "cy", "dee"] as const) {
    const id = await fx.user(p, p === "manager" ? "admin" : "viewer");
    who[p] = { id, session: await fx.session(id) };
  }
  ({ doc: fireDoc, id: fire } = await deck(`${STAMP} Fire safety`, FIRE, { due_days: 14, pass_pct: 80, recert_months: 12 }));
});

after(async () => {
  edition.features = editionBefore;
  await q("DELETE FROM training_completion_history WHERE user_id = ANY($1)", [fx.userIds]);
  await q("DELETE FROM training_snapshots WHERE taken_by LIKE $1", [`%${STAMP}%`]);
  await q("DELETE FROM training_decks WHERE document_id = ANY($1)", [fx.docIds]);
  await q("DELETE FROM audit_log WHERE actor_id = ANY($1)", [fx.userIds]);
  await fx.cleanup();
});

describe("assigned", () => {
  test("by name and by group: each person once, with the deck's own days, told once; asked again, nobody gets it twice", async () => {
    const group = await fx.groupFor(space, "Floor two", [who.ben.id, who.cy.id]);
    const before = Date.now();
    const one = await as("manager", "POST", "decks/[id]", { user_ids: [who.ana.id, who.ben.id], group_ids: [group], note: "Before the drill, please." }, fire);
    assert.deepEqual([one.status, one.body.assigned, one.body.already], [200, 3, 0], one.text);
    for (const p of ["ana", "ben", "cy"] as const) {
      const due = Date.parse((await row(fire, p)).due_at);
      assert.ok(due >= before + 14 * DAY && due <= Date.now() + 14 * DAY, `${p}: fourteen days from now`);
      const [bell] = await rings(p, "Training assigned:%", 1);
      assert.match(bell.body, /Before the drill, please\./);
      const mine = await open(p);
      assert.deepEqual([mine.badge, mine.list.map((i) => i.title)], [1, [`${STAMP} Fire safety`]]);
    }
    assert.equal((await open("dee")).badge, 0, "nobody else has it");

    const first = await row(fire, "ana");
    const again = await as("manager", "POST", "decks/[id]", { user_ids: [who.ana.id], group_ids: [group] }, fire);
    assert.deepEqual([again.body.assigned, again.body.already], [0, 3]);
    assert.deepEqual(await row(fire, "ana"), first, "what she has stays as it was");
  });

  test("a date of its own ends that day; a day gone by is refused and assigns nobody", async () => {
    const gone = await as("manager", "POST", "decks/[id]", { user_ids: [who.dee.id], due_date: new Date(Date.now() - 3 * DAY).toISOString().slice(0, 10) }, fire);
    assert.equal(gone.status, 400);
    assert.match(gone.body.error, /has passed/);
    assert.equal(await row(fire, "dee"), undefined);
    const day = new Date(Date.now() + 40 * DAY).toISOString().slice(0, 10);
    const own = await as("manager", "POST", "decks/[id]", { user_ids: [who.dee.id], due_date: day }, fire);
    assert.equal(own.status, 200, own.text);
    assert.equal(new Date((await row(fire, "dee")).due_at).toISOString().slice(0, 10), day, "UTC is the workspace's zone here");
    const off = await as("manager", "POST", "decks/[id]", { unassign_assignment_ids: [(await row(fire, "dee")).id] }, fire);
    assert.equal(off.body.removed, 1);
    assert.equal((await open("dee")).badge, 0);
  });

  test("someone new gets the new-starter deck and no other, and only while it is switched on", async () => {
    const welcome = await deck(`${STAMP} Welcome`, "# Welcome\n\nHello.", { due_days: 7, assign_new_members: true });
    const fresh = async (tag: string) => {
      const u = await db().createUser({ username: `${STAMP}-${tag}`, name: `${tag} ${STAMP}`, email: `${STAMP}-${tag}@example.test`, role: "viewer", passwordHash: "x", passwordSalt: "x" });
      fx.userIds.push(u.id);
      return (await q("SELECT deck_id, source, due_at FROM training_assignments WHERE user_id = $1", [u.id])) as { deck_id: number; source: string; due_at: string }[];
    };
    const first = await fresh("eve");
    assert.deepEqual(first.map((r) => [r.deck_id, r.source]), [[welcome.id, "new_member"]]);
    assert.ok(Math.abs(Date.parse(first[0].due_at) - Date.now() - 7 * DAY) < 60_000);
    await as("manager", "PATCH", "decks/[id]", { active: false }, welcome.id);
    assert.deepEqual(await fresh("fay"), []);
  });
});

describe("taken", () => {
  const take = (p: keyof typeof who, body: unknown, id: number) => as(p, "POST", "assignments/[id]", body, id);

  test("only by the person it was given to", async () => {
    const a = await row(fire, "ana");
    for (const action of ["progress", "answers", "quiz", "confirm"]) {
      const r = await take("ben", { action, slide: 9, answers: answers(5) }, a.id);
      assert.equal(r.status, 404, action);
    }
    assert.deepEqual(await row(fire, "ana"), a);
  });

  test("read, failed, refused, taken again, passed, confirmed: the record says what happened", async () => {
    const { id } = await row(fire, "ana");
    await take("ana", { action: "progress", slide: 2 }, id);
    await take("ana", { action: "progress", slide: 1 }, id);
    assert.equal((await row(fire, "ana")).last_slide, 2, "going back a slide loses no place");

    assert.equal((await take("ana", { action: "confirm" }, id)).status, 409, "not before the quiz");
    const failed = await take("ana", { action: "quiz", answers: answers(3) }, id);
    assert.deepEqual([failed.body.score, failed.body.total, failed.body.passed, failed.body.results], [3, 5, false, [true, true, true, false, false]]);
    const refused = await take("ana", { action: "confirm" }, id);
    assert.equal(refused.status, 409);
    assert.match(refused.body.error, /80%/);
    assert.equal((await row(fire, "ana")).completed_at, null);
    const queue = (await as("manager", "GET", "overview")).body.attention.rows.filter((r: { assignment_id: number }) => r.assignment_id === id);
    assert.deepEqual(queue.map((r: { reason: string }) => r.reason), ["failed_quiz"], "the manager sees the fail");

    const passed = await take("ana", { action: "quiz", answers: answers(4) }, id);
    assert.deepEqual([passed.body.score, passed.body.passed], [4, true], "80% is a pass at 80%");
    assert.equal((await take("ana", { action: "confirm" }, id)).status, 200);
    const done = await row(fire, "ana");
    const [{ version }] = await q("SELECT MAX(id) AS version FROM doc_versions WHERE document_id = $1", [fireDoc]);
    assert.ok(done.completed_at);
    assert.deepEqual([done.quiz_score, done.quiz_total, done.confirmed_version, done.content_sha256], [4, 5, version, createHash("sha256").update(FIRE).digest("hex")]);
    assert.equal((await open("ana")).badge, 0);

    // Finished is finished: nothing she sends changes the record.
    for (const body of [{ action: "quiz", answers: answers(1) }, { action: "progress", slide: 99 }, { action: "confirm" }]) await take("ana", body, id);
    assert.deepEqual(await row(fire, "ana"), done);
    const said = await q("SELECT details FROM audit_log WHERE action = 'training.completed' AND actor_id = $1", [who.ana.id]);
    assert.equal(said.length, 1, "one completion in the audit log");
  });

  test("a deck taken down while it is open can't be confirmed; put back, the place and the score are still there", async () => {
    const { id } = await row(fire, "ben");
    await take("ben", { action: "progress", slide: 2 }, id);
    await take("ben", { action: "quiz", answers: answers(5) }, id);
    for (const [off, on] of [[{ archived: true }, { archived: false }], [{ active: false }, { active: true }]]) {
      await as("manager", "PATCH", "decks/[id]", off, fire);
      assert.equal((await take("ben", { action: "confirm" }, id)).status, 404);
      assert.equal((await open("ben")).badge, 0, "nothing to do meanwhile");
      await as("manager", "PATCH", "decks/[id]", on, fire);
    }
    const back = await row(fire, "ben");
    assert.deepEqual([back.last_slide, back.quiz_score, back.completed_at], [2, 5, null]);
    assert.equal((await open("ben")).badge, 1);
  });
});

describe("due and late", () => {
  const overdue = async () => (await as("manager", "GET", "overview")).body as { overview: { overdue: number; overdue_people: { username: string }[] }; decks: { id: number; overdue: number }[] };
  const sweep = () => training().trainingHourly();
  const due = "Training due:%";

  test("not yet near: silence. Within three days: one reminder, and no second until three days later", async () => {
    const { id } = await row(fire, "cy");
    await move(id, "due_at = now() + interval '4 days'");
    await sweep();
    assert.equal((await row(fire, "cy")).reminded_at, null);
    await move(id, "due_at = now() + interval '2 days'");
    await sweep();
    await rings("cy", due, 1);
    await sweep();
    await move(id, "reminded_at = now() - interval '71 hours'");
    await sweep();
    await move(id, "reminded_at = now() - interval '73 hours'");
    await sweep();
    // The third ring could only come before this one; two in all says it didn't.
    assert.equal((await rings("cy", due, 2)).length, 2);
    assert.equal((await overdue()).overview.overdue, 0, "due soon is not late");
  });

  test("late: in the count, the list, the queue and the files; still allowed to finish", async () => {
    const { id } = await row(fire, "cy");
    await move(id, "due_at = now() - interval '1 minute'");
    const now = await overdue();
    assert.equal(now.overview.overdue, 1);
    assert.deepEqual(now.overview.overdue_people.map((p) => p.username), [`${STAMP}-cy`]);
    assert.equal(now.decks.find((d) => d.id === fire)!.overdue, 1);
    const matrix = table((await file("matrix")).text);
    assert.equal(matrix.find((r) => r.username === `${STAMP}-cy`)![`${STAMP} Fire safety`], "overdue");
    assert.equal(matrix.find((r) => r.username === `${STAMP}-ana`)![`${STAMP} Fire safety`], "completed");
    assert.equal(matrix.find((r) => r.username === `${STAMP}-ben`)![`${STAMP} Fire safety`], "open");
  });

  test("more than a week late: the deck's maker hears once; more time given, and it starts again", async () => {
    const { id } = await row(fire, "cy");
    const told = "Overdue training:%";
    await move(id, "due_at = now() - interval '6 days 23 hours'");
    await sweep();
    assert.equal((await row(fire, "cy")).escalated_at, null);
    await move(id, "due_at = now() - interval '7 days 1 hour'");
    await sweep();
    await sweep();
    assert.match((await rings("manager", told, 1))[0].body, /^1 person is more than a week overdue/);
    const more = await as("manager", "POST", "decks/[id]", { extend_assignment_ids: [id], extend_days: 5 }, fire);
    assert.equal(more.body.extended, 1);
    assert.ok(Math.abs(Date.parse((await row(fire, "cy")).due_at) - Date.now() - 5 * DAY) < 60_000, "counted from today, not from the day that passed");
    assert.equal((await overdue()).overview.overdue, 0);
    await move(id, "due_at = now() - interval '8 days'");
    await sweep();
    assert.equal((await rings("manager", told, 2)).length, 2);
  });

  test("finished late: no longer late, and the record keeps both days", async () => {
    const { id, due_at } = await row(fire, "cy");
    await as("cy", "POST", "assignments/[id]", { action: "quiz", answers: answers(5) }, id);
    assert.equal((await as("cy", "POST", "assignments/[id]", { action: "confirm" }, id)).status, 200);
    assert.equal((await overdue()).overview.overdue, 0);
    const r = table((await file("people/[id]", who.cy.id)).text)[0];
    assert.equal(r.status, "completed");
    assert.equal(r.due_at, String(due_at));
    assert.ok(Date.parse(r.completed_at) > Date.parse(r.due_at));
  });
});

describe("taken again", () => {
  test("a year later it opens by itself, clean; the year before stays in the record", async () => {
    const { id } = await row(fire, "ana");
    await move(id, "completed_at = now() - interval '12 months' + interval '1 day'");
    await training().trainingHourly();
    assert.ok((await row(fire, "ana")).completed_at, "a day early: still done");
    await move(id, "completed_at = now() - interval '12 months' - interval '1 day'");
    const before = await row(fire, "ana");
    await training().trainingHourly();
    await rings("ana", "Recertification due:%", 1);
    const now = await row(fire, "ana");
    assert.deepEqual([now.completed_at, now.quiz_score, now.last_slide, now.content_sha256], [null, null, 0, null]);
    assert.ok(Math.abs(Date.parse(now.due_at) - Date.now() - 14 * DAY) < 60_000, "the deck's days again");
    assert.equal((await open("ana")).badge, 1);
    const [past] = (await as("manager", "GET", "people/[id]", undefined, who.ana.id)).body.history;
    assert.deepEqual([past.completed_at, past.quiz_score, past.confirmed_version, past.source], [before.completed_at, 4, before.confirmed_version, "group"]);
    await training().trainingHourly();
    assert.equal((await as("manager", "GET", "people/[id]", undefined, who.ana.id)).body.history.length, 1, "once");
  });

  test("the manager opens one person's again, and nobody else's", async () => {
    const cy = await row(fire, "cy");
    const again = await as("manager", "POST", "decks/[id]", { reopen_assignment_id: cy.id }, fire);
    assert.equal(again.body.reopened, 1, again.text);
    assert.equal((await row(fire, "cy")).completed_at, null);
    const open = await as("manager", "POST", "decks/[id]", { reopen_assignment_id: cy.id }, fire);
    assert.equal(open.status, 400, "an open one has nothing to open");
  });
});

describe("the record", () => {
  test("two decks with the same title, in two spaces, keep their own column", async () => {
    const a = await deck(`${STAMP} Ladders`, "# Ladders\n\nOffice.", {});
    const b = await deck(`${STAMP} Ladders`, "# Ladders\n\nWarehouse.", {}, other);
    await as("manager", "POST", "decks/[id]", { user_ids: [who.dee.id] }, a.id);
    const { id } = await row(a.id, "dee");
    assert.equal((await as("dee", "POST", "assignments/[id]", { action: "confirm" }, id)).status, 200);
    await as("manager", "POST", "decks/[id]", { user_ids: [who.ben.id, who.dee.id] }, b.id);
    const m = (await as("manager", "GET", "matrix")).body as { decks: { id: number }[]; people: { user_id: number; cells: unknown[] }[] };
    const cell = (p: keyof typeof who, d: number) => m.people.find((x) => x.user_id === who[p].id)!.cells[m.decks.findIndex((x) => x.id === d)];
    assert.deepEqual([cell("dee", a.id), cell("dee", b.id), cell("ben", a.id), cell("ben", b.id)], ["completed", "open", null, "open"]);
  });

  test("the package holds every completion, past and present, with hashes that match, and outlives the deck", async () => {
    await as("ana", "POST", "assignments/[id]", { action: "quiz", answers: answers(5) }, (await row(fire, "ana")).id);
    await as("ana", "POST", "assignments/[id]", { action: "confirm" }, (await row(fire, "ana")).id);
    await as("manager", "POST", "decks/[id]", { user_ids: [who.dee.id], waive: true }, fire);
    const snap = await as("manager", "POST", "snapshots");
    assert.equal(snap.status, 200, snap.text);

    const unzip = async () => {
      // The route's answer as bytes: the harness reads answers as text.
      const { buildAuditPackage } = await import("../src/lib/training-audit");
      const zip = await JSZip.loadAsync(await buildAuditPackage());
      const manifest = JSON.parse(await zip.file("manifest.json")!.async("string")) as { files: { name: string; sha256: string }[] };
      assert.deepEqual(Object.keys(zip.files).filter((n) => !zip.files[n].dir && n !== "manifest.json").sort(), manifest.files.map((f) => f.name).sort());
      for (const f of manifest.files) assert.equal(createHash("sha256").update(await zip.file(f.name)!.async("nodebuffer")).digest("hex"), f.sha256, f.name);
      return { read: async (name: string) => zip.file(name)!.async("string"), manifest };
    };
    const first = await unzip();
    const mine = (rows: Record<string, string>[]) => rows.filter((r) => r.training === `${STAMP} Fire safety`);
    const now = Object.fromEntries(mine(table(await first.read("assignments.csv"))).map((r) => [r.username, r]));
    assert.deepEqual(
      (["ana", "ben", "cy", "dee"] as const).map((p) => [now[`${STAMP}-${p}`].status, now[`${STAMP}-${p}`].quiz_score, now[`${STAMP}-${p}`].prior_completions]),
      [["completed", "5", "1"], ["open", "5", "0"], ["open", "", "1"], ["waived", "", "0"]]
    );
    assert.equal(mine(table(await first.read("history.csv"))).length, 2, "last year's and the one opened again");
    const entry = first.manifest.files.find((f) => f.name === `snapshots/manual-${snap.body.id}.json`);
    assert.equal(entry?.sha256, snap.body.sha256, "the snapshot is the one that was hashed");

    assert.equal((await as("manager", "DELETE", "decks/[id]", undefined, fire)).status, 200);
    const last = mine(table(await (await unzip()).read("history.csv")));
    assert.deepEqual(last.map((r) => `${r.name.split(" ")[0]} ${r.source} ${r.quiz_score}`).sort(), ["ana group 4", "ana recert 5", "cy group 5", "dee waived "]);
    const ana = (await as("manager", "GET", "people/[id]", undefined, who.ana.id)).body;
    assert.deepEqual(ana.history.map((h: { deck_title: string }) => h.deck_title), [`${STAMP} Fire safety`, `${STAMP} Fire safety`]);
  });

  test("without the licence nothing here answers, and nothing is lost when it is back", async () => {
    const before = await q("SELECT * FROM training_completion_history WHERE user_id = ANY($1) ORDER BY id", [fx.userIds]);
    edition.features = [];
    try {
      for (const path of ["my", "overview", "decks", "matrix", "audit-package", "snapshots"]) assert.equal((await as("manager", "GET", path)).status, 402, path);
      await training().trainingHourly();
    } finally {
      edition.features = ["training"];
    }
    assert.deepEqual(await q("SELECT * FROM training_completion_history WHERE user_id = ANY($1) ORDER BY id", [fx.userIds]), before);
    assert.equal((await as("manager", "GET", "overview")).status, 200);
  });
});
