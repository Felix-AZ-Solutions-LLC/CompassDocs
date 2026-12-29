// What a list keeps in the address (lib/list-params, lib/use-list-state, 1.29.0): old and bad values fall back,
// a plain list has a plain address, typing follows once it pauses, and Back is taken over.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/list-state.test.ts

import { dom } from "./support/dom";
import { Address, address, back, visit, writes } from "./support/next-address";
import { afterEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { TYPING_PAUSE_MS, day, flag, ids, matching, oneOf, openRow, someOf, sortBy, text, useListParam, whole, withParams } from "../src/lib/use-list-state";

(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe("list-params", () => {
  test("a bad or old value is the default, and the default stays out of the address", () => {
    const tab = oneOf(["queue", "sent"], "queue");
    assert.equal(tab.read("sent"), "sent");
    assert.equal(tab.read("gone"), "queue");
    assert.equal(tab.read(null), "queue");
    assert.equal(tab.write("queue"), null);
    assert.equal(tab.write("sent"), "sent");
    assert.equal(whole().read("-3"), 0);
    assert.equal(whole().read("2e9"), 0);
    assert.equal(whole(0, 10).read("11"), 0);
    assert.equal(whole().read("7"), 7);
    assert.equal(whole().write(0), null);
    assert.equal(openRow().read("0"), null);
    assert.equal(openRow().read("12"), 12);
    assert.equal(openRow().write(null), null);
    assert.equal(flag().read("yes"), false);
    assert.equal(flag().read("1"), true);
    assert.equal(flag(true).write(false), "0");
    assert.equal(day().read("2026-13-01"), "");
    assert.equal(day().read("2026-12-29"), "2026-12-29");
    assert.equal(matching(/^[a-z_]+$/).read("a b"), "");
    assert.equal(text().read("x".repeat(500)).length, 200);
    assert.equal(text().write("  "), null);
    assert.equal(text().write("van "), "van ");
  });

  test("a sort is its column, with a minus the other way", () => {
    const s = sortBy(["title", "updated"], { key: "updated", dir: -1 });
    assert.deepEqual(s.read(null), { key: "updated", dir: -1 });
    assert.deepEqual(s.read("title"), { key: "title", dir: 1 });
    assert.deepEqual(s.read("-title"), { key: "title", dir: -1 });
    assert.deepEqual(s.read("updated"), { key: "updated", dir: 1 });
    assert.deepEqual(s.read("-password"), { key: "updated", dir: -1 });
    assert.equal(s.write({ key: "updated", dir: -1 }), null);
    assert.equal(s.write({ key: "title", dir: -1 }), "-title");
  });

  test("several of a set keep the set's order, and none is said", () => {
    const s = someOf(["a", "b", "c"], ["a", "b"]);
    assert.deepEqual(s.read("c.a.zzz"), ["a", "c"]);
    assert.deepEqual(s.read("zzz"), ["a", "b"]);
    assert.deepEqual(s.read("none"), []);
    assert.equal(s.write(["b", "a"]), null);
    assert.equal(s.write([]), "none");
    assert.equal(someOf(["a"]).write([]), null);
  });

  test("rows opened by hand", () => {
    assert.deepEqual(ids().read("4.17"), [4, 17]);
    assert.deepEqual(ids().read("4,17"), []);
    assert.deepEqual(ids(2).read("1.2.3"), [2, 3]);
    assert.equal(ids().write([4, 17]), "4.17");
    assert.equal(ids().write([]), null);
  });

  test("other parameters stay", () => {
    assert.equal(withParams("?focus=3&q=x", { q: null, tab: "sent" }), "?focus=3&tab=sent");
    assert.equal(withParams("?q=x", { q: null }), "");
  });
});

const TAB = oneOf(["queue", "sent"], "queue");
let root: Root | null = null;
let list: { tab: string; q: string; setTab: (t: "queue" | "sent") => void; setQ: (q: string) => void; renders: number };
function List({ go }: { go?: (href: string) => void }) {
  const [tab, setTab] = useListParam("tab", TAB, { clears: ["q"], go });
  const [q, setQ] = useListParam("q", text(), { clears: ["page"], go });
  list = { tab, q, setTab, setQ, renders: (list?.renders ?? 0) + 1 };
  return React.createElement("p", null, `${tab}/${q}`);
}
const page = (props: { go?: (href: string) => void } = {}) => React.createElement(Address, null, React.createElement(List, props));
function open(url: string, props = {}) {
  act(() => visit(url));
  writes.length = 0;
  root = createRoot(document.body.appendChild(document.createElement("div")));
  act(() => root!.render(page(props)));
}
const pause = (ms = TYPING_PAUSE_MS + 40) => act(() => new Promise((r) => setTimeout(r, ms)));

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

describe("useListParam", () => {
  test("the server's first render is the address's", () => {
    visit("/list?tab=sent&q=van");
    assert.match(renderToString(page()), /sent\/van/);
    visit("/list?tab=nope");
    assert.match(renderToString(page()), /queue\//);
  });

  test("a tab replaces the address at once, starts its own filter over and leaves the rest", () => {
    open("/list?focus=3&q=van");
    const entries = dom.window.history.length;
    act(() => list.setTab("sent"));
    assert.equal(address(), "/list?focus=3&tab=sent");
    assert.equal(list.q, "", "the other tab's filter doesn't carry over");
    act(() => list.setTab("queue"));
    assert.equal(address(), "/list?focus=3");
    assert.equal(dom.window.history.length, entries, "Back leaves the list");
  });

  test("typing is shown at once and written once it pauses", async () => {
    open("/list?page=4");
    for (const t of ["v", "va", "van"]) act(() => list.setQ(t));
    assert.equal(list.q, "van");
    assert.deepEqual(writes, ["replaceState /list"], "the page number starts over at once");
    await pause();
    assert.deepEqual(writes.slice(1), ["replaceState /list?q=van"], "one write for the word");
    act(() => list.setQ("vans"));
    act(() => list.setTab("sent"));
    await pause();
    assert.equal(address(), "/list?tab=sent", "a tab chosen mid-word drops the word");
    assert.equal(list.q, "");
  });

  test("a click mid-word writes it first, so the row's page has the filtered list behind it", async () => {
    open("/list");
    act(() => list.setQ("van"));
    act(() => document.body.click());
    assert.equal(address(), "/list?q=van");
    await pause();
    assert.equal(writes.length, 1);
  });

  test("leaving mid-word never writes on the next page", async () => {
    open("/list");
    act(() => list.setQ("van"));
    act(() => root!.unmount());
    root = null;
    visit("/doc/3");
    await pause();
    assert.equal(address(), "/doc/3");
  });

  test("Back between two addresses of one list, and a link to the plain one, are taken over", async () => {
    open("/list?q=van");
    act(() => visit("/list"));
    assert.equal(list.q, "");
    await act(() => back());
    assert.equal(address(), "/list?q=van");
    assert.equal(list.q, "van");
  });

  test("typing on while an earlier write lands is not undone", async () => {
    open("/list");
    act(() => list.setQ("v"));
    await pause();
    act(() => list.setQ("va"));
    act(() => list.setTab("queue"));
    assert.equal(list.q, "va");
    await pause();
    assert.equal(address(), "/list?q=va");
  });

  test("a list the server filters: one address at a time, each on top of the last asked for", async () => {
    const asked: string[] = [];
    open("/list?page=2", { go: (href: string) => asked.push(href) });
    act(() => list.setTab("sent"));
    act(() => list.setQ("van"));
    await pause();
    assert.deepEqual(asked, ["/list?page=2&tab=sent", "/list?tab=sent&q=van"]);
    assert.equal(address(), "/list?page=2", "the router moves the address when the rows are here");
    act(() => list.setQ("vans"));
    act(() => dom.window.history.replaceState(null, "", "/list?tab=sent&q=van"));
    assert.equal(list.q, "vans", "the earlier answer doesn't take the letters back");
    assert.equal(list.tab, "sent");
  });
});
