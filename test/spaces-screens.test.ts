// A space's page, its tree and the Trash in the browser (1.29.5): what the
// server drew, filters and their addresses, what the bulk bar acts on, moving
// a page from the menu and by dragging, and the front page's parts.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/spaces-screens.test.ts

import { dom } from "./support/dom";
import { Address, address, visit } from "./support/next-address";
import { afterEach, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { DialogHost } from "../src/components/Dialog";
import { SpaceScreen } from "../src/components/space/SpaceScreen";
import { ToastHost } from "../src/components/Toasts";
import { TrashClient } from "../src/components/TrashClient";
import { newDocumentHref } from "../src/components/nav/new-document";
import { readTreeOpen, treeCookie, turnBranch } from "../src/lib/nav-tree";
import { applyMove, comparePages, dropAt, pageTree, stepBy } from "../src/lib/page-order";

const g = globalThis as unknown as Record<string, unknown>;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.self = globalThis;
for (const k of ["localStorage", "sessionStorage"]) Object.defineProperty(globalThis, k, { value: (dom.window as never)[k], configurable: true });
Object.defineProperty(globalThis, "location", { value: dom.window.location, configurable: true });
g.PointerEvent = (dom.window as never as Record<string, unknown>).PointerEvent ?? dom.window.MouseEvent;

type Call = { method: string; url: string; body: any };
let calls: Call[] = [];
let answer: (c: Call) => { status?: number; body: unknown } = () => ({ body: {} });
g.fetch = async (url: string, init?: RequestInit) => {
  const c = { method: init?.method ?? "GET", url, body: init?.body ? JSON.parse(String(init.body)) : undefined };
  calls.push(c);
  const a = answer(c);
  return new Response(JSON.stringify(a.body), { status: a.status ?? 200 });
};
let refreshed = 0;
const router = { push() {}, replace: (href: string) => visit(href), refresh: () => void refreshed++, prefetch() {}, back() {}, forward() {} };

let root: Root | null = null;
const box = () => document.body.firstElementChild as HTMLElement;
const settle = (ms = 20) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
async function arrive(url: string, el: React.ReactNode) {
  await leave();
  act(() => visit(url));
  const page = React.createElement(
    AppRouterContext.Provider,
    { value: router as never },
    React.createElement(Address, null, el, React.createElement(DialogHost), React.createElement(ToastHost))
  );
  document.body.innerHTML = `<div>${renderToString(page)}</div>`;
  const mismatches: unknown[] = [];
  act(() => void (root = hydrateRoot(box(), page, { onRecoverableError: (e) => mismatches.push(e) })));
  await settle();
  assert.deepEqual(mismatches, [], "hydrates as the server drew it");
}
async function leave() {
  if (root) act(() => root!.unmount());
  root = null;
  document.body.replaceChildren();
}
const nameOf = (el: Element) => (el.getAttribute("aria-label") ?? el.textContent ?? "").replace(/\s+/g, " ").trim();
const find = (sel: string, name: string | RegExp) => [...document.querySelectorAll<HTMLElement>(sel)].find((e) => (typeof name === "string" ? nameOf(e) === name : name.test(nameOf(e))));
const one = (sel: string, name: string | RegExp) => {
  const el = find(sel, name);
  assert.ok(el, `no ${sel} "${name}" among: ${[...document.querySelectorAll(sel)].map(nameOf).join(" | ")}`);
  return el;
};
const click = async (el: HTMLElement) => {
  await act(async () => el.click());
  await settle();
};
const button = (name: string | RegExp) => click(one("button", name));
const links = (sel = 'section[aria-label="Documents"] a') => [...document.querySelectorAll(sel)].map((a) => a.querySelector("span")?.textContent ?? a.textContent);
const toasts = () => document.querySelector('[role="status"], [aria-label*="otification"]')?.parentElement?.textContent ?? document.body.textContent ?? "";

beforeEach(() => {
  calls = [];
  refreshed = 0;
  answer = () => ({ body: {} });
  localStorage.clear();
});
afterEach(leave);

const doc = (id: number, title: string, extra: Record<string, unknown> = {}) => ({
  id, title, parent_id: null, position: 0, category_id: null, status: "published", type: "sop", tags: [], author: "Ana", summary: "", updated_at: "2026-12-01T00:00:00Z", review_due_at: null, ...extra,
});
const DOCS = [
  doc(1, "Apple"),
  doc(2, "Banana", { status: "draft", author: "sam" }),
  doc(3, "Cherry", { type: "policy", author: "Sam Smith" }),
  doc(4, "Date", { type: "policy", review_due_at: "2026-01-01T00:00:00Z" }),
];
const FRONT = { pins: [], popular: [], changed: [], people: [], contacts: "auto", canManage: false, canStyle: false };
const space = ({ bulk = false, canMove = false, canPublish = false, moveTargets = [], ...props }: Record<string, unknown> = {}) =>
  React.createElement(SpaceScreen as never, {
    space: { id: 5, slug: "x", name: "Ops", description: "How we work", icon: "📦", color: "#2e75bd" },
    docs: DOCS,
    categories: [],
    defaultView: "table",
    nestedPages: true,
    me: ["Sam Smith", "sam"],
    front: FRONT,
    style: "blue",
    rights: { bulk, canMove, canPublish, moveTargets },
    ...props,
  } as never);
const chips = () => [...document.querySelectorAll('[aria-label="Filter documents"] button')].map((b) => `${nameOf(b)}${b.getAttribute("aria-pressed") === "true" ? "*" : ""}`);

describe("filters", () => {
  test("say what they would leave, live in the address, and go for every layout", async () => {
    await arrive("/spaces/x", space());
    assert.deepEqual(chips(), ["All 4*", "Drafts 1", "Mine 2", "Review overdue 1", "SOPs 2", "Policies 2"]);
    await button("Mine 2");
    assert.equal(address(), "/spaces/x?show=mine");
    assert.deepEqual(links(), ["Banana", "Cherry"]);
    assert.deepEqual(chips(), ["All 4", "Drafts 1", "Mine 2*", "Review overdue 1", "SOPs 1", "Policies 1"], "types count within Mine");
    await button("Policies 1");
    assert.equal(address(), "/spaces/x?show=mine&type=policy");
    assert.deepEqual(links(), ["Cherry"]);
    for (const view of ["cards", "tree", "board", "timeline", "tags"]) {
      await arrive(`/spaces/x?show=mine&type=policy&view=${view}`, space());
      const said = document.querySelector('section[aria-label="Documents"]')!.textContent!;
      assert.ok(said.includes("Cherry") && !said.includes("Apple") && !said.includes("Banana"), `${view}: ${said}`);
    }
    await button("Mine 1");
    assert.equal(address(), "/spaces/x?type=policy&view=tags", "pressed again: off");
    await button("All 4");
    assert.equal(address(), "/spaces/x?view=tags");
  });

  test("an address that leaves nothing says so, with a way back; a word nobody knows filters nothing", async () => {
    await arrive("/spaces/x?show=drafts&type=policy", space());
    assert.match(document.body.textContent!, /No documents match this filter/);
    await button("Show all documents");
    assert.equal(links().length, 4);
    await arrive("/spaces/x?show=nope&type=nope", space());
    assert.equal(links().length, 4);
  });

  test("nothing to choose between: no chips", async () => {
    await arrive("/spaces/x", space({ docs: [doc(1, "Apple")], me: [] }));
    assert.deepEqual(chips(), []);
  });
});

describe("the front page", () => {
  const MANY = [...DOCS, ...[5, 6, 7, 8, 9].map((i) => doc(i, `Page ${i}`, { summary: `About ${i}` })), doc(10, "Under page 5", { parent_id: 5 }), doc(11, "Deeper", { parent_id: 10 })];
  const front = { ...FRONT, popular: [3, 1], changed: [4], people: [{ kind: "person", id: 9, name: "Aisha Rahman", title: "Head of People", href: "/directory/9", photo: "" }] };
  const page = (props = {}) => space({ defaultView: "front", docs: MANY, front, ...props });
  const heads = (sel = "h1, h2, h3") => [...document.querySelectorAll(sel)].map((h) => h.textContent);
  const inside = (label: string) => document.querySelector<HTMLElement>(`[aria-label="${label}"]`);
  const STYLES = ["blue", "open", "soft", "halves"];

  test("the same things in all four styles; only where they are differs", async () => {
    for (const style of STYLES) {
      await arrive("/spaces/x", page({ style, canCreate: true }));
      assert.deepEqual(heads(), ["Ops", "Most read", "Everything in this space", "Page 5", "More", "Changed this month", "Who to ask"], style);
      const text = document.body.textContent!;
      assert.match(text, /How we work/);
      assert.ok(one("button", "Favorite") && one("button", "Subscribe") && one("button", "View: Front page") && one("a", "New in Ops"), style);
      assert.equal(document.querySelectorAll('input[aria-label="Search documents in Ops"]').length, 1);
      assert.deepEqual(links('[aria-label="Most read"] a'), ["Cherry", "Apple"]);
      assert.equal(find("button", /^Pin /), undefined, "a reader has nothing to manage");
    }
  });

  test("with pins they start the page, in every style, however many there are; with none and too little read, nothing is there", async () => {
    for (const style of STYLES) {
      await arrive("/spaces/x", page({ style, front: { ...FRONT, pins: [6, 5, 7, 8, 9] } }));
      assert.deepEqual(links('[aria-label="Start here"] a'), ["Page 6", "Page 5", "Page 7", "Page 8", "Page 9"]);
      assert.match(inside("Start here")!.textContent!, /About 6/);
      await arrive("/spaces/x", page({ style, front: FRONT }));
      assert.equal(inside("Start here") ?? inside("Most read"), null);
      assert.equal(find("button", "Choose them"), undefined);
      await arrive("/spaces/x", page({ style, front: { ...FRONT, canManage: true } }));
      await button("Choose them");
      assert.match(document.querySelector('[role="dialog"]')!.textContent!, /Pin a document/, "one click from the page to choosing");
    }
  });

  test("an empty space says so, and a small one shows what its few documents are about", async () => {
    for (const style of STYLES) {
      await arrive("/spaces/x", page({ style, docs: [], front: { ...FRONT, canManage: true }, canCreate: true }));
      assert.match(document.body.textContent!, /No documents in this space yet/);
      assert.equal(find("button", /^View:/), undefined, "nothing to lay out");
      assert.equal(find("button", "Choose them"), undefined);
      await arrive("/spaces/x", page({ style, docs: [doc(1, "Apple", { summary: "All about apples" })], front: FRONT }));
      assert.match(inside("Everything in this space")!.textContent!, /AppleAll about apples/);
    }
  });

  test("everything in the space: pages under their document, the rest under More, and by category where there are any", async () => {
    await arrive("/spaces/x", page({ front: FRONT }));
    assert.deepEqual(links('[aria-label="Everything in this space"] a').slice(0, 3), ["Page 5", "Under page 5", "Deeper"]);
    const filed = MANY.map((d) => (d.id === 5 || d.id === 1 ? { ...d, category_id: 8 } : d));
    await arrive("/spaces/x", page({ front: FRONT, docs: filed, categories: [{ id: 8, name: "Guides" }, { id: 9, name: "Unused" }] }));
    assert.deepEqual(heads('[aria-label="Everything in this space"] :is(h3, h4)'), ["Guides", "Page 5", "More", "General"]);
    await button("Policies 2");
    assert.deepEqual(links('[aria-label="Everything in this space"] a'), ["Cherry", "Date"], "a filter keeps the page and narrows the index");
    assert.equal(address(), "/spaces/x?type=policy");
  });

  test("searching takes the place of everything under the top", async () => {
    answer = () => ({ body: { total: 0, hits: [] } });
    await arrive("/spaces/x?q=zebra", page());
    await settle(300);
    assert.deepEqual(heads("h1, h2").slice(0, 1), ["Ops"]);
    assert.match(document.body.textContent!, /Nothing in Ops matches/);
    assert.equal(inside("Everything in this space"), null);
  });

  test("one click pins what is read most; a pinned one has its menu, and unpinning offers Undo with its place", async () => {
    await arrive("/spaces/x", page({ front: { ...front, canManage: true } }));
    await button("Pin Cherry");
    assert.deepEqual(calls.map((c) => [c.url, c.body]), [["/api/spaces/5/front", { action: "pin", document_id: 3 }]]);
    assert.equal(refreshed, 1);

    await arrive("/spaces/x", page({ style: "halves", front: { ...front, popular: [], pins: [1, 3], canManage: true } }));
    calls = [];
    answer = (c) => ({ body: c.body.action === "unpin" ? { ok: true, position: 7 } : { ok: true } });
    await button("More actions for Apple");
    assert.equal((one('[role="menuitem"]', "Move earlier") as HTMLButtonElement).disabled, true);
    await click(one('[role="menuitem"]', "Unpin"));
    await button("Undo");
    assert.deepEqual(calls.map((c) => c.body), [{ action: "unpin", document_id: 1 }, { action: "pin", document_id: 1, position: 7 }]);
  });

  test("its style is changed from its own menu, by who may change the space's settings", async () => {
    await arrive("/spaces/x", page({ front: { ...front, canManage: true } }));
    await button("More actions for Ops");
    assert.equal(find('[role="menuitem"]', "Front page style…"), undefined);
    await arrive("/spaces/x", page({ style: "soft", front: { ...front, canManage: true, canStyle: true } }));
    await button("More actions for Ops");
    await click(one('[role="menuitem"]', "Front page style…"));
    const radios = [...document.querySelectorAll<HTMLInputElement>('[role="dialog"] [role="radiogroup"] input')];
    assert.deepEqual(radios.map((r) => [r.labels![0].textContent, r.checked]), [["Blue card", false], ["Open and white", false], ["Soft blue band", true], ["Two halves", false]]);
    await click(radios[3]);
    await click(one('[role="dialog"] button', "Save"));
    assert.deepEqual(calls.at(-1), { method: "PATCH", url: "/api/admin/spaces/5", body: { front_style: "halves" } });
    assert.equal(refreshed, 1, "and shows at once");
    assert.equal(document.querySelector('[role="dialog"]'), null);
  });
});

describe("changing several", () => {
  const props = { bulk: true, canPublish: true, categories: [{ id: 8, name: "Guides" }], moveTargets: [{ id: 5, name: "Here" }, { id: 6, name: "There" }] };
  test("the bar acts on the checked rows on screen, never on one a filter hides", async () => {
    await arrive("/spaces/x", space(props));
    await click(one("input", "Select Apple"));
    await click(one("input", "Select Banana"));
    assert.match(one('[role="region"]', "Selected documents").textContent!, /^2 selected/);
    await button("Drafts 1");
    assert.match(one('[role="region"]', "Selected documents").textContent!, /^1 selected/);
    answer = () => ({ body: { updated: 1, skipped: [], undo: "tok" } });
    await button("Move to Trash");
    assert.deepEqual(calls[0].body, { ids: [2], action: "trash" });
    assert.match(document.body.textContent!, /Moved 1 document to the Trash\./);
    answer = () => ({ body: { restored: 1, skipped: [] } });
    await button("Undo");
    assert.deepEqual(calls[1].body, { action: "undo", token: "tok" });
  });

  test("category and review ask for a value first", async () => {
    await arrive("/spaces/x", space(props));
    await click(one("input", "Select all"));
    const choose = async (name: string, value: string) => {
      await button(name);
      const select = document.querySelector<HTMLSelectElement>('[role="dialog"] select')!;
      await act(async () => {
        select.value = value;
        select.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
      });
      await click(one('[role="dialog"] button', "Change"));
    };
    await choose("Category…", "8");
    assert.deepEqual(calls[0].body, { ids: [1, 2, 3, 4], action: "category", category_id: 8 });
    await click(one("input", "Select Apple"));
    await choose("Review…", "none");
    assert.deepEqual(calls[1].body, { ids: [1], action: "review", interval_days: null });
  });
});

describe("the tree", () => {
  const PAGES = [doc(1, "Apple"), doc(2, "Banana"), doc(3, "Cherry"), doc(4, "Core", { parent_id: 1 })];
  const tree = (props = {}) => space({ docs: PAGES, defaultView: "tree", canMove: true, ...props });
  const rows = () => links('ul[aria-label="Pages"] a');

  test("Move down from the menu: at once on screen, asked of the server, and the focus stays on the page moved", async () => {
    await arrive("/spaces/x?view=tree", tree());
    assert.deepEqual(rows(), ["Apple", "Core", "Banana", "Cherry"]);
    answer = () => ({ body: { ok: true, moved: true, undo: "tok" } });
    await button("Move Apple");
    assert.equal((one('[role="menuitem"]', "Move up") as HTMLButtonElement).disabled, true, "already first");
    assert.equal(find('[role="menuitem"]', "Move to the top level"), undefined);
    await click(one('[role="menuitem"]', "Move down"));
    assert.deepEqual(calls[0], { method: "POST", url: "/api/documents/1/move", body: { parent_id: null, after: 2 } });
    assert.deepEqual(rows(), ["Banana", "Apple", "Core", "Cherry"]);
    assert.equal(nameOf(document.activeElement!), "Move Apple");
    await button("Undo");
    assert.deepEqual(calls[1].body, { undo: "tok" });
  });

  test("refused: everything is back where it was, with the server's reason", async () => {
    await arrive("/spaces/x?view=tree", tree());
    answer = () => ({ status: 409, body: { error: "The pages have changed." } });
    await button("Move Cherry");
    await click(one('[role="menuitem"]', "Move up"));
    assert.deepEqual(rows(), ["Apple", "Core", "Banana", "Cherry"]);
    assert.match(document.body.textContent!, /The pages have changed\./);
  });

  test("dragging says where it goes: before, after or under, and nowhere it can't", async () => {
    await arrive("/spaces/x?view=tree", tree());
    answer = () => ({ body: { ok: true, moved: true } });
    const row = (title: string) => one("button", `Move ${title}`).closest<HTMLElement>("div")!;
    const drag = async (type: string, el: HTMLElement, y = 0) => {
      el.getBoundingClientRect = () => ({ top: 0, height: 100 }) as DOMRect;
      const e = new dom.window.Event(type, { bubbles: true, cancelable: true });
      Object.assign(e, { clientY: y, dataTransfer: { setData() {}, effectAllowed: "", dropEffect: "" } });
      await act(async () => void el.dispatchEvent(e));
      return e.defaultPrevented;
    };
    await drag("dragstart", row("Cherry"));
    assert.equal(await drag("dragover", row("Cherry"), 50), false, "not on itself");
    assert.equal(await drag("dragover", row("Banana"), 50), true);
    await drag("drop", row("Banana"));
    await settle();
    assert.deepEqual(calls.at(-1)!.body, { parent_id: 2 });
    await drag("dragstart", row("Banana"));
    await drag("dragover", row("Apple"), 95);
    await drag("drop", row("Apple"));
    await settle();
    assert.deepEqual(calls.at(-1)!.body, { parent_id: 1, before: 4 }, "right below an open page is above its first sub-page");
    await drag("dragstart", row("Apple"));
    assert.equal(await drag("dragover", row("Core"), 50), false, "never under its own sub-page");
  });

  test("no grips for a reader, or while a filter hides pages", async () => {
    await arrive("/spaces/x?view=tree", tree({ canMove: false }));
    assert.equal(find("button", "Move Apple"), undefined);
    await arrive("/spaces/x?view=tree&type=sop", tree());
    assert.equal(find("button", "Move Apple"), undefined);
  });
});

describe("where pages go, without a browser", () => {
  const p = (id: number, title: string, parent_id: number | null = null, position = 0) => ({ id, title, parent_id, position });
  test("placed pages first, then the rest by title", () => {
    const got = [p(1, "b"), p(2, "a"), p(3, "z", null, 1), p(4, "y", null, 2)].sort(comparePages).map((x) => x.id);
    assert.deepEqual(got, [3, 4, 2, 1]);
  });
  test("no deeper than three, not beside a page whose parent isn't listed", () => {
    const pages = [p(1, "a"), p(2, "b", 1), p(3, "c", 2), p(4, "d"), p(5, "e", 4), p(6, "lost", 99)];
    const t = pageTree(pages);
    const at = (id: number) => pages.find((x) => x.id === id)!;
    assert.deepEqual(t.roots.map((r) => r.id), [1, 4, 6], "one whose parent isn't listed comes last");
    assert.equal(dropAt(t, at(4), at(2), "under"), null, "with its own sub-page that is four");
    assert.deepEqual(dropAt(t, at(5), at(2), "under"), { parent_id: 2 });
    assert.equal(dropAt(t, at(5), at(6), "before"), null);
    assert.deepEqual(stepBy(t, at(1), 1), { parent_id: null, after: 4 });
    assert.equal(stepBy(t, at(4), 1), null);
    assert.equal(stepBy(t, at(6), -1), null);
    assert.deepEqual(applyMove(pages, 5, { parent_id: null, before: 1 }).filter((x) => x.parent_id === null).sort(comparePages).map((x) => x.id), [5, 1, 4]);
  });
});

test("arriving with a search shows the results, not the list first; a failed one says so and keeps the list", async () => {
  const el = space();
  answer = () => ({ body: { total: 1, hits: [{ id: 3, title: "Cherry", type: "sop", status: "published", snippet: "", space_name: "Ops", space_icon: "📦", updated_at: "2026-12-01T10:00:00Z" }] } });
  await arrive("/spaces/x?q=che", el);
  assert.match(document.body.textContent!, /Searching…/);
  assert.doesNotMatch(document.body.textContent!, /Banana/);
  await settle(300);
  assert.match(document.body.textContent!, /1 result in Ops/);
  answer = () => ({ status: 500, body: {} });
  await arrive("/spaces/x?q=che", el);
  await settle(300);
  assert.match(document.body.textContent!, /Couldn’t search Ops[\s\S]*Banana/);
  answer = () => ({ body: { hits: [] } });
  await button("Try again");
  await settle(300);
  assert.match(document.body.textContent!, /Nothing in Ops matches/);
});

test("a search says how many there are in all, and the rest come with Show more", async () => {
  const hit = (id: number) => ({ id, title: `Found ${id}`, type: "sop", status: "published", snippet: "", space_name: "Ops", space_icon: "📦", updated_at: "2026-12-01T10:00:00Z" });
  answer = (c) => ({ body: { total: 60, hits: Array.from({ length: Number(new URL(c.url, "http://x").searchParams.get("limit")) }, (_, i) => hit(i + 1)).slice(0, 60) } });
  await arrive("/spaces/x?q=found", space());
  await settle(300);
  assert.match(document.body.textContent!, /Showing 25 of 60 results in Ops/);
  await button("Show more");
  await settle(50);
  assert.match(document.body.textContent!, /60 results in Ops/);
  assert.equal(document.querySelectorAll("ul li a").length, 60);
  assert.equal(find("button", "Show more"), undefined);
  assert.match(window.location.search, /found=75/, "Back finds them all again");
});

describe("a large space", () => {
  const row = (id: number, extra = {}) => ({ id, title: `Doc ${id}`, type: "sop", status: "published", author: "Ada", summary: "", tags: [], category_id: null, parent_id: null, position: id, updated_at: "2026-12-01T10:00:00Z", review_due_at: null, ...extra });
  const pages = (from: number, to: number, next: number | null) => ({ docs: Array.from({ length: to - from + 1 }, (_, i) => row(from + i)), rows: to - from + 1, next, handbooks: {} });
  const census = [{ type: "sop", draft: false, overdue: false, mine: false, n: 250 }, { type: "policy", draft: true, overdue: false, mine: true, n: 7 }];
  const views = (first: unknown, extra = {}) => space({ docs: [], large: { census, first }, ...extra });
  const rows = () => document.querySelectorAll("#x, tbody tr").length;

  test("starts with what the server sent, counts the whole, and goes on with Show more", async () => {
    answer = (c) => {
      const sp = new URL(c.url, "http://x").searchParams;
      return { body: sp.get("show") ? { docs: [row(900, { title: "My draft", status: "draft" })], rows: 1, next: null, handbooks: {} } : pages(Number(sp.get("offset")) + 1, Number(sp.get("offset")) + 100, 200) };
    };
    await arrive("/spaces/x", views({ "list=table": pages(1, 100, 100) }));
    assert.equal(calls.length, 0, "nothing is asked for that is here already");
    assert.match(document.body.textContent!, /All 257/);
    assert.match(document.body.textContent!, /Showing 100 of 257/);
    await button("Show more");
    await settle();
    assert.equal(calls.at(-1)!.url, "/api/spaces/5/documents?list=table&offset=100&limit=100");
    assert.equal(rows(), 200);
    assert.match(window.location.search, /rows=200/);
    // A filter is the database's answer, not what of the loaded rows is left.
    await button(/^Mine/);
    await settle();
    assert.match(calls.at(-1)!.url, /list=table&show=mine&offset=0/);
    assert.match(document.body.textContent!, /My draft/);
    assert.equal(rows(), 1);
  });

  test("more that doesn't come says so, and can be asked for again", async () => {
    answer = () => ({ status: 500, body: {} });
    await arrive("/spaces/x", views({ "list=table": pages(1, 100, 100) }));
    await button("Show more");
    await settle();
    assert.match(document.body.textContent!, /Couldn’t load more\./);
    assert.equal(rows(), 100, "what is here stays");
    answer = () => ({ body: pages(101, 200, null) });
    await button("Try again");
    await settle();
    assert.equal(rows(), 200);
    assert.equal(find("button", "Show more"), undefined);
  });

  test("the tree knows every page and draws a hundred; a branch opens by hand", async () => {
    const docs = [...Array.from({ length: 150 }, (_, i) => row(i + 1)), row(500, { title: "Under one", parent_id: 1 })];
    await arrive("/spaces/x?view=tree", views({ "list=index": { docs, rows: docs.length, next: null, handbooks: {} } }));
    const drawn = () => document.querySelectorAll('section[aria-label="Documents"] li').length;
    assert.equal(drawn(), 100);
    assert.doesNotMatch(document.body.textContent!, /Under one/);
    await button("Expand Doc 1");
    assert.match(document.body.textContent!, /Under one/);
    assert.match(window.location.search, /open=1/);
    await button("Show more");
    assert.equal(drawn(), 151);
  });
});

describe("the Trash", () => {
  const row = (id: number, title: string, extra = {}) => ({
    id, title, type: "sop", status: "published", space_name: "Ops", space_icon: "📦", deleted_at: "2026-12-20T10:00:00Z", deleted_by: "Ana", ack_count: 0, ack_retired_at: null, can_preview: true, can_restore: true, ...extra,
  });
  const trash = (docs: unknown[], extra = {}) =>
    React.createElement(TrashClient as never, { docs, total: docs.length, page: 0, pageSize: 50, query: "", canPurge: true, settings: { timezone: "UTC", date_format: "medium" }, retentionDays: 30, ...extra } as never);

  test("who deleted it, and a preview to restore from", async () => {
    answer = (c) => ({ body: c.method === "GET" ? { doc: { content: "The **old** text" } } : { ok: true } });
    await arrive("/trash", trash([row(1, "Apple"), row(2, "Secret", { can_preview: false, can_restore: false, deleted_by: "" })]));
    assert.match(document.querySelector("tbody tr")!.textContent!, /by Ana/);
    assert.equal(find("button", "Secret"), undefined, "a name, not a button");
    await button("Apple");
    await settle();
    const dialog = document.querySelector('[role="dialog"]')!;
    assert.match(dialog.textContent!, /deleted by Ana[\s\S]*The old text/);
    await click(one('[role="dialog"] button', "Restore"));
    assert.deepEqual(calls.at(-1), { method: "POST", url: "/api/trash/1", body: undefined });
    assert.equal(document.querySelector('[role="dialog"]'), null);
  });

  test("the page, then everything the filter matches; more than 200 go in turns", async () => {
    const many = Array.from({ length: 450 }, (_, i) => ({ id: i + 1, restorable: i !== 0, confirmed: i === 3 }));
    answer = (c) => ({ body: c.method === "GET" ? { docs: many } : { done: c.body.ids.length, skipped: 0 } });
    await arrive("/trash?q=run", trash([row(1, "Apple", { can_restore: false }), row(2, "Banana")], { total: 450, query: "run" }));
    assert.equal(find("button", "Select all 450"), undefined);
    await click(one("input", "Select all documents on this page"));
    await button("Select all 450");
    assert.equal(calls[0].url, "/api/trash?q=run");
    await button("Restore 449");
    assert.deepEqual(calls.slice(1).map((c) => [c.body.action, c.body.ids.length]), [["restore", 200], ["restore", 200], ["restore", 49]]);
    assert.match(toasts(), /Restored 449 documents\./);
  });

  test("deleting several for good asks for the word, and says what is kept", async () => {
    answer = (c) => ({ body: { done: c.body.ids.length, skipped: 0 } });
    await arrive("/trash", trash([row(1, "Apple", { ack_count: 4 }), row(2, "Banana")]));
    await click(one("input", "Select all documents on this page"));
    await button("Delete permanently…");
    const dialog = document.querySelector('[role="dialog"]')!;
    assert.match(dialog.textContent!, /1 of them has read confirmations[\s\S]*cannot be undone/);
    const go = one('[role="dialog"] button', "Delete permanently") as HTMLButtonElement;
    assert.equal(go.disabled, true);
    assert.equal(calls.length, 0);
    await arrive("/trash", trash([row(1, "Apple")], { canPurge: false }));
    assert.equal(find("button", /^Delete permanently/), undefined);
  });
});

test("New document starts in the space you're in", () => {
  const spaces = [{ id: 1, slug: "ops" }, { id: 2, slug: "hr & co" }];
  const place = { spaceId: 2, docId: 12 };
  assert.equal(newDocumentHref("/spaces/ops", null, spaces), "/doc/new?space=ops");
  assert.equal(newDocumentHref("/spaces/hr%20%26%20co", null, spaces), "/doc/new?space=hr%20%26%20co");
  assert.equal(newDocumentHref("/doc/12/edit", place, spaces), "/doc/new?space=hr%20%26%20co");
  assert.equal(newDocumentHref("/doc/13", place, spaces), "/doc/new", "the last document's space isn't this one's");
  assert.equal(newDocumentHref("/doc/new", place, spaces), "/doc/new");
  assert.equal(newDocumentHref("/links", place, spaces), "/doc/new");
});

test("the tree's open branches fit in a small cookie, the newest kept", () => {
  let kept = readTreeOpen(undefined);
  for (let i = 1; i <= 40; i++) kept = turnBranch(kept, "pages", i, true);
  kept = turnBranch(turnBranch(kept, "spaces", 3, true), "pages", 40, false);
  assert.deepEqual([kept.pages[0], kept.pages.at(-1), kept.pages.length], [11, 39, 29]);
  assert.deepEqual(readTreeOpen(/=([^;]*)/.exec(treeCookie(kept))![1]), kept);
  for (const bad of ["", "x", "s1.2", "s0.-1p", "s1p2;evil", "sp99999999999"]) assert.deepEqual(readTreeOpen(bad), { spaces: [], pages: [] }, bad);
});
