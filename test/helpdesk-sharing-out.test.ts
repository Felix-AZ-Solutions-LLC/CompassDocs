// Sharing work out (RELEASE-TESTING.md 9.4): every setting a team can have,
// against everyone free, away, offline, paused, at their limit and nobody
// there, in hours and out, for each way work reaches a team: a new ticket, a
// ticket moved to it, a workflow step with its own ticket, and one that is a
// line. Each has an owner who may have it, or waits and says why; and what
// waited gets one when people are back. Then the same for every kind of
// assignment rule. Who may take it is worked out here from the settings, not
// asked of the code under test.
//   npx tsx --tsconfig ./tsconfig.test.json --test test/helpdesk-sharing-out.test.ts

import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import { people, stamp } from "./support/help-harness";
import { lockWorkspaceMail, type WorkspaceMailLock } from "./support/mail-lock";
import { pool, getSetting } from "../src/lib/db";
import { assignmentSweep, assignTicket } from "../src/lib/helpdesk/assignment/engine";
import { addOverride, assignmentReady, createRule, deleteRule, getTeamAssignment, saveTeamAssignment } from "../src/lib/helpdesk/assignment/store";
import { validateRuleInput, validateTeamAssignment, type HdAssignRuleInput, type HdAssignmentRule, type HdTeamAssignment } from "../src/lib/helpdesk/assignment/shared";
import { invalidateCalendarCache } from "../src/lib/helpdesk/calendars";
import { createTicket, updateTicket } from "../src/lib/helpdesk/tickets";
import * as workflows from "../src/lib/helpdesk/workflows";
import * as requestTypes from "../src/lib/helpdesk/request-types";
import * as email from "../src/lib/helpdesk/email";
import type { HdRole } from "../src/lib/helpdesk/roles-shared";

const STAMP = stamp("sharing");
const made = people(STAMP);

type State = "free" | "away" | "offline" | "paused" | "full";
const WHO = ["ann", "ben", "lee", "nia"] as const;
type Key = (typeof WHO)[number];
const ROLE: Record<Key, HdRole> = { ann: "agent", ben: "agent", lee: "team_lead", nia: "newbie" };
const NAME: Record<Key, string> = { ann: "Ann", ben: "Ben", lee: "Lee", nia: "Nia" };
const id = {} as Record<Key, number>;
let asker = 0;

/** The team under test, one with nobody in it, and the one requests land in first. */
const team = { desk: 0, empty: 0, front: 0 };
const calendar = { open: 0, shut: 0 };
const LIMIT = 2;

const EVERYONE = (s: State): Record<Key, State> => ({ ann: s, ben: s, lee: s, nia: s });
const PEOPLE: Record<string, Record<Key, State>> = {
  "everyone free": EVERYONE("free"),
  "one away, one at the limit": { ann: "away", ben: "free", lee: "full", nia: "free" },
  "only the lead free": { ann: "offline", ben: "paused", lee: "free", nia: "away" },
  "everyone away": EVERYONE("away"),
  "everyone offline": EVERYONE("offline"),
  "everyone paused": EVERYONE("paused"),
  "everyone at the limit": EVERYONE("full"),
  "each for a reason of their own": { ann: "away", ben: "full", lee: "paused", nia: "offline" },
};

const MODES = ["manual", "round_robin", "load_balanced"] as const;
const SETTINGS = MODES.flatMap((mode) =>
  (["available", "available_or_away"] as const).flatMap((eligible) =>
    [0, 1].flatMap((respect_shift) =>
      [null, LIMIT].flatMap((max_open_per_agent) =>
        ([["agent", "team_lead"], ["newbie"]] as HdRole[][]).map((include_roles) => ({ mode, eligible, respect_shift, max_open_per_agent, include_roles }))
      )
    )
  )
);

let typeId = 0;
let workflowId = 0;
let mail: WorkspaceMailLock | null = null;
const q = async <T = Record<string, unknown>>(sql: string, args: unknown[] = []) => (await pool().query(sql, args)).rows as T[];

