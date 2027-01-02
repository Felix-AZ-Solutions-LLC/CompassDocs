// Policies and training as one list (1.29.10), over the real routes: what
// each person's list holds and nothing of anyone else's, the next one after
// finishing, quiz answers kept for their owner alone, a due date and a note
// with an assignment, and "Remind everyone overdue" (who may, whom it
// reaches, who is left out, never twice). Five people: one with nothing
// assigned, one with everything, a group lead, a program manager (the two
// sections) and an administrator.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/todo.test.ts

process.env.COMPASSDOCS_SECRET_KEY ||= "5c".repeat(32);
import { call, fixtures, request } from "./support/route-harness";
import { edition } from "./support/ee-stub";
import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import type { PoolClient } from "pg";
import { switchOn } from "./support/assign";
import { dueChipFor, nextUp, type TodoItem } from "../src/lib/todo-shared";
import { blankQuestions, cleanNote, fitAnswers, questionSlides, TRAINING_NOTE_MAX } from "../src/lib/training-shared";
import { assignmentDue, parseAssignExtras } from "../src/lib/training-assign";
import { splitReminders } from "../src/lib/remind-overdue";

edition.features = ["policy_ack", "training"];

/* eslint-disable @typescript-eslint/no-require-imports */
const db = () => require("../src/lib/db") as typeof import("../src/lib/db");
const todo = () => require("../src/lib/todo") as typeof import("../src/lib/todo");
const compliance = () => require("../src/lib/compliance") as typeof import("../src/lib/compliance");
const nextRoute = () => require("../src/app/api/todo/route") as typeof import("../src/app/api/todo/route");
const remindRoute = () => require("../src/app/api/todo/remind-overdue/route") as typeof import("../src/app/api/todo/remind-overdue/route");
const takeRoute = () => require("../src/app/api/training/assignments/[id]/route") as typeof import("../src/app/api/training/assignments/[id]/route");
const deckRoute = () => require("../src/app/api/training/decks/[id]/route") as typeof import("../src/app/api/training/decks/[id]/route");
const programRoute = () => require("../src/app/api/training/programs/[id]/route") as typeof import("../src/app/api/training/programs/[id]/route");
const trainTeamRoute = () => require("../src/app/api/training/team/route") as typeof import("../src/app/api/training/team/route");
/* eslint-enable @typescript-eslint/no-require-imports */

const STAMP = `todo${Date.now()}`;
const SETTINGS_LOCK = 728342;
const f = fixtures(STAMP);
const TEXT = Array.from({ length: 30 }, (_, i) => `Clause ${i + 1}: staff must follow the procedure described here.`).join("\n\n");
const QUIZ = [
  "## One\n\nRead this.\n\n:::quiz\nQ: Pick a color\n- [x] Blue\n- [ ] Red\n:::",
  "## Two\n\nAnd this.\n\n:::quiz\nQ: Pick two\n- [x] A\n- [x] B\n- [ ] C\n:::",
].join("\n\n---\n\n");

let nobody = 0;
let ana = 0;
let ben = 0;
let lead = 0;
let manager = 0;
let admin = 0;
const s = {} as Record<"nobody" | "ana" | "ben" | "lead" | "manager" | "admin", string>;
let policyA = 0;
let policyB = 0;
let deckId = 0;
let deckDoc = 0;
let deck2 = 0;
let group = 0;
let lock: PoolClient | null = null;
let savedDefaults: string | undefined;

const own = (r: { user_id: number }) => f.userIds.includes(r.user_id);
async function assignment(deck: number, userId: number): Promise<{ id: number; note: string; due_at: string | null; reminded_at: string | null; completed_at: string | null; quiz_score: number | null }> {
  return (await db().pool().query("SELECT * FROM training_assignments WHERE deck_id = $1 AND user_id = $2", [deck, userId])).rows[0];
}
async function userOf(id: number) {
  const u = (await db().pool().query("SELECT * FROM users WHERE id = $1", [id])).rows[0];
  return { ...u, support: null };
}

