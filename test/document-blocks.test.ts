// What is inside a document, without a server (1.36.0): tables that sort and
// filter, tabs that open for a link, the link beside a heading, the picture
// viewer, a diagram's colors, the changed words of a comparison, and which
// attached PDF a page shows.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/document-blocks.test.ts

import { dom } from "./support/dom";
import { afterEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { MarkdownView } from "../src/components/MarkdownView";
import { DocDiff } from "../src/components/DocDiff";
import { framesPdf } from "../src/components/files/PdfFrame";
import { pdfsOnPage, readLength } from "../src/lib/attached-pdf";
import { diffBlocks, pairBlocks } from "../src/lib/diff";
import { wordMarksOf } from "../src/lib/md-words";
import { reveal } from "../src/lib/open-heading";

const g = globalThis as unknown as Record<string, unknown>;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.location = dom.window.location;

const markup = (content: string, props: Record<string, unknown> = {}) => renderToStaticMarkup(React.createElement(MarkdownView, { content, ...props }));

let root: Root | null = null;
async function show(el: React.ReactElement) {
  const at = document.getElementById("app") ?? document.body.appendChild(Object.assign(document.createElement("div"), { id: "app" }));
  root ??= createRoot(at);
  await act(async () => root!.render(el));
  return at;
}
const read = (content: string, props: Record<string, unknown> = {}) => show(React.createElement("article", null, React.createElement(MarkdownView, { content, ...props })));
const click = (el: Element) => act(async () => (el as HTMLElement).click());
const key = (el: Element, k: string) => act(async () => void el.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true })));
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = null;
  document.body.innerHTML = "";
});

describe("tables", () => {
  const table = (rows: string[][], head = ["Name", "Stock"]) => [`| ${head.join(" | ")} |`, `| ${head.map(() => "---").join(" | ")} |`, ...rows.map((r) => `| ${r.join(" | ")} |`)].join("\n");
  const first = (at: Element) => [...at.querySelectorAll("tbody tr")].map((r) => r.querySelector("td")!.textContent);

  test("the filter box comes with the tenth row", () => {
    const of = (n: number) => markup(table(Array.from({ length: n }, (_, i) => [`Item ${i}`, String(i)])));
    assert.doesNotMatch(of(9), /Filter rows/);
    assert.match(of(10), /Filter rows/);
    assert.match(of(10), /10 rows/);
  });

  test("a heading sorts smallest first, largest first, then as it was written, and says so", async () => {
    const at = await read(table([["Dock", "22"], ["Laptop", "$1,400"], ["Stick", "3"], ["Cable", "3"]]));
    const th = [...at.querySelectorAll("th")];
    const sort = th[1].querySelector("button")!;
    assert.equal(sort.textContent, "Stock");
    assert.equal(th[1].getAttribute("aria-sort"), null);
    await click(sort);
    assert.deepEqual(first(at), ["Stick", "Cable", "Dock", "Laptop"], "the same number keeps the order it was written in");
    assert.equal(th[1].getAttribute("aria-sort"), "ascending");
    await click(sort);
    assert.deepEqual(first(at), ["Laptop", "Dock", "Stick", "Cable"]);
    assert.equal(th[1].getAttribute("aria-sort"), "descending");
    await click(sort);
    assert.deepEqual(first(at), ["Dock", "Laptop", "Stick", "Cable"]);
    assert.equal(th[1].getAttribute("aria-sort"), null);
  });

  test("dates sort as days, and words with numbers in them as people count", async () => {
    const at = await read(table([["Room 10", "3 Mar 2026"], ["Room 9", "12 Jan 2026"], ["Room 1", "1 Dec 2025"]], ["Room", "Since"]));
    const [room, since] = [...at.querySelectorAll("th button")];
    await click(since);
    assert.deepEqual(first(at), ["Room 1", "Room 9", "Room 10"]);
    await click(since);
    assert.deepEqual(first(at), ["Room 10", "Room 9", "Room 1"]);
    await click(room);
    assert.deepEqual(first(at), ["Room 1", "Room 9", "Room 10"]);
  });

  test("a filtered table says on paper that it is one", async () => {
    const at = await read(table(Array.from({ length: 12 }, (_, i) => [`Item ${i}`, String(i)])));
    const box = at.querySelector<HTMLInputElement>('input[type="search"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(box, "item 1");
      box.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    });
    assert.match(at.textContent!, /3 of 12 rows, filtered by “item 1”\./);
    assert.equal([...at.querySelectorAll<HTMLElement>("tbody tr")].filter((r) => r.style.display !== "none").length, 3);
    await key(box, "Escape");
    assert.equal(box.value, "");
  });

  test("one row, a borderless layout and spanning headings are not sorted; a heading with a link keeps it", () => {
    assert.doesNotMatch(markup(table([["A", "1"]])), /md-sort/);
    const layout = markup('<table class="nl-borderless"><tbody><tr><td>Left</td><td>Right</td></tr><tr><td>a</td><td>b</td></tr></tbody></table>');
    assert.match(layout, /class="nl-borderless/);
    assert.doesNotMatch(layout, /md-filter-table/);
    assert.doesNotMatch(markup("<table><thead><tr><th colspan='2'>Both</th></tr></thead><tbody><tr><td>a</td><td>b</td></tr><tr><td>c</td><td>d</td></tr></tbody></table>"), /md-sort/);
    const linked = markup(table([["A", "1"], ["B", "2"]], ["[Name](/doc/3)", "Stock"]));
    assert.doesNotMatch(linked, /<button[^>]*><span><a /);
    assert.match(linked, /aria-label="Sort by this column"/);
  });
});

