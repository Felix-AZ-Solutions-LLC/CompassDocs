// The draft keeper's storage (lib/drafts, 1.29.0, "Nothing gets lost"): whose
// drafts, for how long, and what never goes in one. A stub stands in for the
// browser's storage, so it can be full or blocked.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/drafts.test.ts

import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  DRAFT_TTL_MS,
  accountDrafts,
  asksForSecret,
  contactDrafts,
  draftKeyOf,
  dropDrafts,
  expireTextDrafts,
  forgetDrafts,
  keepableAnswers,
  newerSaved,
  openDrafts,
  readDrafts,
  versionMark,
  writeDraft,
  type DraftEntry,
} from "../src/lib/drafts";

class FakeStorage {
  map = new Map<string, string>();
  full = false;
  blocked = false;
  get length() {
    this.check();
    return this.map.size;
  }
  private check() {
    if (this.blocked) throw new Error("SecurityError");
  }
  key(i: number) {
    this.check();
    return [...this.map.keys()][i] ?? null;
  }
  getItem(k: string) {
    this.check();
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.check();
    if (this.full) throw new Error("QuotaExceededError");
    this.map.set(k, String(v));
  }
  removeItem(k: string) {
    this.check();
    this.map.delete(k);
  }
}

let ls: FakeStorage;
beforeEach(() => {
  ls = new FakeStorage();
  (globalThis as { localStorage?: unknown }).localStorage = ls;
});

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse("2026-12-29T10:42:00Z");
const sam = accountDrafts(42);
const lee = accountDrafts(43);
const entry = (data: unknown, over: Partial<DraftEntry> = {}): DraftEntry => ({ s: "a", at: NOW, base: null, files: 0, data, ...over });

describe("whose drafts", () => {
  test("keyed by who is signed in and by what is written", () => {
    openDrafts(sam, NOW);
    assert.equal(writeDraft(sam, "doc:12", entry({ t: "one" }), [], NOW), true);
    assert.deepEqual(readDrafts(sam, "doc:12", NOW).map((e) => e.data), [{ t: "one" }]);
    assert.deepEqual(readDrafts(sam, "doc:13", NOW), []);
    assert.deepEqual(readDrafts(lee, "doc:12", NOW), []);
  });

  test("sign-out removes all of that person's drafts, and an open tab can write no more", () => {
    openDrafts(sam, NOW);
    openDrafts(contactDrafts(7), NOW);
    writeDraft(sam, "doc:12", entry({ t: "one" }), [], NOW);
    writeDraft(sam, "help:reply:4", entry({ t: "two" }), [], NOW);
    writeDraft(contactDrafts(7), "reply:9", entry({ t: "portal" }), [], NOW);
    forgetDrafts("u");
    assert.equal([...ls.map.values()].some((v) => /one|two/.test(v)), false);
    assert.equal(writeDraft(sam, "doc:12", entry({ t: "late" }), [], NOW), false);
    // The customer portal's session is another one.
    assert.equal(readDrafts(contactDrafts(7), "reply:9", NOW).length, 1);
  });

  test("someone else signing in keeps none of the last person's", () => {
    openDrafts(sam, NOW);
    writeDraft(sam, "doc:12", entry({ t: "private" }), [], NOW);
    openDrafts(lee, NOW);
    assert.equal([...ls.map.values()].some((v) => v.includes("private")), false);
    assert.equal(writeDraft(sam, "doc:12", entry({ t: "late" }), [], NOW), false);
  });

  test("a session that ended without a sign-out keeps them", () => {
    openDrafts(sam, NOW);
    writeDraft(sam, "doc:12", entry({ t: "one" }), [], NOW);
    openDrafts(sam, NOW + DAY);
    assert.equal(readDrafts(sam, "doc:12", NOW + DAY).length, 1);
  });
});