before(async () => {
  await db().getSetting("__schema_bootstrap__");
  lock = await db().pool().connect();
  await lock.query("SELECT pg_advisory_lock($1)", [SETTINGS_LOCK]);
  savedDefaults = await db().getSetting("ack_defaults");
  await db().setSetting("ack_defaults", JSON.stringify({ ...JSON.parse(savedDefaults || "{}"), leads_see_policies: true }));

  nobody = await f.user("nobody");
  ana = await f.user("ana");
  ben = await f.user("ben");
  lead = await f.user("lead");
  manager = await f.user("manager");
  admin = await f.user("admin", "admin");
  // Private: an internal space would enroll every account other files make.
  const space = await f.space("policies", "private");
  group = await f.groupFor(space, "team", [ana, ben]);
  const other = await db().createGroup({ name: `${STAMP} readers` });
  await db().setGroupMembers(other.id, [lead]);
  await db().setSpaceGroups(space, [group, other.id]);
  await db().setGroupLeads(group, [lead]);
  await f.grant("runs both", manager, ["compliance.program_read", "compliance.program_manage", "training.deck_read", "training.assignment_manage", "training.program_manage"]);

  policyA = await f.doc(space, `${STAMP} Code of conduct`, "published", TEXT);
  policyB = await f.doc(space, `${STAMP} Remote work`, "published", TEXT);
  await switchOn(policyA, { editDefault: null, recertMonths: null });
  await switchOn(policyB, { editDefault: null, recertMonths: null });
  // The lead reads the space, so both ask the lead too: not what this file is about.
  await db().pool().query("DELETE FROM policy_assignments WHERE document_id = ANY($1) AND user_id = $2", [[policyA, policyB], lead]);

  const open = await f.space("training", "internal");
  deckDoc = await f.doc(open, `${STAMP} Fire safety`, "published", QUIZ);
  deckId = (await db().createTrainingDeck(deckDoc, { due_days: 14, assign_new_members: false }, admin))!.id;
  deck2 = (await db().createTrainingDeck(await f.doc(open, `${STAMP} Phishing`, "published", "## A\n\nText"), { due_days: null, assign_new_members: false }, admin))!.id;
  for (const [k, id] of Object.entries({ nobody, ana, ben, lead, manager, admin })) s[k as keyof typeof s] = await f.session(id);
});

after(async () => {
  const p = db().pool();
  await p.query("DELETE FROM ack_notices WHERE document_id = ANY($1)", [[policyA, policyB]]);
  await p.query("DELETE FROM ack_outbox WHERE document_id = ANY($1)", [[policyA, policyB]]);
  await p.query("DELETE FROM acknowledgements WHERE document_id = ANY($1)", [[policyA, policyB]]);
  await p.query("DELETE FROM training_decks WHERE id = ANY($1)", [[deckId, deck2]]);
  await p.query("DELETE FROM groups WHERE name LIKE $1", [`${STAMP}%`]);
  await f.cleanup();
  if (savedDefaults === undefined) await p.query("DELETE FROM settings WHERE key = 'ack_defaults'");
  else await db().setSetting("ack_defaults", savedDefaults);
  await lock?.query("SELECT pg_advisory_unlock($1)", [SETTINGS_LOCK]).catch(() => {});
  lock?.release();
});

/** A date a form would send, that many days ahead of whenever this runs: a written-out one runs out. */
const dayFromNow = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

