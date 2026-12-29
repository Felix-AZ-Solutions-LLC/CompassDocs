// The draft keeper's hook (components/drafts/use-draft, 1.29.0) in jsdom:
// typing is kept, offered back, swapped with what is typed, and says so when
// something newer was saved.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/use-draft.test.ts

import { dom } from "./support/dom";
import { afterEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import React, { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { DraftOwner } from "../src/components/drafts/DraftOwner";
import { DraftNotice } from "../src/components/drafts/DraftNotice";
import { useDraft, type DraftKeeper } from "../src/components/drafts/use-draft";
import { readDrafts } from "../src/lib/drafts";

const g = globalThis as unknown as Record<string, unknown>;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.localStorage = dom.window.localStorage;

let root: Root | null = null;
let page: { text: string; setText: (t: string) => void; draft: DraftKeeper };

function Page({ saved, base, thing, auto, separate }: { saved: string; base: string | null; thing: string; auto?: boolean; separate?: boolean }) {
  const [text, setText] = useState(saved);
  const draft = useDraft<{ text: string }>({ thing, value: { text }, dirty: text !== saved, base, auto, separate, onRestore: (d) => setText(d.text) });
  page = { text, setText, draft };
  return React.createElement(DraftNotice, { draft });
}

function open(p: Partial<Parameters<typeof Page>[0]> = {}, owner = "u42") {
  root = createRoot(document.body.appendChild(document.createElement("div")));
  act(() => root!.render(React.createElement(DraftOwner, { owner, clock: "browser", children: React.createElement(Page, { saved: "saved", base: "2026-12-29T10:00:00.000Z", thing: "doc:12", ...p }) })));
}
function leave() {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
}
const type = (t: string) => act(() => page.setText(t));
const kept = () => readDrafts("u42", "doc:12").map((e) => (e.data as { text: string }).text);

afterEach(() => {
  if (root) leave();
  dom.window.localStorage.clear();
});

describe("useDraft", () => {
  test("a page that stays open after saving: what was saved goes, words typed since are kept (1.29.4)", () => {
    open();
    type("saved words");
    act(() => page.draft.flush() && undefined);
    assert.deepEqual(kept(), ["saved words"]);
    type("saved words and more");
    act(() => page.draft.clear({ text: "saved words" }));
    assert.deepEqual(kept(), []);
    leave();
    assert.deepEqual(kept(), ["saved words and more"]);
  });
  test("drafts still on offer stay on offer when a save says so (1.29.4)", () => {
    open();
    type("mine");
    act(() => void page.draft.setAside());
    type("theirs and mine");
    act(() => page.draft.clear(undefined, { others: true }));
    assert.ok(page.draft.offer);
    leave();
    assert.deepEqual(kept(), ["mine"]);
  });
  test("kept while typing, offered on return, put back on Restore", () => {
    open();
    type("my words");
    leave();
    assert.deepEqual(kept(), ["my words"]);
    open();
    assert.equal(page.text, "saved");
    assert.ok(page.draft.offer);
    act(() => page.draft.restore());
    assert.equal(page.text, "my words");
    assert.equal(page.draft.offer, null);
    assert.deepEqual(kept(), ["my words"], "still kept until it is saved");
    act(() => page.draft.clear());
    assert.deepEqual(kept(), []);
  });

  test("kept by itself after a moment, without leaving", async () => {
    open();
    type("my words");
    await act(() => new Promise((r) => setTimeout(r, 2_200)));
    assert.deepEqual(kept(), ["my words"]);
    assert.ok(page.draft.keptAt);
  });

  test("Discard removes it", () => {
    open();
    type("my words");
    leave();
    open();
    act(() => page.draft.discard());
    assert.equal(page.draft.offer, null);
    assert.deepEqual(kept(), []);
  });

  test("Restore over typed text swaps the two", () => {
    open();
    type("older");
    leave();
    open();
    type("newer");
    act(() => page.draft.restore());
    assert.equal(page.text, "older");
    act(() => page.draft.restore());
    assert.equal(page.text, "newer");
  });

  test("something newer was saved since: it says so, before and after Restore", () => {
    open();
    type("my words");
    leave();
    open({ saved: "someone else's", base: "2026-12-29T11:00:00.000Z" });
    assert.equal(page.draft.offer?.stale, true);
    assert.match(document.body.textContent!, /a newer version has been saved since/);
    act(() => page.draft.restore());
    assert.equal(page.draft.restored?.stale, true);
    leave();
    open({ saved: "someone else's", base: "2026-12-29T11:00:00.000Z" });
    assert.equal(page.draft.offer?.stale, true, "still after a reload");
  });

  test("text typed back to what is saved leaves no draft", () => {
    open();
    type("my words");
    leave();
    dom.window.localStorage.removeItem("compass-draft:u42:doc:12");
    open();
    type("x");
    type("saved");
    leave();
    assert.deepEqual(kept(), []);
  });

  test("auto puts it back without asking", () => {
    open({ auto: true });
    type("my words");
    leave();
    open({ auto: true });
    assert.equal(page.text, "my words");
    assert.equal(page.draft.offer, null);
    assert.deepEqual(kept(), ["my words"]);
  });

  test("another account is offered nothing", () => {
    open();
    type("my words");
    leave();
    open({}, "u43");
    assert.equal(page.draft.offer, null);
    assert.deepEqual(kept(), []);
  });
});
