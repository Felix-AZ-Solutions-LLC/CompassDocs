// The screens of 1.29.13 in the browser: the review queue (the change first,
// a reason with every no, what changed meanwhile shown again, one page at a
// time on a phone, several documents checked at once with Undo), the inbox's
// rows, Analytics' order and "Write this", and a section of the notification
// settings in one line.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/review-screens.test.ts

import { dom } from "./support/dom";
import { Address, address, back, visit, writes } from "./support/next-address";
import { afterEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import React, { act, type ReactElement } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { AnalyticsClient } from "../src/components/AnalyticsClient";
import { NotificationsInbox } from "../src/components/NotificationsInbox";
import type { NotificationItem } from "../src/components/NotificationRow";
import { NotificationPreferences } from "../src/components/notify-prefs/NotificationPreferences";
import { sectionSummary } from "../src/components/notify-prefs/summary";
import { ReviewScreen } from "../src/components/review/ReviewScreen";
import { ToastHost } from "../src/components/Toasts";
import { emptyPrefs, eventsInSection, type NotifyChannel, type NotifyEventDef } from "../src/lib/notify-policy-shared";
import type { ChangeDetail, DueDetail, ReviewQueue, ReviewRow, SuggestionDetail } from "../src/lib/review-shared";

const g = globalThis as unknown as Record<string, unknown>;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.self = globalThis;
g.localStorage = dom.window.localStorage;
g.StorageEvent = dom.window.StorageEvent;
g.sessionStorage = dom.window.sessionStorage;

let wide = true;
(dom.window as unknown as { matchMedia: unknown }).matchMedia = (q: string) => ({ matches: q.includes("min-width") ? wide : false, addEventListener() {}, removeEventListener() {} });

type Call = { method: string; url: string; body: any };
let calls: Call[] = [];
let answers: (c: Call) => { status?: number; body: unknown } | undefined = () => undefined;
g.fetch = async (url: string, init: RequestInit = {}) => {
  const c = { method: init.method ?? "GET", url: String(url), body: init.body ? JSON.parse(String(init.body)) : undefined };
  calls.push(c);
  const a = answers(c) ?? { status: 404, body: { error: "Not found." } };
  return new Response(JSON.stringify(a.body), { status: a.status ?? 200, headers: { "Content-Type": "application/json" } });
};
const sentTo = (part: string) => calls.filter((c) => c.method !== "GET" && c.url.includes(part));

let refreshed = 0;
const router = { push() {}, replace(href: string) { dom.window.history.replaceState(null, "", href); }, refresh() { refreshed++; }, prefetch() {}, back() {}, forward() {} };
let root: Root | null = null;
const box = () => document.body.firstElementChild as HTMLElement;
const words = () => box().textContent ?? "";
const settle = () => act(async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 5)); });
const find = (sel: string, name: string) => [...box().querySelectorAll<HTMLElement>(sel)].find((x) => (x.getAttribute("aria-label") ?? x.textContent ?? "").includes(name));
async function click(name: string, sel = "button,a", init: MouseEventInit = {}) {
  const b = find(sel, name);
  assert.ok(b, `no "${name}" in: ${words()}`);
  const e = new dom.window.MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init });
  await act(async () => void b!.dispatchEvent(e));
  await settle();
  return e;
}
async function type(label: string, value: string) {
  const area = [...box().querySelectorAll("textarea")].find((t) => t.closest("label")?.textContent?.includes(label));
  assert.ok(area, `no field "${label}"`);
  const set = Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, "value")!.set!;
  await act(async () => {
    set.call(area, value);
    area!.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  });
}
async function arrive(url: string, el: ReactElement) {
  leave();
  act(() => visit(url));
  const page = React.createElement(AppRouterContext.Provider, { value: router as never }, React.createElement(Address, null, el, React.createElement(ToastHost as never)));
  document.body.innerHTML = `<div>${renderToString(page)}</div>`;
  const mismatches: unknown[] = [];
  await act(async () => void (root = hydrateRoot(box(), page, { onRecoverableError: (e) => mismatches.push(e) })));
  await settle();
  assert.deepEqual(mismatches, [], "hydrates as the server drew it");
}
function leave() {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
}
afterEach(() => {
  leave();
  calls = [];
  refreshed = 0;
  wide = true;
  answers = () => undefined;
  dom.window.localStorage.clear();
});

