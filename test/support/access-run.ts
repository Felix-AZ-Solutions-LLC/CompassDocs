// Runs the access grid (./access-grid) against the routes of one part of the
// app. Everybody tries every method of every route: first those who may not,
// who must be told no and leave the database as it was, then those who may,
// who must get in.

import { ACTORS, MARKER, endWorld, makeWorld, outside, requestAs, tryRoute, type Actor, type Tried, type World } from "./access-world";
import { BODY, QUERY, ROUTES } from "./access-grid";
import { fill } from "./access-params";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { globSync } from "node:fs";
import path from "node:path";

const but = (...out: Actor[]) => ACTORS.filter((a) => !out.includes(a));
const DESK: Actor[] = ["newbie", "agent", "stranger", "lead", "manager", "deskadmin", "admin"];
const without = (from: Actor[], ...out: Actor[]) => from.filter((a) => !out.includes(a));

/** The words a row of the grid may use besides the people themselves (ACTORS). */
const GROUPS: Record<string, Actor[]> = {
  open: [...ACTORS],
  "signed-in": but("nobody", "customer", "token"),
  editors: ["editor", "approver", "admin"],
  approvers: ["approver", "admin"],
  /** Everybody with a desk role, whatever their team. */
  desk: DESK,
  agents: without(DESK, "newbie"),
  /** Of the team that has the ticket, or over every team. */
  team: without(DESK, "stranger"),
  "team-agents": without(DESK, "stranger", "newbie"),
  leads: ["lead", "manager", "deskadmin", "admin"],
  managers: ["manager", "deskadmin", "admin"],
  "desk-admins": ["deskadmin", "admin"],
  none: [],
};

export interface Rule {
  who: Actor[];
  /** The answer those who may get, when it is not a success (the row says why). */
  answer?: number;
}

/** "editors+compliance" → who that is. */
export function people(words: string): Actor[] {
  const who = words.split("+").flatMap((w) => {
    const those = GROUPS[w] ?? (ACTORS.includes(w as Actor) ? [w as Actor] : undefined);
    assert.ok(those, `nobody is called "${w}" in the grid`);
    return those;
  });
  return ACTORS.filter((a) => who.includes(a));
}

/** "GET team; PATCH,DELETE leads" → per method, who may. */
export function rules(row: string): Record<string, Rule> {
  const out: Record<string, Rule> = {};
  for (const part of row.replace(/\([^)]*\)/g, "").split(";")) {
    const m = /^\s*([A-Z,]+) ([\w+-]+)(?:=(\d{3}))?\s*$/.exec(part);
    assert.ok(m, `not a row of the grid: "${part}"`);
    for (const method of m[1].split(",")) out[method] = { who: people(m[2]), answer: m[3] ? Number(m[3]) : undefined };
  }
  return out;
}

const METHODS = ["GET", "HEAD", "OPTIONS", "POST", "PUT", "PATCH", "DELETE"];
const REFUSED = [401, 402, 403, 404];
/** Written by asking, not by changing anything: who is signed in and was seen, and the logs, which name refusals too. */
const NOISE = new Set(["hd_intake_deliveries", "sessions", "plan_active_users", "audit_log", "authz_shadow", "hd_portal_sessions", "hd_portal_contacts"]);

export const addressOf = (file: string) => path.dirname(path.relative("src/app", file));
export const routeFiles = (): string[] => globSync("src/app/**/route.ts").sort();

/** Every table's rows, in few letters: the same twice means nothing was written. */
export async function digest(w: World): Promise<Record<string, string>> {
  const tables = (await w.q("SELECT table_name AS t FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'")).map((r) => String(r.t));
  const out: Record<string, string> = {};
  for (const t of tables) if (!NOISE.has(t)) out[t] = String((await w.q(`SELECT md5(coalesce(string_agg(x::text, '|' ORDER BY x::text), '')) AS d FROM ${t} x`))[0].d);
  return out;
}

const brief = (r: Tried) => `${r.status} ${r.text.slice(0, 300)}`;

/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports */
export const load = (f: string) => require(path.resolve(f)) as Record<string, any>;
/* eslint-enable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports */

/** This person tries this method of this route. */
export async function tryDoor(w: World, who: Actor, method: string, f: string, address: string, hidden = false): Promise<Tried> {
  const key = `${method} ${address}`;
  const { url, params } = fill(w, address, hidden);
  const cloud = CLOUD.test(address);
  if (cloud) process.env.COMPASSDOCS_CLOUD = "1";
  try {
    const query = QUERY[key];
    const body = BODY[key];
    return await tryRoute(await requestAs(w, who, method, url + (query ? `?${typeof query === "function" ? query(w) : query}` : ""), typeof body === "function" ? body(w) : body), load(f)[method], params);
  } finally {
    if (cloud) delete process.env.COMPASSDOCS_CLOUD;
  }
}

