// The sidebar in the browser (components/SidebarClient): the first paint is
// what the server drew, the rail's names and that nothing in it moves, which
// panel each section has, the ways to open and close it, what is remembered
// and what isn't, the bar's buttons (components/AppBar), the phone's drawer, the space's pages, and
// favorites with Undo.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/sidebar-screen.test.ts

import { dom } from "./support/dom";
import { Address, visit } from "./support/next-address";
import { afterEach, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { AppBar } from "../src/components/AppBar";
import { SidebarClient } from "../src/components/SidebarClient";
import { FavoritesProvider } from "../src/components/nav/Favorites";
import { PlaceSetter } from "../src/components/nav/nav-place";
import { toggleSidePanel } from "../src/components/nav/panel-toggle";
import { readNavPrefs } from "../src/lib/nav-sections";
import { readTreeOpen } from "../src/lib/nav-tree";
import type { Favorite } from "../src/lib/favorites-shared";
import type { PanelStart } from "../src/lib/space-panel";

const g = globalThis as unknown as Record<string, unknown>;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.self = globalThis;
for (const k of ["localStorage", "sessionStorage"]) Object.defineProperty(globalThis, k, { value: (dom.window as never)[k], configurable: true });
Object.defineProperty(globalThis, "location", { value: dom.window.location, configurable: true });

let phone = false;
const match = (q: string) => ({ matches: q.includes("767") ? phone : false, media: q, addEventListener() {}, removeEventListener() {} });
g.matchMedia = match;
(dom.window as unknown as Record<string, unknown>).matchMedia = match;

type Call = { method: string; url: string; body: unknown };
let calls: Call[] = [];
let answers: Record<string, unknown> = {};
g.fetch = async (url: string, init?: RequestInit) => {
  const method = init?.method ?? "GET";
  calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
  const hit = Object.entries(answers).find(([k]) => `${method} ${url}`.startsWith(k));
  return new Response(JSON.stringify(hit ? hit[1] : {}), { status: hit ? 200 : 404 });
};

const router = { push() {}, replace() {}, refresh() {}, prefetch() {}, back() {}, forward() {} };
const USER = { id: 1, username: "sam", name: "Sam", role: "admin", avatar: "", theme: "system" };
const SPACES = [
  { id: 1, slug: "ops", name: "Operations", icon: "📦" },
  { id: 2, slug: "hr", name: "People", icon: "🧑" },
];
const ALL = ["/", "/search", "/directory", "/links", "/news", "/status", "/handbooks", "/help", "/desk", "/todo", "/my-drafts", "/due-for-review", "/review", "/training/overview", "/compliance/overview", "/analytics", "/trash", "/admin"];
const FAV = (id: number, label: string): Favorite => ({ kind: "doc", id, label, icon: "📘", sub: "Operations", href: `/doc/${id}`, position: id });

let root: Root | null = null;
const box = () => document.body.firstElementChild as HTMLElement;
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 40))));

