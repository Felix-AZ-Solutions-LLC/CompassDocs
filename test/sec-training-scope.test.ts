// The Training section is not a way to read a document (tokens review, F1).
//
// A person holding only the Training section could POST any published
// document's id to /api/training/decks and then open the deck's preview,
// which renders the document: every published document of every private
// space. A deck can now be made only from a document in a space its maker
// can read (the connector's create_training_deck already required that),
// the preview and the deck's question texts are for managers who can read
// the document's space, and the list of candidates offers only readable
// ones. The same gap on "new template from a document" (template.manage)
// is closed with it.
//
// Fixtures: a private space with one published document, an internal space
// with another; Tess holds the Training section and nothing else; Tim holds
// template.manage. No administrator account (see test/handbook-visibility).
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/sec-training-scope.test.ts

import { edition } from "./support/ee-stub";
import { call, fixtures, request, withRequest } from "./support/route-harness";
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";

/* eslint-disable @typescript-eslint/no-require-imports */
const db = () => require("../src/lib/db") as typeof import("../src/lib/db");
const decksRoute = () => require("../src/app/api/training/decks/route") as typeof import("../src/app/api/training/decks/route");
const deckRoute = () => require("../src/app/api/training/decks/[id]/route") as typeof import("../src/app/api/training/decks/[id]/route");
const previewPage = () => require("../src/app/(app)/training/preview/[id]/page") as typeof import("../src/app/(app)/training/preview/[id]/page");
const templatesRoute = () => require("../src/app/api/admin/templates/route") as typeof import("../src/app/api/admin/templates/route");
/* eslint-enable @typescript-eslint/no-require-imports */

const STAMP = `sectr${Date.now()}`;
const SECRET = `Payroll bands ${STAMP}: the confidential table.`;
const QUIZ = `\n\n:::quiz\nQ: What is the secret band ${STAMP}?\n- [x] A\n- [ ] B\n:::\n`;
const fx = fixtures(STAMP);

let priv = 0;
let open = 0;
const doc = { secret: 0, secretDraft: 0, shared: 0, secretDeck: 0 };
let tess = "";
let tessId = 0;
let tim = "";
let insider = "";
let adminMadeDeck = 0;
const deckIds: number[] = [];
const templateIds: number[] = [];