/** `mine`: which addresses this file's run takes. */
export function runGrid(mine: (address: string) => boolean): void {
  let w: World;
  before(async () => {
    w = await makeWorld();
  });
  after(endWorld);

  const files = routeFiles().filter((f) => mine(addressOf(f)));
  const grid = files.map((f) => ({ f, address: addressOf(f) })).filter(({ address }) => ROUTES[address]);

  test("every route and method has a line in the grid", () => {
    for (const { f, address } of files.map((f) => ({ f, address: addressOf(f) }))) {
      assert.ok(ROUTES[address], `${address} is new: say who may use it in ROUTES (test/support/access-grid.ts)`);
      const has = METHODS.filter((m) => typeof load(f)[m] === "function");
      assert.deepEqual(Object.keys(rules(ROUTES[address])).sort(), has.sort(), `${address}: its methods, and who may use each, in ROUTES`);
    }
    for (const a of Object.keys(ROUTES)) if (mine(a)) assert.ok(files.some((f) => addressOf(f) === a), `${a} is in ROUTES and no longer in src/app`);
  });

  /** Everybody the grid lets in, one method after the other. */
  async function letIn(methods: string[], addresses = grid): Promise<void> {
    const wrong: string[] = [];
    for (const { f, address } of addresses) {
      for (const [method, { who, answer }] of Object.entries(rules(ROUTES[address]))) {
        if (!methods.includes(method)) continue;
        let done = false;
        for (const actor of who) {
          const r = await tryDoor(w, actor, method, f, address);
          const ok = answer
            ? r.status === answer
            : method === "GET"
              ? r.status < 400
              : // What was asked may be wrong or come too late; who asked is not. And what one of them took away is gone for the next.
                r.status < 500 && (!REFUSED.includes(r.status) || (r.status === 404 && done));
          if (!ok) wrong.push(`${method} ${address}: ${actor} gets ${brief(r)}`);
          if (r.status < 400) done = true;
        }
      }
    }
    assert.deepEqual(wrong, []);
  }

  // First of all: some lists are made the first time somebody opens them.
  test("whoever may read is let in", () => letIn(["GET", "HEAD", "OPTIONS"]));

  test("whoever may not is refused, is told nothing, and changes nothing", async () => {
    const wrong: string[] = [];
    const start = await digest(w);
    for (const { f, address } of grid) {
      for (const [method, { who }] of Object.entries(rules(ROUTES[address]))) {
        for (const actor of ACTORS) {
          if (who.includes(actor)) continue;
          const r = await tryDoor(w, actor, method, f, address);
          if (!REFUSED.includes(r.status)) wrong.push(`${method} ${address}: ${actor} is not refused: ${brief(r)}`);
          else if (r.text.includes(MARKER)) wrong.push(`${method} ${address}: ${actor} is refused and told ${r.text.slice(0, 300)}`);
        }
      }
    }
    const end = await digest(w);
    for (const t of Object.keys(start)) if (start[t] !== end[t]) wrong.push(`refused requests changed ${t}`);
    assert.deepEqual(wrong, []);
  });

  test("a document, a space or a file in a private space is not there for those it isn't shared with", async () => {
    const wrong: string[] = [];
    for (const { f, address } of grid) {
      if (!HIDDEN.test(address)) continue;
      for (const method of Object.keys(rules(ROUTES[address]))) {
        for (const actor of ["nobody", "customer", "viewer", "editor", "agent"] as const) {
          const r = await tryDoor(w, actor, method, f, address, true);
          if (!REFUSED.includes(r.status) || r.text.includes(MARKER)) wrong.push(`${method} ${address}: ${actor} gets ${brief(r)}`);
        }
      }
    }
    assert.deepEqual(wrong, []);
  });

  test("whoever may write is let in", () => letIn(["POST", "PUT", "PATCH"]));

  test("whoever may delete is let in", async () => {
    await w.again();
    // A part before the whole, and last what others hang from: a ticket, a document, a dashboard, and the team, whose going takes the manager's say with it.
    const size = (a: string) => (/^api\/(helpdesk\/tickets\/\[number\]|helpdesk\/analytics\/dashboards\/\[id\]|helpdesk\/admin\/teams\/\[id\]|documents\/\[id\])$/.test(a) ? 0 : a.split("/").length);
    await letIn(["DELETE"], [...grid].sort((a, b) => size(b.address) - size(a.address)));
  });

  test("nothing was called outside this machine", () => {
    assert.deepEqual([...new Set(outside)].filter((h) => !KNOWN_OUTSIDE.includes(h)), []);
  });
}

/** Only CompassDocs Cloud has these: everywhere else they answer 404 to everyone. */
const CLOUD = /^api\/(admin\/(plan|workspace-export|support)|plan|support)(\/|$)/;
/** Addresses of a document, a space or what hangs from one. */
const HIDDEN = /^api\/(documents|spaces|attachments|comments|change-requests|suggestions|analytics\/doc|v1\/documents)\/\[/;
/** The update check asks GitHub for the newest version, and diagnostics its status page whether the internet is there (lib/diagnostics.ts). Both are told the network is down. */
const KNOWN_OUTSIDE = ["api.github.com", "www.githubstatus.com"];
