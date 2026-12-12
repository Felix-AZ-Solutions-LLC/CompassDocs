// A draft shows only in the spaces where the reader holds document.read_draft
// (security review, input F6).
//
// canSeeDrafts(user) without a space answers "in some space". Search, Ask,
// the connector's search and the palette's recents passed that boolean into
// queries that cross spaces, so a draft right in one space showed the drafts
// of every space the person could read. They now pass draftScopeFor(user):
// the spaces where the right is held.
//
// Fixtures: two internal spaces, a draft and a published document in each,
// all four carrying one word nothing else in the database has. Dana holds
// document.read_draft in the first space only; Eve is an editor (drafts
// everywhere); Vic is a viewer (no drafts).
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/sec-drafts-scope.test.ts

import { call, fixtures, request, withRequest } from "./support/route-harness";
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { fixtureQuery } from "./support/retry";

/* eslint-disable @typescript-eslint/no-require-imports */
const db = () => require("../src/lib/db") as typeof import("../src/lib/db");
const access = () => require("../src/lib/access") as typeof import("../src/lib/access");
const scopeLib = () => require("../src/lib/space-scope") as typeof import("../src/lib/space-scope");
/* eslint-enable @typescript-eslint/no-require-imports */

const STAMP = `secdr${Date.now()}`;
const WORD = `zq${STAMP}`;
const fx = fixtures(STAMP);

let spaceA = 0;
let spaceB = 0;
const doc = { draftA: 0, pubA: 0, draftB: 0, pubB: 0 };
const who = { dana: 0, eve: 0, vic: 0 };
const session = { dana: "", eve: "", vic: "" };
let danaToken = "";
let eveToken = "";

const sorted = (xs: number[]) => [...xs].sort((a, b) => a - b);
/** Of the ids returned, the ones that are this file's documents. */
const ours = (ids: number[]) => sorted(ids.filter((id) => Object.values(doc).includes(id)));

