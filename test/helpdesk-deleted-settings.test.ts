// Deleting a desk setting for 30 days, and duplicating one (1.29.14,
// lib/helpdesk/deleted-settings and the …/duplicate routes): what comes back,
// what doesn't run meanwhile, how old requests read, and who may.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/helpdesk-deleted-settings.test.ts

import { call, people, stamp, type Person } from "./support/help-harness";
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/lib/db";
import { fixtureQuery } from "./support/retry";
import { copyName } from "../src/lib/copy-name";
import { purgeDeletedSettings } from "../src/lib/helpdesk/deleted-settings";

const S = stamp("bin");
const P = people(S);
const API = "../src/app/api/helpdesk/admin";
let manager: Person, admin: Person, agent: Person, other: Person, plain: Person;
let teamA: number, teamB: number;

const q = async (sql: string, args: unknown[] = []) => (await pool().query(sql, args)).rows;
const one = async (sql: string, args: unknown[] = []) => (await q(sql, args))[0];
const FIELDS = [{ key: "laptop_model", label: "Which laptop?", type: "text", required: false }];

const del = async (kind: string, id: number, who: Person) => {
  const { DELETE } = await import(`${API}/${kind}/[id]/route`);
  return call(DELETE, `/api/helpdesk/admin/${kind}/${id}`, { method: "DELETE", cookie: who.cookie }, { id: String(id) });
};
const back = async (kept: number, who: Person, undo = false) => {
  const { POST } = await import(`${API}/deleted/[id]/route`);
  return call(POST, `/api/helpdesk/admin/deleted/${kept}`, { cookie: who.cookie, json: undo ? { undo: true } : {} }, { id: String(kept) });
};
const list = async (kind: string, who: Person) => {
  const { GET } = await import(`${API}/deleted/route`);
  const r = await call(GET, `/api/helpdesk/admin/deleted?kind=${kind}`, { method: "GET", cookie: who.cookie });
  return { status: r.status, titles: ((r.body?.deleted ?? []) as { title: string }[]).map((d) => d.title).filter((t) => t.includes(S)) };
};
const duplicate = async (kind: string, id: number, who: Person) => {
  const { POST } = await import(`${API}/${kind}/[id]/duplicate/route`);
  return call(POST, `/api/helpdesk/admin/${kind}/${id}/duplicate`, { cookie: who.cookie, json: {} }, { id: String(id) });
};

const macro = async (title: string, extra: { owner_id?: number; team_id?: number } = {}) =>
  (await one("INSERT INTO hd_macros (title, body, actions, owner_id, team_id, created_by) VALUES ($1, 'Hello', '{\"status\":\"pending\"}', $2, $3, $4) RETURNING id", [`${S} ${title}`, extra.owner_id ?? null, extra.team_id ?? null, admin.id])).id as number;
const type = async (tag: string, extra: { workflow_id?: number } = {}) =>
  (await one("INSERT INTO hd_request_types (slug, title, form, workflow_id, active, team_id, position) VALUES ($1, $2, $3, $4, 1, $5, 7) RETURNING id", [`${S}-${tag}`, `${S} ${tag}`, JSON.stringify(FIELDS), extra.workflow_id ?? null, teamA])).id as number;
const workflow = async (tag: string) =>
  (await one(`INSERT INTO hd_workflows (slug, title, definition, published, version) VALUES ($1, $2, $3, 1, 4) RETURNING id`, [`${S}-${tag}`, `${S} ${tag}`, JSON.stringify({ trigger: { request_type_id: 1 }, steps: [{ id: "a", kind: "notify", title: "Tell them", to: "requester", message: "On its way" }] })])).id as number;
const ticket = async (typeId: number) =>
  (await one("INSERT INTO hd_tickets (subject, requester_id, requester_name, requester_email, team_id, request_type_id, form_answers) VALUES ($1, $2, 'Asker', $3, $4, $5, '{\"laptop_model\":\"X1\"}') RETURNING id, number", [`${S} please`, plain.id, plain.email, teamA, typeId])) as { id: number; number: number };

