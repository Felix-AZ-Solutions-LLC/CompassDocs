// The editor's tools (1.29.4): the Insert list and "/", pasted Markdown, and
// files put into the text. Whatever they do, the rest of the document is
// written back exactly as it was.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/editor-tools.test.ts

import { dom } from "./support/dom";
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { Editor } from "@tiptap/core";
import { asEditorWrites, richTextExtensions } from "../src/components/RichTextEditor";
import { findInsert, grouped, markdownInsertItems, richInsertItems, type InsertContext } from "../src/components/editor/insert-items";
import { pasteAsFormatting } from "../src/components/editor/paste-markdown";
import { FILE_PLACED, fileMarkdown, placeFile } from "../src/components/editor/place-file";
import { slashTrigger } from "../src/components/editor/slash";
import { fileInText } from "../src/components/editor/MarkdownPane";
import { looksLikeMarkdown } from "../src/lib/pasted-markdown";

// jsdom has no clipboard events; ProseMirror only passes one along.
(globalThis as unknown as Record<string, unknown>).ClipboardEvent ??= class extends dom.window.Event {};

const make = (content = "") => new Editor({ extensions: richTextExtensions(), content });
const md = (e: Editor) => e.storage.markdown.getMarkdown() as string;
function withEditor(content: string, fn: (e: Editor) => void) {
  const e = make(content);
  try {
    fn(e);
  } finally {
    e.destroy();
  }
}
/** Put the caret right after this text. */
function after(e: Editor, text: string) {
  let at = -1;
  e.state.doc.descendants((n, pos) => {
    if (at < 0 && n.isText && n.text!.includes(text)) at = pos + n.text!.indexOf(text) + text.length;
  });
  assert.ok(at >= 0, `"${text}" is in the document`);
  e.commands.setTextSelection(at);
  return at;
}
const paste = (data: Record<string, string>) => ({ types: Object.keys(data), items: [], files: [], getData: (t: string) => data[t] ?? "" }) as unknown as DataTransfer;

/** Type this, as the keyboard does: the shortcuts at the start of a line run. */
function type(e: Editor, text: string) {
  for (const ch of text) {
    const { from, to } = e.state.selection;
    if (!e.view.someProp("handleTextInput", (f) => f(e.view, from, to, ch, () => e.state.tr))) e.view.dispatch(e.state.tr.insertText(ch, from, to));
  }
}

describe("lists with checkboxes", () => {
  test("typing starts the list it always did", () => {
    for (const [typed, want, list] of [["[ ] a", "- [ ] a", "taskList"], ["- a", "- a", "bulletList"], ["1. a", "1. a", "orderedList"]] as const)
      withEditor("", (e) => {
        type(e, typed);
        assert.equal(md(e), want);
        assert.equal(e.state.doc.firstChild!.type.name, list);
      });
  });
  test("the buttons turn a checklist, and a mixed list, into what was asked for", () => {
    for (const from of ["- [ ] a\n- [x] b", "- a\n- [x] b", "- [ ] a\n- b", "1. [ ] a\n2. b"])
      for (const text of ["a", "b"]) {
        const to = (run: (e: Editor) => void, want: string) =>
          withEditor(from, (e) => {
            const at = after(e, text);
            run(e);
            assert.equal(md(e), want, `${JSON.stringify(from)} at ${text}`);
            assert.equal(e.state.selection.from, at, "the caret stays");
          });
        to((e) => e.commands.toggleBulletList(), "- a\n- b");
        to((e) => e.commands.toggleOrderedList(), "1. a\n2. b");
        if (from !== "- [ ] a\n- [x] b") to((e) => e.commands.toggleTaskList(), "- [ ] a\n\n- [ ] b");
      }
    withEditor("- [ ] a\n- [x] b", (e) => {
      after(e, "b");
      e.commands.toggleTaskList();
      assert.equal(md(e), "- [ ] a\n\nb", "a checklist asked for again lets the item go");
    });
  });
  test("lists inside it, and the one next to it, follow as before", () => {
    withEditor("- [ ] a\n  - [ ] in\n- b", (e) => {
      after(e, "b");
      e.commands.toggleOrderedList();
      assert.equal(md(e), "1. a\n   1. in\n2. b");
    });
    withEditor("* z\n\n- [ ] a", (e) => {
      after(e, "a");
      e.commands.toggleBulletList();
      assert.equal(md(e), "- z\n- a");
    });
  });
});

const DOC = "# Title\n\nFirst paragraph.\n\n- one\n- two\n\n> A quote.\n\nLast paragraph.";

