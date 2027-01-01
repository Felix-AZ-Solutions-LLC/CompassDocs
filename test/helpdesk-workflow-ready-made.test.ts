// Ready-made workflows (1.42.0, lib/helpdesk/workflow-templates and
// workflow-ready-made): each one is a draft the server takes with every team
// picked and with only the needed ones, its form is made switched off or is
// one the desk has, and publishing it makes that form start it.
//
// Parallel-safe: every team, workflow and type is this file's own.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/helpdesk-workflow-ready-made.test.ts

import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { getSetting, pool } from "../src/lib/db";
import { createReadyMade } from "../src/lib/helpdesk/workflow-ready-made";
import { READY_MADE, WORKFLOW_ROLES, buildReadyMade, fieldsUsed, guessTeam, newFormTitle, stepCount, type WorkflowRole } from "../src/lib/helpdesk/workflow-templates";
import { getWorkflow, publishWorkflow, simulateWorkflow } from "../src/lib/helpdesk/workflows";
import { workflowForRequestType } from "../src/lib/helpdesk/engine";
import { getRequestType } from "../src/lib/helpdesk/request-types";
import { defaultDeskDepartmentId } from "../src/lib/helpdesk/desk-departments";
import { problems, read } from "../src/components/helpdesk/desk/workflows/outline";
import { TEAM_ICONS } from "../src/components/helpdesk/desk/TeamIcon";
import type { HdFormAnswers, HdWorkflowDefinition } from "../src/lib/helpdesk/types";
import { fixtureQuery } from "./support/retry";

const STAMP = `rm${Date.now().toString(36)}`;
const team = {} as Record<WorkflowRole, number>;
const wfs: number[] = [];
/** Who runs the test run. */
let tester = { id: 0, name: "Robin Vale", username: "" };
const types: number[] = [];
let dept: number | null = null;
/** Only what this file made: another file's types never fit by accident. */
const mine = { mayMake: true, sees: (t: { title: string }) => t.title.includes(STAMP) };

before(async () => {
  await getSetting("workspace_name");
  dept = await defaultDeskDepartmentId();
  const username = `${STAMP}_robin`;
  tester = { ...tester, username, id: ((await fixtureQuery("INSERT INTO users (username, name, email, role, status) VALUES ($1, 'Robin Vale', $1 || '@example.test', 'viewer', 'active') RETURNING id", [username])).rows[0] as { id: number }).id };
  for (const r of Object.keys(WORKFLOW_ROLES) as WorkflowRole[]) team[r] = ((await fixtureQuery("INSERT INTO hd_teams (name) VALUES ($1) RETURNING id", [`${STAMP} ${r}`])).rows[0] as { id: number }).id;
});

after(async () => {
  await pool().query("DELETE FROM hd_workflows WHERE id = ANY($1::int[])", [wfs]);
  await pool().query("DELETE FROM hd_request_types WHERE id = ANY($1::int[])", [types]);
  await pool().query("DELETE FROM hd_teams WHERE id = ANY($1::int[])", [Object.values(team)]);
  await pool().query("DELETE FROM users WHERE id = $1", [tester.id]);
  await pool().end();
});

async function make(key: string, teams: unknown, opts: { title?: string; forms?: typeof mine } = {}) {
  const r = await createReadyMade({ template: key, title: opts.title ?? `${STAMP} ${key}`, teams }, dept, opts.forms ?? mine);
  if (r.ok) {
    wfs.push(r.value.workflow.id);
    if (r.value.type) types.push(r.value.type.id);
  }
  return r;
}
const value = <T,>(r: { ok: true; value: T } | { ok: false; error: string }): T => (r.ok ? r.value : assert.fail(r.error));

