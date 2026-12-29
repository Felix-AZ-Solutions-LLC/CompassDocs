// Handbooks in the browser (1.29.9): the editor's library and contents (tick
// and Add, Add here, dragging, the grips' menus), the folded details, who is
// told when it is published or saved, the list's Confirmation column with the
// names behind it, and the reader's search and kept place.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/handbooks-screens.test.ts

import { dom } from "./support/dom";
import { Address, visit } from "./support/next-address";
import { afterEach, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { DialogHost } from "../src/components/Dialog";
import { ToastHost } from "../src/components/Toasts";
import { HandbookList } from "../src/components/handbooks/HandbookList";
import { HandbookEditor } from "../src/components/handbooks/editor/HandbookEditor";
import { HandbookContents } from "../src/components/handbooks/reader/HandbookContents";

const g = globalThis as unknown as Record<string, unknown>;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.self = globalThis;
for (const k of ["localStorage", "sessionStorage"]) Object.defineProperty(globalThis, k, { value: (dom.window as never)[k], configurable: true });
Object.defineProperty(globalThis, "location", { value: dom.window.location, configurable: true });
g.PointerEvent = (dom.window as never as Record<string, unknown>).PointerEvent ?? dom.window.MouseEvent;

type Call = { method: string; url: string; body: any };
let calls: Call[] = [];
let answer: (c: Call) => { status?: number; body: unknown } | undefined = () => undefined;
g.fetch = async (url: string, init?: RequestInit) => {
  const c = { method: init?.method ?? "GET", url, body: init?.body ? JSON.parse(String(init.body)) : undefined };
  calls.push(c);
  const a = answer(c) ?? { body: {} };
  return new Response(a.status === 204 ? null : JSON.stringify(a.body), { status: a.status ?? 200 });
};
let pushed: string[] = [];
const router = { push: (href: string) => void pushed.push(href), replace: (href: string) => visit(href), refresh() {}, prefetch() {}, back() {}, forward() {} };

let root: Root | null = null;
const settle = (ms = 20) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
async function leave() {
  if (root) act(() => root!.unmount());
  root = null;
  document.body.replaceChildren();
}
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
  act(() => void (root = hydrateRoot(document.body.firstElementChild as HTMLElement, page, { onRecoverableError: (e) => mismatches.push(e) })));
  await settle();
  assert.deepEqual(mismatches, [], "hydrates as the server drew it");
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
const item = (name: string | RegExp) => click(one('[role="menuitem"]', name));
const type = async (el: HTMLInputElement | HTMLSelectElement, value: string) => {
  const proto = el.tagName === "SELECT" ? (dom.window as any).HTMLSelectElement.prototype : (dom.window as any).HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
    el.dispatchEvent(new dom.window.Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
  });
  await settle();
};
const said = () => [...document.querySelectorAll('[aria-live="polite"]')].map((e) => e.textContent).join(" | ");
const drag = async (kind: string, el: Element, y = 0) => {
  (el as HTMLElement).getBoundingClientRect = () => ({ top: 0, height: 100 }) as DOMRect;
  const e = new dom.window.Event(kind, { bubbles: true, cancelable: true });
  Object.assign(e, { clientY: y, dataTransfer: { setData() {}, effectAllowed: "", dropEffect: "" } });
  await act(async () => void el.dispatchEvent(e));
  return e.defaultPrevented;
};

beforeEach(() => {
  calls = [];
  pushed = [];
  answer = () => undefined;
  localStorage.clear();
});
afterEach(leave);

// --- The editor --------------------------------------------------------------

