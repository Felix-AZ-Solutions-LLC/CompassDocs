// Previous and Next at the end of a document (1.37.0, lib/reading-order): the
// side panel's own order with every branch open, and only what this reader
// may come across. The expected order is read from the tree itself
// (lib/doc-tree pagesUnder), so the two can't drift apart.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/reading-order.test.ts

import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { getSetting, pool } from "../src/lib/db";
import { pagesUnder, type TreeViewer } from "../src/lib/doc-tree";
import { FIND_ANONYMOUS } from "../src/lib/handbook-visibility";
import { readingNeighbors } from "../src/lib/reading-order";
import { fixtureQuery } from "./support/retry";

const S = `readorder-${Date.now()}`;
let space = 0;
let handbook = 0;
const id: Record<string, number> = {};

async function page(title: string, under: string | null = null, extra: { position?: number; status?: string; find?: string; deleted?: boolean; branchOf?: string } = {}) {
  id[title] = (
    await fixtureQuery(
      `INSERT INTO documents (space_id, title, slug, type, status, content, summary, author, parent_id, position, find_mode, deleted_at, branch_of)
       VALUES ($1, $2, $3, 'knowledge', $4, 'x', '', 't', $5, $6, $7, $8, $9) RETURNING id`,
      [space, title, `${S}-${Object.keys(id).length}`, extra.status ?? "published", under ? id[under] : null, extra.position ?? 0, extra.find ?? "space", extra.deleted ? new Date() : null, extra.branchOf ? id[extra.branchOf] : null]
    )
  ).rows[0].id;
}

const READER: TreeViewer = { includeDrafts: false, find: FIND_ANONYMOUS };
const WRITER: TreeViewer = { includeDrafts: true };

/** The side panel's tree, top to bottom, every branch open. */
async function tree(viewer: TreeViewer, nested = true, parent: number | null = null): Promise<string[]> {
  const out: string[] = [];
  for (const p of (await pagesUnder(space, parent, { ...viewer, nested })).pages) {
    out.push(p.title);
    if (p.children) out.push(...(await tree(viewer, nested, p.id)));
  }
  return out;
}
/** From the first page, Next until there is none. */
async function walk(viewer: TreeViewer, from: string, way: "next" | "previous", nested = true): Promise<string[]> {
  const out = [from];
  let at = id[from];
  for (let i = 0; i < 50; i++) {
    const to = (await readingNeighbors({ id: at, space_id: space }, { ...viewer, nested }))[way];
    if (!to) return out;
    out.push(to.title);
    at = to.id;
  }
  throw new Error("it goes round in a circle");
}

before(async () => {
  await getSetting("nested_pages_enabled"); // the first read makes the tables
  space = (await fixtureQuery("INSERT INTO spaces (name, slug, icon, description, visibility) VALUES ($1, $1, '📁', '', 'internal') RETURNING id", [S])).rows[0].id;
  await page("Zebra", null, { position: 1 });
  await page("Apple", null, { position: 2 });
  await page("middle");
  await page("Kilo");
  await page("Apple two", "Apple", { position: 1 });
  await page("Apple one", "Apple", { position: 2 });
  await page("Deep", "Apple one");
  await page("Deeper", "Deep");
  await page("Plans", null, { status: "draft" });
  await page("Under a draft", "Plans");
  await page("Under that", "Under a draft");
  await page("In the Trash", "Zebra", { deleted: true });
  await page("A branch", null, { branchOf: "Kilo", status: "draft" });
  await page("Only in the handbook", "Zebra", { find: "handbook_only" });
  handbook = (await fixtureQuery("INSERT INTO handbooks (title, status) VALUES ($1, 'published') RETURNING id", [S])).rows[0].id;
  const section = (await fixtureQuery("INSERT INTO handbook_sections (handbook_id, title) VALUES ($1, 'Section') RETURNING id", [handbook])).rows[0].id;
  await fixtureQuery("INSERT INTO handbook_items (handbook_id, section_id, document_id, position) VALUES ($1, $2, $3, 0)", [handbook, section, id["Only in the handbook"]]);
});
after(async () => {
  await pool().query("DELETE FROM handbooks WHERE id = $1", [handbook]);
  await pool().query("DELETE FROM documents WHERE space_id = $1", [space]);
  await pool().query("DELETE FROM spaces WHERE id = $1", [space]);
  await pool().end();
});

describe("the documents before and after", () => {
  test("a reader goes through the tree from top to bottom, and back", async () => {
    const order = await tree(READER);
    assert.deepEqual(order, ["Zebra", "Apple", "Apple two", "Apple one", "Deep", "Deeper", "Kilo", "middle", "Under a draft", "Under that"]);
    assert.deepEqual(await walk(READER, order[0], "next"), order);
    assert.deepEqual(await walk(READER, order[order.length - 1], "previous"), [...order].reverse());
  });

  test("a writer's has the drafts and the handbook-only page; nobody's has the Trash or a branch", async () => {
    const order = await tree(WRITER);
    for (const t of ["Plans", "Only in the handbook"]) assert.ok(order.includes(t), t);
    for (const t of ["In the Trash", "A branch"]) assert.ok(!order.includes(t), t);
    assert.deepEqual(await walk(WRITER, order[0], "next"), order);
    assert.deepEqual(await walk(WRITER, order[order.length - 1], "previous"), [...order].reverse());
  });

  test("without nested pages it is one list by title", async () => {
    const order = await tree(READER, false);
    assert.equal(order.length, 10);
    assert.deepEqual(await walk(READER, order[0], "next", false), order);
  });

  test("a page the tree doesn't show has neither", async () => {
    for (const t of ["A branch", "In the Trash", "Only in the handbook", "Plans"]) {
      assert.deepEqual(await readingNeighbors({ id: id[t], space_id: space }, { ...READER, nested: true }), { previous: null, next: null }, t);
    }
  });
});
