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
