// Writing a document (1.29.4, components/DocEditor) in jsdom, against a small
// make-believe server: Ctrl S saves and stays, a new document gets its
// address without losing the page, many files make one document, a save for
// the reviewers is never sent by Ctrl S, and two people on one page choose.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/doc-editor-screen.test.ts

import { dom } from "./support/dom";
import { Address, address, visit } from "./support/next-address";
import { afterEach, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import type { Editor } from "@tiptap/core";
import { DocEditor } from "../src/components/DocEditor";
import { DraftOwner } from "../src/components/drafts/DraftOwner";
import { readDrafts } from "../src/lib/drafts";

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
let asked: string[] = [];
let answer = true;
w.confirm = (m: string) => (asked.push(m), answer);

// ── The server ──────────────────────────────────────────────────────────────
interface Doc {
  [k: string]: unknown;
  id: number;
  title: string;
  content: string;
  status: string;
  updated_at: string;
}
type Call = { method: string; url: string; body: Record<string, unknown> | null };
let docs: Map<number, Doc>;
let calls: Call[];
let clock: number;
let author: string;
let refuse: ((c: Call) => [number, object] | null) | null;
let hold: Promise<void> | null;
const tick = () => new Date((clock += 1000)).toISOString();
const row = (id: number, p: Partial<Doc> = {}): Doc => ({
  id,
  space_id: 1,
  category_id: null,
  parent_id: null,
  title: "Runbook",
  type: "knowledge",
  status: "draft",
  summary: "",
  tags: [],
  content: "First.\n\nSecond.\n\nThird.",
  publish_at: null,
  archive_at: null,
  summary_points: [],
  applies_to: "",
  updated_at: tick(),
  ...p,
});
const listOf = (t: unknown) => String(t ?? "").split(",").map((x) => x.trim()).filter(Boolean);
function serve(c: Call): [number, object] {
  const no = refuse?.(c);
  if (no) return no;
  const [, id, rest] = /^\/api\/documents(?:\/(\d+))?(\/\w+)?/.exec(c.url) ?? [];
  if (rest === "/attachments") return [200, { attachment: { id: 9, filename: (c.body as { name?: string })?.name, url: `/api/attachments/${calls.length}` } }];
  if (rest) return [200, { others: [], docs: [] }];
  if (c.url.startsWith("/api/tags")) return [200, { tags: [{ tag: "deploy", count: 3 }], complete: true }];
  if (c.method === "POST" && !id) {
    const doc = row(100 + docs.size, { ...(c.body as object), tags: listOf(c.body!.tags) });
    docs.set(doc.id, doc);
    return [201, { doc, can_publish: true }];
  }
  const doc = docs.get(Number(id));
  if (!doc) return [404, { error: "Not found." }];
  if (c.method === "GET") return [200, { doc }];
  const b = c.body!;
  if (b.base_updated_at && Date.parse(doc.updated_at) > Date.parse(String(b.base_updated_at))) return [409, { conflict: true, error: "Someone saved.", current_author: author }];
  const { base_updated_at: _b, versionNote: _v, continue_edit: _c, stay: _s, ...fields } = b;
  void [_b, _v, _c, _s];
  Object.assign(doc, fields, { title: String(b.title).trim(), tags: listOf(b.tags), updated_at: tick() });
  return [200, { doc: { ...doc }, can_publish: true }];
}
g.fetch = async (url: string, init?: RequestInit) => {
  const raw = init?.body;
  const body = raw instanceof FormData ? { name: (raw.get("file") as File).name } : raw ? JSON.parse(String(raw)) : null;
  const c = { method: init?.method ?? "GET", url: String(url), body };
  calls.push(c);
  if (hold && c.method !== "GET" && !c.url.endsWith("/editing")) await hold;
  const [status, data] = serve(c);
  return new Response(JSON.stringify(data), { status });
};
const writes = () => calls.filter((c) => c.method !== "GET" && /^\/api\/documents(\/\d+)?$/.test(c.url));

// ── The page ────────────────────────────────────────────────────────────────
let routed: string[] = [];
let toasts: string[] = [];
const router = { push: (u: string) => routed.push(`push ${u}`), replace: (u: string) => routed.push(`replace ${u}`), refresh: () => routed.push("refresh"), prefetch() {}, back() {}, forward() {} };
dom.window.addEventListener("cdc:toast", (e) => toasts.push((e as CustomEvent).detail.text));
let root: Root | null = null;
const settle = (ms = 20) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));