async function arrive(url: string, opts: { cookie?: string; tree?: string; favorites?: Favorite[]; allowed?: string[]; extra?: React.ReactNode; recents?: { id: number; title: string; draft: boolean }[]; unread?: number; canWrite?: boolean; problems?: number; start?: PanelStart } = {}) {
  leave();
  act(() => visit(url));
  const sidebar = React.createElement(SidebarClient, {
    spaces: SPACES,
    handbooks: [{ id: 5, title: "Employee Handbook", draft: false }],
    recents: opts.recents ?? [],
    companyName: "CompassDocs of the Northern Territories",
    prefs: readNavPrefs(opts.cookie),
    kept: readTreeOpen(opts.tree),
    start: opts.start,
    allowed: opts.allowed ?? ALL,
    badges: { "/todo": { count: 2, label: "to do" }, "/help": { count: 1, label: "waiting on you" } },
    isAdmin: true,
  });
  const bar = React.createElement(AppBar, { companyName: "Acme", logoLook: "white", user: USER as never, spaces: SPACES, allowed: opts.allowed ?? ALL, serviceProblems: opts.problems ?? 0, canWrite: opts.canWrite ?? true, unreadNotifications: opts.unread ?? 0 });
  const page = React.createElement(
    AppRouterContext.Provider,
    { value: router as never },
    React.createElement(Address, null, React.createElement(FavoritesProvider, { initial: opts.favorites ?? [] } as never, bar, sidebar, opts.extra))
  );
  document.body.innerHTML = `<div>${renderToString(page)}</div>`;
  const mismatches: unknown[] = [];
  act(() => void (root = hydrateRoot(box(), page, { onRecoverableError: (e) => mismatches.push(e) })));
  await settle();
  assert.deepEqual(mismatches, [], "hydrates as the server drew it");
}
function leave() {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
}
/** What a control is called: its label, else its words. */
const nameOf = (el: Element) => (el.getAttribute("aria-label") ?? el.textContent ?? "").replace(/\s+/g, " ").trim();
const all = (sel: string, name: string | RegExp) => [...box().querySelectorAll<HTMLElement>(sel)].filter((e) => (typeof name === "string" ? nameOf(e) === name : name.test(nameOf(e))));
const one = (sel: string, name: string | RegExp) => {
  const got = all(sel, name)[0];
  assert.ok(got, `no ${sel} "${name}"`);
  return got;
};
const click = async (el: HTMLElement) => {
  await act(async () => el.click());
  await settle();
};
const panel = () => box().querySelector<HTMLElement>("#nav-panel");
/** The panel is out: on a wide screen, or as a phone's drawer. */
const out = () => box().querySelector(".nav-slide")!.hasAttribute(phone ? "data-drawer" : "data-open");
/** Longer than the panel takes to slide away. */
const slid = () => act(async () => void (await new Promise((r) => setTimeout(r, 340))));
const OPEN = "Open the side panel";
/** The phone's button in the bar. */
const MENU = "Open the menu";
const CLOSE = "Close the side panel";
const landmarks = () => [...(panel()?.querySelectorAll("nav") ?? [])].map((n) => n.getAttribute("aria-label"));

beforeEach(() => {
  phone = false;
  calls = [];
  answers = { "GET /api/spaces/1/tree": { pages: [{ id: 11, title: "Runbooks", status: "published", children: true }, { id: 12, title: "Notes", status: "draft", children: false }], more: true } };
  document.cookie = "compass-nav=; Max-Age=0; Path=/";
  document.cookie = "compass-tree=; Max-Age=0; Path=/";
  localStorage.clear();
});
afterEach(leave);

describe("the rail", () => {
  test("every section keeps its name, and each icon has its label", async () => {
    await arrive("/");
    const main = box().querySelector('nav[aria-label="Main"]')!;
    const names = [...main.querySelectorAll("a, button")].map(nameOf);
    assert.deepEqual(names, [
      "Dashboard",
      "Ask CompassDocs of the Northern Territories",
      "Spaces",
      "Handbooks",
      "Essentials",
      "My work2 waiting for you",
      "Get help1 waiting on you",
      "Desk (opens in a new tab)",
      "Settings",
    ]);
    assert.ok([...main.querySelectorAll("a, button")].every((e) => e.querySelector("svg") && e.textContent), "a picture and a word");
    assert.equal(one('nav[aria-label="Main"] a', "Dashboard").getAttribute("aria-current"), "page");
    assert.equal(main.querySelectorAll("[aria-current]").length, 1);
    // Settings is last and apart: it stays at the foot while the rest scrolls.
    assert.deepEqual([...main.querySelectorAll(".nav-rail-foot a")].map(nameOf), ["Settings"]);
    assert.equal(main.querySelector(".nav-rail-list")!.textContent!.includes("Settings"), false);
  });

  test("only what the person may open", async () => {
    await arrive("/links", { allowed: ["/", "/search", "/directory", "/links", "/status"] });
    assert.deepEqual(all('nav[aria-label="Main"] :is(a, button)', /Handbooks|Get help|Desk|My work/), []);
    assert.deepEqual([...box().querySelectorAll('[data-app-bar] nav[aria-label="Essentials"] a')].map(nameOf), ["Directory", "Links", "Status"]);
    assert.equal(box().querySelector(".nav-rail-foot"), null, "no line at the foot with nothing under it");
  });

  test("nothing in the rail comes, goes or changes when the panel opens or closes", async () => {
    const rail = () => [...box().querySelectorAll(".nav-rail :is(a, button)")].map((e) => `${nameOf(e)} ${e.className}`);
    await arrive("/");
    const before = rail();
    assert.ok(before.some((x) => x.startsWith("New document ")) && before.some((x) => x.startsWith("Notifications ")) && before.some((x) => x.startsWith("Sam, account menu ")), before.join("\n"));
    await click(one("button", CLOSE));
    await slid();
    assert.deepEqual(rail(), before);
  });
});

