// The Directory on screen (1.29.12): the list with the person beside it, or over it on a phone; the search, several
// filters and who is open, in the address; copying emails; the export of this list; and favorites that used to be
// this browser's pins.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/directory-screen.test.ts

import { dom } from "./support/dom";
import { Address, address, back, visit } from "./support/next-address";
import { afterEach, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { DirectoryClient } from "../src/components/DirectoryClient";
import { FavoritesProvider } from "../src/components/nav/Favorites";
import type { Favorite } from "../src/lib/favorites-shared";

const g = globalThis as unknown as Record<string, unknown>;
const w = dom.window as unknown as Record<string, unknown> & Window;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.self = globalThis;
for (const k of ["localStorage", "sessionStorage"]) Object.defineProperty(globalThis, k, { value: (dom.window as never)[k], configurable: true });
Object.defineProperty(globalThis, "location", { value: dom.window.location, configurable: true });

let phone = false;
const match = (q: string) => ({ matches: q.includes("min-width: 1024px") ? !phone : false, media: q, addEventListener() {}, removeEventListener() {} });
g.matchMedia = match;
w.matchMedia = match as never;
let copied = "";
Object.defineProperty(dom.window.navigator, "clipboard", { value: { writeText: async (s: string) => void (copied = s) }, configurable: true });

type Call = { method: string; url: string; body: any };
let calls: Call[] = [];
let moved = true;
g.fetch = async (url: string, init?: RequestInit) => {
  const method = init?.method ?? "GET";
  calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
  const id = Number(/^\/api\/directory\/(\d+)\/profile$/.exec(url)?.[1]);
  if (id && id < 90) {
    const p = PEOPLE.find((x) => x.id === id)!;
    const profile = { ...p, office: p.office, photoLarge: false, microsoft: false, presence: false, people: [{ key: "assistant", label: "Assistant", inverse: false, refs: [{ id: 3, name: "Cy Diaz" }] }], details: [], qr: "", correctable: [], waiting: [] };
    return new Response(JSON.stringify({ profile, documents: { total: 1, first: [{ id: 7, title: `About ${p.name}` }] } }));
  }
  if (url === "/api/favorites" && method === "POST") return new Response(JSON.stringify({ ok: true }), { status: moved ? 201 : 500 });
  if (url === "/api/favorites") return new Response(JSON.stringify({ favorites: [] }));
  return new Response("{}", { status: 404 });
};

const person = (id: number, name: string, department: string, office: string, extra: object = {}) =>
  ({ id, source: "manual", external_id: null, name, title: "Clerk", department, email: `p${id}@x.test`, phone: `555 010${id}`, mobile: "", office, photo: "", hidden: 0, pin_order: null, custom: {}, synced: {}, manual: {}, links: {}, linked_by: {}, has_record: false, assistant_name: null, updated_at: "2026-12-29T00:00:00Z", ...extra }) as any;
const PEOPLE = [person(1, "José Smith", "Tax", "CHI"), person(2, "Ann Lee", "Tax", "PHX"), person(3, "Cy Diaz", "Audit", "CHI", { email: "" }), person(4, "John Smith", "Audit", "PHX")];
const f = (key: string, label: string, extra: object = {}) =>
  ({ id: 1, key, label, kind: "text", builtin: 1, options: [], multi: 0, value_format: "label", display: "field", group_by: 1, show_with: "", highlight: 0, inverse_label: "", show_in_card: 0, ...extra }) as any;
const FIELDS = [f("department", "Department"), f("office", "Office", { options: [{ value: "CHI", label: "Chicago" }, { value: "PHX", label: "Phoenix" }] })];

let root: Root | null = null;
const page = () => document.body as unknown as HTMLElement;
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 20))));
const router = { push() {}, replace() {}, refresh() {}, prefetch() {}, back() {}, forward() {} };
async function open(url: string, opts: { favorites?: Favorite[]; people?: any[]; props?: object } = {}) {
  leave();
  act(() => visit(url));
  const el = React.createElement(
    AppRouterContext.Provider,
    { value: router as never },
    React.createElement(Address, null, React.createElement(FavoritesProvider, { initial: opts.favorites ?? [] } as never, React.createElement(DirectoryClient, {
      initialPeople: opts.people ?? PEOPLE, fields: FIELDS, defaultColumns: ["name", "email"], defaultGroupBy: "department", presets: [{ id: "std", name: "Phone list", is_default: true }], ...opts.props,
    } as never)))
  );
  document.body.innerHTML = `<div id="main">${renderToString(el)}</div>`;
  const mismatches: unknown[] = [];
  act(() => void (root = hydrateRoot(document.body.firstElementChild as HTMLElement, el, { onRecoverableError: (e) => mismatches.push(e) })));
  await settle();
  assert.deepEqual(mismatches, [], "hydrates as the server drew it");
}
function leave() {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
}
beforeEach(() => { calls = []; copied = ""; phone = false; moved = true; localStorage.clear(); });
afterEach(leave);

