// What's new against a real database: what a boot records, and who is shown
// the page (lib/whats-new whatsNewDecision) on a fresh install, on one that
// comes from before the feature, after an ordinary update, after a gap and
// after a downgrade; for new accounts, support sessions and service accounts.
//
// In a database of its own: the recorded version is one row, which every
// other test file's boot reads.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/whats-new-db.test.ts

import { edition } from "./support/ee-stub"; // first: before anything loads lib/ee
import { test, before, after, beforeEach, describe } from "node:test";
import assert from "node:assert/strict";
import { Client } from "pg";
import type { SessionUser } from "../src/lib/types";

const BASE = process.env.DATABASE_URL ?? "";
const DB = `compass_wn_test_${process.pid}`;
const urlFor = (db: string) => {
  const u = new URL(BASE);
  u.pathname = `/${db}`;
  return u.toString();
};

type Db = typeof import("../src/lib/db");
type News = typeof import("../src/lib/whats-new");
type State = typeof import("../src/lib/whats-new/state");
let db: Db, news: News, state: State;

async function onServer(sql: string) {
  const c = new Client({ connectionString: BASE });
  await c.connect();
  await c.query(sql).finally(() => c.end());
}
const one = async <T>(sql: string, params: unknown[] = []): Promise<T> => (await db.pool().query(sql, params)).rows[0] as T;

/** The version row, as a boot of `version` would leave it. */
const boot = (version: string) => state.recordRunningVersion(db.pool() as never, version);
const recorded = async () => JSON.parse((await one<{ value: string }>("SELECT value FROM settings WHERE key = 'whats_new_state'")).value) as { version: string; since: string; previous: string | null };
const seen = async (u: SessionUser) => (await one<{ s: string }>("SELECT whats_new_seen AS s FROM users WHERE id = $1", [u.id])).s;

let n = 0;
async function person(role = "viewer", opts: { seen?: string; status?: string; old?: boolean } = {}): Promise<SessionUser> {
  const { id } = await one<{ id: number }>(
    `INSERT INTO users (username, name, email, role, status, whats_new_seen, created_at)
     VALUES ($1, $1, $1 || '@example.test', $2, $3, $4, now() - $5 * interval '1 day') RETURNING id`,
    [`wn-${++n}`, role, opts.status ?? "active", opts.seen ?? "", opts.old === false ? 0 : 30]
  );
  const client = await db.pool().connect();
  try {
    await db.migrateLadderToAssignments(client); // what a boot does for a new role
  } finally {
    client.release();
  }
  return { id, username: `wn-${n}`, name: `wn-${n}`, role } as SessionUser;
}

before(async () => {
  await onServer(`CREATE DATABASE ${DB}`);
  process.env.DATABASE_URL = urlFor(DB);
  process.env.COMPASSDOCS_WHATS_NEW_URL = "off";
  process.env.COMPASSDOCS_ADMIN_USER = "wn_admin";
  process.env.COMPASSDOCS_ADMIN_PASSWORD = "WhatsNew!12345";
  db = await import("../src/lib/db");
  news = await import("../src/lib/whats-new");
  state = await import("../src/lib/whats-new/state");
  await db.dbReady();
});
after(async () => {
  await db?.pool().end();
  await onServer(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
});
beforeEach(async () => {
  edition.features = [];
  await db.pool().query("DELETE FROM settings WHERE key = 'whats_new_state'");
});

test("a fresh install: its first administrator is new, not updated", async () => {
  await db.pool().query("DELETE FROM users WHERE username = 'wn_admin'");
  await boot("1.27.0");
  const { created_at: created } = await one<{ created_at: string }>("INSERT INTO users (username, name, email, role) VALUES ('wn_admin', 'A', 'a@example.test', 'admin') RETURNING created_at");
  assert.ok(Date.parse(created) >= Date.parse((await recorded()).since));
  const { id } = await one<{ id: number }>("SELECT id FROM users WHERE username = 'wn_admin'");
  const admin = { id, role: "admin" } as SessionUser;
  assert.deepEqual(await news.whatsNewDecision(admin, "1.27.0"), { show: false });
  assert.equal(await seen(admin), "1.27.0", "remembered, so its next update starts from here");
});

test("the boot itself records the version before it makes the first account", async () => {
  const fresh = `${DB}_fresh`;
  await onServer(`CREATE DATABASE ${fresh}`);
  try {
    const { spawnSync } = await import("node:child_process");
    const start = () => spawnSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "--tsconfig", "tsconfig.test.json", "test/support/boot.ts"], { env: { ...process.env, DATABASE_URL: urlFor(fresh) }, encoding: "utf8", timeout: 120_000 });
    const first = start();
    assert.equal(first.status, 0, first.stderr);
    const c = new Client({ connectionString: urlFor(fresh) });
    await c.connect();
    try {
      const read = async () => (await c.query("SELECT value, (SELECT min(created_at) FROM users) AS first FROM settings WHERE key = 'whats_new_state'")).rows[0];
      const row = await read();
      const s = JSON.parse(row.value);
      assert.equal(s.version, (await import("../src/lib/version")).currentVersion());
      assert.equal(s.previous, null);
      assert.ok(new Date(row.first).getTime() >= Date.parse(s.since));
      assert.equal(start().status, 0);
      assert.equal((await read()).value, row.value, "a second replica changes nothing");
    } finally {
      await c.end();
    }
  } finally {
    await onServer(`DROP DATABASE IF EXISTS ${fresh} WITH (FORCE)`);
  }
});

