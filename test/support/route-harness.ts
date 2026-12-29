// Route handlers called outside Next, for the security suites (test/sec-*):
// next/headers resolves to a stub that serves the request under test, the
// way test/ack-record.test.ts does it inline. `import "./support/route-harness"`
// goes FIRST among a file's imports (before anything that loads a route or
// lib/auth), and routes are required lazily inside the tests.
//
// Fixtures made here carry the caller's stamp, and cleanup() removes exactly
// those rows: the suites run in parallel against one database.

import Module from "node:module";
import path from "node:path";

let currentRequest: Request | null = null;

function cookieJar(): Map<string, string> {
  const jar = new Map<string, string>();
  for (const part of (currentRequest?.headers.get("cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) jar.set(part.slice(0, i).trim(), decodeURIComponent(part.slice(i + 1).trim()));
  }
  return jar;
}

const HEADERS_STUB = path.join(__dirname, "..", "stubs", "next-headers.sec-harness.virtual.js");
if (!require.cache[HEADERS_STUB]) {
  const headers = new Module(HEADERS_STUB);
  headers.filename = HEADERS_STUB;
  headers.loaded = true;
  headers.exports = {
    headers: async () => new Headers(currentRequest?.headers ?? {}),
    cookies: async () => {
      const jar = cookieJar();
      return {
        get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
        getAll: () => [...jar].map(([name, value]) => ({ name, value })),
        has: (name: string) => jar.has(name),
        set: () => {},
        delete: () => {},
      };
    },
    draftMode: async () => ({ isEnabled: false }),
  };
  require.cache[HEADERS_STUB] = headers;
  const loader = Module as unknown as {
    _resolveFilename: (request: string, parent: unknown, ...rest: unknown[]) => string;
  };
  const resolveFilename = loader._resolveFilename;
  loader._resolveFilename = function (request: string, parent: unknown, ...rest: unknown[]) {
    if (request === "next/headers") return HEADERS_STUB;
    return resolveFilename.call(this, request, parent, ...rest);
  };
}

/* eslint-disable @typescript-eslint/no-require-imports */
const db = () => require("../../src/lib/db") as typeof import("../../src/lib/db");
const retry = () => require("./retry") as typeof import("./retry");
const password = () => require("../../src/lib/password") as typeof import("../../src/lib/password");
/* eslint-enable @typescript-eslint/no-require-imports */

export interface Answer {
  status: number;
  body: any;
  text: string;
  headers: Headers;
}

/** Run `fn` with `req` as the request next/headers serves. */
export async function withRequest<T>(req: Request, fn: () => Promise<T>): Promise<T> {
  const before = currentRequest;
  currentRequest = req;
  try {
    return await fn();
  } finally {
    currentRequest = before;
  }
}

/** Call a route handler with the request in scope; the body read as text and, when it is JSON, parsed. */
export async function call(
  handler: (req: any, ctx: any) => Promise<Response | undefined> | Response,
  req: Request,
  params: Record<string, string> = {}
): Promise<Answer> {
  return withRequest(req, async () => {
    const res = await handler(req, { params: Promise.resolve(params) });
    if (!res) throw new Error("the handler answered nothing");
    const text = await res.text();
    let body: any = null;
    try {
      body = JSON.parse(text);
    } catch {
      /* not JSON */
    }
    return { status: res.status, body, text, headers: res.headers };
  });
}

const HOST = "app.sec.test";

/** A request as a signed-in browser sends it (same-origin Origin on writes). */
export function request(method: string, pathAndQuery: string, session: string | null, body?: unknown, headers: Record<string, string> = {}): Request {
  const h: Record<string, string> = { host: HOST, "x-forwarded-for": "203.0.113.77", ...headers };
  if (session) h.cookie = `compass_session=${session}`;
  if (method !== "GET") h.origin = `http://${HOST}`;
  let payload: BodyInit | undefined;
  if (body !== undefined) {
    if (typeof body === "string" || body instanceof FormData) payload = body;
    else {
      payload = JSON.stringify(body);
      if (!("content-type" in h)) h["content-type"] = "application/json";
    }
  }
  return new Request(`http://${HOST}${pathAndQuery}`, { method, headers: h, body: payload });
}

/** One suite's fixtures: accounts, spaces, groups, roles and documents named after its stamp. */
export function fixtures(stamp: string) {
  const userIds: number[] = [];
  const spaceIds: number[] = [];
  const groupIds: number[] = [];
  const roleIds: number[] = [];
  const docIds: number[] = [];
  return {
    userIds,
    spaceIds,
    docIds,
    /** An active account with the ladder role `role`. */
    async user(tag: string, role: "viewer" | "editor" | "admin" = "viewer", extra: { email?: string } = {}): Promise<number> {
      const r = await retry().fixtureQuery(
        `INSERT INTO users (username, name, email, role, status) VALUES ($1, $2, $3, $4, 'active') RETURNING id`,
        [`${stamp}-${tag}`, `${tag} ${stamp}`, extra.email ?? `${stamp}-${tag}@example.test`, role]
      );
      userIds.push(r.rows[0].id);
      return r.rows[0].id;
    },
    /** A session cookie value for the account. */
    async session(userId: number): Promise<string> {
      const token = password().newToken();
      await db().createSession(token, userId, new Date(Date.now() + 3_600_000).toISOString());
      return token;
    },
    async space(tag: string, visibility: "internal" | "private" | "public" = "internal"): Promise<number> {
      const r = await retry().fixtureQuery(
        `INSERT INTO spaces (name, slug, icon, description, visibility) VALUES ($1, $2, '📁', '', $3) RETURNING id`,
        [`${stamp} ${tag}`, `${stamp}-${tag}`.toLowerCase(), visibility]
      );
      spaceIds.push(r.rows[0].id);
      return r.rows[0].id;
    },
    /** A group with these members, granted the private space. */
    async groupFor(spaceId: number, tag: string, members: number[]): Promise<number> {
      const g = await db().createGroup({ name: `${stamp} ${tag}` });
      groupIds.push(g.id);
      await db().setGroupMembers(g.id, members);
      await db().setSpaceGroups(spaceId, [g.id]);
      return g.id;
    },
    /** A custom role with these permissions, assigned to the account (in one space when `spaceId` is given). */
    async grant(tag: string, userId: number, permissions: string[], spaceId?: number): Promise<number> {
      const role = await db().createRole({ name: `${stamp} ${tag}`, permissions: permissions as never });
      if (!("id" in role)) throw new Error(`role not created: ${JSON.stringify(role)}`);
      roleIds.push(role.id);
      const res = await db().assignRole({ roleId: role.id, userId, ...(spaceId ? { spaceId } : {}) } as never);
      if (!("ok" in res) || !res.ok) throw new Error(`role not assigned: ${JSON.stringify(res)}`);
      return role.id;
    },
    async doc(spaceId: number, title: string, status: "draft" | "published", content: string, extra: { author?: string } = {}): Promise<number> {
      const d = await db().createDocument({
        space_id: spaceId,
        title,
        type: "knowledge",
        status,
        content,
        summary: "",
        tags: [],
        author: extra.author ?? "Sec Test",
      });
      docIds.push(d.id);
      return d.id;
    },
    async cleanup(): Promise<void> {
      const { fixtureQuery } = retry();
      const p = db().pool();
      if (userIds.length) await p.query("DELETE FROM sessions WHERE user_id = ANY($1::int[])", [userIds]);
      if (spaceIds.length) await fixtureQuery("DELETE FROM documents WHERE space_id = ANY($1::int[])", [spaceIds]);
      if (docIds.length) await fixtureQuery("DELETE FROM documents WHERE id = ANY($1::int[])", [docIds]);
      for (const id of roleIds) {
        await p.query("DELETE FROM role_assignments WHERE role_id = $1", [id]);
        await db().deleteRole(id);
      }
      if (groupIds.length) await p.query("DELETE FROM groups WHERE id = ANY($1::int[])", [groupIds]);
      if (spaceIds.length) await fixtureQuery("DELETE FROM spaces WHERE id = ANY($1::int[])", [spaceIds]);
      if (userIds.length) await fixtureQuery("DELETE FROM users WHERE id = ANY($1::int[])", [userIds]);
    },
  };
}
