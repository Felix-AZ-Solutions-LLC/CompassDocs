// Page breaks (1.38.0), without a server: what counts as one, by the page's
// own parser and by the line reader beside it; the sheets a document makes;
// one set of heading addresses over all of them; and what is left of a break
// where a text has no pages.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/page-breaks.test.ts

import { dom } from "./support/dom";
import { afterEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkDirective from "remark-directive";
import { MarkdownView } from "../src/components/MarkdownView";
import { DocDiff } from "../src/components/DocDiff";
import { Sheet } from "../src/components/doc/Sheet";
import { remarkDocBlocks } from "../src/lib/doc-blocks";
import { labelOf, pageBreaks, withoutPageBreaks } from "../src/lib/page-breaks";
import { assignHeadingIds } from "../src/lib/open-heading";
import { parseDeck } from "../src/lib/training";
import { renderBodyHtml } from "../src/lib/newsletter";
import { newsExcerpt } from "../src/lib/light-markdown";
import { readLength } from "../src/lib/attached-pdf";
import { readMinutes } from "../src/lib/helpdesk/help-front-shared";
import { plainSnippet, safeSnippet } from "../src/lib/snippet";
import { chunkMarkdown } from "../src/lib/embeddings";
import { placesIn } from "../src/lib/handbook-find";
import { looksLikeMarkdown } from "../src/lib/pasted-markdown";

const g = globalThis as unknown as Record<string, unknown>;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.location = dom.window.location;

const B = "::page-break";
const sheets = (content: string, props: Record<string, unknown> = {}) =>
  renderToStaticMarkup(
    React.createElement(MarkdownView, {
      content,
      ...props,
      sheet: ({ index, last, text }: { index: number; last: boolean; text: React.ReactNode }) =>
        React.createElement(
          Sheet,
          { title: index === 0 ? "THE TITLE" : undefined, children: [React.createElement("article", { className: "doc-read", key: "t" }, text), last ? "THE END" : null] }
        ),
    })
  );
const line = (content: string, props: Record<string, unknown> = {}) => renderToStaticMarkup(React.createElement(MarkdownView, { content, ...props }));
const count = (html: string) => html.split('class="doc-sheet"').length - 1;
/** Each sheet as its words, read from the page: one space between two pieces of text. */
function words(html: string): string[] {
  const read = document.createElement("template");
  read.innerHTML = html;
  const pieces = (n: Node): string[] => (n.nodeType === 3 ? [n.nodeValue ?? ""] : [...n.childNodes].flatMap(pieces));
  return [...read.content.querySelectorAll(".doc-sheet")].map((s) => pieces(s).join(" ").replace(/\s+/g, " ").trim());
}

let root: Root | null = null;
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = null;
  document.body.innerHTML = "";
});

describe("which breaks count", () => {
  const CASES: [string, (string | null)[]][] = [
    [`One\n\n${B}\n\nTwo`, [null]],
    [`One\n${B}\nTwo`, [null]],
    [`One\n\n${B}[Part two]\n\nTwo`, ["Part two"]],
    [`One\n\n   ${B}[ Part  two ]  \n\nTwo`, ["Part two"]],
    [`One\n\n${B}[]\n\nTwo`, [null]],
    [`One\n\n${B}[At 11:45, a **bold** \`name\` \\[x\\] c_d_e]\n\nTwo`, ["At 11:45, a bold name [x] c_d_e"]],
    [`One\n\n${B}[A]{x=1}\n\nTwo`, ["A"]],
    [`- item\n${B}\n`, [null]],
    [`> quote\n${B}\n`, [null]],
    [`| a | b |\n| - | - |\n| 1 | 2 |\n${B}\n`, [null]],
    // Nothing: text, code, or inside something.
    [`${B} and text`, []],
    [`Text ${B}`, []],
    [`    ${B}`, []],
    [`\`\`\`\n${B}\n\`\`\`\n`, []],
    [`- item\n  ${B}\n`, []],
    [`> ${B}\n`, []],
    [`:::note\n${B}[Inside]\n:::\n`, []],
    [`:::note\n${B}[Inside]\n:::\n\n${B}[After]\n`, ["After"]],
    [`::::tabs\n:::tab[One]\n${B}\n:::\n::::\n\n${B}[After]\n`, ["After"]],
    [`:::details[A]\n\`\`\`\n${B}\n\`\`\`\n:::\n${B}[After]\n`, ["After"]],
    [`~~~\n\`\`\`\n~~~\n${B}[After]\n`, ["After"]],
    [`<div>\n${B}\n</div>\n\n${B}[After]\n`, ["After"]],
  ];
  const parser = unified().use(remarkParse).use(remarkGfm).use(remarkDirective).use(remarkDocBlocks);

  for (const [md, want] of CASES) {
    test(JSON.stringify(md), () => {
      const tree = parser.runSync(parser.parse(md), md) as unknown as { children: { data?: { hProperties?: Record<string, unknown> } }[] };
      const drawn = tree.children.filter((n) => (n.data?.hProperties?.className as string[] | undefined)?.includes?.("md-page-break")).map((n) => (n.data!.hProperties!["data-title"] ?? n.data!.hProperties!.dataTitle ?? "") || null);
      assert.deepEqual(drawn, want, "the page");
      assert.deepEqual(pageBreaks(md).map((b) => b.name), want, "the line reader");
    });
  }

  test("a name given to the label comes back as it was", () => {
    for (const name of ["Plain", "a_b * c", "[x] \\ y", "11:45 & more", "`code` ~~no~~"]) {
      assert.deepEqual(pageBreaks(`${B}[${labelOf(name)}]`).map((b) => b.name), [name]);
    }
  });
});