before(async () => {
  manager = await P.person("manager", "Mona Manager", ["helpdesk_agent"]);
  admin = await P.person("admin", "Ada Admin", ["helpdesk_agent"]);
  agent = await P.person("agent", "Ali Agent", ["helpdesk_agent"]);
  other = await P.person("other", "Otto Other", ["helpdesk_agent"]);
  plain = await P.person("plain", "Pia Plain");
  teamA = await P.team("A", [agent.id, manager.id]);
  teamB = await P.team("B", [other.id]);
  for (const [p, role] of [[manager, "manager"], [admin, "admin"], [agent, "agent"], [other, "agent"]] as const) await fixtureQuery("INSERT INTO hd_agent_roles (user_id, role) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET role = excluded.role", [p.id, role]);
});
after(async () => {
  await q("DELETE FROM hd_deleted_settings WHERE title LIKE $1", [`%${S}%`]);
  await q("DELETE FROM hd_request_types_gone WHERE title LIKE $1", [`%${S}%`]);
  for (const [t, c] of [["hd_macros", "title"], ["hd_automations", "name"], ["hd_canned_responses", "title"], ["hd_recurring", "subject"]]) await q(`DELETE FROM ${t} WHERE ${c} LIKE $1`, [`%${S}%`]);
  await P.cleanUp();
  await q("DELETE FROM hd_request_types WHERE title LIKE $1", [`%${S}%`]);
  await q("DELETE FROM hd_workflows WHERE title LIKE $1", [`%${S}%`]);
});

describe("macros", () => {
  test("a deleted one is gone from its table, listed for whoever may manage it, and comes back the same", async () => {
    const id = await macro("vpn");
    const was = await one("SELECT * FROM hd_macros WHERE id = $1", [id]);
    const d = await del("macros", id, admin);
    assert.equal(d.status, 200);
    assert.ok(d.body.kept);
    assert.equal(await one("SELECT 1 FROM hd_macros WHERE id = $1", [id]), undefined);
    assert.deepEqual((await list("macro", admin)).titles, [`${S} vpn`]);
    assert.deepEqual((await list("macro", agent)).titles, [], "an agent couldn't delete it either");
    assert.equal((await list("macro", plain)).status, 403);
    assert.equal((await back(d.body.kept, agent)).status, 404);
    assert.equal((await back(d.body.kept, plain)).status, 403);
    assert.equal((await back(d.body.kept, admin)).status, 200);
    assert.deepEqual(await one("SELECT * FROM hd_macros WHERE id = $1", [id]), was);
    assert.equal((await back(d.body.kept, admin)).status, 404, "once");
    const rows = await q("SELECT action FROM audit_log WHERE target_label = $1 ORDER BY id", [`${S} vpn`]);
    assert.deepEqual(rows.map((r) => r.action), ["helpdesk.macro.deleted", "helpdesk.macro.restored"]);
  });

  test("someone's own stays theirs, even from a desk admin", async () => {
    const id = await macro("mine", { owner_id: agent.id });
    const d = await del("macros", id, agent);
    assert.equal(d.status, 200);
    assert.deepEqual((await list("macro", admin)).titles, []);
    assert.equal((await back(d.body.kept, admin)).status, 404);
    assert.deepEqual((await list("macro", agent)).titles, [`${S} mine`]);
    assert.equal((await back(d.body.kept, agent)).status, 200);
    assert.equal((await one("SELECT owner_id FROM hd_macros WHERE id = $1", [id])).owner_id, agent.id);
  });

  test("a team's macro whose team is gone is not put back for everyone", async () => {
    const team = await P.team("gone", []);
    const id = await macro("team", { team_id: team });
    const d = await del("macros", id, admin);
    await q("DELETE FROM hd_teams WHERE id = $1", [team]);
    const r = await back(d.body.kept, admin);
    assert.equal(r.status, 409);
    assert.match(r.body.error, /team was deleted/);
    assert.equal((await one("SELECT count(*)::int AS n FROM hd_deleted_settings WHERE id = $1", [d.body.kept])).n, 1, "it is still kept");
  });

  test("a request from another site is refused", async () => {
    const { POST } = await import(`${API}/deleted/[id]/route`);
    assert.equal((await call(POST, "/api/helpdesk/admin/deleted/1", { cookie: admin.cookie, json: {}, origin: "https://evil.example" }, { id: "1" })).status, 403);
    assert.equal((await call(POST, "/api/helpdesk/admin/deleted/1", { json: {} }, { id: "1" })).status, 401);
  });
});

