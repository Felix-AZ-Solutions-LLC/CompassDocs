// The customer portal before it is switched on (1.29.14,
// lib/helpdesk/portal-preview): who sees it while it is off, that a preview
// only reads, and that it ends with the session it was asked from.
//
// Writes the workspace's portal settings under the portal tests' advisory
// lock (728661) and puts them back.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/portal-preview.test.ts

import { asRequest, call, people, stamp, type Person } from "./support/help-harness";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type { PoolClient } from "pg";
import { getSetting, pool, setSetting } from "../src/lib/db";
import { fixtureQuery } from "./support/retry";

const S = stamp("pv");
const P = people(S);
const KEY = "helpdesk_portal";
let lock: PoolClient, was: string | null;
let admin: Person, manager: Person, plain: Person, typeId: number;
const q = async (sql: string, args: unknown[] = []) => (await pool().query(sql, args)).rows;

const ask = async (who: Person | null, origin?: string) => {
  const { POST } = await import("../src/app/api/helpdesk/admin/portal/preview/route");
  return call(POST, "/api/helpdesk/admin/portal/preview", { cookie: who?.cookie, json: {}, ...(origin ? { origin } : {}) });
};
const previewCookie = (h: Headers) => /compass_portal_preview=[0-9a-f]+/.exec(h.get("set-cookie") ?? "")?.[0] ?? "";
/** "404", "to <address>" for a redirect, or the page's element. */
const open = async (page: "" | "new/" | "requests/" | "layout", cookie: string | undefined, sp: Record<string, string> = {}) => {
  const mod = page === "layout" ? await import("../src/app/(portal)/support/layout") : page === "new/" ? await import("../src/app/(portal)/support/new/page") : page === "requests/" ? await import("../src/app/(portal)/support/requests/page") : await import("../src/app/(portal)/support/page");
  return asRequest("/support", { cookie }, async () => {
    try {
      return await (mod.default as unknown as (p: object) => Promise<unknown>)({ children: null, searchParams: Promise.resolve(sp) });
    } catch (e) {
      const digest = String((e as { digest?: string }).digest ?? "");
      if (digest.includes("404")) return "404";
      if (digest.startsWith("NEXT_REDIRECT")) return `to ${digest.split(";")[2]}`;
      throw e;
    }
  });
};
/** The names of the components an element draws. */
const parts = (el: unknown): string[] => {
  if (Array.isArray(el)) return el.flatMap(parts);
  const e = el as { type?: { name?: string }; props?: { children?: unknown } } | null;
  if (!e || typeof e !== "object" || !e.props) return [];
  return [typeof e.type === "function" ? (e.type as { name: string }).name : "", ...parts(e.props.children)].filter(Boolean);
};

/* eslint-disable @typescript-eslint/no-explicit-any */
/** The props of the first component of that name. */
const props = (el: any, name: string): any => (Array.isArray(el) ? el.map((e) => props(e, name)).find(Boolean) : el?.type?.name === name ? el.props : el?.props ? props(el.props.children, name) : undefined);
const words = (el: any): string => (typeof el === "string" ? el : Array.isArray(el) ? el.map(words).join(" ") : el?.props ? words(el.props.children) : "");

before(async () => {
  lock = await pool().connect();
  await lock.query("SELECT pg_advisory_lock(728661)");
  was = (await getSetting(KEY)) ?? null;
  admin = await P.person("admin", "Ada Admin", ["helpdesk_agent"]);
  manager = await P.person("manager", "Mona Manager", ["helpdesk_agent"]);
  plain = await P.person("plain", "Pia Plain");
  await fixtureQuery("INSERT INTO hd_agent_roles (user_id, role) VALUES ($1, 'admin'), ($2, 'manager') ON CONFLICT (user_id) DO UPDATE SET role = excluded.role", [admin.id, manager.id]);
  typeId = (await q("INSERT INTO hd_request_types (slug, title, active) VALUES ($1, $1, 1) RETURNING id", [S]))[0].id;
  await setSetting(KEY, JSON.stringify({ enabled: false, brand_name: S, types: [{ id: typeId, team_id: null }] }));
});
after(async () => {
  if (was === null) await q("DELETE FROM settings WHERE key = $1", [KEY]);
  else await setSetting(KEY, was);
  await lock.query("SELECT pg_advisory_unlock(728661)");
  lock.release();
  await P.cleanUp();
  await q("DELETE FROM hd_request_types WHERE slug = $1", [S]);
});