// --- The review queue ----------------------------------------------------------

const AT = "2026-12-20T10:00:00.000Z";
const row = (kind: ReviewRow["kind"], id: number, title: string, over: Partial<ReviewRow> = {}): ReviewRow => ({ key: `${kind}-${id}`, kind, id, title, by: "Tom", at: AT, space: "📘 Finance", what: kind === "changes" ? "2 changes" : kind === "suggestions" ? "Suggestion" : "", can: true, ...over });
const queue = (over: Partial<Record<keyof ReviewQueue, ReviewRow[]>> = {}): ReviewQueue => {
  const part = (rows: ReviewRow[] = []) => ({ rows, total: rows.length });
  return { changes: part(over.changes), suggestions: part(over.suggestions), due: part(over.due) };
};
const change = (over: Partial<ChangeDetail> = {}): ChangeDetail => ({
  kind: "changes", id: 1, document_id: 11, document_title: "Expense Policy", title: "Expense Policy", content: "Meals up to $75 a day.\n\nReceipts needed over $25.", author_name: "Tom", own: false, created_at: AT, note: "", publish: false,
  target_status: "published", ack_policy: "auto", ack_reason: "", space: "📘 Finance", moves_to: null, goes_public: false, live: { title: "Expense Policy", content: "Meals up to $50 a day.", status: "published" }, meta: [], edited_since: null, ack: null, keep_reason_required: true, can: true, why_not: "", seen: "mark-1", ...over,
});
const suggestion: SuggestionDetail = { kind: "suggestions", id: 3, body: "The number is wrong.", proposed_title: "", author_name: "Dana", own: false, tells: true, created_at: AT, document: { id: 12, title: "Runbook", space: "📘 IT", can_edit: true } };
const due = (id: number, title: string): DueDetail => ({ kind: "due", id, title, content: "How to set it up.", space: "📘 IT", due_at: AT, interval_days: 90, last_reviewed_at: "2026-06-01T10:00:00.000Z", last_reviewed_by: "Mara", updated_at: AT, can: true, can_edit: true });

const FULL = queue({ changes: [row("changes", 1, "Expense Policy")], suggestions: [row("suggestions", 3, "Runbook", { by: "Dana" })], due: [row("due", 45, "Local Setup", { by: "Mara" }), row("due", 46, "Printers", { by: "Mara" })] });
const screen = (q: ReviewQueue = FULL, only?: "due") =>
  React.createElement(ReviewScreen, { queue: q, page: 0, pageSize: 50, only, header: React.createElement("h1", null, "Review queue"), empty: { title: "The queue is empty", body: "Nothing." } });
const details = (c: Call) => {
  const of: Record<string, unknown> = { "changes-1": change(), "suggestions-3": suggestion, "due-45": due(45, "Local Setup"), "due-46": due(46, "Printers") };
  const key = c.url.split("/api/review/")[1];
  return c.method === "GET" && of[key] ? { body: { detail: of[key] } } : undefined;
};