describe("drafts across spaces", () => {
  before(async () => {
    await db().getSetting("__schema_bootstrap__");
    spaceA = await fx.space("A");
    spaceB = await fx.space("B");
    doc.draftA = await fx.doc(spaceA, `${STAMP} Draft in A`, "draft", `${WORD} the draft of space A`);
    doc.pubA = await fx.doc(spaceA, `${STAMP} Published in A`, "published", `${WORD} the published one of space A`);
    doc.draftB = await fx.doc(spaceB, `${STAMP} Draft in B`, "draft", `${WORD} the draft of space B`);
    doc.pubB = await fx.doc(spaceB, `${STAMP} Published in B`, "published", `${WORD} the published one of space B`);
    who.dana = await fx.user("dana", "viewer");
    who.eve = await fx.user("eve", "editor");
    who.vic = await fx.user("vic", "viewer");
    await fx.grant("Draft reader of A", who.dana, ["document.read_draft"], spaceA);
    for (const k of ["dana", "eve", "vic"] as const) {
      session[k] = await fx.session(who[k]);
      for (const d of Object.values(doc)) await fixtureQuery(`INSERT INTO doc_views (document_id, user_id) VALUES ($1, $2)`, [d, who[k]]);
    }
    danaToken = (await db().createApiToken(who.dana, `${STAMP} dana`)).token;
    eveToken = (await db().createApiToken(who.eve, `${STAMP} eve`)).token;
  });

  after(async () => {
    await db().pool().query("DELETE FROM api_tokens WHERE user_id = ANY($1::int[])", [fx.userIds]);
    await db().pool().query("DELETE FROM doc_views WHERE user_id = ANY($1::int[])", [fx.userIds]);
    await db().pool().query("DELETE FROM search_log WHERE user_id = ANY($1::int[])", [fx.userIds]).catch(() => {});
    await fx.cleanup();
    await db().pool().end();
  });

  test("draftScopeFor: the spaces where the right is held, not 'somewhere'", async () => {
    const { draftScopeFor, canSeeDrafts } = access();
    const dana = { id: who.dana, role: "viewer" as const };
    assert.deepEqual(await draftScopeFor(dana), [spaceA]);
    assert.equal(await draftScopeFor({ id: who.eve, role: "editor" }), true);
    assert.equal(await draftScopeFor({ id: who.vic, role: "viewer" }), false);
    // The unscoped question still answers "somewhere" (a capability flag); with a space it is exact.
    assert.equal(await canSeeDrafts(dana), true);
    assert.equal(await canSeeDrafts(dana, spaceA), true);
    assert.equal(await canSeeDrafts(dana, spaceB), false);
  });

  test("the SQL filter: published everywhere, drafts only in the listed spaces", () => {
    const { draftFilterSql, draftCondSql, seesDrafts } = scopeLib();
    assert.equal(draftFilterSql(true), "");
    assert.equal(draftFilterSql(false), " AND d.status = 'published'");
    assert.equal(draftFilterSql([]), " AND d.status = 'published'");
    assert.equal(draftFilterSql([7, 3, 7]), " AND (d.status = 'published' OR d.space_id IN (7,3))");
    assert.equal(draftFilterSql([4], ""), " AND (status = 'published' OR space_id IN (4))");
    // Only positive integers are ever written into the SQL.
    assert.equal(draftCondSql([1.5, -2, 0, Number.NaN, "1) OR (1=1" as unknown as number, 9]), "(d.status = 'published' OR d.space_id IN (9))");
    assert.equal(seesDrafts([]), false);
    assert.equal(seesDrafts([1]), true);
    assert.equal(seesDrafts(true), true);
  });

  test("search (/api/search): Dana finds the draft of A and not the draft of B", async () => {
    const { GET } = require("../src/app/api/search/route") as typeof import("../src/app/api/search/route"); // eslint-disable-line @typescript-eslint/no-require-imports
    const hits = async (s: string, extra = "") => {
      const res = await call(GET, request("GET", `/api/search?q=${WORD}${extra}`, s));
      assert.equal(res.status, 200);
      return ours(res.body.hits.map((h: { id: number }) => h.id));
    };
    assert.deepEqual(await hits(session.dana), sorted([doc.draftA, doc.pubA, doc.pubB]));
    assert.deepEqual(await hits(session.eve), sorted(Object.values(doc)), "an editor still finds every draft");
    assert.deepEqual(await hits(session.vic), sorted([doc.pubA, doc.pubB]), "a viewer finds none");
    // The in-space box and the status: operator stay inside the same rule.
    assert.deepEqual(await hits(session.dana, `&space_id=${spaceB}`), [doc.pubB]);
    assert.deepEqual(await hits(session.dana, encodeURIComponent(" status:draft")), [doc.draftA]);
  });

  test("Ask (/api/ai-search): the draft of B is not among Dana's sources", async () => {
    const { POST } = require("../src/app/api/ai-search/route") as typeof import("../src/app/api/ai-search/route"); // eslint-disable-line @typescript-eslint/no-require-imports
    const sources = async (s: string) => {
      const res = await call(POST, request("POST", "/api/ai-search", s, { question: WORD }));
      assert.equal(res.status, 200);
      return ours(res.body.sources.map((x: { id: number }) => x.id));
    };
    assert.deepEqual(await sources(session.dana), sorted([doc.draftA, doc.pubA, doc.pubB]));
    assert.deepEqual(await sources(session.eve), sorted(Object.values(doc)));
    assert.deepEqual(await sources(session.vic), sorted([doc.pubA, doc.pubB]));
  });

  test("the connector (MCP search_docs, list_docs): the same", async () => {
    const mcp = require("../src/app/api/mcp/route") as typeof import("../src/app/api/mcp/route"); // eslint-disable-line @typescript-eslint/no-require-imports
    const tool = async (bearer: string, name: string, args: Record<string, unknown>) => {
      const req = new Request("http://app.sec.test/api/mcp", {
        method: "POST",
        headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json", "x-forwarded-for": "203.0.113.78", host: "app.sec.test" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
      });
      const res = await withRequest(req, () => mcp.POST(req));
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.notEqual(body.result?.isError, true, body.result?.content?.[0]?.text);
      return ours((JSON.parse(body.result.content[0].text) as { id: number }[]).map((h) => h.id));
    };
    assert.deepEqual(await tool(danaToken, "search_docs", { query: WORD }), sorted([doc.draftA, doc.pubA, doc.pubB]));
    assert.deepEqual(await tool(eveToken, "search_docs", { query: WORD }), sorted(Object.values(doc)));
    // The newest documents across spaces (list_docs without a space) follow the same rule.
    assert.ok(!(await tool(danaToken, "list_docs", {})).includes(doc.draftB), "list_docs: no draft of B");
  });

  test("the palette (/api/palette/bootstrap): Dana's recents leave the draft of B out", async () => {
    const { GET } = require("../src/app/api/palette/bootstrap/route") as typeof import("../src/app/api/palette/bootstrap/route"); // eslint-disable-line @typescript-eslint/no-require-imports
    const recents = async (s: string) => {
      const res = await call(GET, request("GET", "/api/palette/bootstrap?limit=12", s));
      assert.equal(res.status, 200);
      return ours(res.body.recent_docs.map((d: { id: number }) => d.id));
    };
    assert.deepEqual(await recents(session.dana), sorted([doc.draftA, doc.pubA, doc.pubB]));
    assert.deepEqual(await recents(session.eve), sorted(Object.values(doc)));
    assert.deepEqual(await recents(session.vic), sorted([doc.pubA, doc.pubB]));
  });

  test("the other cross-space lists: recent documents, the v1 listing and search", async () => {
    const { draftScopeFor, spaceScopeFor } = access();
    const dana = { id: who.dana, role: "viewer" as const };
    const [drafts, scope] = [await draftScopeFor(dana), await spaceScopeFor(dana as never)];
    const recent = await db().listRecentDocuments(200, drafts, scope);
    assert.ok(recent.some((d) => d.id === doc.draftA) && !recent.some((d) => d.id === doc.draftB));
    const v1 = await db().listDocumentsV1({ scope, includeDrafts: drafts, status: "draft", limit: 100, offset: 0 });
    assert.ok(v1.items.some((d) => d.id === doc.draftA) && !v1.items.some((d) => d.id === doc.draftB), "status=draft lists only the drafts of A");
    assert.ok(v1.items.every((d) => d.status === "draft"));
    const none = await db().listDocumentsV1({ scope, includeDrafts: false, status: "draft", limit: 100, offset: 0 });
    assert.ok(none.items.every((d) => d.status === "published"), "without the right, the status filter is ignored as before");
  });
});
