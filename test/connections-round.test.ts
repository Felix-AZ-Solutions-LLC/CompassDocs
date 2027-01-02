// The connections no other test follows from connecting to disconnecting
// (RELEASE-TESTING.md 10.3): Ask from Slack and from Teams, the Google
// Workspace directory, and Google Chat. For each: connected on its page, its
// secret kept sealed and never shown again, used, disconnected (nothing
// answers, the secret is gone from the database, what it brought stays), and
// connected again. Slack, Google and Teams are stand-ins in this process.
//
// The desk's own Slack and Teams apps are in helpdesk-chat, Snipe-IT in
// helpdesk-assets, Intune in helpdesk-intune and helpdesk-intune-own,
// Microsoft 365 mail in helpdesk-m365-mail and workspace-mail-m365. Reading
// Google's directory itself, and signing in with Microsoft, Google or SAML,
// is code of the licensed edition and tested with it.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/connections-round.test.ts

import { edition } from "./support/ee-stub";
import { call, fixtures, request } from "./support/route-harness";
import { until } from "./support/help-harness";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";

/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
const db = () => require("../src/lib/db") as typeof import("../src/lib/db");
const route = (p: string): any => require(`../src/app/api/${p}/route`);
/* eslint-enable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */

const STAMP = `conn${Date.now()}`;
const fx = fixtures(STAMP);
const WORD = `zebrafish${Date.now()}`;
let admin = "";
let adminId = 0;
let open = 0;
let hiddenDoc = 0;
let openDoc = 0;

const as = (method: string, path: string, body?: unknown, params: Record<string, string> = {}) =>
  call(route(path)[method], request(method, `/api/${path.replace(/\[(\w+)\]/g, (_, k) => params[k])}`, admin, body), params);
/** A setting as the database keeps it. */
const stored = async (key: string) => (await db().pool().query("SELECT value FROM settings WHERE key = $1", [key])).rows[0]?.value as string | undefined;
async function connection(key: string) {
  const { connectionsView } = await import("../src/lib/connections");
  const v = await connectionsView((await db().getUserById(adminId)) as never);
  return [...v.microsoft, ...v.google].find((c) => c.key === key)!;
}

/** What was posted to Slack's own address. */
const slackGot: { url: string; body: { response_type: string; text: string } }[] = [];
const realFetch = globalThis.fetch;

before(async () => {
  edition.features = [];
  await db().getSetting("__schema_bootstrap__");
  adminId = await fx.user("admin", "admin");
  admin = await fx.session(adminId);
  open = await fx.space("Open", "internal");
  const hidden = await fx.space("Hidden", "private");
  openDoc = await fx.doc(open, `The ${WORD} tank`, "published", `Feed the ${WORD} twice a day.`);
  hiddenDoc = await fx.doc(hidden, `Secret ${WORD} plans`, "published", `The ${WORD} moves in May.`);
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    assert.match(String(url), /^https:\/\/hooks\.slack\.com\//, "nothing else is called");
    slackGot.push({ url: String(url), body: JSON.parse(String(init?.body)) });
    return new Response("ok");
  }) as typeof fetch;
});
after(async () => {
  globalThis.fetch = realFetch;
  const q = (sql: string, args: unknown[] = []) => db().pool().query(sql, args);
  await q("DELETE FROM settings WHERE key LIKE 'chat_slack_%' OR key LIKE 'chat_teams_%' OR key LIKE 'directory_google_%'");
  await q("DELETE FROM directory_people WHERE external_id LIKE $1", [`${STAMP}%`]);
  await q("DELETE FROM webhooks WHERE name LIKE $1", [`${STAMP}%`]);
  await q("DELETE FROM audit_log WHERE actor_id = $1", [adminId]);
  await fx.cleanup();
});

