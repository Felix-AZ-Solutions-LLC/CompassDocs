// Saving a sub-page leaves it where it is. The document editor (PUT
// /api/documents/[id]) and Claude (update_doc over /api/mcp) both send the
// parent with every save; a parent that did not change used to send the page
// to the end of its siblings, because setParent took a new place each time.
//
// The routes are called directly (next/headers is a stub serving the request
// under test, as in test/training-signature.test.ts).
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/subpage-order.test.ts

import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";
import path from "node:path";
import { pool, getSetting, setSetting, createDocument, createSession, createApiToken, deleteDocument } from "../src/lib/db";
import { childrenOf, moveSibling, setParent } from "../src/lib/doc-tree";
import { newToken } from "../src/lib/password";
import { fixtureQuery } from "./support/retry";

let currentRequest: Request | null = null;
const HEADERS_STUB = path.join(__dirname, "stubs", "next-headers.subpage-order.virtual.js");
{
  const jar = () => {
    const m = /(?:^|;\s*)compass_session=([^;]+)/.exec(currentRequest?.headers.get("cookie") ?? "");
    return new Map(m ? [["compass_session", m[1]]] : []);
  };
  const headers = new Module(HEADERS_STUB);
  headers.filename = HEADERS_STUB;
  headers.loaded = true;
  headers.exports = {
    headers: async () => new Headers(currentRequest?.headers ?? {}),
    cookies: async () => ({
      get: (name: string) => (jar().has(name) ? { name, value: jar().get(name) } : undefined),
      getAll: () => [...jar()].map(([name, value]) => ({ name, value })),
      has: (name: string) => jar().has(name),
    }),
    draftMode: async () => ({ isEnabled: false }),
  };
  require.cache[HEADERS_STUB] = headers;
  const loader = Module as unknown as { _resolveFilename: (request: string, ...rest: unknown[]) => string };
  const resolveFilename = loader._resolveFilename;
  loader._resolveFilename = function (request: string, ...rest: unknown[]) {
    return request === "next/headers" ? HEADERS_STUB : resolveFilename.call(this, request, ...rest);
  };
}

const STAMP = `subpage-${Date.now()}`;
let nestedBefore: string | null | undefined;
let userId = 0;
let session = "";
let bearer = "";
let spaceA = 0;
let spaceB = 0;
let parent = 0;
const kids: number[] = [];

async function space(tag: string): Promise<number> {
  return (await fixtureQuery("INSERT INTO spaces (name, slug, icon, description, visibility) VALUES ($1, $2, '📁', '', 'internal') RETURNING id", [`${STAMP} ${tag}`, `${STAMP}-${tag}`])).rows[0].id;
}
async function page(title: string, spaceId = spaceA): Promise<number> {
  return (await createDocument({ space_id: spaceId, title: `${STAMP} ${title}`, type: "knowledge", status: "draft", content: "Text.", summary: "", tags: [], author: "test" })).id;
}
const order = async (id = parent) => (await childrenOf(id, { includeDrafts: true })).map((c) => c.id);