describe("the Insert list", () => {
  const all = richInsertItems({ files: true, newsletter: true, tags: [{ tag: "date", label: "Creation date" }] });
  const context = (editor: Editor): InsertContext => ({ editor: editor as never, openVideo() {}, pickFiles() {} });

  test("every block the old toolbar had is in it, once", () => {
    const keys = all.map((i) => i.key);
    assert.equal(new Set(keys).size, keys.length);
    for (const k of ["callout", "tabs", "details", "checklist", "mermaid", "plantuml", "decision", "video", "embed", "table", "panel", "code", "email", "quote", "divider", "file", "button", "spacer", "bullets", "numbers", "h1", "h2", "h3", "tag:date"])
      assert.ok(keys.includes(k), k);
    assert.ok(all.every((i) => i.run), "each can be put into the rich editor");
  });
  test("newsletter blocks, files and placeholders only where they belong", () => {
    const plain = richInsertItems({ files: false }).map((i) => i.key);
    for (const k of ["button", "spacer", "file", "tag:date"]) assert.ok(!plain.includes(k), k);
  });
  test("the Markdown tab keeps every snippet it had", () => {
    const keys = markdownInsertItems.map((i) => i.key);
    for (const k of ["callout", "tabs", "details", "mermaid", "plantuml", "decision", "video", "embed", "checklist", "slideBreak", "compliance", "quiz", "table"]) assert.ok(keys.includes(k), k);
  });
  test("each group once", () => {
    const names = grouped(all).map((g) => g.group);
    assert.equal(new Set(names).size, names.length);
  });
  test("found by name first, then by other words", () => {
    assert.equal(findInsert(all, "tab")[0].key, "table");
    assert.equal(findInsert(all, "call")[0].key, "callout");
    assert.equal(findInsert(all, "warning")[0].key, "callout");
    assert.equal(findInsert(all, "diagram")[0].key, "mermaid");
    assert.deepEqual(findInsert(all, "qqq"), []);
  });
  test("a block goes in and comes back from Markdown the same, the rest untouched", () => {
    for (const key of ["callout", "tabs", "details", "mermaid", "plantuml", "decision", "table", "email", "divider"]) {
      withEditor(DOC, (e) => {
        const before = md(e);
        after(e, "First paragraph.");
        e.commands.splitBlock();
        all.find((i) => i.key === key)!.run!(context(e));
        const written = md(e);
        assert.notEqual(written, before, key);
        for (const part of before.split("\n\n")) assert.ok(written.includes(part), `${key}: ${part}`);
        assert.equal(asEditorWrites(written), written, `${key} is stable`);
      });
    }
  });
});

describe('"/"', () => {
  const at = (text: string, content = "") => {
    let out: ReturnType<typeof slashTrigger> = null;
    withEditor(content, (e) => {
      e.commands.insertContent({ type: "text", text });
      out = slashTrigger(e.state);
    });
    return out as ReturnType<typeof slashTrigger>;
  };
  test("at the start of a line and after a space", () => {
    assert.deepEqual(at("/"), { from: 1, typed: "" });
    assert.deepEqual(at("See /tab"), { from: 5, typed: "tab" });
    assert.equal(at("/code block")?.typed, "code block");
  });
  test("never in the middle of something", () => {
    for (const t of ["and/or", "24/7", "https://example.com/a", "//", "/ ", "/usr/bin", "[[ops /run", "no slash"]) assert.equal(at(t), null, t);
  });
  test("never in code", () => {
    withEditor("```\nabc\n```", (e) => {
      after(e, "abc");
      e.commands.insertContent(" /tab");
      assert.equal(slashTrigger(e.state), null);
    });
  });
});

describe("pasted Markdown", () => {
  const TEXT = "## Steps\n\n1. Open the door\n2. Close **the** door\n\n| A | B |\n| --- | --- |\n| 1 | 2 |";

  test("becomes formatting; one Undo gives the plain text, the next takes it out", () => {
    withEditor("Before.", (e) => {
      const before = md(e);
      after(e, "Before.");
      e.commands.splitBlock();
      const split = e.getHTML();
      assert.equal(pasteAsFormatting(e, paste({ "text/plain": TEXT })), true);
      const formatted = md(e);
      for (const part of ["Before.", "## Steps", "1. Open the door", "2. Close **the** door", "| A | B |"]) assert.ok(formatted.includes(part), part);
      assert.match(e.getHTML(), /<h2/);
      assert.match(e.getHTML(), /<table/);
      e.commands.undo();
      assert.doesNotMatch(e.getHTML(), /<h2|<table|<ol/);
      assert.ok(e.getText().includes("## Steps"), "the words as they were copied");
      assert.ok(e.getText().includes("Close **the** door"), JSON.stringify([e.getText(), e.getHTML()]));
      e.commands.undo();
      assert.ok([split, before].includes(e.getHTML()) || md(e).trim() === before.trim(), "the paste is gone");
    });
  });
  test("a list pasted into the middle of a sentence leaves the sentence whole", () => {
    withEditor("Alpha omega.", (e) => {
      after(e, "Alpha ");
      pasteAsFormatting(e, paste({ "text/plain": "some **bold** words " }));
      assert.equal(md(e), "Alpha some **bold** words omega.");
    });
  });
  test("never into a code block or inline code", () => {
    withEditor("```\nabc\n```", (e) => {
      after(e, "abc");
      assert.equal(pasteAsFormatting(e, paste({ "text/plain": TEXT })), false);
    });
    withEditor("Use `abc` here.", (e) => {
      const p = after(e, "abc");
      e.commands.setTextSelection(p - 1);
      assert.equal(pasteAsFormatting(e, paste({ "text/plain": TEXT })), false);
    });
  });
  test("ordinary words, and formatted text from another program, are left to the editor", () => {
    withEditor("", (e) => {
      for (const data of [
        { "text/plain": "Hello there. 2 * 3 * 4 = 24, a_b_c, #1 of 3." },
        { "text/plain": "https://example.com/a_b_c" },
        { "text/plain": "- - -\nnot * a * list", "text/html": "<ul><li>real</li></ul>" },
      ])
        assert.equal(pasteAsFormatting(e, paste(data as Record<string, string>)), false, data["text/plain"]);
    });
    assert.equal(looksLikeMarkdown("# Title\n\ntext"), true);
  });
});