before(async () => {
  mail = await lockWorkspaceMail("shared");
  email.setHelpdeskTransportForTests(async () => {});
  await getSetting("__schema_bootstrap__");
  await assignmentReady();
  for (const k of WHO) {
    id[k] = (await made.person(k, `${NAME[k]} ${k.toUpperCase()}`)).id;
    await q("INSERT INTO hd_agent_roles (user_id, role) VALUES ($1, $2)", [id[k], ROLE[k]]);
  }
  asker = (await made.person("asker", "Rae Asker")).id;
  for (const k of ["open", "shut"] as const) {
    const week = Array.from({ length: 7 }, () => (k === "open" ? [{ start: "00:00", end: "24:00" }] : []));
    calendar[k] = (await q<{ id: number }>("INSERT INTO hd_calendars (name, timezone, schedule) VALUES ($1, 'UTC', $2) RETURNING id", [`${STAMP} ${k}`, JSON.stringify(week)]))[0].id;
  }
  team.desk = await made.team("Desk", WHO.map((k) => id[k]));
  team.empty = await made.team("Empty", []);
  team.front = await made.team("Front", []);
  const meta = await workflows.validateWorkflowMeta({ title: `${STAMP} flow` });
  const def = workflows.parseWorkflowDefinition({
    steps: [
      {
        key: "both",
        kind: "parallel",
        title: "Side by side",
        steps: [
          { key: "ticket", kind: "task", title: "With a ticket", team_id: team.desk, where: "ticket" },
          { key: "line", kind: "task", title: "As a line", team_id: team.desk, where: "line" },
        ],
      },
      { key: "done", kind: "finish", title: "Solve", csat: false },
    ],
  });
  assert.ok(meta.ok && def.ok, JSON.stringify([meta, def]));
  workflowId = (await workflows.createWorkflow(meta.value, def.value)).id;
  const type = await requestTypes.validateRequestTypeInput({ title: `${STAMP} type`, team_id: team.front, form: [], workflow_id: workflowId });
  assert.ok(type.ok, JSON.stringify(type));
  typeId = (await requestTypes.createRequestType(type.value)).id;
  const pub = await workflows.publishWorkflow(workflowId);
  assert.ok(pub.ok, JSON.stringify(pub));
});

async function clear() {
  await q("UPDATE hd_tickets SET workflow_run_id = NULL, parent_ticket_id = NULL WHERE requester_id = $1 OR team_id = ANY($2)", [asker, made.teams]);
  await q("DELETE FROM hd_tickets WHERE requester_id = $1 OR team_id = ANY($2)", [asker, made.teams]);
}

after(async () => {
  email.setHelpdeskTransportForTests(null);
  await clear();
  await q("DELETE FROM hd_request_types WHERE id = $1", [typeId]);
  await q("DELETE FROM hd_workflows WHERE id = $1", [workflowId]);
  await made.cleanUp();
  await q("DELETE FROM hd_calendars WHERE id = ANY($1)", [Object.values(calendar)]);
  invalidateCalendarCache();
  await mail?.release(email);
  await pool().end();
});

/** The people as `state` says, with nothing else open. */
async function put(state: Record<Key, State>) {
  for (const k of WHO) {
    const s = state[k];
    await q(
      `INSERT INTO hd_agent_prefs (user_id, availability, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (user_id) DO UPDATE SET availability = EXCLUDED.availability, updated_at = now()`,
      [id[k], s === "away" || s === "offline" ? s : "available"]
    );
    await q(
      `INSERT INTO hd_assignment_members (team_id, user_id, paused) VALUES ($1, $2, $3) ON CONFLICT (team_id, user_id) DO UPDATE SET paused = EXCLUDED.paused`,
      [team.desk, id[k], s === "paused" ? 1 : 0]
    );
    if (s === "full") {
      await q("INSERT INTO hd_tickets (subject, requester_id, team_id, assignee_id, status) SELECT 'Busy', $1, $2, $3, 'open' FROM generate_series(1, $4)", [asker, team.front, id[k], LIMIT]);
    }
  }
}

async function set(patch: Partial<HdTeamAssignment>, hours: keyof typeof calendar, teamId = team.desk) {
  const v = validateTeamAssignment(patch as Record<string, unknown>, await getTeamAssignment(teamId));
  assert.ok(v.ok, JSON.stringify(v));
  await saveTeamAssignment(v.value, null);
  await q("UPDATE hd_teams SET calendar_id = $2 WHERE id = $1", [teamId, calendar[hours]]);
  invalidateCalendarCache();
}

/** Open work each: a ticket counts 1, a step that is a line a quarter (what the Assignment page says). */
async function loads(): Promise<Record<Key, number>> {
  const out = {} as Record<Key, number>;
  for (const k of WHO) {
    out[k] = Number(
      (
        await q<{ n: string }>(
          `SELECT (SELECT count(*) FROM hd_tickets WHERE assignee_id = $1 AND status NOT IN ('solved', 'closed'))
                + (SELECT count(*) * 0.25 FROM hd_workflow_steps WHERE assignee_id = $1 AND is_line AND state = 'active') AS n`,
          [id[k]]
        )
      )[0].n
    );
  }
  return out;
}