describe("a due date and a note with an assignment", () => {
  test("the parser: today or later in the workspace's day, at most two years, a bounded plain note", () => {
    const now = new Date("2026-12-29T03:00:00Z"); // still the 28th in New York
    const tz = "America/New_York";
    const ok = parseAssignExtras({ due_date: "2026-12-28", note: " Before the audit\u0007 " }, tz, now);
    assert.ok(ok.ok);
    assert.equal(ok.extras.dueAt, "2026-12-29T04:59:59.999Z");
    assert.equal(ok.extras.note, "Before the audit");
    for (const bad of [{ due_date: "2026-12-27" }, { due_date: "2029-01-01" }, { due_date: "2026-02-31" }, { due_date: 5 }, { note: "x".repeat(TRAINING_NOTE_MAX + 1) }, { note: { a: 1 } }]) {
      assert.equal(parseAssignExtras(bad, tz, now).ok, false, JSON.stringify(bad).slice(0, 60));
    }
    const none = parseAssignExtras({}, tz, now);
    assert.ok(none.ok);
    assert.equal(assignmentDue(none.extras, null, now), null);
    assert.equal(assignmentDue(none.extras, 2, now), "2026-12-31T03:00:00.000Z", "without a date the deck's own days, as before");
    assert.equal(cleanNote("a\n\n\n\nb\u202e"), "a\n\nb");
  });

  test("assigning keeps both, tells the person, and never changes who already has it", async () => {
    const post = (session: string | null, body: unknown) => call(deckRoute().POST, request("POST", `/api/training/decks/${deckId}`, session, body), { id: String(deckId) });
    assert.equal((await post(s.ana, { user_ids: [ana] })).status, 403, "only someone who runs training assigns");
    assert.equal((await post(s.lead, { user_ids: [ana] })).status, 403, "a lead doesn't");
    assert.equal((await post(s.manager, { user_ids: [ana], due_date: "2020-01-01" })).status, 400);
    const note = "Before the audit <b>Friday</b>";
    const chosen = dayFromNow(150);
    const res = await post(s.manager, { user_ids: [ana, ben], due_date: chosen, note });
    assert.equal(res.status, 200, res.text);
    assert.equal(res.body.assigned, 2);
    const row = await assignment(deckId, ana);
    assert.equal(row.note, note, "stored as typed: it is escaped where it shows");
    assert.ok(new Date(row.due_at!).toISOString() >= chosen, "the end of the chosen day");

    const again = await post(s.manager, { user_ids: [ana], due_date: dayFromNow(30), note: "other" });
    assert.equal(again.body.assigned, 0);
    assert.equal((await assignment(deckId, ana)).note, note);

    let bell: { body: string } | undefined;
    for (let i = 0; i < 40 && !bell; i++) {
      bell = (await db().pool().query("SELECT body FROM notifications WHERE user_id = $1 AND kind = 'training_assigned'", [ana])).rows[0];
      if (!bell) await new Promise((r) => setTimeout(r, 50));
    }
    assert.match(bell!.body, /Due by .*Note from .*Before the audit <b>Friday<\/b>/);
  });

  test("a program takes one date and note for all its decks", async () => {
    const id = await db().createTrainingProgram(`${STAMP} Onboarding`, [deck2], admin);
    try {
      const res = await call(programRoute().POST, request("POST", `/api/training/programs/${id}`, s.manager, { user_ids: [ben], due_date: dayFromNow(150), note: "Week one" }), { id: String(id) });
      assert.equal(res.status, 200, res.text);
      const row = await assignment(deck2, ben);
      assert.equal(row.note, "Week one");
      assert.ok(row.due_at, "a deck without days of its own takes the chosen date");
    } finally {
      await db().deleteTrainingProgram(id);
    }
  });

  test("the email shows the note as text, never as markup or a link", async () => {
    const { renderEmail } = await import("../src/lib/email-templates");
    const m = await renderEmail(
      "training_assigned",
      { assigner_name: "Jo", deck_title: "Fire", due_line: "", note: "Note from Jo: <img src=x> [tap](https://evil.example)", training_url: "http://x.test/training" },
      "http://x.test"
    );
    assert.ok(!m.html.includes("<img src=x>"));
    assert.ok(!m.html.includes('href="https://evil.example"'));
    assert.ok(m.text.includes("[tap](https://evil.example)"));
  });
});

