// Linked documents open beside (1.37.0, components/doc/OpenBeside): which
// clicks it takes, the one history entry it adds, going on and back inside
// the panel, closing it, and a document the reader can't open.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/open-beside.test.ts

import { dom } from "./support/dom";
import { Address, address, back, visit, writes } from "./support/next-address";
import { afterEach, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { OpenBeside } from "../src/components/doc/OpenBeside";
import { docAddress, replacedFiles, withoutQuizzes } from "../src/lib/beside";

const g = globalThis as unknown as Record<string, unknown>;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.self = globalThis;
Object.defineProperty(globalThis, "location", { value: dom.window.location, configurable: true });
let phone = false;
const match = (q: string) => ({ matches: q.includes("767") ? phone : false, media: q, addEventListener() {}, removeEventListener() {} });
g.matchMedia = match;
(dom.window as unknown as Record<string, unknown>).matchMedia = match;

const DOC = (id: number, title: string, content: string, extra = {}) => ({ id, title, type: "sop", status: "published", author: "Mia Chen", updated_at: "2026-12-01T00:00:00Z", minutes: 2, summary: "", content, deck: false, replaced: {}, pdfs: [], confirm: false, ...extra });
const DOCS: Record<number, unknown> = {
  12: DOC(12, "Reset a password", "It belongs to [Accounts](/doc/13).\n\n## Check who it is\n\nCall back.\n\n## Reset it\n\nSee [the check](#check-who-it-is), or [the page before](/doc/10)."),
  13: DOC(13, "Accounts", "Everything.", { confirm: true }),
};
let calls: string[] = [];
g.fetch = async (url: string) => {
  calls.push(url);
  const doc = DOCS[Number(/\/documents\/(\d+)\/beside$/.exec(url)?.[1])];
  return new Response(JSON.stringify(doc ? { doc } : { error: "Not found." }), { status: doc ? 200 : 404 });
};

const router = { push() {}, replace() {}, refresh() {}, prefetch() {}, back() {}, forward() {} };
let root: Root | null = null;
const settle = (ms = 30) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
const ARTICLE = `<p><a id="l12" href="/doc/12">Reset</a> <a id="l12h" href="/doc/12#reset-it">Reset it</a> <a id="gone" href="/doc/99">Gone</a>
  <a id="edit" href="/doc/12/edit">Edit</a> <a id="tab" href="/doc/12" target="_blank">Tab</a> <a id="self" href="/doc/10#end">End</a> <a id="far" href="https://example.com/doc/12">Far</a></p>`;
async function arrive() {
  act(() => visit("/doc/10"));
  document.body.innerHTML = `<main id="main"><div id="page"></div></main>`;
  root = createRoot(document.getElementById("page")!);
  await act(async () =>
    root!.render(
      React.createElement(
        AppRouterContext.Provider,
        { value: router as never },
        React.createElement(Address, null, [
          React.createElement("article", { key: "a", className: "doc-read", dangerouslySetInnerHTML: { __html: ARTICLE } }),
          React.createElement("button", { key: "b", id: "marked", type: "button", "data-doc-link": "13" }, "Accounts"),
          React.createElement("a", { key: "c", id: "outside", href: "/doc/12" }, "In the page, not its text"),
          React.createElement(OpenBeside, { key: "d", docId: 10 }),
        ])
      )
    )
  );
  await settle();
  writes.length = 0;
}
const panel = () => document.querySelector<HTMLElement>('[role="dialog"]');
/** Click; whether the browser was left to follow the link. */
async function click(el: Element | null, init: MouseEventInit = {}): Promise<boolean> {
  assert.ok(el, "something to click");
  // jsdom can't follow a link: what was left to it is stopped here, after everyone has had the click.
  let left = true;
  const last = (e: Event) => {
    left = !e.defaultPrevented;
    e.preventDefault();
  };
  window.addEventListener("click", last, { once: true });
  await act(async () => void el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init })));
  // The text is a part that loads on its own.
  await settle(60);
  return left;
}
const at = (id: string) => document.getElementById(id);
const byName = (name: string) => [...panel()!.querySelectorAll("a, button")].find((e) => (e.getAttribute("aria-label") ?? e.textContent)!.trim() === name) ?? null;
const settled = async () => {
  for (let i = 0; i < 80 && !panel()?.querySelector("h2, p.mt-3"); i++) await settle(25);
};

