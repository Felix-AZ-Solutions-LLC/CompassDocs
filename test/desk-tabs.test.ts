// Tabs in the installed desk app (1.29.8, desk/tabs/desk-tabs) and the web app manifests that ask for them.
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/desk-tabs.test.ts

import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const store = new Map<string, string>();
(globalThis as Record<string, unknown>).localStorage = {
  get length() { return store.size; },
  key: (i: number) => [...store.keys()][i] ?? null,
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k),
};
(globalThis as Record<string, unknown>).window ??= globalThis;

import { MAX_TABS, afterClose, readTabs, seen, tabsKey, ticketOf, withTab, writeTabs } from "../src/components/helpdesk/desk/tabs/desk-tabs";
import { deskKeyOwner, forgetDeskOnSignOut, pruneDeskStorage } from "../src/components/helpdesk/desk/popout/reply-popout";

beforeEach(() => store.clear());

test("only a ticket's own page is a tab", () => {
  assert.equal(ticketOf("/desk/tickets/4127?view=mine&q=a%20b"), 4127);
  for (const h of ["/desk", "/desk/tickets/12/reply", "/desk/tickets/12/print", "/desk/tickets/0", "/desk/tickets/x", "//evil.example/desk/tickets/1", "https://x/desk/tickets/1", "/desk/tickets/1#m-2", null]) assert.equal(ticketOf(h), null, String(h));
});

test("a ticket opens once, takes its newest address and subject, and the list is bounded", () => {
  let tabs = withTab([], "/desk/tickets/1?view=mine");
  assert.ok(tabs !== "full");
  assert.deepEqual(tabs, [{ n: 1, href: "/desk/tickets/1?view=mine", title: "" }]);
  assert.equal(seen(tabs, "/desk/tickets/1?view=mine"), tabs, "nothing new: the same list");
  assert.deepEqual(seen(tabs, "/desk/tickets/1", "Printer"), [{ n: 1, href: "/desk/tickets/1", title: "Printer" }]);
  assert.equal(seen(tabs, "/desk/tickets/9"), tabs);
  for (let i = 2; i <= MAX_TABS; i++) {
    const next = withTab(tabs, `/desk/tickets/${i}`);
    assert.ok(next !== "full");
    tabs = next;
  }
  assert.equal(withTab(tabs, "/desk/tickets/99"), "full");
  assert.notEqual(withTab(tabs, "/desk/tickets/1"), "full", "one that is open already is no new one");
});

test("closing the tab on screen goes to the next, then the one before, then the desk", () => {
  const tabs = [1, 2, 3].map((n) => ({ n, href: `/desk/tickets/${n}`, title: "" }));
  assert.equal(afterClose(tabs, 2)?.n, 3);
  assert.equal(afterClose(tabs, 3)?.n, 2);
  assert.equal(afterClose(tabs.slice(0, 1), 1), null);
});

test("kept on this device for one agent: checked as it is read, gone at sign-out and for anyone else", () => {
  writeTabs(7, [{ n: 1, href: "/desk/tickets/1", title: "A" }]);
  assert.deepEqual(readTabs(7), [{ n: 1, href: "/desk/tickets/1", title: "A" }]);
  assert.deepEqual(readTabs(8), []);
  assert.equal(deskKeyOwner(tabsKey(7)), 7);
  pruneDeskStorage(7);
  assert.equal(readTabs(7).length, 1);
  pruneDeskStorage(8);
  assert.equal(readTabs(7).length, 0, "someone else opened the desk here");
  writeTabs(7, [{ n: 1, href: "/desk/tickets/1", title: "A" }]);
  forgetDeskOnSignOut();
  assert.equal(store.size, 0);
  store.set(tabsKey(7), JSON.stringify({ tabs: [{ href: "javascript:alert(1)" }, { href: "/desk/settings" }, null, { href: "/desk/tickets/5", title: 3 }, { href: "/desk/tickets/5" }] }));
  assert.deepEqual(readTabs(7), [{ n: 5, href: "/desk/tickets/5", title: "" }]);
  store.set(tabsKey(7), "{");
  assert.deepEqual(readTabs(7), []);
});

test("the manifests: Back, Reload and tabs on a computer, and a phone's as it always was", async () => {
  const read = (name: string) => JSON.parse(readFileSync(new URL(`../public/${name}.webmanifest`, import.meta.url), "utf8")) as Record<string, unknown>;
  const config = createRequire(import.meta.url)("../next.config.js") as { rewrites: () => Promise<{ beforeFiles: { source: string; has: { value: string }[]; destination: string }[] }> };
  const { beforeFiles } = await config.rewrites();
  for (const name of ["desk", "manifest"]) {
    const { display_override, tab_strip, ...rest } = read(name);
    assert.deepEqual(display_override, ["tabbed", "minimal-ui", "standalone"]);
    assert.ok(tab_strip);
    assert.deepEqual(rest, read(`${name}-phone`), `${name}: the two differ in nothing else`);
    assert.equal(rest.display, "standalone");
    const rule = beforeFiles.find((r) => r.source === `/${name}.webmanifest`)!;
    assert.equal(rule.destination, `/${name}-phone.webmanifest`);
    const phone = new RegExp(`^${rule.has[0].value}$`);
    assert.ok(phone.test("Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 Chrome/150.0.0.0 Mobile Safari/537.36"));
    assert.ok(phone.test("Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15"));
    assert.ok(!phone.test("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/150.0.0.0 Safari/537.36 Edg/150.0.0.0"));
    assert.ok(!phone.test("Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 Chrome/150.0.0.0 Safari/537.36"));
  }
});
