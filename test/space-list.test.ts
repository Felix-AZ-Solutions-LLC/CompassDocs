// A space's documents a page at a time (1.37.0): every layout, filter and
// count is right for the whole space whatever has been loaded, and nobody is
// listed, counted or found something they may not read.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/space-list.test.ts

import { call, fixtures, request } from "./support/route-harness";
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { keeps, reviewOverdue, SHOW, TYPES } from "../src/lib/space-filter";
import { censusCounts, censusOf, countOf, groupCount, listKey, listQuery, type CensusRow, type ListPage, type ListQuery, type SpaceDoc } from "../src/lib/space-list-shared";
import { listsOf } from "../src/lib/space-layouts";
import { readSpaceView, spaceViewCookie, VIEW_COOKIE, viewCookieIn } from "../src/lib/space-view-pref";

process.env.COMPASSDOCS_SECRET_KEY ||= "5b1e0c9d8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d1e0f9a8b7c6d5e4f3a2b1c";

/* eslint-disable @typescript-eslint/no-require-imports */
const db = () => require("../src/lib/db") as typeof import("../src/lib/db");
const list = () => require("../src/lib/space-list") as typeof import("../src/lib/space-list");
const whose = () => require("../src/lib/space-list-for") as typeof import("../src/lib/space-list-for");
const route = () => require("../src/app/api/spaces/[id]/documents/route") as { GET: any };
const search = () => require("../src/app/api/search/route") as { GET: any };
/* eslint-enable @typescript-eslint/no-require-imports */

const STAMP = `spacelist${Date.now()}`;
const WORD = `quibble${Date.now()}`;
const fx = fixtures(STAMP);
const who = { admin: 0, author: 0, reader: 0, outsider: 0 };
const s = { admin: "", author: "", reader: "", outsider: "" };
type Who = keyof typeof who;
let home = 0;
let hidden = 0;
const DOCS = 137;

const ask = (space: number | string, query: string, as: Who | null) => call(route().GET, request("GET", `/api/spaces/${space}/documents?${query}`, as && s[as]), { id: String(space) });
const find = (q: string, as: Who) => call(search().GET, request("GET", `/api/search?q=${encodeURIComponent(q)}`, s[as]));
const listOf = async (as: Who) => whose().listFor((await db().getUserById(who[as])) as never, home);

/** Page after page, as the screen asks for them. */
async function all(q: ListQuery, as: Who, limit = 20): Promise<ListPage> {
  const out: ListPage = { docs: [], under: [], rows: 0, next: 0, handbooks: {} };
  while (out.next !== null) {
    const r = await ask(home, `${listKey(q)}&offset=${out.next}&limit=${limit}`, as);
    assert.equal(r.status, 200, r.text);
    const p = r.body as ListPage;
    assert.ok(p.rows <= limit || q.list === "index");
    out.docs.push(...p.docs);
    out.under!.push(...(p.under ?? []));
    out.rows += p.rows;
    out.next = p.next;
  }
  return out;
}

