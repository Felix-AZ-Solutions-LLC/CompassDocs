// The waiting file tray (components/WaitingFileTray, 1.29.1) in jsdom: it
// shows what the bell brings, takes a file by drop, by paste anywhere on the
// page and by the shared list's rules, keeps a refusal in place, says how it
// ended with Undo on a document, and leaves other boxes and fields alone.
// The look and the real browser events are e2e/mcp-files.spec.ts.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/waiting-file-tray.test.ts

import { dom } from "./support/dom";
import { afterEach, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { WaitingFileTray } from "../src/components/WaitingFileTray";
import { announceWaitingFiles, type WaitingFile } from "../src/lib/file-requests-shared";

const g = globalThis as unknown as Record<string, unknown>;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.self ??= g.window; // next/link reads it
g.ResizeObserver ??= class {
  observe() {}
  disconnect() {}
};

let root: Root | null = null;
let refreshed = 0;
let calls: { url: string; method: string; file?: string }[] = [];
let respond: (url: string, method: string) => Response;
let toasts: any[] = [];
const onToast = (e: Event) => toasts.push((e as CustomEvent).detail);
const realFetch = globalThis.fetch;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const ask = (id: number, filename: string, extra: Partial<WaitingFile> = {}): WaitingFile => ({
  id,
  filename,
  target: "Supplier quotes",
  target_url: "/doc/7",
  outcome: "It is added to the page's attachments.",
  note: "",
  max_mb: 1,
  expires_at: new Date(Date.now() + 3_000_000).toISOString(),
  ...extra,
});

const tray = () => document.querySelector('[data-testid="waiting-file"]');
const settle = () => act(() => new Promise((r) => setTimeout(r, 15)));
function mount(initial: WaitingFile[]) {
  root = createRoot(document.body.appendChild(document.createElement("div")));
  const router = { refresh: () => refreshed++, push() {}, replace() {}, back() {}, forward() {}, prefetch() {} };
  act(() => root!.render(React.createElement(AppRouterContext.Provider, { value: router as never }, React.createElement("input", { id: "field" }), React.createElement(WaitingFileTray, { initial }))));
}
function transfer(files: File[], text = "") {
  return { types: ["Files"], items: null, files, getData: (t: string) => (t === "text/plain" ? text : ""), dropEffect: "" };
}
function fire(type: string, data: object, target: EventTarget) {
  const e = new dom.window.Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(e, type === "paste" ? "clipboardData" : "dataTransfer", { value: data });
  act(() => void target.dispatchEvent(e as unknown as Event));
  return e;
}

beforeEach(() => {
  calls = [];
  toasts = [];
  refreshed = 0;
  respond = () => json(200, {});
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    const f = init.body instanceof FormData ? (init.body.get("file") as File) : null;
    calls.push({ url: String(url), method: init.method ?? "GET", ...(f ? { file: f.name } : {}) });
    return respond(String(url), init.method ?? "GET");
  }) as typeof fetch;
  window.addEventListener("cdc:toast", onToast);
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
  window.removeEventListener("cdc:toast", onToast);
  globalThis.fetch = realFetch;
});