const row = (doc_id: number, title: string, n: number) => ({
  doc_id, title, number: n, type: "policy", doc_status: "published", space_name: "People", space_icon: "", version: 1, version_id: doc_id, version_at: null, find_mode: "space", restricted: false,
});
const handbook = (over: Record<string, unknown> = {}) => ({
  id: 9, title: "Handbook 2026", status: "draft", published_at: null, space_id: null, space_name: null, owner_label: "Whole workspace", audience: "all", groups: [], introduction: "Hi", confirm_whole: true, require_signature: false,
  updated_at: "2026-12-01T00:00:00Z", item_count: 3, item_types: { policy: 3, sop: 0, other: 0 }, can_edit: true, progress: null,
  sections: [
    { id: 1, position: 0, number: 1, title: "Time", items: [row(10, "Leave", 1), row(11, "Travel", 2)] },
    { id: 2, position: 1, number: 2, title: "Security", items: [row(20, "Passwords", 3)] },
  ],
  ...over,
});
const OPTIONS = { can_create_workspace: true, spaces: [], visible_spaces: [], groups: [], policy_ack: true };
const LIBRARY = [
  { id: 10, title: "Leave", type: "policy", space_name: "People", space_icon: "", version: 1, updated_at: null },
  { id: 30, title: "Pay", type: "policy", space_name: "People", space_icon: "", version: 1, updated_at: null },
  { id: 31, title: "Bikes", type: "policy", space_name: "People", space_icon: "", version: 1, updated_at: null },
];
const editor = (h = handbook()) => React.createElement(HandbookEditor as never, { initial: h, options: OPTIONS } as never);
const order = () => [...document.querySelectorAll("section > ol")].map((ol) => [...ol.querySelectorAll("li[data-title]")].map((li) => li.getAttribute("data-title")).join());
const listed = (t: string) => document.querySelector(`li[data-title="${t}"]`)!;
const inLibrary = (t: string) => [...document.querySelectorAll('[aria-label="Search results"] li')].find((li) => li.textContent!.includes(t))!;
async function openEditor(h = handbook()) {
  const served = answer;
  answer = (c) => served(c) ?? (c.url.includes("/candidates") ? { body: { candidates: LIBRARY } } : undefined);
  await arrive("/handbooks/9/edit", editor(h));
  await settle(300);
}

