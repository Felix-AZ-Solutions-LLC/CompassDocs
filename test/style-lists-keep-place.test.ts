// Lists keep their place (STYLEGUIDE §Lists keep their place, 1.29.0): a list with the shared filter box or the
// shared pager keeps them in the address, and a pane a whole page scrolls in remembers where it was.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/style-lists-keep-place.test.ts

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(__dirname, "..");
const files = (dir: string): string[] =>
  readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith(".tsx") ? [join(dir, e.name)] : []));
const read = (f: string) => readFileSync(join(ROOT, f), "utf8");
const at = (f: string, s: string, i: number) => `${relative(".", f)}:${s.slice(0, i).split("\n").length}`;

/** A filter box or a pager that isn't a page's list, with the reason. */
const NOT_A_PAGE_LIST: Record<string, string> = {
  "src/components/helpdesk/desk/reports/FilterBar.tsx": "the lucide icon of the same name; the reports keep their own address",
};

/** Full-height desk panes that aren't a page to come back to, with the reason. */
const NOT_A_PAGE_PANE: Record<string, string> = {
  "src/app/(desk)/desk/reports/layout.tsx": "the page that says reports aren't part of your role",
  "src/app/(desk)/desk/reports/loading.tsx": "a loading skeleton",
  "src/app/(desk)/desk/workflows/page.tsx": "an empty state, one screen tall",
  "src/app/(desk)/desk/tickets/[number]/reply/page.tsx": "the reply's own window",
  "src/components/helpdesk/desk/DeskGate.tsx": "the page that says something isn't available",
  "src/components/helpdesk/desk/recycle-bin/BinnedTicketPane.tsx": "one ticket, beside the list that keeps its place",
  "src/components/helpdesk/desk/ticket/NoTicketPane.tsx": "the empty pane beside the queue",
  "src/components/helpdesk/desk/ticket/TicketPane.tsx": "the conversation opens where its own rules say (§Helpdesk: the desk)",
  "src/components/helpdesk/desk/workflow-multi/RequestView.tsx": "one request",
  "src/components/helpdesk/desk/workflows/WorkflowBuilder.tsx": "the builder's canvas",
};

describe("lists keep their place", () => {
  test("a ListFilter's and a Pager's value come from the address", () => {
    const bad: string[] = [];
    for (const f of files("src")) {
      if (/components\/(ListFilter|Pager)\.tsx$/.test(f) || NOT_A_PAGE_LIST[f]) continue;
      const s = read(f);
      for (const m of s.matchAll(/<(ListFilter|Pager)\b/g)) if (!/\buseListParam\b/.test(s)) bad.push(at(f, s, m.index));
    }
    assert.deepEqual(bad, [], "keep the filter and the page with useListParam (lib/use-list-state)");
  });

  test("the app's main and a desk page's pane are ScrollPanes", () => {
    assert.match(read("src/app/(app)/layout.tsx"), /<ScrollPane as="main" id="main"/);
    const bad: string[] = [];
    for (const f of [...files("src/app/(desk)"), ...files("src/components/helpdesk/desk")]) {
      if (NOT_A_PAGE_PANE[f]) continue;
      const s = read(f);
      for (const m of s.matchAll(/<div className="(?=[^"]*\bmin-w-0\b)(?=[^"]*\bflex-1\b)[^"]*\boverflow-y-auto\b[^"]*">/g)) bad.push(at(f, s, m.index));
    }
    assert.deepEqual(bad, [], "use <ScrollPane> (components/ScrollPane)");
  });

  test("the exceptions still exist", () => {
    for (const f of [...Object.keys(NOT_A_PAGE_LIST), ...Object.keys(NOT_A_PAGE_PANE)]) assert.match(read(f), /overflow-y-auto|<ListFilter|<Pager/, f);
  });
});
