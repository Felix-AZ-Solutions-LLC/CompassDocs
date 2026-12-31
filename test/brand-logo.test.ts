// The workspace logo (1.29.14, lib/brand-logo): Remove with Undo, what is
// taken, and that a removed file doesn't stay for good.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/brand-logo.test.ts

process.env.COMPASSDOCS_SECRET_KEY ||= "5b".repeat(32);

import { call, people, stamp, type Person } from "./support/help-harness";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { getSetting, pool, setSetting } from "../src/lib/db";
import { fixtureQuery } from "./support/retry";

const S = stamp("logo");
const P = people(S);
const KEYS = ["logo_file", "logo_mime", "logo_url", "logo_removed", "wordmark_file", "wordmark_mime", "wordmark_url", "wordmark_removed", "logo_look"];
const was = new Map<string, string | undefined>();
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
let admin: Person, plain: Person, dir: string;

const route = () => import("../src/app/api/admin/branding/logo/route");
const upload = async (who: Person, bytes: Buffer, type: string) => {
  const form = new FormData();
  form.append("file", new File([new Uint8Array(bytes)], "logo.png", { type }));
  return call((await route()).POST, "/api/admin/branding/logo", { cookie: who.cookie, form });
};
const remove = async (who: Person) => call((await route()).DELETE as never, "/api/admin/branding/logo", { method: "DELETE", cookie: who.cookie });
const undo = async (who: Person, token: unknown) => {
  const body = Buffer.from(JSON.stringify({ undo: token }));
  return call((await route()).POST, "/api/admin/branding/logo", { cookie: who.cookie, body, headers: { "content-type": "application/json" } });
};
const exists = async (file: string) => (await import("../src/lib/uploads")).uploadExists(file);

before(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "logo-"));
  process.env.COMPASSDOCS_UPLOAD_DIR = dir;
  for (const k of KEYS) was.set(k, await getSetting(k));
  admin = await P.person("admin", "Ada Admin");
  plain = await P.person("plain", "Pia Plain");
  await fixtureQuery("UPDATE users SET role = 'admin' WHERE id = $1", [admin.id]);
});
after(async () => {
  for (const [k, v] of was) {
    if (v === undefined) await pool().query("DELETE FROM settings WHERE key = $1", [k]);
    else await setSetting(k, v);
  }
  await P.cleanUp();
  await rm(dir, { recursive: true, force: true });
});

test("only whoever may change the branding", async () => {
  assert.equal((await upload(plain, PNG, "image/png")).status, 403);
  assert.equal((await remove(plain)).status, 403);
  assert.equal((await undo(plain, "x")).status, 403);
});

test("a picture by its bytes, not by what it is called", async () => {
  assert.equal((await upload(admin, Buffer.from("<svg onload=alert(1)>"), "image/png")).status, 415);
  assert.equal((await upload(admin, PNG, "image/svg+xml")).status, 415);
  assert.equal((await upload(admin, Buffer.concat([PNG, Buffer.alloc(1024 * 1024)]), "image/png")).status, 413);
});

test("removed, back with Undo, and gone for good an hour later", async () => {
  const { sweepRemovedLogo } = await import("../src/lib/brand-logo");
  const up = await upload(admin, PNG, "image/png");
  assert.equal(up.status, 200);
  const file = (await getSetting("logo_file"))!;
  const first = await remove(admin);
  assert.deepEqual([await getSetting("logo_url"), await getSetting("logo_file"), await exists(file)], ["", "", true]);
  assert.equal(await sweepRemovedLogo(), false, "not while it can come back");
  assert.equal((await undo(admin, first.body.undo)).body.logo_url, up.body.logo_url);
  assert.equal(await getSetting("logo_file"), file);
  assert.equal(await sweepRemovedLogo(Date.now() + 2 * 3600_000), false);
  assert.equal(await exists(file), true, "in use again, so never swept");

  const second = await remove(admin);
  await upload(admin, PNG, "image/png");
  assert.equal((await undo(admin, second.body.undo)).status, 409, "a new one was chosen since");
  assert.equal(await sweepRemovedLogo(Date.now() + 2 * 3600_000), true);
  assert.equal(await exists(file), false);
});