describe("the waiting file tray", () => {
  test("nothing waiting: no box and no request; the bell brings one, announced, without taking the focus", () => {
    mount([]);
    assert.equal(tray(), null);
    assert.deepEqual(calls, []);
    act(() => announceWaitingFiles([ask(1, "quote.pdf"), ask(2, "b.pdf")]));
    assert.match(tray()!.textContent!, /quote\.pdf, for Supplier quotes/);
    assert.match(tray()!.textContent!, /1 more after this one\./);
    assert.match(document.querySelector('[aria-live="polite"][data-testid="waiting-file-said"]')!.textContent!, /Claude is waiting for quote\.pdf, for Supplier quotes\./);
    assert.equal(document.activeElement, document.body);
  });

  test("a drop goes up; the next one follows; the notice has Undo, which takes the file off again", async () => {
    respond = (url) => (url.endsWith("/undo") ? json(200, { ok: true }) : json(200, { ok: true, added: "quote.pdf", message: "quote.pdf is on “Supplier quotes”.", undo_attachment: 44 }));
    mount([ask(1, "quote.pdf"), ask(2, "b.pdf")]);
    fire("drop", transfer([new File(["x"], "quote.pdf")]), tray()!);
    await settle();
    assert.deepEqual(calls, [{ url: "/api/file-requests/1", method: "POST", file: "quote.pdf" }]);
    assert.match(tray()!.textContent!, /b\.pdf/);
    assert.equal(refreshed, 1);
    assert.equal(toasts.length, 1);
    assert.deepEqual([toasts[0].text, toasts[0].action.label], ["quote.pdf is on “Supplier quotes”.", "Undo"]);
    await act(() => toasts[0].action.onClick({ refresh: () => {} }));
    assert.deepEqual(calls.at(-1), { url: "/api/attachments/44/undo", method: "POST" });
    assert.equal(toasts.at(-1).text, "quote.pdf was taken off the page.");
  });

  test("on a ticket the notice has no Undo", async () => {
    respond = () => json(200, { ok: true, added: "quote.pdf", message: "quote.pdf is on ticket #12 as an internal note." });
    mount([ask(1, "quote.pdf", { target: "ticket #12" })]);
    fire("drop", transfer([new File(["x"], "quote.pdf")]), tray()!);
    await settle();
    assert.equal(tray(), null);
    assert.equal(toasts[0].action, undefined);
  });

  test("a refusal stays in the box with its reason; too big is said before anything goes up", async () => {
    respond = () => json(400, { error: "That file is named like a picture but isn't one." });
    mount([ask(1, "shot.png")]);
    fire("drop", transfer([new File(["x"], "shot.png")]), tray()!);
    await settle();
    assert.match(tray()!.querySelector('[role="alert"]')!.textContent!, /isn't one/);
    fire("drop", transfer([new File([new Uint8Array(1024 * 1024 + 1)], "big.png")]), tray()!);
    await settle();
    assert.match(tray()!.querySelector('[role="alert"]')!.textContent!, /too big/);
    assert.equal(calls.length, 1);
    assert.ok([...tray()!.querySelectorAll("button")].some((b) => b.textContent === "Choose a file"), "another try is right there");
  });

  test("a paste anywhere counts, once, under the name asked for; not in a field, not text, not what another box took", async () => {
    respond = () => json(200, { ok: true, added: "error.png", message: "error.png is on “Supplier quotes”." });
    mount([ask(1, "error.png")]);
    const shot = () => new File(["x"], "image.png", { type: "image/png" });
    fire("paste", transfer([shot()]), document.getElementById("field")!);
    fire("paste", transfer([shot()], "a table"), document.body);
    const other = document.body.appendChild(document.createElement("div"));
    other.addEventListener("paste", (e) => e.preventDefault());
    fire("paste", transfer([shot()]), other);
    await settle();
    assert.deepEqual(calls, []);
    fire("paste", transfer([shot()]), document.body);
    await settle();
    assert.deepEqual(calls, [{ url: "/api/file-requests/1", method: "POST", file: "error.png" }]);
  });

  test("a paste inside the box is taken once, not twice", async () => {
    respond = () => json(200, { ok: true, added: "error.png", message: "In." });
    mount([ask(1, "error.png")]);
    fire("paste", transfer([new File(["x"], "image.png", { type: "image/png" })]), tray()!.querySelector("h2")!);
    await settle();
    assert.equal(calls.length, 1);
  });

  test("Dismiss tells the server and goes", async () => {
    mount([ask(1, "quote.pdf")]);
    act(() => (tray()!.querySelector('[aria-label^="Dismiss"]') as HTMLButtonElement).click());
    await settle();
    assert.equal(tray(), null);
    assert.deepEqual(calls, [{ url: "/api/file-requests/1", method: "DELETE" }]);
  });

  test("while a file goes up, a list from the bell doesn't take the box away", async () => {
    let finish!: (r: Response) => void;
    respond = () => new Promise<Response>((r) => (finish = r)) as unknown as Response;
    mount([ask(1, "quote.pdf")]);
    fire("drop", transfer([new File(["x"], "quote.pdf")]), tray()!);
    act(() => announceWaitingFiles([]));
    assert.ok(tray());
    assert.equal((tray()!.querySelector('[aria-label^="Dismiss"]') as HTMLButtonElement).disabled, true);
    finish(json(200, { ok: true, added: "quote.pdf", message: "In." }));
    await settle();
    assert.equal(tray(), null);
  });
});
