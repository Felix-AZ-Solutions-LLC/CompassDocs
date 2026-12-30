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

// 1.29.12: the Directory's "My pins" are favorites of the account.
describe("favorite people", () => {
  const people: Record<string, number> = {};
  const patch = (session: string | null, body: unknown) => call(favRoute().PATCH, request("PATCH", "/api/favorites", session, body));
  const handOver = (session: string | null, ids: unknown) => call(favRoute().POST, request("POST", "/api/favorites", session, { people: ids }));
  const theirs = async (id: number) => (await fav().listFavorites(viewer(id))).filter((x) => x.kind === "person");
  let who = 0;
  let session = "";
  before(async () => {
    who = await f.user("starrer");
    session = await f.session(who);
    for (const [k, hidden] of [["ann", 0], ["ben", 0], ["cy", 0], ["ghost", 1]] as const) {
      people[k] = (await fixtureQuery("INSERT INTO directory_people (name, title, hidden) VALUES ($1, 'Clerk', $2) RETURNING id", [`${STAMP} ${k}`, hidden])).rows[0].id;
    }
  });
  after(() => fixtureQuery("DELETE FROM directory_people WHERE name LIKE $1 || '%'", [STAMP]));

  test("a person is starred, after the pages; a hidden one answers like nobody", async () => {
    assert.equal((await star(session, "person", people.ann)).status, 201);
    assert.equal((await star(session, "space", open)).status, 201);
    assert.deepEqual((await fav().listFavorites(viewer(who))).map((x) => [x.kind, x.href]), [["space", (await fav().listFavorites(viewer(who)))[0].href], ["person", `/directory/${people.ann}`]]);
    const hidden = await star(session, "person", people.ghost);
    assert.equal(hidden.status, 404);
    assert.deepEqual(hidden.body, (await star(session, "person", 2_000_000_000)).body);
  });

  test("what a browser had pinned moves over once, in its order, without the ones that aren't there", async () => {
    assert.equal((await handOver(session, [people.cy, people.ghost, people.ann, people.ben, 2_000_000_000])).status, 201);
    assert.deepEqual((await theirs(who)).map((x) => x.id), [people.ann, people.cy, people.ben]);
    assert.equal((await handOver(session, [people.cy, people.ben])).status, 201, "twice changes nothing");
    assert.equal((await theirs(who)).length, 3);
    for (const bad of [[], ["1"], [0], "1,2", Array.from({ length: 501 }, (_, i) => i + 1)]) assert.equal((await handOver(session, bad)).status, 400);
    assert.equal((await handOver(null, [people.cy])).status, 401);
  });

  test("a name of one's own: theirs alone, undone by an empty one, kept by Undo", async () => {
    assert.equal((await patch(session, { kind: "person", id: people.cy, label: "  Payroll\n desk " })).status, 200);
    const cy = (await theirs(who)).find((x) => x.id === people.cy)!;
    assert.deepEqual([cy.label, cy.name, cy.sub], ["Payroll desk", `${STAMP} cy`, `${STAMP} cy · Clerk`]);
    const other = await f.user("other-starrer");
    await fav().addFavorite(viewer(other), "person", people.cy);
    assert.equal((await theirs(other))[0].label, `${STAMP} cy`);

    const gone = await unstar(session, "person", people.cy);
    assert.deepEqual(gone.body, { position: cy.position, label: "Payroll desk" });
    await call(favRoute().POST, request("POST", "/api/favorites", session, { kind: "person", id: people.cy, ...gone.body }));
    assert.deepEqual((await theirs(who)).map((x) => x.label), [`${STAMP} ann`, "Payroll desk", `${STAMP} ben`]);

    assert.equal((await patch(session, { kind: "person", id: people.cy, label: "" })).status, 200);
    assert.ok((await theirs(who)).every((x) => x.name === undefined));
    assert.equal((await patch(session, { kind: "person", id: people.ghost, label: "x" })).status, 404);
    assert.equal((await patch(session, { kind: "space", id: open, label: "x" })).status, 400, "only people");
    assert.equal((await patch(session, { kind: "person", id: people.cy })).status, 400);
  });

  test("hidden since: gone from the list, name and all, and back with the person", async () => {
    await fixtureQuery("UPDATE directory_people SET hidden = 1 WHERE id = $1", [people.ben]);
    const res = await call(favRoute().GET, request("GET", "/api/favorites", session));
    assert.ok(!res.text.includes(`${STAMP} ben`));
    await fixtureQuery("UPDATE directory_people SET hidden = 0 WHERE id = $1", [people.ben]);
    assert.equal((await theirs(who)).length, 3);
  });

  test("a hundred people, on their own count", async () => {
    const r = await fixtureQuery("INSERT INTO directory_people (name) SELECT $1 || ' many ' || n FROM generate_series(1, 120) n RETURNING id", [STAMP]);
    assert.equal((await handOver(session, r.rows.map((x: { id: number }) => x.id))).status, 201);
    assert.equal((await theirs(who)).length, 100);
    assert.equal((await star(session, "person", r.rows[119].id)).status, 409);
    assert.equal((await star(session, "doc", docs.open)).status, 201, "documents have their own room");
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

describe("My drafts and Due for review", () => {
  const work = () => require("../src/lib/work-lists") as typeof import("../src/lib/work-lists");
  let mine = { id: 0, role: "editor", username: "", name: "" } as never as Parameters<ReturnType<typeof work>["myDrafts"]>[0];
  const names = (p: { rows: { title: string }[] }) => p.rows.map((r) => r.title.replace(`${STAMP} `, ""));

  before(async () => {
    const id = await f.user("author", "editor");
    mine = { id, role: "editor", username: `${STAMP}-author`, name: `author ${STAMP}` } as never;
    for (let i = 1; i <= 5; i++) {
      const d = await f.doc(open, `${STAMP} D${i}`, "draft", "x", { author: `author ${STAMP}` });
      await fixtureQuery("UPDATE documents SET updated_at = now() - make_interval(days => $2) WHERE id = $1", [d, i]);
    }
    await f.doc(open, `${STAMP} Out`, "published", "x", { author: `author ${STAMP}` });
    await f.doc(secret, `${STAMP} Left behind`, "draft", "x", { author: `author ${STAMP}` });
    for (const [title, space, days] of [["R1", open, 9], ["R2", open, 2], ["Not yet", open, -3], ["Private", secret, 5]] as const) {
      const d = await f.doc(space, `${STAMP} ${title}`, "published", "x");
      await fixtureQuery("UPDATE documents SET review_interval_days = 30, review_due_at = now() - make_interval(days => $2) WHERE id = $1", [d, days]);
    }
  });

  test("every draft of theirs can be reached, a page at a time, and none in a space they can't open", async () => {
    const first = await work().myDrafts(mine, { limit: 3 });
    assert.deepEqual(names(first), ["D1", "D2", "D3"]);
    assert.equal(first.total, 5, "the total is the whole list, not the page");
    assert.deepEqual(names(await work().myDrafts(mine, { limit: 3, offset: 3 })), ["D4", "D5"]);
    assert.deepEqual(names(await work().myDrafts(mine, { limit: 50, q: "d4" })), ["D4"]);
    assert.equal((await work().myDrafts(mine, { limit: 50, q: "%" })).total, 0, "a typed % is a %");
  });

  test("due for review: the longest overdue first, only where the person looks after documents", async () => {
    const due = await work().reviewsDue(mine, { limit: 50, q: STAMP });
    assert.deepEqual(names(due), ["R1", "R2"]);
    const reader = { id: who.reader, role: "viewer", username: "r", name: "r" } as never;
    assert.deepEqual(await work().reviewsDue(reader, { limit: 50 }), { rows: [], total: 0 });
    assert.deepEqual(await work().myDrafts(reader, { limit: 50 }), { rows: [], total: 0 });
  });

  test("a draft right in one space lists that space's reviews and no other's", async () => {
    const id = await f.user("keeper");
    const other = await f.space("Kept");
    await f.grant("Keeper", id, ["document.read_draft"], other);
    const d = await f.doc(other, `${STAMP} Kept page`, "published", "x");
    await fixtureQuery("UPDATE documents SET review_interval_days = 30, review_due_at = now() - interval '1 day' WHERE id = $1", [d]);
    assert.deepEqual(names(await work().reviewsDue({ id, role: "viewer", username: "k", name: "k" } as never, { limit: 50 })), ["Kept page"]);
  });
});

describe("the Status page's changes", () => {
  const admin = () => require("../src/app/api/admin/status/route") as typeof import("../src/app/api/admin/status/route");
  const incidents = () => require("../src/app/api/status/incidents/route") as typeof import("../src/app/api/status/incidents/route");
  let adminKey = "";
  const made: number[] = [];
  const patch = (session: string, body: unknown) => call(admin().PATCH, request("PATCH", "/api/admin/status", session, body));
  const act = (session: string, body: unknown) => call(incidents().POST, request("POST", "/api/status/incidents", session, body));
  const service = async (id: number) => (await db().listStatusServices()).find((s) => s.id === id)!;

  before(async () => {
    adminKey = await f.session(await f.user("boss", "admin"));
  });
  after(async () => {
    for (const id of made) await db().deleteStatusService(id);
  });

  test("a service is edited in place: its incidents stay, and a new source starts over", async () => {
    const s = await db().addStatusService({ name: `${STAMP} Phones`, provider: "manual", source_url: "" });
    made.push(s.id);
    assert.equal((await act(adminKey, { action: "declare", service_id: s.id, title: "No dial tone", severity: "degraded" })).status, 201);

    const renamed = await patch(adminKey, { id: s.id, name: `${STAMP} Desk phones`, provider: "manual", source_url: "" });
    assert.equal(renamed.status, 200);
    assert.equal((await service(s.id)).status, "degraded", "a new name changes nothing else");
    assert.equal((await db().listStatusIncidents()).filter((i) => i.service_id === s.id).length, 1);

    // A polled source is unknown until its check; back to internal, the open incident says how it is.
    await db().updateStatusService(s.id, { name: "x", provider: "rss", source_url: "https://status.example.test/feed" });
    assert.equal((await service(s.id)).status, "unknown");
    await db().updateStatusService(s.id, { name: `${STAMP} Desk phones`, provider: "manual", source_url: "" });
    assert.deepEqual([(await service(s.id)).status, (await service(s.id)).status_detail], ["degraded", "No dial tone"]);
  });

  test("only an administrator edits, with the rules of adding", async () => {
    const id = made[0];
    assert.equal((await patch(key.editor, { id, name: "Mine now", provider: "manual" })).status, 403);
    assert.equal((await patch(key.reader, { id, name: "Mine now", provider: "manual" })).status, 403);
    assert.equal((await patch(adminKey, { id, name: "", provider: "manual" })).status, 400);
    assert.equal((await patch(adminKey, { id, name: "A", provider: "rss", source_url: "http://plain.example.test" })).status, 400);
    assert.equal((await patch(adminKey, { id, name: "A", provider: "carrier pigeon" })).status, 400);
    assert.equal((await patch(adminKey, { id: "1", name: "A", provider: "manual" })).status, 400);
    assert.equal((await patch(adminKey, { id: 2_000_000_000, name: "A", provider: "manual" })).status, 404);
    assert.equal((await service(id)).name, `${STAMP} Desk phones`);
  });

  test("resolving keeps the closing note as the last word, and says so without one", async () => {
    const id = made[0];
    const open = (await db().listStatusIncidents()).find((i) => i.service_id === id)!;
    assert.equal((await act(key.reader, { action: "resolve", incident_id: open.id, note: "x" })).status, 403);
    assert.equal((await act(adminKey, { action: "resolve", incident_id: open.id, note: "x".repeat(2001) })).status, 400);
    assert.equal((await db().getStatusIncident(open.id))!.state, "open", "a refused note resolves nothing");
    assert.equal((await act(adminKey, { action: "resolve", incident_id: open.id, note: "  The carrier replaced a card.  " })).status, 200);
    const after = (await db().listStatusIncidents()).find((i) => i.id === open.id)!;
    assert.equal(after.state, "resolved");
    assert.equal(after.updates.at(-1)!.body, "The carrier replaced a card.");
    assert.equal((await service(id)).status, "operational");

    const second = await act(adminKey, { action: "declare", service_id: id, title: "Again" });
    assert.equal((await act(adminKey, { action: "resolve", incident_id: second.body.id })).status, 200);
    assert.equal((await db().listStatusIncidents()).find((i) => i.id === second.body.id)!.updates.at(-1)!.body, "Resolved.");
  });
});