const count = (n: number) => n.toFixed(2).replace(/\.?0+$/, "");

/** Why each can't have it now ('' = can), by the settings as the page explains them. */
function whyNot(s: Partial<HdTeamAssignment>, state: Record<Key, State>, hours: string, load: Record<Key, number>, minRole?: HdRole): Record<Key, string> {
  const rank: HdRole[] = ["newbie", "agent", "team_lead", "manager", "admin"];
  const label: Partial<Record<HdRole, string>> = { newbie: "Newbie", agent: "Agent", team_lead: "Team lead" };
  const out = {} as Record<Key, string>;
  for (const k of WHO) {
    const role = ROLE[k];
    const taken = minRole ? rank.indexOf(role) >= rank.indexOf(minRole) : s.include_roles!.includes(role);
    out[k] = !taken
      ? minRole && role !== "newbie" ? `is below ${label[minRole]}` : `is a ${label[role]}, not included`
      : state[k] === "paused" ? "paused auto-assign"
      : state[k] === "offline" ? "is offline"
      : state[k] === "away" && s.eligible === "available" ? "is away"
      : hours === "shut" && s.respect_shift ? "is off shift"
      : s.max_open_per_agent && load[k] >= s.max_open_per_agent ? `has ${count(load[k])} open tickets (the limit is ${s.max_open_per_agent})`
      : "";
  }
  return out;
}

interface Landed {
  owner: number | null;
  /** What the desk says about a ticket that waits; a line only says that it waits. */
  reason: string | null;
  waiting: boolean;
  method: string | null;
  notes: string[];
}
type Thing = { way: string; ticket?: number; step?: number };

async function landed(t: Thing): Promise<Landed> {
  if (t.step) {
    const s = (await q<{ assignee_id: number | null; waiting: boolean; method: string | null }>(
      "SELECT assignee_id, queued_since IS NOT NULL AS waiting, (SELECT method FROM hd_assignment_log WHERE step_id = s.id ORDER BY id DESC LIMIT 1) AS method FROM hd_workflow_steps s WHERE id = $1",
      [t.step]
    ))[0];
    return { owner: s.assignee_id, waiting: s.waiting, reason: null, method: s.method, notes: [] };
  }
  const r = (await q<{ assignee_id: number | null; waiting: boolean; queued_reason: string; method: string | null; notes: string[] }>(
    `SELECT t.assignee_id, coalesce(a.queued_since IS NOT NULL, false) AS waiting, coalesce(a.queued_reason, '') AS queued_reason,
            (SELECT method FROM hd_assignment_log WHERE ticket_id = t.id AND step_id IS NULL ORDER BY id DESC LIMIT 1) AS method,
            (SELECT coalesce(array_agg(replace(body, '\\', '') ORDER BY id), '{}') FROM hd_messages WHERE ticket_id = t.id AND kind = 'internal') AS notes
       FROM hd_tickets t LEFT JOIN hd_assignment_ticket a ON a.ticket_id = t.id WHERE t.id = $1`,
    [t.ticket]
  ))[0];
  return { owner: r.assignee_id, waiting: r.waiting, reason: r.queued_reason, method: r.method, notes: r.notes };
}

const quiet = { silent: true, actorId: null, actorName: "Test" };
const from = () => ({ id: asker, name: "Rae Asker", email: `asker@${STAMP}.corp.test` });
const ask = (teamId: number, subject = "Printer") => createTicket({ subject: `${STAMP} ${subject}`, body: "It stopped.", requester: from(), team_id: teamId }, quiet);

const ARRIVALS: Record<string, () => Promise<Thing[]>> = {
  new: async () => [{ way: "new ticket", ticket: (await ask(team.desk)).id }],
  moved: async () => {
    const t = await ask(team.front);
    await updateTicket(t.id, { team_id: team.desk }, { id: null, name: "Test" }, quiet);
    return [{ way: "moved ticket", ticket: t.id }];
  },
  steps: async () => {
    const t = await createTicket({ subject: `${STAMP} starter`, body: "New starter.", requester: from(), request_type_id: typeId, answers: {} }, quiet);
    const s = await q<{ id: number; step_key: string; task_ticket_id: number | null }>(
      "SELECT s.id, s.step_key, s.task_ticket_id FROM hd_workflow_steps s JOIN hd_workflow_runs r ON r.id = s.run_id WHERE r.ticket_id = $1 AND s.step_key IN ('ticket', 'line') ORDER BY s.id",
      [t.id]
    );
    assert.equal(s.length, 2);
    return [
      { way: "step with a ticket", ticket: s.find((x) => x.step_key === "ticket")!.task_ticket_id! },
      { way: "step that is a line", step: s.find((x) => x.step_key === "line")!.id },
    ];
  },
};

