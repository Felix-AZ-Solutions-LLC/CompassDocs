// A workflow of 16 steps run to its end (RELEASE-TESTING.md 9.5), with what
// happens to a real one on the way: an approval declined, then asked again and
// approved; steps side by side; one skipped by its condition and one by hand;
// one late; one whose person is away; one that can't be done and is tried
// again; the request sent back. Then the same workflow stopped halfway, and one
// declined for good. After every move the open steps are exactly the ones that
// should be, and nobody is told twice.
//
// The run lives in June 2026: every move is given its moment, so the day the
// test runs doesn't matter.
//   npx tsx --tsconfig ./tsconfig.test.json --test test/helpdesk-long-workflow.test.ts

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { people, stamp, type Person } from "./support/help-harness";
import { lockWorkspaceMail, type WorkspaceMailLock } from "./support/mail-lock";
import { pool, getSetting } from "../src/lib/db";
import * as engine from "../src/lib/helpdesk/engine";
import { planStep, sendBackTo, skipStepNow } from "../src/lib/helpdesk/run-changes";
import { assignStep, completeStep, openStepsFor, stepFor } from "../src/lib/helpdesk/run-steps";
import { stepSweep } from "../src/lib/helpdesk/step-chase";
import { assignmentReady, getTeamAssignment, saveTeamAssignment } from "../src/lib/helpdesk/assignment/store";
import { invalidateCalendarCache, recomputeDuesForCalendar } from "../src/lib/helpdesk/calendars";
import { createTicket, getTicketById, updateTicket } from "../src/lib/helpdesk/tickets";
import * as workflows from "../src/lib/helpdesk/workflows";
import * as requestTypes from "../src/lib/helpdesk/request-types";
import * as email from "../src/lib/helpdesk/email";
import * as notify from "../src/lib/helpdesk/notify";

const STAMP = stamp("longflow");
const made = people(STAMP);
const P = {} as Record<"rae" | "hana" | "ann" | "ben" | "fay", Person>;
const T = { hr: 0, it: 0, fac: 0 };
let calendar = 0;
let typeId = 0;
let workflowId = 0;
let mail: WorkspaceMailLock | null = null;
const told: string[] = [];

const q = async <R = Record<string, unknown>>(sql: string, args: unknown[] = []) => (await pool().query(sql, args)).rows as R[];
/** A moment in June 2026: at(3, 10) is Wednesday the 3rd, 10:00 UTC. The 1st is a Monday; the teams work 9 to 5. */
const at = (day: number, hour: number, minute = 0) => new Date(Date.UTC(2026, 5, day, hour, minute));
const su = (p: Person) => ({ id: p.id, username: p.name, name: p.name, role: "viewer", email: p.email }) as never;