describe("Essentials", () => {
  const icons = () => [...box().querySelectorAll<HTMLElement>('[data-app-bar] nav[aria-label="Essentials"] a')];

  test("are icons in the bar, each with its name; the one you're on is lit, and nothing on the rail is", async () => {
    await arrive("/newsletter/3");
    assert.deepEqual(icons().map((a) => [nameOf(a), a.getAttribute("data-tt"), a.getAttribute("href")]), [
      ["Directory", "Directory", "/directory"],
      ["Links", "Links", "/links"],
      ["News", "News", "/news"],
      ["Status", "Status", "/status"],
    ]);
    assert.deepEqual(icons().map((a) => a.getAttribute("aria-current")), [null, null, "true", null]);
    const rail = one('nav[aria-label="Main"] button', "Essentials");
    assert.ok(rail.classList.contains("md:hidden"), "on the rail on a phone alone");
    await act(async () => visit("/links"));
    assert.deepEqual(icons().map((a) => a.getAttribute("aria-current")), [null, "page", null, null]);
  });

  test("Status says when a service has a problem", async () => {
    await arrive("/", { problems: 1 });
    assert.equal(nameOf(icons()[3]), "Status, 1 service problem");
    assert.ok(icons()[3].querySelector(".nav-dot"));
    await arrive("/", { problems: 2 });
    assert.equal(nameOf(icons()[3]), "Status, 2 service problems");
    await arrive("/");
    assert.equal(box().querySelector('[data-testid="status-dot"]'), null);
  });

  test("on a phone they are a section of the rail, with their list in the drawer", async () => {
    phone = true;
    await arrive("/links");
    await click(one("button", OPEN));
    assert.deepEqual(landmarks(), ["Favorites", "Essentials"], "the handle opens the section you're in");
    await click(one("button", CLOSE));
    await act(async () => visit("/"));
    await click(one("button", "Essentials"));
    assert.deepEqual(landmarks(), ["Favorites", "Essentials"]);
  });
});

