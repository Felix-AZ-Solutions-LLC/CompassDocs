// A training quiz never loses a pass. The latest attempt used to win, so
// opening a passed deck again and pressing Resubmit with nothing ticked (the
// answers are not shown after a reload) replaced the pass with 0 and closed
// the confirmation. Now an entirely blank submission is refused, a passing
// result is only replaced by one at least as good, and a new cycle
// (recertification, Reopen) still starts clean.
//
// The route is called directly (next/headers and lib/ee are stubs, as in
// test/training-signature.test.ts).
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/training-quiz-score.test.ts

import { edition } from "./support/ee-stub";
import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";
import path from "node:path";
import { fixtureQuery } from "./support/retry";

let currentRequest: Request | null = null;
const HEADERS_STUB = path.join(__dirname, "stubs", "next-headers.training-quiz-score.virtual.js");
{
  const jar = () => {
    const m = /(?:^|;\s*)compass_session=([^;]+)/.exec(currentRequest?.headers.get("cookie") ?? "");
    return new Map(m ? [["compass_session", m[1]]] : []);
  };
  const headers = new Module(HEADERS_STUB);
  headers.filename = HEADERS_STUB;
  headers.loaded = true;
  headers.exports = {
    headers: async () => new Headers(currentRequest?.headers ?? {}),
    cookies: async () => ({
      get: (name: string) => (jar().has(name) ? { name, value: jar().get(name) } : undefined),
      getAll: () => [...jar()].map(([name, value]) => ({ name, value })),
      has: (name: string) => jar().has(name),
    }),
    draftMode: async () => ({ isEnabled: false }),
  };
  require.cache[HEADERS_STUB] = headers;
  const loader = Module as unknown as { _resolveFilename: (request: string, ...rest: unknown[]) => string };
  const resolveFilename = loader._resolveFilename;
  loader._resolveFilename = function (request: string, ...rest: unknown[]) {
    return request === "next/headers" ? HEADERS_STUB : resolveFilename.call(this, request, ...rest);
  };
}
edition.features = ["training"];

type Db = typeof import("../src/lib/db");
let db: Db;

const STAMP = `trainquiz-${Date.now()}`;
const question = (n: number) => `:::quiz\nQ: Question ${n}?\n- [ ] No\n- [x] Yes\n:::`;
const DECK = `# One\n\nRead this.\n\n${[1, 2, 3, 4, 5].map(question).join("\n\n")}`;
/** `right` right answers, then `wrong` wrong ones, then blanks: five in all. */
const answers = (right: number, wrong = 5 - right) =>
  Array.from({ length: 5 }, (_, i) => (i < right ? [1] : i < right + wrong ? [0] : []));

let spaceId = 0;
let userId = 0;
let session = "";
let docId = 0;
let deckId = 0;
let assignmentId = 0;

async function post(body: unknown): Promise<{ status: number; body: any }> {
  const { POST } = await import("../src/app/api/training/assignments/[id]/route");
  currentRequest = new Request(`http://localhost/api/training/assignments/${assignmentId}`, {
    method: "POST",
    headers: { cookie: `compass_session=${session}`, "content-type": "application/json", "x-forwarded-for": "203.0.113.52" },
    body: JSON.stringify(body),
  });
  try {
    const res = await POST(currentRequest, { params: Promise.resolve({ id: String(assignmentId) }) });
    return { status: res.status, body: await res.json() };
  } finally {
    currentRequest = null;
  }
}
const quiz = (a: unknown) => post({ action: "quiz", answers: a });
const stored = async () =>
  (await db.pool().query("SELECT quiz_score AS score, quiz_total AS total, quiz_answers AS answers, completed_at FROM training_assignments WHERE id = $1", [assignmentId])).rows[0];

before(async () => {
  db = await import("../src/lib/db");
  const { newToken } = await import("../src/lib/password");
  await db.getSetting("__schema_bootstrap__");
  spaceId = (await fixtureQuery("INSERT INTO spaces (name, slug, icon, description, visibility) VALUES ($1, $1, '🎓', '', 'internal') RETURNING id", [STAMP])).rows[0].id;
  userId = (await fixtureQuery("INSERT INTO users (username, name, email, role, status) VALUES ($1, 'Quiz Trainee', $2, 'viewer', 'active') RETURNING id", [STAMP, `${STAMP}@example.test`])).rows[0].id;
  session = newToken();
  await db.createSession(session, userId, new Date(Date.now() + 3_600_000).toISOString());
  docId = (await db.createDocument({ space_id: spaceId, title: `${STAMP} deck`, type: "knowledge", status: "published", content: DECK, summary: "", tags: [], author: "test" })).id;
  deckId = (await db.createTrainingDeck(docId, { due_days: null, assign_new_members: false }, userId))!.id;
  await db.pool().query("UPDATE training_decks SET pass_pct = 80 WHERE id = $1", [deckId]);
  await db.assignTraining(deckId, [userId], "test", "manual", null);
  assignmentId = (await db.pool().query("SELECT id FROM training_assignments WHERE deck_id = $1", [deckId])).rows[0].id;
});