test("Ask from Slack: connected, asked, answered with what everybody may read; off and with the secret taken away it answers nobody; back again", async () => {
  const secret = randomBytes(16).toString("hex");
  const ask = async (text: string, o: { secret?: string; at?: number } = {}) => {
    const body = new URLSearchParams({ text, response_url: "https://hooks.slack.com/commands/T1/2/3" }).toString();
    const at = String(o.at ?? Math.floor(Date.now() / 1000));
    const signature = "v0=" + createHmac("sha256", o.secret ?? secret).update(`v0:${at}:${body}`).digest("hex");
    return call(route("integrations/slack/ask").POST, request("POST", "/api/integrations/slack/ask", null, body, { "content-type": "application/x-www-form-urlencoded", "x-slack-request-timestamp": at, "x-slack-signature": signature }));
  };
  assert.equal((await ask(WORD)).status, 404, "not connected");

  const on = await as("PUT", "admin/chat-ask", { slack_enabled: true, slack_signing_secret: secret });
  assert.deepEqual([on.status, on.body.slack_enabled, on.body.slack_secret_set], [200, true, true]);
  assert.ok(!on.text.includes(secret) && !(await as("GET", "admin/chat-ask")).text.includes(secret));
  assert.match((await stored("chat_slack_signing_secret"))!, /^enc:/, "sealed");

  const taken = await ask(`How do we feed the ${WORD}?`);
  assert.equal(taken.status, 200, taken.text);
  assert.equal(taken.body.response_type, "ephemeral");
  await until("the answer in Slack", () => slackGot.length === 1);
  assert.equal(slackGot[0].url, "https://hooks.slack.com/commands/T1/2/3");
  const { response_type, text } = slackGot[0].body;
  assert.equal(response_type, "in_channel");
  assert.match(text, new RegExp(`/doc/${openDoc}\\|`), text);
  assert.ok(!text.includes(`/doc/${hiddenDoc}`) && !text.includes("May") && !text.includes("Secret"), `a private space is not for a channel: ${text}`);

  assert.equal((await ask(WORD, { secret: "somebody else's" })).status, 401);
  assert.equal((await ask(WORD, { at: Math.floor(Date.now() / 1000) - 301 })).status, 401, "sent again later");

  await as("PUT", "admin/chat-ask", { slack_enabled: false });
  assert.equal((await ask(WORD)).status, 404);
  const gone = await as("PUT", "admin/chat-ask", { slack_enabled: true, slack_signing_secret: "" });
  assert.equal(gone.body.slack_secret_set, false);
  assert.ok(!(await stored("chat_slack_signing_secret")));
  assert.equal((await ask(WORD)).status, 404, "on, with no secret to check by");
  assert.equal(slackGot.length, 1);

  await as("PUT", "admin/chat-ask", { slack_signing_secret: secret });
  assert.equal((await ask(WORD)).status, 200);
  await until("the next answer", () => slackGot.length === 2);
});

test("Ask from Teams: the same, answered at once", async () => {
  const token = randomBytes(32).toString("base64");
  const ask = async (text: string, key = token) => {
    const body = JSON.stringify({ type: "message", text: `<at>Docs</at> ${text}` });
    return call(route("integrations/teams/ask").POST, request("POST", "/api/integrations/teams/ask", null, body, { "content-type": "application/json", authorization: `HMAC ${createHmac("sha256", Buffer.from(key, "base64")).update(body).digest("base64")}` }));
  };
  assert.equal((await ask(WORD)).status, 404);
  const on = await as("PUT", "admin/chat-ask", { teams_enabled: true, teams_hmac_secret: token });
  assert.ok(on.body.teams_secret_set && !on.text.includes(token));
  assert.match((await stored("chat_teams_hmac_secret"))!, /^enc:/);

  const said = await ask(`How do we feed the ${WORD}?`);
  assert.equal(said.status, 200, said.text);
  assert.ok(said.body.text.includes(`/doc/${openDoc})`), said.body.text);
  assert.ok(!said.body.text.includes(`/doc/${hiddenDoc}`) && !said.body.text.includes("Secret"), said.body.text);
  assert.equal((await ask(WORD, randomBytes(32).toString("base64"))).status, 401);

  await as("PUT", "admin/chat-ask", { teams_enabled: false, teams_hmac_secret: "" });
  assert.equal((await ask(WORD)).status, 404);
  assert.ok(!(await stored("chat_teams_hmac_secret")));
  await as("PUT", "admin/chat-ask", { teams_enabled: true, teams_hmac_secret: token });
  assert.equal((await ask(WORD)).status, 200);
});