type Props = Partial<Parameters<typeof DocEditor>[0]>;
async function open(id: number | null, props: Props = {}) {
  act(() => visit(id ? `/doc/${id}/edit` : "/doc/new"));
  const d = id ? docs.get(id)! : null;
  const initial = d ? { ...d } : { space_id: 1, title: "", type: "knowledge", status: "draft", summary: "", tags: [], content: "", parent_id: null };
  root = createRoot(document.body.appendChild(document.createElement("div")));
  const editor = React.createElement(DocEditor, {
    spaces: [{ id: 1, name: "Operations", icon: "📦" }, { id: 2, name: "People", icon: "🧑" }],
    initial: { author: "", ...initial } as never,
    mode: id ? "edit" : "create",
    canPublish: true,
    ...props,
  });
  act(() =>
    root!.render(
      React.createElement(AppRouterContext.Provider, { value: router as never }, React.createElement(Address, null, React.createElement(DraftOwner, { owner: "u7", clock: "browser", children: editor })))
    )
  );
  await settle(40);
}
function leave() {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
}
const text = () => document.body.textContent ?? "";
const rich = () => (document.querySelector(".ProseMirror") as unknown as { editor: Editor }).editor;
const button = (name: string | RegExp) =>
  Array.from(document.querySelectorAll<HTMLElement>("button, a")).find((b) => (typeof name === "string" ? b.textContent?.trim() === name : name.test(b.textContent ?? "")))!;
const click = async (el: HTMLElement) => {
  assert.ok(el, "it is on the page");
  act(() => el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 })));
  await settle();
};
const field = (label: string) =>
  (document.querySelector(`[aria-label="${label}"]`) ?? Array.from(document.querySelectorAll("label")).find((l) => l.textContent?.startsWith(label))!.querySelector("input, textarea, select")) as HTMLInputElement;
const type = (el: HTMLInputElement, value: string) =>
  act(() => {
    const proto = el.tagName === "TEXTAREA" ? (w.HTMLTextAreaElement as typeof HTMLTextAreaElement).prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
const write = (words: string) => act(() => void rich().chain().insertContentAt(rich().state.doc.content.size, `<p>${words}</p>`).run());
const press = () => act(() => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "s", ctrlKey: true, bubbles: true, cancelable: true })));
const ctrlS = async () => {
  press();
  await settle();
};
const kept = (thing: string) => readDrafts("u7", thing).map((e) => (e.data as { content: string }).content);

beforeEach(() => {
  docs = new Map([[5, row(0)]].map(([, d]) => [5, { ...(d as Doc), id: 5 }]));
  calls = [];
  routed = [];
  toasts = [];
  asked = [];
  answer = true;
  refuse = null;
  hold = null;
  author = "Kim";
});
clock = Date.parse("2026-12-29T10:00:00Z");
afterEach(() => {
  if (root) leave();
  dom.window.localStorage.clear();
});

