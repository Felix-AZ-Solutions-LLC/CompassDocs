// The customer portal's reply box (1.29.0, "Nothing gets lost"). Pressing
// Send after the session ended goes to sign-in: the reply must still be
// there afterwards. Rendered in jsdom, with the server's answer stubbed.
//
// Run: npm run test:integration (this file needs no DATABASE_URL).

import { dom } from "./support/dom";
import { afterEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { DraftOwner } from "../src/components/drafts/DraftOwner";
import { contactDrafts } from "../src/lib/drafts";
import { PortalReply } from "../src/components/helpdesk/portal/PortalReply";

const g = globalThis as unknown as Record<string, unknown>;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.localStorage = dom.window.localStorage;
g.FormData = dom.window.FormData;
g.File = dom.window.File;

const router = { refresh() {}, push() {}, replace() {}, back() {}, forward() {}, prefetch() {} };
let root: Root | null = null;

function mount(node: React.ReactNode): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(React.createElement(AppRouterContext.Provider, { value: router as never }, node)));
  return host;
}

function unmount() {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
}

function type(box: HTMLTextAreaElement, text: string) {
  const set = Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, "value")!.set!;
  act(() => {
    set.call(box, text);
    box.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  });
}

function click(host: HTMLElement, label: string) {
  const b = [...host.querySelectorAll("button")].find((x) => x.textContent === label);
  assert.ok(b, label);
  act(() => b.click());
}

afterEach(() => {
  if (root) unmount();
  dom.window.localStorage.clear();
});

describe("portal reply", () => {
  test("Send after the session ended keeps the reply in this browser", async () => {
    g.fetch = async () => new Response(JSON.stringify({ error: "Sign in again." }), { status: 401, headers: { "content-type": "application/json" } });
    const page = () => React.createElement(DraftOwner, { owner: contactDrafts(7), clock: "browser", children: React.createElement(PortalReply, { number: 1042 }) });
    const host = mount(page());
    type(host.querySelector("textarea")!, "The printer is on the third floor.");
    await act(async () => {
      host.querySelector("form")!.dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 20));
    });
    unmount();
    const kept = Object.values({ ...dom.window.localStorage }).join("\n");
    assert.match(kept, /The printer is on the third floor\./);

    // Back from signing in: it is offered, and Restore puts it in the box.
    const again = mount(page());
    assert.equal(again.querySelector("textarea")!.value, "");
    assert.match(again.querySelector('[data-testid="draft-offer"]')!.textContent!, /We kept what you wrote at .+Restore.*Discard/);
    click(again, "Restore");
    assert.equal(again.querySelector("textarea")!.value, "The printer is on the third floor.");
    assert.equal(again.querySelector('[data-testid="draft-offer"]'), null);

    // Sent this time: nothing is kept any more.
    g.fetch = async () => new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } });
    await act(async () => {
      again.querySelector("form")!.dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 20));
    });
    assert.equal(again.querySelector("textarea")!.value, "");
    assert.equal(Object.values({ ...dom.window.localStorage }).some((v) => String(v).includes("third floor")), false);
  });

  test("a browser that keeps nothing doesn't send the person away with the reply", async () => {
    g.fetch = async () => new Response(JSON.stringify({ error: "Sign in again." }), { status: 401, headers: { "content-type": "application/json" } });
    // No owner: nothing may be kept, as with blocked storage.
    const host = mount(React.createElement(PortalReply, { number: 1042 }));
    type(host.querySelector("textarea")!, "Only here.");
    await act(async () => {
      host.querySelector("form")!.dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 20));
    });
    assert.equal(host.querySelector("textarea")!.value, "Only here.");
    assert.match(host.textContent!, /Copy it first, then sign in again/);
  });
});