test("only whoever may change the portal can ask for a preview", async () => {
  assert.equal((await ask(null)).status, 401);
  for (const p of [plain, manager]) assert.equal((await ask(p)).status, 403, p.name);
  assert.equal((await ask(admin, "https://evil.example")).status, 403);
  const r = await ask(admin);
  assert.equal(r.status, 200);
  const cookie = r.headers.get("set-cookie") ?? "";
  assert.match(cookie, /Path=\/support/i);
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=lax/i);
  assert.match(cookie, /Max-Age=3600/i);
});

test("the pages open with it and say so; for everyone else they stay Not found", async () => {
  const cookie = previewCookie((await ask(admin)).headers);
  assert.ok(cookie);
  for (const c of [undefined, plain.cookie, admin.cookie, "compass_portal_preview=nope"]) {
    for (const page of ["", "new/", "requests/"] as const) assert.equal(await open(page, c), "404", `${page} ${c}`);
    assert.ok(!parts(await open("layout", c)).includes("PortalPreviewBar"));
  }
  assert.ok(parts(await open("layout", cookie)).includes("PortalPreviewBar"));
  assert.notEqual(await open("", cookie), "404");
  const form = await open("new/", cookie);
  assert.ok(parts(form).includes("PortalNewRequest"), "the form, without signing in");
  assert.deepEqual(props(form, "PortalNewRequest").types.map((t: { title: string }) => t.title), [S], "with what customers could ask for");
  assert.match(words(await open("requests/", cookie)), /No requests yet/);
});

test("the Help Center's picture shows in its settings card while the Help Center is closed, and nowhere else", async () => {
  const { saveUpload, deleteUpload } = await import("../src/lib/uploads");
  const { getHelpCentreSettings, saveHelpCentreSettings } = await import("../src/lib/helpdesk/help-centre");
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  const stored = await saveUpload(png, ".png");
  const before = await getHelpCentreSettings();
  try {
    await saveHelpCentreSettings({ ...before, enabled: false, hero_image: stored });
    const card = await import("../src/app/api/helpdesk/admin/portal/hero/route");
    const get = async (who: Person | null) => call(card.GET, "/api/helpdesk/admin/portal/hero", { cookie: who?.cookie });
    const r = await get(admin);
    assert.deepEqual([r.status, r.headers.get("content-type"), r.headers.get("cache-control")], [200, "image/png", "private, no-store"]);
    assert.deepEqual([(await get(null)).status, (await get(plain)).status, (await get(manager)).status], [401, 403, 403]);
    const open = await import("../src/app/(portal)/support/api/hero/route");
    assert.equal((await call(open.GET, "/support/api/hero", { cookie: admin.cookie })).status, 404, "the Help Center itself stays shut");
  } finally {
    await saveHelpCentreSettings(before);
    await deleteUpload(stored);
  }
});

