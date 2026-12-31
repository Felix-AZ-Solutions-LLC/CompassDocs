// Someone named under a space's "Who can edit" can edit there, whatever
// their account's own role is (1.34.0).
//
// Settings > Spaces has offered every active account since 1.0, but the role
// it assigns ("Space author") held only space.author: the Edit button showed,
// the editor and every save asked for document.update as well, and a Reader
// was dropped on the Dashboard.
//
// Fixtures: Vera, Gus (through a group) and Cora (a custom role holding only
// "Author in space") are Readers who may edit Handled; nobody of them may
// edit Other. Rae is a Reader with nothing.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/space-author-edits.test.ts

import { call, fixtures, request } from "./support/route-harness";
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { PRESET_ROLES, SPACE_ROLES, permission } from "../src/lib/permissions";

const STAMP = `spau${Date.now()}`;
/* eslint-disable @typescript-eslint/no-require-imports */
const db = () => require("../src/lib/db") as typeof import("../src/lib/db");
const access = () => require("../src/lib/access") as typeof import("../src/lib/access");
const authz = () => require("../src/lib/authz") as typeof import("../src/lib/authz");
const docs = () => require("../src/app/api/documents/route") as typeof import("../src/app/api/documents/route");
const docRoute = () => require("../src/app/api/documents/[id]/route") as typeof import("../src/app/api/documents/[id]/route");
/* eslint-enable @typescript-eslint/no-require-imports */

const fx = fixtures(STAMP);
let handled = 0;
let other = 0;
const id = { vera: 0, gus: 0, cora: 0, rae: 0 };
const session = { vera: "", gus: "", cora: "", rae: "" };
type Who = keyof typeof id;
let elsewhere = 0;

const as = (who: Who) => ({ id: id[who], role: "viewer" as const });
const put = (who: Who, docId: number, body: Record<string, unknown>) =>
  call(docRoute().PUT, request("PUT", `/api/documents/${docId}`, session[who], body), { id: String(docId) });
const create = (who: Who, spaceId: number, title: string) =>
  call(docs().POST, request("POST", "/api/documents", session[who], { space_id: spaceId, title, type: "knowledge", status: "draft", content: "New.", summary: "", tags: [] }));

before(async () => {
  await db().getSetting("__schema_bootstrap__");
  handled = await fx.space("Handled");
  other = await fx.space("Other");
  elsewhere = await fx.doc(other, `${STAMP} Elsewhere`, "draft", "Before.");
  for (const who of Object.keys(id) as Who[]) {
    id[who] = await fx.user(who, "viewer");
    session[who] = await fx.session(id[who]);
  }
  const priv = await fx.space("Group's own", "private");
  const group = await fx.groupFor(priv, "Writers", [id.gus]);
  await db().setSpaceEditors(handled, [id.vera]);
  await db().setSpaceEditorGroups(handled, [group]);
  await fx.grant("Author only", id.cora, ["space.author"], handled);
});

after(async () => {
  await fx.cleanup();
  await db().pool().end();
});

describe("a Reader who may edit one space", () => {
  for (const [who, how] of [["vera", "named on the space"], ["gus", "through a group"], ["cora", "through a custom role with Author in space"]] as [Who, string][]) {
    test(`${how}: edits and creates there, and nowhere else`, async () => {
      assert.equal(await access().canEditSpace(as(who), handled), true, "the Edit button shows");
      const doc = await fx.doc(handled, `${STAMP} Page for ${who}`, "published", "Before.");
      const saved = await put(who, doc, { title: `${STAMP} Page for ${who}`, content: "After." });
      assert.ok(saved.status < 300, `the edit is taken: ${saved.status} ${saved.text}`);
      const made = await create(who, handled, `${STAMP} By ${who}`);
      assert.equal(made.status, 201, made.text);

      assert.equal(await access().canEditSpace(as(who), other), false);
      assert.equal((await put(who, elsewhere, { content: "Mine now." })).status, 403);
      assert.equal((await create(who, other, `${STAMP} Not here`)).status, 403);
      assert.equal((await db().getDocument(elsewhere))!.content, "Before.");
    });
  }

  test("a Reader without it is refused", async () => {
    const doc = await fx.doc(handled, `${STAMP} Page`, "published", "Before.");
    assert.equal((await put("rae", doc, { content: "After." })).status, 403);
    assert.equal((await create("rae", handled, `${STAMP} Nope`)).status, 403);
  });

  test("they find and finish their own draft, move it and put it in the Trash", async () => {
    const made = await create("vera", handled, `${STAMP} Draft`);
    const draft = made.body.doc.id as number;
    assert.equal((await call(docRoute().GET, request("GET", `/api/documents/${draft}`, session.vera), { id: String(draft) })).status, 200);
    assert.equal((await put("vera", draft, { content: "More." })).status, 200);
    assert.equal(await access().canSeeDrafts(as("vera"), handled), true);
    assert.equal(await access().canSeeDrafts(as("vera"), other), false, "drafts of other spaces stay hidden");
    for (const key of ["document.move", "document.restore", "attachment.upload", "attachment.delete", "document.version_restore"] as const) {
      assert.equal(await access().userHolds(as("vera"), key, { spaceId: handled }), true, key);
      assert.equal(await access().userHolds(as("vera"), key, { spaceId: other }), false, key);
    }
    assert.equal((await call(docRoute().DELETE, request("DELETE", `/api/documents/${draft}`, session.vera), { id: String(draft) })).status, 200);
  });

  test("it is not a way round review, and makes no public link", async () => {
    for (const key of ["document.publish", "document.delete_published", "document.share_create", "document.share_read", "change_request.decide"] as const)
      assert.equal(await access().userHolds(as("vera"), key, { spaceId: handled }), false, key);
  });

  test("the editor's writing help answers them, and nobody without a space to edit", async () => {
    assert.equal(await access().userHolds(as("vera"), "ai.write_assist"), true);
    assert.equal(await access().userHolds(as("vera"), "ai.proofread"), true);
    assert.equal(await access().userHolds(as("rae"), "ai.write_assist"), false);
  });
});

describe("what the roles say", () => {
  test("Space author is what an Editor may do in a space, less the public links", () => {
    const editor = (PRESET_ROLES.editor.permissions as readonly string[]).filter((k) => !(PRESET_ROLES.viewer.permissions as readonly string[]).includes(k));
    const wanted = editor.filter((k) => permission(k as never).scope === "space" && !k.startsWith("document.share_")).sort();
    assert.deepEqual([...SPACE_ROLES["space-author"].permissions].sort(), wanted);
  });

  test("Explain access names the role that lets a custom author edit", async () => {
    const why = await authz().explain(id.cora, "document.update", handled);
    assert.equal(why.granted, true);
    assert.match(why.via[0].role, /Author only/);
    assert.equal((await authz().explain(id.cora, "document.update", other)).granted, false);
    const all = await authz().effectivePermissions(id.cora);
    assert.deepEqual(all.find((e) => e.permission === "document.create")?.scope, [handled]);
  });

  test("saving the space's form leaves a narrower role as narrow as it was", async () => {
    const editors = await db().getSpaceEditorUserIds(handled);
    assert.ok(editors.includes(id.cora) && editors.includes(id.vera), "the form lists both");
    await db().setSpaceEditors(handled, editors);
    assert.equal(await access().userHolds(as("cora"), "document.delete_draft", { spaceId: handled }), false, "not handed the fuller role");
    assert.equal(await access().canEditSpace(as("cora"), handled), true);
    assert.equal(await access().userHolds(as("vera"), "document.delete_draft", { spaceId: handled }), true, "and the one named there keeps it");
  });
});
