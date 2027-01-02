// A licence over its whole life (RELEASE-TESTING.md 11.5): added, renewed
// late, run out, removed, added again, and a workspace that has outgrown it.
// What needs a licence stops and says so, by every route and by every front
// door; everything else goes on; nothing is lost; and with the licence back
// everything opens again.
//
// The workspace, the people and the addresses are the access grid's
// (test/support/access-world.ts), so a route added later is in this test the
// day it has its line in the grid. The licence is the real one
// (test/support/real-licence.ts).
//
// What a key's numbers mean is in license-agents, the agent limit's own rules
// in helpdesk-agent-limit, and the cloud's licence in license-pull.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/licence-round.test.ts

import { endWorld, makeWorld, requestAs, tryPage, tryRoute, type Actor, type World } from "./support/access-world";
import { withRequest } from "./support/route-harness";
import { licenceKey } from "./support/real-licence";
import { ROUTES } from "./support/access-grid";
import { fill } from "./support/access-params";
import { addressOf, digest, load, routeFiles, rules, tryDoor } from "./support/access-run";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";

let w: World;
before(async () => {
  w = await makeWorld();
});
after(endWorld);

/** Needs a licence. Handbooks don't: only confirming one does. The customer portal is part of the helpdesk. */
const LICENSED = /^(api\/(helpdesk|training|compliance|admin\/compliance)(\/|$)|api\/todo\/remind-overdue$|api\/documents\/\[id\]\/(ack|ack-settings|acknowledgements)$|api\/handbooks\/\[id\]\/(confirm|people)(\/|$)|\(portal\)\/support\/api\/)/;
const PORTAL = /^\(portal\)/;
const SAYS = /not included in your licen[sc]e/;

const routes = routeFiles()
  .map((f) => ({ f, address: addressOf(f) }))
  .filter(({ address }) => ROUTES[address]);

async function ask(method: string, url: string, file: string, body?: unknown, params: Record<string, unknown> = {}, who: Actor = "admin") {
  const r = await tryRoute(await requestAs(w, who, method, url, body), load(`src/app/${file}/route.ts`)[method], params);
  return { status: r.status, body: JSON.parse(r.text) };
}
const licence = (method: string, body?: unknown) => ask(method, "/api/admin/license", "api/admin/license", body);
async function add(key: string): Promise<string> {
  const r = await licence("PATCH", { license_key: key });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.state.status;
}

/** Every read of the app by somebody who may: what it answers. */
async function reads(which: (address: string) => boolean = () => true): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const { f, address } of routes) {
    const { who, answer } = rules(ROUTES[address]).GET ?? { who: [] };
    // (A row with an answer of its own has nothing to open in this workspace: the cloud's, an export's.)
    if (!who.length || answer || !which(address)) continue;
    const r = await tryDoor(w, who[who.length - 1], "GET", f, address);
    out[address] = r.status < 400 ? "open" : SAYS.test(r.text) ? `${r.status}, and says so` : `${r.status} ${r.text.slice(0, 200)}`;
  }
  return out;
}
const needsOne = (address: string) => LICENSED.test(address);
/** What each of them should say without a licence: the customer of a closed portal finds no portal, everybody else is told why. */
const without = (addresses: string[]) => Object.fromEntries(addresses.map((a) => [a, !needsOne(a) ? "open" : PORTAL.test(a) ? '404 {"error":"Not found."}' : "402, and says so"]));
const allOpen = (addresses: string[]) => Object.fromEntries(addresses.map((a) => [a, "open"]));

test("before there is one: what needs a licence says so, everything else is open", async () => {
  assert.equal((await licence("GET")).body.status, "none");
  const r = await reads();
  const addresses = Object.keys(r);
  assert.ok(addresses.filter(needsOne).length > 150 && addresses.filter((a) => !needsOne(a)).length > 100, "both kinds are here");
  assert.deepEqual(r, without(addresses));
});

test("added: everything is open. A key somebody changed is refused, and the good one stays", async () => {
  assert.equal(await add(licenceKey(100)), "active");
  const r = await reads();
  assert.deepEqual(r, allOpen(Object.keys(r)));

  const [body, signature] = licenceKey(4000).split(".");
  const claims = JSON.parse(Buffer.from(body, "base64url").toString());
  const forged = `${Buffer.from(JSON.stringify({ ...claims, customer: "Somebody Else" })).toString("base64url")}.${signature}`;
  const refused = await licence("PATCH", { license_key: forged });
  assert.equal(refused.status, 400);
  assert.match(refused.body.error, /Signature does not match/);
  const now = (await licence("GET")).body;
  assert.deepEqual([now.status, now.license.customer, now.daysLeft > 90], ["active", "Test Company", true]);
});