before(async () => {
  mail = await lockWorkspaceMail("shared");
  email.setHelpdeskTransportForTests(async () => {});
  await getSetting("__schema_bootstrap__");
  await assignmentReady();
  P.rae = await made.person("rae", "Rae Requester");
  for (const [k, name, role] of [["hana", "Hana Lead", "team_lead"], ["ann", "Ann Lee", "agent"], ["ben", "Ben Okoro", "agent"], ["fay", "Fay Stone", "agent"]] as const) {
    P[k] = await made.person(k, name);
    await q("INSERT INTO hd_agent_roles (user_id, role) VALUES ($1, $2)", [P[k].id, role]);
  }
  const nine = [[], ...Array.from({ length: 5 }, () => [{ start: "09:00", end: "17:00" }]), []];
  calendar = (await q<{ id: number }>("INSERT INTO hd_calendars (name, timezone, schedule) VALUES ($1, 'UTC', $2) RETURNING id", [`${STAMP} nine to five`, JSON.stringify(nine)]))[0].id;
  T.hr = await made.team("HR", [P.hana.id]);
  T.it = await made.team("IT", [P.ann.id, P.ben.id]);
  T.fac = await made.team("Facilities", [P.fay.id]);
  await q("UPDATE hd_teams SET calendar_id = $2 WHERE id = ANY($1)", [made.teams, calendar]);
  invalidateCalendarCache();
  // A step starting hands itself out at the real time of day, so the hours don't hold that back here.
  for (const id of made.teams) await saveTeamAssignment({ ...(await getTeamAssignment(id)), mode: "round_robin", respect_shift: 0, reassign_when_away: 1 }, null);

  const line = (key: string, team_id: number, more: object = {}) => ({ key, kind: "task", title: `Do ${key}`, team_id, where: "line", ...more });
  const ticket = (key: string, team_id: number, more: object = {}) => line(key, team_id, { where: "ticket", ...more });
  const def = workflows.parseWorkflowDefinition({
    steps: [
      { key: "approve", kind: "approval", title: "Approve the hire", approver: { kind: "user", user_id: P.hana.id }, on_decline: "continue", remind_after_hours: 24 },
      line("laptop", T.it, { outputs: [{ key: "serial", label: "Serial number", type: "text", required: true }] }),
      ticket("build", T.it, { due: { field: "start_date", offset_days: -3 }, count: "business" }),
      { key: "meanwhile", kind: "parallel", title: "Meanwhile", steps: [line("account", T.it), ticket("desk", T.fac), line("badge", T.fac)] },
      { key: "wait", kind: "wait", title: "Two days before they start", until: { field: "start_date", offset_days: -2 } },
      { key: "tell", kind: "notify", title: "Nearly there", to: "requester", message: "Laptop {{laptop.serial}} is ready." },
      ticket("car", T.fac, { when: { match: "all", rules: [{ source: "answer", field: "car", op: "is_true" }] } }),
      line("phone", T.it, { assign: { kind: "user", user_id: P.ann.id } }),
      ticket("monitor", T.fac),
      line("plant", T.fac),
      { key: "check", kind: "approval", title: "Ready for day one", approver: { kind: "team", team_id: T.hr }, on_decline: "close" },
      ticket("handover", T.it, { assign: { kind: "step", step_key: "laptop" } }),
      line("firstday", T.hr),
      { key: "done", kind: "finish", title: "All set", csat: false },
    ],
  });
  const meta = await workflows.validateWorkflowMeta({ title: `${STAMP} starter` });
  assert.ok(meta.ok && def.ok, JSON.stringify([meta, def]));
  workflowId = (await workflows.createWorkflow(meta.value, def.value)).id;
  const type = await requestTypes.validateRequestTypeInput({
    title: `${STAMP} starter`,
    team_id: T.hr,
    form: [{ key: "start_date", label: "Start date", type: "date" }, { key: "car", label: "Needs a car", type: "checkbox" }],
    workflow_id: workflowId,
  });
  assert.ok(type.ok, JSON.stringify(type));
  typeId = (await requestTypes.createRequestType(type.value)).id;
  const pub = await workflows.publishWorkflow(workflowId);
  assert.ok(pub.ok, JSON.stringify(pub));
  notify.setAgentDeliverySpyForTests((userId, event, payload) => {
    const who = Object.entries(P).find(([, p]) => p.id === userId)?.[0];
    if (who) told.push(`${who} ${event} ${payload.title}`);
  });
});

after(async () => {
  notify.setAgentDeliverySpyForTests(null);
  email.setHelpdeskTransportForTests(null);
  await q("UPDATE hd_tickets SET workflow_run_id = NULL, parent_ticket_id = NULL WHERE requester_id = $1 OR team_id = ANY($2)", [P.rae.id, made.teams]);
  await q("DELETE FROM hd_request_types WHERE id = $1", [typeId]);
  await q("DELETE FROM hd_workflows WHERE id = $1", [workflowId]);
  await made.cleanUp();
  await q("DELETE FROM hd_calendars WHERE id = $1", [calendar]);
  invalidateCalendarCache();
  await mail?.release(email);
  await pool().end();
});

interface StepRow {
  id: number;
  step_key: string;
  kind: string;
  state: string;
  is_line: boolean;
  owner: number | null;
  task_ticket_id: number | null;
  ticket_status: string | null;
  result: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
}