describe("a large space", () => {
  let nested: string | null | undefined;
  before(async () => {
    nested = await db().getSetting("nested_pages_enabled");
    await db().setSetting("nested_pages_enabled", "1");
    home = await fx.space("home");
    hidden = await fx.space("hidden", "private");
    who.admin = await fx.user("admin", "admin");
    who.author = await fx.user("author");
    who.reader = await fx.user("reader");
    who.outsider = await fx.user("outsider");
    await fx.grant("Author", who.author, ["space.author", "document.read_draft", "document.update"], home);
    await fx.groupFor(hidden, "hidden", [who.outsider]);
    for (const k of Object.keys(who) as Who[]) s[k] = await fx.session(who[k]);
    const p = db().pool();
    const cats = (await p.query("INSERT INTO space_categories (space_id, name, position) VALUES ($1, 'Zeta', 0), ($1, 'Alpha', 1) RETURNING id", [home])).rows.map((r) => r.id);
    for (const space of [home, hidden]) {
      await p.query(
        `INSERT INTO documents (space_id, title, slug, type, status, content, summary, tags, author, category_id, updated_at, review_due_at, position)
         SELECT $1::int, 'Doc ' || lpad(i::text, 3, '0') || CASE WHEN i % 9 = 0 THEN ' draft' ELSE '' END, $2::text || '-' || $1::int || '-' || i, (ARRAY['sop','technical','policy','knowledge'])[1 + i % 4],
                CASE WHEN i % 9 = 0 THEN 'draft' ELSE 'published' END, $3::text, 's' || i, (ARRAY['', 'Beta', 'beta,alpha', 'alpha, alpha'])[1 + i % 4],
                CASE WHEN i % 5 = 0 THEN $4::text ELSE 'Someone' END, (ARRAY[$5::int, $6::int, NULL])[1 + i % 3], now() - (i % 20) * interval '9 days', CASE WHEN i % 7 = 0 THEN now() - interval '1 day' END, i
           FROM generate_series(1, $7::int) i`,
        [space, STAMP, `${WORD} text`, `${STAMP}-author`, cats[0], cats[1], DOCS]
      );
    }
    // Two levels of pages, one of them under a draft.
    await p.query("UPDATE documents d SET parent_id = (SELECT id FROM documents x WHERE x.space_id = $1 AND x.position = 1) WHERE space_id = $1 AND position BETWEEN 100 AND 110", [home]);
    await p.query("UPDATE documents d SET parent_id = (SELECT id FROM documents x WHERE x.space_id = $1 AND x.position = 9) WHERE space_id = $1 AND position = 120", [home]);
    await p.query("UPDATE documents SET deleted_at = now() WHERE space_id = $1 AND position IN (2, 3)", [home]);
  });
  after(async () => {
    const p = db().pool();
    if (nested == null) await p.query("DELETE FROM settings WHERE key = 'nested_pages_enabled'");
    else await db().setSetting("nested_pages_enabled", nested);
    await p.query("DELETE FROM documents WHERE space_id = ANY($1::int[])", [fx.spaceIds]);
    await fx.cleanup();
    await p.end();
  });

  test("the counts are of the whole space, as the filters work them out", async () => {
    for (const as of ["author", "reader"] as const) {
      const f = await listOf(as);
      const docs = await list().spaceDocs(f);
      const drafts = docs.filter((d) => d.status === "draft").length;
      if (as === "reader") assert.equal(drafts, 0);
      else assert.ok(drafts > 10);
      const mine = [await list().spaceCensus(f), censusOf(docs, f.me)] as CensusRow[][];
      for (const show of SHOW) {
        for (const type of ["", ...TYPES] as const) {
          const kept = docs.filter((d) => keeps(d, show, type, f.me)).length;
          for (const c of mine) {
            assert.equal(countOf(c, show, type), kept, `${as} ${show} ${type}`);
            assert.deepEqual(censusCounts(c, show, type), censusCounts(mine[0], show, type));
            assert.equal(groupCount(c, show, type, "overdue"), docs.filter((d) => keeps(d, show, type, f.me) && reviewOverdue(d)).length);
          }
        }
      }
    }
  });

  test("every layout, page after page, has each document it should, once, in order", async () => {
    for (const as of ["author", "reader"] as const) {
      const f = await listOf(as);
      const docs = await list().spaceDocs(f);
      for (const [show, type] of [["", ""], ["mine", ""], ["overdue", "sop"], ["drafts", ""]] as const) {
        const want = docs.filter((d) => keeps(d, show, type, f.me));
        const ids = (x: { id: number }[]) => x.map((d) => d.id).sort((a, b) => a - b);

        const table = await all(listQuery({ list: "table", sort: { key: "title", dir: -1 }, show, type }), as);
        assert.deepEqual(table.docs.map((d) => d.title), want.map((d) => d.title).sort().reverse());
        const rows = await all(listQuery({ list: "rows", show, type }), as);
        assert.deepEqual(ids(rows.docs), ids(want));
        assert.deepEqual(rows.docs.map((d) => d.updated_at), rows.docs.map((d) => d.updated_at).sort().reverse());
        for (const group of ["draft", "published", "overdue", "policy"] as const) {
          const pile = await all(listQuery({ list: "rows", group, show, type }), as);
          assert.deepEqual(ids(pile.docs), ids(want.filter((d) => (group === "overdue" ? reviewOverdue(d) : group === "policy" ? d.type === group : d.status === group))), `${as} ${show} ${group}`);
        }
        const cards = await all(listQuery({ list: "cards", show, type }), as);
        assert.deepEqual(ids(cards.docs), ids(want), "a page under another comes with it");
        const index = await all(listQuery({ list: "index", show, type }), as);
        assert.deepEqual(ids(index.docs), ids(want));

        const tags = await all(listQuery({ list: "tags", show, type }), as);
        const pairs = (x: string[]) => x.sort();
        assert.deepEqual(
          pairs(tags.docs.map((d, i) => `${tags.under![i] ?? "-"} ${d.id}`)),
          pairs(want.flatMap((d) => (d.tags.length ? [...new Set(d.tags)] : ["-"]).map((t) => `${t} ${d.id}`)))
        );
        const order = tags.under!.filter((t, i) => i === 0 || t !== tags.under![i - 1]);
        assert.equal(new Set(order).size, order.length, "a tag is one group");
        if (order.includes(null)) assert.equal(order.at(-1), null, "the untagged last");
      }
    }
  });

  test("what the server sends first is what the layout asks for", () => {
    const at = { show: "" as const, type: "" as const, sort: { key: "title" as const, dir: 1 as const }, by: "status" as const };
    assert.deepEqual(listsOf("cards", at).map(listKey), ["list=cards"]);
    assert.deepEqual(listsOf("table", at).map(listKey), ["list=table&sort=title"]);
    assert.deepEqual(listsOf("board", at).map(listKey), ["list=rows&group=draft", "list=rows&group=published", "list=rows&group=overdue"]);
    assert.deepEqual(listsOf("timeline", { ...at, show: "mine" }).map(listKey), ["list=rows&show=mine", "list=rows&show=mine&group=overdue"]);
  });

  test("a draft is not listed to a reader, nor shown above its page; the Trash to nobody", async () => {
    for (const q of ["list=cards", "list=table", "list=rows&group=draft", "list=rows&show=drafts", "list=tags", "list=index"]) {
      const r = await ask(home, `${q}&limit=500`, "reader");
      assert.equal(r.status, 200);
      assert.ok(!r.text.includes(" draft\""), q);
      assert.ok(!r.text.includes("Doc 002"), q);
      assert.ok(!(await ask(home, `${q}&limit=500`, "admin")).text.includes("Doc 002"), q);
    }
    const cards = (await ask(home, "list=cards&limit=500", "reader")).body as ListPage;
    assert.ok(cards.docs.some((d) => (d as SpaceDoc).title === "Doc 120"), "a page under a draft is at the top for who can't see the draft");
  });

  test("a space this person can't see is not found, like one that never was", async () => {
    const never = await ask(999999999, "list=cards", "reader");
    assert.equal(never.status, 404);
    for (const id of [hidden, "0", "x"]) {
      const r = await ask(id, "list=cards", "reader");
      assert.equal(r.status, 404);
      assert.equal(r.text, never.text);
    }
    assert.equal((await ask(hidden, "list=cards", "outsider")).status, 200);
    assert.equal((await ask(home, "list=cards", null)).status, 401);
  });

  test("a search in a space says how many there are, and can be read to the end", async () => {
    const q = `${WORD}&space_id=${home}`;
    const visible = { reader: (await list().spaceDocs(await listOf("reader"))).length, author: (await list().spaceDocs(await listOf("author"))).length };
    assert.ok(visible.author > visible.reader);
    for (const as of ["reader", "author"] as const) {
      const some = await call(search().GET, request("GET", `/api/search?q=${q}&limit=25&total=1`, s[as]));
      assert.equal(some.body.hits.length, 25);
      assert.equal(some.body.total, visible[as], as);
      const whole = await call(search().GET, request("GET", `/api/search?q=${q}&limit=500&total=1`, s[as]));
      assert.equal(whole.body.hits.length, visible[as]);
      assert.equal(whole.body.total, visible[as]);
    }
    // With an everyday word in it, with a filter, and with a filter alone.
    for (const words of [`${WORD} vacation`, `${WORD} type:sop`, "type:sop"]) {
      const at = `/api/search?q=${encodeURIComponent(words)}&space_id=${home}&total=1`;
      const few = await call(search().GET, request("GET", `${at}&limit=5`, s.reader));
      const every = await call(search().GET, request("GET", `${at}&limit=500`, s.reader));
      assert.equal(few.body.hits.length, 5);
      assert.equal(few.body.total, every.body.hits.length, words);
    }
    const none = await call(search().GET, request("GET", `/api/search?q=${WORD}&space_id=${hidden}&total=1`, s.reader));
    assert.deepEqual(none.body, { hits: [], total: 0 });
    // Everywhere else the answer is what it was.
    const plain = await find(WORD, "reader");
    assert.equal("total" in plain.body, false);
    assert.equal(plain.body.hits.length, 25);
  });
});

test("the layout a browser chose in each space", () => {
  const first = spaceViewCookie(undefined, 5, "table");
  assert.match(first, new RegExp(`^${VIEW_COOKIE}=5\\.table; Path=/; Max-Age=\\d+; SameSite=Lax$`));
  const value = (c: string) => viewCookieIn(`a=b; ${c.split("; ")[0]}`)!;
  let jar = value(first);
  jar = value(spaceViewCookie(jar, 6, "tree"));
  jar = value(spaceViewCookie(jar, 5, "board", true));
  assert.equal(readSpaceView(jar, 5), "board");
  assert.equal(readSpaceView(jar, 6), "tree");
  assert.equal(readSpaceView(jar, 7), null);
  assert.equal(readSpaceView("5.sideways_x.y_6.<b>", 5), null);
  for (let i = 10; i < 80; i++) jar = value(spaceViewCookie(jar, i, "cards"));
  assert.ok(jar.length < 500);
  assert.equal(readSpaceView(jar, 79), "cards");
});