/** It waits, and each reason given is a true one: up to three people, then how many more. */
function waitsAndSaysWhy(at: string, got: Landed, why: Record<Key, string>, outside: boolean, line: boolean) {
  assert.equal(got.owner, null, `${at}: nobody could take it, yet it has an owner`);
  assert.ok(got.waiting, `${at}: nobody could take it, and it isn't waiting to be given out`);
  if (line) return;
  const said = outside
    ? "The team is outside its office hours"
    : got.reason!.split("; ").map((part) => {
        const more = /^(\d+) more$/.exec(part);
        if (more) return assert.equal(Number(more[1]), WHO.length - 3, at), part;
        const k = WHO.find((x) => part.startsWith(`${NAME[x]} `));
        assert.ok(k && part === `${NAME[k]} ${why[k]}`, `${at}: says “${part}”, which isn't so (${JSON.stringify(why)})`);
        return part;
      }).join("; ");
  assert.equal(got.reason, said, at);
  assert.equal(got.notes.filter((n) => n === `No one available; waiting in the queue. (${said}.)`).length, 1, `${at}: one note says so: ${got.notes.join(" | ")}`);
}

/**
 * New tickets meet every combination. A moved ticket and a step find their owner by the same settings, and a workflow is
 * ten times the work to start, so they meet a part of them, chosen so that every two settings still meet in every way.
 */
function meets(way: string, s: (typeof SETTINGS)[number], hours: string): boolean {
  if (way === "new") return true;
  const [e, r, c, h, m] = [s.eligible === "available", s.respect_shift === 1, s.max_open_per_agent !== null, hours === "open", s.mode === "round_robin"].map(Number);
  if (way === "moved") return (e + r + c + h + m + Number(s.include_roles.includes("newbie"))) % 2 === 0;
  return s.include_roles.includes("agent") && (e + r + m) % 2 === 0 && (c + h + m) % 2 === 0;
}

const outsideHours = (why: Record<Key, string>) => Object.values(why).every((w) => w === "is off shift");

