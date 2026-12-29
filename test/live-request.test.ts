// An open request that updates by itself (1.29.7, components/helpdesk/help/
// live-request): how often it asks, that a hidden tab asks nothing, that it
// loads only when the mark moved, and that the reply box stays where it is.
// Rendered in jsdom.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/live-request.test.ts

import { dom } from "./support/dom";
import { afterEach, beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { KeepReplyPlace, NewReply, nextAsk, useRequestVersion, type LiveMessage } from "../src/components/helpdesk/help/live-request";
import { messageAnchor } from "../src/components/helpdesk/help/message-anchor";

const g = globalThis as unknown as Record<string, unknown>;
g.IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let host: HTMLElement;
let visible = "visible";
Object.defineProperty(dom.window.document, "visibilityState", { get: () => visible, configurable: true });

beforeEach(() => {
  visible = "visible";
  mock.timers.enable({ apis: ["setTimeout"] });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  mock.timers.reset();
});

const pass = (ms: number) =>
  act(async () => {
    mock.timers.tick(ms);
    for (let i = 0; i < 8; i++) await Promise.resolve();
  });
const show = (v: "visible" | "hidden") =>
  act(async () => {
    visible = v;
    document.dispatchEvent(new dom.window.Event("visibilitychange"));
    for (let i = 0; i < 8; i++) await Promise.resolve();
  });

function Page({ version, onChange }: { version: string; onChange: () => void }) {
  useRequestVersion("/v", version, onChange);
  return null;
}

describe("asking", () => {
  test("every 15 seconds at first, two minutes at most, never all tabs together", () => {
    assert.equal(nextAsk(0, 0.5), 15_000);
    assert.equal(nextAsk(14, 0.5), 15_000);
    assert.equal(nextAsk(15, 0.5), 30_000);
    assert.equal(nextAsk(20, 0.5), 60_000);
    assert.equal(nextAsk(1000, 0.5), 120_000);
    assert.ok(nextAsk(0, 0) < nextAsk(0, 1));
  });

  test("loads only when the mark moved, once for each; a hidden tab asks nothing and asks at once when shown", async () => {
    let v = "a";
    let asked = 0;
    let loads = 0;
    g.fetch = async () => (asked++, new Response(JSON.stringify({ v }), { status: 200 }));
    act(() => root.render(React.createElement(Page, { version: "a", onChange: () => loads++ })));
    await pass(20_000);
    assert.deepEqual([asked, loads], [1, 0]);
    v = "b";
    await pass(20_000);
    assert.deepEqual([asked, loads], [2, 1]);
    await pass(20_000);
    assert.deepEqual([asked, loads], [3, 1], "the page couldn't load it: not asked for again and again");
    act(() => root.render(React.createElement(Page, { version: "b", onChange: () => loads++ })));
    await show("hidden");
    await pass(600_000);
    assert.equal(asked, 3);
    v = "c";
    await show("visible");
    assert.deepEqual([asked, loads], [4, 2]);
  });

  test("signed out, or no longer theirs: it stops; a server that restarts doesn't stop it", async () => {
    let status = 503;
    let asked = 0;
    g.fetch = async () => (asked++, new Response("{}", { status }));
    act(() => root.render(React.createElement(Page, { version: "a", onChange: () => assert.fail("nothing changed") })));
    await pass(20_000);
    status = 401;
    await pass(20_000);
    await pass(600_000);
    assert.equal(asked, 2);
  });
});

describe("a reply arrives", () => {
  const said = () => host.querySelector('[data-testid="new-reply"]')!.textContent;
  const render = (messages: LiveMessage[]) => act(() => root.render(React.createElement(NewReply, { messages })));
  const them = { id: 1, mine: false, author: "Priya" };

  test("it is said for somebody else's, not for one's own nor for what was there already", () => {
    render([them]);
    assert.equal(said(), "");
    render([them, { id: 2, mine: true, author: "You" }]);
    assert.equal(said(), "");
    render([them, { id: 2, mine: true, author: "You" }, { id: 3, mine: false, author: "Priya" }]);
    assert.equal(said(), "New reply from Priya.");
  });

  test("the box somebody is typing in stays where it is, with its text", () => {
    let above = 100;
    const scroller = document.documentElement;
    scroller.scrollTop = 40;
    const rect = dom.window.Element.prototype.getBoundingClientRect;
    dom.window.Element.prototype.getBoundingClientRect = function () {
      return { top: above, bottom: above + 50 } as DOMRect;
    };
    const page = (watch: number) => React.createElement(KeepReplyPlace, { watch, children: React.createElement("textarea", { defaultValue: "Half a sen" }) });
    try {
      act(() => root.render(page(1)));
      const box = host.querySelector("textarea")!;
      box.focus();
      // The change itself pushes it down: measured before, and after.
      const measured = [100, 180];
      dom.window.Element.prototype.getBoundingClientRect = function () {
        above = measured.shift() ?? above;
        return { top: above, bottom: above + 50 } as DOMRect;
      };
      act(() => root.render(page(2)));
      assert.equal(scroller.scrollTop, 120);
      assert.equal(host.querySelector("textarea"), box);
      assert.equal(document.activeElement, box);
      act(() => root.render(page(2)));
      assert.equal(scroller.scrollTop, 120, "nothing new: nothing moves");
    } finally {
      dom.window.Element.prototype.getBoundingClientRect = rect;
    }
  });

  test("messages can be linked to", () => assert.equal(messageAnchor(7), "message-7"));
});