/** One request and its run, moved on at the moments a test names. */
async function request() {
  // Made without its workflow, which then starts at its moment in June.
  const t = await createTicket(
    { subject: `${STAMP} Kim starts`, body: "Kim starts on the 22nd.", requester: { id: P.rae.id, name: P.rae.name, email: P.rae.email }, team_id: T.hr },
    { silent: true, actorId: P.rae.id, actorName: P.rae.name }
  );
  await q("UPDATE hd_tickets SET request_type_id = $2, form_answers = $3 WHERE id = $1", [t.id, typeId, JSON.stringify({ start_date: "2026-06-22", car: false })]);
  const run = await engine.startWorkflowForRequest(t.id, { now: at(1, 10) });
  assert.ok(run);
  const runId = run.run_id;

  const rows = () =>
    q<StepRow>(
      `SELECT s.id, s.step_key, s.kind, s.state, s.is_line, s.task_ticket_id, t.status AS ticket_status, s.result, CASE WHEN t.id IS NULL THEN s.assignee_id ELSE t.assignee_id END AS owner
         FROM hd_workflow_steps s LEFT JOIN hd_tickets t ON t.id = s.task_ticket_id WHERE s.run_id = $1 ORDER BY s.id`,
      [runId]
    );
  const step = async (key: string) => {
    const s = (await rows()).find((r) => r.step_key === key);
    assert.ok(s, `no step ${key} yet`);
    return s;
  };
  const say = async (key: string, who: Person, now: Date, input: Record<string, unknown>) => {
    const s = await step(key);
    const ref = await stepFor(su(who), s.id);
    assert.ok(ref, `${who.name} can't work ${key}`);
    return s.task_ticket_id ? engine.recordTaskOutcome(su(who), s.task_ticket_id, { outcome: "done", ...input }, { now }) : completeStep(su(who), ref, input, { now });
  };
  return {
    t,
    runId,
    rows,
    step,
    say,
    done: async (key: string, who: Person, now: Date, input: Record<string, unknown> = {}) => {
      const r = await say(key, who, now, input);
      assert.ok(r.ok, `${key}: ${JSON.stringify(r)}`);
    },
    decide: async (key: string, who: Person, decision: "approved" | "declined", now: Date, note = "") => {
      const a = (await q<{ id: number }>("SELECT a.id FROM hd_approvals a JOIN hd_workflow_steps s ON s.id = a.step_id WHERE s.run_id = $1 AND s.step_key = $2 AND a.decision = 'pending'", [runId, key]))[0];
      assert.ok(a, `${key} isn't asked`);
      const r = await engine.decide(a.id, su(who), decision, note, async () => true, { now });
      assert.ok(r.ok, JSON.stringify(r));
    },
    state: async () => (await q<{ state: string }>("SELECT state FROM hd_workflow_runs WHERE id = $1", [runId]))[0].state,
    /** The steps under way, and that no step is there twice or has two tickets. */
    open: async (...keys: string[]) => {
      const all = await rows();
      assert.deepEqual(all.filter((r) => r.state === "active").map((r) => r.step_key).sort(), [...keys].sort());
      assert.equal(new Set(all.map((r) => r.step_key)).size, all.length, "a step is there twice");
      const kids = await q<{ id: number; status: string }>("SELECT id, status FROM hd_tickets WHERE parent_ticket_id = $1", [t.id]);
      for (const k of kids.filter((x) => !["solved", "closed"].includes(x.status))) {
        assert.ok(all.some((r) => r.state === "active" && r.task_ticket_id === k.id), "an open ticket belongs to no open step");
      }
    },
    /** One minute of everything that runs by itself, by two processes at once. */
    minute: (now: Date) =>
      Promise.all([0, 1].flatMap(() => [engine.sweepWorkflows({ now, claim: false, runIds: [runId] }), stepSweep({ now, claim: false, runIds: [runId] })])),
    said: async (kind = "internal") => (await q<{ body: string }>("SELECT replace(body, '\\', '') AS body FROM hd_messages WHERE ticket_id = $1 AND kind = $2 ORDER BY id", [t.id, kind])).map((m) => m.body),
  };
}
type Req = Awaited<ReturnType<typeof request>>;