describe("every setting of a team, for each way work reaches it", () => {
  for (const [people, state] of Object.entries(PEOPLE)) {
    test(people, async () => {
      for (const s of SETTINGS) {
        for (const hours of ["open", "shut"] as const) {
          await clear();
          await put(state);
          await set(s, hours);
          const all: Thing[] = [];
          for (const [name, arrive] of Object.entries(ARRIVALS)) {
            if (!meets(name, s, hours)) continue;
            const load = await loads();
            const why = whyNot(s, state, hours, load);
            const can = WHO.filter((k) => !why[k]);
            const things = await arrive();
            all.push(...things);
            for (const t of things) {
              const at = `${people}, ${JSON.stringify(s)}, ${hours}: ${t.way}`;
              const got = await landed(t);
              if (s.mode === "manual") {
                assert.deepEqual([got.owner, got.waiting, got.method], [null, false, null], `${at}: the team shares out by hand`);
              } else if (can.length) {
                const who = WHO.find((k) => id[k] === got.owner);
                // The second step is given out after the first, which may have been somebody's last.
                assert.ok(who ? can.includes(who) : name === "steps" && s.max_open_per_agent, `${at}: went to ${who ?? "nobody"}, could have gone to ${can.join(", ")}; ${got.reason}`);
                if (!who) continue;
                assert.equal(got.method, s.mode, at);
                assert.equal(got.waiting, false, at);
                if (s.mode === "load_balanced" && name !== "steps") assert.equal(load[who], Math.min(...can.map((k) => load[k])), `${at}: went to ${who}, who had more open than another: ${JSON.stringify(load)}`);
                if (t.ticket) assert.ok(got.notes.some((n) => n.startsWith(`Assigned to ${NAME[who]} `)), `${at}: ${got.notes.join(" | ")}`);
              } else {
                waitsAndSaysWhy(at, got, why, outsideHours(why), Boolean(t.step));
              }
            }
          }
          // Everyone is back: whatever waited has an owner after the next sweep, and by hand stays by hand.
          const before = await Promise.all(all.map(landed));
          if (s.mode !== "manual" && !before.some((x) => x.waiting)) continue;
          await put(EVERYONE("free"));
          await set({ max_open_per_agent: null }, "open");
          await assignmentSweep(new Date(Date.now() + 1000), { teamIds: [team.desk] });
          for (const t of all) {
            const got = await landed(t);
            const who = WHO.find((k) => id[k] === got.owner);
            const at = `${people}, ${JSON.stringify(s)}, ${hours}: ${t.way}, once everyone is back`;
            if (s.mode === "manual") assert.equal(got.owner, null, at);
            else assert.ok(who && s.include_roles.includes(ROLE[who]), `${at}: ${who ?? "nobody"} has it; ${got.reason}`);
            assert.equal(got.waiting, false, at);
          }
        }
      }
    });
  }

  test("turns: with everyone free, tickets, moves and steps share one order", async () => {
    await clear();
    await put(EVERYONE("free"));
    await set({ mode: "round_robin", include_roles: ["agent", "team_lead"], max_open_per_agent: null }, "open");
    const got: (string | undefined)[] = [];
    for (const arrive of [ARRIVALS.new, ARRIVALS.moved, ARRIVALS.steps, ARRIVALS.new, ARRIVALS.moved]) {
      const owners = await Promise.all((await arrive()).map(async (t) => (await landed(t)).owner));
      got.push(...owners.map((o) => WHO.find((k) => id[k] === o)));
    }
    const first = got.indexOf("ann");
    assert.deepEqual(got, Array.from({ length: 6 }, (_, i) => ["ann", "ben", "lee"][(i - first + 3) % 3]), got.join(", "));
  });

  test("a team with nobody in it says so", async () => {
    for (const mode of ["round_robin", "load_balanced"] as const) {
      await set({ mode }, "open", team.empty);
      const got = await landed({ way: "new ticket", ticket: (await ask(team.empty)).id });
      assert.deepEqual([got.owner, got.waiting, got.reason], [null, true, "The team has nobody in it"]);
    }
  });
});

