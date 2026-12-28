// The helpdesk's text functions run in time linear in what a sender wrote
// (security review, input F2 and F3).
//
// markdownToPlain turned a stored body into the plain text of a notice with
// three patterns that re-read the rest of the body for every "[" (one of
// them twice over: 4,000 characters of "[a](" took two seconds, 8,000
// fourteen). The inbound escaper recounted a word's parentheses for every
// closing one ("a" and 59,999 ")" took 54 seconds), and htmlToText re-read
// a <pre>'s run of spaces once per space. Each hostile shape here is 50,000
// characters or more and must finish far inside the budget; the expected
// outputs pin what the functions answered before.
//
// No database. Run: npx tsx --tsconfig ./tsconfig.test.json --test test/sec-inbound-linear.test.ts

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { markdownToPlain, textToSafeMarkdown, htmlToText, stripQuotedReply, MARKDOWN_PLAIN_SOURCE_MAX } from "../src/lib/helpdesk/inbound-parse";

const N = 50_000;
const BUDGET_MS = 200;

/** `unit` repeated to N characters. */
const fill = (unit: string, n = N) => unit.repeat(Math.ceil(n / unit.length)).slice(0, n);

/** Run `fn` and fail when it takes longer than the budget. */
function fast<T>(name: string, fn: () => T, budget = BUDGET_MS): T {
  const t = performance.now();
  const out = fn();
  const ms = performance.now() - t;
  assert.ok(ms < budget, `${name}: ${ms.toFixed(0)} ms, over the ${budget} ms budget`);
  return out;
}

// Every shape the review named, and the ones each pattern in the function could be walked into.
const HOSTILE: [string, string][] = [
  ["[a]( repeated", fill("[a](")],
  ["![a]( repeated", fill("![a](")],
  ["[a](< repeated", fill("[a](<")],
  ["[a](x repeated, no closing parenthesis", fill("[a](x ")],
  ["[a](x repeated, one closing parenthesis at the end", fill("[a](x ") + ")"],
  ["[a](<x repeated, one >) at the end", fill("[a](<x") + ">)"],
  ["<", fill("<")],
  ["<a@ repeated", fill("<a@")],
  ["<https://a repeated", fill("<https://a")],
  ["*", fill("*")],
  ["_", fill("_")],
  ["**a repeated", fill("**a")],
  ["__ then a long line", "__" + fill("a_ ")],
  ["** and __ interleaved", fill("**a__b")],
  ["backslashes", fill("\\")],
  ["[\\ repeated", fill("[\\")],
  ["a backslash before every line break", fill("[\\\n")],
  ["nested brackets, never closed", fill("[")],
  ["nested brackets, closed once at the end", fill("[") + "](x)"],
  ["nested brackets, closed as often", fill("[", N / 2) + fill("]", N / 2)],
  ["[[a]( repeated", fill("[[a](")],
  ["![ repeated", fill("![")],
  ["![ repeated, one ] at the end", fill("![") + "](x)"],
  ["]( repeated", fill("](")],
  ["backticks", fill("`")],
  ["`a repeated", fill("`a")],
  ["spaces", fill(" ")],
  ["two spaces and a letter", fill("  a")],
  ["line breaks", fill("\n")],
  ["closing parentheses", "a" + fill(")")],
];

describe("markdownToPlain is linear (input F2)", () => {
  test("50,000 characters of each hostile shape finish well under 200 ms", () => {
    markdownToPlain(fill("[a](x) **b** `c` ", 2000)); // warm
    for (const [name, body] of HOSTILE) {
      const out = fast(name, () => markdownToPlain(body));
      assert.equal(typeof out, "string");
      assert.ok(out.length <= body.length, `${name}: plain text is never longer than its markdown`);
    }
  });

  test("ten times the text takes about ten times as long, not a hundred", () => {
    for (const unit of ["[a](", "![a](", "[", "[a](<"]) {
      fast(`500,000 characters of ${unit}`, () => markdownToPlain(fill(unit, 500_000)), 1000);
    }
  });

  test("what it answered before, it answers now", () => {
    const cases: [string, string][] = [
      ["**bold** and `code` and [l](https://x.example \"t\")", "bold and code and l (https://x.example)"],
      ["[a](<https://x.example>)", "a (https://x.example)"],
      ["[https://x.example](<https://x.example>)", "https://x.example"],
      ["[a@b.example](<mailto:a@b.example>)", "a@b.example"],
      ["[www\\.x\\.example](<http://www.x.example>)", "www\\.x\\.example (http://www.x.example)".replace(/\\/g, "")],
      ["![alt text](https://x.example/i.png) tail", "alt text tail"],
      ["![a](<x y>) tail", "a tail"],
      ["[![alt](img.png)](https://x.example)", "alt (https://x.example)"],
      ["[a [b](u) c", "a [b (u) c"],
      ["[a](x y) and [b](<z>) and [c]()", "a (x) and b (z) and [c]()"],
      ["[](x) [a] (x) [a](", "[](x) [a] (x) [a]("],
      ["<https://x.example/p?q=1> <mailto:a@b.example> <a@b.example> <b>", "https://x.example/p?q=1 mailto:a@b.example a@b.example <b>"],
      ["__under__ **a** `b` *c*", "under a b *c*"],
      ["line one  \nline two\n\n\n\nline three", "line one\nline two\n\nline three"],
      ["a\\*b \\[c\\] \\<d\\> \\\\", "a*b [c] <d> \\"],
      ["[l\\]abel](https://x.example)", "l]abel (https://x.example)"],
      ["[a\\\nb](x)", "[a\\\nb](x)"],
      ["", ""],
    ];
    for (const [md, plain] of cases) assert.equal(markdownToPlain(md), plain, JSON.stringify(md));
  });

  test("an escaped bracket opens no link: a sender's [1] before a link stays text", () => {
    // What the escaper stores for "see [1] and (x) then www.example.com please".
    const stored = textToSafeMarkdown("see [1] and (x) then www.example.com please");
    assert.equal(stored, "see \\[1\\] and \\(x\\) then [www.example.com](<http://www.example.com>) please");
    assert.equal(markdownToPlain(stored), "see [1] and (x) then www.example.com (http://www.example.com) please");
    assert.equal(markdownToPlain("\\[a](x)"), "[a](x)");
    assert.equal(markdownToPlain("\\\\[a](x)"), "\\a (x)", "an escaped backslash escapes nothing after it");
  });

  test("what the escaper writes comes back as the text", () => {
    for (const text of ["a [b] (c) <d> *e* _f_ `g` #h !i", "mail a@b.example or https://x.example/a(b).", "1. one\n- two\n> three", "[x](y) ![z](w)"]) {
      assert.equal(markdownToPlain(textToSafeMarkdown(text)), text, text);
    }
  });

  test("callers that keep the start of the answer pass the start of the body", () => {
    assert.equal(MARKDOWN_PLAIN_SOURCE_MAX, 16_000);
    // A body that is all escapes halves: 16,000 characters still fill the 8,000 a notice keeps.
    assert.equal(markdownToPlain(fill("\\*", MARKDOWN_PLAIN_SOURCE_MAX)).length, 8000);
  });
});

