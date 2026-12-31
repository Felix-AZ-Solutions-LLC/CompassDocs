// Files over the Claude connector (1.29.1): add_file, file_status and
// request_upload through POST /api/mcp with personal API tokens, exactly as a
// connected assistant calls them, plus the routes a file arrives by: the
// tray's /api/file-requests, the one-time /api/file-requests/upload, the
// /upload/<token> page's route, and Undo.
//
// What is pinned: each way in ends as an ordinary attachment on a document or
// a file on a ticket, under the app's own checks; every refusal (someone
// else's request, expired, used, two at once, too big, a private address, a
// read-only token, no desk role, no edit access, the connector level); an
// SVG or HTML file is never served as something a browser would run; upload
// tokens are stored hashed and never audited; nothing is sent to a requester;
// a page whose edits need approval gets the text change in the queue
// (test/sec-file-approval.test.ts has every way in for that rule).
//
// Parallel-safe: every space, account, role, team and ticket is this file's
// own (STAMP) and removed in after(). The desk matrix, the connector level
// and the resolver are pinned in this process only.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/mcp-files.test.ts

import { test, before, beforeEach, after, describe } from "node:test";
import assert from "node:assert/strict";
import { lockWorkspaceMail, type WorkspaceMailLock } from "./support/mail-lock";
import Module from "node:module";
import path from "node:path";
import { createServer, type Server } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { networkInterfaces, tmpdir } from "node:os";
import { pool, guardAddColumns, guardCreateIndexes, getSetting, createApiToken, createSession, createSpace, createDocument, getDocument } from "../src/lib/db";
import { newToken } from "../src/lib/password";
import { fixtureQuery } from "./support/retry";

// --- The request scope outside Next ------------------------------------------

let currentRequest: Request | null = null;

function cookieJar(): Map<string, string> {
  const jar = new Map<string, string>();
  for (const part of (currentRequest?.headers.get("cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) jar.set(part.slice(0, i).trim(), decodeURIComponent(part.slice(i + 1).trim()));
  }
  return jar;
}

const HEADERS_STUB = path.join(__dirname, "stubs", "next-headers.mcp-files.virtual.js");
const EE_STUB = path.join(__dirname, "stubs", "ee.mcp-files.virtual.js");
const EE_REAL = path.join(__dirname, "..", "src", "lib", "ee");
const edition = { present: true, features: ["helpdesk"] as string[] };
{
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
      };
    },
    draftMode: async () => ({ isEnabled: false }),
  };
  require.cache[HEADERS_STUB] = headers;

  const ee = new Module(EE_STUB);
  ee.filename = EE_STUB;
  ee.loaded = true;
  ee.exports = {
    ee: () => edition,
    eePresent: () => true,
    featureEnabled: async (feature: string) => edition.features.includes(feature), featureEnforced: async (feature: string) => edition.features.includes(feature), featureEnabledFrom: (feature: string) => edition.features.includes(feature), featureEnforcedFrom: (feature: string) => edition.features.includes(feature),
  };
  require.cache[EE_STUB] = ee;

  const loader = Module as unknown as {
    _resolveFilename: (request: string, parent: { filename?: string } | null, ...rest: unknown[]) => string;
  };
  const resolveFilename = loader._resolveFilename;
  loader._resolveFilename = function (request: string, parent: { filename?: string } | null, ...rest: unknown[]) {
    if (request === "next/headers") return HEADERS_STUB;
    if (request === "@/lib/ee") return EE_STUB;
    if ((request === "./ee" || request === "../ee") && parent?.filename && path.resolve(path.dirname(parent.filename), request) === EE_REAL) {
      return EE_STUB;
    }
    return resolveFilename.call(this, request, parent, ...rest);
  };
}

/* eslint-disable @typescript-eslint/no-require-imports */
const roles = require("../src/lib/helpdesk/roles") as typeof import("../src/lib/helpdesk/roles");
const shared = require("../src/lib/helpdesk/roles-shared") as typeof import("../src/lib/helpdesk/roles-shared");
const claude = require("../src/lib/helpdesk/claude-connector") as typeof import("../src/lib/helpdesk/claude-connector");
const safe = require("../src/lib/safe-fetch") as typeof import("../src/lib/safe-fetch");
const intake = require("../src/lib/file-intake") as typeof import("../src/lib/file-intake");
const requests = require("../src/lib/file-requests") as typeof import("../src/lib/file-requests");
const schema = require("../src/lib/file-requests-schema") as typeof import("../src/lib/file-requests-schema");
const hdFiles = require("../src/lib/helpdesk/attachments") as typeof import("../src/lib/helpdesk/attachments");
const limits = require("../src/lib/rate-limit") as typeof import("../src/lib/rate-limit");
const listRoute = require("../src/app/api/file-requests/route") as typeof import("../src/app/api/file-requests/route");
const oneRoute = require("../src/app/api/file-requests/[id]/route") as typeof import("../src/app/api/file-requests/[id]/route");
const uploadRoute = require("../src/app/api/file-requests/upload/route") as typeof import("../src/app/api/file-requests/upload/route");
const linkRoute = require("../src/app/api/upload-tickets/[token]/route") as typeof import("../src/app/api/upload-tickets/[token]/route");
const undoRoute = require("../src/app/api/attachments/[id]/undo/route") as typeof import("../src/app/api/attachments/[id]/undo/route");
const fileRoute = require("../src/app/api/attachments/[id]/route") as typeof import("../src/app/api/attachments/[id]/route");
const bellRoute = require("../src/app/api/notifications/route") as typeof import("../src/app/api/notifications/route");
const hdFileRoute = require("../src/app/api/helpdesk/attachments/[id]/route") as typeof import("../src/app/api/helpdesk/attachments/[id]/route");
const draftRoute = require("../src/app/api/helpdesk/tickets/[number]/drafts/[id]/route") as typeof import("../src/app/api/helpdesk/tickets/[number]/drafts/[id]/route");
/* eslint-enable @typescript-eslint/no-require-imports */

const CLIENT_IP = "203.0.113.92";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const PDF = Buffer.from("%PDF-1.4\n%\u00e2\u00e3\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n", "latin1");