describe("the review queue", () => {
  test("beside the list, the first change is open, with its size and its text before the buttons", async () => {
    answers = details;
    await arrive("/review", screen());
    const article = find("article", "Expense Policy")!;
    const said = article.textContent!;
    assert.match(said, /2 changes/);
    assert.match(said, /Looks material: a number changed|Looks material/);
    assert.ok(said.indexOf("Meals up to $75 a day.") > 0);
    const change = [...article.querySelectorAll("[role=region]")][0];
    const approve = find("article button", "Approve")!;
    assert.ok(change.compareDocumentPosition(approve) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING, "the buttons come after the change");
    assert.ok(!box().querySelector("details"), "nothing is folded away");
    assert.equal(address(), "/review", "what opens by itself stays out of the address");
    assert.equal(find("a", "Expense Policy")!.getAttribute("aria-current"), "true");
  });

  test("Send back asks why first; then the reason, and the change that was shown, go with it, once", async () => {
    answers = (c) => details(c) ?? (c.method === "PATCH" ? { body: { ok: true } } : undefined);
    await arrive("/review", screen());
    await click("Send back");
    assert.equal(sentTo("change-requests").length, 0);
    assert.match(words(), /Say what needs to change, so Tom can fix it\./);
    assert.equal(document.activeElement?.tagName, "TEXTAREA");
    await type("Note to Tom", " Finance has to agree first ");
    const b = find("button", "Send back")!;
    await act(async () => {
      b.click();
      b.click();
    });
    await settle();
    assert.deepEqual(sentTo("change-requests").map((c) => [c.url, c.body]), [["/api/change-requests/1", { action: "reject", note: "Finance has to agree first", seen: "mark-1" }]]);
    assert.ok(refreshed > 0);
    // Off the list, and the next one is open with the focus on its name.
    assert.ok(!find("a", "Expense Policy"));
    assert.equal(address(), "/review?open=suggestions-3");
    assert.equal(document.activeElement?.textContent, "Runbook");
  });

  test("changed meanwhile: nothing is decided, it says so, and the new change is shown with the note kept", async () => {
    let now = change();
    answers = (c) => {
      if (c.url === "/api/review/changes-1") return { body: { detail: now } };
      if (c.method === "PATCH" && c.body.seen === "mark-1") {
        now = change({ seen: "mark-2", live: { title: "Expense Policy", content: "Meals up to $60 a day.", status: "published" }, edited_since: { by: "Ana", at: AT } });
        return { status: 409, body: { error: "changed", changed: true } };
      }
      return c.method === "PATCH" ? { body: { ok: true, ack_outcome: null } } : undefined;
    };
    await arrive("/review", screen());
    await type("Note to Tom", "Looks good");
    await click("Approve");
    assert.match(words(), /The document changed while you were reading, so nothing was decided/);
    assert.match(words(), /Ana edited the document/);
    assert.match(words(), /Meals up to \$60 a day/);
    assert.ok(find("a", "Expense Policy"), "still waiting");
    await click("Approve");
    assert.deepEqual(sentTo("change-requests").map((c) => [c.body.seen, c.body.note]), [["mark-1", "Looks good"], ["mark-2", "Looks good"]]);
    assert.ok(!find("a", "Expense Policy"));
  });

  test("someone else decided first: it leaves the list and says so", async () => {
    answers = (c) => details(c) ?? (c.method === "PATCH" ? { status: 409, body: { error: "This change was already approved.", decided: true } } : undefined);
    await arrive("/review", screen());
    await click("Approve");
    assert.match(document.body.textContent!, /This change was already approved\./);
    assert.ok(!find("a", "Expense Policy"));
    answers = () => ({ status: 409, body: { error: "Mara answered this already.", decided: true } });
    await arrive("/review?open=suggestions-3", screen());
    assert.match(words(), /Mara answered this already\./);
    assert.ok(!find("a", "Runbook"));
  });

  test("who may only read has the change and no buttons", async () => {
    answers = () => ({ body: { detail: change({ can: false, why_not: "Someone else decides here." }) } });
    await arrive("/review", screen());
    assert.match(words(), /Someone else decides here\./);
    assert.ok(!find("button", "Approve") && !find("button", "Send back"));
  });

  test("on a phone one opens as a page, and Back is the list", async () => {
    wide = false;
    answers = details;
    await arrive("/review", screen());
    assert.equal(calls.length, 0, "nothing opens by itself");
    const pushes = writes.length;
    const e = await click("Runbook", "a");
    assert.ok(e.defaultPrevented);
    assert.ok(writes.slice(pushes).some((w) => w.startsWith("pushState /review?open=suggestions-3")));
    assert.ok(find("article", "Runbook"));
    assert.ok(box().querySelector("h1")!.parentElement!.className.includes("max-lg:hidden"));
    await act(async () => back());
    await settle();
    assert.equal(address(), "/review");
    assert.ok(!find("article", "Runbook"));
    // A new tab is the browser's business.
    assert.equal((await click("Runbook", "a", { ctrlKey: true })).defaultPrevented, false);
    assert.equal(find("a", "Runbook")!.getAttribute("href"), "/review?open=suggestions-3");
  });

  test("a suggestion: Mark done needs no words, Dismiss needs some, and More closes it in silence", async () => {
    answers = (c) => details(c) ?? (c.method === "PATCH" ? { body: { ok: true } } : undefined);
    await arrive("/review?open=suggestions-3", screen());
    await click("Dismiss", "article button");
    assert.equal(sentTo("suggestions").length, 0);
    assert.match(words(), /Say why, so Dana knows/);
    await click("Mark done");
    assert.deepEqual(sentTo("suggestions")[0].body, { action: "accept" });
    await arrive("/review?open=suggestions-3", screen());
    await type("Answer to Dana", "We keep it.");
    await click("Dismiss", "article button");
    assert.deepEqual(sentTo("suggestions")[1].body, { action: "dismiss", reply: "We keep it." });
  });

  test("Still correct for several, with the dates they were shown, and Undo brings them back", async () => {
    answers = (c) =>
      details(c) ?? (c.url.endsWith("still-correct") ? { body: c.body.action === "undo" ? { done: [45, 46], skipped: [] } : { done: [45, 46], skipped: [], undo: "tok" } } : undefined);
    await arrive("/due-for-review", screen(queue({ due: FULL.due.rows }), "due"));
    assert.ok(!find("[role=radiogroup]", "Show"), "one kind: nothing to choose");
    await click("Select all");
    await click("Still correct", "[role=region] button");
    assert.deepEqual(sentTo("still-correct")[0].body, { items: [{ id: 45, due: AT }, { id: 46, due: AT }] });
    assert.ok(!find("a", "Printers"));
    assert.match(document.body.textContent!, /2 documents marked as still correct\./);
    await click("Undo");
    assert.deepEqual(sentTo("still-correct")[1].body, { action: "undo", token: "tok" });
    assert.ok(find("a", "Printers") && find("a", "Local Setup"));
  });

  test("an empty queue says so", async () => {
    await arrive("/review", screen(queue()));
    assert.match(words(), /The queue is empty/);
  });
});

