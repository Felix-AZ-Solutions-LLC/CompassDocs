// Helpdesk 1.41.0: a step's number. "#1003-4" is step 4 of request #1003
// (lib/helpdesk/ticket-ref), steps made before 1.41.0 get theirs when the
// database is brought up to date (lib/helpdesk/steps-schema), and a workflow's
// steps can sit in named stages (lib/helpdesk/workflows).
//
// Parallel-safe: every ticket, run and account is this file's own.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/helpdesk-step-refs.test.ts

import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import { getSetting, pool } from "../src/lib/db";
import { HD_STEPS_SCHEMA } from "../src/lib/helpdesk/steps-schema";
import { parseTypedRef, stepRefOf, ticketRef } from "../src/lib/helpdesk/ticket-ref";
import { parseWorkflowDefinition } from "../src/lib/helpdesk/workflows";
import { fixtureQuery } from "./support/retry";

const made: number[] = [];

// The first read brings the database up to date.
before(async () => {
  await getSetting("workspace_name");
});

after(async () => {
  if (made.length) await pool().query("DELETE FROM hd_tickets WHERE id = ANY($1::int[])", [made]);
  await pool().end();
});

async function ticket(subject: string, more: { parent?: number; source_ref?: object } = {}): Promise<{ id: number; number: number }> {
  const r = (
    await fixtureQuery(
      `INSERT INTO hd_tickets (subject, requester_name, requester_email, source, source_ref, parent_ticket_id)
       VALUES ($1, 'Robin Vale', '', $2, $3, $4) RETURNING id, number`,
      [subject, more.parent ? "workflow" : "portal", JSON.stringify(more.source_ref ?? {}), more.parent ?? null]
    )
  ).rows[0] as { id: number; number: number };
  made.push(r.id);
  return r;
}

async function run(ticketId: number, steps: object[]): Promise<number> {
  const r = await fixtureQuery("INSERT INTO hd_workflow_runs (ticket_id, current) VALUES ($1, $2) RETURNING id", [ticketId, JSON.stringify({ definition: { trigger: {}, steps }, index: 0 })]);
  return (r.rows[0] as { id: number }).id;
}

const refs = async (...ids: number[]) => {
  const rows = (await pool().query<{ id: number; step_ref: string }>("SELECT id, step_ref FROM hd_tickets WHERE id = ANY($1::int[])", [ids])).rows;
  return ids.map((id) => rows.find((r) => r.id === id)?.step_ref);
};

const task = (key: string, more: object = {}) => ({ key, kind: "task", title: `Do ${key}`, team_id: 1, ...more });

describe("a ticket's number", () => {
  test("is the request's with the step's place, or the plain number", () => {
    assert.equal(ticketRef({ number: 1003, step_ref: null }), "#1003");
    assert.equal(ticketRef({ number: 1007, step_ref: "" }), "#1007");
    assert.equal(ticketRef({ number: 1007, step_ref: "1003-4" }), "#1003-4");
    assert.equal(stepRefOf({ number: 1003, step_ref: "" }, 4), "1003-4");
    assert.equal(stepRefOf({ number: 1007, step_ref: "1003-4" }, 2), "1003-4-2");
  });

  test("can be typed with or without #, and with the dash a phone writes", () => {
    for (const s of ["1003-4", "#1003-4", " # 1003 - 4 ", "#1003\u20134", "1003\u20114"]) assert.deepEqual(parseTypedRef(s), { kind: "step", ref: "1003-4" }, s);
    assert.deepEqual(parseTypedRef("1003-4-2"), { kind: "step", ref: "1003-4-2" });
    for (const s of ["1003", "#1003", 1003]) assert.deepEqual(parseTypedRef(s), { kind: "number", number: 1003 });
    for (const s of ["", "0", "-4", "1003-", "1003-0", "1003-04", "laptop 1003", "1003-4x", "99999999999", "2000000000-1", `1003${" ".repeat(200_000)}x`, null, {}, 1.5]) assert.equal(parseTypedRef(s), null, String(s));
  });
});