describe("rules", () => {
  const rule = async (name: string) => (await one("INSERT INTO hd_automations (name, event, conditions, actions, active, position) VALUES ($1, 'ticket_created', '{\"keywords\":[\"zzqx\"]}', '{\"priority\":\"high\"}', 1, 9000) RETURNING id", [`${S} ${name}`])).id as number;

  test("Undo by the person who deleted it switches it on again; from the list, or for someone else, it comes back off", async () => {
    const id = await rule("vip");
    const first = (await del("automations", id, admin)).body.kept;
    const { listAutomations } = await import("../src/lib/helpdesk/automations");
    assert.ok(!(await listAutomations()).some((a) => a.id === id));
    assert.deepEqual((await back(first, admin, true)).body, { ok: true, kind: "automation", id, title: `${S} vip`, off: false });
    assert.deepEqual(await one("SELECT active, position FROM hd_automations WHERE id = $1", [id]), { active: 1, position: 9000 });

    const second = (await del("automations", id, admin)).body.kept;
    assert.equal((await back(second, admin)).body.off, true);
    assert.equal((await one("SELECT active FROM hd_automations WHERE id = $1", [id])).active, 0);

    await q("UPDATE hd_automations SET active = 1 WHERE id = $1", [id]);
    const third = (await del("automations", id, admin)).body.kept;
    await q("UPDATE hd_deleted_settings SET deleted_at = now() - interval '1 hour' WHERE id = $1", [third]);
    assert.equal((await back(third, admin, true)).body.off, true, "the notice is long gone");
  });
});

describe("request types", () => {
  test("its requests keep its name and questions, and are joined up again with its groups, schedules and workflow", async () => {
    const wf = await workflow("steps");
    const id = await type("laptop", { workflow_id: wf });
    const t = await ticket(id);
    const group = (await one("INSERT INTO groups (name) VALUES ($1) RETURNING id", [`${S} group`])).id;
    await q("INSERT INTO hd_request_type_groups (request_type_id, group_id) VALUES ($1, $2)", [id, group]);
    const d = await del("request-types", id, admin);
    assert.equal(d.status, 200);

    const { getTicketById } = await import("../src/lib/helpdesk/tickets");
    const { ticketDetail } = await import("../src/lib/helpdesk/detail");
    const seen = (await getTicketById(t.id))!;
    assert.equal(seen.request_type_id, null);
    assert.equal(seen.request_type_title, `${S} laptop`);
    const detail = await ticketDetail({ id: admin.id, role: "viewer" }, seen, true);
    assert.match(JSON.stringify(detail), /Which laptop\?/);
    const { listRequestTypesForUser, getRequestTypeBySlug } = await import("../src/lib/helpdesk/request-types");
    assert.ok(!(await listRequestTypesForUser({ id: plain.id })).some((x) => x.id === id));
    assert.equal(await getRequestTypeBySlug(`${S}-laptop`), undefined);

    const r = await back(d.body.kept, admin, true);
    assert.equal(r.status, 200);
    const row = await one("SELECT active, workflow_id, position, team_id FROM hd_request_types WHERE id = $1", [id]);
    assert.deepEqual(row, { active: 1, workflow_id: wf, position: 7, team_id: teamA });
    assert.deepEqual(await one("SELECT request_type_id, former_request_type_id FROM hd_tickets WHERE id = $1", [t.id]), { request_type_id: id, former_request_type_id: null });
    assert.equal((await one("SELECT group_id FROM hd_request_type_groups WHERE request_type_id = $1", [id])).group_id, group);
    assert.equal(await one("SELECT 1 FROM hd_request_types_gone WHERE request_type_id = $1", [id]), undefined);
  });

  test("a new one with its address name meanwhile keeps it", async () => {
    const id = await type("phone");
    const d = await del("request-types", id, admin);
    await type("phone");
    const r = await back(d.body.kept, admin);
    assert.equal(r.body.slug, `${S}-phone-2`);
    assert.equal(r.body.off, true);
  });

  test("it returns to its place in the customer portal's list", async () => {
    const { withTx } = await import("../src/lib/helpdesk/db-core");
    const { readPortalTypeTx, restorePortalTypeTx, HD_PORTAL_SETTINGS_KEY } = await import("../src/lib/helpdesk/portal-refs");
    const [a, b] = [await type("pa"), await type("pb")];
    const was = await one("SELECT value FROM settings WHERE key = $1", [HD_PORTAL_SETTINGS_KEY]);
    // In a transaction that is thrown away: the setting is everyone's in the shared database.
    await assert.rejects(
      withTx(async (c) => {
        await c.query("INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = excluded.value", [HD_PORTAL_SETTINGS_KEY, JSON.stringify({ enabled: false, types: [{ id: a, team_id: teamB }, { id: b, team_id: null }] })]);
        const place = (await readPortalTypeTx(c, a))!;
        assert.deepEqual(place, { at: 0, entry: { id: a, team_id: teamB } });
        await c.query("UPDATE settings SET value = $2 WHERE key = $1", [HD_PORTAL_SETTINGS_KEY, JSON.stringify({ enabled: false, types: [{ id: b, team_id: null }] })]);
        await restorePortalTypeTx(c, a, place);
        const now = JSON.parse((await c.query("SELECT value FROM settings WHERE key = $1", [HD_PORTAL_SETTINGS_KEY])).rows[0].value);
        assert.deepEqual(now.types, [{ id: a, team_id: teamB }, { id: b, team_id: null }]);
        throw new Error("undo it all");
      }),
      /undo it all/
    );
    assert.deepEqual(await one("SELECT value FROM settings WHERE key = $1", [HD_PORTAL_SETTINGS_KEY]), was);
  });
});

