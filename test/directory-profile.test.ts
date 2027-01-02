// One person's profile, page and pane (1.29.12, lib/directory-profile): what each viewer gets, and what a viewer who
// may see less doesn't: no value, no label, no hint that there is one.
//
// directory_column_visibility is written under the advisory lock the other suites that touch it hold (728461).
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/directory-profile.test.ts

import { call, fixtures, request } from "./support/route-harness";
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import type { PoolClient } from "pg";
import { fixtureQuery } from "./support/retry";
import type { ProfileData, ProfileDocuments } from "../src/lib/directory-profile-shared";

/* eslint-disable @typescript-eslint/no-require-imports */
const db = () => require("../src/lib/db") as typeof import("../src/lib/db");
const directory = () => require("../src/lib/directory") as typeof import("../src/lib/directory");
const route = () => require("../src/app/api/directory/[id]/profile/route") as typeof import("../src/app/api/directory/[id]/profile/route");
/* eslint-enable @typescript-eslint/no-require-imports */

const STAMP = `dirprofile${Date.now()}`;
const fx = fixtures(STAMP);
const key: Record<string, string> = {};
const who: Record<string, number> = {};
const people: Record<string, number> = {};
const fieldIds: number[] = [];
let secret = "";
let docs: Record<string, number> = {};
let lock: PoolClient;
let saved: string | undefined;

const read = (as: string | null, id: number | string) => call(route().GET as never, request("GET", "/x", as && key[as]), { id: String(id) });
const profile = async (as: string, id: number) => {
  const res = await read(as, id);
  assert.equal(res.status, 200, res.text);
  return res.body as { profile: ProfileData; documents: ProfileDocuments };
};

describe("a person's profile", () => {
  before(async () => {
    await db().getSetting("__schema_bootstrap__");
    lock = await db().pool().connect();
    await lock.query("SELECT pg_advisory_lock($1)", [728461]);
    saved = await db().getSetting("directory_column_visibility");
    await db().setSetting("directory_column_visibility", JSON.stringify({ mobile: "admins" }));
    for (const t of ["reader", "keeper", "syncer"]) key[t] = await fx.session((who[t] = await fx.user(t)));
    key.admin = await fx.session((who.admin = await fx.user("admin", "admin")));
    await fx.grant("keeper", who.keeper, ["directory.person_manage"]);
    await fx.grant("syncer", who.syncer, ["directory.person_manage", "directory.sync_manage"]);
    const d = directory();
    const f = await d.createField({ label: `Home city ${STAMP}`, key: `home_${STAMP}`, visibility: "admins" });
    fieldIds.push(f.id);
    secret = f.key;
    people.ann = (await d.createPerson({ name: `Ann ${STAMP}`, title: "Clerk", email: `ann@${STAMP}.test`, phone: "555 0101", mobile: "555 0199", custom: { [secret]: "Tucson" } })).id;
    people.ghost = (await d.createPerson({ name: `Ghost ${STAMP}` })).id;
    await d.updatePerson(people.ghost, { hidden: true });
    const open = await fx.space("Open", "internal");
    const closed = await fx.space("Closed", "private");
    docs = {
      open: await fx.doc(open, `${STAMP} open doc`, "published", "x", { author: `Ann ${STAMP}` }),
      draft: await fx.doc(open, `${STAMP} draft doc`, "draft", "x", { author: `Ann ${STAMP}` }),
      closed: await fx.doc(closed, `${STAMP} closed doc`, "published", "x", { author: `Ann ${STAMP}` }),
    };
  });
  after(async () => {
    if (saved === undefined) await db().pool().query("DELETE FROM settings WHERE key = 'directory_column_visibility'");
    else await db().setSetting("directory_column_visibility", saved);
    await lock.query("SELECT pg_advisory_unlock($1)", [728461]).catch(() => {});
    lock.release();
    await fixtureQuery("DELETE FROM directory_people WHERE id = ANY($1::int[])", [Object.values(people)]);
    for (const id of fieldIds) await directory().deleteField(id);
    await fx.cleanup();
    await db().pool().end();
  });

  test("a reader gets no restricted value, label or key; an administrator gets them", async () => {
    const res = await read("reader", people.ann);
    assert.equal(res.status, 200);
    for (const s of ["555 0199", "Tucson", "Home city", secret, '"mobile"']) {
      const allowed = s === '"mobile"' ? res.body.profile.mobile === "" && !res.body.profile.correctable.some((c: { key: string }) => c.key === "mobile") : !res.text.includes(s);
      assert.ok(allowed, `${s} reached a reader`);
    }
    assert.equal(res.body.profile.phone, "555 0101");
    const seen = (await profile("admin", people.ann)).profile;
    assert.equal(seen.mobile, "555 0199");
    assert.deepEqual(seen.details.filter((d) => d.field.key === secret).map((d) => d.shown), ["Tucson"]);
  });

  test("a hidden person, a made-up one and a bad id answer alike", async () => {
    const none = await read("reader", 200_000_000);
    assert.equal(none.status, 404);
    for (const id of [people.ghost, "x", "1e3"]) assert.deepEqual([(await read("reader", id)).status, (await read("reader", id)).text], [404, none.text]);
    assert.equal((await read("admin", people.ghost)).status, 404, "as the page: hidden is hidden");
    assert.equal((await read(null, people.ann)).status, 401);
  });

  test("only documents this viewer can open are counted and named", async () => {
    const { documents } = await profile("reader", people.ann);
    assert.deepEqual(documents, { total: 1, first: [{ id: docs.open, title: `${STAMP} open doc` }] });
    assert.equal((await profile("admin", people.ann)).documents.total, 3);
  });

  test("who may correct, who may answer, and who gets the Edit link", async () => {
    const reader = (await profile("reader", people.ann)).profile;
    assert.ok(reader.correctable.some((c) => c.key === "phone"));
    assert.equal(reader.corrections, undefined);
    assert.equal(reader.editHref, undefined);
    const keeper = (await profile("keeper", people.ann)).profile;
    assert.deepEqual([keeper.correctable, keeper.corrections, keeper.editHref], [[], [], undefined], "edits people, but can't open the settings page");
    assert.equal((await profile("syncer", people.ann)).profile.editHref, `/admin/directory?edit=${people.ann}`);
  });
});

