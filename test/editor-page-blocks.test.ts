// Page breaks and training blocks in the rich editor (1.38.0): what it reads
// it writes back letter for letter, a break goes to the top of the document
// wherever the caret was, and its name is written and removed with the keys.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/editor-page-blocks.test.ts

import "./support/dom";
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { Editor } from "@tiptap/core";
import { asEditorWrites, richTextExtensions } from "../src/components/RichTextEditor";
import { insertPageBreak } from "../src/components/editor/page-blocks";
import { findInsert, markdownInsertItems, richInsertItems } from "../src/components/editor/insert-items";
import { parseDeck } from "../src/lib/training";

const B = "::page-break";
(globalThis as unknown as { requestAnimationFrame: unknown }).requestAnimationFrame = () => 0;
const open = (content: string) => new Editor({ element: document.createElement("div"), extensions: richTextExtensions(), content });
const md = (e: Editor) => (e.storage.markdown as { getMarkdown: () => string }).getMarkdown();
/** The text with a break put in where `|` stands. */
function breakAt(content: string): string {
  const e = open(content);
  let at = 0;
  e.state.doc.descendants((n, pos) => {
    const i = n.isText ? n.text!.indexOf("|") : -1;
    if (i >= 0) at = pos + i;
  });
  e.chain().deleteRange({ from: at, to: at + 1 }).setTextSelection(at).run();
  insertPageBreak(e as never);
  const out = md(e);
  e.destroy();
  return out;
}

describe("a page break", () => {
  test("is written back as it was read", () => {
    for (const s of [
      `One\n\n${B}\n\nTwo`,
      `One\n\n${B}[Part two]\n\nTwo`,
      `One\n\n${B}[At 11:45, a **bold** \`name\` \\[x\\] c_d_e & <b>]\n\nTwo`,
      `One\n\n${B}[A]{x=1}\n\nTwo`,
      `One\n\n${B}[]\n\nTwo`,
      `${B}\n\nOne\n\n${B}\n\n${B}[Two]`,
      `:::note\nOne\n\n${B}[Inside]\n\nTwo\n\n:::`,
      `\`\`\`\n${B}\n\`\`\``,
    ])
      assert.equal(asEditorWrites(s), s);
  });
  test("without blank lines around it, it is one all the same, and not a heading", () => {
    assert.equal(asEditorWrites(`One\n${B}[Two]\nThree`), `One\n\n${B}[Two]\n\nThree`);
    assert.equal(asEditorWrites(`${B}\n---\nThree`), `${B}\n\n---\n\nThree`);
  });
  test("words about one stay words", () => {
    assert.equal(asEditorWrites(`Write ${B} on a line`), `Write ${B} on a line`);
  });
  test("a changed name is written so that it reads the same", () => {
    const e = open(`One\n\n${B}[Old *name*]\n\nTwo`);
    const pos = e.state.doc.child(0).nodeSize;
    e.view.dispatch(e.state.tr.setNodeAttribute(pos, "name", "a_b [c] 11:45"));
    assert.equal(md(e), `One\n\n${B}[a\\_b \\[c\\] 11:45]\n\nTwo`);
    e.view.dispatch(e.state.tr.setNodeAttribute(pos, "name", "  "));
    assert.equal(md(e), `One\n\n${B}\n\nTwo`);
    e.destroy();
  });
});

describe("putting one in", () => {
  test("after, before, in the middle of and instead of a paragraph", () => {
    assert.equal(breakAt("One|\n\nTwo"), `One\n\n${B}\n\nTwo`);
    assert.equal(breakAt("One\n\n|Two"), `One\n\n${B}\n\nTwo`);
    assert.equal(breakAt("Onetwo|three"), `Onetwo\n\n${B}\n\nthree`);
    assert.equal(breakAt("One\n\n|\n\nTwo"), `One\n\n${B}\n\nTwo`);
  });
  test("from inside a block it goes after the whole block", () => {
    assert.equal(breakAt(":::note\nOne| x\n\n:::\n\nTwo"), `:::note\nOne x\n\n:::\n\n${B}\n\nTwo`);
    assert.equal(breakAt("- a\n- b|\n- c\n\nTwo"), `- a\n- b\n- c\n\n${B}\n\nTwo`);
    assert.match(asEditorWrites(`| a |\n| --- |\n| 1 |\n\n${B}`), /page-break/);
  });
  test("there is always a line to write on after it", () => {
    const e = open("One");
    e.commands.setTextSelection(4);
    insertPageBreak(e as never);
    assert.deepEqual(e.state.doc.content.content.map((n) => n.type.name), ["paragraph", "pageBreak", "paragraph"]);
    assert.equal(e.state.selection.$from.parent.type.name, "paragraph");
    assert.equal(e.state.selection.$from.index(0), 2);
    e.commands.undo();
    assert.equal(md(e), "One");
    e.destroy();
  });
  test("it is found by what people call it, in both tabs, and not in a newsletter", () => {
    const rich = richInsertItems({ files: true });
    for (const typed of ["page", "page break", "sheet", "section"]) assert.equal(findInsert(rich, typed).some((i) => i.key === "pageBreak"), true, typed);
    assert.equal(findInsert(rich, "page br")[0].key, "pageBreak");
    assert.equal(findInsert(markdownInsertItems, "page br")[0].key, "pageBreak");
    assert.equal(richInsertItems({ files: true, newsletter: true }).some((i) => i.key === "pageBreak"), false);
  });
});

describe("a training page in the rich editor", () => {
  const QUIZ = ":::quiz\nQ: Which *one* is right?\n- [ ] A_wrong\n* [x] Right\n\nQ: And now?\n- [x] Yes\n:::";
  const SAY = ":::compliance\nI confirm  that I have read this.\n\nAll of it.\n:::";
  test("keeps its quiz and its confirmation letter for letter", () => {
    const deck = `## One\n\nText.\n\n---\n\n${QUIZ}\n\n## Two\n\nMore.\n\n${SAY}`;
    assert.equal(asEditorWrites(deck), deck);
    assert.deepEqual(parseDeck(asEditorWrites(deck)), parseDeck(deck));
  });
  test("right under a paragraph too", () => {
    assert.equal(asEditorWrites(`Text.\n${SAY}\nMore.`), `Text.\n\n${SAY}\n\nMore.`);
  });
  test("one that was never closed is closed once something follows it", () => {
    const e = open(":::quiz\nQ: One?\n- [x] Yes");
    assert.equal(md(e), ":::quiz\nQ: One?\n- [x] Yes");
    e.commands.insertContentAt(e.state.doc.content.size, { type: "paragraph", content: [{ type: "text", text: "After" }] });
    assert.equal(md(e), ":::quiz\nQ: One?\n- [x] Yes\n:::\n\nAfter");
    e.destroy();
  });
  test("inside another block, that one has more colons", () => {
    const s = `::::details[More]\n${SAY}\n\n::::`;
    assert.equal(asEditorWrites(s), s);
  });
  test("a word that only starts like one is not one", () => {
    assert.match(asEditorWrites(":::quizzes\nText\n:::"), /quizzes/);
  });
});
