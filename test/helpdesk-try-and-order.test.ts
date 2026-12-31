// Trying a rule before it runs, and putting request types in order (1.29.14):
// lib/helpdesk/automation-try, POST …/automations/try, POST …/request-types/reorder.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/helpdesk-try-and-order.test.ts

import { call, people, stamp, type Person } from "./support/help-harness";
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/lib/db";
import { fixtureQuery } from "./support/retry";
import { setRoleMatrixForTests } from "../src/lib/helpdesk/roles";
import { HD_DEFAULT_MATRIX } from "../src/lib/helpdesk/roles-shared";

const S = stamp("try");
const P = people(S);
const API = "../src/app/api/helpdesk/admin";
let manager: Person, lead: Person, admin: Person, agent: Person, plain: Person;
let teamA: number, teamB: number, deptA: number, deptB: number;
const q = async (sql: string, args: unknown[] = []) => (await pool().query(sql, args)).rows;
const word = `zq${S.replace(/[^a-z0-9]/gi, "")}`;

const ticket = async (subject: string, team: number, extra = "") => {
  const t = (await q(`INSERT INTO hd_tickets (subject, requester_id, requester_name, requester_email, team_id) VALUES ($1, $2, 'Asker', $3, $4) RETURNING id, number`, [subject, plain.id, plain.email, team]))[0];
  await q("INSERT INTO hd_messages (ticket_id, author_id, author_name, author_email, kind, body) VALUES ($1, $2, 'Asker', $3, 'public', $4)", [t.id, plain.id, plain.email, `Hello ${extra}`]);
  return t as { id: number; number: number };
};
const attempt = async (who: Person | null, rule: object, origin?: string) => {
  const { POST } = await import(`${API}/automations/try/route`);
  return call(POST, "/api/helpdesk/admin/automations/try", { cookie: who?.cookie, json: rule, ...(origin ? { origin } : {}) });
};

before(async () => {
  manager = await P.person("manager", "Mona Manager", ["helpdesk_agent"]);
  admin = await P.person("admin", "Ada Admin", ["helpdesk_agent"]);
  agent = await P.person("agent", "Ali Agent", ["helpdesk_agent"]);
  plain = await P.person("plain", "Pia Plain");
  // The Automations page without "sees every team's tickets": a team lead who manages their desk department.
  lead = await P.person("lead", "Lee Lead", ["helpdesk_agent"]);
  const D = HD_DEFAULT_MATRIX;
  setRoleMatrixForTests({ ...D, team_lead: [...D.team_lead.filter((c) => c !== "tickets.view_all"), "departments.manage"] } as never);
  teamA = await P.team("A", [manager.id, agent.id, lead.id]);
  teamB = await P.team("B", []);
  for (const [i, t] of [teamA, teamB].entries()) {
    const id = (await q("INSERT INTO hd_desk_departments (name) VALUES ($1) RETURNING id", [`${S} dept ${i}`]))[0].id;
    await q("UPDATE hd_teams SET desk_department_id = $2 WHERE id = $1", [t, id]);
    if (i) deptB = id;
    else deptA = id;
  }
  for (const [p, role] of [[manager, "manager"], [lead, "team_lead"], [admin, "admin"], [agent, "agent"]] as const) await fixtureQuery("INSERT INTO hd_agent_roles (user_id, role) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET role = excluded.role", [p.id, role]);
});
after(async () => {
  setRoleMatrixForTests(null);
  await P.cleanUp();
  await q("DELETE FROM hd_request_types WHERE title LIKE $1", [`%${S}%`]);
  await q("DELETE FROM hd_desk_departments WHERE name LIKE $1", [`%${S}%`]);
});

