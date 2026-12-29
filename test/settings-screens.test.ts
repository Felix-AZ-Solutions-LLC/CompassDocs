// The Settings screens in the browser (1.29.14): the front page and its search.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/settings-screens.test.ts

import { dom } from "./support/dom";
import { Address, address, visit } from "./support/next-address";
import { afterEach, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { DialogHost } from "../src/components/Dialog";
import { ToastHost } from "../src/components/Toasts";
import { SettingsHome } from "../src/components/SettingsHome";
import type { AttentionItem } from "../src/lib/settings-home-shared";

const g = globalThis as unknown as Record<string, unknown>;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.self = globalThis;
for (const k of ["localStorage", "sessionStorage"]) Object.defineProperty(globalThis, k, { value: (dom.window as never)[k], configurable: true });
Object.defineProperty(globalThis, "location", { value: dom.window.location, configurable: true });

type Call = { method: string; url: string; body: any };
let calls: Call[] = [];
let answer: (c: Call) => { status?: number; body: unknown } | undefined = () => undefined;
g.fetch = async (url: string, init?: RequestInit) => {
  const c = { method: init?.method ?? "GET", url, body: typeof init?.body === "string" ? JSON.parse(init.body) : init?.body };
  calls.push(c);
  const a = answer(c) ?? { body: {} };
  return new Response(JSON.stringify(a.body), { status: a.status ?? 200 });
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
  const page = React.createElement(AppRouterContext.Provider, { value: router as never }, React.createElement(Address, null, el, React.createElement(DialogHost), React.createElement(ToastHost)));
  document.body.innerHTML = `<div>${renderToString(page)}</div>`;
  const mismatches: unknown[] = [];
  act(() => void (root = hydrateRoot(document.body.firstElementChild as HTMLElement, page, { onRecoverableError: (e) => mismatches.push(e) })));
  await settle();
  assert.deepEqual(mismatches, [], "hydrates as the server drew it");
}
const text = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const all = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)];
const click = async (el: Element | null | undefined) => {
  assert.ok(el, "something to press");
  await act(async () => void el!.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true })));
  await settle();
};
const byText = (sel: string, t: string | RegExp) => all(sel).find((e) => (typeof t === "string" ? text(e) === t : t.test(text(e))));
const type = async (el: Element, value: string) => {
  const proto = el.tagName === "TEXTAREA" ? dom.window.HTMLTextAreaElement.prototype : dom.window.HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
    el.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  });
  await settle();
};
const key = async (el: Element, k: string) => {
  await act(async () => void el.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true })));
  await settle();
};

beforeEach(() => {
  calls = [];
  pushed = [];
  answer = () => undefined;
});
afterEach(leave);

describe("the front page", () => {
  const mail: AttentionItem = { key: "mail_off", icon: "mail", title: "Email isn't set up", detail: "Reminders can't be sent.", href: "/admin/notifications/email", action: "Set up email", optional: true };
  const secret: AttentionItem = { key: "connection_x", icon: "key", serious: true, title: "Sign-in (Microsoft): expired", detail: "The secret.", href: "/admin/sso", action: "Renew" };
  const reach = { reachable: ["/admin/users", "/admin/notifications", "/admin/sso", "/admin/system"], desk: { caps: ["macros.manage_all"] } };
  const home = (extra: object = {}) => React.createElement(SettingsHome, { reach, attention: [secret, mail], used: ["/admin/users", "/desk/settings/macros", "/admin/spaces"], recent: [{ id: "1", at: "2026-12-01T10:00:00.000Z", who: "Tom", what: "Created macro", target: "VPN steps", href: "/desk/settings/macros" }], ...extra } as never);

  test("each thing has its one button, the first is the primary, and only the optional one can be hidden", async () => {
    await arrive("/admin", home());
    assert.deepEqual(all("h1").map(text), ["Settings"]);
    assert.deepEqual(all("h2").map(text), ["Needs attention", "Good places to start", "Recent changes"]);
    const rows = all("[data-attention]");
    assert.deepEqual(rows.map((r) => r.querySelector("a")!.getAttribute("href")), ["/admin/sso", "/admin/notifications/email"]);
    assert.match(text(rows[0]), /^Not working: Sign-in \(Microsoft\): expired/);
    assert.equal(rows[0].querySelector("button"), null);
    answer = () => ({ body: { ok: true } });
    await click(rows[1].querySelector("button"));
    assert.equal(all("[data-attention]").length, 1);
    assert.deepEqual(calls.at(-1), { method: "POST", url: "/api/settings/attention", body: { item: "mail_off", hidden: true } });
    await click(byText("button", "Undo"));
    assert.deepEqual(calls.at(-1)!.body, { item: "mail_off", hidden: false });
    assert.equal(all("[data-attention]").length, 2);
  });

  test("the usual pages leave out one this person may no longer open, and say whose a page is", async () => {
    await arrive("/admin", home());
    const tiles = all('[aria-labelledby="usual"] li').map(text);
    assert.deepEqual(tiles.slice(0, 2), ["Users", "MacrosDesk"]);
    assert.ok(!tiles.includes("Spaces"));
    assert.match(text(all('[aria-labelledby="recent"] li')[0]), /^Tom: created macro VPN steps/);
  });

  test("the search takes the page's place, finds both areas, and Enter opens the first", async () => {
    await arrive("/admin", home());
    const box = document.querySelector<HTMLInputElement>('input[aria-label="What do you want to change?"]')!;
    await type(box, "macros");
    assert.equal(all("[data-attention]").length, 0);
    const first = document.querySelector('ul[aria-label="Settings found"] a')!;
    assert.equal(first.getAttribute("href"), "/desk/settings/macros");
    assert.match(text(first), /Desk settings/);
    await key(box, "Enter");
    assert.deepEqual(pushed, ["/desk/settings/macros"]);
    await type(box, "newsletter");
    assert.match(text(document.querySelector("#main") ?? document.body), /No settings match “newsletter”/, "a page they can't open isn't found");
    await key(box, "Escape");
    assert.equal(box.value, "");
    assert.equal(all("[data-attention]").length, 2);
  });

  test("nothing waiting is one line; an update is asked for only when told to", async () => {
    await arrive("/admin", home({ attention: [], recent: [] }));
    assert.match(text(all('[aria-labelledby="attention"]')[0]), /Nothing needs you right now/);
    assert.equal(calls.length, 0);
    answer = () => ({ body: { item: { key: "update", icon: "update", title: "CompassDocs 9.9.9 is available", detail: "", href: "/admin/system#version", action: "See the update" } } });
    await arrive("/admin", home({ attention: [], askUpdate: true }));
    assert.deepEqual(calls.map((c) => c.url), ["/api/settings/attention?check=update"]);
    assert.match(text(all("[data-attention]")[0]), /9\.9\.9/);
  });
});
void address;