describe("every ready-made workflow", () => {
  for (const t of READY_MADE) {
    test(`${t.title}: a draft that can be published as it is, with its form switched off`, async () => {
      assert.ok(TEAM_ICONS[t.icon], "its icon is one the desk has");
      const made = value(await make(t.key, Object.fromEntries(t.roles.map((r) => [r.role, team[r.role]]))));
      assert.equal(made.workflow.published, 0);
      assert.deepEqual([made.form?.made, made.type?.active], [true, 0]);
      const def = made.workflow.draft!;
      assert.equal(def.trigger.request_type_id, made.form!.id);
      const o = read(def);
      assert.ok(o.stages.length >= 2 && o.lines.every((l) => l.stage), "in stages");
      assert.deepEqual(problems(def, { form: made.type!.form, hasForm: true, teams: Object.values(team).map((id) => ({ id })), people: [] }), [], "nothing left to fill in");
      // A hand-off is filled in on a ticket; everything else is a line in the request.
      for (const l of o.lines) if (l.step.kind === "task") assert.equal(l.step.where, l.step.outputs ? "ticket" : "line", l.step.key);

      const answers: HdFormAnswers = {};
      for (const f of made.type!.form) answers[f.key] = f.type === "date" ? "2027-03-01" : f.type === "checkbox" ? true : f.type === "number" ? 3 : "x";
      const run = value(await simulateWorkflow(def, { answers, requester_id: null, now: new Date("2027-01-04T09:00:00Z") } as never, tester as never));
      // New teams share nothing out, which the test run says; the workflow itself is complete.
      assert.deepEqual(run.warnings.filter((w) => !/manager|requester|doesn't share its tickets out/i.test(w)), []);

      const pub = await publishWorkflow(made.workflow.id);
      assert.ok(pub.ok, pub.ok ? "" : pub.error);
      assert.equal((await workflowForRequestType(made.form!.id))?.id, made.workflow.id, "and its form starts it");
    });

    test(`${t.title}: a job nobody has goes, with its steps and its empty stages`, async () => {
      const needed = t.roles.filter((r) => r.needed).map((r) => r.role);
      const made = value(await make(t.key, Object.fromEntries(needed.map((r) => [r, team[r]]))));
      const json = JSON.stringify(made.workflow.draft);
      for (const r of t.roles) if (!r.needed) assert.ok(!json.includes(`"team_id":${team[r.role]}`), r.role);
      assert.ok(!json.includes('"team_id":0'));
      const refused = await make(t.key, {});
      assert.equal(refused.ok, false);
      assert.match(refused.ok ? "" : refused.error, new RegExp(`Choose the team for ${WORKFLOW_ROLES[needed[0]].label}`));
    });
  }
});

describe("its request form", () => {
  test("one the desk has is used when it asks what the steps read and starts nothing yet", async () => {
    const forms = { mayMake: true, sees: (t: { title: string }) => t.title.startsWith(`${STAMP} Leaver A`) };
    const first = value(await make("leaver", { hr: team.hr, it: team.it }, { title: `${STAMP} Leaver A`, forms }));
    const second = value(await make("leaver", { hr: team.hr, it: team.it }, { title: `${STAMP} Leaver B`, forms }));
    assert.deepEqual(second.form, { id: first.form!.id, title: first.form!.title, made: false });
    await pool().query("UPDATE hd_request_types SET workflow_id = $2 WHERE id = $1", [first.form!.id, first.workflow.id]);
    const third = value(await make("leaver", { hr: team.hr, it: team.it }, { title: `${STAMP} Leaver A`, forms }));
    assert.notEqual(third.form!.id, first.form!.id, "that one starts another workflow now");
    assert.equal(third.form!.title, `${STAMP} Leaver A (new)`, "a second form of the same name says so");
    assert.notEqual(third.workflow.slug, first.workflow.slug);
  });

  test("someone who may not make forms gets the workflow without one", async () => {
    const made = value(await make("purchase", { finance: team.finance }, { forms: { mayMake: false, sees: () => false } }));
    assert.equal(made.form, null);
    assert.equal((await getWorkflow(made.workflow.id))!.draft!.trigger.request_type_id ?? null, null);
  });

  test("a team that is gone is refused, and nothing is made", async () => {
    const count = async () => (await pool().query("SELECT count(*)::int AS n FROM hd_request_types WHERE title LIKE $1", [`${STAMP}%`])).rows[0].n;
    const was = await count();
    const r = await make("purchase", { finance: 2_000_000 }, { title: `${STAMP} gone` });
    assert.match(r.ok ? "" : r.error, /team that no longer exists/);
    assert.equal((await make("nope", {})).ok, false);
    assert.equal(await count(), was);
    assert.equal((await pool().query("SELECT 1 FROM hd_workflows WHERE title = $1", [`${STAMP} gone`])).rowCount, 0);
  });

  test("a switched-off form is switched on by a person, not by publishing", async () => {
    const made = value(await make("room-or-event", { facilities: team.facilities }));
    assert.ok((await publishWorkflow(made.workflow.id)).ok);
    assert.equal((await getRequestType(made.form!.id))!.active, 0);
  });
});

test("a team is guessed from its name", () => {
  const t = (...names: string[]) => names.map((name, i) => ({ id: i + 1, name }));
  assert.equal(guessTeam("it", t("Facilities", "IT Support")), 2);
  assert.equal(guessTeam("it", t("Customer support", "IT")), 2, "its own name first");
  assert.equal(guessTeam("hr", t("People team")), 1);
  assert.equal(guessTeam("finance", t("Payroll")), 1);
  assert.equal(guessTeam("facilities", t("Audit", "Legal")), null, "no guess is no team");
  assert.equal(guessTeam("it", t("Hospitality")), null, "not a part of a word");
});

test("what the picker says: steps and questions", () => {
  const t = READY_MADE[0];
  const def = buildReadyMade(t, { hr: 1, it: 2, facilities: 3, finance: 4 });
  assert.equal(stepCount(def), 14);
  assert.deepEqual(fieldsUsed(t, def).map((f) => f.key), ["starter_name", "start_date", "needs_laptop", "needs_card"]);
  assert.equal(newFormTitle("Leaver", [{ title: "leaver" }, { title: "Leaver (new)" }]), "Leaver (new 2)");
  assert.ok((buildReadyMade(t, { hr: 1, it: 2 }) as HdWorkflowDefinition).steps.length > 5);
});