describe("after an update", () => {
  test("from a version without this feature: only the running version's news", async () => {
    const u = await person();
    await boot("1.27.0");
    assert.deepEqual(await news.whatsNewDecision(u, "1.27.0"), { show: true, from: null });
    assert.equal(await seen(u), "", "deciding is not showing");
    await news.markWhatsNewSeen(u.id, "1.27.0");
    assert.deepEqual(await news.whatsNewDecision(u, "1.27.0"), { show: false });
  });

  test("an account made after the version started has nothing to catch up on", async () => {
    await boot("1.27.0");
    const u = await person("viewer", { old: false });
    assert.deepEqual(await news.whatsNewDecision(u, "1.27.0"), { show: false });
    assert.equal(await seen(u), "1.27.0");
  });

  test("the version before is recorded, and someone who skipped versions gets them all", async () => {
    await boot("1.24.0");
    await boot("1.27.0");
    assert.equal((await recorded()).previous, "1.24.0");
    assert.deepEqual(await news.whatsNewDecision(await person(), "1.27.0"), { show: true, from: "1.24.0" });
    assert.deepEqual(await news.whatsNewDecision(await person("viewer", { seen: "1.23.0" }), "1.27.0"), { show: true, from: "1.23.0" });
  });

  test("nothing for this person: never sent, and remembered", async () => {
    // 1.26.0 is for agents and admins only.
    await boot("1.26.0");
    const u = await person("viewer", { seen: "1.25.0" });
    assert.deepEqual(await news.whatsNewDecision(u, "1.26.0"), { show: false });
    assert.equal(await seen(u), "1.26.0");
    assert.deepEqual(await news.whatsNewDecision(await person("admin", { seen: "1.25.0" }), "1.26.0"), { show: true, from: "1.25.0" });
  });

  test("a downgrade shows nothing, records nothing and forgets nothing", async () => {
    await boot("1.27.0");
    const before = await recorded();
    await boot("1.26.0");
    assert.deepEqual(await recorded(), before);
    const u = await person("admin", { seen: "1.24.0" });
    assert.deepEqual(await news.whatsNewDecision(u, "1.26.0"), { show: false });
    assert.equal(await seen(u), "1.24.0");
    const ahead = await person("admin", { seen: "1.27.0" });
    await news.markWhatsNewSeen(ahead.id, "1.26.0");
    assert.equal(await seen(ahead), "1.27.0", "seen only moves forward");
    await news.markWhatsNewSeen(ahead.id, "1.100.0");
    await news.markWhatsNewSeen(ahead.id, "1.99.0");
    assert.equal(await seen(ahead), "1.100.0", "by number, not by letter");
  });

  test("not for a support session or a service account", async () => {
    await boot("1.27.0");
    const staff = { ...(await person("admin")), support: {} } as SessionUser;
    assert.deepEqual(await news.whatsNewDecision(staff, "1.27.0"), { show: false });
    assert.equal(await seen(staff), "", "nothing is written in a support session");
    assert.deepEqual(await news.whatsNewDecision(await person("admin", { status: "service" }), "1.27.0"), { show: false });
  });
});

describe("who someone is, from the same answers the app's navigation gives", () => {
  test("a viewer, an administrator, and the license", async () => {
    const viewer = await person("viewer");
    const admin = await person("admin");
    assert.deepEqual(await news.newsViewer(viewer), { helpdesk: false, desk: false, deskAdmin: false, admin: false });
    assert.deepEqual(await news.newsViewer(admin), { helpdesk: false, desk: false, deskAdmin: false, admin: true });
    edition.features = ["helpdesk"];
    assert.deepEqual(await news.newsViewer(viewer), { helpdesk: true, desk: false, deskAdmin: false, admin: false });
    assert.deepEqual(await news.newsViewer(admin), { helpdesk: true, desk: true, deskAdmin: true, admin: true });
  });
});
