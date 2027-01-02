// Six agents at work at once (RELEASE-TESTING.md 14.2, 14.3).
//
//   node test/release/six.mjs <address> --database <url> --pid <file with the server's process id> [--minutes 10]
//
// Each goes round and round, with a pause like a person's between two steps:
// the list, a ticket, a search, a new ticket taken, a reply begun, a note, and
// it is solved; and has live updates on, reloading the list when they say so,
// as the desk does. No browser: on two cores, six of them would be what is measured.
//
// It fails on
//   an answer that isn't the one expected, or no live update in the whole run;
//   slower at the end: the middle time of each kind of step in the last fifth
//     of the run (two minutes of ten) against the first fifth. All kinds
//     together may be 1.5 times as slow, and one kind 2 times and 50 ms: a
//     shared machine wavers that much, a growing table or a leak does more;
//   memory or connections that keep growing: the middle value of the last
//     fifth against the third one, when everything is warm. Memory may be a
//     quarter and 50 MB more (it is collected in waves), connections one.

import { readFileSync } from "node:fs";
import { setTimeout as pause } from "node:timers/promises";
import pg from "pg";
import { PASSWORD } from "../sample/company.ts";
import { person } from "./client.mjs";

const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args.splice(args.indexOf(name), 2)[1] : undefined);
const [database, pidFile, minutes] = [option("--database"), option("--pid"), Number(option("--minutes") ?? 10)];
const [base] = args;
const from = Date.now();
const until = from + minutes * 60_000;
/** Which fifth of the run it is, 0 to 4. */
const fifth = (at = Date.now()) => Math.min(4, Math.floor(((at - from) / (until - from)) * 5));
const wrong = new Map();
const fail = (what) => wrong.set(what, (wrong.get(what) ?? 0) + 1);
const steps = []; // { kind, at, ms }
let updates = 0;