const nameOf = (el: Element) => (el.getAttribute("aria-label") ?? el.textContent ?? "").replace(/\s+/g, " ").trim();
const all = (sel: string, name: RegExp | string) => [...page().querySelectorAll<HTMLElement>(sel)].filter((e) => (typeof name === "string" ? nameOf(e) === name : name.test(nameOf(e))));
const one = (sel: string, name: RegExp | string) => {
  const got = all(sel, name)[0];
  assert.ok(got, `no ${sel} "${name}"`);
  return got;
};
const click = async (el: HTMLElement) => { await act(async () => el.click()); await settle(); };
const names = () => [...page().querySelectorAll("a[data-person-link]")].map((a) => (a.querySelector(".truncate") ?? a).textContent);
const box = () => one("input", "Search people") as HTMLInputElement;
const type = async (v: string) => {
  const set = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!;
  await act(async () => { set.call(box(), v); box().dispatchEvent(new dom.window.Event("input", { bubbles: true }) as never); });
  await settle();
};
const key = async (el: HTMLElement, k: string) => { await act(async () => void el.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }) as never)); await settle(); };
const pane = () => page().querySelector<HTMLElement>("[data-person-pane]");

describe("the list and the person beside it", () => {
  test("a click opens them here, the address says who, and a name in the pane goes on to the next", async () => {
    await open("/directory");
    assert.deepEqual(names(), ["Ann Lee", "Cy Diaz", "John Smith", "José Smith"]);
    assert.match(page().textContent!, /Choose someone to see their profile here/);
    await click(one("a[data-person-link]", /Ann Lee/));
    assert.equal(address(), "/directory?person=2");
    assert.equal(pane()!.querySelector("h2")!.textContent, "Ann Lee");
    assert.match(pane()!.textContent!, /About Ann Lee/);
    assert.equal(page().querySelector("a[aria-current]")!.getAttribute("href"), "/directory/2");
    assert.ok(all("[data-person-pane] button", "Copy email").length && all("[data-person-pane] button", "Copy phone").length);
    await click(one("[data-person-pane] a", "Cy Diaz"));
    assert.equal(address(), "/directory?person=3");
    await click(one("button", "Close Cy Diaz"));
    assert.equal(address(), "/directory");
    assert.equal(document.activeElement!.getAttribute("href"), "/directory/2", "focus is where they were opened");
  });

  test("a modified click and the full page are links as ever", async () => {
    await open("/directory?person=2");
    const ctrl = new dom.window.MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true });
    let stopped = true;
    const stop = (e: Event) => { stopped = e.defaultPrevented; e.preventDefault(); };
    document.addEventListener("click", stop);
    await act(async () => void one("a[data-person-link]", /John/).dispatchEvent(ctrl as never));
    document.removeEventListener("click", stop);
    assert.equal(stopped, false);
    assert.equal(address(), "/directory?person=2");
    assert.equal(one("a", "Open the full page").getAttribute("href"), "/directory/2");
  });

  test("the search forgives, Enter opens the first, and again goes on to them; the arrows walk the list", async () => {
    await open("/directory");
    await type("smith jose");
    assert.deepEqual(names(), ["José Smith"]);
    await type("smith");
    assert.deepEqual(names(), ["John Smith", "José Smith"]);
    assert.match(page().textContent!, /2 of 4 people/);
    await key(box(), "Enter");
    assert.match(address(), /person=4/);
    box().focus();
    await key(box(), "Enter");
    assert.equal(document.activeElement, pane());
    await key(box(), "ArrowDown");
    assert.equal(document.activeElement!.getAttribute("href"), "/directory/4");
    await key(document.activeElement as HTMLElement, "ArrowDown");
    assert.equal(document.activeElement!.getAttribute("href"), "/directory/1");
    await type("0102");
    assert.deepEqual(names(), ["Ann Lee"], "a number by its digits");
    await type("nobody at all");
    assert.match(page().textContent!, /No one matches your search/);
  });

  test("someone who isn't there, or whose profile can't be read", async () => {
    await open("/directory?person=99");
    assert.match(pane()!.textContent!, /This person isn't in the directory/);
  });
});