describe("back to the list it was opened from", () => {
  /* eslint-disable-next-line @typescript-eslint/no-require-imports */
  const steps = () => (require("../src/components/directory/BackToDirectory") as typeof import("../src/components/directory/BackToDirectory")).stepsToDirectory;
  const at = (index: number, ...paths: string[]) => ({ currentEntry: { index }, entries: () => paths.map((p, i) => ({ index: i, url: p.startsWith("http") ? p : `https://a.test${p}` })) });
  test("the nearest directory entry with only profiles since", () => {
    const s = steps();
    assert.equal(s(at(1, "/directory?q=ann", "/directory/1"), "https://a.test"), 1);
    assert.equal(s(at(3, "/directory", "/directory?q=x", "/directory/1", "/directory/2/team"), "https://a.test"), 2);
    assert.equal(s(at(2, "/directory", "/doc/4", "/directory/1"), "https://a.test"), 0, "it came from the document");
    assert.equal(s(at(0, "/directory/1", "/directory"), "https://a.test"), 0);
    assert.equal(s(at(1, "https://b.test/directory", "/directory/1"), "https://a.test"), 0);
    assert.equal(s(undefined, "https://a.test"), 0);
  });
});

test("how long someone has been here: a start late last month is not this month", async () => {
  const { tenureLabel } = await import("../src/lib/directory-profile");
  const now = new Date(2026, 10, 14);
  assert.equal(tenureLabel(2026, 11, 2, now), "Started this month");
  assert.equal(tenureLabel(2026, 10, 28, now), "Started last month");
  assert.equal(tenureLabel(2026, 11, 20, now), "", "not here yet");
  assert.equal(tenureLabel(2025, 12, 28, new Date(2026, 0, 3)), "Started last month");
  assert.equal(tenureLabel(2024, 11, 14, now), "Since Nov 2024 · 2 years");
});
