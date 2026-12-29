// The News screens (1.29.11) in jsdom, against a small make-believe server:
// what is live comes first, the number asked about is the one that is sent
// and is asked again when it moved, a change says nobody is emailed and never
// overwrites another person's; a newsletter saves by itself, shows one next
// step for each person and state, and is sent once.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/news-screens.test.ts

import { dom } from "./support/dom";
import { Address, address, visit } from "./support/next-address";
import { afterEach, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import type { Editor } from "@tiptap/core";
import { AnnouncementsAdmin } from "../src/components/AnnouncementsAdmin";
import { DialogHost } from "../src/components/Dialog";
import { DraftOwner } from "../src/components/drafts/DraftOwner";
import { NewsFeed } from "../src/components/news/NewsFeed";
import { NewsletterWorkspace } from "../src/components/NewsletterWorkspace";
import type { AnnouncementRow } from "../src/lib/announcements-shared";
import type { NewsItem } from "../src/lib/news-shared";

const g = globalThis as unknown as Record<string, unknown>;
const w = dom.window as unknown as Record<string, unknown>;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.self = globalThis;
g.localStorage = w.localStorage;
g.sessionStorage = w.sessionStorage;
Object.defineProperty(globalThis, "location", { value: dom.window.location, configurable: true });
class Still {
  observe() {}
  unobserve() {}
  disconnect() {}
}
g.ResizeObserver = w.ResizeObserver = Still;
const match = (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
g.matchMedia = w.matchMedia = match;

type Call = { method: string; url: string; body: any };
let calls: Call[] = [];
let serve: (c: Call) => [number, unknown] = () => [200, {}];
g.fetch = async (url: string, init?: RequestInit) => {
  const c = { method: init?.method ?? "GET", url: String(url), body: init?.body ? JSON.parse(String(init.body)) : null };
  calls.push(c);
  const [status, data] = serve(c);
  return new Response(JSON.stringify(data), { status });
};
const sent = (method: string, url: RegExp) => calls.filter((c) => c.method === method && url.test(c.url));

let toasts: string[] = [];
dom.window.addEventListener("cdc:toast", (e) => toasts.push((e as CustomEvent).detail.text));
const router = { push() {}, replace() {}, refresh() {}, prefetch() {}, back() {}, forward() {} };
let root: Root | null = null;
const settle = (ms = 20) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
async function show(url: string, page: React.ReactElement) {
  act(() => visit(url));
  root = createRoot(document.body.appendChild(document.createElement("div")));
  act(() =>
    root!.render(
      React.createElement(AppRouterContext.Provider, { value: router as never }, React.createElement(Address, null, React.createElement(DraftOwner, { owner: "u7", clock: "browser", children: [React.createElement(React.Fragment, { key: "p" }, page), React.createElement(DialogHost, { key: "d" })] })))
    )
  );
  await settle(40);
}
const text = () => (document.body.textContent ?? "").replace(/\s+/g, " ");
const nameOf = (el: Element) => (el.getAttribute("aria-label") ?? el.textContent ?? "").replace(/\s+/g, " ").trim();
const find = (sel: string, name: string | RegExp) => [...document.querySelectorAll<HTMLElement>(sel)].find((e) => (typeof name === "string" ? nameOf(e) === name : name.test(nameOf(e))));
const click = async (el: HTMLElement | undefined, ms?: number) => {
  assert.ok(el, "it is on the page");
  act(() => el.click());
  await settle(ms);
};
const button = (name: string | RegExp) => find("button", name);
const more = async (what: string) => {
  await click(button(`More actions for ${what}`));
  return [...document.querySelectorAll('[role="menuitem"]')].map(nameOf);
};
const type = async (el: Element | null | undefined, value: string) => {
  assert.ok(el, "it is on the page");
  const proto = el.tagName === "TEXTAREA" ? (dom.window as any).HTMLTextAreaElement.prototype : (dom.window as any).HTMLInputElement.prototype;
  act(() => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
    el.dispatchEvent(new (dom.window as any).Event("input", { bubbles: true }));
  });
  await settle();
};
const labeled = (label: string) => [...document.querySelectorAll("label")].find((l) => l.textContent?.trim().startsWith(label))?.querySelector("input, textarea, select");
const dialog = () => document.querySelector('[role="dialog"]')?.textContent?.replace(/\s+/g, " ") ?? "";

beforeEach(() => {
  calls = [];
  toasts = [];
  (g.localStorage as Storage).clear();
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

const row = (id: number, p: Partial<AnnouncementRow> = {}): AnnouncementRow => ({
  id,
  title: `Notice ${id}`,
  body: "Words.",
  level: "info",
  author_name: "Ann",
  audience: "all",
  groups: [],
  state: "posted",
  publish_at: null,
  posted_at: "2026-12-01T10:00:00.000Z",
  expires_at: null,
  archived_at: null,
  edited_at: null,
  version: 1,
  send_email: false,
  send_webhooks: false,
  dismissed_count: 0,
  mail: { sent: 0, failed: 0, waiting: 0, unsure: 0, error: "" },
  ...p,
});
const later = new Date(Date.now() + 86_400_000).toISOString();
const ROWS = [
  row(1, { title: "Live one", mail: { sent: 3, failed: 2, waiting: 0, unsure: 0, error: "No such mailbox." } }),
  row(2, { title: "Tomorrow", state: "scheduled", publish_at: later, send_email: true }),
  row(3, { title: "Long gone", expires_at: "2026-12-02T10:00:00.000Z" }),
  row(4, { title: "Taken away", archived_at: "2026-12-02T10:00:00.000Z" }),
];
const admin = () => React.createElement(AnnouncementsAdmin, { initial: ROWS, groups: [{ id: 5, name: "Phoenix office", member_count: 9 }], mailReady: true, webhookCount: 0, newsletters: true });
const listed = () => [...document.querySelectorAll('[data-testid="announcement-list"] li p:first-child span:first-child')].map((e) => e.textContent);

describe("Announcements", () => {
  test("what is live comes first; the rest is behind its tab, and each has what fits it", async () => {
    serve = () => [200, { announcements: ROWS }];
    await show("/announcements", admin());
    assert.deepEqual(listed(), ["Live one"]);
    assert.ok(!document.querySelector('[data-testid="announcement-form"]'), "the form is behind its button");
    assert.deepEqual(await more("Live one"), ["Take off the dashboards", "Email the 2 it couldn't reach", "Take down", "Delete…"]);
    await click(find('[role="radio"]', "Scheduled (1)"));
    assert.deepEqual([listed(), address()], [["Tomorrow"], "/announcements?show=scheduled"]);
    assert.deepEqual(await more("Tomorrow"), ["Post now…", "Cancel it", "Delete…"]);
    await click(find('[role="radio"]', "Past (2)"));
    assert.deepEqual(listed(), ["Long gone", "Taken away"]);
    assert.deepEqual(await more("Taken away"), ["Put back", "Delete…"]);
  });

  test("asks with the real number, asks again when it moved, and posts with the one that was said yes to", async () => {
    let people = 214;
    serve = (c) => {
      if (c.url.includes("/reach")) return [200, { people: 230, emails: 214 }];
      if (c.method === "POST") {
        if (c.body.email_people !== people) return [409, { ask: true, people }];
        return [201, { announcement: { id: 9 }, emailed: people, already: false }];
      }
      return [200, { announcements: ROWS }];
    };
    await show("/announcements?new=1", admin());
    assert.equal(document.activeElement, labeled("Title"));
    await type(labeled("Title"), "Fire drill");
    await type(document.getElementById("announcement-body"), "At **noon**.");
    assert.equal(document.querySelector('[data-testid="notice"] strong')?.textContent, "noon", "the preview shows it as people will see it");
    await click(document.querySelector<HTMLElement>('[role="switch"], input[type="checkbox"]') ?? undefined);
    await settle(300);
    assert.match(document.querySelector('[data-testid="announcement-reach"]')!.textContent!, /Shows to 230 people and emails 214 people\./);
    people = 215;
    await click(button("Post announcement"), 60);
    assert.match(dialog(), /This emails 214 people/);
    assert.equal(sent("POST", /announcements$/).length, 0, "nothing goes before the answer");
    await click(button("Post and email"), 60);
    assert.match(dialog(), /This emails 215 people now.*The number changed/);
    await click(button("Post and email"), 60);
    const posts = sent("POST", /announcements$/);
    assert.deepEqual(posts.map((p) => p.body.email_people), [214, 215]);
    assert.equal(new Set(posts.map((p) => p.body.key)).size, 1, "one form, one announcement");
    assert.ok(toasts.includes("Posted, and emailed to 215 people."), toasts.join());
    assert.equal(address(), "/announcements");
    assert.equal((g.localStorage as Storage).length > 0 && JSON.stringify(g.localStorage).includes("Fire drill"), false, "the draft is gone");
  });

  test("a change mails nobody, and someone else's is shown, not overwritten", async () => {
    let version = 2;
    serve = (c) => {
      if (c.method !== "PATCH") return [200, { announcements: ROWS, people: 1, emails: 1 }];
      if (c.body.base_version !== version) return [409, { conflict: true, error: "Someone else changed this announcement.", announcement: row(1, { title: "Live one", body: "Their words.", version }) }];
      return [200, { ok: true }];
    };
    await show("/announcements", admin());
    await click(button("Edit Live one"));
    assert.equal(address(), "/announcements?edit=1");
    assert.ok(text().includes("Nobody is emailed about a change."));
    assert.ok(!text().includes("Email them too"));
    await type(document.getElementById("announcement-body"), "My words.");
    await click(button("Save changes"));
    assert.ok(text().includes("Their words."));
    assert.equal((document.getElementById("announcement-body") as HTMLTextAreaElement).value, "My words.");
    await click(button("Save mine over it"));
    assert.deepEqual(sent("PATCH", /./).map((c) => [c.body.base_version, c.body.body, "email" in c.body, "audience" in c.body]), [[1, "My words.", false, false], [2, "My words.", false, false]]);
    assert.ok(toasts.includes("Saved. Nobody was emailed."));
    version = 0;
  });
});

describe("the News feed", () => {
  test("a warning is its card, the rest are rows that open", async () => {
    const item = (id: number, p: Partial<NewsItem>): NewsItem => ({ kind: "notice", id, title: `N${id}`, body: "x", level: "info", author_name: "Ann", at: "2026-12-18T10:00:00.000Z", edited_at: null, groups: [], ...p });
    await show(
      "/news",
      React.createElement(NewsFeed, {
        total: 3,
        page: 0,
        items: [item(1, { level: "warning", title: "Office closed", body: "Use **remote**.", groups: ["Phoenix office"], edited_at: "2026-12-18T11:00:00.000Z" }), item(2, { kind: "newsletter", title: "December" }), item(3, { title: "New expense tool" })],
      })
    );
    const cards = [...document.querySelectorAll('[data-testid="notice"]')];
    assert.equal(cards.length, 1);
    assert.match(cards[0].textContent!, /Warning: Office closed.*Phoenix office · Ann · .* · edited/);
    assert.deepEqual([...document.querySelectorAll('[data-testid="news-feed"] a')].map((a) => a.getAttribute("href")), ["/news/1", "/newsletter/2", "/news/3"]);
  });
});

// ── A newsletter ────────────────────────────────────────────────────────────
type Can = { edit: boolean; submit: boolean; decide: boolean; send: boolean; comment: boolean; delete: boolean };
const NONE: Can = { edit: false, submit: false, decide: false, send: false, comment: false, delete: false };
const issue = (p: object = {}) => ({ id: 8, subject: "December", body: "Hello.", author_name: "Ann", created_by: 7, audience: "", sent_count: 0, status: "draft", mode: "all", group_ids: "", updated_at: "2026-12-18T10:00:00.000Z", sent_at: null, scheduled_at: null, from_address: "", archive_space_id: null, ...p });
let stored = issue();
let can: Can = NONE;
let people = 214;
let clock = 0;
/** The updated_at of the last save. */
let saved = "";
const detail = () => ({ newsletter: stored, comments: [], files: [], approver_ids: [], can });
const steps = (c: Call): [number, unknown] => {
  const move = (p: object, next: Can) => {
    stored = { ...stored, ...p, updated_at: new Date(Date.parse("2026-12-18T10:00:00.000Z") + ++clock * 1000).toISOString() };
    can = next;
    return [200, { newsletter: stored, approver_ids: [] }] as [number, unknown];
  };
  if (c.url.endsWith("/delivery")) return [200, { delivery: null }];
  if (c.method === "PATCH") {
    if (c.body.base_updated_at !== stored.updated_at) return [409, { conflict: true, error: "Someone else saved this newsletter after you opened it.", newsletter: stored }];
    const answer = move({ subject: c.body.subject.trim(), body: c.body.body }, can);
    saved = stored.updated_at;
    return answer;
  }
  if (c.url.endsWith("/submit")) return move({ status: "in_review" }, { ...NONE, edit: true, comment: true });
  if (c.url.endsWith("/decision")) return move({ status: "approved" }, { ...NONE, edit: true, send: true, comment: true });
  if (c.url.endsWith("/schedule")) return move({ scheduled_at: c.body.at }, can);
  if (c.url.endsWith("/send") && c.method === "GET") return [200, { people: 214 }];
  if (c.url.endsWith("/send")) {
    if (c.body.people !== people) return [409, { people }];
    move({ status: "sent", sent_at: "2026-12-18T12:00:00.000Z" }, NONE);
    return [200, { newsletter: stored, queued: people, delivery: { state: "done", total: people, sent: people, failed: 0, queued: 0, unsure: 0, paced: false, failures: [] } }];
  }
  return [200, detail()];
};
async function open(p: object, may: Partial<Can>, extra: object = {}) {
  stored = issue(p);
  can = { ...NONE, ...may };
  serve = steps;
  await show("/newsletter/8", React.createElement(NewsletterWorkspace, { initial: detail() as never, groups: [], spaces: [], approverPool: [], smtpReady: true, ...extra }));
}
/** The buttons of the bar, but for More. */
const bar = () => [...document.querySelectorAll('[data-testid="newsletter-bar"] button')].map(nameOf).filter((b) => !b.startsWith("More"));
const state = () => document.querySelector('[data-testid="newsletter-state"]')?.textContent ?? "";

describe("a newsletter", () => {
  test("one next step for each person and state; the rest is in More", async () => {
    for (const [p, may, buttons, says] of [
      [{}, { edit: true, submit: true, comment: true, delete: true }, ["Submit for review"], ""],
      [{ status: "in_review" }, { edit: true, comment: true }, [], "The approvers have it."],
      [{ status: "in_review" }, { edit: true, decide: true, comment: true }, ["Ask for changes", "Approve"], ""],
      [{ status: "approved" }, {}, [], "An approver sends it."],
      [{ status: "approved" }, { edit: true, send: true, comment: true }, ["Send…"], ""],
      [{ status: "approved", scheduled_at: later }, { edit: true, send: true, comment: true }, ["Change the time"], /^Goes out /],
    ] as const) {
      await open(p, may);
      assert.deepEqual(bar(), buttons, JSON.stringify(p));
      if (typeof says === "string") assert.equal(state(), says);
      else assert.match(state(), says);
      if ("scheduled_at" in p) assert.deepEqual(await more("this newsletter"), ["Send a test to me", "Send now…", "Cancel the schedule"]);
      act(() => root?.unmount());
      document.body.replaceChildren();
    }
  });

  test("a draft saves by itself, words typed while it saves too, and the step takes what is saved", async () => {
    await open({}, { edit: true, submit: true, comment: true });
    await type(labeled("Subject"), "December news ");
    assert.equal(sent("PATCH", /./).length, 0);
    await settle(2100);
    assert.deepEqual(sent("PATCH", /./).map((c) => [c.body.subject, c.body.base_updated_at]), [["December news ", "2026-12-18T10:00:00.000Z"]]);
    assert.equal((labeled("Subject") as HTMLInputElement).value, "December news ", "the space being typed stays");
    assert.match(document.querySelector('[data-testid="newsletter-saved"]')!.textContent!, /Saved/);
    await settle(2100);
    assert.equal(sent("PATCH", /./).length, 1, "and is not saved over and over");
    act(() => {
      (document.querySelector(".ProseMirror") as unknown as { editor: Editor }).editor.commands.setContent("<p>All new.</p>", true as never);
    });
    await settle();
    await click(button("Submit for review"), 60);
    assert.equal(sent("PATCH", /./).length, 2, "the step saves first");
    assert.match(dialog(), /Submit for review/);
    await click([...document.querySelectorAll<HTMLElement>('[role="dialog"] button')].find((b) => nameOf(b) === "Submit"), 60);
    assert.match(stored.body, /All new/);
    assert.deepEqual([bar(), state()], [[], "The approvers have it."]);
  });

  test("in review nothing saves by itself; Approve says what was read", async () => {
    await open({ status: "in_review" }, { edit: true, decide: true, comment: true });
    await type(labeled("Subject"), "December, corrected");
    await settle(2100);
    assert.equal(sent("PATCH", /./).length, 0);
    assert.deepEqual(bar(), ["Save changes", "Ask for changes", "Approve"]);
    await click(button("Approve"), 60);
    assert.equal(sent("PATCH", /./).length, 1);
    const [d] = sent("POST", /decision/);
    assert.equal(d.body.base_updated_at, saved);
    assert.deepEqual(bar(), ["Send…"]);
  });

  test("someone else's save stops it, and the text is still here", async () => {
    await open({}, { edit: true, submit: true, comment: true });
    stored = { ...stored, body: "Theirs.", updated_at: "2026-12-18T11:00:00.000Z" };
    await type(labeled("Subject"), "Mine");
    await settle(2100);
    assert.match(text(), /Someone else saved this newsletter/);
    await settle(2100);
    assert.equal(sent("PATCH", /./).length, 1, "not tried over and over");
    assert.equal((labeled("Subject") as HTMLInputElement).value, "Mine");
    await click(button("Submit for review"), 60);
    assert.equal(sent("POST", /submit/).length, 0, "a text that couldn't be saved isn't submitted");
  });

  test("Send asks with the number, again when it moved, and is over after that", async () => {
    people = 215;
    await open({ status: "approved" }, { edit: true, send: true, comment: true });
    await click(button("Send…"), 60);
    assert.match(dialog(), /This emails 214 people\./);
    await click(button("Send to 214 people"), 60);
    assert.match(dialog(), /This emails 215 people now\..*The number changed/);
    await click(button("Send to 215 people"), 60);
    assert.deepEqual(sent("POST", /send$/).map((c) => [c.body.people, c.body.base_updated_at]), [[214, "2026-12-18T10:00:00.000Z"], [215, "2026-12-18T10:00:00.000Z"]]);
    assert.ok(toasts.includes("Sent to 215 people."), toasts.join());
    assert.equal(button("Send…"), undefined);
  });

  test("a reader gets the piece and nothing about how it was made", async () => {
    await open({ status: "sent", sent_at: "2026-12-18T12:00:00.000Z" }, {}, { crew: false, hasModuleAccess: false });
    assert.equal(document.querySelector("h1")?.textContent, "December");
    assert.equal(find("a", "News")?.getAttribute("href"), "/news");
    assert.deepEqual([bar(), text().includes("Activity"), text().includes("Recipients"), sent("GET", /delivery/).length], [[], false, false, 0]);
  });
});