describe("how long, and how many", () => {
  test("30 days", () => {
    openDrafts(sam, NOW);
    writeDraft(sam, "doc:12", entry({ t: "one" }), [], NOW);
    assert.equal(readDrafts(sam, "doc:12", NOW + DRAFT_TTL_MS - 1).length, 1);
    assert.equal(readDrafts(sam, "doc:12", NOW + DRAFT_TTL_MS + 1).length, 0);
    assert.equal(ls.map.has(draftKeyOf(sam, "doc:12")), false);
  });

  test("two screens keep one each; the newest is first", () => {
    openDrafts(sam, NOW);
    writeDraft(sam, "doc:12", entry("first", { s: "a", at: NOW }), [], NOW);
    writeDraft(sam, "doc:12", entry("second", { s: "b", at: NOW + 1 }), [], NOW);
    writeDraft(sam, "doc:12", entry("first, longer", { s: "a", at: NOW + 2 }), [], NOW);
    assert.deepEqual(readDrafts(sam, "doc:12", NOW).map((e) => e.data), ["first, longer", "second"]);
    dropDrafts(sam, "doc:12", ["a"], NOW);
    assert.deepEqual(readDrafts(sam, "doc:12", NOW).map((e) => e.data), ["second"]);
    dropDrafts(sam, "doc:12", ["b"], NOW);
    assert.equal(ls.map.has(draftKeyOf(sam, "doc:12")), false);
  });

  test("the desk's plain-text drafts go 30 days after they last changed", () => {
    ls.map.set("d:1", "Hi Dana");
    ls.map.set("d:2", "Hi Lee");
    assert.equal(expireTextDrafts(sam, ["d:1", "d:2"], NOW), 0);
    ls.map.set("d:2", "Hi Lee, one more thing");
    assert.equal(expireTextDrafts(sam, ["d:1", "d:2"], NOW + 20 * DAY), 0);
    assert.equal(expireTextDrafts(sam, ["d:1", "d:2"], NOW + 31 * DAY), 1);
    assert.deepEqual([ls.map.get("d:1"), ls.map.get("d:2")], [undefined, "Hi Lee, one more thing"]);
  });
});

describe("storage that is full, blocked or damaged", () => {
  test("full: false, nothing thrown, what was kept stays", () => {
    openDrafts(sam, NOW);
    writeDraft(sam, "doc:12", entry("one"), [], NOW);
    ls.full = true;
    assert.equal(writeDraft(sam, "doc:12", entry("two"), [], NOW), false);
    assert.deepEqual(readDrafts(sam, "doc:12", NOW).map((e) => e.data), ["one"]);
  });
  test("blocked: false and nothing", () => {
    ls.blocked = true;
    openDrafts(sam, NOW);
    assert.equal(writeDraft(sam, "doc:12", entry("one"), [], NOW), false);
    assert.deepEqual(readDrafts(sam, "doc:12", NOW), []);
    forgetDrafts("u");
  });
  test("a damaged record reads as none", () => {
    openDrafts(sam, NOW);
    for (const bad of ["{", "[]", '{"v":1}', '{"v":1,"o":"u42","entries":[1,null,{"s":"a"}]}', '{"v":1,"o":"u43","entries":[]}']) {
      ls.map.set(draftKeyOf(sam, "doc:12"), bad);
      assert.deepEqual(readDrafts(sam, "doc:12", NOW), [], bad);
    }
  });
  test("too long for a record", () => {
    openDrafts(sam, NOW);
    assert.equal(writeDraft(sam, "doc:12", entry("x".repeat(2_000_000)), [], NOW), false);
  });
});

test("a newer saved version is noticed", () => {
  const a = "2026-12-29T10:00:00.000Z";
  const b = "2026-12-29T10:05:00.000Z";
  assert.equal(newerSaved(b, a), true);
  assert.equal(newerSaved(a, a), false);
  assert.equal(newerSaved(a, b), false);
  assert.equal(newerSaved(null, a), false);
  assert.equal(newerSaved(a, null), false);
  assert.equal(newerSaved(versionMark(["title", "text"]), versionMark(["title", "text"])), false);
  assert.equal(newerSaved(versionMark(["title", "new text"]), versionMark(["title", "text"])), true);
});

test("answers that ask for a password, a key or a one-time code are never kept", () => {
  for (const label of ["Password", "Your current password", "One-time code", "6-digit verification code", "API key", "PIN", "Recovery code", "Access token", "MFA code"]) assert.equal(asksForSecret(label), true, label);
  for (const label of ["Which printer?", "Postal code", "Key contact", "Spinning noise since", "Shipping address", "Error code"]) assert.equal(asksForSecret(label), false, label);
  const fields = [
    { key: "printer", label: "Which printer?" },
    { key: "f2", label: "Your password" },
    { key: "wifi_password", label: "Wi-Fi" },
  ];
  assert.deepEqual(keepableAnswers(fields, { printer: "3rd floor", f2: "hunter2", wifi_password: "hunter3" }), { printer: "3rd floor" });
});
