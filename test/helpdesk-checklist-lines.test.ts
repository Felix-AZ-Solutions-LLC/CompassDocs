// Checklists on the timeline and in the editor (1.40.0): ticks and automatic
// adds are quiet activity lines with a name to go by, a run of ticks by one
// person folds into one, lines from before are marked at the upgrade, and
// pasted text becomes items (lib/helpdesk/checklists, conversation-shared,
// change-lines, checklists-shared).
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/helpdesk-checklist-lines.test.ts

import { people, stamp, type Person } from "./support/help-harness";
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/lib/db";
import { fixtureQuery } from "./support/retry";
import { activityIcon, foldTicks, isActivityLine, isTickRun, tickOf } from "../src/lib/helpdesk/conversation-shared";
import { looksLikeListLine, migrateChangeLines } from "../src/lib/helpdesk/change-lines";
import { mdInline } from "../src/lib/helpdesk/md-inline";
import { CHECKLIST_LIMITS, moveTo, pastedItems } from "../src/lib/helpdesk/checklists-shared";

const S = stamp("lists");
const P = people(S);
const q = async (sql: string, args: unknown[] = []) => (await pool().query(sql, args)).rows;
const one = async (sql: string, args: unknown[] = []) => (await q(sql, args))[0];

type L = { id: number; kind: "internal" | "public" | "system"; author_id: number | null; author_name: string; body: string; event: string | null };
let seq = 0;
const line = (who: string, rest: string, o: Partial<L> = {}): L => ({ id: ++seq, kind: "internal", author_id: 7, author_name: who, body: `${mdInline(who)} ${rest}`, event: "change", ...o });
const tick = (who: string, item: string, list = "New starter", o: Partial<L> = {}) => line(who, `ticked "${mdInline(item)}" (${mdInline(list)})`, o);

describe("a run of ticks (pure)", () => {
  test("by one person, with nothing between, is one entry that keeps every line", () => {
    const list = [tick("Sara", "Order the laptop"), tick("Sara", 'Print the "welcome" sheet (A4)'), tick("Sara", "Add to payroll")];
    const out = foldTicks(list);
    assert.equal(out.length, 1);
    const run = out[0];
    assert.ok(isTickRun(run));
    assert.equal(`${run.actor} ${run.words}`, "Sara ticked 3 items in New starter");
    assert.equal(run.id, list[0].id);
    assert.deepEqual(run.lines.map((m) => tickOf(m)!.item), ["Order the laptop", 'Print the "welcome" sheet (A4)', "Add to payroll"]);
  });

  test("one tick, another person, a message or another change ends it", () => {
    const note = { ...line("Sara", ""), event: null, body: "Called them." };
    const list = [tick("Sara", "a1"), tick("Omar", "b1", "New starter", { author_id: 8 }), tick("Omar", "b2", "New starter", { author_id: 8 }), note, tick("Omar", "b3", "New starter", { author_id: 8 }), line("Omar", "took the ticket")];
    assert.deepEqual(foldTicks(list).map((e) => (isTickRun(e) ? e.words : "line")), ["line", "ticked 2 items in New starter", "line", "line", "line"]);
  });

  test("says what was unticked, drops the list's name when there are two, and keeps how", () => {
    const un = line("Sara", 'unticked "Order the laptop" (New starter)');
    const only = (l: L[]) => (foldTicks(l)[0] as { words: string }).words;
    assert.equal(only([tick("Sara", "x1"), tick("Sara", "x2"), un]), "ticked 2 items and unticked 1 in New starter");
    assert.equal(only([tick("Sara", "x1"), tick("Sara", "x2", "Leaver")]), "ticked 2 items");
    const via = (i: string) => line("Sara", `ticked "${i}" (New starter) via Claude in the desk`);
    assert.equal(only([via("x1"), via("x2")]), "ticked 2 items in New starter via Claude in the desk");
  });

  test("a note someone wrote is never a tick, whatever it says", () => {
    assert.equal(tickOf({ ...tick("Sara", "x"), event: null }), null);
  });
});