describe("Ctrl S", () => {
  test("saves and stays, says Saved, and the next one saves over what it saved", async () => {
    await open(5);
    write("Fourth.");
    assert.match(text(), /Unsaved changes/);
    await ctrlS();
    assert.equal(docs.get(5)!.content, "First.\n\nSecond.\n\nThird.\n\nFourth.");
    assert.deepEqual(routed, []);
    assert.doesNotMatch(text(), /Unsaved changes/);
    assert.match(text(), /Saved/);
    assert.ok(button("Close"), "Cancel would not be true any more");
    write("Fifth.");
    await ctrlS();
    assert.match(String(docs.get(5)!.content), /Fifth\.$/);
    const [one, two] = writes();
    assert.equal(one.body!.stay, true);
    assert.equal(one.body!.continue_edit, undefined, "the first save is a version of its own");
    assert.equal(two.body!.continue_edit, true, "the next one goes on with it");
    assert.notEqual(two.body!.base_updated_at, one.body!.base_updated_at);
  });
  test("with nothing new it sends nothing", async () => {
    await open(5);
    await ctrlS();
    assert.equal(writes().length, 0);
    assert.match(text(), /Saved/);
  });
  test("a published document stays published, a draft stays a draft", async () => {
    docs.get(5)!.status = "published";
    await open(5);
    write("More.");
    await ctrlS();
    assert.equal(writes()[0].body!.status, "published");
  });
  test("words typed while it saves are not called saved, and a second Ctrl S takes them", async () => {
    await open(5);
    write("Fourth.");
    let go = () => {};
    hold = new Promise((r) => (go = r));
    press();
    await settle();
    write("Fifth.");
    press();
    go();
    hold = null;
    await settle(60);
    assert.equal(writes().length, 2);
    assert.match(String(docs.get(5)!.content), /Fourth\.\n\nFifth\.$/);
    assert.doesNotMatch(text(), /Unsaved changes/);
  });
  test("without the second Ctrl S they stay unsaved, and are kept on this device", async () => {
    await open(5);
    write("Fourth.");
    let go = () => {};
    hold = new Promise((r) => (go = r));
    press();
    await settle();
    write("Fifth.");
    go();
    hold = null;
    await settle(60);
    assert.match(text(), /Unsaved changes/);
    leave();
    assert.deepEqual(kept("doc:5").map((c) => /Fifth\.$/.test(c)), [true]);
  });
  test("a saved draft is not offered again, and the change note goes with its save", async () => {
    await open(5);
    await click(button(/^Details/));
    await click(button(/^Change note/));
    type(field("Change note"), "Added the fourth step");
    write("Fourth.");
    await ctrlS();
    assert.equal(writes()[0].body!.versionNote, "Added the fourth step");
    assert.equal(field("Change note").value, "");
    assert.doesNotMatch(text(), /Unsaved changes/);
    leave();
    assert.deepEqual(kept("doc:5"), []);
  });
  test("a failed save says so and loses nothing", async () => {
    await open(5);
    write("Fourth.");
    refuse = (c) => (c.method === "PUT" ? [500, { error: "The database is busy." }] : null);
    await ctrlS();
    assert.ok(toasts.includes("The database is busy."));
    assert.match(text(), /Unsaved changes/);
    refuse = null;
    await ctrlS();
    assert.match(String(docs.get(5)!.content), /Fourth\.$/);
  });
  test("the button still saves and closes", async () => {
    await open(5);
    write("Fourth.");
    await click(button("Save draft"));
    assert.deepEqual(routed, ["refresh", "push /doc/5"]);
    assert.equal(writes()[0].body!.stay, undefined);
  });
});

describe("someone whose changes are reviewed", () => {
  test("Ctrl S keeps the text here and sends nothing", async () => {
    docs.get(5)!.status = "published";
    await open(5, { canPublish: false });
    write("Fourth.");
    await ctrlS();
    assert.equal(writes().length, 0);
    assert.match(toasts.join(), /Kept on this device\. Submit for review/);
    assert.equal(kept("doc:5").length, 1);
    assert.match(text(), /Unsaved changes/);
  });
  test("when the server says so first, too", async () => {
    await open(5);
    write("Fourth.");
    refuse = (c) => (c.method === "PUT" ? [200, { needs_review: true }] : null);
    await ctrlS();
    assert.match(toasts.join(), /Submit for review/);
    assert.match(text(), /Unsaved changes/);
    assert.equal(kept("doc:5").length, 1);
  });
});

