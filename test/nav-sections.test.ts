// The sidebar's map (1.29.2, lib/nav-sections) and what Ctrl K offers
// (components/palette/sources): every page has a way in, a section has its
// panel, the browser's choice survives the trip to the server, and the
// palette never ends in nothing.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/nav-sections.test.ts

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { NAV_ITEMS } from "../src/lib/nav-items";
import { NAV_COOKIE, NAV_GROUPS, RAIL_HREFS, currentNavHref, isActivePath, navCookie, panelForSection, readNavPrefs, sectionForPath } from "../src/lib/nav-sections";
import { SETTINGS_SECTIONS } from "../src/lib/settings-sections";
import { fallbackItems, favoriteItems, handbookItems, pageItems, recentItems, settingItems, type SourceContext } from "../src/components/palette/sources";
import { GROUP_LABEL, GROUP_ORDER } from "../src/lib/palette-types";

describe("the sidebar's sections", () => {
  test("every page of the navigation is on the rail or in one group, and only one", () => {
    const placed = [...RAIL_HREFS, ...NAV_GROUPS.flatMap((g) => g.hrefs)];
    assert.deepEqual([...placed].sort(), NAV_ITEMS.map((i) => i.href).sort());
  });

  test("an address belongs to its section, on whole segments", () => {
    for (const [path, section, panel] of [
      ["/", "home", "home"],
      ["/search", "ask", null],
      ["/spaces/eng", "spaces", "spaces"],
      ["/doc/12/history", "spaces", "spaces"],
      ["/doc/new", "spaces", "spaces"],
      ["/handbooks/3", "handbooks", "handbooks"],
      ["/help/requests/9", "help", "help"],
      ["/helpful", "other", "home"],
      ["/directory/4", "essentials", "home"],
      ["/newsletter/3", "essentials", "home"],
      ["/trash", "work", "work"],
      ["/analytics", "work", "work"],
      ["/todo/team", "work", "work"],
      ["/training/take/7", "work", "work"],
      ["/compliance/policies", "work", "work"],
      ["/review", "work", "work"],
      ["/notifications", "other", "home"],
      ["/admin/users", "settings", null],
      ["/account", "account", null],
    ] as const) {
      assert.equal(sectionForPath(path), section, path);
      assert.equal(panelForSection(sectionForPath(path)), panel, path);
      // On a phone the bar has no room for them, so they have a panel of their own.
      assert.equal(panelForSection(sectionForPath(path), true), section === "essentials" ? "essentials" : panel, path);
    }
    assert.ok(isActivePath("/spaces/eng/x", "/spaces/eng"));
    assert.ok(!isActivePath("/spaces/eng-ops", "/spaces/eng"));
    assert.ok(!isActivePath("/links", "/"));
  });

  test("one page of the navigation is current: a to-do opened from the list is a to-do, the program pages are the program", () => {
    for (const [path, href] of [
      ["/", "/"],
      ["/todo", "/todo"],
      ["/todo/team", "/todo"],
      ["/training/take/7", "/todo"],
      ["/training/certificate/7", "/todo"],
      ["/compliance/person/me", "/todo"],
      ["/compliance/person/12", "/compliance/overview"],
      ["/compliance/policies", "/compliance/overview"],
      ["/training/decks", "/training/overview"],
      ["/training/person/12", "/training/overview"],
      ["/training/decksmith", null],
      ["/directory/4", "/directory"],
    ] as const) {
      assert.equal(currentNavHref(path, NAV_ITEMS), href, path);
    }
  });

  test("what the browser remembers reads back, and anything else is nothing remembered", () => {
    for (const panel of [true, false]) {
      for (const manage of [true, false]) {
        const [name, value] = navCookie({ panel, manage }).split(";")[0].split("=");
        assert.equal(name, NAV_COOKIE);
        assert.deepEqual(readNavPrefs(value), { panel, manage });
      }
    }
    for (const raw of [undefined, null, "", "1", "p2m0", "p1m0x"]) assert.equal(readNavPrefs(raw), null);
    assert.match(navCookie({ panel: true, manage: false }, true), /; Secure$/);
  });
});