describe("on a ticket", () => {
  let agent: Person, asker: Person, team: number, ticket: number;
  before(async () => {
    agent = await P.person("agent", "Ali *Agent*", ["helpdesk_agent"]);
    asker = await P.person("asker", "Asker");
    team = await P.team("A", [agent.id]);
    await fixtureQuery("INSERT INTO hd_agent_roles (user_id, role) VALUES ($1, 'agent') ON CONFLICT (user_id) DO NOTHING", [agent.id]);
    ticket = (await one("INSERT INTO hd_tickets (subject, requester_id, requester_name, requester_email, team_id, status) VALUES ($1, $2, 'Asker', $3, $4, 'open') RETURNING id", [`${S} t`, asker.id, asker.email, team])).id;
  });
  after(async () => {
    await q("DELETE FROM hd_tickets WHERE subject LIKE $1", [`${S}%`]);
    await q("DELETE FROM hd_request_types WHERE title LIKE $1", [`${S}%`]);
    await q("DELETE FROM hd_checklist_templates WHERE name LIKE $1", [`${S}%`]);
    await P.cleanUp();
    await pool().end();
  });
  const lines = async () => (await q("SELECT id, kind, author_id, author_name, body, event FROM hd_messages WHERE ticket_id = $1 ORDER BY id", [ticket])) as L[];

  test("ticks and automatic adds are quiet lines; what nobody did has a name", async () => {
    const c = await import("../src/lib/helpdesk/checklists");
    const rt = (await one("INSERT INTO hd_request_types (slug, title, form, active, team_id) VALUES ($1, $2, '[]', 1, $3) RETURNING id", [`${S}-rt`, `${S} New starter`, team])).id;
    await q("INSERT INTO hd_checklist_templates (name, items, request_type_ids) VALUES ($1, $2, $3)", [`${S} Starter`, JSON.stringify(["One", "Two", "Three"].map((title, i) => ({ key: `i${i + 1}`, title }))), [rt]]);
    await q("UPDATE hd_tickets SET request_type_id = $2 WHERE id = $1", [ticket, rt]);
    await c.addRequestTypeChecklists(ticket);
    const list = (await c.ticketChecklists(ticket))[0];
    for (const i of list.items) await c.setItemDone(ticket, i.id, true, { id: agent.id, name: agent.name });
    const got = await lines();
    assert.ok(got.every((m) => isActivityLine(m)), JSON.stringify(got, null, 1));
    assert.equal(got[0].author_name, "Checklist");
    assert.ok(got.every((m) => activityIcon(m) === "checklist"));
    const shown = foldTicks(got);
    assert.equal(shown.length, 2);
    assert.ok(isTickRun(shown[1]) && shown[1].words === `ticked 3 items in ${S} Starter` && shown[1].actor === "Ali *Agent*");
  });

  test("the upgrade marks the lines from before, and only those", async () => {
    const put = async (author_id: number | null, author_name: string, body: string, via = "system") =>
      (await one("INSERT INTO hd_messages (ticket_id, author_id, author_name, kind, body, via) VALUES ($1, $2, $3, 'internal', $4, $5) RETURNING id", [ticket, author_id, author_name, body, via])).id as number;
    const who = mdInline(agent.name);
    const yes = [
      await put(agent.id, agent.name, `${who} ticked "Order the laptop" (New starter)`),
      await put(agent.id, agent.name, `${who} unticked "Order the laptop" (New starter) via Claude`),
      await put(agent.id, agent.name, `${who} added the checklist "New starter"`),
      await put(agent.id, agent.name, `${who} added "Ring the bank" to New starter`),
      await put(null, "", 'The request type New starter added the checklist "New starter: IT"'),
      await put(null, "", "The workflow added the checklist \"Leaver\""),
      await put(null, "Assignment", "Assigned to Paula in turn."),
      await put(null, "Assignment", "No one available; waiting in the queue. (Paula is away.)"),
    ];
    const no = [
      await put(agent.id, agent.name, `${who} ticked them off about the laptop`),
      await put(agent.id, agent.name, `${who} ticked "Order the laptop" (New starter)`, "desk"),
      await put(null, "Automation: Ring", "Ring them today."),
      await put(null, "", "Something else the desk wrote"),
      await put(agent.id, "Assignment", "I am called Assignment"),
    ];
    assert.equal(looksLikeListLine({ author_id: null, author_name: "Assignment", body: "two\nlines" }), false);
    const had = await one("SELECT value FROM settings WHERE key = 'migration_hd_list_lines'");
    await q("DELETE FROM settings WHERE key = 'migration_hd_list_lines'");
    assert.ok((await migrateChangeLines(pool() as never)) >= yes.length);
    assert.equal(await migrateChangeLines(pool() as never), 0, "once");
    if (!had) await q("DELETE FROM settings WHERE key = 'migration_hd_list_lines'");
    const ev = new Map((await q("SELECT id, event FROM hd_messages WHERE id = ANY($1)", [[...yes, ...no]])).map((r) => [r.id as number, r.event]));
    assert.deepEqual(yes.map((i) => ev.get(i)), yes.map(() => "change"));
    assert.deepEqual(no.map((i) => ev.get(i)), no.map(() => null));
  });
});

describe("the editor (pure)", () => {
  test("pasted lines lose their bullets, numbers and boxes, and blank ones go", () => {
    assert.deepEqual(pastedItems("1. Order the laptop\r\n2) Add to payroll\n\n  • Print the badge\n- [ ] Tell the floor\n\t☐ Lunch, day 1\n***\nA new chair\n"), ["Order the laptop", "Add to payroll", "Print the badge", "Tell the floor", "Lunch, day 1", "A new chair"]);
    assert.deepEqual(pastedItems("2 monitors\n3.5mm cable"), ["2 monitors", "3.5mm cable"], "a number that belongs to the words stays");
    assert.equal(pastedItems("x".repeat(900))[0].length, CHECKLIST_LIMITS.itemTitle);
    assert.deepEqual(pastedItems("\n \n"), []);
  });
  test("an entry moves to a place, kept inside the list", () => {
    assert.deepEqual(moveTo(["a", "b", "c", "d"], 3, 0), ["d", "a", "b", "c"]);
    assert.deepEqual(moveTo(["a", "b", "c", "d"], 0, 99), ["b", "c", "d", "a"]);
    assert.deepEqual(moveTo(["a", "b", "c"], 0, 1), ["b", "a", "c"]);
  });
});
