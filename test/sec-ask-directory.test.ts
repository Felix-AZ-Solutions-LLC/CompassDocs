// Ask sees the directory the way its asker does (security review, input F5).
//
// The people Ask finds went to the model and into the answer's people cards
// with every column, whatever Directory → Fields said. They are now redacted
// by lib/directory-viewer for the asker's role: an email, phone or mobile
// column set to "admins only" reaches neither the prompt nor the answer for
// anyone else, and a Slack or Teams asker (nobody signed in) is a non-admin.
//
// The model is the fake Anthropic server of test/support (this process
// only), which records what it was sent. The workspace setting
// directory_column_visibility is written under the advisory lock the other
// suites that touch it hold (728461), and restored.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/sec-ask-directory.test.ts

import { call, fixtures, request } from "./support/route-harness";
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import type { PoolClient } from "pg";
import { startFakeAnthropic, type FakeAnthropic } from "./support/fake-anthropic";

/* eslint-disable @typescript-eslint/no-require-imports */
const db = () => require("../src/lib/db") as typeof import("../src/lib/db");
const directory = () => require("../src/lib/directory") as typeof import("../src/lib/directory");
const ai = () => require("../src/lib/ai") as typeof import("../src/lib/ai");
const aiConfig = () => require("../src/lib/ai-config") as typeof import("../src/lib/ai-config");
const access = () => require("../src/lib/access") as typeof import("../src/lib/access");
const chatAsk = () => require("../src/lib/chat-ask") as typeof import("../src/lib/chat-ask");
const { FIND_ANONYMOUS } = require("../src/lib/handbook-visibility") as typeof import("../src/lib/handbook-visibility");
/* eslint-enable @typescript-eslint/no-require-imports */

const STAMP = `secask${Date.now()}`;
const NAME = `Zq${STAMP}`; // the one word the question carries
const EMAIL = `${STAMP}.private@example.test`;
const PHONE = "+1 555 0100 4471";
const MOBILE = "+1 555 0199 8823";
const COLUMNS_LOCK = 728461; // directory_column_visibility (test/helpdesk-contact-cards)
const fx = fixtures(STAMP);

let fake: FakeAnthropic;
let lock: PoolClient;
let saved: string | undefined;
let personId = 0;
let viewer = 0;
let viewerSession = "";

/** Everything the model was sent on the last request, as one string. */
const lastPrompt = () => JSON.stringify(fake.requests[fake.requests.length - 1]?.body ?? null);

