// An announcement's light formatting (1.29.11, lib/light-markdown): the page
// and the email say the same, nothing but safe links and a few marks comes
// out of either, and text typed before this release looks as it did.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/news-text.test.ts

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { LightMarkdown } from "../src/components/LightMarkdown";
import { newsExcerpt } from "../src/lib/light-markdown";

/* eslint-disable @typescript-eslint/no-require-imports */
const { renderLightHtml } = require("../src/lib/newsletter") as typeof import("../src/lib/newsletter");
/* eslint-enable @typescript-eslint/no-require-imports */

const page = (md: string) => renderToStaticMarkup(React.createElement(LightMarkdown, null, md));
const mail = (md: string) => renderLightHtml(md, "#2e75bd", "https://docs.example.test");
/** Tags in order, and the words: what a reader gets, without the styles. */
const shape = (html: string) => {
  const body = new JSDOM(`<div id="x">${html}</div>`).window.document.getElementById("x")!;
  const out: string[] = [];
  const walk = (n: Node) => {
    if (n.nodeType === 3) return void (n.textContent!.trim() && out.push(n.textContent!.trim()));
    const el = n as Element;
    if (/^(p|strong|em|del|a|ul|ol|li|br|blockquote|code)$/i.test(el.tagName)) out.push(`<${el.tagName.toLowerCase()}>`);
    n.childNodes.forEach(walk);
  };
  body.childNodes.forEach(walk);
  return out;
};
const hrefs = (html: string) => [...new JSDOM(html).window.document.querySelectorAll("a")].map((a) => a.getAttribute("href"));

const TEXTS = [
  "Plain words.\nA second line.\n\nA new paragraph.",
  "**Bold**, _italic_ and [a link](https://example.com/a?b=1&c=2).",
  "Bring:\n\n- a badge\n- **water**\n\n1. first\n2. second",
  "# Heading\n\n![A map](https://example.com/map.png)",
  "<b>not a tag</b> & <script>alert(1)</script>",
  "[x](javascript:alert(1)) [y](data:text/html,hi) [z](mailto:it@example.com) [here](/doc/4)",
];

describe("an announcement's text", () => {
  test("the page and the email have the same marks and words", async () => {
    for (const t of TEXTS) assert.deepEqual(shape(await mail(t)), shape(page(t)), t);
  });

  test("no tag, script or unsafe address comes out of what is typed", async () => {
    const nasty = [
      "<img src=x onerror=alert(1)>",
      "<a href=\"javascript:alert(1)\">x</a>",
      "[a](javascript:alert(1))",
      "[a](JaVaScRiPt:alert(1))",
      "[a](vbscript:x) [b](data:text/html;base64,PHNjcmlwdD4=)",
      "[a](java&#115;cript:alert(1))",
      "<iframe src=https://evil.test></iframe>",
      "[a][b]\n\n[b]: javascript:alert(1)",
      "<svg onload=alert(1)>",
      "![x](javascript:alert(1))",
    ];
    for (const t of nasty) {
      for (const html of [page(t), await mail(t)]) {
        const doc = new JSDOM(html).window.document;
        assert.deepEqual([...doc.querySelectorAll("img, script, iframe, svg, style, object, embed, form")], [], `${t} → ${html}`);
        for (const el of doc.querySelectorAll("*")) for (const a of el.attributes) assert.ok(!a.name.startsWith("on"), `${t} → ${html}`);
        for (const h of hrefs(html)) assert.ok(!h || /^(https?:|mailto:|\/)/i.test(h), `${t} → ${h}`);
      }
    }
  });

  test("a line break stays one, a heading is a bold line, a picture is its link", () => {
    assert.match(page("one\ntwo"), /one<br\/?>\s*two/);
    assert.deepEqual(shape(page("# Big")), ["<p>", "<strong>", "Big"]);
    assert.deepEqual(hrefs(page("![A map](https://example.com/map.png)")), ["https://example.com/map.png"]);
  });

  test("links leave safely, and a workspace address is whole in the email", async () => {
    assert.match(page("[x](https://example.com)"), /target="_blank" rel="noopener noreferrer"/);
    assert.doesNotMatch(page("[x](/doc/4)"), /target=/);
    assert.deepEqual(hrefs(await mail("[x](/doc/4)")), ["https://docs.example.test/doc/4"]);
  });

  test("a newsletter's line in the feed is its first words, plain", () => {
    assert.equal(newsExcerpt("# Hello\n\n:::callout\n**All** of [you](https://x.test)\n:::\n\n<b>x</b> ![pic](/a.png)"), "Hello All of you x");
    const long = newsExcerpt("word ".repeat(200));
    assert.ok(long.length <= 181 && long.endsWith("…"));
  });
});
