// Getting around (1.29.2): favorites (lib/favorites, /api/favorites) and the
// sidebar's page tree a level at a time (lib/doc-tree pagesUnder,
// /api/spaces/[id]/tree). What both must never do is name something the
// person can't open: every negative here has its positive twin.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/getting-around.test.ts

import { call, fixtures, request } from "./support/route-harness";
import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import { fixtureQuery } from "./support/retry";

/* eslint-disable @typescript-eslint/no-require-imports */
const db = () => require("../src/lib/db") as typeof import("../src/lib/db");
const fav = () => require("../src/lib/favorites") as typeof import("../src/lib/favorites");
const tree = () => require("../src/lib/doc-tree") as typeof import("../src/lib/doc-tree");
const access = () => require("../src/lib/access") as typeof import("../src/lib/access");
const visibility = () => require("../src/lib/handbook-visibility") as typeof import("../src/lib/handbook-visibility");
const favRoute = () => require("../src/app/api/favorites/route") as typeof import("../src/app/api/favorites/route");
const treeRoute = () => require("../src/app/api/spaces/[id]/tree/route") as typeof import("../src/app/api/spaces/[id]/tree/route");
/* eslint-enable @typescript-eslint/no-require-imports */

const STAMP = `nav${Date.now()}`;
const f = fixtures(STAMP);
let open = 0; // an internal space
let secret = 0; // a private one, with `member` in it
const who = { reader: 0, member: 0, editor: 0 };
const key = { reader: "", member: "", editor: "" };
const docs = { open: 0, draft: 0, secret: 0 };

const viewer = (id: number, role: "viewer" | "editor" = "viewer") => ({ id, role });
const names = async (id: number, role: "viewer" | "editor" = "viewer") => (await fav().listFavorites(viewer(id, role))).map((x) => x.label);
const star = (session: string | null, kind: string, id: unknown, position?: number) =>
  call(favRoute().POST, request("POST", "/api/favorites", session, { kind, id, ...(position === undefined ? {} : { position }) }));
const unstar = (session: string | null, kind: string, id: unknown) =>
  call(favRoute().DELETE, request("DELETE", `/api/favorites?kind=${kind}&id=${id}`, session));

before(async () => {
  await db().getSetting("__schema_bootstrap__");
  open = await f.space("Open");
  secret = await f.space("Secret", "private");
  who.reader = await f.user("reader");
  who.member = await f.user("member");
  who.editor = await f.user("editor", "editor");
  await f.groupFor(secret, "Insiders", [who.member]);
  for (const k of ["reader", "member", "editor"] as const) key[k] = await f.session(who[k]);
  docs.open = await f.doc(open, `${STAMP} Handover`, "published", "x");
  docs.draft = await f.doc(open, `${STAMP} Unfinished`, "draft", "x");
  docs.secret = await f.doc(secret, `${STAMP} Merger`, "published", "x");
});
after(() => f.cleanup());