describe("a new document", () => {
  test("its first Ctrl S makes a draft and gives the page its address, with the same editor", async () => {
    await open(null);
    type(field("Document title"), "New one");
    write("Words.");
    const before = rich();
    await ctrlS();
    assert.equal(address(), "/doc/101/edit");
    assert.equal(rich(), before, "the page was not loaded again");
    assert.deepEqual(routed, []);
    assert.match(text(), /Edit document/);
    assert.doesNotMatch(text(), /Not saved yet|Unsaved changes/);
    write("More.");
    await ctrlS();
    assert.deepEqual(writes().map((c) => c.method), ["POST", "PUT"]);
    assert.match(String(docs.get(101)!.content), /Words\.\n\nMore\.$/);
    write("Unsaved.");
    leave();
    assert.deepEqual([kept("doc:new").length, kept("doc:101").length], [0, 1], "its draft is its own from here on");
  });
  test("closing it goes to the document, and Back goes past the empty form", async () => {
    await open(null);
    type(field("Document title"), "New one");
    await ctrlS();
    await click(button("Close"));
    assert.deepEqual(routed, ["refresh", "replace /doc/101"]);
  });
  test("without a title nothing is made, and it says why", async () => {
    await open(null);
    write("Words.");
    await ctrlS();
    assert.equal(writes().length, 0);
    assert.match(toasts.join(), /title/);
  });
  test("three files at once make one document, and all of them land in the text", async () => {
    await open(null);
    write("Start.");
    const files = [new File(["a"], "one.png", { type: "image/png" }), new File(["b"], "two.pdf", { type: "application/pdf" }), new File(["c"], "three.svg", { type: "image/svg+xml" })];
    const picker = document.querySelector<HTMLInputElement>('input[type="file"][multiple]')!;
    Object.defineProperty(picker, "files", { value: files, configurable: true });
    act(() => void picker.dispatchEvent(new Event("change", { bubbles: true })));
    await settle(80);
    assert.equal(writes().filter((c) => c.method === "POST").length, 1);
    const now = rich().storage.markdown.getMarkdown();
    assert.match(now, /!\[one\]\(\/api\/attachments\/\d+\)/);
    assert.match(now, /[^!]\[two\.pdf\]\(\/api\/attachments\/\d+\)/);
    assert.match(now, /[^!]\[three\.svg\]\(/, "an svg can carry script: a link, never shown");
    assert.ok(now.indexOf("one") < now.indexOf("two") && now.indexOf("two") < now.indexOf("three"), now);
    assert.equal(address(), "/doc/101/edit");
    assert.match(text(), /Saved as a draft, so your files have a place/);
  });
  test("a file that is too big says so and makes nothing", async () => {
    await open(null, { maxMb: 0.000001 });
    const picker = document.querySelector<HTMLInputElement>('input[type="file"][multiple]')!;
    Object.defineProperty(picker, "files", { value: [new File(["abc"], "big.pdf")], configurable: true });
    act(() => void picker.dispatchEvent(new Event("change", { bubbles: true })));
    await settle();
    assert.match(text(), /“big\.pdf” is too big/);
    assert.equal(writes().length, 0);
  });
});

describe("two people, one page", () => {
  const theySave = (p: Partial<Doc>) => Object.assign(docs.get(5)!, p, { updated_at: tick() });
  const radio = (part: number, side: 0 | 1) => document.querySelectorAll<HTMLInputElement>('[data-testid="clash"] fieldset')[part].querySelectorAll<HTMLInputElement>("input")[side];

  test("different parts: both stay, and nothing is saved before the person says so", async () => {
    await open(5);
    write("Fourth.");
    theySave({ content: "First, by Kim.\n\nSecond.\n\nThird." });
    await ctrlS();
    assert.match(text(), /Kim saved this document while you were writing/);
    assert.equal(docs.get(5)!.content, "First, by Kim.\n\nSecond.\n\nThird.");
    await click(button("Use these choices"));
    assert.equal(document.querySelector('[data-testid="clash"]'), null);
    assert.match(text(), /Unsaved changes/);
    assert.equal(docs.get(5)!.content, "First, by Kim.\n\nSecond.\n\nThird.");
    await ctrlS();
    assert.equal(docs.get(5)!.content, "First, by Kim.\n\nSecond.\n\nThird.\n\nFourth.");
  });
  test("the same part: it has to be chosen, and the words that lose are kept, also after saving", async () => {
    await open(5);
    act(() => void rich().commands.setContent("First, by me.\n\nSecond.\n\nThird.", { emitUpdate: true }));
    theySave({ content: "First, by Kim.\n\nSecond.\n\nThird." });
    await click(button("Save draft"));
    assert.equal((button("Use these choices") as HTMLButtonElement).disabled, true);
    await click(radio(0, 1));
    await click(button("Use these choices"));
    assert.match(rich().getText(), /First, by Kim\./);
    assert.match(text(), /We kept what you wrote/);
    write("Fourth.");
    await click(button("Save draft"));
    assert.match(String(docs.get(5)!.content), /by Kim[\s\S]*Fourth/);
    leave();
    assert.deepEqual(kept("doc:5").map((c) => c.includes("by me")), [true]);
  });
  test("all mine, all theirs, and back to the text without choosing", async () => {
    await open(5);
    write("Fourth.");
    theySave({ content: "Kim's.", title: "Kim's title" });
    await ctrlS();
    await click(button("Back to my text"));
    assert.match(rich().getText(), /Fourth/);
    await ctrlS();
    await click(button("Keep all mine"));
    assert.equal(field("Document title").value, "Runbook");
    await ctrlS();
    assert.equal(docs.get(5)!.title, "Runbook");
    assert.match(String(docs.get(5)!.content), /Fourth/);
    write("Fifth.");
    theySave({ content: "Kim again." });
    await ctrlS();
    await click(button("Take all theirs"));
    assert.equal(rich().getText(), "Kim again.");
    assert.doesNotMatch(text(), /Unsaved changes/);
  });
  test("a save of theirs that changed nothing here is no question", async () => {
    await open(5);
    write("Fourth.");
    theySave({});
    await ctrlS();
    assert.equal(document.querySelector('[data-testid="clash"]'), null);
    assert.match(String(docs.get(5)!.content), /Fourth/);
  });
  test("they unpublished it: Ctrl S never publishes it again by itself", async () => {
    docs.get(5)!.status = "published";
    await open(5);
    write("Fourth.");
    theySave({ status: "draft" });
    await ctrlS();
    assert.equal(docs.get(5)!.status, "draft");
    assert.doesNotMatch(String(docs.get(5)!.content), /Fourth/);
    assert.match(text(), /unpublished by Kim/);
  });
});

describe("the tools", () => {
  test('"/" lists what can be inserted; Enter puts it in and takes the word out; Escape keeps it', async () => {
    await open(5);
    act(() => void rich().chain().focus("end").splitBlock().run());
    await settle(40);
    act(() => void rich().commands.insertContent("/cal"));
    const list = document.querySelector('[data-testid="slash-menu"] [role="listbox"]')!;
    assert.match(list.textContent!, /Callout/);
    assert.ok(document.querySelector(".ProseMirror")!.getAttribute("aria-activedescendant"));
    act(() => void document.querySelector(".ProseMirror")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));
    assert.equal(document.querySelector('[data-testid="slash-menu"]'), null);
    assert.match(rich().storage.markdown.getMarkdown(), /Third\.\n\n:::tip\nYour advice here\.\n\n:::/);
    act(() => void rich().chain().focus("end").insertContent({ type: "paragraph", content: [{ type: "text", text: "/tab" }] }).run());
    assert.ok(document.querySelector('[data-testid="slash-menu"]'));
    act(() => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })));
    assert.equal(document.querySelector('[data-testid="slash-menu"]'), null);
    assert.match(rich().getText(), /\/tab/);
  });
  test("Undo and Redo are in the row, off while there is nothing to take back", async () => {
    await open(5);
    const tool = (label: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
    assert.deepEqual([tool("Undo").disabled, tool("Redo").disabled], [true, true]);
    write("Fourth.");
    await click(tool("Undo"));
    assert.doesNotMatch(rich().getText(), /Fourth/);
    assert.equal(tool("Redo").disabled, false);
  });
  test("the Insert menu puts the same blocks into the Markdown", async () => {
    await open(5);
    await click(button("Markdown"));
    await click(button("Insert"));
    await click(Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).find((x) => x.textContent === "Quiz question")!);
    assert.match(document.querySelector<HTMLTextAreaElement>("textarea.font-mono")!.value, /:::quiz\nQ:/);
  });
});