describe("Ctrl K", () => {
  const ctx = (query: string, more: Partial<SourceContext> = {}): SourceContext => ({
    query,
    allowedNav: () => true,
    commandIds: new Set(),
    spaces: [],
    recents: [],
    links: [],
    pageCommands: [],
    favorites: [],
    handbooks: [],
    reachable: new Set(),
    desk: null,
    companyName: "Acme",
    frecency: () => 0,
    ...more,
  });
  const labels = (items: { label: string }[]) => items.map((i) => i.label);

  test("whatever was typed can be searched for and asked, with the words intact", () => {
    const [search, ask] = fallbackItems(ctx("a&b #1?"));
    assert.equal(search.label, "Search everything for “a&b #1?”");
    assert.equal(search.href, "/search?q=a%26b+%231%3F");
    assert.equal(ask.label, "Ask Acme: “a&b #1?”");
    assert.equal(ask.href, "/search?q=a%26b+%231%3F&ask=1", "asked on arrival: nobody presses Ask twice");
    assert.deepEqual(fallbackItems(ctx("")), []);
    assert.equal(GROUP_ORDER.at(-1), "fallback");
    assert.deepEqual(Object.keys(GROUP_LABEL).sort(), [...GROUP_ORDER].sort(), "every kind has a place and a heading");
  });

  test("the page's actions come up when they are meant, not on scattered letters", () => {
    const pageCommands = [
      { id: "edit", label: "Edit this document", keywords: "change write", hotkey: "e", run() {} },
      { id: "history", label: "Version history", run() {} },
    ];
    const say = (q: string) => labels(pageItems(ctx(q, { pageCommands })));
    assert.deepEqual(say(""), ["Edit this document", "Version history"]);
    assert.deepEqual(say("edit"), ["Edit this document"]);
    assert.deepEqual(say("histo"), ["Version history"]);
    assert.deepEqual(say("change"), ["Edit this document"]);
    assert.deepEqual(say("eto"), [], "e…t…o is scattered through both");
  });

  test("settings are found only by someone who may open them", () => {
    const users = SETTINGS_SECTIONS.find((s) => s.href === "/admin/users")!;
    assert.deepEqual(settingItems(ctx(users.label)), []);
    const other = SETTINGS_SECTIONS.find((s) => s.href === "/admin/templates")!;
    const mine = settingItems(ctx(other.label, { reachable: new Set([other.href]) }));
    assert.equal(mine[0].href, other.href);
    const all = settingItems(ctx(users.label, { reachable: new Set([other.href]) }));
    assert.ok(all.every((i) => i.href!.startsWith(other.href)), "nothing of a section they can't open");
  });

  test("handbooks and favorites are found by name; a favorite isn't listed again as recent", () => {
    const handbooks = [{ id: 4, title: "Employee Handbook", draft: false }];
    assert.deepEqual(handbookItems(ctx("employee", { handbooks })).map((h) => h.href), ["/handbooks/4"]);
    assert.deepEqual(handbookItems(ctx("", { handbooks })), []);
    const favorites = [
      { kind: "doc" as const, id: 7, label: "Zebra", icon: "📘", sub: "Ops", href: "/doc/7", position: 1 },
      { kind: "space" as const, id: 7, label: "Apple", icon: "🍏", href: "/spaces/apple", position: 2 },
    ];
    assert.deepEqual(labels(favoriteItems(ctx("", { favorites }))), ["Zebra", "Apple"], "their own order until something is typed");
    assert.deepEqual(labels(favoriteItems(ctx("app", { favorites }))), ["Apple"]);
    const recents = [{ id: 7, title: "Zebra", space_name: "Ops" }, { id: 8, title: "Yak", space_name: "Ops" }];
    assert.deepEqual(labels(recentItems(ctx("", { favorites, recents }))), ["Yak"]);
  });
});