describe("Ask and the directory's field visibility", () => {
  before(async () => {
    await db().getSetting("__schema_bootstrap__");
    fake = await startFakeAnthropic();
    fake.respond(() => ({ content: [{ type: "text", text: "See the directory. [Directory]" }] }));
    process.env.COMPASSDOCS_ANTHROPIC_BASE_URL = fake.url;
    aiConfig().setAiConfigForTests({ key: "sk-ant-fake-test", model: "claude-opus-5-5", provider: "anthropic" });

    lock = await db().pool().connect();
    await lock.query("SELECT pg_advisory_lock($1)", [COLUMNS_LOCK]);
    saved = await db().getSetting("directory_column_visibility");
    await db().setSetting("directory_column_visibility", JSON.stringify({ email: "admins", phone: "admins", mobile: "admins" }));

    personId = (await directory().createPerson({ name: `Pat ${NAME}`, title: "Payroll lead", department: "Finance", email: EMAIL, phone: PHONE, mobile: MOBILE, office: "Leeds" })).id;
    viewer = await fx.user("viewer", "viewer");
    viewerSession = await fx.session(viewer);
  });

  after(async () => {
    if (saved === undefined) await db().pool().query("DELETE FROM settings WHERE key = 'directory_column_visibility'");
    else await db().setSetting("directory_column_visibility", saved);
    await lock.query("SELECT pg_advisory_unlock($1)", [COLUMNS_LOCK]).catch(() => {});
    lock.release();
    aiConfig().setAiConfigForTests(null);
    delete process.env.COMPASSDOCS_ANTHROPIC_BASE_URL;
    await fake.close();
    if (personId) await db().pool().query("DELETE FROM directory_people WHERE id = $1", [personId]);
    await db().pool().query("DELETE FROM search_log WHERE user_id = ANY($1::int[])", [fx.userIds]).catch(() => {});
    await fx.cleanup();
    await db().pool().end();
  });

  const ask = async (who: Parameters<ReturnType<typeof ai>["answerQuestion"]>[4]) => {
    const scope = await access().spaceScopeFor({ id: viewer, role: "viewer" } as never);
    return ai().answerQuestion(`who is ${NAME}?`, false, scope, FIND_ANONYMOUS, who);
  };

  // 1.39.3: "time off" listed the Office Manager and everyone part-time beside the answer.
  test("people are found by whole words, and by title only when someone is asked for", async () => {
    const add = async (name: string, title: string, department: string) => (await directory().createPerson({ name: `${name} ${STAMP}`, title, department, email: "", phone: "", mobile: "", office: "" })).id;
    const ids = { office: await add("Ola", `Office Manager ${STAMP}off`, "Workplace"), book: await add("Bo", "Bookkeeper", `Accounting${STAMP}`), it: await add("Ira", "IT lead", "IT") };
    try {
      const found = async (q: string) => (await directory().searchPeopleForAnswer(q, 10)).map((p) => p.id);
      assert.equal((await found("how do I book time off?")).some((id) => Object.values(ids).includes(id)), false, "nobody is asked for");
      assert.equal((await found("time off")).includes(ids.office), false, "not inside a word, nor the start of Office");
      assert.ok((await found(`who works in accounting${STAMP}?`)).includes(ids.book));
      assert.ok((await found("who handles accounts?")).includes(ids.book), "the start of a longer word");
      assert.ok((await found("who are the bookkeepers?")).includes(ids.book), "a plural finds the one");
      assert.ok((await found(`What does Bo ${STAMP} do?`)).includes(ids.book), "a name always counts");
      assert.ok((await found("who is the head of IT?")).includes(ids.it), "a short department, as a word of its own");
      assert.deepEqual(await found("who wrote C++ (v2.*)?").then((l) => l.filter((id) => Object.values(ids).includes(id))), [], "signs are letters, not a pattern");
    } finally {
      await db().pool().query("DELETE FROM directory_people WHERE id = ANY($1::int[])", [Object.values(ids)]);
    }
  });

  test("a non-admin asker: the model and the answer get the person without the admin-only columns", async () => {
    const res = await ask({ userId: viewer, feature: "ask", role: "viewer" });
    assert.equal(res.mode, "ai");
    const p = res.people.find((x) => x.id === personId);
    assert.ok(p, "the person is found by name");
    assert.equal(p!.email, "");
    assert.equal(p!.phone, "");
    assert.equal(p!.title, "Payroll lead", "name, title, department and office are for everyone");
    assert.equal(p!.office, "Leeds");
    const prompt = lastPrompt();
    assert.ok(prompt.includes(`Pat ${NAME}`), "the model was told about the person");
    for (const secret of [EMAIL, PHONE, MOBILE]) assert.ok(!prompt.includes(secret), `the prompt does not carry ${secret}`);
  });

  test("an administrator asks: every column, as on the directory page", async () => {
    const res = await ask({ feature: "ask", role: "admin" });
    const p = res.people.find((x) => x.id === personId)!;
    assert.equal(p.email, EMAIL);
    assert.equal(p.phone, PHONE);
    assert.ok(lastPrompt().includes(EMAIL));
  });

  test("an editor is not a directory admin", async () => {
    const res = await ask({ feature: "ask", role: "editor" });
    assert.equal(res.people.find((x) => x.id === personId)!.email, "");
    assert.ok(!lastPrompt().includes(EMAIL));
  });

  test("no role given (Slack, Teams): a non-admin", async () => {
    const res = await ask({});
    assert.equal(res.people.find((x) => x.id === personId)!.email, "");
    assert.ok(!lastPrompt().includes(EMAIL) && !lastPrompt().includes(MOBILE));
    // chatAnswer is the Slack/Teams entry point: it names no role.
    const chat = await chatAsk().chatAnswer(`who is ${NAME}?`);
    const p = chat.people.find((x) => x.id === personId);
    if (p) assert.equal(p.email + p.phone, "");
    assert.ok(!lastPrompt().includes(EMAIL) && !lastPrompt().includes(PHONE) && !lastPrompt().includes(MOBILE));
  });

  test("/api/ai-search passes the signed-in asker's role", async () => {
    const { POST } = require("../src/app/api/ai-search/route") as typeof import("../src/app/api/ai-search/route"); // eslint-disable-line @typescript-eslint/no-require-imports
    const res = await call(POST, request("POST", "/api/ai-search", viewerSession, { question: `who is ${NAME}?` }));
    assert.equal(res.status, 200);
    const p = res.body.people.find((x: { id: number }) => x.id === personId);
    assert.ok(p);
    assert.equal(p.email, "");
    assert.equal(p.phone, "");
    assert.ok(!res.text.includes(EMAIL) && !res.text.includes(MOBILE));
    assert.ok(!lastPrompt().includes(EMAIL));
  });

  test("a column for everyone still reaches everyone", async () => {
    await db().setSetting("directory_column_visibility", JSON.stringify({ mobile: "admins" }));
    const res = await ask({ feature: "ask", role: "viewer" });
    const p = res.people.find((x) => x.id === personId)!;
    assert.equal(p.email, EMAIL);
    assert.equal(p.phone, PHONE, "the desk phone, never the admin-only mobile");
    assert.ok(lastPrompt().includes(EMAIL) && !lastPrompt().includes(MOBILE));
  });
});