async function heard(run: () => Promise<unknown>): Promise<string[]> {
  const n = told.length;
  await run();
  return told.slice(n).map((x) => x.split(" ").slice(0, 2).join(" ")).sort();
}
const away = (p: Person, what: string, since: Date) =>
  q("INSERT INTO hd_agent_prefs (user_id, availability, updated_at) VALUES ($1, $2, $3) ON CONFLICT (user_id) DO UPDATE SET availability = $2, updated_at = $3", [p.id, what, since]);
const byId = (id: number | null) => Object.values(P).find((p) => p.id === id)!;

/** From the start to the group: the first approval given, a laptop ordered and built. */
async function toTheGroup(r: Req) {
  await r.decide("approve", P.hana, "approved", at(1, 11));
  await r.done("laptop", P.ann, at(2, 10), { outputs: { serial: "LT-1234" } });
  await r.done("build", P.ben, at(3, 10));
}

test("16 steps to the end, with everything that happens on the way", async () => {
  const r = await request();
  await q("UPDATE hd_tickets SET assignee_id = $2 WHERE id = $1", [r.t.id, P.hana.id]);
  const seen = async () => (await openStepsFor(su(P.hana), [r.t.id])).get(r.t.id)!;
  assert.equal((await seen()).of, 16);
  await r.open("approve");

  // Declined, and the workflow goes on all the same; sent back, it is asked again and approved.
  await r.decide("approve", P.hana, "declined", at(1, 12), "No budget");
  await r.open("laptop");
  assert.ok((await sendBackTo(su(P.hana), r.runId, "approve", "There is budget now", { now: at(1, 14) })).ok);
  await r.open("approve", "laptop");
  await q("UPDATE hd_approvals SET created_at = $2 WHERE run_id = $1 AND decision = 'pending'", [r.runId, at(1, 14)]);
  assert.deepEqual(await heard(() => r.minute(at(2, 13))), []);
  assert.deepEqual(await heard(() => r.minute(at(2, 15))), ["hana approval_needed"], "reminded after a day, once");
  assert.deepEqual(await heard(() => r.minute(at(2, 16))), []);
  await r.decide("approve", P.hana, "approved", at(2, 16));
  await r.open("laptop");
  assert.deepEqual((await r.rows()).filter((s) => s.step_key.startsWith("approve")).map((s) => [s.step_key, s.result.decision]), [["approve~1", "declined"], ["approve", "approved"]], "who said no stays on record");

  // What a step hands over is asked for.
  const miss = await r.say("laptop", P.ann, at(3, 10), {});
  assert.ok(!miss.ok && miss.missing_keys?.[0] === "serial", JSON.stringify(miss));
  await r.done("laptop", P.ann, at(3, 10), { outputs: { serial: "LT-1234" } });
  await r.open("build");

  // Decided ahead: one skipped, one given to a person.
  assert.ok((await skipStepNow(su(P.hana), r.runId, "plant", "Kim has one", { now: at(3, 11) })).ok);
  assert.ok((await planStep(su(P.hana), r.runId, "account", { assignee_id: P.ben.id, due: "2026-06-18" }, { now: at(3, 11) })).ok);
  await r.open("build");

  // Late: due three working days before the 22nd, so the 17th. Once to whoever has it, once to the request's owner.
  const builder = byId((await r.step("build")).owner).name.split(" ")[0].toLowerCase();
  assert.deepEqual(await heard(() => r.minute(at(16, 8))), [], "before hours: nobody");
  assert.deepEqual(await heard(() => r.minute(at(16, 10))), [`${builder} sla_warning`], "the working day before");
  assert.deepEqual(await heard(() => r.minute(at(17, 16))), [], "its day isn't over");
  assert.deepEqual(await heard(() => r.minute(at(18, 10))), [`${builder} sla_breach`, "hana sla_breach"]);
  assert.deepEqual(await heard(() => r.minute(at(18, 11))), []);
  await r.done("build", P.ben, at(18, 11));

  // Side by side: three at once; one can't be done while another finishes, and nothing is lost over it.
  await r.open("account", "desk", "badge");
  assert.equal((await r.step("account")).owner, P.ben.id);
  await r.done("desk", P.fay, at(18, 12), { outcome: "cant_do", note: "No desks left" });
  assert.equal(await r.state(), "blocked");
  await r.done("account", P.ben, at(18, 13));
  assert.ok((await engine.retryStep(su(P.hana), r.runId, "desk", { now: at(18, 14) })).ok);
  await r.open("desk", "badge");
  await r.done("badge", P.fay, at(18, 15));
  await r.open("desk");
  await r.minute(at(18, 16));
  await r.open("desk");
  await r.done("desk", P.fay, at(19, 10));

  // Two days before the 22nd is the 20th: no sooner, and by itself. No car asked for, so no car.
  await r.open("wait");
  assert.equal(await r.state(), "waiting");
  await r.minute(at(19, 23, 59));
  await r.open("wait");
  await r.minute(at(20, 0, 1));
  await r.open("phone");
  assert.equal((await r.step("car")).state, "skipped");
  assert.equal((await r.step("car")).task_ticket_id, null);
  assert.ok((await r.said("public")).concat(await r.said("system")).some((m) => m.includes("LT-1234")), "what the laptop step handed over reaches the message");

  // Its person has been away for more than a working day: the next one, said once.
  assert.equal((await r.step("phone")).owner, P.ann.id);
  await away(P.ann, "away", at(20, 9));
  await r.minute(at(22, 12));
  assert.equal((await r.step("phone")).owner, P.ann.id, "away since the weekend: three working hours");
  assert.deepEqual(await heard(() => r.minute(at(23, 12))), ["ben task_assigned", "hana mention_or_note"]);
  assert.equal((await r.step("phone")).owner, P.ben.id);
  assert.equal((await r.said()).filter((m) => /Ann Lee is away, so "Do phone" went to Ben Okoro/.test(m)).length, 1);
  await away(P.ann, "available", at(23, 13));
  await r.done("phone", P.ben, at(23, 13));

  // Can't be done, on hold, and carried on without by the team that looks after it. The plant was skipped long ago.
  await r.done("monitor", P.fay, at(23, 14), { outcome: "cant_do", note: "Out of stock" });
  await r.open();
  assert.equal(await r.state(), "blocked");
  assert.ok((await engine.skipStep(su(P.hana), r.runId, "monitor", "They bring their own", { now: at(23, 15) })).ok);
  await r.open("check");
  assert.equal((await r.step("plant")).state, "skipped");
  await r.decide("check", P.hana, "approved", at(23, 16));

  // To whoever did the laptop. Done, then sent back: the next one stays open, and the same ticket opens again.
  const handover = await r.step("handover");
  assert.equal(handover.owner, P.ann.id);
  await r.done("handover", P.ann, at(24, 10));
  await r.open("firstday");
  assert.deepEqual(await heard(() => sendBackTo(su(P.hana), r.runId, "handover", "The charger is missing", { now: at(24, 11) })), ["ann task_assigned"]);
  await r.open("handover", "firstday");
  assert.equal((await r.step("handover")).task_ticket_id, handover.task_ticket_id);
  await r.done("handover", P.ann, at(24, 12));
  await r.open("firstday");
  // The same for one that is a line, further back: it stays with who did it, and what came after it isn't done again.
  assert.deepEqual(await heard(() => sendBackTo(su(P.hana), r.runId, "phone", "Wrong number", { now: at(24, 12) })), ["ben task_assigned"]);
  await r.open("phone", "firstday");
  await r.done("phone", P.ben, at(24, 13));
  await r.open("firstday");
  assert.equal(await r.state(), "running");

  await r.done("firstday", P.hana, at(24, 13));
  await r.open();
  assert.equal(await r.state(), "done");
  assert.equal((await q<{ status: string }>("SELECT status FROM hd_tickets WHERE id = $1", [r.t.id]))[0].status, "solved");

  // How it ended, step by step; and nothing stirs afterwards.
  const end = async () => Object.fromEntries((await r.rows()).map((s) => [s.step_key, s.state]));
  const ended = await end();
  assert.deepEqual(ended, {
    "approve~1": "done", approve: "done", laptop: "done", build: "done", account: "done", desk: "done", badge: "done", wait: "done", tell: "done",
    car: "skipped", phone: "done", monitor: "skipped", plant: "skipped", check: "done", handover: "done", firstday: "done", done: "done",
  });
  assert.equal(Object.keys(ended).filter((k) => !k.includes("~")).length, 16);
  assert.deepEqual(await heard(() => r.minute(at(30, 10))), []);
  assert.deepEqual(await end(), ended);
  assert.equal((await r.said("system")).filter((m) => /^Solved by the workflow/.test(m)).length, 1);
  const again = await r.say("firstday", P.hana, at(30, 11), {});
  assert.ok(!again.ok && again.status === 409, JSON.stringify(again));
  assert.equal((await sendBackTo(su(P.hana), r.runId, "laptop", "", { now: at(30, 11) })).ok, false);
});