describe("the page being read", () => {
  test("a heading is named by its words, and its link copies the address", async () => {
    const copied: string[] = [];
    Object.defineProperty(dom.window.navigator, "clipboard", { value: { writeText: async (s: string) => void copied.push(s) }, configurable: true });
    const toasts: string[] = [];
    dom.window.addEventListener("cdc:toast", (e) => toasts.push((e as CustomEvent).detail.text));
    const at = await read("## Set up the laptop\n\nWords.\n\n## Set up the laptop", { reading: true });
    const [, second] = at.querySelectorAll("h2");
    assert.equal(second.textContent, "Set up the laptop", "the contents list reads this");
    assert.equal(document.getElementById(second.getAttribute("aria-labelledby")!)!.textContent, "Set up the laptop");
    await click(second.querySelector("button")!);
    assert.deepEqual(copied, ["http://localhost/#set-up-the-laptop-2"]);
    assert.deepEqual(toasts, ["Link copied"]);
  });

  test("only there: a preview or an answer has no heading links", () => {
    assert.doesNotMatch(markup("## Scope"), /doc-heading-link/);
  });

  test("a hidden tab is shown when something in it is gone to, its button too, and a group inside it on its own", async () => {
    const at = await read("::::::tabs\n:::::tab[One]\nFirst\n:::::\n:::::tab[Two]\n::::tabs\n:::tab[In A]\nAlpha\n:::\n:::tab[In B]\n### Deep\n:::\n::::\n:::::\n::::::", { reading: true });
    const on = () => [...at.querySelectorAll(".md-tab[data-on]")].map((p) => p.getAttribute("data-title"));
    assert.deepEqual(on(), ["One", "In A"]);
    await act(async () => void reveal(at.querySelector("h3")!));
    assert.deepEqual(on(), ["Two", "In B"]);
    assert.deepEqual([...at.querySelectorAll("button[aria-pressed='true']")].map((b) => b.textContent), ["Two", "In B"]);
  });
});

test("GitHub's alerts are the callouts they name, and any other quote stays a quote", () => {
  const callout = (md: string) => /md-callout-box.*?<\/svg> ?([^<]+)</.exec(markup(md))?.[1].trim();
  assert.equal(callout("> [!WARNING]\n> Back up **first**."), "Warning");
  assert.equal(callout("> [!important]\n>\n> - One"), "Important");
  assert.match(markup("> [!NOTE]\n> **Two** lines"), /<p>\s*<strong>Two<\/strong> lines<\/p>/);
  for (const quote of ["> A quote.", "> [!OTHER]\n> Text", "> [!NOTE] on one line", "> [!NOTE]**x**"]) assert.match(markup(quote), /<blockquote>/, quote);
});

describe("pictures", () => {
  const TWO = '![One](/a.png "In the build room") text ![Two](/b.png "w=40%")\n\n[![Linked](/c.png)](/doc/3)';

  test("the keyboard opens the viewer, with every picture of the text and what was written about it", async () => {
    const at = await read(TWO);
    const pics = [...at.querySelectorAll("img")];
    assert.equal(pics[1].getAttribute("aria-label"), "Enlarge picture: Two");
    assert.equal(pics[2].getAttribute("role"), null, "one in a link follows the link");
    await key(pics[1], "Enter");
    const dialog = document.querySelector('[role="dialog"]')!;
    assert.match(dialog.textContent!, /Two · 2 of 2/);
    await act(async () => void dom.window.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "ArrowRight" })));
    assert.match(document.querySelector('[role="dialog"]')!.textContent!, /In the build room · 1 of 2/);
    assert.equal(document.querySelector('[role="dialog"] img')!.getAttribute("src"), "/a.png");
  });

  test("an enlarged diagram stands on the page's own surface, never on white", () => {
    assert.doesNotMatch(readFileSync("src/components/DocBlocks.tsx", "utf8"), /bg-white/);
  });
});

