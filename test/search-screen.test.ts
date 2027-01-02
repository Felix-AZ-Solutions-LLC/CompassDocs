// The search page in a browser (1.29.6, STYLEGUIDE §Search or ask): documents
// appear as you type, the AI is asked only when somebody asks, Back shows the
// answer again without asking, and the filters are the words in the box.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/search-screen.test.ts

import { dom } from "./support/dom";
import { Address, address, visit } from "./support/next-address";
import { afterEach, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { SearchClient } from "../src/components/SearchClient";
import { forgetAnswers } from "../src/lib/kept-answers";
import { forgetOnSignOut } from "../src/components/drafts/sign-out";

const w = dom.window as unknown as Window & typeof globalThis;
const g = globalThis as unknown as Record<string, unknown>;
Object.assign(g, { IS_REACT_ACT_ENVIRONMENT: true, self: globalThis, localStorage: w.localStorage, sessionStorage: w.sessionStorage, HTMLFormElement: w.HTMLFormElement });
let entry = "e1";
Object.defineProperty(w, "navigation", { configurable: true, value: { get currentEntry() { return { key: entry }; } } });

const router = { push() {}, replace() {}, refresh() {}, prefetch() {}, back() {}, forward() {} };
const hit = (id: number, title: string, extra = {}) => ({ id, title, slug: "s", type: "policy", status: "published", space_name: "People", space_slug: "people", space_icon: "👥", space_color: "", tags: [], updated_at: "2026-12-01T10:00:00Z", snippet: "Days <mark>off</mark>", ...extra });

let sent: { url: string; body?: any }[] = [];
let hits: unknown[] = [];
let files: unknown[] = [];
/** What a search found in all, where that is more than it lists. */
let totals: object = {};
/** The next question's answer waits for this. */
let hold: Promise<void> | null = null;
let failAsk = 0;
const asks = () => sent.filter((r) => r.url === "/api/ai-search");
const searches = () => sent.filter((r) => r.url.startsWith("/api/search?")).map((r) => new URLSearchParams(r.url.split("?")[1]));

beforeEach(() => {
  sent = [];
  hits = [hit(1, "Paid Time Off Policy", { also: { word: "vacation", found: "time off" } })];
  files = [];
  totals = {};
  hold = null;
  failAsk = 0;
  forgetAnswers();
  w.localStorage.clear();
  g.fetch = async (url: string, init?: { body?: string }) => {
    const body = init?.body ? JSON.parse(init.body) : undefined;
    sent.push({ url, body });
    const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });
    if (url.startsWith("/api/search?")) return json({ hits, files, ...totals });
    if (url === "/api/search/filters") return json({ types: ["policy", "sop"], tags: ["on call"], authors: Array.from({ length: 12 }, (_, i) => `Person ${i}`) });
    if (url === "/api/ai-search") {
      const n = asks().length;
      await hold;
      if (failAsk) return json({ error: "Slow down a moment." }, failAsk);
      return json({ mode: "ai", answer: `Answer ${n} [Doc 1]`, sources: [{ id: 1, title: "Paid Time Off Policy" }], people: [], asked: 40 + n });
    }
    return json({ ok: true });
  };
});

let root: Root | null = null;
const wait = (ms: number) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
const page = () => document.body.textContent ?? "";
const leave = async () => {
  await act(async () => root?.unmount());
  root = null;
  document.body.replaceChildren();
};
afterEach(leave);
async function open(url: string, props: Partial<React.ComponentProps<typeof SearchClient>> = {}, key?: string) {
  await leave();
  entry = key ?? `e${Math.random()}`;
  act(() => visit(url));
  const at = document.body.appendChild(document.createElement("div"));
  root = createRoot(at);
  const el = React.createElement(SearchClient, { userId: 7, ai: true, spaces: [{ slug: "people", name: "People", icon: "👥" }], ...props });
  await act(async () => root!.render(React.createElement(React.StrictMode, null, React.createElement(AppRouterContext.Provider, { value: router as never }, React.createElement(Address, null, el)))));
  await wait(5);
}
const box = () => document.querySelector<HTMLInputElement>('form[role="search"] input')!;
async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new w.Event("input", { bubbles: true }));
  });
}
const submit = (input: HTMLInputElement) => act(async () => void input.form!.dispatchEvent(new w.Event("submit", { bubbles: true, cancelable: true })));
const named = (name: string) => [...document.querySelectorAll<HTMLElement>("button, a")].filter((b) => (b.getAttribute("aria-label") ?? b.textContent)?.trim() === name);
const press = async (name: string, i = 0) => {
  const b = named(name)[i];
  assert.ok(b, `no "${name}" in: ${page().slice(0, 400)}`);
  await act(async () => b.click());
  await wait(5);
};