test("an answer in Slack's own marks: bold, headings and links", async () => {
  const { formatSlack } = await import("../src/lib/chat-ask");
  const text = formatSlack({ answer: "## Feeding **fish**\nGive **two** pinches.", sources: [{ id: 7, title: "Tank <A> | B" }], people: [], mode: "ai" } as never, "https://docs.example.test");
  assert.equal(text, "*Feeding fish*\nGive *two* pinches.\n\n*Sources*\n<https://docs.example.test/doc/7|[Doc 1] Tank A  B>");
  const bare = formatSlack({ answer: `# \nThe next line is no heading.\n#${" \t".repeat(50_000)}\nEnd.`, sources: [], people: [], mode: "ai" } as never, "https://docs.example.test");
  assert.ok(bare.includes("\nThe next line is no heading."), "a mark with no words after it takes nothing from the next line");
});

test("the Google directory: a wrong file is refused in words; connected, synced, disconnected with everybody kept, connected again", async () => {
  // Put together from parts: a secret scanner would take the whole pair for a real key.
  const key = { type: ["service", "account"].join("_"), client_id: "1234567890", client_email: "sync@made-up.example.test", private_key: `made-up-key-${STAMP}` };
  const save = (k: unknown, more: Record<string, unknown> = {}) => as("PATCH", "admin/directory/google", { service_account: typeof k === "string" ? k : JSON.stringify(k), admin_email: "boss@example.test", ...more });
  assert.equal((await connection("google_directory")).status, "not_set_up");
  for (const [wrong, says] of [["not json", /isn't valid JSON/], [{ type: "authorized_user" }, /reports its type as "authorized_user"/], [{ ...key, private_key: "" }, /missing private_key/]] as const) {
    const r = await save(wrong);
    assert.equal(r.status, 400);
    assert.match(r.body.error, says);
  }
  assert.ok(!(await stored("directory_google_service_account")), "nothing half-saved");

  const on = await save(key, { group: "staff@example.test" });
  assert.deepEqual([on.body.configured, on.body.service_account_client_id, on.body.group], [true, key.client_id, "staff@example.test"]);
  assert.ok(!on.text.includes(key.private_key));
  assert.match((await stored("directory_google_service_account"))!, /^enc:/);
  // Saving the page again without the key keeps it.
  assert.equal((await as("PATCH", "admin/directory/google", { service_account: "", photos: false })).body.has_service_account, true);
  assert.equal((await connection("google_directory")).status, "connected");

  // What the licensed edition hands over after reading Google's pages.
  const { replaceProviderPeople } = await import("../src/lib/directory");
  const { setGoogleSyncStatus } = await import("../src/lib/directory-google-config");
  const people = (titles: string[]) => titles.map((t, i) => ({ external_id: `${STAMP}-${i}`, name: `Person ${i} ${STAMP}`, email: `${STAMP}-${i}@example.test`, title: t }));
  const sync = async (titles: string[]) => {
    const r = await replaceProviderPeople("google", people(titles));
    await setGoogleSyncStatus({ ok: true, at: new Date().toISOString(), count: titles.length } as never);
    return [r.upserted, r.deleted];
  };
  const here = async () => (await db().pool().query("SELECT title FROM directory_people WHERE external_id LIKE $1 ORDER BY external_id", [`${STAMP}%`])).rows.map((r) => r.title);
  assert.deepEqual(await sync(["Cook", "Porter", "Clerk"]), [3, 0]);
  assert.deepEqual(await sync(["Head cook", "Porter"]), [2, 1]);
  assert.deepEqual(await here(), ["Head cook", "Porter"]);
  assert.match((await connection("google_directory")).facts, /As boss@example\.test · service account 1234567890 · 2 people at the last sync/);
  await setGoogleSyncStatus({ ok: false, at: new Date().toISOString(), error: "Google said no." } as never);
  const failing = await connection("google_directory");
  assert.deepEqual([failing.status, failing.note], ["attention", "Google said no."]);

  const off = await as("DELETE", "admin/directory/google");
  assert.deepEqual([off.body.configured, off.body.has_service_account], [false, false]);
  assert.ok(!(await stored("directory_google_service_account")));
  assert.equal((await connection("google_directory")).status, "not_set_up");
  assert.deepEqual(await here(), ["Head cook", "Porter"], "the people stay");

  await save(key);
  assert.deepEqual(await sync(["Head cook", "Porter"]), [2, 0]);
  assert.deepEqual(await here(), ["Head cook", "Porter"], "the same people, not a second of each");
  assert.equal((await connection("google_directory")).status, "connected");
});

test("Google Chat: only a space's whole webhook address; told what it asked for, of the space it asked for; a refusal shows; removed, it hears nothing", async () => {
  const { webhookTransport } = await import("../src/lib/webhooks");
  const post = webhookTransport.post;
  const sent: { url: string; body: string }[] = [];
  let answer = { ok: true, status: 200 };
  webhookTransport.post = async (url, body) => (sent.push({ url, body }), answer);
  try {
    const url = `https://chat.googleapis.com/v1/spaces/AAAA/messages?key=k&token=${STAMP}-token`;
    const hook = (o: Record<string, unknown>) => as("POST", "admin/webhooks", { name: `${STAMP} room`, format: "google_chat", url, events: ["document.published"], space_ids: [open], ...o });
    assert.equal((await hook({ url: "https://chat.googleapis.com/v1/spaces/AAAA" })).status, 400);
    assert.equal((await connection("google_chat")).status, "not_set_up");
    const made = await hook({});
    assert.equal(made.status, 201, made.text);
    assert.ok(!made.text.includes(`${STAMP}-token`), "the address is a secret");
    const id = String(made.body.webhooks.find((h: { name: string }) => h.name === `${STAMP} room`).id);

    const elsewhere = await fx.space("Elsewhere", "internal");
    const publish = async (space: number, title: string) => {
      const r = await as("POST", "documents", { space_id: space, title, type: "knowledge", status: "published", content: "Text.", tags: [] });
      assert.equal(r.status, 201, r.text);
      fx.docIds.push(r.body.doc.id);
    };
    const last = async () => (await as("GET", "admin/webhooks")).body.webhooks.find((h: { id: number }) => String(h.id) === id)?.last_status as string;
    await publish(elsewhere, `${STAMP} not for this room`);
    await publish(open, `${STAMP} for the room`);
    await until("the room is told", async () => /^ok/.test(await last()));
    assert.deepEqual(sent.map((s) => s.url), [url]);
    assert.match(JSON.parse(sent[0].body).text, new RegExp(`${STAMP} for the room`));
    assert.equal((await connection("google_chat")).status, "connected");

    answer = { ok: false, status: 404 };
    await publish(open, `${STAMP} again`);
    await until("the refusal is kept", async () => /^failed/.test(await last()));
    assert.match((await connection("google_chat")).note, /1 webhook failed the last delivery/);

    const gone = await as("DELETE", "admin/webhooks/[id]", undefined, { id });
    assert.equal(gone.status, 200, gone.text);
    assert.equal((await connection("google_chat")).status, "not_set_up");
    answer = { ok: true, status: 200 };
    const other = await hook({ name: `${STAMP} next room` }); // told after the publishing below, so silence isn't just slowness
    assert.equal(other.status, 201);
    await publish(open, `${STAMP} to the next one`);
    await until("the next room is told", () => sent.length >= 3);
    assert.equal(sent.length, 3, "one telling, not one for the removed room too");
  } finally {
    webhookTransport.post = post;
  }
});