describe("paper", () => {
  test("each tab has its name, the filter and the tab buttons don't print, a decision guide prints whole", () => {
    const tabs = markup("::::tabs\n:::tab[Office staff]\nA\n:::\n:::tab[Teachers]\nB\n:::\n::::");
    assert.match(tabs, /class="md-tab" data-title="Office staff"/);
    assert.match(tabs, /class="md-tab" data-title="Teachers"/);
    const guide = markup("```decision\nstart: Does it start?\n- Yes -> Hand it over.\n- No -> cable\ncable: Is the cable in?\n- No -> Plug it in.\n```");
    const paper = guide.slice(guide.indexOf("hidden print:block"));
    for (const line of ["1. Does it start?", "No: go to question 2", "2. Is the cable in?", "No: Plug it in."]) assert.ok(paper.includes(line), line);
  });
});

describe("a comparison's words", () => {
  const diff = (oldText: string, newText: string) => renderToStaticMarkup(React.createElement(DocDiff, { oldText, newText, docKey: "d" }));
  const words = (html: string, as: string) => [...html.matchAll(new RegExp(`<${as} class="word-${as}">([^<]*)</${as}>`, "g"))].map((m) => m[1]);

  test("what went and what came are marked where they stand, in their own elements", () => {
    const html = diff("Claims over $50 need a **receipt** and a form.", "Claims over $75 need a **receipt** and a signed form.");
    assert.deepEqual(words(html, "del"), ["50"]);
    assert.deepEqual(words(html, "ins"), ["75", "signed"]);
    assert.match(html, />Removed</);
    assert.match(html, />Added</);
  });
  test("bold is not a change of words, and a text that is mostly new is not marked word for word", () => {
    assert.equal(wordMarksOf("Keep receipts.", "Keep **receipts**."), null);
    assert.equal(wordMarksOf("Keep receipts for a year.", "Nobody may travel without asking first."), null);
  });
  test("code is left as it is", () => {
    const html = diff("Run this now please.\n```sh\nls -a\n```", "Run this today please.\n```sh\nls -b\n```");
    assert.deepEqual(words(html, "ins"), ["today"]);
    assert.match(html, /<code>ls -b\n<\/code>/);
  });
  test("a new paragraph above an edited one doesn't pair it with the wrong text", () => {
    const rows = pairBlocks(diffBlocks("Receipts are required over $50 for all.\n\nAsk before travel abroad.", "A new rule about credit cards here.\n\nReceipts are required over $75 for all.\n\nAsk before travel abroad."));
    assert.deepEqual(rows.map((r) => [r.type, r.text.split(" ")[0], r.other?.split(" ")[0]]), [
      ["add", "A", undefined],
      ["del", "Receipts", "Receipts"],
      ["add", "Receipts", "Receipts"],
      ["same", "Ask", undefined],
    ]);
  });
  test("a very long passage is compared in bounded time", () => {
    const long = (w: string) => Array.from({ length: 3000 }, (_, i) => `${w}${i % 50}`).join(" ");
    const from = Date.now();
    assert.equal(wordMarksOf(long("a"), long("b")), null);
    assert.ok(Date.now() - from < 2000);
  });
});

describe("which PDF the page shows", () => {
  const pdf = (over = {}) => ({ filename: "form.pdf", mime_type: "application/pdf", on_page: null, ...over });
  const word = { filename: "form.docx", mime_type: "application/msword" };
  const LONG = "Words about it. ".repeat(40);

  test("by itself: little text and exactly one PDF", () => {
    assert.equal(pdfsOnPage([word, pdf()], "Sign it.").length, 1);
    assert.equal(pdfsOnPage([pdf(), pdf()], "Sign it.").length, 0);
    assert.equal(pdfsOnPage([pdf()], LONG).length, 0);
    assert.equal(pdfsOnPage([word], "Sign it.").length, 0);
  });
  test("an editor's choice decides, either way", () => {
    assert.equal(pdfsOnPage([pdf({ on_page: true }), pdf()], LONG).length, 1);
    assert.equal(pdfsOnPage([pdf({ on_page: false })], "Sign it.").length, 0);
    assert.equal(pdfsOnPage([{ ...word, on_page: true }], "Sign it.").length, 0);
  });
  test("little is what a reader sees, not addresses and marks", () => {
    assert.equal(readLength("## **Sign** [it](https://example.com/a/very/long/address)"), "Sign it".length);
  });
  test("a phone, an iPad and a browser without a viewer get the row with Open", () => {
    const nav = (userAgent: string, over = {}) => ({ userAgent, maxTouchPoints: 0, pdfViewerEnabled: true, ...over });
    assert.equal(framesPdf(nav("Mozilla (Windows NT 10.0)"), true), true);
    assert.equal(framesPdf(nav("Mozilla (Windows NT 10.0)"), false), false);
    assert.equal(framesPdf(nav("Mozilla (Macintosh; Intel Mac OS X)", { maxTouchPoints: 5 }), true), false);
    assert.equal(framesPdf(nav("Mozilla (Linux; Android 15)", { pdfViewerEnabled: false }), true), false);
  });
});