describe("one box", () => {
  test("typing finds documents, by words only, and never asks", async () => {
    await open("/search", { meaning: true });
    assert.equal(searches().length, 0);
    for (const s of ["va", "vaca", "vacation"]) await type(box(), s);
    await wait(700);
    assert.deepEqual(searches().map((s) => [s.get("q"), s.get("typed"), s.get("files")]), [["vacation", "1", "1"]]);
    assert.match(page(), /1 matching document/);
    assert.match(page(), /“vacation” also means “time off”/);
    assert.match(page(), /Ask “vacation”/);
    assert.equal(asks().length, 0);
    assert.equal(address(), "/search?q=vacation");
    // Enter asks, once however often it is pressed, and runs the whole search.
    await submit(box());
    await submit(box());
    await wait(5);
    assert.deepEqual(asks().map((a) => a.body), [{ question: "vacation" }]);
    assert.equal(searches().at(-1)!.get("typed"), null);
    assert.match(page(), /Answer 1/);
    assert.equal(named("Ask").length, 1, "the row gave way to the answer; its follow-up box has an Ask");
    // Other words: the answer to the old ones goes, and nothing is asked.
    await type(box(), "vacation days");
    assert.doesNotMatch(page(), /Answer 1/);
    await wait(400);
    assert.equal(asks().length, 1);
  });

  test("the count is what was found, and the rest can be listed", async () => {
    totals = { total: 1060, files_total: 8 };
    files = [{ id: 5, filename: "rota.xlsx", mime_type: "", size: 1, document_id: 1, document_title: "Paid Time Off Policy", space_name: "People" }];
    await open("/search?q=vacation");
    assert.match(page(), /1,060 matching documents and 8 files/);
    assert.match(page(), /Showing 2 of 1,068/);
    hits = [hit(2, "Holidays"), ...hits];
    await press("Show more");
    assert.deepEqual(searches().map((s) => [s.get("limit"), s.get("total")]).slice(-1), [["75", "1"]]);
    assert.match(page(), /Paid Time Off Policy.*Holidays/, "what was on screen keeps its place");
    totals = {};
    await press("Show more");
    assert.doesNotMatch(page(), /Show more|Showing/);
  });

  test("a link, a reload and a link that says ask: nothing is spent", async () => {
    await open("/search?q=vacation");
    await open("/search?q=vacation&ask=1", { mayAsk: false });
    assert.equal(asks().length, 0);
    assert.match(page(), /Ask “vacation”/);
    assert.equal(address(), "/search?q=vacation");
  });

  test("Ask pressed on the dashboard or in Ctrl K is not pressed again here", async () => {
    await open("/search?q=vacation&ask=1", { mayAsk: true });
    assert.equal(asks().length, 1, "once, in strict mode too");
    assert.match(page(), /Answer 1/);
    assert.equal(address(), "/search?q=vacation", "a reload or a copied address doesn't ask");
  });

  test("no AI: a search page, with nothing to ask", async () => {
    await open("/search?q=vacation&ask=1", { ai: false, mayAsk: true, starters: ["What is this?"] });
    assert.match(page(), /1 matching document/);
    assert.equal(document.querySelector("h1")!.textContent, "Search");
    await submit(box());
    assert.doesNotMatch(page(), /Ask “|Answer/);
    assert.equal(asks().length, 0);
    await open("/search", { ai: false, starters: ["What is this?"] });
    assert.doesNotMatch(page(), /Try asking/);
  });

  test("a starter is a question asked", async () => {
    await open("/search", { starters: ["How do I reset my password?"] });
    await press("How do I reset my password?");
    assert.deepEqual(asks().map((a) => a.body.question), ["How do I reset my password?"]);
    assert.equal(box().value, "How do I reset my password?");
  });
});