describe("on a phone", () => {
  test("the person opens over the list, and Back closes them with the search as it was", async () => {
    phone = true;
    await open("/directory");
    await type("smith");
    await key(box(), "Enter");
    const dialog = page().querySelector<HTMLElement>("[role=dialog]")!;
    assert.equal(dialog.getAttribute("aria-label"), "John Smith");
    assert.equal(pane(), null);
    assert.equal(address(), "/directory?q=smith&person=4");
    await act(async () => { await back(); });
    await settle();
    assert.equal(address(), "/directory?q=smith");
    assert.equal(page().querySelector("[role=dialog]"), null);
    await click(one("a[data-person-link]", /José/));
    await click(one("[role=dialog] button", "Directory"));
    await settle();
    assert.equal(address(), "/directory?q=smith", "its own button is the same step back");
  });
});

describe("filters, emails and the export", () => {
  test("Tax in Chicago: two filters, two chips, one address; the emails and the export follow", async () => {
    await open("/directory");
    await click(one("button", /^Filter$/));
    const tick = async (label: RegExp) => click(one("[role=dialog] label", label).querySelector("input") as HTMLElement);
    await tick(/^Tax/);
    await tick(/^Chicago/);
    assert.deepEqual(names(), ["José Smith"]);
    assert.equal(new URLSearchParams(address().split("?")[1]).get("f"), "department.Tax*office.CHI");
    await click(one("button", "Remove filter Department: Tax"));
    assert.deepEqual(names(), ["Cy Diaz", "José Smith"]);
    await click(one("button", "Copy 1 email"));
    assert.equal(copied, "p1@x.test", "Cy has none");
    await click(one("button", /^Export/));
    await click(one("[role=menuitem]", /^This list for Excel/));
    const sent = calls.find((c) => c.url === "/api/directory/export")!;
    assert.deepEqual([sent.body.ids, sent.body.format], [[3, 1], "csv"]);
  });

  test("an old link's one filter still narrows, and its chip takes it off", async () => {
    await open("/directory?view=cards&by=office&is=CHI");
    assert.deepEqual(names(), ["Cy Diaz", "José Smith"]);
    await click(one("button", "Remove filter Office: Chicago"));
    assert.equal(names().length, 4);
    assert.doesNotMatch(address(), /is=/);
    await open("/directory?by=office&is=GONE");
    assert.equal(names().length, 4, "a value nobody has filters nothing");
  });

  test("no address here, no button; a column kept from this viewer isn't offered", async () => {
    await open("/directory?view=list", { people: PEOPLE.map((p) => ({ ...p, email: "" })), props: { hiddenColumns: ["email"] } });
    assert.equal(all("button", /^Copy \d+ email/).length, 0);
    assert.doesNotMatch(page().textContent!, /Email/);
    await click(one("button", /^View/));
    assert.deepEqual(all("[role=dialog] label", /^(Email|Phone)/).map((l) => /^[A-Za-z]+/.exec(nameOf(l))![0]), ["Phone"]);
  });

  test("the old views by their old names, and a long list in parts", async () => {
    await open("/directory?view=list&sort=-email");
    assert.equal(page().querySelectorAll("tbody tr").length, 4);
    assert.match(names()[0]!, /John Smith$/);
    await open("/directory?view=groups&by=department");
    assert.deepEqual([...page().querySelectorAll("section h2")].map((h) => h.textContent), ["Audit(2)", "Tax(2)"]);
    await open("/directory", { people: Array.from({ length: 450 }, (_, i) => person(i + 100, `P ${String(i).padStart(3, "0")}`, "Tax", "CHI")) });
    assert.equal(names().length, 200);
    await click(one("button", "Show more (250 left)"));
    assert.equal(names().length, 400);
    assert.equal(address(), "/directory?rows=400");
  });
});

describe("favorites", () => {
  const star = (id: number, label: string, name?: string): Favorite => ({ kind: "person", id, label, icon: "", position: id, href: `/directory/${id}`, ...(name ? { name } : {}) });

  test("they lead the list by the name they were given, and that name finds them", async () => {
    await open("/directory", { favorites: [star(3, "Payroll", "Cy Diaz")] });
    assert.deepEqual(names(), ["Payroll", "Ann Lee", "Cy Diaz", "John Smith", "José Smith"]);
    await type("payr");
    assert.deepEqual(names(), ["Payroll"]);
    assert.match(page().textContent!, /Cy Diaz · Clerk/);
  });

  test("this browser's pins move to the account once, and stay here when they can't", async () => {
    localStorage.setItem("compass_dir_mypins", "[3,1,\"x\",3]");
    moved = false;
    await open("/directory");
    assert.deepEqual(calls.filter((c) => c.method === "POST").map((c) => c.body), [{ people: [3, 1] }]);
    assert.ok(localStorage.getItem("compass_dir_mypins"), "kept for next time");
    moved = true;
    await open("/directory");
    assert.equal(localStorage.getItem("compass_dir_mypins"), null);
    calls = [];
    await open("/directory");
    assert.equal(calls.filter((c) => c.method === "POST").length, 0);
  });
});