async function put(id: number, body: Record<string, unknown>): Promise<{ status: number; body: any }> {
  const { PUT } = await import("../src/app/api/documents/[id]/route");
  currentRequest = new Request(`http://localhost/api/documents/${id}`, {
    method: "PUT",
    headers: { cookie: `compass_session=${session}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  try {
    const res = await PUT(currentRequest, { params: Promise.resolve({ id: String(id) }) });
    return { status: res.status, body: await res.json() };
  } finally {
    currentRequest = null;
  }
}

async function updateDoc(args: Record<string, unknown>): Promise<any> {
  const mcp = await import("../src/app/api/mcp/route");
  currentRequest = new Request("http://localhost/api/mcp", {
    method: "POST",
    headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "update_doc", arguments: args } }),
  });
  try {
    const body = await (await mcp.POST(currentRequest)).json();
    return JSON.parse(body.result.content[0].text);
  } finally {
    currentRequest = null;
  }
}

before(async () => {
  nestedBefore = await getSetting("nested_pages_enabled");
  await setSetting("nested_pages_enabled", "1");
  userId = (await fixtureQuery("INSERT INTO users (username, name, email, role, status) VALUES ($1, 'Sub Admin', $2, 'admin', 'active') RETURNING id", [STAMP, `${STAMP}@example.test`])).rows[0].id;
  session = newToken();
  await createSession(session, userId, new Date(Date.now() + 3_600_000).toISOString());
  bearer = (await createApiToken(userId, STAMP, ["read", "write"])).token;
  spaceA = await space("a");
  spaceB = await space("b");
  parent = await page("Parent");
  for (const t of ["First", "Second", "Third"]) {
    const id = await page(t);
    assert.equal(await setParent(id, parent), undefined);
    kids.push(id);
  }
});

after(async () => {
  if (nestedBefore === null || nestedBefore === undefined) await pool().query("DELETE FROM settings WHERE key = 'nested_pages_enabled'");
  else await setSetting("nested_pages_enabled", nestedBefore);
  await pool().query("DELETE FROM audit_log WHERE actor_id = $1", [userId]);
  await fixtureQuery("DELETE FROM documents WHERE space_id = ANY($1)", [[spaceA, spaceB]]);
  await fixtureQuery("DELETE FROM users WHERE id = $1", [userId]);
  await pool().query("DELETE FROM spaces WHERE id = ANY($1)", [[spaceA, spaceB]]);
});

describe("saving a sub-page with the parent it already has", () => {
  test("the editor's save keeps its place among its siblings", async () => {
    const [first, second, third] = kids;
    const r = await put(first, { title: `${STAMP} First`, content: "Edited text.", parent_id: parent });
    assert.equal(r.status, 200);
    assert.equal(r.body.parentWarning, undefined);
    assert.deepEqual(await order(), [first, second, third]);
  });

  test("Claude's update_doc keeps it too", async () => {
    const [first, second, third] = kids;
    const r = await updateDoc({ id: second, content: "Edited by Claude.", parent });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.deepEqual(await order(), [first, second, third]);
  });

  test("an order made by hand survives a save", async () => {
    const [first, second, third] = kids;
    assert.equal(await moveSibling(third, -1), true);
    assert.deepEqual(await order(), [first, third, second]);
    await put(third, { content: "Again.", parent_id: parent });
    assert.deepEqual(await order(), [first, third, second]);
  });

  test("a real move still goes to the end of the new parent's pages, and top level still clears", async () => {
    const [first, second, third] = kids;
    const other = await page("Other parent");
    const resident = await page("Resident");
    await setParent(resident, other);
    assert.equal((await put(first, { parent_id: other })).body.parentWarning, undefined);
    assert.deepEqual(await order(other), [resident, first]);
    await put(first, { parent_id: null });
    assert.deepEqual(await order(other), [resident]);
    await put(first, { parent_id: parent });
    assert.deepEqual(await order(), [third, second, first], "nested again: last");
  });

  test("a parent in the Trash doesn't get in the way of a save, or lose its page", async () => {
    const trashed = await page("Trashed parent");
    const kid = await page("Kid");
    await setParent(kid, trashed);
    await deleteDocument(trashed);
    const r = await put(kid, { content: "Still here.", parent_id: trashed });
    assert.equal(r.body.parentWarning, undefined);
    assert.equal((await pool().query("SELECT parent_id FROM documents WHERE id = $1", [kid])).rows[0].parent_id, trashed);
  });

  test("moving to another space with the old parent is still refused", async () => {
    const [, second] = kids;
    const r = await put(second, { space_id: spaceB, parent_id: parent });
    assert.match(r.body.parentWarning, /same space/);
    assert.equal((await pool().query("SELECT parent_id FROM documents WHERE id = $1", [second])).rows[0].parent_id, null);
  });
});

describe("GET /api/documents/lookup (the editor's parent picker)", () => {
  async function lookup(qs: string): Promise<{ id: number; title: string }[]> {
    const { GET } = await import("../src/app/api/documents/lookup/route");
    currentRequest = new Request(`http://localhost/api/documents/lookup?${qs}`, { headers: { cookie: `compass_session=${session}` } });
    try {
      return (await (await GET(currentRequest)).json()).docs;
    } finally {
      currentRequest = null;
    }
  }

  test("include names the present parent even when it is outside the list's limit, and only in the space asked for", async () => {
    const last = await page("zzz last in the alphabet");
    const base = `space=${spaceA}&limit=2`;
    assert.ok(!(await lookup(base)).some((d) => d.id === last));
    const listed = await lookup(`${base}&include=${last}`);
    assert.deepEqual([listed.length, listed[0].id], [2, last]);
    const elsewhere = await page("zzz elsewhere", spaceB);
    assert.ok(!(await lookup(`${base}&include=${elsewhere}`)).some((d) => d.id === elsewhere));
    assert.equal((await lookup(`${base}&include=x`)).length, 2);
  });
});