describe("the editor", () => {
  test("opens on its contents, the details one line that says what they are set to", async () => {
    await openEditor();
    assert.match(one("button", /^Details/).textContent!, /Everyone · confirmed as a whole/);
    assert.equal(document.querySelector("textarea"), null);
    await button(/^Details/);
    assert.ok(document.querySelector("textarea"));
    // Something wrong in there opens it by itself, on the field.
    await type(document.querySelector('input[placeholder^="Employee"]')!, "");
    await button(/^Details/);
    await button("Save changes");
    assert.equal(document.activeElement, document.querySelector('input[placeholder^="Employee"]'));
    assert.match(document.body.textContent!, /Give the handbook a title/);
  });

  test("ticked documents go to the section chosen, in the order ticked; Add here is the same place in one press", async () => {
    await openEditor();
    assert.equal(inLibrary("Leave").querySelector("input"), null, "already in it: nothing to tick");
    assert.match(inLibrary("Leave").textContent!, /In the handbook/);
    await click(inLibrary("Bikes").querySelector("input")!);
    await click(inLibrary("Pay").querySelector("input")!);
    assert.deepEqual(order(), ["Leave,Travel", "Passwords"], "a tick alone adds nothing");
    await button("Add 2 here, in Time");
    assert.deepEqual(order(), ["Leave,Travel,Bikes,Pay", "Passwords"]);
    assert.match(said(), /Added 2 documents to Time\./);
    assert.equal(inLibrary("Bikes").querySelector("input"), null);
  });

  test("Add here with nothing ticked asks the library for that section", async () => {
    await openEditor();
    await button("Add here, in Time");
    // No wide screen in this browser: the library opens over the page.
    const dialog = document.querySelector('[role="dialog"]')!;
    assert.match(dialog.textContent!, /Your documents/);
    await click([...dialog.querySelectorAll("li")].find((li) => li.textContent!.includes("Pay"))!.querySelector("input")!);
    await click([...dialog.querySelectorAll("button")].find((b) => /^Add 1 to Time/.test(nameOf(b)))!);
    assert.deepEqual(order(), ["Leave,Travel,Pay", "Passwords"]);
    assert.equal(document.querySelector('[role="dialog"]'), null);
  });

  test("dragging: out of the library, a row past another, into another section, a whole section", async () => {
    await openEditor();
    await drag("dragstart", inLibrary("Pay"));
    assert.equal(await drag("dragover", listed("Travel"), 10), true);
    assert.match(listed("Travel").className, /before:-top-px/);
    await drag("drop", listed("Travel"));
    await drag("dragend", inLibrary("Pay"));
    assert.deepEqual(order(), ["Leave,Pay,Travel", "Passwords"]);

    await drag("dragstart", listed("Leave"));
    assert.equal(await drag("dragover", listed("Pay"), 10), false, "where it is already is no place");
    assert.equal(await drag("dragover", listed("Passwords"), 90), true);
    await drag("drop", listed("Passwords"));
    await settle();
    assert.deepEqual(order(), ["Pay,Travel", "Passwords,Leave"]);
    assert.match(said(), /Moved Leave to 4 of 4, in Security\./);

    const [time, security] = [...document.querySelectorAll('section[aria-labelledby^="hb-sec-"]')];
    await drag("dragstart", security.firstElementChild!);
    assert.equal(await drag("dragover", time, 10), true);
    await drag("drop", time);
    await settle();
    assert.deepEqual(order(), ["Passwords,Leave", "Pay,Travel"]);
  });

  test("everything a drag does, the grip's menu does, and the focus stays on it", async () => {
    await openEditor();
    await button("Move Leave");
    assert.equal(one('[role="menuitem"]', "Move up").hasAttribute("disabled"), true);
    await item("Move to section…");
    await type(document.querySelector('[role="dialog"] select')!, "s2");
    await button("Move");
    await settle();
    assert.deepEqual(order(), ["Travel", "Passwords,Leave"]);
    assert.equal(document.activeElement, one("button", "Move Leave"));
    await button("Move section Security");
    await item("Move section up");
    assert.deepEqual(order(), ["Passwords,Leave", "Travel"]);
    assert.equal(document.activeElement, one("button", "Move section Security"));
    assert.match(said(), /Moved section Security to 1 of 2\./);
    // And the save sends exactly that.
    answer = (c) => (c.method === "PUT" ? { body: { handbook: handbook(), updated_at: "2026-12-02T00:00:00Z" } } : undefined);
    await button("Save changes");
    assert.deepEqual(calls.find((c) => c.method === "PUT")!.body.sections, [{ id: 2, title: "Security", doc_ids: [20, 10] }, { id: 1, title: "Time", doc_ids: [11] }]);
  });

  test("publishing says how many it reaches; the note is on the first time, off once they were told", async () => {
    let told_at: string | null = null;
    answer = (c) =>
      c.url.endsWith("/notify") ? { body: { people: 412, told_at } } : c.url.endsWith("/publish") ? { body: { handbook: handbook({ status: "published", published_at: "2026-12-02T00:00:00Z" }), told: 412 } } : undefined;
    await openEditor();
    await button("Publish handbook");
    const dialog = () => document.querySelector('[role="dialog"]')!;
    assert.match(dialog().textContent!, /412 people besides you can open it/);
    assert.equal(dialog().querySelector('[role="switch"]')!.getAttribute("aria-checked"), "true");
    await button("Publish");
    assert.deepEqual(calls.at(-1)!.body, { publish: true, notify: true });
    assert.match(document.body.textContent!, /Handbook published\. Telling 412 people\./);

    told_at = "2026-11-01T00:00:00Z";
    await openEditor();
    await button("Publish handbook");
    assert.equal(dialog().querySelector('[role="switch"]')!.getAttribute("aria-checked"), "false");
    assert.match(dialog().textContent!, /last told about it on/);
    await button("Publish");
    assert.deepEqual(calls.at(-1)!.body, { publish: true });
  });

  test("a save on a published handbook tells nobody unless asked, each time", async () => {
    const live = handbook({ status: "published" });
    answer = (c) =>
      c.url.endsWith("/notify") ? { body: c.method === "GET" ? { people: 3, told_at: null } : { people: 3, already: false } } : c.method === "PUT" ? { body: { handbook: live, updated_at: "x" } } : undefined;
    await openEditor(live);
    const box = () => one("label", /^Tell its readers \(3 people\)/).querySelector("input")!;
    const tells = () => calls.filter((c) => c.method === "POST" && c.url.endsWith("/notify")).length;
    await button("Move Travel up");
    assert.equal(box().checked, false);
    await button("Save changes");
    assert.equal(tells(), 0);
    await button("Move Travel up");
    await click(box());
    await button("Save changes");
    await settle();
    assert.equal(tells(), 1);
    await button("Move Travel up");
    assert.equal(box().checked, false, "the next save asks afresh");
  });
});