describe("the panel", () => {
  test("shows what belongs to the section, favorites first", async () => {
    for (const [url, names] of [
      ["/", ["Favorites", "Recently opened"]],
      ["/directory", ["Favorites", "Recently opened"]],
      ["/todo", ["Favorites", "My work", "Manage"]],
      ["/trash", ["Favorites", "My work", "Manage"]],
      ["/notifications", ["Favorites", "Recently opened"]],
      ["/spaces", ["Favorites", "Spaces"]],
      ["/spaces/ops", ["Pages in Operations"]],
      ["/handbooks", ["Favorites", "Handbooks"]],
      ["/help", ["Favorites", "Get help"]],
    ] as const) {
      await arrive(url, { recents: [{ id: 9, title: "Travel", draft: false }] });
      assert.deepEqual(landmarks(), names, url);
    }
    for (const url of ["/admin/users", "/account", "/search"]) {
      await arrive(url);
      assert.equal(panel(), null, url);
      assert.ok(box().querySelector(".nav-handle")!.hasAttribute("data-none"), "and no handle for nothing");
    }
  });

  test("what they opened last is on the Dashboard, without the favorites above it, and is asked again after reading on", async () => {
    answers["GET /api/palette/bootstrap"] = { recent_docs: [{ id: 31, title: "Just read", status: "published" }] };
    await arrive("/", { favorites: [FAV(1, "One")], recents: [{ id: 1, title: "One", draft: false }, { id: 2, title: "Two", draft: true }] });
    const list = () => [...box().querySelectorAll('nav[aria-label="Recently opened"] a')].map(nameOf);
    assert.deepEqual(list(), ["TwoDraft"]);
    assert.equal(calls.length, 0, "the server's answer is new enough");
    await act(async () => visit("/doc/31"));
    await act(async () => visit("/"));
    await settle();
    assert.deepEqual(list(), ["Just read"]);
  });

  test("the section you're in opens and closes it, like the handle; another section's button only shows its own", async () => {
    await arrive("/");
    const home = one('nav[aria-label="Main"] a', "Dashboard");
    assert.equal(home.getAttribute("aria-expanded"), "true");
    await click(home);
    assert.equal(out(), false);
    assert.match(document.cookie, /compass-nav=p0m0/);
    await click(home);
    assert.equal(out(), true);
    await click(one("button", /^My work/));
    assert.deepEqual(landmarks(), ["Favorites", "My work", "Manage"]);
    assert.equal(one("button", /^My work/).getAttribute("aria-expanded"), "true");
    assert.equal(home.getAttribute("aria-expanded"), "false");
    assert.match(document.cookie, /compass-nav=p1m0/);
    await click(one("button", /^My work/));
    assert.equal(out(), false, "put away again");
  });

  test("[ and Ctrl K open and close it", async () => {
    await arrive("/");
    await act(async () => toggleSidePanel());
    assert.equal(out(), false);
    await act(async () => toggleSidePanel());
    assert.equal(out(), true);
    await arrive("/admin/users");
    await act(async () => toggleSidePanel());
    assert.equal(out(), false, "nothing to open there");
    assert.match(document.cookie, /compass-nav=p1m0/);
  });

  test("closing it is remembered, for the server's next first paint; a section button isn't", async () => {
    await arrive("/");
    one("button", CLOSE).focus();
    await click(one("button", CLOSE));
    assert.equal(out(), false);
    assert.ok(panel(), "still drawn while it slides away");
    await slid();
    assert.equal(panel(), null);
    assert.match(document.cookie, /compass-nav=p0m0/);
    assert.equal(document.activeElement, one("button", OPEN), "the same button brings it back");

    await arrive("/", { cookie: "p0m0" });
    assert.equal(panel(), null, "drawn closed from the start");
    await click(one("button", "Spaces"));
    assert.deepEqual(landmarks(), ["Favorites", "Spaces"]);
    assert.match(document.cookie, /compass-nav=p0m0/, "only opened for now");
    await act(async () => visit("/links"));
    assert.equal(out(), false, "and gone on the next page");

    await click(one("button", OPEN));
    assert.match(document.cookie, /compass-nav=p1m0/);
    assert.deepEqual(landmarks()[0], "Favorites");
  });

  test("a sidebar folded away before this version stays folded", async () => {
    localStorage.setItem("compass_sidebar_collapsed", "1");
    await arrive("/");
    assert.equal(out(), false);
    assert.match(document.cookie, /compass-nav=p0m0/);
    assert.equal(localStorage.getItem("compass_sidebar_collapsed"), null);
  });

  test("Manage is folded, remembered when opened, and never hides the page you're on", async () => {
    await arrive("/my-drafts");
    assert.deepEqual(all("#nav-panel a", "Trash"), []);
    const fold = one("#nav-panel button", "Manage");
    assert.equal(fold.getAttribute("aria-expanded"), "false");
    await click(fold);
    assert.ok(one("#nav-panel a", "Trash"));
    assert.match(document.cookie, /compass-nav=p1m1/);
    await arrive("/trash", { cookie: "p1m0" });
    assert.equal(one("#nav-panel a", "Trash").getAttribute("aria-current"), "page");
  });
});