describe("the sheets", () => {
  test("without a break there is one, with everything on it", () => {
    const html = sheets("One\n\n---\n\nTwo");
    assert.equal(count(html), 1);
    assert.match(html, /<hr/);
    assert.deepEqual(words(html), ["THE TITLE One Two THE END"]);
  });

  test("a break ends one and begins the next, with its name as a heading", () => {
    const html = sheets(`One\n\n${B}\n\nTwo\n\n${B}[Part three]\n\nThree`);
    assert.deepEqual(words(html), ["THE TITLE One", "Two", "Part three Three THE END"]);
    assert.match(html, /<h2[^>]*>Part three/);
    assert.doesNotMatch(html, /page-break/);
  });

  test("no empty one: at the start, at the end, two in a row; a name stays", () => {
    assert.deepEqual(words(sheets(`${B}\n\nOne\n\n${B}\n\n${B}\n\nTwo\n\n${B}\n`)), ["THE TITLE One", "Two THE END"]);
    assert.deepEqual(words(sheets(`${B}[First]\n\nOne\n\n${B}[A]\n\n${B}[B]\n\nTwo\n\n${B}[Last]`)), ["THE TITLE First One", "A B Two Last THE END"]);
    assert.deepEqual(words(sheets(B)), ["THE TITLE THE END"]);
    assert.deepEqual(words(sheets("")), ["THE TITLE THE END"]);
  });

  test("the title is dropped after a break at the start too", () => {
    assert.deepEqual(words(sheets(`${B}\n\n# Laptops\n\nOne`, { dropTitle: "Laptops" })), ["THE TITLE One THE END"]);
  });

  test("inside something else it does nothing and isn't text", () => {
    const html = sheets(`:::note\nBefore\n\n${B}[Hidden]\n\nAfter\n:::\n\n- item\n  ${B}\n`);
    assert.equal(count(html), 1);
    assert.doesNotMatch(html, /page-break|Hidden/);
    assert.match(html, /Before/);
    assert.match(html, /After/);
  });

  test("raw HTML can't make one", () => {
    assert.equal(count(sheets(`One\n\n<section data-part="1" data-parts="9">x</section>\n\nTwo`)), 1);
  });

  test("a deck's own page has no sheet of a hidden slide break", () => {
    assert.deepEqual(words(sheets(`One\n\n${B}\n\n---\n\n${B}\n\nTwo`, { slideBreaks: "hidden" })), ["THE TITLE One", "Two THE END"]);
  });

  test("one text over all of them: footnotes at the end, checklists counted on", () => {
    const html = sheets(`One[^1]\n\n- [ ] first\n\n${B}\n\n- [ ] second\n\n[^1]: The note.`, { docKey: "t" });
    const [a, b] = html.split('class="doc-sheet"').slice(1);
    assert.doesNotMatch(a, /The note/);
    assert.match(b, /The note/);
    assert.match(a, /first/);
    assert.match(b, /second/);
  });

  test("the same heading on two sheets has two addresses", async () => {
    const at = document.body.appendChild(document.createElement("div"));
    root = createRoot(at);
    await act(async () =>
      root!.render(
        React.createElement(MarkdownView, {
          content: `## Scope\n\nOne\n\n${B}[Scope]\n\n### More\n\n${B}\n\n## Scope`,
          reading: true,
          sheet: ({ text }: { text: React.ReactNode }) => React.createElement("article", { className: "doc-read" }, text),
        })
      )
    );
    assert.deepEqual([...at.querySelectorAll("h2, h3")].map((h) => h.id), ["scope", "scope-2", "more", "scope-3"]);
    // Asked again, as the contents do, nothing changes.
    assignHeadingIds([...at.querySelectorAll("article")]);
    assert.deepEqual([...at.querySelectorAll("h2, h3")].map((h) => h.id), ["scope", "scope-2", "more", "scope-3"]);
  });
});