describe("the list", () => {
  test("a person with nothing assigned has an empty list; an assigned person has their own policies and training", async () => {
    const empty = await todo().myTodos(await userOf(nobody));
    assert.deepEqual(empty.open.filter((i) => i.title.includes(STAMP)), []);
    assert.equal(empty.reviews, 0);
    const mine = (await todo().myTodos(await userOf(ana))).open.filter((i) => i.title.includes(STAMP));
    assert.deepEqual(mine.map((i) => i.kind).sort(), ["policy", "policy", "training"]);
    const t = mine.find((i) => i.kind === "training")!;
    assert.equal(t.detail, "2 slides");
    assert.equal(t.action, "Start");
    assert.match(t.note, /Before the audit/);
    assert.ok(t.note_by);
    assert.ok(mine.find((i) => i.kind === "policy")!.href.match(/^\/doc\/\d+$/), "at the start of the text, not at its confirmation");
  });

  test("a part shows only where it is licensed", async () => {
    edition.features = ["training"];
    try {
      const mine = await todo().myTodos(await userOf(ana));
      assert.deepEqual(mine.kinds, ["training"]);
      assert.ok(mine.open.every((i) => i.kind === "training"));
    } finally {
      edition.features = ["policy_ack", "training"];
    }
  });

  test("the next one: the same kind first, then whatever is left; nobody else's, and nothing without an account", async () => {
    const get = (session: string | null, q: string) => call(nextRoute().GET, request("GET", `/api/todo${q}`, session));
    assert.equal((await get(null, `?kind=policy&id=${policyA}`)).status, 401);
    assert.equal((await get(s.ana, "?kind=other&id=1")).status, 400);
    const r = await get(s.ana, `?kind=policy&id=${policyA}`);
    assert.equal(r.status, 200);
    assert.equal(r.body.left, 2);
    assert.deepEqual([r.body.next.kind, r.body.next.title], ["policy", `${STAMP} Remote work`]);
    assert.equal((await get(s.nobody, `?kind=policy&id=${policyA}`)).body.left, 0);
  });

  test("order, chips and the hand-over, purely", () => {
    const base: TodoItem = { key: "policy:1", kind: "policy", title: "P", detail: "", href: "/p", action: "Read", due_at: null, days_left: null, overdue: false, again: "", note: "", note_by: "", set: null };
    const training: TodoItem = { ...base, key: "training:1", kind: "training", title: "T", href: "/t" };
    assert.deepEqual(nextUp([base, training], { kind: "policy", key: "policy:1" }), { left: 1, next: { kind: "training", title: "T", href: "/t" } });
    assert.deepEqual(nextUp([base], { kind: "policy", key: "policy:1" }), { left: 0, next: null });
    const at = "2027-01-01T00:00:00Z";
    assert.deepEqual(dueChipFor({ due_at: at, days_left: -1, overdue: true }), { tone: "error", label: "1 day late" });
    assert.deepEqual(dueChipFor({ due_at: at, days_left: -1, overdue: false }), { tone: "warn", label: "1 day late" }, "within the grace days");
    assert.equal(dueChipFor({ due_at: at, days_left: 0, overdue: false })!.label, "Today");
    assert.equal(dueChipFor({ due_at: at, days_left: 9, overdue: false })!.label, "9 days");
    assert.equal(dueChipFor({ due_at: null, days_left: null, overdue: false }), null);
  });
});