// --- The inbox -------------------------------------------------------------------

describe("the inbox", () => {
  const note = (id: number, title: string, read = false, link = "/doc/7"): NotificationItem => ({ id, kind: "comment", title, body: "", link, actor_name: "", created_at: AT, read_at: read ? AT : null });
  const inbox = (items: NotificationItem[], view: "all" | "unread" = "all") => React.createElement(NotificationsInbox, { initial: items, initialMore: false, initialUnread: items.filter((i) => !i.read_at).length, view });

  test("rows are links; opening one reads it, and one can be kept as unread", async () => {
    answers = (c) => ({ body: { unread: c.body.action === "unread" ? 2 : 0 } });
    await arrive("/notifications", inbox([note(1, "Ana wrote"), note(2, "Ben wrote", true)]));
    assert.equal(find("a", "Ana wrote")!.getAttribute("href"), "/doc/7");
    const e = await click("Ana wrote", "a", { ctrlKey: true });
    assert.equal(e.defaultPrevented, false, "a new tab opens as for any link");
    assert.deepEqual(calls.at(-1)!.body, { action: "read", id: 1 });
    await click("Keep as unread: Ben wrote");
    assert.deepEqual(calls.at(-1)!.body, { action: "unread", id: 2 });
    assert.ok(find("button", "Mark as read: Ben wrote"));
    assert.match(words(), /2 unread/);
  });

  test("Unread is in the address, and an empty one keeps the switch", async () => {
    await arrive("/notifications", inbox([note(1, "Ana wrote")]));
    await click("Unread", "[role=radio]");
    assert.equal(address(), "/notifications?show=unread");
    await arrive("/notifications?show=unread", inbox([], "unread"));
    assert.match(words(), /Nothing unread\./);
    assert.ok(find("[role=radio]", "All"));
  });
});

// --- Analytics ---------------------------------------------------------------------