describe("writing on the sheet (1.38.0)", () => {
  const sheets = () => Array.from(document.querySelectorAll(".doc-desk[data-read-width][data-read-size] .doc-sheet"));
  const onIt = () => sheets()[0].querySelector('.doc-sheet-page [aria-label="Document title"]');
  test("the title and the text are on the sheet readers see, in every tab", async () => {
    await open(5);
    assert.equal(sheets().length, 1);
    assert.equal((onIt() as HTMLTextAreaElement).value, "Runbook");
    assert.ok(sheets()[0].querySelector(".doc-sheet-page > article.doc-read .ProseMirror.doc-prose"));
    assert.equal(sheets()[0].querySelector('[aria-label="Formatting"]'), null, "the formatting row is over the sheet, not on it");
    await click(button("Markdown"));
    assert.ok(onIt() && sheets()[0].querySelector("textarea.font-mono"));
    await click(button("Preview"));
    assert.ok(onIt() && sheets()[0].querySelector("article.doc-read .doc-prose"));
  });
  test("a pasted title is one line, and Enter goes on to the text", async () => {
    await open(5);
    const title = onIt() as HTMLInputElement;
    type(title, "Two\nlines");
    assert.equal((onIt() as HTMLTextAreaElement).value, "Two lines");
    title.focus();
    act(() => void title.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));
    assert.ok(document.activeElement?.classList.contains("ProseMirror"));
  });
  test("the preview has a sheet for each part", async () => {
    Object.assign(docs.get(5)!, { content: "First.\n\n::page-break[Part two]\n\nSecond." });
    await open(5);
    await click(button("Preview"));
    assert.deepEqual(sheets().map((s) => s.querySelector("article")!.textContent!.trim()), ["First.", "Part two\nSecond."]);
    assert.equal(sheets()[1].querySelector('[aria-label="Document title"]'), null);
  });
  test("a cover: one switch, off at first; the title and the summary are written on it, and it is saved", async () => {
    Object.assign(docs.get(5)!, { summary: "Who does what.", cover: false });
    await open(5);
    await click(button(/^Details/));
    const sw = document.querySelector<HTMLElement>('[role="switch"]')!;
    assert.equal(sw.getAttribute("aria-checked"), "false");
    assert.equal(document.querySelector(".doc-cover"), null);
    await click(sw);
    const cover = document.querySelector(".doc-sheet > .doc-cover")!;
    assert.ok(cover.querySelector('[aria-label="Document title"]'));
    type(cover.querySelector('[aria-label="Summary, on the cover"]') as HTMLInputElement, "Who does what, and when.");
    assert.equal([...document.querySelectorAll("label")].filter((l) => l.textContent?.startsWith("Summary")).length, 0, "one field for it, on the cover");
    await ctrlS();
    assert.equal(writes()[0].body!.cover, true);
    assert.equal(writes()[0].body!.summary, "Who does what, and when.");
  });
  test("a working copy has no switch: a merge carries the text alone", async () => {
    await open(5);
    await click(button(/^Details/));
    assert.equal(document.querySelector('[role="switch"]'), null);
    write("Fourth.");
    await ctrlS();
    assert.equal("cover" in writes()[0].body!, false);
  });
  test("a policy shows its facts box while it is written", async () => {
    Object.assign(docs.get(5)!, { type: "policy", summary_points: ["You get **25 days**"], applies_to: "All staff" });
    await open(5);
    const box = document.querySelector(".doc-sheet-page > [data-doc-facts]")!;
    assert.match(box.textContent!, /Applies toAll staff/);
    assert.equal(box.querySelector("strong")!.textContent, "25 days");
  });
});