describe("every kind of assignment rule", () => {
  const rules: HdAssignmentRule[] = [];
  let skill = 0;
  before(async () => {
    skill = (await q<{ id: number }>("INSERT INTO hd_skills (name) VALUES ($1) RETURNING id", [`${STAMP} Macs`]))[0].id;
    for (const k of ["ann", "lee"] as const) await q("INSERT INTO hd_agent_skills (user_id, skill_id) VALUES ($1, $2)", [id[k], skill]);
  });
  after(async () => {
    for (const r of rules) await deleteRule(r.id);
    await q("DELETE FROM hd_skills WHERE id = $1", [skill]);
  });

  async function only(action: Record<string, unknown>) {
    for (const r of rules.splice(0)) await deleteRule(r.id);
    const v = validateRuleInput({ name: "Macs", scope_team_id: team.desk, conditions: { match: "all", rules: [{ field: "subject", op: "contains", value: [STAMP] }] }, action });
    assert.ok(v.ok, JSON.stringify(v));
    rules.push(await createRule(v.value as HdAssignRuleInput, null));
  }

  for (const [people, state] of Object.entries(PEOPLE)) {
    test(people, async () => {
      for (const mode of MODES) {
        for (const hours of ["open", "shut"] as const) {
          const s = { mode, eligible: "available" as const, respect_shift: 1, max_open_per_agent: LIMIT, include_roles: ["agent", "team_lead"] as HdRole[] };
          /** What a rule's ticket came to, and why each person could or couldn't have it. */
          const run = async (action: Record<string, unknown>, minRole?: HdRole) => {
            await clear();
            await put(state);
            await set(s, hours);
            await only(action);
            const why = whyNot(s, state, hours, await loads(), minRole);
            const got = await landed({ way: "new ticket", ticket: (await ask(team.desk)).id });
            return { got, why, can: WHO.filter((k) => !why[k]), who: WHO.find((k) => id[k] === got.owner), at: `${people}, ${mode}, ${hours}, ${JSON.stringify(action)}` };
          };
          const waits = (r: Awaited<ReturnType<typeof run>>) => waitsAndSaysWhy(r.at, r.got, r.why, outsideHours(r.why), false);

          // In turn, or to whoever has least, whatever the team does by itself.
          for (const [assign, method] of [["round_robin_in_team", "round_robin"], ["load_balanced_in_team", "load_balanced"]] as const) {
            for (const min_role of [undefined, "team_lead"] as const) {
              const r = await run({ assign, ...(min_role ? { min_role } : {}) }, min_role);
              if (!r.can.length) waits(r);
              else assert.ok(r.who && r.can.includes(r.who) && r.got.method === method, `${r.at}: ${r.who} by ${r.got.method}, could be ${r.can}`);
            }
          }
          // A person by name: theirs wherever they are; someone who can't work here: the team's own way.
          const named = await run({ assign: "user", user_id: id.ben });
          assert.deepEqual([named.who, named.got.method], ["ben", "rule"], named.at);
          const stranger = await run({ assign: "user", user_id: asker });
          if (mode === "manual") {
            assert.equal(stranger.got.owner, null, stranger.at);
            assert.ok(stranger.got.notes.some((n) => /names someone who can't take this team's tickets, so it waits in the queue/.test(n)), stranger.got.notes.join(" | "));
          } else if (!stranger.can.length) waits(stranger);
          else assert.ok(stranger.who && stranger.can.includes(stranger.who) && stranger.got.notes.some((n) => /The rule's person can't take this team's tickets/.test(n)), stranger.at);
          // On call: nobody on the rota, then somebody.
          const nobody = await run({ assign: "on_call" });
          assert.deepEqual([nobody.got.owner, nobody.got.waiting, nobody.got.reason], [null, true, "Nobody is on call right now"], nobody.at);
          await addOverride(team.desk, id.lee, new Date(Date.now() - 60_000), new Date(Date.now() + 3_600_000), null);
          const call = await run({ assign: "on_call" });
          assert.deepEqual([call.who, call.got.method], ["lee", "on_call"], call.at);
          await q("DELETE FROM hd_on_call WHERE team_id = $1", [team.desk]);
          // A skill: Ann and Lee have it. Nobody with it free: wait for them, or the team's own way.
          for (const fallback of ["queue", "team"] as const) {
            const r = await run({ assign: "skills", skills: { language: null, skill_ids: [skill], fallback } });
            const able: Key[] = r.can.filter((k) => k === "ann" || k === "lee");
            if (able.length) assert.ok(r.who && able.includes(r.who) && r.got.method === "skills", `${r.at}: ${r.who} by ${r.got.method}, could be ${able}`);
            else if (fallback === "team" && mode !== "manual" && r.can.length) assert.ok(r.who && r.can.includes(r.who) && r.got.method === mode, `${r.at}: ${r.who} by ${r.got.method}`);
            else {
              assert.deepEqual([r.got.owner, r.got.waiting], [null, true], r.at);
              assert.match(r.got.reason!, outsideHours(r.why) ? /outside its office hours/ : mode !== "manual" && fallback === "team" ? /^(Ann|Ben|Lee|Nia) / : /^Nobody who .*Macs.* is available \((Ann|Lee) /, `${r.at}: ${r.got.reason}`);
            }
          }
          // Left for a person to pick up: it says which rule did.
          const left = await run({ assign: "leave_unassigned" });
          assert.deepEqual([left.got.owner, left.got.waiting, left.got.notes.at(-1)], [null, false, "Rule “Macs” left it in the queue."], left.at);
          // No word on who: the team's own way, as without a rule.
          const own = await run({ assign: "team_mode", add_tags: ["mac"] });
          if (mode === "manual") assert.deepEqual([own.got.owner, own.got.waiting], [null, false], own.at);
          else if (!own.can.length) waits(own);
          else assert.ok(own.who && own.can.includes(own.who) && own.got.method === mode, own.at);
        }
      }
    });
  }

  test("asked again by an agent, it goes to another or stays, and never vanishes", async () => {
    await only({ assign: "round_robin_in_team" });
    await clear();
    await put(PEOPLE["only the lead free"]);
    await set({ mode: "round_robin", eligible: "available", respect_shift: 0, max_open_per_agent: null, include_roles: ["agent", "team_lead"] }, "open");
    const t = await ask(team.desk);
    assert.equal((await landed({ way: "", ticket: t.id })).owner, id.lee);
    await assignTicket(t.id, { trigger: "manual_request" });
    assert.equal((await landed({ way: "", ticket: t.id })).owner, id.lee);
    await put(EVERYONE("away"));
    const r = await assignTicket(t.id, { trigger: "agent_away" });
    assert.equal((await landed({ way: "", ticket: t.id })).owner, id.lee, "nobody to take it: it stays theirs");
    assert.match(r.reason, /^Nobody else can take it: .*is away/);
  });
});
