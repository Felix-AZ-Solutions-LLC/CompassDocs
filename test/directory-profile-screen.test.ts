// A profile on screen (1.29.12): Copy, "Suggest a correction" for someone who reads the directory, and the answers
// for someone who edits it.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/directory-profile-screen.test.ts

import { dom } from "./support/dom";
import { afterEach, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ProfileView } from "../src/components/directory/ProfileView";
import { DialogHost } from "../src/components/Dialog";
import type { ProfileData } from "../src/lib/directory-profile-shared";

const g = globalThis as unknown as Record<string, unknown>;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.self = globalThis;
let copied = "";
Object.defineProperty(dom.window.navigator, "clipboard", { value: { writeText: async (s: string) => void (copied = s) }, configurable: true });
let calls: { method: string; url: string; body: any }[] = [];
let status = 200;
g.fetch = async (url: string, init?: RequestInit) => {
  calls.push({ method: init?.method ?? "GET", url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
  return new Response(JSON.stringify(status < 400 ? { ok: true } : { error: "Phone was changed since you opened this." }), { status });
};

const PROFILE: ProfileData = {
  id: 5, name: "Ann Lee", title: "Clerk", department: "Tax", photo: "", photoLarge: false, email: "ann@x.test", phone: "555 0100", mobile: "", office: "Chicago",
  microsoft: false, presence: false, people: [], details: [], qr: "", waiting: [],
  correctable: [
    { key: "name", label: "Name", value: "Ann Lee", raw: "Ann Lee", type: "text" },
    { key: "phone", label: "Phone", value: "555 0100", raw: "555 0100", type: "tel" },
    { key: "title", label: "Title", value: "Clerk", raw: "Clerk", type: "text", from: "Microsoft 365" },
    { key: "office", label: "Office", value: "Chicago", raw: "CHI", type: "text", options: [{ value: "CHI", label: "Chicago" }, { value: "PHX", label: "Phoenix" }] },
  ],
};
let root: Root | null = null;
let changed = 0;
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 30))));
async function show(profile: ProfileData, pane = false) {
  document.body.innerHTML = "<div></div>";
  root = createRoot(document.body.firstElementChild as never);
  act(() => root!.render(React.createElement(React.Fragment, null, React.createElement(ProfileView, { profile, pane, onChanged: () => void changed++ }), React.createElement(DialogHost))));
  await settle();
}
beforeEach(() => { calls = []; copied = ""; changed = 0; status = 200; });
afterEach(() => { act(() => root?.unmount()); document.body.replaceChildren(); });

const nameOf = (el: Element) => (el.getAttribute("aria-label") ?? el.textContent ?? "").replace(/\s+/g, " ").trim();
const find = (sel: string, name: string) => [...document.querySelectorAll<HTMLElement>(sel)].find((e) => nameOf(e) === name);
const one = (sel: string, name: string) => find(sel, name) ?? assert.fail(`no ${sel} "${name}"`);
const click = async (el: HTMLElement) => { await act(async () => el.click()); await settle(); };
const field = (label: string) => {
  const l = [...document.querySelectorAll("label")].find((x) => x.querySelector("span")?.textContent === label);
  return (l?.querySelector("input, select, textarea") ?? assert.fail(`no field "${label}"`)) as HTMLInputElement;
};
const put = async (el: HTMLInputElement, v: string) => {
  const proto = el.tagName === "SELECT" ? dom.window.HTMLSelectElement : el.tagName === "TEXTAREA" ? dom.window.HTMLTextAreaElement : dom.window.HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto.prototype, "value")!.set!.call(el, v);
    el.dispatchEvent(new dom.window.Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true }) as never);
  });
  await settle();
};

describe("a profile", () => {
  test("Copy beside each address and number, and the name's heading by where it is", async () => {
    await show(PROFILE);
    assert.equal(document.querySelector("h1")!.textContent, "Ann Lee");
    await click(one("button", "Copy phone"));
    assert.equal(copied, "555 0100");
    assert.equal(find("button", "Copy mobile"), undefined);
    assert.equal(find("button", "Copy office"), undefined, "nothing to dial or write to");
    await show(PROFILE, true);
    assert.equal(document.querySelector("h1"), null);
  });

  test("a correction: what it says, what it should, and that it waits", async () => {
    await show(PROFILE);
    await click(one("button", "Suggest a correction"));
    await put(field("What is wrong"), "phone");
    assert.match(document.body.textContent!, /It says 555 0100\./);
    await put(field("It should say"), "555 0100");
    await click(one("button", "Send"));
    assert.equal(calls.length, 0);
    assert.match(document.querySelector("[role=alert]")!.textContent!, /That is what it says now/);
    await put(field("It should say"), "555 0111");
    await click(one("button", "Send"));
    assert.deepEqual(calls, [{ method: "POST", url: "/api/directory/5/corrections", body: { field: "phone", suggested: "555 0111", note: "" } }]);
    assert.match(document.body.textContent!, /You suggested a correction to Phone\. It is waiting for an answer/);
  });

  test("a synced detail says where it is corrected; a list offers its values; something else is a note", async () => {
    await show(PROFILE);
    await click(one("button", "Suggest a correction"));
    await put(field("What is wrong"), "title");
    assert.match(document.body.textContent!, /comes from Microsoft 365, so it is corrected there/);
    await put(field("What is wrong"), "office");
    assert.deepEqual([...field("It should say").querySelectorAll("option")].map((o) => o.textContent), ["Choose…", "Phoenix"]);
    await put(field("What is wrong"), "");
    assert.equal([...document.querySelectorAll("label span")].some((s) => s.textContent === "It should say"), false);
    await click(one("button", "Send"));
    assert.match(document.querySelector("[role=alert]")!.textContent!, /Say what is wrong/);
  });

  test("the editor: one click over what they saw, a source to go to, and a no with a reason", async () => {
    const c = { person_id: 5, person_name: "Ann Lee", note: "", by: "Dana", at: "2026-12-29T00:00:00Z" };
    await show({
      ...PROFILE, correctable: [], editHref: "/admin/directory?edit=5",
      corrections: [
        { ...c, id: 1, field: "phone", label: "Phone", now: "555 0100", now_raw: "555 0100", suggested: "555 0111", how: "accept" },
        { ...c, id: 2, field: "title", label: "Title", now: "Clerk", now_raw: "Clerk", suggested: "Partner", how: "source", from: "Microsoft 365" },
      ],
    });
    assert.equal(find("button", "Suggest a correction"), undefined);
    assert.equal(one("a", "Edit").getAttribute("href"), "/admin/directory?edit=5");
    assert.equal(find("button", "Put it in: Ann Lee: Title"), undefined);
    assert.match(document.body.textContent!, /Comes from Microsoft 365: correct it there, then choose Done/);
    await click(one("button", "Put it in: Ann Lee: Phone"));
    assert.deepEqual(calls[0], { method: "PATCH", url: "/api/admin/directory/corrections/1", body: { action: "accept", now: "555 0100" } });
    assert.equal(changed, 1);
    await click(one("button", "Not this one: Ann Lee: Title"));
    await put(field("Your answer"), "It is right.");
    await click(one("button", "Send answer"));
    assert.deepEqual(calls[1].body, { action: "decline", answer: "It is right." });
    status = 409;
    await click(one("button", "Put it in: Ann Lee: Phone"));
    assert.equal(changed, 3, "changed meanwhile: read again");
  });
});