describe("the other inbound text functions are linear too (input F2)", () => {
  test("htmlToText: a <pre> of spaces that something follows", () => {
    htmlToText("<pre> x </pre><br>"); // warm (loads the parser)
    for (const ws of [" ", "\t", " \t"]) {
      const run = fill(ws, 200_000);
      assert.equal(fast("spaces then a letter", () => htmlToText(`<pre>${run}x</pre>`), 1000), "x");
      assert.equal(fast("spaces, a letter, a space, a line break", () => htmlToText(`<pre>${run}x <br>y</pre>`), 1000), "x\ny");
      assert.equal(fast("a letter then spaces", () => htmlToText(`<pre>x${run}</pre>`), 1000), "x");
    }
    assert.equal(htmlToText("<p>one  </p><pre>two \t\nthree</pre>"), "one\n\ntwo\nthree");
  });

  test("stripQuotedReply: long lines of its own trigger words", () => {
    for (const [name, text] of [
      ["On and spaces", "On " + fill(" ") + "x"],
      ["On wrote: repeated", "On " + fill("wrote: ") + "x"],
      ["Am schrieb lines", fill("Am " + "schrieb ".repeat(60) + "\n")],
      ["quoted lines", fill(">\n")],
      ["underscores", fill("_") + "\nFrom: x"],
      ["From: lines", fill("From: a\n")],
    ] as const) {
      fast(name, () => stripQuotedReply(text));
    }
    assert.equal(stripQuotedReply("Thanks!\n\nOn Mon, 3 Nov 2026 at 10:11, Priya Shah wrote:\n> earlier"), "Thanks!");
  });
});

describe("the inbound text escaper is linear (input F3)", () => {
  test("a word of 60,000 closing characters finishes well under 200 ms", () => {
    textToSafeMarkdown("warm (https://x.example/a). ok");
    const n = 60_000;
    for (const [name, body] of [
      ["a and closing parentheses", "a" + ")".repeat(n - 1)],
      ["a and full stops", "a" + ".".repeat(n - 1)],
      ["a and mixed trailing punctuation", "a" + fill(").]!?\"'>", n - 1)],
      ["opening then closing parentheses", "(".repeat(n / 2) + ")".repeat(n / 2)],
      ["a(a) repeated then closing parentheses", fill("a(a)", n / 2) + ")".repeat(n / 2)],
      ["a URL and closing parentheses", "https://x.example/a" + ")".repeat(n)],
      ["opening punctuation only", "(".repeat(n)],
      ["many short words", fill("a) ", n)],
      ["many lines", fill("a)\n", n)],
      ...HOSTILE,
    ] as [string, string][]) {
      const out = fast(name, () => textToSafeMarkdown(body));
      assert.ok(out.length >= body.trim().length, `${name}: every character is kept`);
    }
    // The whole word comes back, each closing parenthesis escaped.
    assert.equal(textToSafeMarkdown("a" + ")".repeat(5)), "a" + "\\)".repeat(5));
  });

  test("what it wrote before, it writes now", () => {
    const cases: [string, string][] = [
      ["(https://x.example/a).", "\\(<https://x.example/a>\\)."],
      ["https://x.example/a(b)", "<https://x.example/a(b)>"],
      ["https://x.example/a(b))", "<https://x.example/a(b)>\\)"],
      ["(see https://x.example/a(b)).", "\\(see <https://x.example/a(b)>\\)."],
      ["\"a@b.example\",", "\"<a@b.example>\","],
      ["<www.x.example>!", "\\<[www.x.example](<http://www.x.example>)\\>\\!"],
      ["mailto:a@b.example;", "[a@b.example](<mailto:a@b.example>);"],
      ["plain (words) here.", "plain \\(words\\) here."],
      ["...", "..."],
      [")))", "\\)\\)\\)"],
    ];
    for (const [text, md] of cases) assert.equal(textToSafeMarkdown(text), md, JSON.stringify(text));
  });
});