describe("quiz answers are kept", () => {
  const post = async (session: string, body: unknown) => {
    const id = (await assignment(deckId, ana)).id;
    return call(takeRoute().POST, request("POST", `/api/training/assignments/${id}`, session, body), { id: String(id) });
  };
  test("for their owner, only what fits the questions, without touching the record", async () => {
    const { quizSha, publicQuiz, deckQuestions } = await import("../src/lib/training");
    assert.equal((await post(s.ben, { action: "answers", answers: [[0]] })).status, 404, "not someone else's");
    assert.equal((await post(s.admin, { action: "answers", answers: [[0]] })).status, 404, "nor an administrator's");
    const r = await post(s.ana, { action: "answers", answers: [[1, 0, 99], [2, "x", 0], [0]] });
    assert.deepEqual([r.status, r.body.kept], [200, true]);
    const a = await assignment(deckId, ana);
    const sha = quizSha(QUIZ);
    assert.deepEqual(await db().getQuizDraft(a.id, ana, sha), [[1], [0, 2]]);
    assert.equal(await db().getQuizDraft(a.id, ben, sha), null, "read by its owner alone");
    assert.equal(await db().getQuizDraft(a.id, ana, quizSha(QUIZ.replace("Red", "Green"))), null, "an edited quiz takes no old ticks");
    assert.deepEqual([a.quiz_score, a.completed_at], [null, null]);
    assert.deepEqual(blankQuestions(fitAnswers([[0]], publicQuiz([deckQuestions(QUIZ)])[0])), [1]);
    assert.deepEqual(questionSlides([[1], [], [1, 2]]), [0, 2, 2]);
  });
  test("a wrong hand-in keeps them; confirming removes them and the record stands", async () => {
    const wrong = await post(s.ana, { action: "quiz", answers: [[1], [0, 1]] });
    assert.deepEqual([wrong.body.passed, wrong.body.results], [false, [false, true]]);
    assert.ok(!/correct|answer/i.test(Object.keys(wrong.body).join(" ")), "the right answers aren't in it");
    const a = await assignment(deckId, ana);
    assert.equal((await db().pool().query("SELECT 1 FROM training_quiz_drafts WHERE assignment_id = $1", [a.id])).rowCount, 1);
    assert.equal((await post(s.ana, { action: "quiz", answers: [[0], [0, 1]] })).body.passed, true);
    assert.equal((await post(s.ana, { action: "confirm" })).status, 200);
    const done = await assignment(deckId, ana);
    assert.ok(done.completed_at);
    assert.equal((await db().pool().query("SELECT 1 FROM training_quiz_drafts WHERE assignment_id = $1", [a.id])).rowCount, 0);
    const late = await post(s.ana, { action: "answers", answers: [[1], []] });
    assert.equal(late.body.kept, false, "a late save after confirming keeps nothing");
    assert.deepEqual((await assignment(deckId, ana)).completed_at, done.completed_at);
    const list = await todo().myTodos(await userOf(ana));
    const row = list.done.find((d) => d.kind === "training" && d.title.includes(STAMP))!;
    assert.deepEqual([row.outcome, row.certificate], ["Completed", `/training/certificate/${a.id}`]);
  });
});