test("a step's day is its own: another priority, team hours or target doesn't move it", async () => {
  const r = await request();
  await r.decide("approve", P.hana, "approved", at(1, 11));
  await r.done("laptop", P.ann, at(2, 10), { outputs: { serial: "LT-1" } });
  const build = (await r.step("build")).task_ticket_id!;
  const due = async () => new Date((await q<{ resolve_due: string }>("SELECT resolve_due FROM hd_tickets WHERE id = $1", [build]))[0].resolve_due).toISOString();
  assert.equal(await due(), at(17, 17).toISOString(), "three working days before the 22nd, at the close");
  const target = await q<{ id: number }>("INSERT INTO hd_sla_policies (name, priority, first_reply_minutes, resolve_minutes, business_hours) SELECT $1, 'urgent', 30, 240, 1 WHERE NOT EXISTS (SELECT 1 FROM hd_sla_policies WHERE priority = 'urgent') RETURNING id", [STAMP]);
  try {
    for (const priority of ["urgent", "low"] as const) {
      await updateTicket(build, { priority }, { id: P.ann.id, name: P.ann.name }, { silent: true });
      assert.equal(await due(), at(17, 17).toISOString(), priority);
    }
    await recomputeDuesForCalendar(calendar);
    assert.equal(await due(), at(17, 17).toISOString(), "its team's hours changed");
    await updateTicket(build, { team_id: T.fac }, { id: P.ann.id, name: P.ann.name }, { silent: true });
    assert.equal(await due(), at(17, 17).toISOString(), "with another team");
  } finally {
    await q("DELETE FROM hd_sla_policies WHERE id = ANY($1)", [target.map((t) => t.id)]);
  }
});