describe("training decks and the space scope", () => {
  before(async () => {
    edition.features.push("training");
    await db().getSetting("__schema_bootstrap__");
    priv = await fx.space("Private", "private");
    open = await fx.space("Open", "internal");
    doc.secret = await fx.doc(priv, `${STAMP} Salary bands`, "published", SECRET + QUIZ);
    doc.secretDeck = await fx.doc(priv, `${STAMP} Private onboarding`, "published", `Private onboarding ${STAMP}.${QUIZ}`);
    doc.secretDraft = await fx.doc(priv, `${STAMP} Draft plan`, "draft", `Draft plan ${STAMP}.`);
    doc.shared = await fx.doc(open, `${STAMP} Fire safety`, "published", `Fire safety ${STAMP}.${QUIZ}`);

    tessId = await fx.user("tess", "viewer");
    await fx.grant("Training only", tessId, ["training.deck_read", "training.deck_manage", "training.deck_preview", "training.assignment_manage"]);
    tess = await fx.session(tessId);
    const timId = await fx.user("tim", "viewer");
    await fx.grant("Templates only", timId, ["template.read", "template.manage"]);
    tim = await fx.session(timId);
    // Someone who can read the private space and holds both.
    const insiderId = await fx.user("ines", "viewer");
    await fx.groupFor(priv, "Private readers", [insiderId]);
    await fx.grant("Training and templates", insiderId, ["training.deck_read", "training.deck_manage", "training.deck_preview", "template.read", "template.manage", "document.read_draft"]);
    insider = await fx.session(insiderId);
    // A deck that already exists on a private document (made by someone who could read it).
    adminMadeDeck = (await db().createTrainingDeck(doc.secretDeck, { due_days: null, assign_new_members: false }, insiderId))!.id;
    deckIds.push(adminMadeDeck);
  });

  after(async () => {
    edition.features.splice(edition.features.indexOf("training"), 1);
    await db().pool().query("DELETE FROM training_decks WHERE document_id = ANY($1::int[])", [fx.docIds]);
    if (templateIds.length) await db().pool().query("DELETE FROM doc_templates WHERE id = ANY($1::int[])", [templateIds]);
    await db().pool().query("DELETE FROM audit_log WHERE actor_id = ANY($1::int[])", [fx.userIds]);
    await fx.cleanup();
    await db().pool().end();
  });

  const create = (session: string, documentId: number) => call(decksRoute().POST, request("POST", "/api/training/decks", session, { document_id: documentId }));

  test("a deck cannot be made from a document in a space its maker cannot read", async () => {
    const refused = await create(tess, doc.secret);
    assert.equal(refused.status, 400);
    assert.equal(refused.body.error, "Pick a published document to turn into a training deck.");
    // The same answer as for a document that does not exist: nothing to tell them apart by.
    assert.deepEqual((await create(tess, 2_000_000_000)).body, refused.body);
    assert.equal((await db().pool().query("SELECT count(*)::int AS n FROM training_decks WHERE document_id = $1", [doc.secret])).rows[0].n, 0);

    const ok = await create(tess, doc.shared);
    assert.equal(ok.status, 201, "a document she can read still becomes a deck");
    deckIds.push(ok.body.id);
    // Someone who reads the private space makes a deck from it, as before.
    const inside = await create(insider, doc.secret);
    assert.equal(inside.status, 201);
    deckIds.push(inside.body.id);
  });

  test("the candidates offered are the documents of readable spaces", async () => {
    const forTess = await call(decksRoute().GET, request("GET", "/api/training/decks", tess));
    assert.equal(forTess.status, 200);
    assert.ok(!forTess.text.includes("Draft plan"), "never a draft");
    const titles = (forTess.body.candidates as { id: number; title: string }[]).map((c) => c.id);
    assert.ok(!titles.includes(doc.secret) && !titles.includes(doc.secretDeck), "no private document among Tess's candidates");
    assert.ok(!JSON.stringify(forTess.body.candidates).includes("Salary bands"));
  });

  test("the preview renders the document only for a manager who can read its space", async () => {
    const page = previewPage().default;
    const open404 = async (session: string, deckId: number) => {
      try {
        const out = await withRequest(request("GET", `/training/preview/${deckId}`, session), () => page({ params: Promise.resolve({ id: String(deckId) }) }));
        return { element: out as { props?: { slides?: unknown } } };
      } catch (e) {
        return { thrown: String((e as { digest?: string; message?: string }).digest ?? (e as Error).message) };
      }
    };
    // Tess and the private deck (the one that already existed, and the one the insider just made).
    for (const id of deckIds.filter((d) => d !== deckIds[1])) {
      const r = await open404(tess, id);
      assert.ok(r.thrown && /404|NOT_FOUND/i.test(r.thrown), `deck ${id}: not found for Tess (${JSON.stringify(r.thrown)})`);
    }
    const own = await open404(tess, deckIds[1]);
    assert.ok(own.element, "her own deck, from a space she reads, previews");
    assert.ok(JSON.stringify(own.element!.props).includes(`Fire safety ${STAMP}`));
    const inside = await open404(insider, adminMadeDeck);
    assert.ok(inside.element, "a manager who reads the private space previews its deck");
    assert.ok(JSON.stringify(inside.element!.props).includes(`Private onboarding ${STAMP}`));
  });

  test("a deck's question texts (the document's words) follow the same rule; who is assigned does not", async () => {
    const get = (session: string) => call(deckRoute().GET, request("GET", `/api/training/decks/${adminMadeDeck}`, session), { id: String(adminMadeDeck) });
    const forTess = await get(tess);
    assert.equal(forTess.status, 200, "the Training section still sees the deck and its people");
    assert.deepEqual(forTess.body.question_stats, []);
    assert.ok(!forTess.text.includes("secret band"));
    const inside = await get(insider);
    assert.equal(inside.body.question_stats.length, 1);
    assert.match(JSON.stringify(inside.body.question_stats), /secret band/);
  });

  test("a template cannot be made from a document its maker cannot read", async () => {
    const make = (session: string, fromDoc: number) => call(templatesRoute().POST, request("POST", "/api/admin/templates", session, { from_doc_id: fromDoc, name: `${STAMP} tpl ${fromDoc}` }));
    for (const id of [doc.secret, doc.secretDraft]) {
      const refused = await make(tim, id);
      assert.equal(refused.status, 404, `document ${id}`);
      assert.equal(refused.body.error, "Source document not found.");
    }
    assert.equal((await db().pool().query("SELECT count(*)::int AS n FROM doc_templates WHERE name LIKE $1", [`${STAMP}%`])).rows[0].n, 0);
    const ok = await make(tim, doc.shared);
    assert.equal(ok.status, 201);
    templateIds.push(ok.body.template.id);
    assert.match(ok.body.template.body, new RegExp(`Fire safety ${STAMP}`));
    // With the space and the draft right, the private draft is a source as before.
    const inside = await make(insider, doc.secretDraft);
    assert.equal(inside.status, 201);
    templateIds.push(inside.body.template.id);
  });
});