describe("where the text is one piece", () => {
  test("a line, the name under it, and nothing at the ends", () => {
    const html = line(`${B}\n\nOne\n\n${B}[Two]\n\nText\n\n${B}`);
    assert.equal(html.split("md-page-break").length - 1, 1);
    assert.match(html, /md-page-break"><\/div>\s*<h2[^>]*>Two/);
  });
  test("in a handbook the name is one level under its policy, like any heading", () => {
    assert.match(line(`One\n\n${B}[Two]\n\nText`, { headingOffset: 2 }), /<h4[^>]*>Two/);
  });
  test("a comparison shows the break itself", () => {
    const old = `One\n\nTwo`;
    const html = renderToStaticMarkup(React.createElement(DocDiff, { oldText: old, newText: `One\n\n${B}[Part two]\n\nTwo`, docKey: "t" }));
    assert.match(html, /Page break: Part two/);
  });
});

describe("where a text has no pages", () => {
  const md = `One\n\n${B}[Part two]\n\nTwo\n\n${B}\n\nThree`;
  test("a name is its heading and nothing else is left", () => {
    assert.match(withoutPageBreaks(md), /\n## Part two\n/);
    assert.doesNotMatch(withoutPageBreaks(md), /page-break/);
    const code = `\`\`\`\n${B}\n\`\`\``;
    assert.equal(withoutPageBreaks(code), code);
    assert.equal(withoutPageBreaks("as\r\nit is"), "as\r\nit is");
  });
  test("a deck has the slides it had", () => {
    assert.deepEqual(parseDeck(`One\n\n${B}\n\n---\n\n${B}\n\n---\n\nTwo`).slides, ["One", "Two"]);
  });
  test("an email", async () => {
    const html = await renderBodyHtml(md, "#2f76c3", "https://docs.example.com");
    assert.doesNotMatch(html, /page-break/);
    assert.match(html, /<h2[^>]*>Part two/);
  });
  test("excerpts, lengths and read time", () => {
    assert.doesNotMatch(newsExcerpt(md), /page-break/);
    assert.equal(readLength(`One\n\n${B}\n\nTwo`), readLength("One\n\nTwo"));
    assert.equal(readMinutes(`${`${B}\n\n`.repeat(400)}One`), 1);
  });
  test("a search result", () => {
    assert.equal(plainSnippet(`One ${B}[Part two] Two ${B} Three`), "One Part two Two Three");
    assert.equal(safeSnippet(`One ::<mark>page-break</mark>[Part <mark>two</mark>] x`), "One Part <mark>two</mark> x");
  });
  test("what an assistant searches: a named part is a section", () => {
    const chunks = chunkMarkdown("Guide", md);
    assert.deepEqual(chunks.map((c) => c.heading), ["", "Part two"]);
    assert.ok(chunks.every((c) => !c.text.includes("page-break")));
  });
  test("find in a handbook lands on the name", () => {
    const [place] = placesIn(`## Part two\n\nOne\n\n${B}[Part two]\n\nLaptops here`, "Guide", [{ typed: "laptops", also: [] }] as never);
    assert.equal(place.heading, "Part two");
    assert.equal(place.anchor, "part-two-2");
  });
  test("pasted, it is Markdown", () => {
    assert.equal(looksLikeMarkdown(`One\n${B}\nTwo`), true);
    assert.equal(looksLikeMarkdown(`about ${B} here`), false);
  });
});