test("nor does waiting for somebody, and a day picked by hand is the step's own too", async () => {
  const r = await request();
  await r.decide("approve", P.hana, "approved", at(1, 11));
  await r.done("laptop", P.ann, at(2, 10), { outputs: { serial: "LT-1" } });
  const build = (await r.step("build")).task_ticket_id!;
  // The clock of a pause is the real one: a day two months from now.
  const day = new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10);
  const target = await q<{ id: number }>("INSERT INTO hd_sla_policies (name, priority, first_reply_minutes, resolve_minutes, business_hours) SELECT $1, 'normal', 240, 960, 1 WHERE NOT EXISTS (SELECT 1 FROM hd_sla_policies WHERE priority = 'normal') RETURNING id", [STAMP]);
  const wait = async () => {
    const actor = { id: P.ann.id, name: P.ann.name };
    const before = (await getTicketById(build))!.resolve_due;
    await updateTicket(build, { status: "pending" }, actor, { silent: true });
    await q("UPDATE hd_tickets SET sla_paused_at = now() - interval '10 days' WHERE id = $1", [build]);
    const waiting = (await getTicketById(build))!;
    await updateTicket(build, { status: "open" }, actor, { silent: true });
    return { before, label: waiting.due_label, state: waiting.due_state, after: (await getTicketById(build))!.resolve_due };
  };
  try {
    await q("UPDATE hd_tickets SET resolve_due = $2 WHERE id = $1", [build, `${day}T17:00:00Z`]);
    const own = await wait();
    assert.equal(own.after, own.before, "ten days of waiting");
    assert.equal(own.label, "Resolve due in 60d", "and meanwhile it says the day, not Paused");
    assert.equal(own.state, "ok");

    // A step that had no day of its own: its target waits, a day somebody picks doesn't.
    await q("UPDATE hd_tickets SET source_ref = source_ref - 'own_due' WHERE id = $1", [build]);
    const aim = await wait();
    assert.notEqual(aim.after, aim.before);
    assert.equal(aim.label, "Paused");
    const ref = await stepFor(su(P.ann), (await r.step("build")).id);
    assert.ok((await assignStep(su(P.ann), ref!, { due: day })).ok);
    const picked = await wait();
    assert.equal(picked.after, picked.before);
  } finally {
    await q("DELETE FROM hd_sla_policies WHERE id = ANY($1)", [target.map((t) => t.id)]);
  }
});

