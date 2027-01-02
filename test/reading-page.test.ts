// A document being read (1.37.0, STYLEGUIDE §A document being read): what its
// quiet line says and doesn't, notices only when there are any, the cards and
// the way on after the text, the bar at the bottom over more than one sheet,
// and the width and text size kept on the account.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/reading-page.test.ts

import { fixtures, request, call } from "./support/route-harness";
import { dom } from "./support/dom";
import { after, afterEach, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import React, { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { AckProvider } from "../src/components/AckState";
import { DocNotices } from "../src/components/DocNotices";
import { DocLinkCard } from "../src/components/doc/DocLinkCard";
import { LinkedFrom, PreviousNext } from "../src/components/doc/DocEnd";
import { DocAbout, DocTitle } from "../src/components/doc/DocTitle";
import { ReadingBar } from "../src/components/doc/ReadingBar";
import { ReadingColumn, ReadingDesk } from "../src/components/doc/ReadingDesk";
import { Sheet } from "../src/components/doc/Sheet";
import { readingPrefs } from "../src/lib/reading-prefs";

(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
const h = React.createElement;
const html = (el: ReactElement) => renderToStaticMarkup(h(AppRouterContext.Provider, { value: {} as never }, el));
function words(el: ReactElement): string {
  const read = document.createElement("template");
  read.innerHTML = html(el);
  return read.content.textContent ?? "";
}

const TITLE = {
  title: "Set up a laptop",
  type: "sop" as const,
  status: "published" as const,
  updatedAt: "2026-03-03T10:00:00Z",
  by: { name: "Maya Lindt", href: "/directory/4", about: "Lead · IT" },
  minutes: 4,
  lastReviewed: null,
};

describe("the quiet line", () => {
  test("type, when and by whom, and how long; no status on a published page", () => {
    const t = words(h(DocTitle, TITLE));
    assert.match(t, /^Set up a laptopSOP ·Updated .+ by Maya Lindt ·4 min read$/);
    assert.match(html(h(DocTitle, TITLE)), /href="\/directory\/4"/);
    assert.match(words(h(DocTitle, { ...TITLE, status: "draft" })), /Draft/);
  });
  test("Last reviewed for every reader once it has been, and never that it hasn't", () => {
    assert.match(words(h(DocTitle, { ...TITLE, lastReviewed: "3 Mar 2026" })), / ·Last reviewed 3 Mar 2026$/);
    assert.doesNotMatch(words(h(DocTitle, TITLE)), /review/i);
  });
  test("a confirmation that is done is said here, and is no notice", () => {
    const seed = { ackedAt: "2026-03-03T10:00:00Z", ackedVersionId: 1, ackedRev: 1, versionId: 1, rev: 1, canSubmit: true, prior: null };
    const page = (s: typeof seed | { ackedAt: null }) =>
      h(AckProvider, { seed: { ...seed, ...s } } as never, h(DocTitle, TITLE), h(DocNotices, { docId: 1, isDraft: false, branchCount: 0, pendingCount: 0, ack: { canSubmit: true } }));
    assert.match(words(page(seed)), /You confirmed it on /);
    assert.doesNotMatch(html(page(seed)), /data-doc-notices/);
    assert.doesNotMatch(words(page({ ackedAt: null })), /You confirmed it on /);
    assert.match(html(page({ ackedAt: null })), /data-doc-notices/);
  });
  test("tags, versions and the first author come after the text", () => {
    const t = html(h(DocAbout, { id: 7, tags: ["vpn"], versions: 2, writtenBy: { name: "Tom Becker", href: null } }));
    assert.match(t, /href="\/doc\/7\/history"[^>]*>2 versions</);
    assert.match(t, /\/search[^"]*vpn/);
    assert.match(t, /Written by.*Tom Becker/);
  });
});

describe("notices", () => {
  const none = { docId: 7, isDraft: false, branchCount: 0, pendingCount: 0 };
  test("one's own change that was sent back says who, when and why, and opens one's text", () => {
    const t = html(h(DocNotices, { ...none, sentBack: { id: 12, by: "Mara", at: "2026-03-03T10:00:00Z", note: "Old dates." } }));
    assert.match(t, /Mara sent your change back on [^<]*: “Old dates\.”/);
    assert.match(t, /href="\/doc\/7\/edit\?change=12"/);
    assert.match(html(h(DocNotices, { ...none, sentBack: { id: 12, by: "", at: "2026-03-03T10:00:00Z", note: "" } })), /Your change was sent back on [^<]*\d\./);
  });
  test("an ordinary page has none", () => assert.equal(html(h(DocNotices, none)), ""));
  test("what changed since the last visit is a row of them", () => {
    const t = html(h(DocNotices, { ...none, since: { count: 2, from: 31 } }));
    assert.match(t, /2 versions since you last read it\./);
    assert.match(t, /href="\/doc\/7\/history\?from=31&amp;to=current"/);
  });
});

describe("after the text", () => {
  const doc = { id: 9, title: "VPN from home", summary: "Reach the drives.", status: "published", space_name: "IT", space_icon: "💻" };
  test("a linked document names itself for whatever opens it beside this one", () => {
    const t = html(h(DocLinkCard, { doc, note: "Procedure for" }));
    assert.match(t, /<a [^>]*data-doc-link="9"[^>]*>/);
    assert.match(t, /Reach the drives\./);
    assert.match(t, /Procedure for · /);
    assert.equal(html(h(LinkedFrom, { docs: [] })), "");
  });
  test("Previous and Next, either or neither", () => {
    const a = { id: 1, title: "One" };
    assert.match(html(h(PreviousNext, { previous: a, next: null })), /rel="prev"/);
    assert.doesNotMatch(html(h(PreviousNext, { previous: a, next: null })), /rel="next"/);
    assert.equal(html(h(PreviousNext, { previous: null, next: null })), "");
  });
  test("what the page asks for comes before the way on, and that before feedback", () => {
    const page = readFileSync("src/app/(app)/doc/[id]/page.tsx", "utf8");
    const at = ["</DocEnd>", "<AckCard", "<PreviousNext", "<DocFeedback"].map((s) => page.indexOf(s));
    assert.ok(at.every((n, i) => n > (at[i - 1] ?? 0)), at.join(", "));
  });
});

describe("the bar at the bottom", () => {
  let root: Root | null = null;
  afterEach(async () => {
    if (root) await act(async () => root!.unmount());
    root = null;
    document.body.innerHTML = "";
  });
  async function page(...sheets: string[][]) {
    const at = document.body.appendChild(document.createElement("div"));
    root = createRoot(at);
    const part = (heads: string[], i: number) => h(Sheet, { key: i, children: h("article", { className: "doc-read" }, ...heads.map((t) => h("h2", { key: t }, t))) });
    await act(async () =>
      root!.render(
        h(ReadingDesk, null, h(ReadingColumn, null, ...sheets.map(part)), h("article", { className: "doc-read", key: "beside" }, h("h2", null, "Another document")), h(ReadingBar, { title: "T" }))
      )
    );
    await act(async () => void (await new Promise((r) => setTimeout(r, 120))));
    return at.querySelector('.read-bar');
  }
  test("goes by the headings of every sheet in the reading area, and no other text on the page", async () => {
    const bar = (await page(["One", "Two"], ["Three"]))!;
    assert.match(bar.textContent!, /\d of 3$/);
    await act(async () => void (bar.querySelector("button") as HTMLButtonElement).click());
    const nav = document.querySelector('nav[aria-label="Table of contents"]')!;
    assert.deepEqual([...nav.querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href")]), [["One", "#one"], ["Two", "#two"], ["Three", "#three"]]);
    assert.equal(nav.querySelectorAll('[aria-current="location"]').length, 1);
  });
  test("one heading is nothing to go through: no bar", async () => assert.equal(await page(["Only"]), null));
});

describe("the width and the text size", () => {
  test("normal until chosen; someone who had the whole app at Full keeps it", () => {
    assert.deepEqual(readingPrefs({}), { width: "normal", size: "normal" });
    assert.deepEqual(readingPrefs({ page_width: "wide", read_width: "" }), { width: "normal", size: "normal" });
    assert.deepEqual(readingPrefs({ page_width: "full", read_width: "" }), { width: "full", size: "normal" });
    assert.deepEqual(readingPrefs({ page_width: "full", read_width: "wide", read_size: "large" }), { width: "wide", size: "large" });
    assert.deepEqual(readingPrefs({ read_width: "huge", read_size: "tiny" }), { width: "normal", size: "normal" });
  });

  describe("on the account", () => {
    /* eslint-disable @typescript-eslint/no-require-imports */
    const PATCH = () => (require("../src/app/api/account/preferences/route") as typeof import("../src/app/api/account/preferences/route")).PATCH;
    const db = () => require("../src/lib/db") as typeof import("../src/lib/db");
    /* eslint-enable @typescript-eslint/no-require-imports */
    const fx = fixtures(`readpage${Date.now()}`);
    let who = 0;
    let session = "";
    before(async () => {
      who = await fx.user("reader");
      session = await fx.session(who);
    });
    after(async () => {
      await fx.cleanup();
      await db().pool().end();
    });
    const save = (body: unknown) => call(PATCH() as never, request("PATCH", "/api/account/preferences", session, body));
    const kept = async () => {
      const r = (await db().pool().query("SELECT read_width, read_size, page_width FROM users WHERE id = $1", [who])).rows[0];
      return [r.read_width, r.read_size, r.page_width];
    };
    test("each is kept on its own, and the app's own width stays as it was", async () => {
      const width = (await kept())[2];
      assert.equal((await save({ read_width: "wide" })).status, 200);
      assert.equal((await save({ read_size: "small" })).status, 200);
      assert.deepEqual(await kept(), ["wide", "small", width]);
    });
    test("anything else is refused, and nothing in that request is saved", async () => {
      assert.equal((await save({ read_size: "large", read_width: "enormous" })).status, 400);
      assert.equal((await save({ read_size: "12px" })).status, 400);
      assert.deepEqual((await kept()).slice(0, 2), ["wide", "small"]);
    });
  });
});

void dom;
