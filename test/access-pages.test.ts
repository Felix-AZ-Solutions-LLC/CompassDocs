// The access grid (test/support/access-grid.ts) for the pages: every role
// opens every page under src/app. Whoever a page is not for is sent away, is
// told it is not there, or gets a screen that says so; and the page by
// itself, without the layouts around it, tells them nothing either.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/access-pages.test.ts

import { ACTORS, MARKER, endWorld, makeWorld, requestAs, tryPage, type Actor, type Opened, type World } from "./support/access-world";
import { PAGES } from "./support/access-grid";
import { fill } from "./support/access-params";
import { people } from "./support/access-run";
import { edition } from "./support/ee-stub";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, globSync } from "node:fs";
import path from "node:path";

const addressOf = (f: string) => path.dirname(path.relative("src/app", f));
const pages = globSync("src/app/**/page.tsx").sort();
const load = (f: string) => require(path.resolve(f)); // eslint-disable-line @typescript-eslint/no-require-imports

let w: World;
before(async () => {
  w = await makeWorld();
});
after(endWorld);

/** What the layouts around a page say to somebody, the outermost first. They are the same for many pages. */
const said = new Map<string, Opened>();
async function around(who: Actor, address: string): Promise<string> {
  const { url, params } = fill(w, address);
  const parts = address.split("/");
  for (let i = 1; i <= parts.length; i++) {
    const layout = path.join("src/app", ...parts.slice(0, i), "layout.tsx");
    if (!existsSync(layout)) continue;
    const key = `${who} ${layout} ${layout.includes("[") ? url : ""}`;
    if (!said.has(key)) said.set(key, await tryPage(await requestAs(w, who, "GET", url), load(layout), { params, layout: true }));
    if (said.get(key)!.answer !== "open") return said.get(key)!.answer;
  }
  return "open";
}

test("every page has a line in the grid", () => {
  assert.deepEqual(pages.map(addressOf).filter((a) => !(a in PAGES)), [], "say who these pages are for in PAGES (test/support/access-grid.ts)");
  assert.deepEqual(Object.keys(PAGES).filter((a) => !pages.some((f) => addressOf(f) === a)), [], "these pages are in PAGES and no longer in src/app");
});

test("every page opens for those it is for, and for nobody else", async () => {
  const wrong: string[] = [];
  for (const f of pages) {
    const address = addressOf(f);
    if (!PAGES[address]) continue;
    const may = people(PAGES[address].replace(/ \(.*\)$/, ""));
    for (const who of ACTORS) {
      const { url, params } = fill(w, address);
      const page = await tryPage(await requestAs(w, who, "GET", url), load(f), { params });
      const layouts = await around(who, address);
      const answer = layouts === "open" ? page.answer : layouts;
      if (/^threw/.test(page.answer + answer)) wrong.push(`${address}: ${who}: ${page.answer} ${answer}`);
      else if (may.includes(who) !== (answer === "open")) wrong.push(`${address}: ${who} gets "${answer}"`);
      else if (!may.includes(who) && page.text.includes(MARKER)) wrong.push(`${address}: ${who} is refused, and the page alone tells them what it has`);
    }
  }
  assert.deepEqual(wrong, []);
});

test("a page that asks for a permission says which one is missing, and never just opens the Dashboard", async () => {
  const silent: string[] = [];
  const named = new Set<string>();
  for (const f of pages) {
    const address = addressOf(f);
    if (!PAGES[address] || !address.startsWith("(app)/")) continue;
    const { url, params } = fill(w, address);
    const asked = [{ file: f, layout: false }, ...(address.startsWith("(app)/admin") ? [{ file: "src/app/(app)/admin/layout.tsx", layout: true }] : [])];
    for (const { file, layout } of asked) {
      const { answer } = await tryPage(await requestAs(w, "viewer", "GET", url), load(file), { params, layout });
      if (answer === "to /") silent.push(`${address}${layout ? " (its layout)" : ""}`);
      if (answer.startsWith("to /no-access")) named.add(answer.slice(3));
    }
  }
  assert.deepEqual(silent, []);
  assert.ok(named.has("/no-access?needs=analytics.read"), [...named].join(" "));
  // The settings' own layout stops somebody with no settings at all before the page is asked: it names the page's too.
  const users = await requestAs(w, "viewer", "GET", "/admin/users");
  users.headers.set("x-compass-path", "/admin/users");
  assert.equal((await tryPage(users, load("src/app/(app)/admin/layout.tsx"), { params: {}, layout: true })).answer, "to /no-access?needs=user.read");

  const { permission } = await import("../src/lib/permissions");
  const say = async (needs?: string) =>
    (await tryPage(await requestAs(w, "viewer", "GET", "/no-access"), load("src/app/(app)/no-access/page.tsx"), { params: {}, searchParams: needs === undefined ? {} : { needs } })).text;
  for (const to of named) {
    const needs = new URL(to, "http://x").searchParams.get("needs");
    if (needs) assert.ok((await say(needs)).includes(`“${permission(needs as Parameters<typeof permission>[0]).label}”`), to);
  }
  assert.ok(!(await say("call 555-0100")).includes("555"), "the address can't put words on the page");
});

/** Pages inside a licensed section: who sees the section's "needs a license" page, and somebody who doesn't. */
const INNER: [address: string, sees: Actor[], not: Actor[]][] = [
  ["(app)/training/take/[id]", ["viewer", "admin"], ["nobody"]],
  ["(app)/training/certificate/[id]", ["viewer", "admin"], ["nobody"]],
  ["(app)/training/preview/[id]", ["trainer", "admin"], ["viewer", "nobody"]],
  ["(app)/training/person/[id]", ["trainer", "admin"], ["viewer", "nobody"]],
  ["(app)/training/archived", ["trainer", "admin"], ["viewer", "nobody"]],
  ["(app)/(record)/compliance/person/[id]", ["viewer", "admin"], ["nobody"]],
  ["(app)/doc/[id]/acknowledgements", ["approver", "admin"], ["viewer", "nobody"]],
];

test("without the license, a page inside a section says so, and the same whether its record is there or not", async () => {
  const had = edition.features;
  edition.features = [];
  try {
    for (const [address, sees, not] of INNER) {
      // A document's record has three pages, and the layout answers for them.
      const file = path.join("src/app", address, address.endsWith("/acknowledgements") ? "layout.tsx" : "page.tsx");
      const open = async (who: Actor, id?: string) => {
        const { url, params } = fill(w, address);
        if (id && "id" in params) params.id = id;
        return tryPage(await requestAs(w, who, "GET", url), load(file), { params });
      };
      for (const who of sees) {
        const there = await open(who);
        assert.equal(there.answer, "open", `${address}: ${who}`);
        assert.match(there.text, /<(LicenseGate|TrainingUnlicensedPage)>/, `${address}: ${who}`);
        assert.ok(!there.text.includes(MARKER), `${address}: ${who} is told something of the record`);
        assert.deepEqual(await open(who, "987654321"), there, `${address}: ${who} can tell that there is none`);
      }
      for (const who of not) assert.notEqual((await open(who)).answer, "open", `${address}: ${who}`);
    }
  } finally {
    edition.features = had;
  }
});
