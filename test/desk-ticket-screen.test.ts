// What an open ticket asks the server for (components/helpdesk/desk): each
// thing once, nothing for a window or a menu that is still closed, and no
// page behind a link before somebody is at the link.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/desk-ticket-screen.test.ts

import { dom } from "./support/dom";
import { ahead } from "./support/links";
import { Address, visit } from "./support/next-address";
import { afterEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { DeskShell } from "../src/components/helpdesk/desk/DeskShell";
import { QueueLayout } from "../src/components/helpdesk/desk/queue/QueueLayout";
import { DeskApprovals } from "../src/components/helpdesk/desk/approvals/DeskApprovals";
import { TicketPane } from "../src/components/helpdesk/desk/ticket/TicketPane";

const g = globalThis as unknown as Record<string, unknown>;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.self = globalThis;
g.BroadcastChannel = undefined; // an open one keeps the process
for (const k of ["localStorage", "sessionStorage"]) Object.defineProperty(globalThis, k, { value: (dom.window as never)[k], configurable: true });
Object.defineProperty(globalThis, "location", { value: dom.window.location, configurable: true });
const match = (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
for (const on of [g, dom.window as unknown as Record<string, unknown>]) {
  on.matchMedia = match;
  on.ResizeObserver = on.IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

const T = "2026-12-29T10:00:00Z";
const TICKET = {
  id: 47, number: 1047, subject: "Laptop is slow", body: "It takes minutes.", status: "open", priority: "normal", team_id: 3, team_name: "IT", assignee_id: 1, assignee_name: "Sam",
  requester_id: 9, requester_name: "Ada", requester_email: "ada@example.com", category: "Hardware", subcategory: "Laptops", tags: [], source: "portal", form_data: {}, request_type_id: null,
  created_at: T, updated_at: T, merged_into: null, automated: 0, step_ref: "", due_label: "", sla_state: null, next_due: null, parent_ticket_id: null, in_workflow: false,
};
const DETAIL = {
  ticket: TICKET, messages: [], requester: { id: 9, name: "Ada", email: "ada@example.com" }, form: [], workflow: null, children: [], parent: null, suggested_articles: [], can_work: true,
  sla: { policy: null, first_reply: { due: null, met_at: null, state: null, label: "" }, resolve: { due: null, met_at: null, state: null, label: "" }, resolve_elapsed_percent: null },
};
const APPROVAL = {
  id: 5, decision: "pending", step_title: "Manager agrees", reason: "", ticket_number: 1045, ticket_ref: "", subject: "Standing desk", request_type_title: null, requester_id: 9, requester_name: "Ada",
  created_at: T, decided_at: null, decided_by_name: "", note: "", answers: [], body: "", attachments: [{ id: 31, name: "Quote.pdf", size: 2048, type: "application/pdf" }], can_decide: true,
};
const ANSWERS: [RegExp, unknown][] = [
  [/^\/api\/helpdesk\/tickets\/1047$/, DETAIL],
  [/^\/api\/helpdesk\/tickets\?/, { tickets: [{ ...TICKET, number: 1048, subject: "New badge" }], total: 1 }],
  [/^\/api\/helpdesk\/counts/, { views: { mine: 1 }, teams: [{ team_id: 3, name: "IT", icon: "laptop", open: 4 }], approvals_waiting: 0 }],
  [/^\/api\/helpdesk\/agents/, { agents: [{ user_id: 1, name: "Sam" }, { user_id: 2, name: "Lucía" }] }],
  [/^\/api\/helpdesk\/categories/, { categories: [] }],
  [/^\/api\/helpdesk\/recycle-bin/, { count: 2 }],
  [/^\/api\/helpdesk\/approvals\?state=pending/, { approvals: [APPROVAL, { ...APPROVAL, id: 6, ticket_number: 1046, attachments: [] }] }],
];
let asked: string[] = [];
g.fetch = async (url: string) => {
  asked.push(url.replace(/tab=[^&]*/, "tab="));
  const hit = ANSWERS.find(([k]) => k.test(url));
  return new Response(JSON.stringify(hit ? hit[1] : {}), { status: hit ? 200 : 404 });
};
const count = (path: string) => asked.filter((u) => u.startsWith(path)).length;

const router = { push() {}, replace() {}, refresh() {}, prefetch() {}, back() {}, forward() {} };
let root: Root | null = null;
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 60))));
async function openTicket() {
  await openDesk("/desk/tickets/1047", React.createElement(QueueLayout, null, React.createElement(TicketPane, { number: 1047 })));
  assert.match(document.body.textContent ?? "", /Laptop is slow.*New badge|New badge.*Laptop is slow/s);
}
async function openDesk(path: string, page: React.ReactNode) {
  asked = [];
  ahead.clear();
  visit(path);
  document.body.innerHTML = "<div></div>";
  root = createRoot(document.body.firstElementChild!);
  const h = React.createElement;
  const shell = h(
    DeskShell,
    {
      user: { id: 1, name: "Sam", theme: "light" },
      caps: { agent: true, admin: false, reports: true, workflows: true, settingsHref: "/desk/settings" },
      unread: 0,
      availability: "available",
      role: { key: "admin", label: "Admin" },
      roleCaps: ["tickets.assign_any", "tickets.change_priority", "tickets.reply_public", "tickets.internal_note", "tickets.delete"],
    } as never,
    page
  );
  act(() => root!.render(h(AppRouterContext.Provider, { value: router as never }, h(PathParamsContext.Provider, { value: { number: "1047" } }, h(Address, null, shell)))));
  await settle();
  await settle();
}
afterEach(async () => {
  act(() => root?.unmount());
  root = null;
});