// --- The list ------------------------------------------------------------------

describe("the list", () => {
  const list = (rows: unknown[]) => React.createElement(HandbookList as never, { rows, canCreate: false, showProgress: true } as never);
  const cell = (t: string) => [...document.querySelectorAll("tbody tr")].find((r) => r.textContent!.includes(t))!.querySelectorAll("td")[3];

  test("a handbook that asks nobody says so, with no bar", async () => {
    await arrive(
      "/handbooks",
      list([
        handbook({ id: 1, title: "Asks nobody", status: "published", confirm_whole: false }),
        handbook({ id: 2, title: "A draft" }),
        handbook({ id: 3, title: "Plain bar", status: "published", progress: { audience: 412, confirmed: 264, pct: 64 } }),
        handbook({ id: 4, title: "A reader's", status: "published", can_edit: false }),
      ])
    );
    assert.equal(cell("Asks nobody").textContent, "No confirmation asked");
    assert.equal(cell("Asks nobody").querySelector('[role="img"]'), null);
    assert.equal(cell("A draft").textContent, "Asks once it is published");
    assert.match(cell("Plain bar").textContent!, /64% confirmed412 people/);
    assert.equal(cell("Plain bar").querySelector("button"), null, "no names for this person: a bar and nothing to press");
    assert.equal(cell("A reader's").textContent, "Asks its readers to confirm");
    assert.ok(!document.body.textContent!.includes("Not asked"));
  });

  test("the bar opens the names; Remind says why when it can't", async () => {
    const person = (id: number, name: string, over = {}) => ({ id, name, username: name, email: `${name}@x`, confirmed_at: null, earlier_at: null, reminded_at: null, may_remind: true, why_not: null, ...over });
    answer = (c) =>
      c.url.includes("/people")
        ? c.method === "POST"
          ? { body: { reminded: 1, skipped: 0 } }
          : { body: { handbook: { id: 3, title: "H" }, scope: "team", waiting: 2, confirmed: 1, total: 2, can: { remind: true, csv: false }, rows: [person(1, "Ann"), person(2, "Ben", { may_remind: false, why_not: "Ben was reminded earlier today." })] } }
        : undefined;
    await arrive("/handbooks", list([handbook({ id: 3, title: "H", status: "published", can_edit: false, people: "team", team_progress: { audience: 3, confirmed: 1, pct: 33 } })]));
    assert.match(cell("H").textContent!, /33% confirmed3 in your groups/);
    await click(cell("H").querySelector("button")!);
    const dialog = document.querySelector('[role="dialog"]')!;
    assert.match(dialog.textContent!, /Still to confirm · 2/);
    assert.equal([...dialog.querySelectorAll("a")].length, 0, "no CSV for a lead");
    await click(one("button", /^Remind Ben/));
    assert.equal(calls.filter((c) => c.method === "POST").length, 0);
    await click(one("button", /^Remind Ann/));
    assert.deepEqual(calls.find((c) => c.method === "POST")!.body, { user_ids: [1] });
    assert.match(document.body.textContent!, /Reminded Ann\./);
  });

  test("Duplicate asks for a name, next year's by itself, and opens the copy", async () => {
    answer = (c) => (c.url.endsWith("/duplicate") ? { status: 201, body: { handbook: { id: 77 }, left_out: 2 } } : undefined);
    await arrive("/handbooks", list([handbook()]));
    await button("More actions for Handbook 2026");
    await item("Duplicate…");
    assert.equal(document.querySelector<HTMLInputElement>('[role="dialog"] input')!.value, "Handbook 2027");
    await button("Duplicate");
    assert.deepEqual(calls.at(-1)!.body, { title: "Handbook 2027" });
    assert.match(document.body.textContent!, /2 documents stayed behind/);
    assert.deepEqual(pushed, ["/handbooks/77/edit"]);
  });
});