test("an address elsewhere is removed as well, and comes back", async () => {
  await remove(admin);
  await setSetting("logo_url", "https://example.com/logo.png");
  const r = await remove(admin);
  assert.equal(await getSetting("logo_url"), "");
  assert.equal((await undo(admin, r.body.undo)).body.logo_url, "https://example.com/logo.png");
});

test("the word logo is a picture of its own: shown at once, removed and put back without touching the logo", async () => {
  const WORD = "/api/admin/branding/logo?which=word";
  const { getAppSettings } = await import("../src/lib/settings-store");
  const { GET } = await import("../src/app/api/brand/logo/route");
  const serve = async (q: string) => (await GET(new Request(`http://localhost/api/brand/logo${q}`))).status;
  const send = async (who: Person, look?: string) => {
    const form = new FormData();
    form.append("file", new File([new Uint8Array(PNG)], "word.png", { type: "image/png" }));
    if (look) form.append("look", look);
    return call((await route()).POST, WORD, { cookie: who.cookie, form });
  };
  await upload(admin, PNG, "image/png");
  await setSetting("logo_look", "soft");
  const logo = await getSetting("logo_url");

  assert.equal((await send(plain)).status, 403);
  assert.equal(await serve("?which=word"), 404);
  const up = await send(admin, "wordbox");
  assert.equal(up.status, 200);
  assert.match(up.body.logo_url, /^\/api\/brand\/logo\?which=word&v=/);
  assert.equal(up.body.logo_look, "wordbox");
  let s = await getAppSettings();
  assert.deepEqual([s.logo_look, s.wordmark_url, s.logo_url], ["wordbox", up.body.logo_url, logo]);
  assert.equal(await serve("?which=word"), 200);
  assert.equal((await send(admin, "soft")).body.logo_look, "wordbox", "never a look without the word logo");

  const file = (await getSetting("wordmark_file"))!;
  const gone = await call((await route()).DELETE as never, WORD, { method: "DELETE", cookie: admin.cookie });
  s = await getAppSettings();
  assert.deepEqual([s.wordmark_url, s.logo_url, await exists(file)], ["", logo, true]);
  assert.equal((await undo(admin, gone.body.undo)).status, 409, "its Undo isn't the logo's");
  const body = Buffer.from(JSON.stringify({ undo: gone.body.undo }));
  const back = await call((await route()).POST, WORD, { cookie: admin.cookie, body, headers: { "content-type": "application/json" } });
  assert.equal(back.status, 200);
  s = await getAppSettings();
  assert.deepEqual([s.logo_look, s.wordmark_url], ["wordbox", back.body.logo_url], "back as it was");

  const site = Buffer.from(JSON.stringify({ site_url: "example.com" }));
  assert.equal((await call((await route()).POST, WORD, { cookie: admin.cookie, body: site, headers: { "content-type": "application/json" } })).status, 400);
  await call((await route()).DELETE as never, WORD, { method: "DELETE", cookie: admin.cookie });
  const { sweepRemovedLogo } = await import("../src/lib/brand-logo");
  assert.equal(await sweepRemovedLogo(Date.now() + 2 * 3600_000), true);
  assert.equal(await exists(file), false);
});

test("the look is one of the five, and the word logo's address can't be typed", async () => {
  const { PATCH } = await import("../src/app/api/admin/settings/route");
  const save = (json: object) => call(PATCH as never, "/api/admin/settings", { method: "PATCH", cookie: admin.cookie, json });
  assert.equal((await save({ logo_look: "neon" })).status, 400);
  assert.equal((await save({ logo_look: "none", wordmark_url: "https://example.com/x.png" })).body.settings.logo_look, "none");
  assert.equal((await getSetting("wordmark_url")) || "", "");
});