after(async () => {
  const p = db.pool();
  await p.query("DELETE FROM audit_log WHERE actor_id = $1", [userId]);
  await p.query("DELETE FROM training_completion_history WHERE deck_id = $1", [deckId]);
  await p.query("DELETE FROM training_assignments WHERE deck_id = $1", [deckId]);
  await p.query("DELETE FROM training_decks WHERE id = $1", [deckId]);
  await fixtureQuery("DELETE FROM documents WHERE space_id = $1", [spaceId]);
  await fixtureQuery("DELETE FROM users WHERE id = $1", [userId]);
  await p.query("DELETE FROM spaces WHERE id = $1", [spaceId]);
});

describe("POST /api/training/assignments/[id] { action: 'quiz' }", () => {
  test("a submission with no answers at all is refused and records nothing", async () => {
    for (const blank of [answers(0, 0), [], undefined, [[], ["x"]]]) {
      const r = await quiz(blank);
      assert.equal(r.status, 400, JSON.stringify(blank));
      assert.match(r.body.error, /haven't answered any questions/);
    }
    assert.equal((await stored()).score, null);
  });

  test("before a pass the latest attempt counts, better or worse; one blank among answers is fine", async () => {
    assert.equal((await quiz(answers(3))).body.passed, false);
    assert.equal((await stored()).score, 3);
    assert.equal((await quiz(answers(1, 3))).status, 200);
    assert.equal((await stored()).score, 1);
  });

  test("a pass is kept through a blank and a worse attempt, the reply says so, and a better one replaces it", async () => {
    const pass = await quiz(answers(4));
    assert.equal(pass.body.passed, true);
    assert.equal(pass.body.kept, undefined);
    assert.equal((await quiz(answers(0, 0))).status, 400);
    assert.equal((await stored()).score, 4);

    const worse = await quiz(answers(1));
    assert.equal(worse.status, 200);
    assert.deepEqual([worse.body.score, worse.body.passed, worse.body.kept], [4, true, { score: 1, total: 5 }], "the pass still stands; this attempt is named beside it");
    assert.deepEqual([(await stored()).score, (await stored()).answers], [4, [true, true, true, true, false]]);

    assert.equal((await quiz(answers(5))).body.score, 5);
    assert.equal((await stored()).score, 5);
    assert.equal((await quiz(answers(4))).body.score, 5, "a lower pass doesn't replace a higher one");
  });

  test("a pass that no longer passes is not protected: the bar went up, or the quiz has another length", async () => {
    await db.pool().query("UPDATE training_assignments SET quiz_score = 4 WHERE id = $1", [assignmentId]);
    await db.pool().query("UPDATE training_decks SET pass_pct = 100 WHERE id = $1", [deckId]);
    await quiz(answers(2));
    assert.equal((await stored()).score, 2);
    await db.pool().query("UPDATE training_decks SET pass_pct = 80 WHERE id = $1", [deckId]);
    await db.pool().query("UPDATE training_assignments SET quiz_score = 3, quiz_total = 3 WHERE id = $1", [assignmentId]);
    await quiz(answers(2));
    assert.deepEqual([(await stored()).score, (await stored()).total], [2, 5]);
  });

  test("a new cycle starts clean: the old pass is not carried into it", async () => {
    await quiz(answers(5));
    assert.equal((await post({ action: "confirm" })).status, 200);
    assert.ok((await stored()).completed_at);
    assert.equal((await db.reopenCompletedForDeck(deckId)).length, 1);
    assert.equal((await stored()).score, null);
    const r = await quiz(answers(1));
    assert.deepEqual([r.body.score, r.body.passed, r.body.kept], [1, false, undefined]);
    assert.equal((await stored()).score, 1);
    assert.equal((await post({ action: "confirm" })).status, 409);
  });
});