test("the logo shows in its settings card while the portal is off, and nowhere else", async () => {
  const { saveUpload, deleteUpload } = await import("../src/lib/uploads");
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  const stored = await saveUpload(png, ".png");
  try {
    await setSetting(KEY, JSON.stringify({ enabled: false, brand_name: S, brand_logo: stored, types: [{ id: typeId, team_id: null }] }));
    const card = await import("../src/app/api/helpdesk/admin/portal/logo/route");
    const get = async (who: Person | null) => call(card.GET, "/api/helpdesk/admin/portal/logo", { cookie: who?.cookie });
    const r = await get(admin);
    assert.deepEqual([r.status, r.headers.get("content-type"), r.headers.get("cache-control")], [200, "image/png", "private, no-store"]);
    assert.deepEqual([(await get(null)).status, (await get(plain)).status, (await get(manager)).status], [401, 403, 403]);
    const open = await import("../src/app/(portal)/support/api/logo/route");
    assert.equal((await call(open.GET, "/support/api/logo", { cookie: admin.cookie })).status, 404, "the portal itself stays shut");
  } finally {
    await setSetting(KEY, JSON.stringify({ enabled: false, brand_name: S, types: [{ id: typeId, team_id: null }] }));
    await deleteUpload(stored);
  }
});

test("a preview only reads: nothing is sent, raised or signed in to", async () => {
  const cookie = previewCookie((await ask(admin)).headers);
  const before = (await q("SELECT count(*)::int AS n FROM hd_tickets WHERE request_type_id = $1 OR requester_email LIKE $2", [typeId, `%${S}%`]))[0].n;
  const link = await import("../src/app/(portal)/support/api/link/route");
  const requests = await import("../src/app/(portal)/support/api/requests/route");
  const answer = await import("../src/app/(portal)/support/api/help/answer/route");
  for (const [name, POST, body] of [
    ["link", link.POST, { email: `${S}@example.com` }],
    ["requests", requests.POST, { type: typeId }],
    ["answer", answer.POST, { q: "vpn" }],
  ] as const) {
    const r = await call(POST as never, `/support/api/${name}`, { cookie, json: body });
    assert.equal(r.status, 404, name);
  }
  assert.equal((await q("SELECT count(*)::int AS n FROM hd_tickets WHERE request_type_id = $1 OR requester_email LIKE $2", [typeId, `%${S}%`]))[0].n, before);
  const { portalView, viewContact, helpRobots, viewCache } = await import("../src/lib/helpdesk/portal-preview");
  await asRequest("/support", { cookie }, async () => {
    const view = await portalView();
    assert.deepEqual([view.open, view.preview], [true, true]);
    assert.equal(await viewContact(view), null);
    assert.equal(helpRobots(true, view).index, false, "never indexed");
    assert.equal(viewCache(view), "private, no-store");
  });
});

test("it ends when the person signs out, loses the page, or an hour is up; and is nothing once the portal is on", async () => {
  const { portalPreviewAllowed, portalView } = await import("../src/lib/helpdesk/portal-preview");
  const value = (c: string) => c.split("=")[1];
  const first = previewCookie((await ask(admin)).headers);
  assert.equal(await portalPreviewAllowed(value(first)), true);
  await q("UPDATE hd_portal_previews SET expires_at = now() - interval '1 second'");
  assert.equal(await portalPreviewAllowed(value(first)), false);

  const second = previewCookie((await ask(admin)).headers);
  await q("UPDATE hd_agent_roles SET role = 'manager' WHERE user_id = $1", [admin.id]);
  assert.equal(await portalPreviewAllowed(value(second)), false);
  await q("UPDATE hd_agent_roles SET role = 'admin' WHERE user_id = $1", [admin.id]);
  assert.equal(await portalPreviewAllowed(value(second)), true);

  await setSetting(KEY, JSON.stringify({ enabled: true, brand_name: S, types: [] }));
  await asRequest("/support", { cookie: second }, async () => assert.deepEqual((({ open, preview }) => [open, preview])(await portalView()), [true, false]));
  await setSetting(KEY, JSON.stringify({ enabled: false, brand_name: S, types: [] }));

  await q("DELETE FROM sessions WHERE user_id = $1", [admin.id]);
  assert.equal(await portalPreviewAllowed(value(second)), false);
  assert.equal((await q("SELECT count(*)::int AS n FROM hd_portal_previews"))[0].n, 0);
});