describe("the answer stays", () => {
  test("Back shows it without asking; another entry, person or a sign-out doesn't", async () => {
    await open("/search?q=vacation&ask=1", { mayAsk: true }, "first");
    await open("/search?q=vacation", {}, "first");
    assert.match(page(), /Answer 1/);
    await open("/search?q=vacation", {}, "second");
    assert.doesNotMatch(page(), /Answer 1/);
    await open("/search?q=vacation", { userId: 8 }, "first");
    assert.doesNotMatch(page(), /Answer 1/);
    assert.ok(!w.sessionStorage.getItem("compass-answers")?.includes("Answer 1") || JSON.parse(w.sessionStorage.getItem("compass-answers")!).user === 7);
    await open("/search?q=vacation&ask=1", { mayAsk: true }, "third");
    assert.match(page(), /Answer 2/);
    act(() => forgetOnSignOut());
    assert.doesNotMatch(page(), /Answer 2/);
    assert.equal(w.sessionStorage.getItem("compass-answers"), null);
    assert.equal(asks().length, 2);
  });

  test("an answer still being written when somebody left is there when they come back", async () => {
    let done = () => {};
    hold = new Promise((r) => (done = r));
    await open("/search?q=vacation&ask=1", { mayAsk: true }, "slow");
    assert.match(page(), /Reading your documents/);
    await leave();
    done();
    await wait(10);
    await open("/search?q=vacation", {}, "slow");
    assert.match(page(), /Answer 1/);
    assert.equal(asks().length, 1);
  });

  test("a refusal says why, and Try again asks again", async () => {
    failAsk = 429;
    await open("/search?q=vacation&ask=1", { mayAsk: true });
    assert.match(page(), /Slow down a moment\./);
    failAsk = 0;
    await press("Try again");
    assert.match(page(), /Answer 2/);
    failAsk = 401;
    await press("Ask again");
    const again = named("Sign in again")[0] as HTMLAnchorElement;
    assert.match(decodeURIComponent(again.getAttribute("href")!), /\/search\?q=vacation&ask=1/);
  });

  test("a follow-up carries what came before and the same filters; right or not goes with its own answer", async () => {
    await open("/search?q=vacation+type%3Apolicy&ask=1", { mayAsk: true });
    const follow = document.querySelector<HTMLInputElement>('input[aria-label="Ask a follow-up"]')!;
    await type(follow, "And part-timers?");
    await submit(follow);
    await wait(5);
    assert.deepEqual(asks()[1].body, { question: "And part-timers? type:policy", earlier: [{ question: "vacation", answer: "Answer 1 [Doc 1]" }] });
    assert.match(page(), /Answer 1.*And part-timers\?.*Answer 2/s);
    await press("No, this isn't right", 1);
    assert.deepEqual(sent.at(-1), { url: "/api/ai-search/feedback", body: { asked: 42, helpful: false } });
    assert.equal(named("No, this isn't right")[1].getAttribute("aria-pressed"), "true");
    await press("No, this isn't right", 1);
    assert.equal(sent.at(-1)!.body.helpful, null, "pressed again: taken back");
  });
});

describe("filters", () => {
  test("a menu writes the filter in the box, the address and the search; its x takes it out", async () => {
    await open("/search?q=vacation");
    await press("Type");
    await wait(30);
    assert.deepEqual(sent.filter((r) => r.url === "/api/search/filters").length, 1);
    await press("Policy");
    assert.equal(box().value, "vacation type:policy");
    await wait(400);
    assert.equal(address(), "/search?q=vacation+type%3Apolicy");
    assert.equal(searches().at(-1)!.get("q"), "vacation type:policy");
    assert.match(page(), /Type: Policy/);
    await press("Remove type filter");
    assert.equal(box().value, "vacation");
    assert.equal(asks().length, 0);
    await press("Space");
    await press("👥People");
    assert.equal(box().value, "vacation space:people");
  });

  test("a typed filter shows in its menu, a tag's link too; many choices have a box to find one", async () => {
    await open("/search?q=tag%3A%22on+call%22+status%3Adraft+updated%3A2026-12-01");
    assert.match(page(), /Tag: on call/);
    assert.match(page(), /Status: draft/);
    assert.match(page(), /Updated: since /);
    assert.doesNotMatch(page(), /Ask “/, "nothing to ask with filters alone");
    await press("Author");
    await wait(30);
    const find = document.querySelector<HTMLInputElement>('input[aria-label="Find an author"]')!;
    assert.equal(document.activeElement, find);
    await type(find, "person 11");
    assert.equal(named("Person 11").length, 1);
    assert.equal(named("Person 1").length, 0);
  });
});

describe("what was found", () => {
  test("files come with their document", async () => {
    files = [{ id: 5, filename: "holiday-calendar.pdf", mime_type: "", size: 1, document_id: 1, document_title: "Paid Time Off Policy", space_name: "People" }];
    await open("/search?q=holiday");
    assert.match(page(), /1 matching document and 1 file/);
    // Its name opens it in a new tab (1.29.8); Download is beside it.
    assert.equal(named("holiday-calendar.pdf (opens in a new tab)")[0].getAttribute("href"), "/api/attachments/5?preview=1");
    assert.equal(named("Download holiday-calendar.pdf")[0].getAttribute("href"), "/api/attachments/5");
    assert.ok(named("Paid Time Off Policy").some((a) => a.getAttribute("href") === "/doc/1"));
  });

  test("nothing: only what this person may do next", async () => {
    hits = [];
    await open("/search?q=badge+printer+type%3Asop", { may: { create: true, request: true, report: true } });
    assert.match(page(), /0 matching documents/);
    assert.equal(named("Create this document")[0].getAttribute("href"), "/doc/new?title=Badge+printer");
    assert.equal(named("Send a request")[0].getAttribute("href"), "/help/new?subject=Badge+printer");
    await press("Report it as missing");
    const { url, body } = sent.at(-1)!;
    assert.equal(url, "/api/suggestions");
    assert.equal(body.proposed_title, "Badge printer");
    assert.match(body.body, /badge printer/);
    assert.match(page(), /Reported/);
    await press("Search without filters");
    assert.equal(box().value, "badge printer");
    await open("/search?q=badge", { may: { create: false, request: false, report: false } });
    for (const name of ["Create this document", "Send a request", "Report it as missing"]) assert.equal(named(name).length, 0, name);
  });
});