// --- The reader ------------------------------------------------------------------

describe("the reader's contents", () => {
  const entry = (docId: number, title: string, number: number) => ({ docId, number, title, href: `/handbooks/9/${docId}`, type: "policy", confirmed: false });
  const rail = (over: Record<string, unknown> = {}) =>
    React.createElement(
      "div",
      null,
      React.createElement(HandbookContents as never, {
        handbookId: 9, keepPlace: true, sections: [{ id: 1, number: 1, title: "Time", items: [entry(10, "Leave", 1), entry(11, "Travel", 2)] }], activeDocId: 11, introHref: "/handbooks/9", introActive: false, hasIntroduction: false, inShortId: null, progress: null, ...over,
      } as never),
      React.createElement("article", { className: "doc-read" }, React.createElement("h3", null, "Scope"), React.createElement("p", null, "Everyone gets 25 vacation days."))
    );
  const FOUND = { documents: [{ doc_id: 10, number: 1, title: "Leave", section: "Time", also: null, places: [{ heading: "Scope", anchor: "scope-2", parts: [{ text: "25 ", hit: false }, { text: "vacation", hit: true }], words: ["vacation"] }] }] };

  test("what is found stands where the contents were, each place a link to it", async () => {
    answer = (c) => (c.url.includes("/search") ? { body: FOUND } : undefined);
    await arrive("/handbooks/9/11", rail());
    const box = document.querySelector<HTMLInputElement>('input[aria-label="Find in this handbook"]')!;
    assert.ok(find("a", /Travel/));
    await type(box, "vacation");
    await settle(300);
    assert.equal(find("a", /Travel/), undefined);
    assert.equal(find("a", /^Scope/)!.getAttribute("href"), "/handbooks/9/10?q=vacation&find=vacation#scope-2");
    assert.equal(document.querySelector("nav mark")!.textContent, "vacation");
    assert.match(said(), /1 policy found\./);
    await act(async () => void box.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    await settle();
    assert.ok(find("a", /Travel/), "Escape gives the contents back");
  });

  test("the box still holds the words on the document they opened", async () => {
    answer = (c) => (c.url.includes("/search") ? { body: FOUND } : undefined);
    await arrive("/handbooks/9/10?q=vacation&find=vacation", rail({ activeDocId: 10 }));
    await settle(300);
    assert.equal(document.querySelector<HTMLInputElement>('input[aria-label="Find in this handbook"]')!.value, "vacation");
    assert.ok(find("a", /^Scope/));
  });

  test("the place is kept when they leave, not at the very start and not for a draft", async () => {
    const hide = async () => {
      await settle(1600);
      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      await act(async () => void document.dispatchEvent(new dom.window.Event("visibilitychange")));
      Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
      return calls.filter((c) => c.url.endsWith("/place")).map((c) => c.body);
    };
    // Every heading is "read" in a browser without a layout, so the place is the last one.
    await arrive("/handbooks/9/11", rail());
    assert.deepEqual(await hide(), [{ doc_id: 11, heading: "scope" }]);
    calls = [];
    await arrive("/handbooks/9/11", rail({ keepPlace: false }));
    assert.deepEqual(await hide(), []);
  });
});