describe("trying a rule", () => {
  const rule = (over: object = {}) => ({ event: "ticket_created", conditions: { keywords: [word] }, desk_department_id: null, ...over });

  test("counts and lists the matches among the tickets this person works, and changes nothing", async () => {
    const a = await ticket(`${S} subject ${word}`, teamA);
    const inBody = await ticket(`${S} other`, teamA, word);
    await ticket(`${S} nothing`, teamA);
    const b = await ticket(`${S} B ${word}`, teamB);
    const binned = await ticket(`${S} binned ${word}`, teamA);
    await q("UPDATE hd_tickets SET deleted_at = now() WHERE id = $1", [binned.id]);
    // This run's own rows only: the other test files write to the same tables at the same time.
    const state = async () => JSON.stringify([await q("SELECT * FROM hd_tickets WHERE subject LIKE $1 ORDER BY id", [`%${S}%`]), await q("SELECT m.* FROM hd_messages m JOIN hd_tickets t ON t.id = m.ticket_id WHERE t.subject LIKE $1 ORDER BY m.id", [`%${S}%`]), await q("SELECT * FROM hd_automations WHERE conditions::text LIKE $1", [`%${word}%`])]);
    const was = await state();

    const all = await attempt(admin, rule());
    assert.equal(all.status, 200);
    assert.equal(all.body.matched, 3);
    assert.deepEqual(all.body.tickets.map((t: { number: number }) => t.number), [b.number, inBody.number, a.number], "newest first");
    const mine = await attempt(lead, rule());
    assert.equal(mine.body.matched, 2, "not the other team's");
    assert.ok(!JSON.stringify(mine.body).includes(`${S} B`));
    assert.equal((await attempt(admin, rule({ desk_department_id: deptB }))).body.matched, 1, "a department's rule reads its tickets");
    assert.equal(await state(), was);
  });

  test("an SLA rule reads only tickets that had the event", async () => {
    const [t] = await q("SELECT id FROM hd_tickets WHERE subject = $1", [`${S} subject ${word}`]);
    assert.equal((await attempt(admin, rule({ event: "sla_breached" }))).body.matched, 0);
    await q("UPDATE hd_tickets SET resolve_breached_at = now() WHERE id = $1", [t.id]);
    assert.equal((await attempt(admin, rule({ event: "sla_breached" }))).body.matched, 1);
    assert.equal((await attempt(admin, rule({ event: "requester_message" }))).body.matched, 3);
  });

  test("whose page it isn't, another department, and a rule that isn't one", async () => {
    assert.equal((await attempt(null, rule())).status, 401);
    for (const p of [agent, plain]) assert.equal((await attempt(p, rule())).status, 403, p.name);
    assert.equal((await attempt(admin, rule(), "https://evil.example")).status, 403);
    assert.equal((await attempt(lead, rule({ desk_department_id: deptB }))).status, 400);
    assert.equal((await attempt(admin, rule({ event: "whenever" }))).status, 400);
    assert.equal((await attempt(admin, rule({ conditions: { priorities: ["huge"] } }))).status, 400);
  });
});

describe("the order of request types", () => {
  const move = async (who: Person, body: object, origin?: string) => {
    const { POST } = await import(`${API}/request-types/reorder/route`);
    return call(POST, "/api/helpdesk/admin/request-types/reorder", { cookie: who.cookie, json: body, ...(origin ? { origin } : {}) });
  };
  const shown = async () => (await q("SELECT title FROM hd_request_types WHERE title LIKE $1 ORDER BY position, title, id", [`%${S}%`])).map((r) => r.title.slice(S.length + 1));
  const ids: Record<string, number> = {};

  before(async () => {
    // Nobody has placed them: they share a position and run by name. B's is between two of A's.
    for (const [t, dept] of [["a", deptA], ["b", deptB], ["c", deptA], ["d", deptA]] as const) {
      ids[t] = (await q("INSERT INTO hd_request_types (slug, title, active, position, desk_department_id) VALUES ($1, $2, 1, 0, $3) RETURNING id", [`${S}-${t}`, `${S} ${t}`, dept]))[0].id;
    }
  });

  test("one goes beside another, and back again", async () => {
    const r = await move(admin, { id: ids.d, before: ids.a });
    assert.deepEqual([r.status, r.body.moved], [200, true]);
    assert.deepEqual(await shown(), ["d", "a", "b", "c"]);
    assert.equal((await move(admin, { id: ids.d, ...r.body.back })).status, 200);
    assert.deepEqual(await shown(), ["a", "b", "c", "d"]);
    assert.equal((await move(admin, { id: ids.a, before: ids.b })).body.moved, false);
  });

  test("a manager orders their own; another department's keeps its place and can't be named", async () => {
    const r = await move(manager, { id: ids.c, before: ids.a });
    assert.equal(r.status, 200);
    assert.deepEqual(await shown(), ["c", "b", "a", "d"]);
    assert.equal((await move(manager, { id: ids.c, after: ids.b })).status, 409);
    assert.equal((await move(manager, { id: ids.b, after: ids.a })).status, 409);
    for (const p of [agent, plain]) assert.equal((await move(p, { id: ids.c, after: ids.a })).status, 403, p.name);
    assert.equal((await move(admin, { id: ids.c, after: ids.a }, "https://evil.example")).status, 403);
    for (const body of [{ id: ids.c }, { id: ids.c, before: ids.c }, { id: ids.c, before: ids.a, after: ids.d }, { id: "1", before: ids.a }]) assert.equal((await move(admin, body)).status, 400);
  });

  test("a new one goes last", async () => {
    const { POST } = await import(`${API}/request-types/route`);
    const r = await call(POST, "/api/helpdesk/admin/request-types", { cookie: admin.cookie, json: { title: `${S} 0 new`, active: 0 } });
    assert.equal(r.status, 201);
    assert.equal((await shown()).at(-1), "0 new");
  });
});
