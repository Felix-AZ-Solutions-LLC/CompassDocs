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
  const a = answer(c) ?? { body: url.startsWith("/api/helpdesk/desk-departments") ? { departments: [], can_all: true, default_id: null, filter: false } : {} };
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
  const home = (extra: object = {}) => React.createElement(SettingsHome as React.FC<any>, { reach, attention: [secret, mail], used: ["/admin/users", "/desk/settings/macros", "/admin/spaces"], recent: [{ id: "1", at: "2026-12-01T10:00:00.000Z", who: "Tom", what: "Created macro", target: "VPN steps", href: "/desk/settings/macros" }], ...extra });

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

describe("desk settings", () => {
  const wait = () => settle(60);
  const last = (method: string) => calls.filter((c) => c.method === method).at(-1);
  const menu = async (name: string, item: string) => {
    await click(all("button").find((b) => b.getAttribute("aria-label") === `More actions for ${name}` || b.getAttribute("aria-label") === `Move ${name}`));
    await click(byText('[role="menuitem"]', item));
  };
  const deleted = (kind: string) => (c: Call) => c.method === "GET" && c.url === `/api/helpdesk/admin/deleted?kind=${kind}`;

  test("macros: deleted without a question, with Undo; the copy is a new one that keeps whose it was", async () => {
    let rows = [{ id: 5, title: "VPN steps", body: "Hello", actions: {}, owner_id: 9, team_id: null, can_edit: true }];
    let bin: object[] = [];
    answer = (c) => {
      if (c.url === "/api/helpdesk/admin/macros") return c.method === "POST" ? { body: { macro: { id: 6 } } } : { body: { macros: rows } };
      if (deleted("macro")(c)) return { body: { deleted: bin } };
      if (c.url === "/api/helpdesk/admin/macros/5" && c.method === "DELETE") {
        rows = [];
        bin = [{ id: 40, kind: "macro", title: "VPN steps", deleted_at: "2026-12-01T10:00:00.000Z", deleted_by_name: "Tom", days_left: 30 }];
        return { body: { ok: true, kept: 40 } };
      }
      return undefined;
    };
    const { MacrosSettings } = await import("../src/components/helpdesk/desk/settings/MacrosSettings");
    await arrive("/desk/settings/macros", React.createElement(MacrosSettings as React.FC<any>, {}));
    await wait();
    await menu("VPN steps", "Duplicate");
    const dialog = document.querySelector('[role="dialog"]')!;
    assert.match(text(dialog), /Duplicate macro/);
    assert.equal(dialog.querySelector<HTMLInputElement>("input")!.value, "Copy of VPN steps");
    await click([...dialog.querySelectorAll("button")].find((b) => b.getAttribute("type") === "submit"));
    assert.deepEqual([last("POST")!.url, last("POST")!.body.title, last("POST")!.body.personal], ["/api/helpdesk/admin/macros", "Copy of VPN steps", true]);

    await menu("VPN steps", "Delete");
    await wait();
    assert.equal(last("DELETE")!.url, "/api/helpdesk/admin/macros/5");
    assert.match(text(document.body), /Recently deleted \(1\)/);
    await click(byText("button", "Undo"));
    assert.deepEqual([last("POST")!.url, last("POST")!.body], ["/api/helpdesk/admin/deleted/40", { undo: true }]);
  });

  test("automations: Try it pressed before the desk departments have loaded still answers, for the department the rule starts in", async () => {
    const { AutomationsSettings } = await import("../src/components/helpdesk/desk/settings/AutomationsSettings");
    let loaded: () => void = () => {};
    const real = g.fetch as typeof fetch;
    g.fetch = async (url: string, init?: RequestInit) => {
      if (url.startsWith("/api/helpdesk/desk-departments")) {
        await new Promise<void>((r) => (loaded = r));
        return new Response(JSON.stringify({ departments: [{ id: 4, name: "IT", manageable: true }], can_all: true, default_id: 4, filter: false }));
      }
      return real(url, init);
    };
    try {
      answer = (c) => (c.url.endsWith("/automations/try") ? { body: { checked: 9, matched: c.body.desk_department_id === 4 ? 2 : 5, tickets: [] } } : { body: { automations: [], events: {} } });
      await arrive("/desk/settings/automations", React.createElement(AutomationsSettings));
      await click(byText("button", "New rule"));
      await click(byText('[role="dialog"] button', "Try it"));
      assert.match(text(document.querySelector('[data-testid="rule-try"]')), /matched 5 of your last 9/);
      await act(async () => loaded());
      await settle();
      assert.match(text(document.querySelector('[data-testid="rule-try"]')), /matched 2 of your last 9/);
    } finally {
      g.fetch = real;
    }
  });

  test("automations: Try it says how many it would have matched, and forgets it when a condition changes", async () => {
    const rule = { id: 3, name: "VPN", event: "ticket_created", conditions: { keywords: ["vpn"] }, actions: { priority: "high" }, active: 1, published: true, draft: null, desk_department_id: null, can_edit: true };
    answer = (c) => {
      if (c.url === "/api/helpdesk/admin/automations") return { body: { automations: [rule], events: { ticket_created: "A ticket is created" }, people: [], macros: [], requesters: [], fields: [] } };
      if (c.url === "/api/helpdesk/admin/automations/try") return { body: { checked: 200, matched: 14, tickets: [{ number: 12, subject: "VPN drops", status: "open", created_at: "2026-12-01T10:00:00.000Z", requester: "Pia" }] } };
      return undefined;
    };
    const { AutomationsSettings } = await import("../src/components/helpdesk/desk/settings/AutomationsSettings");
    await arrive("/desk/settings/automations", React.createElement(AutomationsSettings as React.FC<any>, {}));
    await wait();
    await menu("VPN", "Duplicate");
    await click(byText('[role="dialog"] button', "Try it"));
    assert.deepEqual(last("POST")!.body, { event: "ticket_created", conditions: { keywords: ["vpn"] }, desk_department_id: null });
    assert.match(text(document.querySelector('[data-testid="rule-try"]')), /Would have matched 14 of your last 200 tickets\..*#12 VPN drops/);
    await type(document.querySelector('[role="dialog"] input[placeholder="vpn, wifi, network"]')!, "printer");
    assert.equal(document.querySelector('[data-testid="rule-try"]'), null);
    await click(byText('[role="dialog"] button', "Create rule"));
    assert.deepEqual([last("POST")!.body.name, last("POST")!.body.active], ["Copy of VPN", 0], "the copy is off");
  });

  test("request types: the preview follows what is typed, and a type is moved from its grip's menu", async () => {
    const rt = (id: number, title: string, over: object = {}) => ({ id, slug: title.toLowerCase(), title, description: "", icon: "laptop", team_id: null, category: "", subcategory: "", form: [], workflow_id: null, sla_priority: "normal", visibility: "all", group_ids: [], active: 1, position: id, eta_label: "", calendar: null, desk_department_id: null, can_edit: true, ...over });
    answer = (c) => {
      if (c.url === "/api/helpdesk/admin/request-types") return { body: { request_types: [rt(1, "Laptop", { form: [{ key: "model", label: "Which model?", type: "text", required: true }] }), rt(2, "Phone")] } };
      if (c.url === "/api/helpdesk/admin/request-types/reorder") return { body: { ok: true, moved: true, back: { before: 2 } } };
      return undefined;
    };
    const { RequestTypesSettings } = await import("../src/components/helpdesk/desk/settings/RequestTypesSettings");
    await arrive("/desk/settings/request-types", React.createElement(RequestTypesSettings as React.FC<any>, {}));
    await wait();
    const preview = () => document.querySelector('[data-testid="rt-preview"]')!;
    assert.match(text(preview()), /Laptop.*Which model\?/);
    await type(all("input").find((i) => (i as HTMLInputElement).value === "Laptop")!, "New laptop");
    await type(all("input").find((i) => (i as HTMLInputElement).value === "Which model?")!, "");
    assert.match(text(preview()), /New laptop.*Question 1/);
    const sent = calls.length;
    await click(byText("button", "Check the answers"));
    assert.match(text(preview()), /This is needed/);
    assert.equal(calls.length, sent, "nothing is sent");

    const order = () => all('nav[aria-label="Request types"] li').map(text);
    assert.deepEqual(order(), ["Laptop", "Phone"]);
    await menu("Laptop", "Move down");
    assert.deepEqual(last("POST")!.body, { id: 1, after: 2 });
    await click(byText("button", "Undo"));
    assert.deepEqual(last("POST")!.body, { id: 1, before: 2 });
  });
});

describe("workspace settings", () => {
  const last = (method: string) => calls.filter((c) => c.method === method).at(-1);

  test("the logo: a wrong file is told at once; one dropped is uploaded; Remove comes back with Undo", async () => {
    const { LogoField } = await import("../src/components/LogoField");
    const Page = () => {
      const [url, setUrl] = React.useState("");
      return React.createElement(LogoField, { name: "Acme", value: url, onStored: setUrl, onType: setUrl });
    };
    answer = (c) => ({ body: c.method === "DELETE" ? { ok: true, undo: "tok" } : { logo_url: "/api/brand/logo?v=1" } });
    await arrive("/admin/workspace", React.createElement(Page));
    const area = document.querySelector('[data-testid="logo-drop"]')!;
    assert.deepEqual(all("figcaption").map(text), ["On light", "On dark"]);
    assert.equal(byText("button", "Remove logo"), undefined);
    const drop = async (file: File) => {
      const e = new dom.window.Event("drop", { bubbles: true, cancelable: true });
      Object.defineProperty(e, "dataTransfer", { value: { types: ["Files"], files: [file], items: [{ kind: "file", getAsFile: () => file, webkitGetAsEntry: () => ({ isDirectory: false }) }] } });
      await act(async () => void area.dispatchEvent(e));
      await settle();
    };
    await drop(new File(["x"], "logo.svg", { type: "image/svg+xml" }));
    assert.match(text(document.querySelector('[role="alert"]')), /Use a PNG, JPEG/);
    assert.equal(calls.length, 0);
    await drop(new File(["x"], "logo.png", { type: "image/png" }));
    assert.equal(last("POST")!.url, "/api/admin/branding/logo");
    assert.equal(all('[data-testid="logo-drop"] img[src="/api/brand/logo?v=1"]').length, 2);
    await click(byText("button", "Remove logo"));
    assert.equal(all('[data-testid="logo-drop"] img[src="/brand/mark.png"]').length, 2);
    await click(byText("button", "Undo"));
    assert.deepEqual(last("POST")!.body, { undo: "tok" });
    assert.equal(all('[data-testid="logo-drop"] img[src="/api/brand/logo?v=1"]').length, 2);
  });

  test("the looks: without a word logo its two wait; with one they can be chosen, and what is stored shows", async () => {
    const { LogoLookPicker } = await import("../src/components/LogoLookPicker");
    const chosen: string[] = [];
    const draw = (wordUrl: string | undefined, value: "word" | "soft") => arrive("/admin/workspace", React.createElement(LogoLookPicker, { name: "Acme", wordUrl, accent: "#2e75bd", value, onChange: (v: string) => void chosen.push(v) }));
    const radio = (v: string) => document.querySelector<HTMLInputElement>(`[data-logo-look="${v}"] input`)!;
    await draw(undefined, "word");
    assert.deepEqual(["white", "soft", "none", "word", "wordbox"].map((v) => [radio(v).checked, radio(v).disabled]), [[true, false], [false, false], [false, false], [false, true], [false, true]]);
    await click(document.querySelector<HTMLElement>('[data-logo-look="word"]')!);
    assert.deepEqual(chosen, [], "nothing to choose yet");
    await draw("/api/brand/logo?which=word&v=1", "word");
    assert.equal(radio("word").checked, true);
    await click(document.querySelector<HTMLElement>('[data-logo-look="wordbox"]')!);
    assert.deepEqual(chosen, ["wordbox"], "the whole card takes a click");
  });

  test("users: Disable asks first, one or several; the question names how many, the notice who was left alone, and Undo", async () => {
    const { UsersClient } = await import("../src/components/UsersClient");
    const u = (id: number, name: string, over: object = {}) => ({ id, username: name.toLowerCase(), name, email: "", role: "viewer", status: "active", auth_provider: "local", totp_enabled: 0, email_self_set: 0, ...over });
    const users = [u(1, "Ada", { role: "admin" }), u(2, "Ben"), u(3, "Cy", { auth_provider: "oidc" })];
    answer = (c) => (c.url === "/api/admin/users/bulk" ? { body: { changed: 2, same: 0, skipped: [{ name: "Ada", reason: "you can't disable your own account here." }], undo: "tok" } } : undefined);
    await arrive("/admin/users", React.createElement(UsersClient as React.FC<any>, { users, currentUserId: 1, bulk: { change: true, groups: [{ id: 7, name: "Staff" }] } }));
    assert.equal(document.querySelector('[aria-label="Selected users"]'), null);

    await click(all("button").find((b) => b.getAttribute("aria-label") === "More actions for Ada"));
    assert.equal(byText('[role="menuitem"]', /Disable/), undefined, "not their own");
    await click(all("button").find((b) => b.getAttribute("aria-label") === "More actions for Ben"));
    await click(byText('[role="menuitem"]', "Disable…"));
    assert.match(text(document.querySelector('[role="dialog"], [role="alertdialog"]')), /Disable Ben\?/);
    assert.equal(calls.length, 0, "nothing until they say so");
    await click(byText("button", "Cancel"));

    await click(document.querySelector('input[aria-label="Select all users"]'));
    const bar = document.querySelector('[aria-label="Selected users"]')!;
    assert.match(text(bar), /3 selected/);
    await click([...bar.querySelectorAll("button")].find((b) => text(b) === "Disable…"));
    const asked = text(document.querySelector('[role="dialog"], [role="alertdialog"]'));
    assert.match(asked, /Disable 3 people\?.*Your own account is left as it is\..*identity provider/);
    await click(byText("button", "Disable 3 people"));
    assert.deepEqual(last("POST")!.body, { action: "disable", ids: [1, 2, 3] });
    assert.match(text(document.body), /2 people are disabled and signed out\. Ada: you can't disable your own account here\./);
    assert.equal(document.querySelector('[aria-label="Selected users"]'), null);
    await click(byText("button", "Undo"));
    assert.deepEqual(last("POST")!.body, { undo: "tok" });
  });

  test("users: without the rights there is nothing to check", async () => {
    const { UsersClient } = await import("../src/components/UsersClient");
    await arrive("/admin/users", React.createElement(UsersClient as React.FC<any>, { users: [], currentUserId: 1 }));
    assert.equal(all('input[type="checkbox"]').length, 0);
  });
});
void address;