describe("the form", () => {
  test("what most saves leave alone is one line that shows its value", async () => {
    Object.assign(docs.get(5)!, { summary_points: ["Short"], applies_to: "Everyone" });
    await open(5);
    // Above the sheet, where there is no room beside it, all of them are one line (1.38.0).
    assert.match(text(), /Details\s*Operations · Knowledge/);
    assert.equal(document.querySelector("select"), null);
    await click(button(/^Details/));
    assert.match(text(), /Schedule\s*Not scheduled/);
    assert.match(text(), /In short and Applies to\s*1 point, for Everyone/);
    assert.match(text(), /Change note\s*None/);
    for (const always of ["Space", "Type", "Summary", "Tags"]) assert.ok(field(always), always);
  });
  test("a note that is needed is open by itself", async () => {
    await open(5, {
      initial: { ...docs.get(5)!, author: "", ack: { required: true, editDefault: "reset", summary: { eligible: 2, current: 1, pending: 1, version_id: 1, rev: 1, latest_version_id: 1, latest_rev: 1 } } } as never,
    });
    assert.equal(button(/^Change note/).getAttribute("aria-expanded"), "true");
  });
  test("a new document asks for them: they are open, except on a phone, where the title comes first", async () => {
    /** jsdom lays nothing out: how wide everything says it is. */
    const wide = (px: number) => Object.defineProperty(dom.window.HTMLElement.prototype, "clientWidth", { configurable: true, get: () => px });
    try {
      wide(1000);
      await open(null);
      for (const always of ["Space", "Type", "Summary", "Tags"]) assert.ok(field(always), always);
      act(() => root!.unmount());
      document.body.innerHTML = "";
      wide(360);
      await open(null);
      assert.equal(button(/^Details/).getAttribute("aria-expanded"), "false");
    } finally {
      delete (dom.window.HTMLElement.prototype as { clientWidth?: number }).clientWidth;
    }
  });
  test("tags in use are suggested, and a new one says so", async () => {
    await open(5);
    await click(button(/^Details/));
    const tags = field("Tags");
    act(() => tags.focus());
    await settle();
    type(tags, "dep");
    assert.match(document.querySelector('[role="listbox"]')!.textContent!, /deploy/);
    act(() => void tags.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })));
    act(() => void tags.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    assert.equal(field("Tags").value, "deploy, ");
    type(tags, "deploy, zebra");
    act(() => tags.blur());
    assert.match(text(), /“zebra” is a new tag/);
  });
});