describe("analytics", () => {
  const data = {
    days: 30, kpis: {}, series: [], top: [{ id: 5, title: "Handbook", space_icon: "📘", views: 9, unique_viewers: 3, avg_seconds: 60, downloads: 2 }], trending: [], searches: [], wrongAnswers: [], readers: [], authors: [], activity: [],
    least: [{ id: 6, title: "Old page", space_icon: "📘", views: 0, updated: AT }],
    zeroSearches: [{ query: "wifi guest", count: 14, last: AT }],
    options: { spaces: [{ id: 2, name: "IT", icon: "🖥", slug: "it" }], categories: [], authors: [], tags: ["travel"] },
  };

  test("what to fix comes first, in plain words, and the filters go into the CSV", async () => {
    answers = () => ({ body: data });
    await arrive("/analytics?space=2&tag=old", React.createElement(AnalyticsClient, { canWrite: true }));
    const said = words();
    for (const later of ["Average time on a document", "Views over time", "Most viewed documents"]) {
      assert.ok(said.indexOf("wifi guest") < said.indexOf(later) && said.indexOf("Old page") < said.indexOf(later), later);
    }
    assert.match(said, /1 year/);
    assert.match(said, /Downloads/);
    assert.doesNotMatch(said, /DLs|\b1y\b|Avg/);
    assert.equal(find("a", "Write this: wifi guest")!.getAttribute("href"), "/doc/new?title=Wifi+guest&space=it");
    assert.equal(find("a", "Pages CSV")!.getAttribute("href"), "/api/analytics/csv?what=pages&days=30&space=2&tag=old");
    const tags = box().querySelector<HTMLSelectElement>('select[aria-label="Tag"]')!;
    assert.deepEqual([...tags.options].map((o) => o.value), ["", "travel", "old"]);
    assert.equal(tags.value, "old");
  });

  test("someone who can't write isn't offered to", async () => {
    answers = () => ({ body: data });
    await arrive("/analytics", React.createElement(AnalyticsClient, { canWrite: false }));
    assert.match(words(), /wifi guest/);
    assert.ok(!find("a", "Write this"));
  });
});

// --- Notification settings ------------------------------------------------------------

describe("notification settings in one line each", () => {
  const events = eventsInSection("documents");
  const usual = (def: NotifyEventDef, ch: NotifyChannel) => def.channels[ch] ?? false;
  const line = (over: Partial<Parameters<typeof sectionSummary>[0]> = {}) => sectionSummary({ events, usual, on: usual, mode: () => "instant", chat: false, ...over });

  test("the line says what is on, and how often email comes", () => {
    assert.equal(line(), "Bell and email");
    assert.equal(line({ mode: () => "digest_daily" }), "Bell and email, daily");
    assert.equal(line({ chat: true, mode: () => "digest_hourly" }), "Bell, email and chat, hourly");
    assert.equal(line({ on: (d, ch) => usual(d, ch) && !(ch === "email" && d.id === "mention") }), "Bell and some email");
    assert.equal(line({ on: (_d, ch) => ch === "bell" }), "Bell");
    assert.equal(line({ on: () => false }), "Off");
    assert.equal(sectionSummary({ events: eventsInSection("security"), usual, on: usual, mode: () => "instant", chat: false }), "Always sent");
  });

  test("folded until opened, and an email's link opens its section", async () => {
    const policy = Object.fromEntries(events.map((e) => [e.id, { channels: Object.fromEntries(Object.entries(e.channels).map(([ch, d]) => [ch, { default: d, control: "choose" }])), mode: "instant", modeLocked: false }]));
    const page = () => React.createElement(NotificationPreferences, { initial: emptyPrefs(), policy: policy as never, sections: ["documents", "security"], webhookConfigured: false, timeZone: "UTC" });
    await arrive("/account/notifications", page());
    const head = find("button", "Documents and comments")!;
    assert.equal(head.getAttribute("aria-expanded"), "false");
    assert.match(head.textContent!, /Bell and email/);
    assert.ok(!find("input", "Mentions by email"));
    await click("Documents and comments");
    await act(async () => (find("input", "Mentions by email") as HTMLInputElement).click());
    assert.match(find("button", "Documents and comments")!.textContent!, /Bell and some email/);
    await click("Documents and comments");
    assert.ok(!find("input", "Mentions by email"), "folded again, the choice kept");
    assert.match(find("button", "Documents and comments")!.textContent!, /some email/);
    await arrive("/account/notifications#notify-documents", page());
    assert.ok(find("input", "Mentions by email"));
  });
});