describe("a space's pages", () => {
  test("nothing is read until a space is open; then one level", async () => {
    await arrive("/spaces/hr", { cookie: "p1m0" });
    assert.deepEqual(calls.filter((c) => c.url.includes("/tree")).map((c) => c.url), ["/api/spaces/2/tree?"], "the space being read opens by itself");
    await click(one("#nav-panel button", "All spaces"));
    calls = [];
    await click(one("#nav-panel button", "Pages in Operations"));
    assert.deepEqual(calls.map((c) => c.url), ["/api/spaces/1/tree?"]);
    assert.ok(one("#nav-panel a", "Runbooks"));
    assert.ok(one("#nav-panel a", "See all in Operations"), "the rest is one click away");
  });

  test("a document opens its space, its parents and its own row", async () => {
    answers["GET /api/spaces/1/tree?parent=11"] = { pages: [{ id: 21, title: "Restore a backup", status: "published", children: false }], more: false };
    // The more particular address first: the stub answers with the first that fits.
    answers = Object.fromEntries(Object.entries(answers).reverse());
    await arrive("/doc/21", { extra: React.createElement(PlaceSetter, { spaceId: 1, docId: 21, title: "Restore a backup", status: "published", trail: [11] }) });
    const row = one("#nav-panel a", "Restore a backup");
    assert.equal(row.getAttribute("aria-current"), "page");
    assert.equal(one("#nav-panel button", "Pages under Runbooks").getAttribute("aria-expanded"), "true");
    assert.ok(calls.some((c) => c.url === "/api/spaces/1/tree?also=11"), "the top level is asked for its parent");
    const reads = calls.filter((c) => c.url.includes("/tree")).length;
    await settle();
    assert.equal(calls.filter((c) => c.url.includes("/tree")).length, reads, "and it doesn't keep asking");
  });

  test("a page this person can't come across is asked for once, not for ever", async () => {
    await arrive("/doc/99", { extra: React.createElement(PlaceSetter, { spaceId: 1, docId: 99, title: "Handbook only", status: "published", trail: [] }) });
    await settle();
    await settle();
    assert.ok(calls.filter((c) => c.url.includes("/tree")).length <= 2);
  });
});

