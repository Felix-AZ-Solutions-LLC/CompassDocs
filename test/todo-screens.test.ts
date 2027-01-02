// My to-dos and training in the browser (1.29.10): the list's order, its
// filters and notes, the next one after finishing, the quiz that keeps its
// answers and warns about blanks, "Remind everyone overdue", the team page,
// decks first with New deck behind its button, a real switch for new
// members, the due date and note of an assignment, and the numbers that open
// their list.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/todo-screens.test.ts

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
import { MoreMenu } from "../src/components/MoreMenu";
import { TodoList } from "../src/components/todo/TodoList";
import { DoneList } from "../src/components/todo/DoneList";
import { NextTodo } from "../src/components/todo/NextTodo";
import { RemindOverdue } from "../src/components/todo/RemindOverdue";
import { TeamTodos } from "../src/components/todo/TeamTodos";
import { TrainingPlayer } from "../src/components/TrainingPlayer";
import { TrainingDecks } from "../src/components/training/Decks";
import { TrainingPrograms } from "../src/components/training/Programs";
import { TrainingOverview } from "../src/components/training/Overview";
import { byUrgency, type DoneItem, type TodoItem } from "../src/lib/todo-shared";
import { oldTrainingAddress } from "../src/lib/todo-redirects";

const g = globalThis as unknown as Record<string, unknown>;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.self = globalThis;
for (const k of ["localStorage", "sessionStorage"]) Object.defineProperty(globalThis, k, { value: (dom.window as never)[k], configurable: true });
Object.defineProperty(globalThis, "location", { value: dom.window.location, configurable: true });