test("a workflow comes back to the request types that started it and to its runs", async () => {
  const wf = await workflow("leaver");
  const rt = await type("leaver-form", { workflow_id: wf });
  const t = await ticket(rt);
  const run = (await one("INSERT INTO hd_workflow_runs (workflow_id, ticket_id, state) VALUES ($1, $2, 'done') RETURNING id", [wf, t.id])).id;
  const d = await del("workflows", wf, admin);
  assert.deepEqual(await one("SELECT workflow_id FROM hd_request_types WHERE id = $1", [rt]), { workflow_id: null });
  assert.equal((await back(d.body.kept, admin)).status, 200);
  assert.deepEqual(await one("SELECT workflow_id FROM hd_request_types WHERE id = $1", [rt]), { workflow_id: wf });
  assert.deepEqual(await one("SELECT workflow_id, former_workflow_id FROM hd_workflow_runs WHERE id = $1", [run]), { workflow_id: wf, former_workflow_id: null });
  assert.deepEqual(await one("SELECT published, version FROM hd_workflows WHERE id = $1", [wf]), { published: 1, version: 4 });
});

test("a canned response comes back with its use count", async () => {
  const id = (await one("INSERT INTO hd_canned_responses (title, body) VALUES ($1, 'Hi') RETURNING id", [`${S} canned`])).id;
  await q("INSERT INTO hd_canned_uses (canned_id, user_id) VALUES ($1, $2), ($1, $3)", [id, agent.id, other.id]);
  const d = await del("canned", id, admin);
  assert.equal((await back(d.body.kept, admin)).status, 200);
  const { getCanned } = await import("../src/lib/helpdesk/canned");
  assert.equal((await getCanned(id))!.uses_30d, 2);
});