describe("a change that was sent back (1.44.6)", () => {
  const sentBack = { title: "Runbook, mine", content: "My own words.", summary: "In short", tags: ["deploy"], type: "knowledge" as const, space_id: null, by: "Mara", at: "2026-03-03T10:00:00Z", note: "The dates are old.", changedSince: true };
  test("opens with the person's own text and the reviewer's words, and can be sent again as it is", async () => {
    await open(5, { sentBack, canPublish: false, initial: { ...docs.get(5)!, status: "published", author: "" } as never });
    assert.match(rich().getText(), /My own words\./);
    const notice = document.querySelector('[data-testid="sent-back"]')!.textContent!;
    assert.match(notice, /Mara sent it back on .*“The dates are old\.”/);
    assert.match(notice, /The document has changed since you sent it/);
    assert.match(text(), /Unsaved changes/);
    refuse = (c) => (c.method === "PUT" ? [200, { pending: true, docId: 5 }] : null);
    await click(button("Submit for review"));
    const sent = writes().at(-1)!.body!;
    assert.deepEqual([sent.title, sent.content, sent.summary], ["Runbook, mine", "My own words.", "In short"]);
  });
  test("any other visit is the document as it is saved", async () => {
    await open(5);
    assert.match(rich().getText(), /First\./);
    assert.equal(document.querySelector('[data-testid="sent-back"]'), null);
  });
});
