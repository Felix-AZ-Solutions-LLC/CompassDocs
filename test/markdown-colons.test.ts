// 1.28.0: a colon followed by a word or a number is text. The directive
// parser takes ":45" in "11:45" for an inline directive, and one without a
// renderer drew as nothing, so times, ports and "key:value" lost what
// followed the colon, in documents, tickets and alerts.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/markdown-colons.test.ts

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MarkdownView } from "../src/components/MarkdownView";
import { sanitizeDescription } from "../src/lib/helpdesk/intake/sanitize";

const html = (content: string, inline = false) => renderToStaticMarkup(createElement(MarkdownView, { content, inline }));
const body = (content: string, inline = false) => html(content, inline).replace(/^<div class="doc-prose">|<\/div>$/g, "").trim();

describe("colons in Markdown", () => {
  test("times, ports, ratios and pairs show whole, in a document and inline", () => {
    for (const s of [
      "At my desk until 11:45.",
      "Between 9:30am and 10:15, room 4:2",
      "Restart db01:5432 and 10.0.0.1:8080",
      "status:open",
      ":45",
      "Reference a:b_c and :party_popper:",
      "audio:video and note:tip",
    ]) {
      const want = `<p>${s}</p>`;
      assert.equal(body(s), want);
      assert.equal(body(s, true), want);
    }
  });

  test("in a heading, a list, a table and emphasis", () => {
    assert.match(html("## At 11:45"), /At 11:45<\/h2>/);
    assert.match(html("- Lunch 12:30"), /Lunch 12:30/);
    assert.match(html("| When |\n| --- |\n| 14:05 |"), />14:05</);
    assert.match(html("**11:45**"), /<strong>11:45<\/strong>/);
  });

  test("a label keeps its formatting; a line of its own stays a line", () => {
    assert.equal(body("see a:b[**x**] ok"), "<p>see a:b[<strong>x</strong>] ok</p>");
    assert.equal(body("One\n\n::1\n\nTwo"), "<p>One</p>\n<p>::1</p>\n<p>Two</p>");
  });

  test("the blocks people do mean still work, and text never becomes one", () => {
    assert.match(html(":::note[Read this]\nAt 11:45.\n:::"), /At 11:45\./);
    assert.match(html('::embed{src="https://status.example.com"}'), /status\.example\.com/);
    const hostile = html("a:b[<img src=x onerror=alert(1)>]{onclick=x}");
    assert.equal(hostile.includes("onerror"), false);
    assert.match(hostile, /\]\{onclick=x\}<\/p>/, "attributes stay text");
  });

  test("an alert's description keeps them too, and shows as itself", () => {
    const src = "Down since 11:45 on db01:5432, ratio 3:2.";
    assert.equal(body(sanitizeDescription(src)), `<p>${src}</p>`);
    assert.equal(sanitizeDescription('x :video[clip]{src="https://evil.example"} y').includes("evil.example"), false);
    assert.equal(sanitizeDescription('::embed{src="https://evil.example"}'), "");
  });
});
