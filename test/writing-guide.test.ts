// The writing guide Claude reads (lib/mcp/writing-guide) against the editor:
// everything the editor can put into a document has a section in the guide,
// or a named exception with its reason, so a new block can't ship without
// Claude knowing it (an email layout did, for a year). And each example is
// the real thing: the reader's page draws it as its block, never as literal
// text, and the rich editor saves it back unchanged, so a person can edit
// what Claude wrote.
//
// Adding a block? One entry in components/editor/insert-items AND one section
// in lib/mcp/writing-guide (STYLEGUIDE §The editor's tools), then say below
// what the page must show for it.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/writing-guide.test.ts

import "./support/dom";
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Editor } from "@tiptap/core";
import { asEditorWrites, richTextExtensions } from "../src/components/RichTextEditor";
import { markdownInsertItems, richInsertItems } from "../src/components/editor/insert-items";
import { MarkdownView } from "../src/components/MarkdownView";
import { parseDecisionTree } from "../src/lib/doc-blocks";
import { BLOCK_NAMES, GUIDE_SECTIONS, KEEP_BLOCKS, NOT_IN_GUIDE, SHORT_GUIDE, writingGuide } from "../src/lib/mcp/writing-guide";

const section = (id: string) => {
  const s = GUIDE_SECTIONS.find((x) => x.id === id);
  assert.ok(s, `no guide section "${id}"`);
  return s;
};
const page = (content: string) => renderToStaticMarkup(createElement(MarkdownView, { content, docKey: "guide" }));
/** What a reader sees as words: no tags, no icons, and not what stands in a code block. */
const words = (html: string) => html.replace(/<svg.*?<\/svg>/gs, "").replace(/<pre.*?<\/pre>/gs, "").replace(/<[^>]+>/g, " ");