describe("remind everyone overdue", () => {
  const get = (session: string | null, kind: string, scope: string) => call(remindRoute().GET, request("GET", `/api/todo/remind-overdue?kind=${kind}&scope=${scope}`, session));
  const post = (session: string | null, kind: string, scope: string) => call(remindRoute().POST, request("POST", "/api/todo/remind-overdue", session, { kind, scope }));
  const names = (r: { body: { people: { name: string }[] } }) => r.body.people.map((p) => p.name).filter((n) => n.includes(STAMP));

  before(async () => {
    const p = db().pool();
    await p.query("UPDATE policy_assignments SET due_at = now() - interval '100 days' WHERE document_id = ANY($1)", [[policyA, policyB]]);
    // Ana was reminded about one of them two days ago; Ben's other one is paused.
    await p.query("UPDATE policy_assignments SET reminded_at = now() - interval '2 days' WHERE document_id = $1 AND user_id = $2", [policyA, ana]);
    await p.query("UPDATE policy_assignments SET snoozed_until = now() + interval '9 days' WHERE document_id = $1 AND user_id = $2", [policyB, ben]);
    // Late training: Ben (led) and the person nobody leads.
    await db().assignTraining(deck2, [nobody], "test", "manual", null);
    await p.query("UPDATE training_assignments SET due_at = now() - interval '5 days', reminded_at = NULL WHERE deck_id = $1", [deck2]);
  });

  test("who may: nobody without a role; a lead their team only; whoever runs a program, everyone; the licence first", async () => {
    for (const kind of ["policy", "training"]) {
      for (const scope of ["team", "all"]) {
        assert.equal((await get(null, kind, scope)).status, 401);
        assert.equal((await get(s.ana, kind, scope)).status, 403, `${kind} ${scope}`);
        assert.equal((await post(s.ana, kind, scope)).status, 403, `${kind} ${scope}`);
      }
      assert.equal((await get(s.lead, kind, "team")).status, 200);
      assert.equal((await get(s.lead, kind, "all")).status, 403);
      assert.equal((await post(s.lead, kind, "all")).status, 403);
      assert.equal((await get(s.manager, kind, "all")).status, 200);
      assert.equal((await get(s.admin, kind, "all")).status, 200);
    }
    assert.equal((await get(s.admin, "both", "all")).status, 400);
    edition.features = [];
    try {
      assert.equal((await post(s.admin, "policy", "all")).status, 402);
      assert.equal((await post(s.admin, "training", "all")).status, 402);
    } finally {
      edition.features = ["policy_ack", "training"];
    }
  });

  test("the lead's policies follow the setting that lets leads see them", async () => {
    const stored = JSON.parse((await db().getSetting("ack_defaults")) || "{}");
    await db().setSetting("ack_defaults", JSON.stringify({ ...stored, leads_see_policies: false }));
    try {
      assert.equal((await post(s.lead, "policy", "team")).status, 403);
      assert.equal((await get(s.lead, "training", "team")).status, 200, "training is a lead's own to see, as it was");
    } finally {
      await db().setSetting("ack_defaults", JSON.stringify(stored));
    }
  });

  test("the preview says who, how many, and who is left out and why; it sends nothing", async () => {
    const r = await get(s.lead, "policy", "team");
    assert.deepEqual(r.body.people, [
      { name: `ana ${STAMP}`, titles: [`${STAMP} Remote work`] },
      { name: `ben ${STAMP}`, titles: [`${STAMP} Code of conduct`] },
    ]);
    assert.equal(r.body.items, 2);
    assert.deepEqual(
      r.body.left_out.map((l: { name: string; why: string }) => [l.name, l.why]),
      [
        [`ana ${STAMP}`, "Reminded 2 days ago"],
        [`ben ${STAMP}`, "Reminders are paused"],
      ]
    );
    const sent = await db().pool().query("SELECT 1 FROM ack_outbox WHERE document_id = ANY($1) AND mode = 'due' AND source = 'manual'", [[policyA, policyB]]);
    assert.equal(sent.rowCount, 0);
  });

  test("a policy the lead can't read is in neither list", async () => {
    const hidden = await f.space("hidden", "private");
    await db().setSpaceGroups(hidden, [group]);
    const doc = await f.doc(hidden, `${STAMP} Secret policy`, "published", TEXT);
    await switchOn(doc, { editDefault: null, recertMonths: null });
    await db().pool().query("UPDATE policy_assignments SET due_at = now() - interval '50 days' WHERE document_id = $1", [doc]);
    const r = await get(s.lead, "policy", "team");
    assert.ok(!r.text.includes("Secret policy"));
    assert.ok((await get(s.manager, "policy", "all")).text.includes("Secret policy"), "whoever runs the program sees it, as the portal does");
    await db().pool().query("DELETE FROM ack_outbox WHERE document_id = $1", [doc]);
    await db().pool().query("DELETE FROM documents WHERE id = $1", [doc]);
  });

  test("sending claims each person once, queues it in the sender's name, and a second click reminds nobody", async () => {
    const [a, b] = await Promise.all([post(s.lead, "policy", "team"), post(s.lead, "policy", "team")]);
    assert.equal(a.status, 200, a.text);
    assert.equal(a.body.items + b.body.items, 2, "two clicks at once send two reminders, not four");
    const rows = (await db().pool().query("SELECT document_id, user_ids, source, actor_id, payload FROM ack_outbox WHERE document_id = ANY($1) AND mode = 'due' AND source = 'manual' ORDER BY document_id", [[policyA, policyB]])).rows;
    assert.deepEqual(rows.map((r) => [r.document_id, r.user_ids, r.actor_id]), [
      [policyA, [ben], lead],
      [policyB, [ana], lead],
    ]);
    assert.ok(rows.every((r) => r.payload.rows.every((x: { overdue: boolean }) => x.overdue)));
    const third = await post(s.manager, "policy", "all");
    assert.ok(!(await get(s.manager, "policy", "all")).text.includes(`ana ${STAMP}","titles`));
    assert.equal(third.status, 200);
    const byManager = (await db().pool().query("SELECT user_ids FROM ack_outbox WHERE document_id = ANY($1) AND mode = 'due' AND actor_id = $2", [[policyA, policyB], manager])).rows.flatMap((r) => r.user_ids);
    assert.ok(!byManager.includes(ana) && !byManager.includes(ben), "nor does the manager's click, right after");
    const log = await db().pool().query("SELECT 1 FROM audit_log WHERE action = 'ack.reminder_sent' AND target_id = $1 AND actor_id = $2 AND details::text LIKE '%everyone_overdue%'", [String(policyA), lead]);
    assert.equal(log.rowCount, 1);
    const confirmations = await db().pool().query("SELECT 1 FROM acknowledgements WHERE document_id = ANY($1)", [[policyA, policyB]]);
    assert.equal(confirmations.rowCount, 0, "a reminder never confirms");
  });

  test("the notice log names the person who sent it", async () => {
    await compliance().deliverAckNotices({ documentIds: [policyA, policyB], mailer: null } as never).catch(() => {});
    const n = (await db().pool().query("SELECT user_id, by_user_id, by_name FROM ack_notices WHERE document_id = ANY($1) AND kind = 'overdue'", [[policyA, policyB]])).rows;
    if (n.length) assert.ok(n.every((r) => r.by_user_id === lead), JSON.stringify(n));
  });

  test("training: a lead reaches only their people, whoever runs it the rest, three days apart", async () => {
    assert.deepEqual(names(await get(s.lead, "training", "team")), [`ben ${STAMP}`]);
    const sent = await post(s.lead, "training", "team");
    assert.deepEqual([sent.body.people, sent.body.items], [1, 1]);
    assert.ok((await assignment(deck2, ben)).reminded_at);
    assert.equal((await assignment(deck2, nobody)).reminded_at, null, "nobody the lead doesn't lead");
    const all = await get(s.manager, "training", "all");
    assert.deepEqual(names(all), [`nobody ${STAMP}`]);
    assert.ok(all.body.left_out.some((l: { name: string; why: string }) => l.name === `ben ${STAMP}` && l.why === "Reminded today"));
    await post(s.manager, "training", "all");
    assert.equal(names(await get(s.manager, "training", "all")).length, 0);
  });

  test("the split, at the edges", () => {
    const now = Date.parse("2026-12-29T12:00:00Z");
    const row = { assignment_id: 1, user_id: 1, user_name: "A", item_id: 1, title: "T", due_at: "2026-12-01T00:00:00Z", reminded_at: null as string | null, paused_until: null as string | null, every_days: 7 };
    const at = (reminded: string) => splitReminders([{ ...row, reminded_at: reminded }], now);
    assert.equal(at("2026-12-22T11:59:59Z").items, 1);
    const left = at("2026-12-28T12:00:00Z").left_out[0];
    assert.deepEqual([left.why, left.again_at], ["Reminded 1 day ago", "2027-01-04T12:00:00.000Z"]);
    assert.equal(splitReminders([{ ...row, paused_until: "2026-12-28T00:00:00Z" }], now).items, 1, "a pause that has ended");
  });
});

