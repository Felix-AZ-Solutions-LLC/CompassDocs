// Documents keep raw HTML (rehype-raw), which drives parse5 through its
// internals: an update of one without the other throws on the first tag
// (parse5 8.1 under hast-util-raw 9.1, found before 1.27.0). The pipeline of
// components/MarkdownView and lib/newsletter, over the HTML people paste.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/markdown-raw-html.test.ts

import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeRaw from "rehype-raw";

const html = (md: string) => renderToStaticMarkup(createElement(ReactMarkdown, { remarkPlugins: [remarkGfm], rehypePlugins: [rehypeRaw], children: md })).replace(/>\s+</g, "><").trim();

test("raw HTML in a document renders, closed or not", () => {
  assert.equal(html("a <b>bold **x**</b> z"), "<p>a <b>bold <strong>x</strong></b> z</p>");
  assert.equal(html("<details><summary>More</summary>\n\n- one\n- two\n\n</details>"), "<details><summary>More</summary><ul><li>one</li><li>two</li></ul></details>");
  assert.equal(html("<table><tr><td>x</td><tr><td>y</table>"), "<table><tbody><tr><td>x</td></tr><tr><td>y</td></tr></tbody></table>");
  assert.equal(html("<div><p>open</div>\n\nnext"), "<div><p>open</p></div><p>next</p>");
  assert.equal(html("x &nbsp;&amp;&copy;<br/>y"), "<p>x \u00a0&amp;©<br/>y</p>");
  assert.equal(html("| a | b |\n|-|-|\n| 1<br>2 | `<b>` |"), "<table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td>1<br/>2</td><td><code>&lt;b&gt;</code></td></tr></tbody></table>");
  assert.match(html("<!-- note -->\n\n<svg viewBox='0 0 1 1'><path d='M0 0'/></svg>"), /<svg viewBox="0 0 1 1"><path d="M0 0"><\/path><\/svg>/);
});