describe("everything the editor offers is in the guide", () => {
  const tags = [{ tag: "date", label: "Creation date" }];
  const keys = [...new Set([...richInsertItems({ files: true, newsletter: true, tags }), ...markdownInsertItems].map((i) => i.key))];
  const covered = new Set(GUIDE_SECTIONS.flatMap((s) => s.inserts ?? []));
  const exception = (key: string) => Object.keys(NOT_IN_GUIDE).find((e) => key === e || (e.endsWith(":") && key.startsWith(e)));

  test("every Insert entry has a section or a named exception", () => {
    const missing = keys.filter((k) => !covered.has(k) && !exception(k));
    assert.deepEqual(missing, [], "add a section to src/lib/mcp/writing-guide.ts, or name it in NOT_IN_GUIDE with the reason");
  });
  test("no section or exception is for something the editor no longer has", () => {
    assert.deepEqual([...covered].filter((k) => !keys.includes(k)), []);
    for (const [e, why] of Object.entries(NOT_IN_GUIDE)) {
      assert.ok(keys.some((k) => exception(k) === e), e);
      assert.ok(why.length > 20, `${e}: say why`);
      assert.ok(!covered.has(e), `${e} is both covered and left out`);
    }
  });

  // --- The formatting tools ---------------------------------------------------
  // By the names people see on them, read out of the toolbar's source, so a new button turns up here.
  const TOOLS: Record<string, string[]> = {
    headings: ["Heading 1", "Heading 2", "Heading 3"],
    text: ["Bold", "Italic", "Link", "Underline", "Strikethrough", "Inline code"],
    lists: ["Bulleted list", "Numbered list"],
    checklist: ["Checklist"],
    layout: [
      "Align left", "Align center", "Align right", "Increase indent", "Decrease indent",
      // Fonts and heading highlights.
      "Default", "Serif", "Typewriter", "Rounded", "None", "Gray", "Yellow", "Green", "Blue", "Purple", "Pink",
    ],
    panel: ["Navy", "Forest", "Slate", "Auto", "Dark", "White", "Remove the panel (keep its content)"],
    table: ["Add a row below", "Delete this row", "Add a column to the right", "Delete this column", "Delete the whole table"],
    "side-by-side": ["Transparent table — no borders or shading, for side-by-side layouts"],
    pictures: ["Picture or file (or paste or drop them into the text)", "Alt text — describe the image for accessibility", "Alt text", "Image display width"],
  };
  const NO_SECTION: Record<string, string[]> = {
    "acts on what is there and writes nothing of its own": ["Undo", "Redo", "Copy this formatting", "Clear formatting", "Select text to give it the copied formatting (click to cancel)"],
    "names a part of the toolbar": ["Formatting", "Text style", "Normal text", "Link URL", "More formatting", "Font", "Tools for the current block"],
    "newsletters only (NOT_IN_GUIDE)": ["Edit the button's label and link", "Button label", "S", "M", "L"],
  };
  test("every formatting tool has a section or a reason", () => {
    const src = readFileSync(path.join(__dirname, "..", "src", "components", "editor", "EditorToolbar.tsx"), "utf8");
    const found = new Set<string>();
    for (const re of [/\blabel="([^"]+)"/g, /\blabel: "([^"]+)"/g, /\bitem\("([^"]+)"/g, /<option value=\{\d\}>([^<]+)</g]) for (const m of src.matchAll(re)) found.add(m[1]);
    assert.ok(found.size > 50, `only ${found.size} tools found: has the toolbar's source changed shape?`);
    const known = new Set([...Object.values(TOOLS).flat(), ...Object.values(NO_SECTION).flat()]);
    assert.deepEqual([...found].filter((l) => !known.has(l)), [], "a new tool: say in the guide how Claude writes it, then name it here");
    assert.deepEqual([...known].filter((l) => !found.has(l) && l !== "Link URL"), [], "gone from the toolbar");
    for (const id of Object.keys(TOOLS)) section(id);
  });

  // --- The schema -------------------------------------------------------------
  // What the editor can hold at all, whichever button makes it: each node and
  // mark, and each of their settings, turns up in some example.
  test("the examples use every block, mark and setting the editor can save", () => {
    const NOT_SHOWN: Record<string, string> = {
      emailButton: "newsletters only",
      spacerBlock: "newsletters only",
      "colorPanel.textColor": "the automatic text color is the readable one",
      "taskItem.checked": "a checklist is written unticked: each reader ticks their own",
      "orderedList.start": "a list that starts at another number is written as Markdown has it",
      "orderedList.type": "not offered",
      "orderedList.tight": "the spacing of the Markdown itself",
      "heading.indent": "written as for a paragraph; the notes say headings take the same",
      "tableCell.colspan": "the editor has no tool to merge cells",
      "tableCell.rowspan": "the editor has no tool to merge cells",
      "tableCell.colwidth": "column widths are not offered",
      "tableHeader.colspan": "the editor has no tool to merge cells",
      "tableHeader.rowspan": "the editor has no tool to merge cells",
      "tableHeader.colwidth": "column widths are not offered",
      "link.target": "set by the editor itself",
      "link.rel": "set by the editor itself",
      "link.class": "set by the editor itself",
      "siteEmbed.title": "the editor does not save one",
    };
    const seen = new Set<string>();
    const editor = new Editor({ extensions: richTextExtensions(), content: "" });
    const note = (kind: string, spec: { attrs: Record<string, unknown>; type: { spec: { attrs?: Record<string, { default?: unknown }> } } }) => {
      seen.add(kind);
      for (const [name, value] of Object.entries(spec.attrs)) if (value !== (spec.type.spec.attrs?.[name]?.default ?? null) && value !== "") seen.add(`${kind}.${name}`);
    };
    for (const s of GUIDE_SECTIONS) {
      editor.commands.setContent(s.example);
      editor.state.doc.descendants((n) => {
        note(n.type.name, n as never);
        for (const m of n.marks) note(m.type.name, m as never);
      });
    }
    const all: string[] = [];
    for (const [name, type] of Object.entries({ ...editor.schema.nodes, ...editor.schema.marks })) {
      if (name === "doc") continue;
      all.push(name);
      if (!(name in NOT_SHOWN)) for (const attr of Object.keys(type.spec.attrs ?? {})) all.push(`${name}.${attr}`);
    }
    editor.destroy();
    assert.deepEqual(all.filter((x) => !seen.has(x) && !(x in NOT_SHOWN)), [], "show it in an example, or say here why not");
    assert.deepEqual(Object.keys(NOT_SHOWN).filter((x) => !all.includes(x)), [], "no longer in the editor");
  });
});

/** What the page shows for each section, where words alone would not tell the block from plain text. */
const SHOWS: Record<string, RegExp[]> = {
  email: [/class="email-template/, />Copy subject</, />Copy body</, />Your new laptop is ready</],
  commands: [/>Run<\/span>PowerShell/, />Copy commands</, />JSON</],
  tabs: [/<button[^>]*>Windows<\/button><button[^>]*>macOS</, /class="md-tab"/],
  checklist: [/type="checkbox"[^>]*aria-label="Collect the badge"/, /0 of 2 done/],
  decision: [/Decision guide/, /<button[^>]*>Yes<\/button>/],
  callout: [/md-callout-box[^"]*amber/, /Before you start/],
  details: [/<details/, /<summary[^>]*>If the installer fails</],
  table: [/md-filter-table/, /<th[^>]*>.*Plan/, /<strong>Phone<\/strong>/],
  mermaid: [/Rendering diagram/],
  plantuml: [/Rendering diagram/],
  panel: [/class="nl-panel" style="background-color:rgb\(219, 234, 254\);color:rgb\(15, 23, 42\)"/, /<h3>At a glance<\/h3>/],
  "side-by-side": [/<table class="nl-borderless/, /<strong>Front<\/strong>/, /alt="The back of the router"/],
  pictures: [/style="width:60%"/, /style="width:45%".*style="width:45%"/],
  files: [/<a href="\/api\/attachments\/15[^"]*"[^>]*>backup\.sh<\/a>/],
  video: [/youtube-nocookie\.com\/embed\/VIDEO_ID/, /<video src="\/api\/attachments\/16"[^>]*poster="\/api\/attachments\/17"/],
  embed: [/<iframe src="https:\/\/status\.example\.com"[^>]*height="500"/],
  headings: [/<h2[^>]*>.*Before you start/, /<h3[^>]*>.*What you need/],
  lists: [/<ol>/, /<ul>/, /<li>Push until it clicks<\/li>/],
  text: [/<strong>Bold<\/strong>, <em>italic<\/em>, <del>struck through<\/del>, <u>underlined<\/u> and <code>code<\/code>/, /href="\/doc\/12"/, /First line<br\/>/],
  quote: [/<blockquote>/, /<hr/],
  "page-break": [/<div class="md-page-break"><\/div>\s*<h2[^>]*>Hand it over/, /<div class="md-page-break"><\/div>\s*<p>One without a name/],
  layout: [
    /<p style="text-align:center">/,
    /<p style="text-align:right">/,
    /<p style="margin-left:32px">/,
    /<h2[^>]*style="text-align:center;background-color:rgb\(254, 243, 199\)"/,
    /<span style="font-family:georgia/,
  ],
  training: [/<hr/, /graded in the training player/, /Compliance confirmation/],
};

describe("each example is the real thing", () => {
  test("every section says what its example must show", () => {
    assert.deepEqual(Object.keys(SHOWS).sort(), GUIDE_SECTIONS.map((s) => s.id).sort());
    assert.equal(new Set(GUIDE_SECTIONS.map((s) => s.id)).size, GUIDE_SECTIONS.length);
  });
  for (const s of GUIDE_SECTIONS) {
    test(`${s.title}: the page draws it, and the editor keeps it`, () => {
      const html = page(s.example);
      for (const re of SHOWS[s.id]) assert.match(html, re);
      assert.doesNotMatch(words(html), /:::|::\w|```|\| ---|&lt;|\{src=|\[ \]|\*\*|unsupported video|Embeds need/, "literal marks on the page");
      // (The editor ends a pipe table with one line break more than it was given.)
      const saved = asEditorWrites(s.example).trimEnd();
      assert.equal(saved, s.example);
    });
  }
  test("the five callouts, the command languages and the colors the notes name", () => {
    for (const kind of ["note", "info", "tip", "warning", "danger"]) {
      assert.ok(section("callout").notes!.includes(kind));
      assert.match(page(`:::${kind}\nText.\n:::`), /md-callout-box/, kind);
    }
    const run = section("commands").notes!.split(" show as a Run block")[0].split(/, | and /);
    assert.ok(run.length >= 10, run.join());
    for (const lang of run) assert.match(page(`\`\`\`${lang}\nx\n\`\`\``), />Run<\/span>/, lang);
    const toolbar = readFileSync(path.join(__dirname, "..", "src", "components", "editor", "EditorToolbar.tsx"), "utf8");
    const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ");
    const offered = (name: string) => [...new Set([...toolbar.split(`const ${name}`)[1].split("];")[0].matchAll(/value: "(#[0-9a-f]{6})"/g)].map((m) => rgb(m[1])))];
    for (const c of offered("PANEL_COLORS")) assert.ok(section("panel").notes!.includes(`rgb(${c})`), `panel ${c}`);
    for (const c of offered("HEADING_COLORS")) assert.ok(section("layout").notes!.includes(`rgb(${c})`), `heading ${c}`);
  });
  test("what the rules allow inside a callout stays whole", () => {
    const inside = ":::tip[Inside]\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n```bash\nls\n```\n\n- one\n\n![P](/api/attachments/1 \"w=40%\")\n\n:::";
    assert.equal(asEditorWrites(inside), inside);
    const html = page(inside);
    for (const re of [/<table/, />Run</, /<li>one/, /width:40%/]) assert.match(html, re);
  });
  test("a block inside another stays whole, however deep, on the page and through the editor", () => {
    for (const nested of [
      "::::details[More]\nFirst.\n\n:::note[Inside]\nA note.\n\n:::\n\nLast.\n\n::::",
      ":::::tabs\n::::tab[One]\n:::warning\nCareful.\n\n:::\n\n::::\n\n::::tab[Two]\nText.\n\n::::\n\n:::::",
      "::::::details[All]\n:::::tabs\n::::tab[One]\n:::tip\nDeep.\n\n:::\n\n::::\n\n:::::\n\n::::::",
    ]) {
      const once = asEditorWrites(nested);
      assert.equal(asEditorWrites(once), once, "a second save changes nothing");
      const html = page(once);
      assert.doesNotMatch(words(html), /:::/, once);
      assert.match(html, /md-callout-box/);
    }
    // Two levels, exactly as the guide writes them.
    const two = "::::details[More]\n:::note\nA note.\n\n:::\n\n::::";
    assert.equal(asEditorWrites(two), two);
  });
  test("the decision example works to the end", () => {
    const tree = parseDecisionTree(section("decision").example.replace(/```\w*/g, ""));
    assert.equal(tree.error, undefined);
    assert.equal(tree.nodes.start.choices[0].next, "logs");
  });
});

describe("what is made from the sections", () => {
  const guide = writingGuide();
  test("the guide has every example and the table to choose from", () => {
    for (const s of GUIDE_SECTIONS) {
      assert.ok(guide.includes(`## ${s.title}\n`) && guide.includes(s.example), s.id);
      if (s.pick) assert.ok(guide.includes(`| ${s.pick} | ${s.title} |`), s.id);
    }
    assert.match(guide, /\| An email or message people will copy and send \| Email ready to copy \|/);
  });
  test("it stays short: assistants read it before every document", () => {
    assert.ok(guide.length < 12_500, `${guide.length} characters`);
    assert.ok(BLOCK_NAMES.length < 400, `${BLOCK_NAMES.length} characters`);
    assert.ok(SHORT_GUIDE.length < 1_200, `${SHORT_GUIDE.length} characters`);
  });
  test("how many rows bring the filter box is what the table does", () => {
    const src = ["DocTable.tsx", "DocBlocks.tsx"]
      .map((f) => {
        try {
          return readFileSync(path.join(__dirname, "..", "src", "components", f), "utf8");
        } catch {
          return "";
        }
      })
      .join("\n");
    const at = /(?:FILTER_FROM = |searchable = \w+ >= )(\d+)/.exec(src)?.[1];
    assert.ok(at, "where the filter box is decided has moved: point this test at it");
    assert.match(section("table").notes!, new RegExp(`a table of ${at} or more rows`));
  });
  test("the email block is named everywhere, and the keep rule names the marks", () => {
    for (const t of [BLOCK_NAMES, SHORT_GUIDE, KEEP_BLOCKS]) assert.match(t, /```email/);
  });
});