test("a checklist leaves the library and comes back with its request types and its count (1.40.0)", async () => {
  const kept = await type("list-kept");
  const gone = await type("list-gone");
  const id = (await one("INSERT INTO hd_checklist_templates (name, items, request_type_ids) VALUES ($1, $2, $3) RETURNING id", [`${S} New starter`, JSON.stringify([{ key: "i1", title: "Order the laptop", required: true, due_days: 2 }]), [kept, gone]])).id as number;
  const t = await ticket(kept);
  const { addChecklistToTicket } = await import("../src/lib/helpdesk/checklists");
  await addChecklistToTicket(t.id, id, { id: agent.id, name: agent.name });
  const r = await del("checklists", id, admin);
  assert.equal(r.status, 200);
  assert.ok(r.body.kept, "the number to put it back by");
  assert.equal(await one("SELECT 1 FROM hd_checklist_templates WHERE id = $1", [id]), undefined);
  assert.equal((await one("SELECT count(*)::int AS n FROM hd_ticket_checklists WHERE ticket_id = $1", [t.id])).n, 1, "the ticket keeps its copy");
  assert.deepEqual((await list("checklists", admin)).status, 400, "kinds are singular");
  assert.deepEqual((await list("checklist", admin)).titles, [`${S} New starter`]);
  assert.equal((await list("checklist", agent)).status, 403);
  await pool().query("DELETE FROM hd_request_types WHERE id = $1", [gone]);
  const again = await back(r.body.kept, admin);
  assert.equal(again.status, 200);
  const row = await one("SELECT name, items, request_type_ids FROM hd_checklist_templates WHERE id = $1", [id]);
  assert.deepEqual(row, { name: `${S} New starter`, items: [{ key: "i1", title: "Order the laptop", required: true, due_days: 2 }], request_type_ids: [kept] });
  assert.equal((await one("SELECT template_id FROM hd_ticket_checklists WHERE ticket_id = $1", [t.id])).template_id, id, "its use is counted again");
});

test("after 30 days it can't be put back and is forgotten; the request type's name stays with its requests", async () => {
  const id = await type("old");
  const t = await ticket(id);
  const d = await del("request-types", id, admin);
  await q("UPDATE hd_deleted_settings SET deleted_at = now() - interval '31 days' WHERE id = $1", [d.body.kept]);
  assert.ok(!(await list("request_type", admin)).titles.includes(`${S} old`));
  assert.equal((await back(d.body.kept, admin)).status, 404);
  assert.ok((await purgeDeletedSettings({ force: true })) >= 1);
  assert.equal(await one("SELECT 1 FROM hd_deleted_settings WHERE id = $1", [d.body.kept]), undefined);
  const { getTicketById } = await import("../src/lib/helpdesk/tickets");
  assert.equal((await getTicketById(t.id))!.request_type_title, `${S} old`);
});

describe("duplicates", () => {
  test("a request type: a copy that is off, with its questions, an address of its own and no requests", async () => {
    const wf = await workflow("w3");
    const id = await type("badge", { workflow_id: wf });
    const r = await duplicate("request-types", id, admin);
    assert.equal(r.status, 201);
    const c = r.body.request_type;
    assert.equal(c.title, `Copy of ${S} badge`);
    assert.equal(c.active, 0);
    assert.equal(c.workflow_id, wf);
    assert.equal(c.form[0].label, "Which laptop?");
    assert.notEqual(c.slug, `${S}-badge`);
    assert.equal((await duplicate("request-types", id, admin)).body.request_type.title, `Copy of ${S} badge (2)`);
    for (const p of [agent, plain]) assert.equal((await duplicate("request-types", id, p)).status, 403, p.name);
    assert.equal((await duplicate("request-types", 999999999, admin)).status, 404);
  });

  test("a workflow: an unpublished draft that no request type starts", async () => {
    const wf = await workflow("w4");
    await type("w4-form", { workflow_id: wf });
    const r = await duplicate("workflows", wf, admin);
    assert.equal(r.status, 201);
    const c = r.body.workflow;
    assert.deepEqual([c.title, c.published, c.request_types, c.draft.trigger, c.draft.steps.length], [`Copy of ${S} w4`, 0, [], {}, 1]);
    assert.equal((await duplicate("workflows", wf, agent)).status, 403);
  });

  test("the name of a copy", () => {
    assert.equal(copyName("VPN"), "Copy of VPN");
    assert.equal(copyName("VPN", ["copy of vpn"]), "Copy of VPN (2)");
    assert.equal(copyName("Copy of VPN (2)", ["Copy of VPN", "Copy of VPN (2)"]), "Copy of VPN (3)");
    assert.equal(copyName("x".repeat(200), [], 120).length, 120);
  });
});
