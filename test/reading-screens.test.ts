// What the reader's page does without a server (1.29.3): ticks that stay with
// their step, "3 of 8 done", which version counts as read, tag links, and
// the header's menu.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/reading-screens.test.ts

import { dom } from "./support/dom";
import { afterEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { MarkdownView } from "../src/components/MarkdownView";
import { MoreMenu } from "../src/components/MoreMenu";
import { Tag } from "../src/components/Badges";
import { readSteps } from "../src/lib/checklist-steps";
import { sinceRead } from "../src/lib/since-read";
import { withCopiedFiles } from "../src/lib/duplicate-document";
import { renamed } from "../src/lib/attachment-files";
import { parseSearchQuery, tagSearchHref } from "../src/lib/search-query";

const g = globalThis as unknown as Record<string, unknown>;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.localStorage = dom.window.localStorage;
g.StorageEvent = dom.window.StorageEvent;

const steps = (content: string) => {
  const html = renderToStaticMarkup(React.createElement(MarkdownView, { content, docKey: "1" }));
  return [...html.matchAll(/type="checkbox"/g)].length;
};

let root: Root | null = null;
async function show(content: string, docKey = "7", checklistProgress = true) {
  const at = document.getElementById("app") ?? document.body.appendChild(Object.assign(document.createElement("div"), { id: "app" }));
  root ??= createRoot(at);
  await act(async () => root!.render(React.createElement(MarkdownView, { content, docKey, checklistProgress })));
  return {
    boxes: () => [...at.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')],
    ticked: () => [...at.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].filter((b) => b.checked).map((b) => b.getAttribute("aria-label")),
    text: () => at.textContent ?? "",
    button: (name: string) => [...at.querySelectorAll("button")].find((b) => b.textContent?.trim() === name),
  };
}
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = null;
  document.body.innerHTML = "";
  dom.window.localStorage.clear();
});

describe("checklists", () => {
  test("a tick stays with its step when lines are added above, moved, or edited around it", async () => {
    let v = await show("- [ ] Back up\n- [ ] Reboot\n- [ ] Check\n- [ ] Reboot");
    assert.match(v.text(), /0 of 4 done/);
    assert.equal(v.button("Start over"), undefined);
    await act(async () => v.boxes()[1].click());
    await act(async () => v.boxes()[2].click());
    assert.match(v.text(), /2 of 4 done/);
    // Two lines above, and Check goes first.
    v = await show("New words.\n\n- [ ] Tell people\n- [ ] Check\n- [ ] Back up\n- [ ] Reboot\n- [ ] Reboot");
    assert.deepEqual(v.ticked(), ["Check", "Reboot"]);
    assert.equal(v.boxes()[3].checked, true, "the first Reboot, not the second");
    assert.match(v.text(), /2 of 5 done/);
    // A step whose words changed is a new step.
    v = await show("- [ ] Check twice\n- [ ] Reboot");
    assert.deepEqual(v.ticked(), ["Reboot"]);
  });

  test("Start over clears them all, and Undo has something to put back", async () => {
    const v = await show("1. [ ] One\n2. [ ] Two\n   - [ ] Under two");
    for (const b of v.boxes()) await act(async () => b.click());
    assert.match(v.text(), /All 3 done/);
    await act(async () => v.button("Start over")!.click());
    assert.deepEqual(v.ticked(), []);
    assert.match(v.text(), /0 of 3 done/);
    assert.equal(dom.window.localStorage.length, 0);
  });

  test("a tick from before 1.29.3 carries over where it can only mean one step; the old keys go", async () => {
    const store = dom.window.localStorage;
    // Every "- [ ]" of a document shared one key: with one step it is that step's.
    store.setItem("cdchk:9:0:0", "1");
    store.setItem("cdchk:91:0:0", "1");
    let v = await show("- [ ] Only", "9");
    assert.deepEqual(v.ticked(), ["Only"]);
    assert.equal(store.getItem("cdchk:9:0:0"), null);
    assert.equal(store.getItem("cdchk:91:0:0"), "1", "another document's are its own");
    // With several, which was done can't be told: none is claimed.
    v = await show("- [ ] One\n- [ ] Two", "91");
    assert.deepEqual(v.ticked(), []);
    assert.equal(store.getItem("cdchk:91:0:0"), null);
  });

  test("one step has no count; a comparison has none either; no document, no ticks kept", async () => {
    assert.ok(!/of 1/.test((await show("- [ ] Only")).text()));
    assert.ok(!/done, kept/.test((await show("- [ ] One\n- [ ] Two", "7", false)).text()));
    assert.equal(steps("- [ ] One\n- [ ] Two"), 2);
    assert.deepEqual(readSteps("{"), []);
  });
});