beforeEach(() => {
  phone = false;
  calls = [];
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

describe("which address is a document", () => {
  const here = "https://docs.example.com/doc/10";
  test("its page, with a heading or without; nothing else", () => {
    assert.deepEqual(docAddress("/doc/12", here), { id: 12, hash: "" });
    assert.deepEqual(docAddress("https://docs.example.com/doc/12#caf%C3%A9", here), { id: 12, hash: "café" });
    for (const href of ["/doc/12/edit", "/doc/new", "/doc/0", "/doc/12?x=1", "https://elsewhere.example.com/doc/12", "mailto:a@example.com", "#reset", "/spaces/it"]) {
      assert.equal(docAddress(href, here)?.id === 12, false, href);
    }
  });
  test("a deck's questions are left out of what is sent; a code sample that shows one stays", () => {
    assert.equal(withoutQuizzes("# One\n\n:::quiz\n? Which\n* Right\n- Wrong\n:::\n\nAfter\n\n```\n:::quiz\n```"), "# One\n\n\nAfter\n\n```\n:::quiz\n```");
  });
  test("a replaced picture's address says so", () => {
    const rule = replacedFiles({ 7: 99 })!;
    assert.equal(rule("/api/attachments/7", { tagName: "img", attribute: "src" }), "/api/attachments/7?v=99");
    assert.equal(rule("/api/attachments/7", { tagName: "a", attribute: "href" }), "/api/attachments/7");
    assert.equal(replacedFiles({}), undefined);
  });
});

describe("the panel", () => {
  test("a click on a link in the text opens the document, adds one entry, and Back closes it with the focus on the link", async () => {
    await arrive();
    assert.equal(await click(at("l12")), false, "the click is taken");
    await settled();
    assert.match(panel()!.textContent!, /Reset a password/);
    assert.match(panel()!.textContent!, /SOP · Updated .* by Mia Chen · 2 min read/);
    assert.ok(panel()!.querySelector("article.doc-read h3"), "the text under the title");
    assert.equal(byName("Open in full")!.getAttribute("href"), "/doc/12");
    assert.deepEqual(writes, ["pushState /doc/10"]);
    await act(back);
    await settle();
    assert.equal(panel(), null);
    assert.ok(document.activeElement === at("l12"));
    assert.equal(address(), "/doc/10");
  });

  test("a link in it goes on in the same panel, with a way back, and adds no entry", async () => {
    await arrive();
    await click(at("l12"));
    await settled();
    assert.equal(byName("Back to the document before"), null);
    await click([...panel()!.querySelectorAll("article a")].find((a) => a.textContent === "Accounts")!);
    await settled();
    assert.match(panel()!.querySelector("h2")!.textContent!, /Accounts/);
    assert.match(panel()!.textContent!, /Open it in full to do that\./, "it can't be confirmed here");
    assert.deepEqual(writes, ["pushState /doc/10", "replaceState /doc/10"]);
    await click(byName("Back to the document before"));
    assert.match(panel()!.querySelector("h2")!.textContent!, /Reset a password/);
    assert.equal(calls.filter((c) => c.includes("/12/")).length, 1, "not asked for twice");
    await act(back);
    await settle();
    assert.equal(panel(), null, "one Back from anywhere in it");
  });

  test("Escape and Close put it away and take its entry with them", async () => {
    await arrive();
    for (const how of ["Escape", "Close"]) {
      await click(at("l12"));
      await settled();
      const entries = window.history.length;
      if (how === "Close") await click(byName("Close"));
      else await act(async () => void document.dispatchEvent(new (dom.window as any).KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
      await settle(60);
      assert.equal(panel(), null, how);
      assert.equal((window.history.state as Record<string, unknown>)?.compassBeside, undefined, `${how}: on the entry from before`);
      assert.equal(window.history.length, entries);
      assert.ok(document.activeElement === at("l12"), how);
    }
  });

  test("another document marked with data-doc-link opens it too; a link outside the text doesn't", async () => {
    await arrive();
    await click(at("marked"));
    await settled();
    assert.match(panel()!.textContent!, /Accounts/);
    await act(back);
    await settle();
    assert.equal(await click(at("outside")), true);
    assert.equal(panel(), null);
  });

  test("every other click is the browser's: new tab, new window, another page of the document, its own heading, another site", async () => {
    await arrive();
    for (const init of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { button: 1 }]) assert.equal(await click(at("l12"), init), true, JSON.stringify(init));
    for (const id of ["edit", "tab", "self", "far"]) assert.equal(await click(at(id)), true, id);
    assert.equal(panel(), null);
    assert.deepEqual(writes, []);
  });

  test("a document they can't open says what its page says, with no way in", async () => {
    await arrive();
    await click(at("gone"));
    await settled();
    assert.match(panel()!.textContent!, /Page not found/);
    assert.match(panel()!.textContent!, /in a space you can’t see/);
    assert.equal(byName("Open in full"), null);
  });

  test("the heading a link asks for is the one it opens at, and a heading of its own stays in the panel", async () => {
    await arrive();
    const tops: string[] = [];
    const was = dom.window.HTMLElement.prototype.getBoundingClientRect;
    dom.window.HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
      if (/^H\d$/.test(this.tagName) && this.closest("article")) tops.push(this.textContent!);
      return was.call(this);
    };
    try {
      await click(at("l12h"));
      await settled();
      assert.deepEqual([...new Set(tops)], ["Reset it"]);
      tops.length = 0;
      assert.equal(byName("Open in full")!.getAttribute("href"), "/doc/12#reset-it");
      assert.equal(await click([...panel()!.querySelectorAll("article a")].find((a) => a.textContent === "the check")!), false);
      assert.deepEqual(tops, ["Check who it is"]);
      assert.equal(window.location.hash, "");
    } finally {
      dom.window.HTMLElement.prototype.getBoundingClientRect = was;
    }
  });

  test("its headings have no id of their own, and copy the address of the document they are in", async () => {
    await arrive();
    await click(at("l12"));
    await settled();
    assert.equal(panel()!.querySelectorAll("article :is(h1, h2, h3, h4)[id]").length, 0);
    let copied = "";
    Object.defineProperty(globalThis.navigator, "clipboard", { value: { writeText: async (t: string) => void (copied = t) }, configurable: true });
    await click([...panel()!.querySelectorAll("article h3")].find((h) => h.textContent === "Reset it")!.querySelector("button"));
    assert.equal(copied, `${window.location.origin}/doc/12#reset-it`);
  });

  test("a link in it to the page under it closes the panel", async () => {
    await arrive();
    await click(at("l12"));
    await settled();
    assert.equal(await click([...panel()!.querySelectorAll("article a")].find((a) => a.textContent === "the page before")!), false);
    await settle(60);
    assert.equal(panel(), null);
  });

  test("on a phone it is a sheet over the page, which is out of reach meanwhile", async () => {
    phone = true;
    await arrive();
    await click(at("l12"));
    await settled();
    assert.equal(panel()!.getAttribute("aria-modal"), "true");
    assert.ok(at("main")!.hasAttribute("inert"));
    await act(back);
    await settle();
    assert.equal(at("main")!.hasAttribute("inert"), false);
    assert.ok(document.activeElement === at("l12"));
  });
});