async function agent({ id, username, team_id }, n) {
  const me = await person(base, username, PASSWORD);
  const step = async (kind, method, path, body, expected = 200) => {
    const at = Date.now();
    const started = performance.now();
    const r = await me.call(method, path, body).catch((e) => ({ status: 0, body: String(e.cause ?? e) }));
    steps.push({ kind, at, ms: performance.now() - started });
    if (r.status !== expected) fail(`${kind}: ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);
    return r.body;
  };
  const list = async () => {
    const [found] = await Promise.all([step("list", "GET", "/api/helpdesk/tickets?view=open&sort=due&groups=1&cards=1&limit=50"), step("counts", "GET", "/api/helpdesk/counts")]);
    return found.tickets ?? [];
  };
  const over = new AbortController();
  const live = (async () => {
    while (!over.signal.aborted) {
      try {
        const r = await fetch(`${base}/api/helpdesk/live`, { headers: { cookie: me.cookie(), accept: "text/event-stream" }, signal: over.signal });
        if (r.status !== 200) fail(`live updates: ${r.status}`);
        for await (const bytes of r.body) {
          if (!Buffer.from(bytes).toString().includes("event: changed")) continue;
          updates++;
          await list();
        }
      } catch (e) {
        if (!over.signal.aborted) fail(`live updates: ${e.cause ?? e}`);
      }
      // (The server ends a stream after five minutes; the browser asks again.)
      await pause(1_000, undefined, { signal: over.signal }).catch(() => undefined);
    }
  })();
  for (let round = 0; Date.now() < until; round++) {
    const think = () => pause(500 + ((round * 7 + n * 3) % 5) * 250);
    const open = await list();
    await think();
    const some = open[(round * 5 + n) % Math.max(1, open.length)];
    if (some) {
      await step("the ticket's page", "GET", `/desk/tickets/${some.number}`);
      await step("open", "GET", `/api/helpdesk/tickets/${some.number}`);
      await think();
    }
    await step("search", "GET", `/api/helpdesk/tickets?q=${["gauge", "VPN", "invoice", "laptop"][round % 4]}&limit=50`);
    await think();
    const { ticket } = await step("new ticket", "POST", "/api/helpdesk/tickets", { subject: `The label printer in hall ${n + 1} is out of paper`, body: "It stopped this morning.", team_id }, 201);
    if (!ticket) continue;
    const at = `/api/helpdesk/tickets/${ticket.number}`;
    await step("assign", "PATCH", at, { assignee_id: id });
    await think();
    await step("draft", "POST", `${at}/presence`, { state: "replying", tab: `tab-${n}` });
    await step("draft", "POST", `${at}/reply-lock`, { action: "take", tab: `tab-${n}` });
    await step("draft", "DELETE", `${at}/reply-lock?tab=tab-${n}`);
    await step("note", "POST", `${at}/messages`, { kind: "internal", body: "Paper is in the cabinet by the door." }, 201);
    await think();
    await step("solve", "PATCH", at, { status: "solved" });
    await think();
  }
  over.abort();
  await live;
}

/** Memory of the server (MB) and how many connections it has to the database, every few seconds. */
async function watch(samples) {
  while (Date.now() < until) {
    const rss = Number(readFileSync(`/proc/${readFileSync(pidFile, "utf8").trim()}/status`, "utf8").match(/VmRSS:\s+(\d+)/)[1]) / 1024;
    const { rows } = await db.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid()");
    samples.push({ at: Date.now(), rss, connections: rows[0].n });
    await pause(Math.min(5_000, minutes * 1_000));
  }
}

const db = new pg.Client({ connectionString: database });
await db.connect();
// (A newbie may not solve.)
const { rows: agents } = await db.query("SELECT u.id, u.username, min(m.team_id)::int AS team_id FROM users u JOIN hd_team_members m ON m.user_id = u.id JOIN hd_agent_roles r ON r.user_id = u.id AND r.role <> 'newbie' GROUP BY u.id, u.username ORDER BY u.id LIMIT 6");
const samples = [];
await Promise.all([watch(samples), ...agents.map(agent)]);
await db.end();

const part = (list, k, value) => list.filter((s) => fifth(s.at) === k).map(value);
const slower = [];
for (const kind of [...new Set(steps.map((s) => s.kind))].sort()) {
  const mine = steps.filter((s) => s.kind === kind);
  const [first, last] = [0, 4].map((k) => middle(part(mine, k, (s) => s.ms)));
  console.log(`${kind}: ${mine.length} times, ${first?.toFixed(0)} ms at first, ${last?.toFixed(0)} ms at the end, ${Math.max(...mine.map((s) => s.ms)).toFixed(0)} ms at most`);
  if (first === undefined || last === undefined) {
    fail(`${kind}: not done both at the start and at the end`);
    continue;
  }
  slower.push(last / first);
  if (last > first * 2 && last > first + 50) fail(`${kind} got slower: ${first.toFixed(0)} ms, then ${last.toFixed(0)} ms`);
}
const together = Math.exp(slower.reduce((t, r) => t + Math.log(r), 0) / slower.length);
console.log(`All together ${together.toFixed(2)} times as long at the end. ${updates} live updates.`);
if (together > 1.5) fail(`everything got slower: ${together.toFixed(2)} times as long at the end`);
if (!updates) fail("no live update came");
for (const [what, unit, room] of [["rss", "MB of memory", (v) => v * 1.25 + 50], ["connections", "connections to the database", (v) => v + 1]]) {
  const by = [0, 1, 2, 3, 4].map((k) => middle(part(samples, k, (s) => s[what])));
  console.log(`${unit}, fifth by fifth: ${by.map((v) => v?.toFixed(0)).join(", ")}; ${Math.max(...samples.map((s) => s[what])).toFixed(0)} at most`);
  if (!(by[4] <= room(by[2]))) fail(`${unit} keep growing: ${by.map((v) => v?.toFixed(0)).join(", ")}`);
}
for (const [what, times] of wrong) console.log(`✗ ${what}${times > 1 ? ` (${times} times)` : ""}`);
console.log(wrong.size ? "Not fine." : `Six agents for ${minutes} minutes: fine.`);
process.exit(wrong.size ? 1 : 0);