test("which version a reader had: the newest before their last view, or their own", () => {
  const me = { id: 1, name: "Ana", username: "ana" };
  const v = (id: number, at: string, by: number | null = 2, author = "Bo") => ({ id, created_at: `2026-01-${at}T00:00:00Z`, published_by: by, author }) as never;
  const read = (at: string | null) => (at ? new Date(`2026-01-${at}T12:00:00Z`) : null);
  const all = [v(4, "04"), v(3, "03"), v(2, "02"), v(1, "01")];
  assert.deepEqual(sinceRead(all, read("02"), me), { count: 2, from: 2 });
  assert.equal(sinceRead(all, read("04"), me), null);
  assert.equal(sinceRead(all, null, me), null);
  assert.equal(sinceRead([v(4, "04")], new Date("2025-01-01"), me), null, "read before its history starts");
  assert.deepEqual(sinceRead([v(4, "04"), v(3, "03", 1), v(1, "01")], read("01"), me), { count: 1, from: 3 }, "their own save counts as read");
  assert.equal(sinceRead([v(4, "04", 2, "Ana"), v(1, "01")], read("01"), me), null, "their words, published by somebody else");
});

test("a tag's link finds that tag and nothing looser", () => {
  const back = (tag: string) => parseSearchQuery(new URL(tagSearchHref(tag), "http://x").searchParams.get("q")!);
  for (const tag of ["release", "on call", "c++", "a:b", "-old", "über"]) {
    assert.deepEqual(back(tag), { text: "", filters: { tag }, hasFilters: true });
  }
  assert.match(renderToStaticMarkup(React.createElement(Tag, { label: "a b", href: tagSearchHref("a b") })), /^<a [^>]*href="\/search\?q=tag%3A%22a\+b%22&amp;only=search"/);
  assert.match(renderToStaticMarkup(React.createElement(Tag, { label: "a" })), /^<span/);
});

test("a copy's text points at its own files, and only those", () => {
  const map = new Map([[1, 90], [12, 91]]);
  assert.equal(
    withCopiedFiles('![a](/api/attachments/1 "w=50%") [b](/api/attachments/12) <video src="/api/attachments/123">', map),
    '![a](/api/attachments/90 "w=50%") [b](/api/attachments/91) <video src="/api/attachments/123">'
  );
});

test("a renamed file keeps its ending and stays one plain name", () => {
  assert.equal(renamed("Guide", "scan.PDF"), "Guide.pdf");
  assert.equal(renamed("Guide.pdf", "scan.pdf"), "Guide.pdf");
  assert.equal(renamed("Guide.docx", "scan.pdf"), "Guide.docx.pdf");
  assert.equal(renamed("C:\\x\\Guide", "scan.pdf"), "Guide.pdf");
  assert.equal(renamed("a\u202egnp", "x.pdf"), "a gnp.pdf");
  assert.equal(renamed(" .. ", "x.pdf"), null);
  assert.equal(renamed("n".repeat(400), "x.pdf")!.length, 255);
});

test("the document's More menu says More, and is named after its page", () => {
  const html = renderToStaticMarkup(React.createElement(MoreMenu, { name: "Runbook", labeled: true, items: [{ key: "a", label: "A" }] }));
  assert.match(html, />More /);
  assert.match(html, /aria-label="More actions for Runbook"/);
  assert.ok(!html.includes("data-tt="), "a button with words has no tooltip");
});
