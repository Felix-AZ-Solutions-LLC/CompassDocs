// The people, customers and requests the 1.29.7 "Asking for help" tests share
// (test/asking-for-help*.test.ts), over ./route-harness (next/headers) and
// ./ee-stub (a licensed helpdesk). Import this before any module of the app.

import "./route-harness";
import { edition } from "./ee-stub";
import assert from "node:assert/strict";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { withRequest } from "./route-harness";

edition.features = ["helpdesk"];
process.env.COMPASSDOCS_SECRET_KEY ||= "7a".repeat(32);
process.env.COMPASSDOCS_BASE_URL ||= "http://localhost";

export const HOST = "localhost";
export const ORIGIN = `http://${HOST}`;

export interface CallOpts {
  method?: string;
  cookie?: string;
  json?: unknown;
  form?: FormData;
  body?: Buffer;
  headers?: Record<string, string>;
  /** null: no Origin header at all. */
  origin?: string | null;
  ip?: string;
}

let ipSeq = 0;

export async function makeRequest(url: string, o: CallOpts = {}): Promise<Request> {
  ipSeq = (ipSeq % 250) + 1;
  const headers: Record<string, string> = { host: HOST, "x-forwarded-for": o.ip ?? `203.0.113.${ipSeq}`, "user-agent": "HelpTest/1.0", ...o.headers };
  if (o.cookie) headers.cookie = o.cookie;
  if (o.origin !== null) headers.origin = o.origin ?? ORIGIN;
  let body: BodyInit | undefined;
  if (o.json !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(o.json);
  } else if (o.form) {
    const r = new Response(o.form);
    const buf = Buffer.from(await r.arrayBuffer());
    headers["content-type"] = r.headers.get("content-type")!;
    headers["content-length"] = String(buf.length);
    body = buf;
  } else if (o.body) {
    headers["content-type"] ??= "application/octet-stream";
    headers["content-length"] = String(o.body.length);
    body = new Uint8Array(o.body);
  }
  return new Request(`${ORIGIN}${url}`, { method: o.method ?? (body ? "POST" : "GET"), headers, body });
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function call(handler: (req: Request, ctx: any) => Promise<Response>, url: string, o: CallOpts = {}, params?: Record<string, string>): Promise<{ status: number; body: any; headers: Headers; res: Response }> {
  const req = await makeRequest(url, o);
  return withRequest(req, async () => {
    const res = await handler(req, { params: Promise.resolve(params ?? {}) });
    const type = res.headers.get("content-type") ?? "";
    const body = type.includes("json") ? await res.clone().json().catch(() => null) : null;
    return { status: res.status, body, headers: res.headers, res };
  });
}

/** A server page, rendered as this request would: its element, or what it threw (redirect, notFound). */
export async function asRequest<T>(url: string, o: CallOpts, run: () => Promise<T>): Promise<T> {
  return withRequest(await makeRequest(url, o), run);
}

export const sha256 = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");
export const stamp = (tag: string) => `${tag}-${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`;
/** Letters only, so a search index keeps it whole. */
export const word = () => "qz" + Array.from({ length: 6 }, () => "abcdefghijklmnopqrstuvwxyz"[randomInt(26)]).join("");
export const settle = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function until(what: string, ok: () => Promise<boolean> | boolean, ms = 5000): Promise<void> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await ok()) return;
    await settle(40);
  }
  assert.fail(`${what}: not within ${ms} ms`);
}

export interface Person {
  id: number;
  name: string;
  email: string;
  cookie: string;
}

/** People, teams and what they leave behind, for one test file. */
export function people(STAMP: string) {
  const ids: number[] = [];
  const teams: number[] = [];
  return {
    ids,
    teams,
    async person(tag: string, name: string, roleKeys: string[] = []): Promise<Person> {
      const { createSession } = await import("../../src/lib/db");
      const { newToken } = await import("../../src/lib/password");
      const { fixtureQuery } = await import("./retry");
      const email = `${tag}@${STAMP}.corp.test`;
      const id = (await fixtureQuery("INSERT INTO users (username, name, email, role, status) VALUES ($1, $2, $3, 'viewer', 'active') RETURNING id", [`${STAMP}-${tag}`, name, email])).rows[0].id as number;
      ids.push(id);
      const token = newToken();
      await createSession(token, id, new Date(Date.now() + 3_600_000).toISOString());
      for (const key of roleKeys) await fixtureQuery("INSERT INTO role_assignments (role_id, user_id, scope_type, space_id) SELECT r.id, $1, 'global', NULL FROM roles r WHERE r.key = $2", [id, key]);
      return { id, name, email, cookie: `compass_session=${token}` };
    },
    async team(name: string, agents: number[]): Promise<number> {
      const { fixtureQuery } = await import("./retry");
      const id = (await fixtureQuery("INSERT INTO hd_teams (name, position) VALUES ($1, 999) RETURNING id", [`${STAMP} ${name}`])).rows[0].id as number;
      teams.push(id);
      for (const a of agents) await fixtureQuery("INSERT INTO hd_team_members (team_id, user_id, role) VALUES ($1, $2, 'agent')", [id, a]);
      return id;
    },
    async cleanUp(): Promise<void> {
      const { pool } = await import("../../src/lib/db");
      const { fixtureQuery } = await import("./retry");
      const q = (sql: string, args: unknown[]) => pool().query(sql, args);
      const tickets = (await q("SELECT id FROM hd_tickets WHERE team_id = ANY($1) OR requester_id = ANY($2) OR requester_email LIKE $3", [teams, ids, `%${STAMP}%`])).rows.map((r) => r.id);
      await q("DELETE FROM hd_attachments WHERE ticket_id = ANY($1) OR uploaded_by = ANY($2)", [tickets, ids]);
      await q("DELETE FROM hd_tickets WHERE id = ANY($1)", [tickets]);
      await q("DELETE FROM hd_portal_contacts WHERE email LIKE $1", [`%${STAMP}%`]);
      await q("DELETE FROM hd_request_types WHERE slug LIKE $1", [`${STAMP}-%`]);
      await q("DELETE FROM hd_workflows WHERE slug LIKE $1", [`${STAMP}-%`]);
      await q("DELETE FROM hd_teams WHERE id = ANY($1)", [teams]);
      await q("DELETE FROM groups WHERE name LIKE $1", [`${STAMP}%`]);
      for (const t of ["notifications", "hd_agent_roles", "sessions", "role_assignments"]) await q(`DELETE FROM ${t} WHERE user_id = ANY($1)`, [ids]);
      await q("DELETE FROM audit_log WHERE actor_id = ANY($1) OR target_label LIKE $2", [ids, `%${STAMP}%`]);
      await fixtureQuery("DELETE FROM users WHERE id = ANY($1)", [ids]);
    },
  };
}

/** A customer signed in to the portal: their contact and their cookie. */
export async function customer(email: string, name = ""): Promise<{ id: number; email: string; cookie: string }> {
  const { pool } = await import("../../src/lib/db");
  const id = (await pool().query("INSERT INTO hd_portal_contacts (email, name) VALUES ($1, $2) RETURNING id", [email, name])).rows[0].id as number;
  const token = randomBytes(32).toString("hex");
  await pool().query("INSERT INTO hd_portal_sessions (contact_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [id, sha256(token)]);
  return { id, email, cookie: `compass_portal=${token}` };
}