describe("favorites", () => {
  test("a person stars what they can open; what they can't answers like something that isn't there", async () => {
    assert.equal((await star(key.member, "space", secret)).status, 201);
    assert.equal((await star(key.member, "doc", docs.secret)).status, 201);
    assert.deepEqual(await names(who.member), [`${STAMP} Secret`, `${STAMP} Merger`]);

    const hidden = await star(key.reader, "doc", docs.secret);
    const missing = await star(key.reader, "doc", 2_000_000_000);
    assert.equal(hidden.status, 404);
    assert.deepEqual(hidden.body, missing.body, "a private document answers exactly like no document");
    assert.equal((await star(key.reader, "space", secret)).status, 404);
    assert.equal((await star(key.reader, "doc", docs.draft)).status, 404, "a draft, for someone who can't read drafts");
    assert.equal((await star(key.editor, "doc", docs.draft)).status, 201, "and for someone who can");
    assert.deepEqual(await names(who.reader), []);
  });

  test("losing the right takes the title away at once; getting it back brings the favorite back", async () => {
    await star(key.member, "doc", docs.open);
    await db().setSpaceGroups(secret, []);
    // A private space with no group is nobody's but an administrator's.
    assert.deepEqual(await names(who.member), [`${STAMP} Handover`]);
    const res = await call(favRoute().GET, request("GET", "/api/favorites", key.member));
    assert.equal(res.status, 200);
    assert.ok(!res.text.includes("Merger") && !res.text.includes("Secret"), "the API never says their names");
    await f.groupFor(secret, "Insiders again", [who.member]);
    assert.deepEqual(await names(who.member), [`${STAMP} Secret`, `${STAMP} Merger`, `${STAMP} Handover`]);

    await fixtureQuery("UPDATE documents SET status = 'draft' WHERE id = $1", [docs.open]);
    assert.ok(!(await names(who.member)).includes(`${STAMP} Handover`), "set back to draft");
    await fixtureQuery("UPDATE documents SET status = 'published', deleted_at = now() WHERE id = $1", [docs.open]);
    assert.ok(!(await names(who.member)).includes(`${STAMP} Handover`), "in the Trash");
    await fixtureQuery("UPDATE documents SET deleted_at = NULL WHERE id = $1", [docs.open]);
    assert.ok((await names(who.member)).includes(`${STAMP} Handover`));
  });

  test("a draft right in one space doesn't show a draft favorite in another", async () => {
    const scoped = await f.user("scoped");
    const other = await f.space("Other");
    await f.grant("Drafts here", scoped, ["document.read_draft"], other);
    const theirs = await f.doc(other, `${STAMP} Their draft`, "draft", "x");
    assert.equal(await fav().addFavorite(viewer(scoped), "doc", theirs), "ok");
    assert.equal(await fav().addFavorite(viewer(scoped), "doc", docs.draft), "gone");
    await fixtureQuery("INSERT INTO user_favorites (user_id, document_id) VALUES ($1, $2)", [scoped, docs.draft]);
    assert.deepEqual(await names(scoped), [`${STAMP} Their draft`]);
  });

  test("Undo puts it back where it was; only your own can be removed", async () => {
    const before = await names(who.member);
    const gone = await unstar(key.member, "doc", docs.secret);
    assert.equal(gone.status, 200);
    assert.deepEqual(await names(who.member), before.filter((n) => !n.endsWith("Merger")));
    assert.equal((await star(key.member, "doc", docs.secret, gone.body.position)).status, 201);
    assert.deepEqual(await names(who.member), before);
    assert.equal((await star(key.member, "doc", docs.secret)).status, 201, "twice changes nothing");
    assert.deepEqual(await names(who.member), before);
    assert.equal((await unstar(key.reader, "doc", docs.secret)).status, 404);
    assert.deepEqual(await names(who.member), before);
  });

  test("the request is held to its shape, and needs a session", async () => {
    for (const [kind, id, position] of [["page", 1], ["doc", "1"], ["doc", 1.5], ["doc", 0], ["doc", 3_000_000_000], ["doc", docs.open, -1]] as const) {
      assert.equal((await star(key.reader, kind, id, position as number | undefined)).status, 400, JSON.stringify([kind, id, position]));
    }
    assert.equal((await unstar(key.reader, "doc", "1%20OR%201")).status, 400);
    assert.equal((await star(null, "doc", docs.open)).status, 401);
  });

  test("fifty is the limit, and one they can't open doesn't hold a place", async () => {
    const many = await f.user("many");
    const session = await f.session(many);
    const made: number[] = [];
    for (let i = 0; i < 50; i++) made.push(await f.doc(open, `${STAMP} many ${i}`, "published", "x"));
    for (const id of made) assert.equal(await fav().addFavorite(viewer(many), "doc", id), "ok");
    const full = await star(session, "doc", docs.open);
    assert.equal(full.status, 409);
    assert.match(full.body.error, /up to 50 favorites/);
    await fixtureQuery("UPDATE documents SET status = 'draft' WHERE id = $1", [made[0]]);
    assert.equal((await star(session, "doc", docs.open)).status, 201);
    await fixtureQuery("UPDATE documents SET status = 'published' WHERE id = $1", [made[0]]);
    assert.equal((await fav().listFavorites(viewer(many))).length, 50, "never more than the limit is listed");
  });
});