describe("the space's own panel (1.37.0)", () => {
  const at = (docId: number, title: string, trail: number[] = [], stamp = "1") => React.createElement(PlaceSetter, { spaceId: 1, docId, title, status: "published", trail, stamp });
  const article = (html: string) => React.createElement("main", { id: "main" }, React.createElement("article", { className: "doc-read", dangerouslySetInnerHTML: { __html: html } }));
  const level = (...pages: [id: number, title: string, children?: boolean][]) => ({ pages: pages.map(([id, title, children = false]) => ({ id, title, status: "published", children })), more: false });
  const links = () => all("#nav-panel a", /./).map(nameOf);
  const reads = () => calls.filter((c) => c.url.includes("/tree")).map((c) => c.url);

  test("shows this space only; All spaces brings the list back without leaving the page, and the space brings its panel back", async () => {
    await arrive("/spaces/ops", { favorites: [FAV(1, "One")] });
    assert.deepEqual(landmarks(), ["Pages in Operations"]);
    assert.deepEqual(links(), ["📦Operations", "Runbooks", "Notes"]);
    assert.equal(one("#nav-panel a", /Operations/).getAttribute("aria-current"), "page");
    assert.match(panel()!.textContent!, /The rest are on this page\./, "no link to where you are");
    await click(one("button", "All spaces"));
    assert.deepEqual(landmarks(), ["Favorites", "Spaces"]);
    assert.equal(window.location.pathname, "/spaces/ops");
    assert.ok(document.activeElement === one('nav[aria-label="Spaces"] a', /Operations/), "the keyboard goes on from the space");
    await click(one('nav[aria-label="Spaces"] a', /Operations/));
    assert.deepEqual(landmarks(), ["Pages in Operations"]);
    assert.ok(document.activeElement === one("button", "All spaces"));
    await click(one("button", "All spaces"));
    await act(async () => visit("/spaces/hr"));
    assert.deepEqual(landmarks(), ["Pages in People"], "another page: that space's own again");
  });

  test("what the server sent is drawn at once, the open document marked and its way open, and nothing is asked for again", async () => {
    const start: PanelStart = {
      spaceId: 1,
      place: { spaceId: 1, docId: 21, title: "Restore a backup", status: "published", trail: [11] },
      levels: { "": level([11, "Runbooks", true], [12, "Notes"]), "11": level([21, "Restore a backup", true]), "21": level([22, "From tape"]) },
      sections: [],
    };
    await arrive("/doc/21", { start, extra: at(21, "Restore a backup", [11]) });
    assert.deepEqual(links(), ["📦Operations", "Runbooks", "Restore a backup", "From tape", "Notes"]);
    assert.equal(one("#nav-panel a", "Restore a backup").getAttribute("aria-current"), "page");
    assert.deepEqual(reads(), []);
  });

  test("the open document's top-level headings are under its row, without the title or a smaller one, and go to them", async () => {
    await arrive("/doc/12", { extra: React.createElement(React.Fragment, null, article("<h2>Before you start</h2><h3>Tools</h3><h2>Do it</h2>"), at(12, "Notes")) });
    const list = box().querySelector('#nav-panel ul[aria-label="Sections of Notes"]')!;
    assert.deepEqual([...list.querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href")]), [["Before you start", "#before-you-start"], ["Do it", "#do-it"]]);
    assert.equal(box().querySelector("article h2")!.id, "before-you-start", "the same ids the page's contents give");
    assert.equal(list.querySelectorAll('[aria-current="location"]').length, 1);
    await arrive("/doc/12", { extra: React.createElement(React.Fragment, null, article("<h2>Only one</h2>"), at(12, "Notes")) });
    assert.equal(box().querySelector('#nav-panel ul[aria-label^="Sections"]'), null, "one section is no list");
  });

  test("going on to another document keeps the panel and the branches that were open", async () => {
    answers = { "GET /api/spaces/1/tree?parent=11": level([21, "Restore a backup"]), ...answers };
    function Reader() {
      const path = React.useSyncExternalStore((f) => (window.addEventListener("moved", f), () => window.removeEventListener("moved", f)), () => window.location.pathname, () => window.location.pathname);
      return path === "/doc/21" ? at(21, "Restore a backup", [11]) : path === "/doc/12" ? at(12, "Notes") : null;
    }
    await arrive("/doc/21", { extra: React.createElement(Reader) });
    assert.ok(one("#nav-panel a", "Restore a backup"));
    // The address changes before the next page says where it is: nothing may fold meanwhile.
    await act(async () => visit("/doc/12"));
    assert.deepEqual(landmarks(), ["Pages in Operations"]);
    assert.ok(one("#nav-panel a", "Restore a backup"));
    await act(async () => void window.dispatchEvent(new (dom.window as any).Event("moved")));
    await settle();
    assert.equal(one("#nav-panel a", "Notes").getAttribute("aria-current"), "page");
    assert.ok(one("#nav-panel a", "Restore a backup"), "its branch is still open");
  });

  test("nested pages switched off: a flat list, and nothing to unfold", async () => {
    answers = { "GET /api/spaces/1/tree": level([11, "Runbooks"], [12, "Notes"]) };
    await arrive("/doc/12", { extra: at(12, "Notes") });
    assert.deepEqual(links(), ["📦Operations", "Runbooks", "Notes"]);
    assert.deepEqual(all("#nav-panel button", /^Pages under/), []);
  });
});

describe("where you are (1.29.5)", () => {
  const reading = (docId: number, trail: number[] = []) => React.createElement(PlaceSetter, { spaceId: 1, docId, title: "Notes", status: "draft", trail });

  test("branches opened by hand are open again after a reload, and shut ones aren't", async () => {
    answers = { "GET /api/spaces/1/tree?parent=11": { pages: [{ id: 21, title: "Restore a backup", status: "published", children: false }], more: false }, ...answers };
    await arrive("/spaces/hr", { cookie: "p1m0" });
    await click(one("#nav-panel button", "All spaces"));
    await click(one("#nav-panel button", "Pages in Operations"));
    await click(one("#nav-panel button", "Pages under Runbooks"));
    assert.match(document.cookie, /compass-tree=s1p11/);
    await arrive("/spaces/hr", { cookie: "p1m0", tree: "s1p11" });
    await click(one("#nav-panel button", "All spaces"));
    assert.equal(one("#nav-panel button", "Pages in Operations").getAttribute("aria-expanded"), "true");
    assert.equal(one("#nav-panel button", "Pages under Runbooks").getAttribute("aria-expanded"), "true");
    await click(one("#nav-panel button", "Pages in Operations"));
    assert.match(document.cookie, /compass-tree=sp11/);
  });

  test("in the list, the space of the document being read says so; folded away, it is the one that's lit", async () => {
    await arrive("/doc/12", { extra: reading(12) });
    await click(one("#nav-panel button", "All spaces"));
    const space = () => one("#nav-panel a", /Operations/);
    assert.equal(space().getAttribute("aria-current"), "true");
    assert.equal(one("#nav-panel a", "Notes").getAttribute("aria-current"), "page");
    assert.doesNotMatch(space().parentElement!.className, /bg-compass-50/);
    await click(one("#nav-panel button", "Pages in Operations"));
    assert.match(space().parentElement!.className, /bg-compass-50/);
    assert.equal(document.cookie.includes("compass-tree=s1"), false, "where you are isn't something to remember");
  });

  test("New document starts in the space on screen", async () => {
    await arrive("/spaces/ops");
    assert.equal(one(".nav-rail a", "New document").getAttribute("href"), "/doc/new?space=ops");
    await arrive("/doc/12", { extra: reading(12) });
    assert.equal(one(".nav-rail a", "New document").getAttribute("href"), "/doc/new?space=ops");
    await arrive("/links");
    assert.equal(one(".nav-rail a", "New document").getAttribute("href"), "/doc/new");
  });
});

describe("on a phone", () => {
  test("the menu in the bar brings in the rail and its panel, one drawer that Escape or a link closes", async () => {
    phone = true;
    await arrive("/");
    const aside = box().querySelector("aside")!;
    assert.equal(out(), false, "drawn for wider screens only (globals.css .nav-slide)");
    assert.equal(aside.getAttribute("role"), null);
    assert.equal(aside.hasAttribute("data-drawer"), false, "off screen until then (globals.css .nav-side)");
    await click(one("button", MENU));
    assert.equal(aside.getAttribute("role"), "dialog");
    assert.ok(aside.hasAttribute("data-drawer"));
    assert.equal(nameOf(document.activeElement!), "Dashboard", "the keyboard goes in, to the section they are in");
    assert.equal(aside.getAttribute("aria-label"), "Main navigation");
    assert.equal(out(), true);
    assert.equal(document.cookie.includes("compass-nav"), false, "a drawer isn't a choice to remember");
    await act(async () => void document.dispatchEvent(new (dom.window as any).KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    await settle();
    assert.equal(aside.getAttribute("role"), null);
    await click(one("button", MENU));
    await click(one("button", "Spaces"));
    assert.deepEqual(landmarks(), ["Favorites", "Spaces"]);
    await act(async () => visit("/spaces/ops"));
    assert.equal(aside.getAttribute("role"), null, "arriving somewhere closes it");
  });

  test("the way out of the panel is the handle, and a section without one has no handle", async () => {
    phone = true;
    await arrive("/");
    await click(one("button", MENU));
    await click(one("button", CLOSE));
    assert.equal(out(), false);
    await act(async () => visit("/search"));
    assert.ok(box().querySelector(".nav-handle")!.hasAttribute("data-none"));
  });
});

describe("what the page can ask the sidebar", () => {
  test("which panel is out, and whether something waits in it", async () => {
    await arrive("/spaces/ops");
    const aside = box().querySelector("aside")!;
    assert.equal(aside.getAttribute("data-panel"), "spaces");
    await click(one("button", CLOSE));
    assert.equal(aside.hasAttribute("data-panel"), false);
    assert.ok(aside.hasAttribute("data-waiting"), "the dot on a phone's menu button");
  });
});

describe("the bar's buttons", () => {
  test("the four Essentials, New, the bell and the picture, in this order after Search; New only for who may write", async () => {
    const bar = () => [...box().querySelectorAll("[data-app-bar] :is(a, button)")].map(nameOf);
    await arrive("/");
    assert.deepEqual(bar(), [MENU, "Acme", "Search", "Directory", "Links", "News", "Status", "New document", "Notifications", "Sam, account menu"]);
    assert.equal(box().querySelectorAll('aside :is(a, button):is([aria-label="New document"], [aria-label^="Notifications"], [aria-label$="account menu"])').length, 0, "and nowhere else");
    await arrive("/", { canWrite: false });
    assert.deepEqual(bar(), [MENU, "Acme", "Search", "Directory", "Links", "News", "Status", "Notifications", "Sam, account menu"]);
  });

  test("New starts in the space you are in", async () => {
    await arrive("/spaces/ops");
    assert.equal(one("[data-app-bar] a", "New document").getAttribute("href"), "/doc/new?space=ops");
  });

  test("something unread is a dot; the number is in its name and in the list", async () => {
    await arrive("/", { unread: 3 });
    const bell = one("button", "Notifications, 3 unread");
    assert.equal(bell.textContent, "", "no number on it");
    assert.ok(bell.querySelector(".nav-dot"));
    await click(bell);
    assert.match(box().querySelector('[role="dialog"][aria-label="Notifications"]')!.textContent!, /^Notifications · 3 unread/);
    await arrive("/");
    assert.equal(one("button", "Notifications").querySelector(".nav-dot"), null);
  });

  test("the picture opens one menu: account, What's new, the theme, Sign out", async () => {
    await arrive("/");
    assert.deepEqual(all("button", "Sign out"), []);
    await click(one("button", "Sam, account menu"));
    const menu = box().querySelector('[role="menu"]')!;
    assert.match(menu.textContent!, /^SamAdmin/);
    assert.deepEqual([...menu.querySelectorAll('[role="menuitem"]')].map(nameOf), ["Your account", "What's new", "Theme: Auto. Change to Light", "Sign out"]);
    await click(one('[role="menuitem"]', /^Theme/));
    assert.ok(one('[role="menuitem"]', "Theme: Light. Change to Dark"), "it stays open and says what is on now");
    assert.deepEqual(calls.filter((c) => c.method === "PATCH").map((c) => c.url), ["/api/account/preferences"]);
  });
});

describe("favorites in the panel", () => {
  test("with none, how to get one", async () => {
    await arrive("/");
    assert.match(panel()!.textContent!, /Star a page, a space or a person to keep it here/);
  });

  test("removing one keeps the keyboard in the list and sends the right call", async () => {
    answers["DELETE /api/favorites"] = { position: 2 };
    await arrive("/", { favorites: [FAV(1, "One"), FAV(2, "Two"), FAV(3, "Three")] });
    await click(one("#nav-panel button", "Remove Two from favorites"));
    assert.deepEqual(calls.filter((c) => c.method === "DELETE").map((c) => c.url), ["/api/favorites?kind=doc&id=2"]);
    assert.deepEqual(all('nav[aria-label="Favorites"] a', /One|Two|Three/).map((a) => a.getAttribute("href")), ["/doc/1", "/doc/3"]);
    assert.equal((document.activeElement as HTMLAnchorElement).getAttribute("href"), "/doc/3");
  });
});
