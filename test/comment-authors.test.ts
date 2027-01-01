// A document's authors hear about comments (1.39.0): who is told when
// somebody writes one. Mentions and the people in the thread are told as
// before; each person is told once.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/comment-authors.test.ts

import { call, fixtures, request } from "./support/route-harness";
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";

/* eslint-disable @typescript-eslint/no-require-imports */
const db = () => require("../src/lib/db") as typeof import("../src/lib/db");
const comments = () => require("../src/app/api/documents/[id]/comments/route") as { POST: any };
/* eslint-enable @typescript-eslint/no-require-imports */

const STAMP = `cauthors${Date.now()}`;
const fx = fixtures(STAMP);
const people = ["first", "last", "reader", "other", "gone"] as const;
type Who = (typeof people)[number];
const who = {} as Record<Who, number>;
const s = {} as Record<Who, string>;
const name = (w: Who) => `${w} ${STAMP}`;
let home = 0;
let n = 0;

/** A page first written by one person and, when given, changed by another. */
async function page(first: string, last?: string, space = home, status: "draft" | "published" = "published"): Promise<number> {
  const id = await fx.doc(space, `${STAMP} page ${++n}`, status, "Text.", { author: first });
  if (last) await db().updateDocument(id, { content: `Text ${n}.`, author: last, versionNote: "x" });
  return id;
}
/** Who got which notice about this page, once the comment is in (they are sent after the answer). */
async function told(doc: number, as: Who, mention_ids: number[] = []): Promise<string[]> {
  const r = await call(comments().POST, request("POST", `/api/documents/${doc}/comments`, s[as], { body: "Is step 3 right?", mention_ids }), { id: String(doc) });
  assert.equal(r.status, 201, r.text);
  await new Promise((ok) => setTimeout(ok, 400));
  const { rows } = await db().pool().query("DELETE FROM notifications WHERE link LIKE $1 RETURNING user_id, kind", [`/doc/${doc}#%`]);
  return rows.map((x) => `${people.find((w) => who[w] === x.user_id)} ${x.kind}`).sort();
}

describe("who hears about a comment", () => {
  before(async () => {
    home = await fx.space("home");
    for (const w of people) {
      who[w] = await fx.user(w);
      s[w] = await fx.session(who[w]);
    }
    await db().pool().query("UPDATE users SET status = 'disabled' WHERE id = $1", [who.gone]);
  });
  after(async () => {
    await db().pool().query("DELETE FROM notifications WHERE user_id = ANY($1::int[])", [fx.userIds]);
    await db().pool().query("DELETE FROM audit_log WHERE actor_id = ANY($1::int[])", [fx.userIds]);
    await fx.cleanup();
    await db().pool().end();
  });

  test("the author of the newest version, and whoever wrote it first", async () => {
    assert.deepEqual(await told(await page(name("first")), "reader"), ["first comment"]);
    assert.deepEqual(await told(await page(name("first"), name("last")), "reader"), ["first comment", "last comment"]);
    assert.deepEqual(await told(await page(name("first"), name("first")), "reader"), ["first comment"], "one person, one notice");
  });

  test("never the commenter, and nobody else for a page whose authors have no account", async () => {
    assert.deepEqual(await told(await page(name("first")), "first"), []);
    assert.deepEqual(await told(await page(name("first"), name("last")), "last"), ["first comment"]);
    assert.deepEqual(await told(await page("Import"), "reader"), []);
    assert.deepEqual(await told(await page(name("gone")), "reader"), [], "an account that is closed");
  });

  test("once when they are mentioned or already in the thread; the thread hears as before", async () => {
    const doc = await page(name("first"), name("last"));
    assert.deepEqual(await told(doc, "reader", [who.first]), ["first mention", "last comment"]);
    assert.deepEqual(await told(doc, "first"), ["last comment", "reader comment"]);
    assert.deepEqual(await told(doc, "other"), ["first comment", "last comment", "reader comment"]);
  });

  test("not somebody who can no longer read it: a private space, a draft", async () => {
    const shut = await fx.space("shut", "private");
    await fx.groupFor(shut, "shut", [who.reader, who.last]);
    assert.deepEqual(await told(await page(name("first"), name("last"), shut), "reader"), ["last comment"]);
    const draft = await page(name("first"), name("last"), home, "draft");
    await fx.grant("Drafts", who.reader, ["document.read_draft"], home);
    await fx.grant("Drafts too", who.last, ["document.read_draft"], home);
    assert.deepEqual(await told(draft, "reader"), ["last comment"]);
  });

  test("a version its own account saved is that account's, not a namesake's; a name changed since is found through the directory", async () => {
    const twin = (await db().pool().query("INSERT INTO users (username, name, email, role, status) VALUES ($1, $2, '', 'viewer', 'active') RETURNING id", [`${STAMP}-twin`, name("first")])).rows[0].id as number;
    fx.userIds.push(twin);
    const doc = await page(name("first"));
    await db().pool().query("UPDATE doc_versions SET published_by = $2 WHERE document_id = $1", [doc, who.first]);
    assert.deepEqual(await told(doc, "reader"), ["first comment"]);

    const person = (await db().pool().query("INSERT INTO directory_people (name) VALUES ($1) RETURNING id", [`Old ${STAMP}`])).rows[0].id as number;
    await db().pool().query("UPDATE users SET directory_person_id = $2 WHERE id = $1", [who.other, person]);
    try {
      assert.deepEqual(await told(await page(`Old ${STAMP}`), "reader"), ["other comment"]);
    } finally {
      await db().pool().query("UPDATE users SET directory_person_id = NULL WHERE id = $1", [who.other]);
      await db().pool().query("DELETE FROM directory_people WHERE id = $1", [person]);
    }
  });
});