describe("an open ticket", () => {
  test("asks for nothing twice, nor for what nobody has opened", async () => {
    await openTicket();
    assert.deepEqual(asked.filter((u, i) => asked.indexOf(u) !== i), [], "the same thing twice");
    for (const path of ["/api/users/mentionable", "/api/helpdesk/custom-fields", "/api/helpdesk/agents", "/api/helpdesk/categories"]) assert.equal(count(path), 0, `${path}, before anybody needs it`);
    assert.equal(count("/api/helpdesk/contacts?ticket=1047"), 1);
    assert.equal(count("/api/helpdesk/recycle-bin?count=1"), 1);
  });

  test("the Owner and Category menus have their lists once someone is at the properties", async () => {
    await openTicket();
    const owner = document.querySelector<HTMLButtonElement>('button[aria-label^="Owner:"]')!;
    act(() => owner.focus());
    await settle();
    assert.equal(count("/api/helpdesk/agents?team=3"), 1);
    assert.equal(count("/api/helpdesk/categories"), 1);
    act(() => owner.click());
    assert.match(document.querySelector('[role="menu"][aria-label="Owner"]')?.textContent ?? "", /Lucía/);
  });

  test("a page is asked for ahead of time at its link, not for every link on the screen", async () => {
    await openTicket();
    assert.deepEqual([...ahead], []);
    act(() => document.querySelector<HTMLAnchorElement>('a[href^="/desk/tickets/1048"]')!.focus());
    assert.equal(ahead.size, 1);
  });
});

// Which files an approver gets, and that they open: test/asking-for-help.test.ts.
test("the desk opens in the account's theme, whatever this browser had before", async () => {
  localStorage.setItem("compass-theme", "dark");
  document.documentElement.setAttribute("data-theme", "dark");
  await openDesk("/desk/news", null);
  assert.deepEqual([document.documentElement.getAttribute("data-theme"), localStorage.getItem("compass-theme")], ["light", "light"]);
});

test("an approval lists the request's files, each a link that opens it", async () => {
  await openDesk("/desk/approvals", React.createElement(DeskApprovals));
  const files = [...document.querySelectorAll('[data-testid="approval-files"]')];
  assert.equal(files.length, 1, "nothing where there are none");
  assert.match(files[0].textContent ?? "", /File.*Quote\.pdf/);
  assert.ok(files[0].querySelector('a[href^="/api/helpdesk/attachments/31"]'));
});
