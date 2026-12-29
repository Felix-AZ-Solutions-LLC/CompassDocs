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
    const page = () => React.createElement(DraftOwner, { owner: contactDrafts(7), clock: "browser", children: React.createElement(PortalReply, { number: 1042, limits: { files: 5, mb: 10 } }) });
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
    assert.equal(again.querySelector('[data-testid="reply-sent"]')!.textContent!.trim(), "Sent. We'll email you when there's a reply.");
    assert.equal(again.querySelector('[data-testid="reply-sent"]')!.getAttribute("role"), "status");
    assert.equal(Object.values({ ...dom.window.localStorage }).some((v) => String(v).includes("third floor")), false);
  });

  test("another customer who signs in on the same browser is never shown it", async () => {
    g.fetch = async () => new Response(JSON.stringify({ error: "Sign in again." }), { status: 401, headers: { "content-type": "application/json" } });
    const page = (id: number) => React.createElement(DraftOwner, { owner: contactDrafts(id), clock: "browser", children: React.createElement(PortalReply, { number: 1042, limits: { files: 5, mb: 10 } }) });
    const host = mount(page(7));
    type(host.querySelector("textarea")!, "My private words.");
    await act(async () => {
      host.querySelector("form")!.dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 20));
    });
    unmount();
    const other = mount(page(8));
    assert.equal(other.querySelector('[data-testid="draft-offer"]'), null);
    assert.ok(!document.body.textContent!.includes("My private words."));
  });

  test("a solved request says that replying opens it again, and then that it did", async () => {
    g.fetch = async () => new Response(JSON.stringify({ status: "open" }), { status: 201, headers: { "content-type": "application/json" } });
    const host = mount(React.createElement(PortalReply, { number: 1042, limits: { files: 5, mb: 10 }, solved: true }));
    assert.match(host.textContent!, /This request is solved\. Replying opens it again\./);
    type(host.querySelector("textarea")!, "It came back.");
    await act(async () => {
      host.querySelector("form")!.dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 20));
    });
    assert.match(host.querySelector('[data-testid="reply-sent"]')!.textContent!, /Sent\. Your request is open again\./);
    type(host.querySelector("textarea")!, "And");
    assert.equal(host.querySelector('[data-testid="reply-sent"]')!.textContent, "");
  });

  test("a browser that keeps nothing doesn't send the person away with the reply", async () => {
    g.fetch = async () => new Response(JSON.stringify({ error: "Sign in again." }), { status: 401, headers: { "content-type": "application/json" } });
    // No owner: nothing may be kept, as with blocked storage.
    const host = mount(React.createElement(PortalReply, { number: 1042, limits: { files: 5, mb: 10 } }));
    type(host.querySelector("textarea")!, "Only here.");
    await act(async () => {
      host.querySelector("form")!.dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 20));
    });
    assert.equal(host.querySelector("textarea")!.value, "Only here.");
    assert.match(host.textContent!, /Copy it first, then sign in again/);
  });
});

describe("files with a message", () => {
  const file = (name: string, size: number) => new dom.window.File([new Uint8Array(size)], name) as unknown as File;
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  test("small ones go in its form; larger ones ahead in parts, once, however often it is tried", async () => {
    const { portalSend } = await import("../src/components/helpdesk/portal/client");
    const calls: { url: string; method: string; form?: FormData }[] = [];
    let answer = json({ error: "Not now." }, 500);
    let next = 40;
    g.fetch = async (url: string, init: RequestInit) => {
      const method = init.method ?? "GET";
      calls.push({ url, method, form: init.body instanceof dom.window.FormData ? (init.body as unknown as FormData) : undefined });
      if (url.endsWith("/files/parts")) return json({ upload: `u${next}`, part_bytes: 8 * 1024 * 1024 }, 201);
      if (method === "PUT") {
        const at = Number(new URL(url, "http://x").searchParams.get("offset"));
        const got = at + (init.body as Blob).size;
        return got >= 9 * 1024 * 1024 ? json({ got, attachment: { id: next++, name: "a", size: got, type: "" } }, 201) : json({ got });
      }
      return answer.clone();
    };
    g.XMLHttpRequest = undefined;
    const small = await portalSend("/m", new dom.window.FormData() as unknown as FormData, [file("a.txt", 10)], "No.", () => {});
    assert.equal(small.ok, false);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].form!.getAll("files").length, 1);

    calls.length = 0;
    const big = [file("one.pdf", 9 * 1024 * 1024), file("two.pdf", 9 * 1024 * 1024)];
    const seen: number[] = [];
    const go = () => portalSend("/m", new dom.window.FormData() as unknown as FormData, big, "No.", (n) => seen.push(n));
    assert.equal((await go()).ok, false);
    assert.deepEqual(calls.map((c) => c.method), ["POST", "PUT", "PUT", "POST", "PUT", "PUT", "POST"]);
    assert.equal(calls.at(-1)!.form!.get("file_ids"), "[40,41]");
    assert.equal(calls.at(-1)!.form!.getAll("files").length, 0);
    assert.equal(seen.at(-1), 18 * 1024 * 1024);
    assert.deepEqual(seen, [...seen].sort((a, b) => a - b), "the bar never goes back");
    calls.length = 0;
    answer = json({ status: "open" }, 201);
    assert.equal((await go()).ok, true);
    assert.deepEqual(calls.map((c) => c.url), ["/m"], "nothing goes up twice");
  });
});