type Call = { method: string; url: string; body: any };
let calls: Call[] = [];
let answer: (c: Call) => { status?: number; body: unknown } | undefined = () => undefined;
g.fetch = async (url: string, init?: RequestInit) => {
  const c = { method: init?.method ?? "GET", url, body: init?.body ? JSON.parse(String(init.body)) : undefined };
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
  const page = React.createElement(
    AppRouterContext.Provider,
    { value: router as never },
    React.createElement(Address, null, el, React.createElement(DialogHost), React.createElement(ToastHost))
  );
  document.body.innerHTML = `<div>${renderToString(page)}</div>`;
  const mismatches: unknown[] = [];
  act(() => void (root = hydrateRoot(document.body.firstElementChild as HTMLElement, page, { onRecoverableError: (e) => mismatches.push(e) })));
  await settle();
  assert.deepEqual(mismatches, [], "hydrates as the server drew it");
}
const nameOf = (el: Element) => (el.getAttribute("aria-label") ?? el.textContent ?? "").replace(/\s+/g, " ").trim();
const find = (sel: string, name: string | RegExp) => [...document.querySelectorAll<HTMLElement>(sel)].find((e) => (typeof name === "string" ? nameOf(e) === name : name.test(nameOf(e))));
const one = (sel: string, name: string | RegExp) => {
  const el = find(sel, name);
  assert.ok(el, `no ${sel} "${name}" among: ${[...document.querySelectorAll(sel)].map(nameOf).join(" | ")}`);
  return el;
};
const click = async (el: HTMLElement) => {
  await act(async () => el.click());
  await settle();
};
const button = (name: string | RegExp) => click(one("button", name));
const type = async (el: Element, value: string) => {
  const proto = { SELECT: "HTMLSelectElement", TEXTAREA: "HTMLTextAreaElement" }[el.tagName] ?? "HTMLInputElement";
  await act(async () => {
    Object.getOwnPropertyDescriptor((dom.window as any)[proto].prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(new dom.window.Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
  });
  await settle();
};
const text = () => document.body.textContent!.replace(/\s+/g, " ");
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
const titles = () => [...document.querySelectorAll("li")].map((li) => li.querySelector("a")?.textContent ?? "");

beforeEach(() => {
  calls = [];
  pushed = [];
  answer = () => undefined;
});
afterEach(leave);

const todo = (over: Partial<TodoItem> & Pick<TodoItem, "key" | "kind" | "title">): TodoItem => ({
  detail: "5 min", href: `/${over.key}`, action: "Read", due_at: null, days_left: null, overdue: false, again: "", note: "", note_by: "", set: null, ...over,
});
const LIST = [
  todo({ key: "policy:2", kind: "policy", title: "Remote work", set: { name: "New starter", label: "New starter · 1 of 3 done", position: 1 } }),
  todo({ key: "training:1", kind: "training", title: "Fire safety", detail: "slide 4 of 9", action: "Continue", due_at: "2027-01-08T00:00:00Z", days_left: 9, note: "Before the audit <b>Friday</b>", note_by: "Dana" }),
  todo({ key: "approval:1", kind: "approval", title: "Laptop for Ana", action: "Decide", href: "/help/approvals" }),
  todo({ key: "policy:1", kind: "policy", title: "Code of conduct", due_at: "2026-12-28T00:00:00Z", days_left: -1, overdue: true, again: "Changed since you confirmed 2026-10-01", set: { name: "New starter", label: "New starter · 1 of 3 done", position: 2 } }),
].sort(byUrgency);

describe("To do and Done", () => {
  const list = (over = {}) => React.createElement(TodoList, { items: LIST, kinds: ["policy", "training", "approval"], reviews: 2, done: 1, ...over } as never);

  test("late first, then who is waiting, then by date; the first one has the primary button; a note is text", async () => {
    await arrive("/todo", list());
    assert.deepEqual(titles(), ["Code of conduct", "Laptop for Ana", "Fire safety", "Remote work"]);
    assert.ok(one("a", "Read Code of conduct").className.includes("bg-compass-600"));
    assert.ok(!one("a", "Continue Fire safety").className.includes("bg-compass-600"));
    assert.match(text(), /Dana: Before the audit <b>Friday<\/b>/);
    assert.match(text(), /1 day late/);
    assert.match(text(), /Changed since you confirmed/);
    assert.equal(one("a", /2 changes to documents wait in Review/).getAttribute("href"), "/review");
  });

  test("a kind is kept in the address; policies stand in their sets; a kind the person doesn't have shows everything", async () => {
    await arrive("/todo?kind=policies", list());
    assert.deepEqual(titles(), ["Remote work", "Code of conduct"], "the set's own order");
    assert.match(text(), /New starter · 1 of 3 done/);
    await button("Training");
    assert.equal(address(), "/todo?kind=training");
    assert.deepEqual(titles(), ["Fire safety"]);
    await arrive("/todo?kind=approvals", list({ kinds: ["policy", "training"], items: LIST.filter((i) => i.kind !== "approval") }));
    assert.equal(titles().length, 3);
  });

  test("nothing left says so, and leads to what was done", async () => {
    await arrive("/todo", list({ items: [], reviews: 0 }));
    assert.match(text(), /You're up to date/);
    assert.equal(one("a", "See what you've done").getAttribute("href"), "/todo/done");
  });

  test("Done has the outcome, the day and the certificate", async () => {
    const items: DoneItem[] = [
      { key: "training:1", kind: "training", title: "Phishing", detail: "quiz 4 of 5", href: "/training/take/1", done_at: "2026-12-01T10:00:00Z", outcome: "Completed", certificate: "/training/certificate/1" },
      { key: "training:2", kind: "training", title: "Old one", detail: "", href: "/training/take/2", done_at: "2026-11-01T10:00:00Z", outcome: "Waived", certificate: null },
    ];
    await arrive("/todo/done", React.createElement(DoneList, { items, kinds: ["training"] }));
    assert.deepEqual(titles(), ["Phishing", "Old one"]);
    assert.equal(one("a", "Certificate for Phishing").getAttribute("href"), "/training/certificate/1");
    assert.equal(find("a", "Certificate for Old one"), undefined);
  });

  test("the next one is offered where the last was finished; the last one says so; a failure says nothing", async () => {
    answer = () => ({ body: { left: 3, next: { kind: "policy", title: "Remote work", href: "/doc/2" } } });
    await arrive("/doc/1", React.createElement(NextTodo, { kind: "policy", id: 1 }));
    assert.equal(calls[0].url, "/api/todo?kind=policy&id=1");
    assert.match(text(), /3 left\. Next: Remote work/);
    assert.equal(one("a", "Read Remote work").getAttribute("href"), "/doc/2");
    answer = () => ({ body: { left: 0, next: null } });
    await arrive("/doc/1", React.createElement(NextTodo, { kind: "policy", id: 1 }));
    assert.match(text(), /That was the last one/);
    answer = () => ({ status: 500, body: { error: "no" } });
    await arrive("/doc/1", React.createElement(NextTodo, { kind: "policy", id: 1 }));
    assert.equal(document.querySelector("main,p,a"), null);
  });

  test("the old addresses", () => {
    assert.equal(oldTrainingAddress({}, true), "/todo?kind=training");
    assert.equal(oldTrainingAddress({ tab: "decks", deck: "7", show: "overdue", evil: "x" }, true), "/training/decks?deck=7&show=overdue");
    assert.equal(oldTrainingAddress({ tab: "matrix", q: "ana" }, true), "/training/people?q=ana");
    assert.equal(oldTrainingAddress({ tab: "decks", deck: "7" }, false), "/todo?kind=training", "the program's pages are for who runs it");
    assert.equal(oldTrainingAddress({ tab: ["decks"] }, true), "/todo?kind=training");
  });
});

describe("a quiz keeps its answers", () => {
  const quizzes = [[{ text: "Pick a color", options: ["Blue", "Red"], multi: false }], [], [{ text: "Pick two", options: ["A", "B", "C"], multi: true }, { text: "Which way", options: ["Up", "Down"], multi: false }]];
  const player = (over = {}) =>
    React.createElement(TrainingPlayer, {
      assignmentId: 7, title: "Fire", spaceName: "Ops", slides: ["One", "Two", "Three"], quizzes, passPct: 80, quizScore: null, quizTotal: null, complianceText: "I did it.", initialSlide: 0, completedAt: null, dueAt: null, ...over,
    } as never);
  const checked = () => [...document.querySelectorAll<HTMLInputElement>("input")].map((i) => i.checked);
  const kept = () => calls.filter((c) => c.body?.action === "answers").map((c) => c.body.answers);

  test("what was ticked before is ticked; a tick is saved a moment later, and at once on the way out", async () => {
    await arrive("/training/take/7", player({ keptAnswers: [[1], [0, 9], [5]] }));
    assert.deepEqual(checked(), [false, true], "and what no longer fits the questions is dropped");
    await click(document.querySelectorAll<HTMLElement>("input")[0]);
    assert.deepEqual(kept(), []);
    await button(/Save & exit/);
    assert.deepEqual(kept(), [[[0], [0], []]]);
    assert.deepEqual(pushed, ["/todo"]);
    await arrive("/training/take/7", player());
    await click(document.querySelectorAll<HTMLElement>("input")[0]);
    await settle(800);
    assert.equal(kept().length, 2, "without leaving");
  });

  test("the bar has as many pieces as there are slides, and the confirmation beside them", async () => {
    await arrive("/training/take/7", player({ initialSlide: 1 }));
    const bar = document.querySelector('[role="group"][aria-label="Slide 2 of 3"]')!;
    assert.deepEqual([...bar.querySelectorAll("button")].map((b) => b.getAttribute("aria-label")), ["Slide 1", "Slide 2", "Slide 3", "Confirmation"]);
    assert.equal(bar.querySelectorAll("button.flex-1").length, 3);
    assert.match(text(), /Slide 2 of 3/);
  });

  test("blanks are named with a way to their slide, and handing in asks first", async () => {
    await arrive("/training/take/7", player({ keptAnswers: [[0], [0, 1], []], initialSlide: 3 }));
    assert.match(text(), /1 not answered yet: ?Question 3, slide 3/);
    await button("Submit answers");
    assert.match(text(), /1 question has no answer/);
    await button("Go back");
    assert.equal(calls.filter((c) => c.body?.action === "quiz").length, 0);
    await button("Question 3, slide 3");
    assert.match(text(), /Which way/);
  });

  test("with nothing answered there is nothing to hand in", async () => {
    await arrive("/training/take/7", player({ initialSlide: 3 }));
    assert.match(text(), /Nothing is answered yet/);
    assert.ok(one("button", "Submit answers").hasAttribute("disabled"));
  });

  test("a wrong one links to its slide until it is answered again, and never says what is right", async () => {
    answer = (c) => (c.body?.action === "quiz" ? { body: { score: 1, total: 3, passed: false, results: [false, true, false] } } : undefined);
    await arrive("/training/take/7", player({ keptAnswers: [[1], [0, 1], [1]], initialSlide: 3 }));
    await button("Submit answers");
    assert.match(text(), /Look again at: ?Question 1, slide 1 ?Question 3, slide 3/);
    await button("Question 1, slide 1");
    assert.match(text(), /Incorrect/);
    assert.ok(!/correct answer|the right answer/i.test(text()));
    await click(document.querySelectorAll<HTMLElement>("input")[0]);
    await button("Confirmation");
    assert.ok(!text().includes("Question 1, slide 1"));
    assert.match(text(), /Question 3, slide 3/);
  });

  test("finishing offers the next one; a preview saves nothing", async () => {
    answer = (c) => (c.url.startsWith("/api/todo?") ? { body: { left: 1, next: { kind: "training", title: "Phishing", href: "/training/take/8" } } } : undefined);
    await arrive("/training/take/7", player({ quizzes: [[], [], []], initialSlide: 3 }));
    await button("I confirm — mark complete");
    await settle(50);
    assert.match(text(), /1 left\. Next: Phishing/);
    calls = [];
    await arrive("/training/preview/1", player({ preview: true }));
    await click(document.querySelectorAll<HTMLElement>("input")[0]);
    await button("Exit");
    assert.deepEqual(calls, []);
  });
});

test("a More menu that explains its choices: each item is called by its label and described by its line", async () => {
  await arrive(
    "/compliance/policies",
    React.createElement(MoreMenu, { name: "Travel", items: [{ key: "stop", label: "Stop requiring", description: "Nobody is asked anymore. Confirmations are kept." }, { key: "x", label: "Retire policy…", danger: true }] })
  );
  await button("More actions for Travel");
  const [stop, retire] = document.querySelectorAll('[role="menuitem"]');
  assert.equal(stop.getAttribute("aria-label"), "Stop requiring");
  assert.equal(document.getElementById(stop.getAttribute("aria-describedby")!)!.textContent, "Nobody is asked anymore. Confirmations are kept.");
  assert.equal(retire.getAttribute("aria-describedby"), null);
});

describe("remind everyone overdue", () => {
  const preview = { people: [{ name: "Ana", titles: ["Code of conduct"] }, { name: "Ben", titles: ["Remote work", "Travel"] }], items: 3, left_out: [{ name: "Cy", title: "Travel", why: "Reminded 2 days ago", again_at: "2027-01-03T12:00:00Z" }] };
  test("says who, and who is left out and why, before it sends", async () => {
    let sent = 0;
    answer = (c) => (c.method === "POST" ? { body: { ok: true, people: 2, items: 3 } } : { body: preview });
    await arrive("/todo/team", React.createElement(RemindOverdue, { kinds: ["policy"], scope: "team", onSent: () => void sent++ }));
    await button("Remind everyone overdue");
    assert.deepEqual(calls.map((c) => `${c.method} ${c.url}`), ["GET /api/todo/remind-overdue?kind=policy&scope=team"]);
    const said = dialog()!.textContent!.replace(/\s+/g, " ");
    assert.match(said, /2 people about policies/);
    assert.match(said, /Cy, Travel: reminded 2 days ago \(again from /);
    await button("Remind 2 people");
    assert.deepEqual(calls[1].body, { kind: "policy", scope: "team" });
    assert.equal(dialog(), null);
    assert.equal(sent, 1);
  });
  test("nobody to remind: it says why, and there is nothing to press", async () => {
    answer = () => ({ body: { people: [], items: 0, left_out: preview.left_out } });
    await arrive("/todo/team", React.createElement(RemindOverdue, { kinds: ["policy"], scope: "team" }));
    await button("Remind everyone overdue");
    assert.match(dialog()!.textContent!, /was reminded lately/);
    assert.equal(find("button", /^Remind \d|^Send/), undefined);
    answer = () => ({ body: { people: [], items: 0, left_out: [] } });
    await arrive("/training/overview", React.createElement(RemindOverdue, { kinds: ["training"], scope: "all" }));
    await button("Remind everyone overdue");
    assert.match(dialog()!.textContent!, /Nobody is overdue/);
    assert.ok(!/Only policies/.test(dialog()!.textContent!));
  });
});

describe("My team", () => {
  const P = { group_id: 1, user_id: 5, user_name: "Ana", username: "ana", assignment_id: 50, document_id: 9, title: "Travel", status: "overdue", due_at: "2026-12-01T00:00:00Z", acknowledged_at: null, reminded_at: null, hidden_count: 1, via_handbook_title: null, asked_through_handbook: false, may_remind: true };
  const T = { group_id: 1, user_id: 6, name: "Ben", username: "ben", deck: "Fire", due_at: null, completed_at: null, source: "manual", last_slide: 2, assignment_id: 60, reminded_at: null, may_remind: true };
  beforeEach(() => {
    answer = (c) => {
      if (c.method === "POST") return { body: { ok: true } };
      if (c.url === "/api/compliance/team") return { body: { groups: [{ id: 1, name: "Support" }], rows: [P, { ...P, user_id: 6, user_name: "Ben", username: "ben", assignment_id: null, title: null, status: null, hidden_count: 0 }] } };
      if (c.url === "/api/training/team") return { body: { groups: [{ id: 1, name: "Support" }], rows: [T] } };
    };
  });
  test("one table for both, a hidden policy as a number, and each Remind to its own route", async () => {
    await arrive("/todo/team", React.createElement(TeamTodos, { policy: true, training: true, leads: { policy: true, training: true } }));
    assert.match(text(), /Support ?2 members · 0 done · 2 not done/);
    assert.match(text(), /and 1 policy you can't view/);
    await button("Remind Ana about Travel");
    await button("Remind Ben about Fire");
    assert.deepEqual(calls.filter((c) => c.method === "POST").map((c) => [c.url, c.body.assignment_id]), [["/api/compliance/team", 50], ["/api/training/team", 60]]);
    await button("Overdue");
    assert.equal(document.querySelectorAll("tbody tr").length, 1);
    assert.equal(address(), "/todo/team?show=overdue");
  });
  test("a half the viewer may not open isn't asked for; someone who leads nobody has no button for everyone", async () => {
    await arrive("/todo/team", React.createElement(TeamTodos, { policy: false, training: true, leads: { policy: false, training: false } }));
    assert.ok(!calls.some((c) => c.url.includes("compliance")));
    assert.equal(find("button", "Remind everyone overdue"), undefined);
    assert.equal(find("a", "Ben"), undefined, "nor a record they can't open");
  });
});

describe("running training", () => {
  const deck = (id: number, title: string, over = {}) => ({ id, document_id: id, title, space_name: "Ops", space_icon: "", active: 1, due_days: 14, assign_new_members: 1, archived_at: null, pass_pct: 80, recert_months: null, tag: "", require_signature: 0, assigned: 4, completed: 1, waived: 0, overdue: 0, stall_slide: null, ...over });
  const ADMIN = { decks: [deck(1, "Fire", { overdue: 2 }), deck(2, "Phishing")], programs: [{ id: 3, name: "Onboarding", active: 1, assign_new_members: 1, decks: [{ id: 1, title: "Fire" }] }], archived_count: 0, candidates: [], users: [{ id: 5, label: "Ana" }], groups: [] };
  beforeEach(() => {
    answer = (c) => {
      if (c.method !== "GET") return { body: { ok: true, assigned: 1, people: 1 } };
      if (c.url === "/api/training/decks") return { body: ADMIN };
      if (c.url.startsWith("/api/training/decks/")) return { body: { rows: [], question_stats: [] } };
      if (c.url === "/api/training/overview") return { body: { overview: { decks: 2, people_assigned: 4, open: 3, overdue: 2, completed: 1, waived: 0 }, decks: ADMIN.decks, attention: { rows: [], total: 0 } } };
    };
  });

  test("the decks come first; New deck is a button; the Overdue number's list", async () => {
    await arrive("/training/decks", React.createElement(TrainingDecks));
    assert.equal(find("input", /published document/), undefined);
    assert.deepEqual([...document.querySelectorAll("li > button")].map((b) => b.textContent!.replace(/\d.*/, "")), ["Fire", "Phishing"]);
    await button("New deck");
    assert.match(dialog()!.textContent!, /New training deck/);
    await arrive("/training/decks?only=overdue", React.createElement(TrainingDecks));
    assert.equal(document.querySelectorAll("li > button").length, 1);
  });

  test("the numbers open the list behind them", async () => {
    await arrive("/training/overview", React.createElement(TrainingOverview));
    const links = Object.fromEntries([...document.querySelectorAll("dl a")].map((a) => [a.textContent, a.getAttribute("href")]));
    assert.deepEqual(links, { "Active decks": "/training/decks", "People with assignments": "/training/people", "Overall completion": "/training/decks?sort=progress", Overdue: "/training/decks?only=overdue" });
  });

  test("new members: a switch that says how it is, and changes it", async () => {
    await arrive("/training/programs", React.createElement(TrainingPrograms));
    const sw = document.querySelector<HTMLElement>('[role="switch"]')!;
    assert.equal(sw.getAttribute("aria-checked"), "true");
    assert.match(text(), /Everyone who joins gets every deck in it/);
    await click(sw);
    assert.deepEqual(calls.find((c) => c.method === "PATCH")!.body, { assign_new_members: false });
    assert.equal(find("button", /Auto-assign/), undefined);
  });

  test("assigning takes a due date and a note", async () => {
    // Counted from today: the box takes no day that has passed.
    const day = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
    await arrive("/training/decks?deck=2", React.createElement(TrainingDecks));
    await button("Assign");
    assert.match(dialog()!.textContent!, /due 14 days from today/);
    await click(dialog()!.querySelector<HTMLElement>('[role="switch"]')!);
    await type(dialog()!.querySelector('input[type="date"]')!, day);
    await type(dialog()!.querySelector("textarea")!, "Before the audit");
    await button("Assign to everyone");
    const sent = calls.find((c) => c.method === "POST")!;
    assert.equal(sent.url, "/api/training/decks/2");
    assert.deepEqual(sent.body, { everyone: true, due_date: day, note: "Before the audit" });
    assert.equal(dialog(), null);
  });
});