describe("files in the text", () => {
  const picture = { url: "/api/attachments/7", name: "Team photo.png", picture: true };
  const pdf = { url: "/api/attachments/8", name: "Plan [v2].pdf", picture: false };

  test("a picture shows and a file becomes a link, where they were dropped, the rest untouched", () => {
    withEditor(DOC, (e) => {
      const at = after(e, "First");
      e.commands.setTextSelection(e.state.doc.content.size - 1);
      placeFile(e, at, picture);
      assert.ok(md(e).includes("First![Team photo](/api/attachments/7) paragraph."), md(e));
      assert.equal(md(e).replace("![Team photo](/api/attachments/7)", ""), DOC);
    });
    withEditor(DOC, (e) => {
      placeFile(e, after(e, "First"), pdf);
      const now = md(e);
      assert.match(now, /First \[Plan .*v2.*\.pdf\]\(\/api\/attachments\/8\)/);
      assert.equal(asEditorWrites(now), now);
      let linked = "";
      e.state.doc.descendants((n) => {
        if (n.isText && n.marks.some((m) => m.type.name === "link")) linked += n.text;
      });
      assert.equal(linked, pdf.name, "the space after it is not part of the link");
    });
  });
  test("dropped on code it goes under the code, never into it", () => {
    withEditor("```\nabc\n```\n\nEnd.", (e) => {
      placeFile(e, after(e, "ab"), picture);
      assert.equal(md(e), "```\nabc\n```\n\n![Team photo](/api/attachments/7)\n\nEnd.");
    });
  });
  test("between two blocks it gets a line of its own", () => {
    withEditor("One.\n\nTwo.", (e) => {
      placeFile(e, e.state.doc.child(0).nodeSize, pdf);
      assert.equal(e.state.doc.childCount, 3);
      assert.equal(e.state.doc.child(1).textContent.trim(), pdf.name);
    });
  });
  test("the caret stays where the person is typing, unless the file lands there", () => {
    withEditor(DOC, (e) => {
      const drop = after(e, "First");
      const typing = after(e, "Last");
      placeFile(e, drop, picture);
      const { from } = e.state.selection;
      assert.equal(e.state.doc.textBetween(from - 4, from), "Last");
      assert.ok(from > typing);
    });
  });
  test("two files at one place keep the order they came in, whichever is up first", () => {
    withEditor("Here.", (e) => {
      const places = new Map([[1, after(e, "Here")], [2, after(e, "Here")]]);
      e.on("transaction", ({ transaction: tr }) => {
        const placed = tr.getMeta(FILE_PLACED) as number | undefined;
        for (const [o, p] of places) places.set(o, tr.mapping.map(p, placed !== undefined && o < placed ? -1 : 1));
      });
      placeFile(e, places.get(2)!, { ...picture, name: "second.png" }, 2);
      placeFile(e, places.get(1)!, { ...picture, name: "first.png" }, 1);
      assert.match(md(e), /first.*second/);
    });
  });
  test("the Markdown tab writes the same", () => {
    assert.equal(fileMarkdown(picture), "![Team photo](/api/attachments/7)");
    assert.equal(fileMarkdown(pdf), "[Plan \\[v2\\].pdf](/api/attachments/8)");
    assert.equal(fileInText("one two", 3, "X", true).text, "one X two");
    assert.equal(fileInText("one two", 4, "X", false).text, "one X two");
    assert.equal(fileInText("one two", 3, "X", false).text, "one X two");
    assert.equal(fileInText("one", 99, "X", true).text, "one X");
  });
});