test("a few days past its end everything still works, and the licence page says how long", async () => {
  assert.equal(await add(licenceKey(-3)), "grace");
  const r = await reads(needsOne);
  assert.deepEqual(r, allOpen(Object.keys(r)));
  const { daysLeft } = (await licence("GET")).body;
  assert.ok(daysLeft >= 10 && daysLeft <= 11, `${daysLeft} of the fourteen days left`);
});

test("run out: what needs it is refused by reading and by writing, the hourly work leaves it alone, and nothing is lost", async () => {
  assert.equal(await add(licenceKey(-20)), "expired");
  const r = await reads();
  assert.deepEqual(r, without(Object.keys(r)));

  const start = await digest(w);
  const wrong: string[] = [];
  for (const { f, address } of routes) {
    if (!needsOne(address)) continue;
    for (const [method, { who }] of Object.entries(rules(ROUTES[address]))) {
      if (method === "GET" || !who.length || address === "(portal)/support/api/session") continue; // signing out is always allowed
      const a = await tryDoor(w, who[who.length - 1], method, f, address);
      if (PORTAL.test(address) ? a.status < 400 || a.status > 499 : a.status !== 402 || (method !== "HEAD" && !SAYS.test(a.text))) wrong.push(`${method} ${address}: ${a.status} ${a.text.slice(0, 200)}`);
    }
  }
  assert.deepEqual(wrong, []);

  // The work the app does by itself every minute and every hour (src/instrumentation.ts).
  const { trainingHourly } = await import("../src/lib/training");
  const { complianceHourly } = await import("../src/lib/compliance");
  const { runPeriodic, runHelpdeskSweeps } = await import("../src/lib/periodic");
  await trainingHourly();
  await complianceHourly();
  assert.deepEqual((await runPeriodic()).failed, []);
  assert.equal((await runHelpdeskSweeps()).licensed, false);
  const end = await digest(w);
  assert.deepEqual(Object.keys(start).filter((t) => start[t] !== end[t]), [], "tables that changed while the licence was out");
});

test("run out: the desk, training and confirming a handbook say so where the page would be", async () => {
  const doors: [Actor, string][] = [
    ["agent", "(desk)/desk/(queue)"],
    ["deskadmin", "(desk)/desk/settings"],
    ["trainer", "(app)/training/(program)/overview"],
    ["compliance", "(app)/compliance/settings"],
    ["owner", "(app)/handbooks/[id]/confirm"],
  ];
  const says = async () => {
    const out: Record<string, boolean> = {};
    for (const [who, address] of doors) {
      const { url, params } = fill(w, address);
      const parts = address.split("/");
      let text = "";
      for (let i = 1; i <= parts.length; i++) {
        const layout = path.join("src/app", ...parts.slice(0, i), "layout.tsx");
        if (existsSync(layout)) text += (await tryPage(await requestAs(w, who, "GET", url), load(layout), { params, layout: true })).text;
      }
      const page = await tryPage(await requestAs(w, who, "GET", url), load(path.join("src/app", address, "page.tsx")), { params });
      assert.ok(!/^threw/.test(page.answer), `${address}: ${page.answer}`);
      out[address] = /<(DeskLicenceGate|TrainingUnlicensed|LicenseGate|LicenceGate)>/.test(text + page.text);
    }
    return out;
  };
  assert.deepEqual(await says(), Object.fromEntries(doors.map(([, a]) => [a, true])));
  await add(licenceKey(100));
  assert.deepEqual(await says(), Object.fromEntries(doors.map(([, a]) => [a, false])));
});

test("training's box is the licence gate every other feature has, with Open License for whoever can open that page", async () => {
  const { TrainingUnlicensed } = load("src/components/training/TrainingUnlicensed.tsx");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const box = async (who: Actor) => withRequest(await requestAs(w, who, "GET", "/training"), async () => renderToStaticMarkup(await TrainingUnlicensed()));
  const admin = await box("admin");
  assert.match(admin, /notice-warn/);
  assert.match(admin, /Training is an Enterprise feature\./);
  assert.match(admin, /href="\/admin\/license"/);
  const viewer = await box("viewer");
  assert.match(viewer, /Training is an Enterprise feature\./);
  assert.ok(!viewer.includes("/admin/license"), "a link they can't follow");
});