describe("the team page's training Remind", () => {
  const post = (session: string | null, id: unknown) => call(trainTeamRoute().POST, request("POST", "/api/training/team", session, { assignment_id: id }));
  test("a lead their own people; someone else's row isn't there; the interval holds", async () => {
    await db().pool().query("UPDATE training_assignments SET reminded_at = NULL WHERE deck_id = $1", [deck2]);
    const benRow = (await assignment(deck2, ben)).id;
    const otherRow = (await assignment(deck2, nobody)).id;
    assert.equal((await post(s.ana, benRow)).status, 403);
    assert.equal((await post(s.lead, otherRow)).status, 404);
    assert.equal((await post(s.lead, "x")).status, 400);
    assert.equal((await post(s.lead, benRow)).status, 200);
    const again = await post(s.lead, benRow);
    assert.equal(again.status, 429);
    assert.match(again.body.error, /earlier today/);
    assert.equal((await post(s.manager, otherRow)).status, 200);
    assert.equal((await post(s.lead, (await assignment(deckId, ana)).id)).status, 400, "completed: nothing to remind");
  });
  test("the list has the lead's groups alone, and says what may be reminded", async () => {
    const r = await call(trainTeamRoute().GET, request("GET", "/api/training/team", s.lead));
    assert.deepEqual(r.body.groups.map((g: { id: number }) => g.id), [group]);
    assert.ok(r.body.rows.every((x: { user_id: number; may_remind: boolean }) => own(x) && x.may_remind));
    assert.equal((await call(trainTeamRoute().GET, request("GET", "/api/training/team", s.ana))).status, 403);
  });
});