describe("steps made before 1.41.0", () => {
  test("get their number, groups and steps of steps included, and nothing else changes", async () => {
    const req = await ticket("New starter");
    const r = await run(req.id, [
      { key: "ok", kind: "approval" },
      { key: "both", kind: "parallel", steps: [{ key: "laptop", kind: "task" }, { key: "badge", kind: "task" }] },
      { key: "desk", kind: "task" },
      { key: "empty", kind: "parallel", steps: [] },
      { key: "tour", kind: "task" },
    ]);
    const step = (key: string, more: object = {}) => ticket(key, { parent: req.id, source_ref: { parent_number: req.number, run_id: r, step_key: key, ...more } });
    const laptop = await step("laptop");
    const badge = await step("badge");
    const desk = await step("desk");
    const tour = await step("tour");
    const again = await step("desk");
    const gone = await step("removed");
    const noRun = await step("desk", { run_id: 999_999_999 });
    const odd = await step("desk", { run_id: "not a number" });
    const r2 = await run(desk.id, [{ key: "a", kind: "task" }, { key: "b", kind: "task" }]);
    const inner = await ticket("b", { parent: desk.id, source_ref: { run_id: r2, step_key: "b" } });
    const before = (await pool().query("SELECT updated_at FROM hd_tickets WHERE id = $1", [laptop.id])).rows[0];

    await pool().query(HD_STEPS_SCHEMA);
    const n = req.number;
    assert.deepEqual(await refs(req.id, laptop.id, badge.id, desk.id, tour.id, again.id), ["", `${n}-2`, `${n}-3`, `${n}-4`, `${n}-5`, `${n}-4`]);
    assert.deepEqual(await refs(gone.id, noRun.id, odd.id), ["", "", ""]);
    assert.deepEqual(await refs(inner.id), [`${n}-4-2`]);
    assert.deepEqual((await pool().query("SELECT updated_at FROM hd_tickets WHERE id = $1", [laptop.id])).rows[0], before);

    // Once given, a number stays: the run's steps changing under it moves nothing.
    await pool().query("UPDATE hd_workflow_runs SET current = jsonb_set(current, '{definition,steps}', '[{\"key\":\"desk\",\"kind\":\"task\"}]') WHERE id = $1", [r]);
    await pool().query(HD_STEPS_SCHEMA);
    assert.deepEqual(await refs(desk.id), [`${n}-4`]);
  });
});

describe("stages and where a step is", () => {
  const stages = [
    { key: "before", title: " Before they start " },
    { key: "day1", title: "The first day" },
  ];
  const parse = (steps: object[], s: unknown = stages) => parseWorkflowDefinition({ trigger: {}, stages: s, steps });
  const refused = (r: ReturnType<typeof parse>) => (r.ok ? "" : r.error);

  test("are kept, and a workflow without them is stored as it was", () => {
    const r = parse([task("a", { stage: "before", where: "line" }), { key: "g", kind: "parallel", stage: "before", steps: [task("b", { where: "ticket" })] }, { key: "f", kind: "finish", title: "Done", stage: "day1" }]);
    assert.ok(r.ok);
    assert.deepEqual(r.value, {
      trigger: {},
      stages: [
        { key: "before", title: "Before they start" },
        { key: "day1", title: "The first day" },
      ],
      steps: [task("a", { stage: "before", where: "line" }), { key: "g", kind: "parallel", stage: "before", steps: [task("b", { where: "ticket" })] }, { key: "f", kind: "finish", title: "Done", stage: "day1" }],
    });
    const old = parseWorkflowDefinition({ trigger: {}, steps: [task("a")] });
    assert.deepEqual(old.ok && old.value, { trigger: {}, steps: [task("a")] });
  });

  test("are refused in words when they don't add up", () => {
    assert.match(refused(parse([task("a", { stage: "later" })])), /stage this workflow doesn't have/);
    assert.match(refused(parse([task("a", { stage: "before" }), task("b")])), /Step 2 needs a stage/);
    assert.match(refused(parse([task("a", { stage: "day1" }), task("b", { stage: "before" })])), /Step 2 is in "Before they start", which comes before/);
    assert.match(refused(parse([], [stages[0], stages[0]])), /Two stages use the key/);
    assert.match(refused(parse([], [{ key: "x", title: "" }])), /Stage 1 needs a title/);
    assert.match(refused(parse([], "before")), /stages are a list/);
    assert.match(refused(parse([task("a", { stage: "before", where: "elsewhere" })])), /a line in the request or a ticket of its own/);
  });
});