describe("the sidebar's page tree", () => {
  let space = 0;
  const p: Record<string, number> = {};
  const read = (session: string, query = "", id = space) => call(treeRoute().GET, request("GET", `/api/spaces/${id}/tree${query}`, session), { id: String(id) });
  /** The tree with nested pages on, asked the way the route asks (the switch is one for every suite on this database, so it isn't flipped here). */
  const nested = async (id: number, role: "viewer" | "editor" = "viewer", parent: number | null = null) => ({
    body: await tree().pagesUnder(space, parent, {
      includeDrafts: await access().canSeeDrafts(viewer(id, role), space),
      find: await visibility().findScopeFor(viewer(id, role)),
      nested: true,
    }),
  });
  const titles = (body: { pages: { title: string }[] }) => body.pages.map((x) => x.title.replace(`${STAMP} `, ""));

  before(async () => {
    space = await f.space("Tree");
    for (const t of ["Alpha", "Beta", "Alpha one", "Alpha one deep", "Under a draft"]) p[t] = await f.doc(space, `${STAMP} ${t}`, "published", "x");
    p["Draft"] = await f.doc(space, `${STAMP} Draft`, "draft", "x");
    for (const [child, parent] of [["Alpha one", "Alpha"], ["Alpha one deep", "Alpha one"], ["Under a draft", "Draft"]]) {
      assert.equal(await tree().setParent(p[child], p[parent]), undefined);
    }
  });

  test("a level at a time, drafts only for who may read them in this space", async () => {
    const top = await nested(who.reader);
    assert.deepEqual(titles(top.body), ["Alpha", "Beta", "Under a draft"], "a page under a draft surfaces for a reader");
    assert.deepEqual(top.body.pages.map((x: { children: boolean }) => x.children), [true, false, false]);
    assert.equal(top.body.more, false);
    assert.deepEqual(titles((await nested(who.reader, "viewer", p["Alpha"])).body), ["Alpha one"]);
    assert.deepEqual(titles((await nested(who.reader, "viewer", p["Draft"])).body), [], "nor does the draft say what is under it");

    assert.deepEqual(titles((await nested(who.editor, "editor")).body), ["Alpha", "Beta", "Draft"]);
    assert.deepEqual(titles((await nested(who.editor, "editor", p["Draft"])).body), ["Under a draft"]);

    const elsewhere = await f.user("elsewhere");
    await f.grant("Drafts elsewhere", elsewhere, ["document.read_draft"], open);
    assert.deepEqual(titles((await nested(elsewhere)).body), ["Alpha", "Beta", "Under a draft"], "a draft right in another space");
    assert.ok(!titles((await read(await f.session(elsewhere))).body).includes("Draft"));
    assert.ok(titles((await read(key.editor)).body).includes("Draft"));
  });

  test("a private space answers 404, like no space; a parent from another space lists nothing", async () => {
    const no = await read(key.reader, "", secret);
    assert.equal(no.status, 404);
    assert.deepEqual(no.body, (await read(key.reader, "", 2_000_000_000)).body);
    assert.deepEqual(titles((await read(key.member, "", secret)).body), ["Merger"]);
    assert.deepEqual((await read(key.reader, `?parent=${docs.secret}`)).body.pages, []);
    assert.equal((await read(key.reader, "?parent=x")).status, 400);
  });

  test("a big space costs one short list, and the page being read is always in it", async () => {
    const big = await f.space("Big");
    await fixtureQuery(
      `INSERT INTO documents (space_id, title, slug, status, author)
       SELECT $1, 'Page ' || lpad(i::text, 4, '0'), 'page-' || i, 'published', 'x' FROM generate_series(1, 400) i`,
      [big]
    );
    const last = (await db().pool().query("SELECT id FROM documents WHERE space_id = $1 ORDER BY title DESC LIMIT 1", [big])).rows[0].id;
    const res = await read(key.reader, "", big);
    assert.equal(res.body.pages.length, 100);
    assert.equal(res.body.more, true);
    const withIt = await read(key.reader, `?also=${last}`, big);
    assert.equal(withIt.body.pages.length, 101);
    assert.equal(withIt.body.pages.at(-1).id, last);
    assert.equal((await read(key.reader, `?also=${docs.secret}`, big)).body.pages.length, 100, "also never reaches outside the space");
  });

  test("with nested pages off (the default) the tree is the space's documents by title", async () => {
    const flat = await tree().pagesUnder(space, null, { includeDrafts: false, nested: false });
    assert.deepEqual(titles(flat), ["Alpha", "Alpha one", "Alpha one deep", "Beta", "Under a draft"]);
    assert.ok(flat.pages.every((x) => !x.children));
    assert.deepEqual((await tree().pagesUnder(space, p["Alpha"], { includeDrafts: false, nested: false })).pages, []);
  });
});