type ToolAnswer = { isError: boolean; text: string; out: any };
type Handler = (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

async function through(handler: unknown, req: Request, params: Record<string, string> = {}): Promise<Response> {
  currentRequest = req;
  try {
    return await (handler as Handler)(req, { params: Promise.resolve(params) });
  } finally {
    currentRequest = null;
  }
}

async function rpc(bearer: string, method: string, params: Record<string, unknown>): Promise<Response> {
  const mcp = await import("../src/app/api/mcp/route");
  return through(
    mcp.POST,
    new Request("http://localhost/api/mcp", {
      method: "POST",
      headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json", "x-forwarded-for": CLIENT_IP },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    })
  );
}

async function tool(who: string, name: string, args: Record<string, unknown> = {}): Promise<ToolAnswer> {
  const res = await rpc(P[who].token, "tools/call", { name, arguments: args });
  assert.equal(res.status, 200);
  const body = await res.json();
  const text: string = body.result?.content?.[0]?.text ?? "";
  let out: any = null;
  try {
    out = JSON.parse(text);
  } catch {
    /* a sentence */
  }
  return { isError: body.result?.isError === true, text, out };
}

/** A tool call that must work. */
async function ok(who: string, name: string, args: Record<string, unknown>): Promise<any> {
  const r = await tool(who, name, args);
  assert.equal(r.isError, false, r.text);
  return r.out;
}
/** A tool call that must be refused, in words that match. */
async function refused(who: string, name: string, args: Record<string, unknown>, says: RegExp): Promise<void> {
  const r = await tool(who, name, args);
  assert.equal(r.isError, true, r.text);
  assert.match(r.text, says);
}

const asPerson = (who: string, url: string, init: RequestInit = {}) =>
  new Request(`http://localhost${url}`, { ...init, headers: { cookie: `compass_session=${P[who].session}`, "x-forwarded-for": CLIENT_IP, ...init.headers } });

async function answer(res: Response): Promise<{ status: number; body: any }> {
  return { status: res.status, body: await res.json().catch(() => null) };
}

function formWith(buf: Buffer, name: string, type = "application/octet-stream"): FormData {
  const form = new FormData();
  form.append("file", new File([new Uint8Array(buf)], name, { type }));
  return form;
}

const drop = async (who: string, id: number, buf: Buffer, name: string) =>
  answer(await through(oneRoute.POST, asPerson(who, `/api/file-requests/${id}`, { method: "POST", body: formWith(buf, name) }), { id: String(id) }));
const dismiss = async (who: string, id: number) => answer(await through(oneRoute.DELETE, asPerson(who, `/api/file-requests/${id}`, { method: "DELETE" }), { id: String(id) }));
const waitingOf = async (who: string) => (await answer(await through(listRoute.GET, asPerson(who, "/api/file-requests")))).body.file_requests as any[];

/** Runs what add_file's curl command would send. */
const put = async (token: string, buf: Buffer) =>
  answer(
    await through(
      uploadRoute.PUT,
      new Request("http://localhost/api/file-requests/upload", {
        method: "PUT",
        headers: { authorization: `Bearer ${token}`, "content-length": String(buf.length), "x-forwarded-for": CLIENT_IP },
        body: new Uint8Array(buf),
      })
    )
  );
const tokenIn = (command: string) => /Bearer (cdu_[\w-]+)/.exec(command)![1];

// --- Fixtures ----------------------------------------------------------------------

const STAMP = `mcpfl-${Date.now()}-${process.pid}`;
interface Person {
  id: number;
  name: string;
  email: string;
  token: string;
  readToken: string;
  session: string;
}
const P: Record<string, Person> = {};
const userIds: number[] = [];
const roleIds: number[] = [];
const ticketIds: number[] = [];
let T1 = 0;
let space = 0;
let uploads = "";

async function person(key: string, name: string): Promise<void> {
  const email = `${STAMP}-${key}@example.test`;
  const r = await fixtureQuery(`INSERT INTO users (username, name, email, role, status, timezone) VALUES ($1, $2, $3, 'viewer', 'active', 'UTC') RETURNING id`, [`${STAMP}-${key}`, name, email]);
  const id = r.rows[0].id as number;
  userIds.push(id);
  const session = newToken();
  await createSession(session, id, new Date(Date.now() + 3_600_000).toISOString());
  const token = (await createApiToken(id, `${STAMP} ${key}`, ["read", "write"])).token;
  const readToken = (await createApiToken(id, `${STAMP} ${key} read`, ["read"])).token;
  P[key] = { id, name, email, token, readToken, session };
}

async function grant(userId: number, perms: string[], tag: string): Promise<void> {
  const r = await fixtureQuery("INSERT INTO roles (key, name) VALUES ($1, $1) RETURNING id", [`${STAMP}-${tag}`]);
  const roleId = r.rows[0].id as number;
  roleIds.push(roleId);
  for (const p of perms) await fixtureQuery("INSERT INTO role_permissions (role_id, permission) VALUES ($1, $2)", [roleId, p]);
  await fixtureQuery("INSERT INTO role_assignments (role_id, user_id, scope_type) VALUES ($1, $2, 'global')", [roleId, userId]);
}

async function newDoc(title: string, status: "draft" | "published" = "published", content = "# Steps\n\nFirst things first."): Promise<number> {
  return (await createDocument({ space_id: space, title: `${STAMP} ${title}`, type: "knowledge", status, content, summary: "", tags: [], author: "test" })).id;
}
const textOf = async (id: number) => (await getDocument(id))!.content;

async function newTicket(subject: string, requester = P.req) {
  const r = await fixtureQuery(
    `INSERT INTO hd_tickets (subject, requester_id, requester_name, requester_email, team_id, status) VALUES ($1, $2, $3, $4, $5, 'open') RETURNING id, number`,
    [`${STAMP} ${subject}`, requester.id, requester.name, requester.email, T1]
  );
  ticketIds.push(r.rows[0].id);
  return r.rows[0] as { id: number; number: number };
}
const messages = async (ticketId: number) =>
  (await pool().query("SELECT id, kind, body, via, author_id FROM hd_messages WHERE ticket_id = $1 ORDER BY id", [ticketId])).rows as { id: number; kind: string; body: string; via: string; author_id: number }[];
const ticketFiles = async (ticketId: number) =>
  (await pool().query("SELECT id, filename AS name, message_id, draft_id, stored_name FROM hd_attachments WHERE ticket_id = $1 ORDER BY id", [ticketId])).rows as {
    id: number;
    name: string;
    message_id: number | null;
    draft_id: number | null;
    stored_name: string;
  }[];
const attachmentsOn = async (docId: number) =>
  (await pool().query("SELECT id, filename, mime_type, size, stored_name, created_by, added_via, placed_markdown FROM attachments WHERE document_id = $1 ORDER BY id", [docId])).rows;
const auditOf = async (action: string, who: string) =>
  (await pool().query("SELECT details, ip, target_id FROM audit_log WHERE action = $1 AND actor_id = $2 ORDER BY id", [action, P[who].id])).rows as { details: Record<string, any>; ip: string; target_id: string }[];

const PROXY_KEYS = ["HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy", "COMPASSDOCS_FETCH_ALLOW_PRIVATE"];
const savedEnv: Record<string, string | undefined> = {};

let mailLock: WorkspaceMailLock | null = null;

before(async () => {
  // This file's tickets send helpdesk mail through the workspace's mail configuration (test/support/mail-lock).
  mailLock = await lockWorkspaceMail("shared");
  for (const k of PROXY_KEYS) {
    savedEnv[k] = process.env[k];
    delete process.env[k];
  }
  uploads = await mkdtemp(path.join(tmpdir(), "mcp-files-"));
  process.env.COMPASSDOCS_UPLOAD_DIR = uploads;
  await getSetting("__schema_bootstrap__");
  roles.setRoleMatrixForTests(shared.HD_DEFAULT_MATRIX);
  claude.setClaudeLevelForTests("notes");
  for (const [k, n] of [
    ["author", "Avi Author"],
    ["editor", "Edda Editor"],
    ["reader", "Rolf Reader"],
    ["agent", "Ana Agent"],
    ["req", "Rae Requester"],
    ["other", "Otto Other"],
  ] as const)
    await person(k, n);
  const write = ["document.read", "document.read_draft", "document.create", "document.update", "attachment.upload", "attachment.delete", "space.author_all"];
  await grant(P.author.id, [...write, "document.publish"], "author");
  await grant(P.editor.id, write, "editor"); // edits to a published page go to review
  for (const k of ["agent", "req", "other"]) await grant(P[k].id, ["helpdesk.request"], `req-${k}`);
  space = (await createSpace({ slug: STAMP, name: `${STAMP} space` })).id;
  T1 = (await fixtureQuery("INSERT INTO hd_teams (name, position) VALUES ($1, 9301) RETURNING id", [`${STAMP} IT`])).rows[0].id;
  await pool().query("INSERT INTO hd_agent_roles (user_id, role) VALUES ($1, 'agent') ON CONFLICT (user_id) DO UPDATE SET role = 'agent'", [P.agent.id]);
  await pool().query("INSERT INTO hd_team_members (team_id, user_id, role) VALUES ($1, $2, 'agent')", [T1, P.agent.id]);
});

// This file adds more files in a minute than a person may; one test below spends the limit on purpose.
beforeEach(() => limits.resetRateLimitsForTests());

after(async () => {
  roles.setRoleMatrixForTests(null);
  claude.setClaudeLevelForTests(null);
  safe.setSafeFetchResolverForTests(null);
  for (const k of PROXY_KEYS) if (savedEnv[k] !== undefined) process.env[k] = savedEnv[k];
  await pool().query("DELETE FROM file_requests WHERE user_id = ANY($1)", [userIds]);
  await pool().query("DELETE FROM hd_tickets WHERE id = ANY($1)", [ticketIds]);
  await pool().query("DELETE FROM hd_teams WHERE id = $1", [T1]);
  await pool().query("DELETE FROM documents WHERE space_id = $1", [space]);
  await pool().query("DELETE FROM spaces WHERE id = $1", [space]);
  await pool().query("DELETE FROM notifications WHERE user_id = ANY($1)", [userIds]);
  await pool().query("DELETE FROM audit_log WHERE actor_id = ANY($1)", [userIds]);
  await pool().query("DELETE FROM hd_agent_roles WHERE user_id = ANY($1)", [userIds]);
  await pool().query("DELETE FROM role_assignments WHERE role_id = ANY($1)", [roleIds]);
  await pool().query("DELETE FROM roles WHERE id = ANY($1)", [roleIds]);
  await pool().query("DELETE FROM api_tokens WHERE user_id = ANY($1)", [userIds]);
  await pool().query("DELETE FROM sessions WHERE user_id = ANY($1)", [userIds]);
  await fixtureQuery("DELETE FROM users WHERE id = ANY($1)", [userIds]);
  await rm(uploads, { recursive: true, force: true });
  await mailLock?.release(require("../src/lib/helpdesk/email"));
  await pool().end();
});

describe("text and code, sent directly", () => {
  test("a script becomes an ordinary attachment, exactly as written, marked and audited", async () => {
    const id = await newDoc("Backup job");
    const code = "#!/bin/bash\nset -e\necho \"héllo $1\" | tee /tmp/x\n";
    const r = await ok("author", "add_file", { doc_id: id, filename: "backup.sh", content: code });
    assert.equal(r.in_text, false);
    const [a] = await attachmentsOn(id);
    assert.deepEqual([a.filename, a.mime_type, a.size, a.created_by, a.added_via], ["backup.sh", "text/plain", Buffer.byteLength(code), P.author.id, "claude"]);
    assert.equal(await readFile(path.join(uploads, a.stored_name), "utf8"), code);
    assert.equal(await textOf(id), "# Steps\n\nFirst things first.", "the text is untouched unless asked");
    const [row] = (await auditOf("attachment.upload", "author")).slice(-1);
    assert.deepEqual([row.details.via, row.details.source, row.details.filename, row.ip, row.target_id], ["mcp", "content", "backup.sh", CLIENT_IP, String(id)]);
  });

  test("in_text: a code block with the right language, a link, or the block alone", async () => {
    const id = await newDoc("Runbook");
    await ok("author", "add_file", { doc_id: id, filename: "a.py", content: "print('```')\n", in_text: "code" });
    assert.match(await textOf(id), /First things first\.\n\n````python\nprint\('```'\)\n````\n$/, "a fence its own content can't close");
    const link = await ok("author", "add_file", { doc_id: id, filename: "data.csv", content: "a,b\n1,2\n", in_text: "show", position: "top" });
    assert.ok((await textOf(id)).startsWith(`[data.csv](/api/attachments/${link.attachment_id})\n\n# Steps`));
    const before = (await attachmentsOn(id)).length;
    const only = await ok("author", "add_file", { doc_id: id, filename: "q.sql", content: "select 1;", in_text: "code_only" });
    assert.equal(only.attachment_id, undefined);
    assert.equal((await attachmentsOn(id)).length, before);
    assert.match(await textOf(id), /```sql\nselect 1;\n```/);
  });

  test("an SVG or HTML file is served as a download, never as something a browser would run", async () => {
    const id = await newDoc("Active content");
    for (const [filename, content] of [
      ["logo.svg", '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'],
      ["page.html", "<!doctype html><script>alert(1)</script>"],
      ["page.xhtml", '<html xmlns="http://www.w3.org/1999/xhtml"><script>alert(1)</script></html>'],
    ]) {
      const r = await ok("author", "add_file", { doc_id: id, filename, content });
      const res = await through(fileRoute.GET, asPerson("author", `/api/attachments/${r.attachment_id}`), { id: String(r.attachment_id) });
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("content-type"), "application/octet-stream", filename);
      assert.match(res.headers.get("content-disposition") ?? "", /^attachment/, filename);
      assert.equal(res.headers.get("x-content-type-options"), "nosniff", filename);
      assert.equal(await res.text(), content);
    }
  });

  test("refused: too long, a binary kind, no name, no place, two places", async () => {
    const id = await newDoc("Refusals");
    await refused("author", "add_file", { doc_id: id, filename: "big.log", content: "x".repeat(intake.TEXT_FILE_MAX + 1) }, /up to 512 KB/);
    await refused("author", "add_file", { doc_id: id, filename: "quote.pdf", content: "%PDF" }, /ask_person/);
    await refused("author", "add_file", { doc_id: id, filename: "a.txt", content: "a\u0000b" }, /plain text/);
    await refused("author", "add_file", { doc_id: id, content: "x" }, /name/);
    await refused("author", "add_file", { doc_id: id, filename: "x.png", how: "content", content: "x" }, /aren't text/);
    await refused("author", "add_file", { filename: "a.txt", content: "x" }, /doc_id for a document/);
    await refused("author", "add_file", { doc_id: id, ticket: 1, filename: "a.txt", content: "x" }, /One of the two/);
    await refused("author", "add_file", { doc_id: id, filename: "a.txt" }, /Say how/);
    await refused("author", "add_file", { doc_id: id, filename: "a.log", content: "y".repeat(intake.CODE_BLOCK_MAX + 1), in_text: "code_only" }, /longer than 64 KB/);
    assert.equal((await attachmentsOn(id)).length, 0);
    const long = await ok("author", "add_file", { doc_id: id, filename: "a.log", content: "y".repeat(intake.CODE_BLOCK_MAX + 1), in_text: "code" });
    assert.equal(long.in_text, false);
    assert.match(long.message, /longer than 64 KB/);
  });

  test("refused: a reader, a page that doesn't exist, and a read-only token", async () => {
    const id = await newDoc("Closed");
    await refused("reader", "add_file", { doc_id: id, filename: "a.txt", content: "x" }, /permission/);
    await refused("author", "add_file", { doc_id: 2_000_000_000, filename: "a.txt", content: "x" }, /No document/);
    const res = await rpc(P.author.readToken, "tools/call", { name: "add_file", arguments: { doc_id: id, filename: "a.txt", content: "x" } });
    assert.equal(res.status, 403);
    assert.equal((await attachmentsOn(id)).length, 0);
  });

  test("thirty files a minute, then wait", async () => {
    const id = await newDoc("Too many");
    for (let i = 0; i < 30; i++) limits.connectorFileRateLimited(String(P.author.id));
    await refused("author", "add_file", { doc_id: id, filename: "a.txt", content: "x" }, /Wait a minute/);
  });

  test("a page whose edits need approval gets the file at once and the text change in the queue", async () => {
    const id = await newDoc("Reviewed page");
    const was = await textOf(id);
    const r = await ok("editor", "add_file", { doc_id: id, filename: "fix.sql", content: "select 2;", in_text: "code" });
    assert.equal(r.in_text, false);
    assert.equal((await attachmentsOn(id)).length, 1);
    assert.equal(await textOf(id), was, "the published text waits");
    const cr = (await pool().query("SELECT content, created_by, status FROM change_requests WHERE id = $1", [r.change_request_id])).rows[0];
    assert.equal(cr.created_by, P.editor.id);
    assert.equal(cr.status, "pending");
    assert.match(cr.content, /```sql\nselect 2;\n```/);
    // A draft is the editor's to change.
    const draft = await newDoc("Their draft", "draft");
    assert.equal((await ok("editor", "add_file", { doc_id: draft, filename: "fix.sql", content: "select 2;", in_text: "code" })).in_text, true);
  });

  test("a policy people confirmed is not changed by a code block", async () => {
    const id = await newDoc("Confirmed policy");
    await pool().query("UPDATE documents SET ack_required = 1 WHERE id = $1", [id]);
    const was = await textOf(id);
    await refused("author", "add_file", { doc_id: id, filename: "p.md", content: "New rule", in_text: "code_only" }, /ack_policy/);
    const r = await ok("author", "add_file", { doc_id: id, filename: "p.md", content: "New rule", in_text: "code" });
    assert.equal(r.in_text, false);
    assert.equal(await textOf(id), was);
  });
});

describe("any file by web address", () => {
  let server: Server;
  let base = "";
  // An address of this machine the guard allows; without one the fetches that must work are skipped, the refusals never are.
  const local = Object.values(networkInterfaces())
    .flat()
    .find((a) => a && a.family === "IPv4" && !a.internal && !safe.addressBlocked(a.address, true))?.address;
  before(async () => {
    server = createServer((rq, rs) => {
      const p = new URL(rq.url!, "http://x").pathname;
      if (p === "/private") return void rs.writeHead(302, { location: "http://169.254.169.254/latest/meta-data" }).end();
      if (p === "/to-lan") return void rs.writeHead(302, { location: "http://10.0.0.8/x.pdf" }).end();
      if (p === "/moved") return void rs.writeHead(302, { location: "/files/quote.pdf" }).end();
      if (p === "/login") return void rs.writeHead(200, { "content-type": "text/html" }).end("<form>Sign in</form>");
      if (p === "/gone.pdf") return void rs.writeHead(404).end("no");
      if (p === "/huge.zip") {
        rs.writeHead(200, { "content-type": "application/zip" }); // no length: it is counted as it comes
        rs.on("error", () => {});
        const chunk = Buffer.alloc(1024 * 1024, 1);
        let n = 0;
        const more = () => {
          while (n++ < 80) if (!rs.write(chunk)) return void rs.once("drain", more);
          rs.end();
        };
        return more();
      }
      if (p === "/named") return void rs.writeHead(200, { "content-type": "application/pdf", "content-disposition": "attachment; filename*=UTF-8''..%2F..%2FAngebot%20M%C3%BCller.pdf" }).end(PDF);
      rs.writeHead(200, { "content-type": "application/pdf" }).end(PDF);
    });
    await new Promise<void>((r) => server.listen(0, "0.0.0.0", () => r()));
    base = `http://files.compassdocs-test.invalid:${(server.address() as { port: number }).port}`;
  });
  after(async () => {
    safe.setSafeFetchResolverForTests(null);
    server.closeAllConnections();
    await new Promise<void>((r) => server.close(() => r()));
  });
  const toLocal = () => safe.setSafeFetchResolverForTests(async () => [{ address: local!, family: 4 }]);

  test("a PDF, by redirect and by the name its server gives it", { skip: !local }, async () => {
    toLocal();
    const id = await newDoc("Quotes");
    const r = await ok("author", "add_file", { doc_id: id, source_url: `${base}/moved?sig=SECRET`, filename: "quote.pdf", in_text: "show" });
    const named = await ok("author", "add_file", { doc_id: id, how: "url", source_url: `${base}/named` });
    assert.equal(named.added, "Angebot Müller.pdf");
    const [a] = await attachmentsOn(id);
    assert.deepEqual([a.filename, a.mime_type, a.size], ["quote.pdf", "application/pdf", PDF.length]);
    assert.ok((await textOf(id)).includes(`[quote.pdf](/api/attachments/${r.attachment_id})`));
    const row = (await auditOf("attachment.upload", "author")).at(-2)!;
    assert.equal(row.details.source, "url");
    assert.equal(row.details.host, "files.compassdocs-test.invalid");
    assert.ok(!JSON.stringify(row).includes("SECRET"), "an address can be a credential: the host only");
  });

  test("refused: a redirect to a private address, a sign-in page, an error, a file over the limit", { skip: !local }, async () => {
    toLocal();
    const id = await newDoc("Fetch refusals");
    await refused("author", "add_file", { doc_id: id, source_url: `${base}/private`, filename: "a.pdf" }, /Couldn't fetch/);
    await refused("author", "add_file", { doc_id: id, source_url: `${base}/to-lan`, filename: "a.pdf" }, /Couldn't fetch/);
    await refused("author", "add_file", { doc_id: id, source_url: `${base}/login`, filename: "a.pdf" }, /web page/);
    await refused("author", "add_file", { doc_id: id, source_url: `${base}/gone.pdf` }, /404/);
    await refused("author", "add_file", { doc_id: id, source_url: `${base}/huge.zip` }, /MB limit/);
    assert.equal((await attachmentsOn(id)).length, 0);
  });

  test("refused: private, loopback and metadata addresses, a name that resolves to one, other schemes", async () => {
    const id = await newDoc("Private addresses");
    safe.setSafeFetchResolverForTests(async () => [{ address: "10.1.2.3", family: 4 }]);
    for (const url of ["http://127.0.0.1/x.pdf", "http://localhost/x.pdf", "http://169.254.169.254/x.pdf", "http://192.168.1.5/x.pdf", "http://[::1]/x.pdf", "https://intranet.example.test/x.pdf"]) {
      const r = await tool("author", "add_file", { doc_id: id, source_url: url, filename: "x.pdf" });
      assert.equal(r.isError, true, url);
      assert.match(r.text, /Couldn't fetch/, url);
      assert.ok(!r.text.includes("10.1.2.3"), "never the address a name resolved to");
    }
    for (const url of ["file:///etc/passwd", "ftp://example.test/x", "quote.pdf"]) await refused("author", "add_file", { doc_id: id, source_url: url, filename: "x" }, /full web address/);
    assert.equal((await attachmentsOn(id)).length, 0);
  });
});

describe("the assistant uploads it itself", () => {
  test("one command, one file, once; the token is stored hashed and is in no audit row", async () => {
    const id = await newDoc("Report");
    const r = await ok("author", "add_file", { doc_id: id, how: "command", filename: "report.pdf", in_text: "show" });
    assert.match(r.command, /^curl -sS --fail-with-body -T "report\.pdf" -H "Authorization: Bearer cdu_[\w-]{32}" "http[^"]+\/api\/file-requests\/upload"$/);
    const token = tokenIn(r.command);
    const stored = JSON.stringify((await pool().query("SELECT * FROM file_requests WHERE id = $1", [r.request_id])).rows[0]);
    assert.ok(!stored.includes(token));
    const minutes = (new Date(r.expires_at).getTime() - Date.now()) / 60_000;
    assert.ok(minutes > 8 && minutes <= 10, `${minutes}`);
    assert.equal((await ok("author", "file_status", { request_id: r.request_id })).state, "waiting");

    const up = await put(token, PDF);
    assert.equal(up.status, 200, JSON.stringify(up.body));
    assert.deepEqual(Object.keys(up.body).sort(), ["added", "message", "ok", "size"], "it says nothing about the page");
    const s = await ok("author", "file_status", { request_id: r.request_id });
    assert.deepEqual([s.state, s.added, s.in_text], ["arrived", "report.pdf", true]);
    const again = await put(token, PDF);
    assert.equal(again.status, 409);
    assert.match(again.body.error, /already arrived/);
    assert.equal((await attachmentsOn(id)).length, 1);
    const log = JSON.stringify((await pool().query("SELECT * FROM audit_log WHERE actor_id = $1", [P.author.id])).rows);
    assert.ok(!log.includes(token) && !log.includes("cdu_"));
    assert.equal((await auditOf("attachment.upload", "author")).at(-1)!.details.source, "command");
  });

  test("two uploads at once: one lands", async () => {
    const id = await newDoc("Race");
    const token = tokenIn((await ok("author", "add_file", { doc_id: id, how: "command", filename: "r.pdf" })).command);
    // Called straight, so the two really overlap.
    const go = () =>
      uploadRoute.PUT(new Request("http://localhost/api/file-requests/upload", { method: "PUT", headers: { authorization: `Bearer ${token}` }, body: new Uint8Array(PDF) })).then((r) => r.status);
    const got = (await Promise.all([go(), go(), go()])).sort();
    assert.deepEqual(got, [200, 409, 409]);
    assert.equal((await attachmentsOn(id)).length, 1);
  });

  test("refused: unknown, expired, over the limit (and then it can be tried again), rights gone since, an account switched off", async () => {
    assert.equal((await put("cdu_nope", PDF)).status, 404);
    const id = await newDoc("Late");
    const late = await ok("author", "add_file", { doc_id: id, how: "command", filename: "late.pdf" });
    await pool().query("UPDATE file_requests SET expires_at = now() - interval '1 second' WHERE id = $1", [late.request_id]);
    assert.equal((await put(tokenIn(late.command), PDF)).status, 410);
    assert.equal((await ok("author", "file_status", { request_id: late.request_id })).state, "expired");

    const big = await ok("author", "add_file", { doc_id: id, how: "command", filename: "big.bin" });
    const over = await put(tokenIn(big.command), Buffer.alloc(big.max_mb * 1024 * 1024 + 1));
    assert.equal(over.status, 413);
    assert.match(over.body.error, /MB limit/);
    const st = await ok("author", "file_status", { request_id: big.request_id });
    assert.equal(st.state, "waiting");
    assert.match(st.last_try_refused, /MB limit/);
    assert.equal((await put(tokenIn(big.command), PDF)).status, 200);

    const gone = await ok("editor", "add_file", { doc_id: id, how: "command", filename: "gone.pdf" });
    const off = await ok("editor", "add_file", { doc_id: id, how: "command", filename: "off.pdf" });
    const role = roleIds[1];
    await pool().query("DELETE FROM role_permissions WHERE role_id = $1 AND permission = 'attachment.upload'", [role]);
    try {
      assert.equal((await put(tokenIn(gone.command), PDF)).status, 403);
    } finally {
      await pool().query("INSERT INTO role_permissions (role_id, permission) VALUES ($1, 'attachment.upload')", [role]);
    }
    await pool().query("UPDATE users SET status = 'disabled' WHERE id = $1", [P.editor.id]);
    try {
      assert.equal((await put(tokenIn(off.command), PDF)).status, 403);
    } finally {
      await pool().query("UPDATE users SET status = 'active' WHERE id = $1", [P.editor.id]);
    }
    assert.equal((await attachmentsOn(id)).length, 1);
  });

  test("a token of one kind opens nothing of another, and reads nothing", async () => {
    const id = await newDoc("Kinds");
    const token = tokenIn((await ok("author", "add_file", { doc_id: id, how: "command", filename: "k.pdf" })).command);
    assert.equal((await through(linkRoute.POST, new Request(`http://localhost/api/upload-tickets/${token}`, { method: "POST", body: formWith(PDF, "k.pdf") }), { token })).status, 404);
    const mcp = await rpc(token, "tools/list", {});
    assert.equal(mcp.status, 401);
    assert.equal((uploadRoute as Record<string, unknown>).GET, undefined);
  });

  test("a file name never becomes something a shell could run", async () => {
    const id = await newDoc("Shell");
    const r = await ok("author", "add_file", { doc_id: id, how: "command", filename: 'a"; rm -rf $(HOME) #.pdf' });
    assert.match(r.command, /-T "PATH_TO_THE_FILE" /);
    assert.ok(!r.command.includes("rm -rf"));
  });
});

describe("CompassDocs asks the person", () => {
  test("the request waits in their tray and their bell, nobody else's; the drop lands and the assistant sees it", async () => {
    const id = await newDoc("Supplier quote");
    const r = await ok("author", "add_file", { doc_id: id, how: "ask_person", filename: "quote.pdf", in_text: "show" });
    assert.equal(r.state, "waiting");
    assert.equal(r.command, undefined);
    const [w] = await waitingOf("author");
    assert.deepEqual([w.id, w.filename, w.target, w.target_url], [r.request_id, "quote.pdf", `${STAMP} Supplier quote`, `/doc/${id}`]);
    const bell = await answer(await through(bellRoute.GET, asPerson("author", "/api/notifications")));
    assert.deepEqual(bell.body.file_requests.map((x: any) => x.id), [r.request_id]);
    assert.deepEqual(await waitingOf("editor"), []);

    // Someone else: not their request, by any verb or tool.
    assert.equal((await drop("editor", r.request_id, PDF, "quote.pdf")).status, 404);
    assert.equal((await dismiss("editor", r.request_id)).status, 404);
    await refused("editor", "file_status", { request_id: r.request_id }, /No file request/);
    assert.equal((await through(oneRoute.POST, new Request(`http://localhost/api/file-requests/${r.request_id}`, { method: "POST", body: formWith(PDF, "x.pdf") }), { id: String(r.request_id) })).status, 401);

    const d = await drop("author", r.request_id, PDF, "Quote (final).pdf");
    assert.equal(d.status, 200, JSON.stringify(d.body));
    assert.equal(d.body.message, `Quote (final).pdf is on “${STAMP} Supplier quote”.`);
    assert.deepEqual(await waitingOf("author"), []);
    const s = await ok("author", "file_status", { request_id: r.request_id });
    assert.deepEqual([s.state, s.added, s.document_id], ["arrived", "Quote (final).pdf", id]);
    assert.equal((await drop("author", r.request_id, PDF, "again.pdf")).status, 409);
    assert.equal((await auditOf("attachment.upload", "author")).at(-1)!.details.source, "ask_person");
  });

  test("asked twice it is one request; five at most; dismissed and expired ones go and are said so", async () => {
    const id = await newDoc("Many");
    const a = await ok("author", "add_file", { doc_id: id, how: "ask_person", filename: "f1.pdf" });
    assert.equal((await ok("author", "add_file", { doc_id: id, how: "ask_person", filename: "f1.pdf" })).request_id, a.request_id);
    for (const n of [2, 3, 4, 5]) await ok("author", "add_file", { doc_id: id, how: "ask_person", filename: `f${n}.pdf` });
    await refused("author", "add_file", { doc_id: id, how: "ask_person", filename: "f6.pdf" }, /already waiting for 5/);
    assert.equal((await waitingOf("author"))[0].id, a.request_id, "the oldest first");
    assert.equal((await dismiss("author", a.request_id)).status, 200);
    assert.equal((await ok("author", "file_status", { request_id: a.request_id })).state, "dismissed");
    assert.equal((await drop("author", a.request_id, PDF, "f1.pdf")).status, 410);
    await pool().query("UPDATE file_requests SET expires_at = now() - interval '1 second' WHERE user_id = $1 AND closed_at IS NULL AND result IS NULL", [P.author.id]);
    assert.deepEqual(await waitingOf("author"), []);
    const all = await ok("author", "file_status", {});
    assert.ok(all.requests.some((x: any) => x.state === "expired"));
  });

  test("a picture is a picture by its bytes; a file only named like one is refused and can be tried again", async () => {
    const id = await newDoc("Screens");
    const r = await ok("author", "add_file", { doc_id: id, how: "ask_person", filename: "screen.png", in_text: "show", alt: "The printer's screen" });
    assert.equal((await drop("author", r.request_id, Buffer.from("<svg onload=alert(1)>"), "screen.png")).status, 400);
    assert.equal((await waitingOf("author")).length, 1);
    assert.equal((await drop("author", r.request_id, PNG, "screen.png")).status, 200);
    assert.match(await textOf(id), /!\[The printer's screen\]\(\/api\/attachments\/\d+\)/);
  });
});

describe("a link, the last resort", () => {
  const send = async (token: string, buf: Buffer, name: string) =>
    answer(await through(linkRoute.POST, new Request(`http://localhost/api/upload-tickets/${token}`, { method: "POST", body: formWith(buf, name) }), { token }));

  test("a picture link as before; a named file takes any kind; each once", async () => {
    const id = await newDoc("Links");
    const pic = await ok("author", "request_upload", { doc_id: id });
    const token = pic.upload_url.split("/upload/")[1];
    assert.equal((await send(token, PDF, "x.pdf")).status, 400, "a picture link takes pictures");
    const first = await send(token, PNG, "x.png");
    assert.equal(first.status, 200, JSON.stringify(first.body));
    assert.equal(first.body.inserted, true);
    assert.equal((await send(token, PNG, "x.png")).status, 410);
    assert.equal((await ok("author", "file_status", { request_id: pic.request_id })).state, "arrived");

    const any = await ok("author", "request_upload", { doc_id: id, filename: "quote.pdf" });
    const anyToken = any.upload_url.split("/upload/")[1];
    const sent = await send(anyToken, PDF, "quote.pdf");
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    assert.deepEqual((await attachmentsOn(id)).map((a: any) => [a.filename, a.added_via]), [["x.png", "claude"], ["quote.pdf", "claude"]]);
    assert.equal((await send("nope", PDF, "quote.pdf")).status, 404);
    const minted = await auditOf("attachment.link_created", "author");
    assert.equal(minted.length, 2);
    assert.ok(!JSON.stringify(minted).includes(anyToken));
    await refused("reader", "request_upload", { doc_id: id }, /permission/);
  });
});

describe("tickets", () => {
  test("an agent's file is an internal note; a script goes in as text; nothing reaches the requester", async () => {
    const t = await newTicket("Backup fails");
    const r = await ok("agent", "add_file", { ticket: t.number, filename: "backup.sh", content: "echo hi\n", note: "The script that failed.", in_text: "code" });
    assert.equal(r.ticket_as, "internal_note");
    assert.equal(r.added, "backup.sh.txt");
    const [m] = await messages(t.id);
    assert.deepEqual([m.kind, m.via, m.author_id], ["internal", "mcp", P.agent.id]);
    assert.equal(m.body, "The script that failed.\n\n```bash\necho hi\n```");
    const [f] = await ticketFiles(t.id);
    assert.deepEqual([f.name, f.message_id], ["backup.sh.txt", m.id]);
    assert.equal((await pool().query("SELECT count(*)::int AS n FROM notifications WHERE user_id = $1", [P.req.id])).rows[0].n, 0);
    const [row] = (await auditOf("helpdesk.file.added", "agent")).slice(-1);
    assert.deepEqual([row.details.via, row.details.source, row.details.as, row.details.number, row.ip], ["mcp", "content", "note", t.number, CLIENT_IP]);
    const read = await ok("req", "hd_read_request", { number: t.number });
    assert.ok(!JSON.stringify(read).includes("backup.sh"));
  });

  test("draft_reply: the file waits with the draft, is swept only without one, and goes to the agent who uses it", async () => {
    const t = await newTicket("Needs a form");
    const draft = await ok("agent", "hd_draft_reply", { number: t.number, body: "Here is the form." });
    const r = await ok("agent", "add_file", { ticket: t.number, ticket_as: "draft_reply", filename: "form.csv", content: "a,b\n" });
    assert.equal(r.sent, false);
    assert.equal(r.draft_id, draft.draft_id ?? r.draft_id, "one draft, not two");
    assert.equal((await messages(t.id)).length, 0, "no message was written");
    const read = await ok("agent", "hd_read_ticket", { number: t.number });
    assert.ok(JSON.stringify(read.pending_drafts).includes("form.csv"));
    const [held] = await ticketFiles(t.id);
    const get = (who: string) => through(hdFileRoute.GET, asPerson(who, `/api/helpdesk/attachments/${held.id}`), { id: String(held.id) });
    assert.equal((await get("req")).status, 404, "a draft's file is not the requester's to read");
    const got = await get("agent");
    assert.deepEqual([got.status, got.headers.get("content-type"), got.headers.get("content-disposition")?.slice(0, 10)], [200, "application/octet-stream", "attachment"]);
    // A day later the sweep of unsent uploads leaves it alone.
    await pool().query("UPDATE hd_attachments SET created_at = now() - interval '40 days' WHERE ticket_id = $1", [t.id]);
    const [waiting] = await ticketFiles(t.id);
    await hdFiles.sweepUnboundAttachments(undefined, [waiting.id]);
    assert.equal((await ticketFiles(t.id)).length, 1);
    const used = await answer(
      await through(draftRoute.PATCH, asPerson("agent", `/api/helpdesk/tickets/${t.number}/drafts/${r.draft_id}`, { method: "PATCH", body: JSON.stringify({ state: "used" }) }), { number: String(t.number), id: String(r.draft_id) })
    );
    assert.equal(used.status, 200, JSON.stringify(used.body));
    const [f] = (await pool().query("SELECT uploaded_by, draft_id, message_id FROM hd_attachments WHERE ticket_id = $1", [t.id])).rows;
    assert.deepEqual([f.uploaded_by, f.message_id], [P.agent.id, null]);
    await hdFiles.sweepUnboundAttachments(undefined, [waiting.id]);
    assert.equal((await ticketFiles(t.id)).length, 1, "a day from now to send it, however old the draft was");
  });

  test("the person's own request: their own message; anyone else's is refused", async () => {
    const t = await newTicket("My laptop");
    const r = await ok("req", "add_file", { ticket: t.number, filename: "error.log", content: "boom" });
    assert.equal(r.ticket_as, "my_request");
    const [m] = await messages(t.id);
    assert.deepEqual([m.kind, m.via, m.author_id], ["public", "mcp", P.req.id]);
    await refused("other", "add_file", { ticket: t.number, filename: "a.log", content: "x" }, /No ticket/);
    await refused("req", "add_file", { ticket: t.number, ticket_as: "internal_note", filename: "a.log", content: "x" }, /Only an agent/);
    await refused("req", "add_file", { ticket: t.number, ticket_as: "draft_reply", filename: "a.log", content: "x" }, /Only an agent/);
    await refused("agent", "add_file", { ticket: t.number, ticket_as: "my_request", filename: "a.log", content: "x" }, /isn't this person's own/);
    assert.equal((await messages(t.id)).length, 1);
  });

  test("refused: a kind tickets don't take, the connector on Read only, a role without notes, no licence", async () => {
    const t = await newTicket("Refusals");
    const cmd = await ok("agent", "add_file", { ticket: t.number, how: "command", filename: "tool.exe" });
    assert.equal((await put(tokenIn(cmd.command), Buffer.from([0x4d, 0x5a, 0, 1]))).status, 415);
    claude.setClaudeLevelForTests("read");
    try {
      await refused("agent", "add_file", { ticket: t.number, filename: "a.log", content: "x" }, /Claude connector is set to/);
      assert.equal((await put(tokenIn(cmd.command), Buffer.from("x"))).status, 403, "asked again when the file comes");
    } finally {
      claude.setClaudeLevelForTests("notes");
    }
    const none = structuredClone(shared.HD_DEFAULT_MATRIX);
    none.agent = none.agent.filter((c) => c !== "tickets.internal_note");
    roles.setRoleMatrixForTests(none);
    try {
      await refused("agent", "add_file", { ticket: t.number, filename: "a.log", content: "x" }, /Add internal notes/);
    } finally {
      roles.setRoleMatrixForTests(shared.HD_DEFAULT_MATRIX);
    }
    edition.features = [];
    try {
      await refused("agent", "add_file", { ticket: t.number, filename: "a.log", content: "x" }, /./);
    } finally {
      edition.features = ["helpdesk"];
    }
    assert.equal((await messages(t.id)).length, 0);
    assert.equal((await ticketFiles(t.id)).length, 0);
  });

  test("the tray serves tickets too, and its own words say where the file went", async () => {
    const t = await newTicket("Send the quote");
    const r = await ok("agent", "add_file", { ticket: t.number, how: "ask_person", filename: "quote.pdf", note: "From the supplier." });
    const [w] = await waitingOf("agent");
    assert.deepEqual([w.target, w.target_url, w.note], [`ticket #${t.number}`, `/desk/tickets/${t.number}`, "From the supplier."]);
    const d = await drop("agent", r.request_id, PDF, "quote.pdf");
    assert.equal(d.body.message, `quote.pdf is on ticket #${t.number} as an internal note.`);
    const [m] = await messages(t.id);
    assert.deepEqual([m.kind, m.body], ["internal", "From the supplier."]);
  });
});

describe("Undo", () => {
  const undo = async (who: string, id: number) => answer(await through(undoRoute.POST, asPerson(who, `/api/attachments/${id}/undo`, { method: "POST" }), { id: String(id) }));

  test("takes the file and exactly its own text out, for a day, for whoever may delete it", async () => {
    const id = await newDoc("Undo");
    const was = await textOf(id);
    const r = await ok("author", "add_file", { doc_id: id, filename: "a.sh", content: "echo 1", in_text: "code" });
    const added = await intake.claudeAddedOn(id);
    assert.deepEqual([added[r.attachment_id].name, added[r.attachment_id].undo], ["Avi Author", true]);
    assert.equal((await undo("reader", r.attachment_id)).status, 403);
    const u = await undo("author", r.attachment_id);
    assert.deepEqual([u.status, u.body.text_removed], [200, true]);
    assert.equal((await textOf(id)).trimEnd(), was);
    assert.equal((await attachmentsOn(id)).length, 0);

    // Text a person has changed since stays; the file still goes.
    const s = await ok("author", "add_file", { doc_id: id, filename: "b.sh", content: "echo 2", in_text: "code" });
    await pool().query("UPDATE documents SET content = replace(content, 'echo 2', 'echo 3') WHERE id = $1", [id]);
    assert.equal((await undo("author", s.attachment_id)).body.text_removed, false);
    assert.match(await textOf(id), /echo 3/);

    const old = await ok("author", "add_file", { doc_id: id, filename: "c.sh", content: "echo 4" });
    await pool().query("UPDATE attachments SET created_at = now() - interval '25 hours' WHERE id = $1", [old.attachment_id]);
    assert.equal((await undo("author", old.attachment_id)).status, 409);
    assert.equal((await intake.claudeAddedOn(id))[old.attachment_id].undo, false);
    await pool().query("UPDATE attachments SET created_at = now(), added_via = '' WHERE id = $1", [old.attachment_id]);
    assert.equal((await undo("author", old.attachment_id)).status, 409, "only what Claude added");
  });
});

describe("the connector and the upgrade", () => {
  test("add_file comes before the link, add_image stays, and the instructions say which way to choose", async () => {
    const tools = (await (await rpc(P.author.token, "tools/list", {})).json()).result.tools as { name: string; description: string }[];
    const names = tools.map((t) => t.name);
    for (const n of ["add_image", "add_file", "file_status", "request_upload"]) assert.equal(names.filter((x) => x === n).length, 1, n);
    assert.ok(names.indexOf("add_file") < names.indexOf("request_upload"));
    assert.match(tools.find((t) => t.name === "request_upload")!.description, /^Last resort/);
    const init = (await (await rpc(P.author.token, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } })).json()).result;
    assert.match(init.instructions, /add_file[\s\S]*request_upload/);
    // The old way in is unchanged.
    const id = await newDoc("Old way");
    const r = await ok("author", "add_image", { doc_id: id, data: PNG.toString("base64"), insert: "append", alt: "Dot" });
    assert.ok(r);
    assert.match(await textOf(id), /!\[Dot\]\(\/api\/attachments\/\d+\)/);
  });

  test("links handed out before the upgrade still work, and are hashed on the way", async () => {
    const id = await newDoc("Before the upgrade");
    const token = `old-${STAMP}`;
    const c = await pool().connect();
    try {
      await c.query("BEGIN");
      // The table as it was, but for its foreign keys: making and dropping those
      // locks users and documents, and other test files are using them.
      await c.query(
        `CREATE TABLE image_upload_tickets (id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY, token text NOT NULL UNIQUE,
           document_id integer NOT NULL, created_by integer NOT NULL,
           insert_mode text NOT NULL DEFAULT 'none', alt text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now(),
           expires_at timestamptz NOT NULL, used_at timestamptz, attachment_id integer)`
      );
      await c.query("INSERT INTO image_upload_tickets (token, document_id, created_by, insert_mode, expires_at) VALUES ($1, $2, $3, 'top', now() + interval '30 minutes')", [token, id, P.author.id]);
      // As the boot runs it (lib/db initialize): an unguarded ALTER locks attachments even when there is nothing to add.
      await c.query(guardCreateIndexes(guardAddColumns(schema.FILE_REQUESTS_SCHEMA)));
      assert.equal((await c.query("SELECT to_regclass('image_upload_tickets') AS t")).rows[0].t, null);
      await c.query("COMMIT");
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
    const r = await requests.requestByToken("link", token);
    assert.deepEqual([r?.document_id, r?.accept, r?.position, requests.requestState(r!)], [id, "image", "top", "waiting"]);
    assert.equal((await pool().query("SELECT count(*)::int AS n FROM file_requests WHERE token_hash = $1", [token])).rows[0].n, 0);
  });

  test("the sweep removes what is long over and keeps what waits", async () => {
    const id = await newDoc("Sweep");
    const keep = await ok("author", "add_file", { doc_id: id, how: "command", filename: "keep.pdf" });
    const old = await ok("author", "add_file", { doc_id: id, how: "command", filename: "old.pdf" });
    await pool().query("UPDATE file_requests SET created_at = now() - interval '30 days', expires_at = now() - interval '30 days' WHERE id = $1", [old.request_id]);
    await requests.sweepFileRequests();
    assert.ok(await requests.requestOf(P.author.id, keep.request_id));
    assert.equal(await requests.requestOf(P.author.id, old.request_id), undefined);
  });
});