test("an email that comes while it is out is refused, not swallowed: sent again later it is a ticket", async () => {
  const { saveHelpdeskSettings, newInboundSecret } = await import("../src/lib/helpdesk/settings");
  const secret = newInboundSecret();
  await saveHelpdeskSettings({ inbound_secret: secret, outside_senders: true }, { syncMailboxes: false });
  const message = { from: "owner@grid.test", to: "help@grid.test", subject: "The lift is stuck", text: "Between two floors.", message_id: "<lift@grid.test>", spf: "pass", dkim: "pass", dmarc: "pass" };
  const post = () => ask("POST", `/api/helpdesk/inbound/${secret}?provider=generic`, "api/helpdesk/inbound/[secret]", message, { secret }, "nobody");
  const tickets = () => w.q("SELECT number FROM hd_tickets WHERE subject = 'The lift is stuck'");

  await add(licenceKey(-20));
  const refused = await post();
  assert.equal(refused.status, 402, JSON.stringify(refused.body));
  assert.deepEqual(await tickets(), []);
  await add(licenceKey(100));
  const taken = await post();
  assert.ok(taken.status < 300, JSON.stringify(taken.body));
  assert.equal((await tickets()).length, 1);
});

test("removed, and added again: closed the same way, then everything as it was", async () => {
  const start = await digest(w);
  const gone = await licence("PATCH", { clear: true });
  assert.deepEqual([gone.body.state.status, gone.body.state.license], ["none", null]);
  const r = await reads(needsOne);
  assert.deepEqual(r, without(Object.keys(r)));
  // Opening a list for the first time can write; being refused one cannot.
  const end = await digest(w);
  assert.deepEqual(Object.keys(start).filter((t) => start[t] !== end[t]), ["settings"], "only the key itself");

  assert.equal(await add(licenceKey(100)), "active");
  const back = await reads(needsOne);
  assert.deepEqual(back, allOpen(Object.keys(back)));
});

test("a licence without the helpdesk opens the rest and not the desk", async () => {
  await add(licenceKey(100, { plan: "team", features: ["training"] }));
  const at = await reads((a) => ["api/training/overview", "api/helpdesk/teams", "api/helpdesk/tickets", "api/compliance/mine"].includes(a));
  assert.equal(at["api/training/overview"], "open");
  for (const [a, answer] of Object.entries(at)) if (a !== "api/training/overview") assert.equal(answer, "402, and says so", a);
  assert.ok(Object.keys(at).length >= 3);
});

test("outgrown: everybody on the desk and every account stays and works; one more agent is refused by name of the limit, and a bigger licence takes them", async () => {
  await add(licenceKey(100, { agents: -1 }));
  const roster = async () => (await ask("GET", "/api/helpdesk/admin/agents", "api/helpdesk/admin/agents")).body.agents.map((a: { user_id: number; role: string }) => `${a.user_id} ${a.role}`).sort();
  const everybody = await roster();
  assert.ok(everybody.length > 3);

  await add(licenceKey(100, { agents: 3, seats: 5 }));
  assert.deepEqual(await roster(), everybody, "nobody is taken off");
  const view = (await licence("GET")).body;
  assert.ok(view.agentsUsed > view.agentsAllowed && view.seatsUsed > view.license.seats, "the licence page has both counts");
  const r = await reads(needsOne);
  assert.deepEqual(r, allOpen(Object.keys(r)));

  const join = (id: number) => ask("POST", "/api/helpdesk/admin/agents", "api/helpdesk/admin/agents", { user_id: id, role: "agent", team_ids: [w.ids.hd_teams], confirm_extra: true });
  const refused = await join(w.people.viewer);
  assert.deepEqual([refused.status, refused.body.code, refused.body.allowed], [402, "agent_limit", 3], JSON.stringify(refused.body));
  assert.ok(refused.body.error.length > 20);
  assert.deepEqual(await roster(), everybody);
  const change = await ask("PATCH", `/api/helpdesk/admin/agents/${w.people.newbie}`, "api/helpdesk/admin/agents/[userId]", { role: "agent" }, { userId: String(w.people.newbie) });
  assert.equal(change.status, 200, JSON.stringify(change.body));
  const account = await ask("POST", "/api/admin/users", "api/admin/users", { username: "one-more", name: "One More", email: "one-more@grid.test", password: "Plenty-of-words-42", role: "viewer" });
  assert.ok(account.status < 300, `a person more than the seats is still let in: ${JSON.stringify(account.body)}`);

  await add(licenceKey(100, { agents: everybody.length + 1 }));
  assert.equal((await join(w.people.viewer)).status, 201);
});