test("stopped halfway: everything open is called off, whoever had it hears, and nothing starts again", async () => {
  const r = await request();
  await toTheGroup(r);
  await r.open("account", "desk", "badge");
  const open = (await r.rows()).filter((s) => s.state === "active");
  const owners = open.map((s) => `${byId(s.owner).name.split(" ")[0].toLowerCase()} task_cancelled`).sort();
  const got = await heard(() => engine.cancelRun(r.runId, { now: at(4, 10), actorId: P.hana.id, actorName: P.hana.name, note: "They took another job" }));
  assert.deepEqual(got.map((x) => x.split(" ")[0]), owners.map((x) => x.split(" ")[0]), got.join(", "));
  await r.open();
  assert.equal(await r.state(), "cancelled");
  const rows = await r.rows();
  assert.deepEqual(rows.filter((s) => s.state === "cancelled").map((s) => s.step_key).sort(), ["account", "badge", "desk"]);
  assert.equal(rows.find((s) => s.step_key === "desk")!.ticket_status, "closed");
  assert.ok(rows.filter((s) => ["approve", "laptop", "build"].includes(s.step_key)).every((s) => s.state === "done"), "what was done stays done");
  assert.ok((await r.said("system")).some((m) => m.includes("was stopped by Hana Lead") && m.includes("They took another job")));
  // The request itself stays open for its team; the run doesn't come back, late or not.
  assert.notEqual((await q<{ status: string }>("SELECT status FROM hd_tickets WHERE id = $1", [r.t.id]))[0].status, "solved");
  assert.deepEqual(await heard(() => r.minute(at(25, 10))), []);
  assert.equal((await r.rows()).length, rows.length);
  assert.equal((await r.say("badge", P.fay, at(25, 10), {})).ok, false);
  assert.equal((await sendBackTo(su(P.hana), r.runId, "laptop", "", { now: at(25, 10) })).ok, false);
});

test("declined for good at the second approval: the request closes and no later step starts", async () => {
  const r = await request();
  await toTheGroup(r);
  for (const k of ["account", "desk", "badge"]) await r.done(k, k === "account" ? P.ben : P.fay, at(4, 10));
  await r.minute(at(20, 9));
  await r.done("phone", P.ann, at(22, 10));
  await r.done("monitor", P.fay, at(22, 11));
  await r.done("plant", P.fay, at(22, 12));
  await r.open("check");
  await r.decide("check", P.hana, "declined", at(22, 13), "They withdrew");
  await r.open();
  assert.equal(await r.state(), "declined");
  assert.equal((await q<{ status: string }>("SELECT status FROM hd_tickets WHERE id = $1", [r.t.id]))[0].status, "solved");
  await r.minute(at(25, 10));
  assert.ok(!(await r.rows()).some((s) => ["handover", "firstday", "done"].includes(s.step_key)));
});
