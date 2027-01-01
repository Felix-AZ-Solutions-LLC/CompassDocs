// Helpdesk 1.41.0: a card that holds several tickets, in the browser's half of
// the queue (components/helpdesk/desk/queue/queue-steps): what starts
// unfolded, what can be selected and what "select all" takes, what Next and
// Previous walk, and the line that names the steps.
//   npx tsx --tsconfig ./tsconfig.test.json --test test/helpdesk-queue-steps.test.ts

import { test } from "node:test";
import assert from "node:assert/strict";
import { openableNumbers, rowKey, selectableRows, stepsOpen, stepsTitle, withFold, type Folds } from "../src/components/helpdesk/desk/queue/queue-steps";
import { leftRows, withGhosts } from "../src/components/helpdesk/desk/queue/motion";
import type { HdOpenStep } from "../src/lib/helpdesk/run-steps-shared";
import type { HdTicketListRow } from "../src/lib/helpdesk/types";

const step = (id: number, ticket: number | null, team = 1, teamName = "IT"): HdOpenStep =>
  ({ id, key: `s${id}`, n: id, ref: `1003-${id}`, title: `Step ${id}`, where: ticket ? "ticket" : "line", ticket_number: ticket, team_id: team, team_name: teamName, assignee_id: null, assignee_name: null }) as HdOpenStep;
const row = (number: number, more: Partial<HdTicketListRow> = {}): HdTicketListRow => ({ id: number, number, subject: `T${number}`, ...more }) as HdTicketListRow;
const card = (number: number, items: HdOpenStep[], reason: boolean, only = false) => row(number, { steps: { done: 1, of: 16, items, others: 0, reason }, ...(only ? { steps_only: true } : {}) });

const plain = row(1001);
const mineToo = card(1003, [step(4, 1010), step(5, null)], false);
const forSteps = card(1020, [step(1, 1021), step(2, null), step(3, 1023)], true, true);
const all = [plain, mineToo, forSteps];
const open = () => true;
const shut = () => false;

test("a card that is here for its steps starts unfolded; a choice is kept, the newest 200 of them", () => {
  let folds: Folds = new Map();
  assert.equal(stepsOpen(mineToo, folds), false);
  assert.equal(stepsOpen(forSteps, folds), true);
  folds = withFold(withFold(folds, 1003, true), 1020, false);
  assert.equal(stepsOpen(mineToo, folds), true);
  assert.equal(stepsOpen(forSteps, folds), false);
  for (let i = 0; i < 250; i++) folds = withFold(folds, 5000 - i, true);
  assert.equal(folds.size, 200);
  assert.equal(folds.has(1003), false, "the oldest choice goes, whatever its number");
  assert.equal(folds.has(4751), true);
});

test("selectable: requests the person works, and unfolded steps with a ticket; never a line, never the request behind a step", () => {
  assert.deepEqual(selectableRows(all, open).rows!.map((r) => r.number), [1001, 1003, 1010, 1021, 1023]);
  assert.deepEqual(selectableRows(all, shut).rows!.map((r) => r.number), [1001, 1003]);
  assert.deepEqual(selectableRows([row(1003, { line_step: 9 })], open).rows, []);
  assert.equal(selectableRows(null, open).rows, null);
  const s = selectableRows(all, open).rows!.find((r) => r.number === 1021)!;
  assert.equal(s.step_ref, "1003-1");
  assert.equal(s.steps_only, undefined);
});

test("select all takes what is in the list: a request that is, or the steps that are", () => {
  assert.deepEqual(selectableRows(all, open).all, [1001, 1003, 1021, 1023]);
  // The person works the request too, but only its step is in this list (My open): the request isn't taken.
  assert.deepEqual(selectableRows([card(1030, [step(1, 1031)], true)], open), { rows: selectableRows([card(1030, [step(1, 1031)], true)], open).rows, all: [1031] });
});

test("Next and Previous walk the tickets in the list, folded or not", () => {
  assert.deepEqual(openableNumbers(all)!.map((r) => r.number), [1001, 1003, 1021, 1023]);
  // A line opens its request, when that is theirs to open.
  assert.deepEqual(openableNumbers([card(1040, [step(1, null)], true)])!.map((r) => r.number), [1040]);
  assert.deepEqual(openableNumbers([card(1040, [step(1, null)], true, true)]), []);
});

test("the line says whose steps when one team has them all", () => {
  assert.equal(stepsTitle([step(1, null), step(2, null), step(3, 9)]), "3 steps for IT");
  assert.equal(stepsTitle([step(1, null)]), "1 step for IT");
  assert.equal(stepsTitle([step(1, null), step(2, null, 2, "HR")]), "2 open steps");
  assert.equal(stepsTitle([step(1, null, 0, "")]), "1 open step");
});

test("two line steps of one request are two rows of a list, and leave on their own", () => {
  const a = row(1003, { id: -7, line_step: 7 });
  const b = row(1003, { id: -8, line_step: 8 });
  assert.deepEqual([a, b, plain].map(rowKey), [-7, -8, 1001]);
  const left = leftRows([plain, a, b], [plain, b]);
  assert.deepEqual(left.map((g) => [g.row.id, g.after]), [[-7, 1001]]);
  assert.deepEqual(withGhosts([plain, b], left).map((r) => [r.id, !!r.leaving]), [[1001, false], [-7, true], [-8, false]]);
});
