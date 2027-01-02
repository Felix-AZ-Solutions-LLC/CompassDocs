// The pure parts of finding things (1.29.6): everyday words, the query's
// filters, starter questions, where "ask=1" counts, and what Copy copies.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/search-words.test.ts

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { safeSnippet } from "../src/lib/snippet";
import { conceptsIn, conceptsOf, EVERYDAY_WORDS, lonelyLines, ownMeanings, parseOwnWords, WORDS_LIMITS } from "../src/lib/everyday-words";
import { filtersOf, parseSearchQuery, SEARCH_QUERY_MAX, searchHref, tagSearchHref, updatedSince, withFilter } from "../src/lib/search-query";
import { starterQuestions } from "../src/lib/starter-questions";
import { askedHere } from "../src/lib/asked-here";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { MarkdownView } from "../src/components/MarkdownView";
import { answerToCopy } from "../src/components/search/AnswerCard";

describe("everyday words", () => {
  const also = (text: string, own: string[][] = []) => Object.fromEntries((conceptsOf(text, own) ?? []).filter((c) => c.also.length).map((c) => [c.typed.toLowerCase(), c.also]));

  test("a word, in capitals, in the plural or with a dash, brings its others", () => {
    assert.ok(also("vacation").vacation.includes("time off"));
    assert.ok(also("Vacations").vacations.includes("PTO"));
    assert.ok(also("wi-fi password")["wi-fi"].includes("wireless"));
    assert.ok(also("how do I sign in to email")["sign in"].includes("login"));
    assert.ok(also("time off next week")["time off"].includes("vacation"));
  });

  test("nothing to add, exact words, or a word left out: the search stays as typed", () => {
    for (const q of ["quarterly roadmap", '"vacation" policy', "vacation -carryover", "", "???"]) assert.equal(conceptsOf(q), null, q);
    assert.ok(conceptsIn("quarterly roadmap").length);
  });

  test("the built-in list: every line joins at least two different terms, and none twice", () => {
    const seen = new Map<string, number>();
    for (const g of EVERYDAY_WORDS) {
      assert.ok(new Set(g.map((t) => t.toLowerCase())).size === g.length && g.length > 1, g.join());
      for (const t of g) seen.set(t.toLowerCase(), (seen.get(t.toLowerCase()) ?? 0) + 1);
    }
    assert.deepEqual([...seen].filter(([, n]) => n > 1), []);
  });

  test("the workspace's own: a line a group, on top of the common ones", () => {
    const own = parseOwnWords('TPS report, "weekly summary" ; Friday mail\n\nalone\nERP,NetSuite,erp\nvacation, away days');
    assert.deepEqual(own, [["TPS report", "weekly summary", "Friday mail"], ["ERP", "NetSuite"], ["vacation", "away days"]]);
    assert.deepEqual(lonelyLines("a, b\nalone\n\nx,X"), ["alone", "x,X"]);
    assert.ok(also("netsuite", own).netsuite.includes("ERP"));
    const v = also("vacation", own).vacation;
    assert.ok(v.includes("away days") && v.includes("time off"));
    assert.deepEqual(ownMeanings("where is netsuite", own), [{ word: "netsuite", also: ["ERP"] }]);
    assert.deepEqual(ownMeanings("where is the wifi", own), [], "the model knows the common ones");
  });

  test("a list and a question of any size stay bounded", () => {
    const own = parseOwnWords(Array.from({ length: 5000 }, (_, i) => `w${i}, v${i}`).join("\n"));
    assert.ok(own.length <= WORDS_LIMITS.lines);
    const t = Date.now();
    const c = conceptsOf("vacation wifi laptop ".repeat(3000), own)!;
    assert.ok(c.length <= 12);
    assert.ok(Date.now() - t < 500);
  });
});

describe("the query's filters", () => {
  test("a menu writes what a person would type, and takes it out again", () => {
    let q = withFilter("deploy  guide", "type", "sop");
    assert.equal(q, "deploy guide type:sop");
    q = withFilter(q, "author", "Maya Chen");
    assert.equal(q, 'deploy guide type:sop author:"Maya Chen"');
    q = withFilter(q, "type", "policy");
    assert.deepEqual(parseSearchQuery(q), { text: "deploy guide", filters: { author: "Maya Chen", type: "policy" }, hasFilters: true });
    assert.equal(filtersOf(q), 'author:"Maya Chen" type:policy');
    assert.equal(withFilter(withFilter(q, "type", null), "author", null), "deploy guide");
    assert.equal(withFilter("prototype:x type:sop", "type", null), "prototype:x");
  });

  test("updated: a span or a day; anything else is somebody's words", () => {
    const now = Date.parse("2026-12-29T12:00:00Z");
    assert.equal(updatedSince("week", now), "2026-12-22T12:00:00.000Z");
    assert.equal(updatedSince("2026-12-01"), "2026-12-01T00:00:00.000Z");
    for (const odd of ["2026-02-31", "yesterday", "constructor", ""]) assert.equal(updatedSince(odd), null, odd);
    assert.equal(parseSearchQuery("updated:lately notes").text, "updated:lately notes");
    assert.equal(parseSearchQuery("updated:Month notes").filters.updated, "month");
  });

  test("addresses: a search never asks; asking says so", () => {
    assert.equal(searchHref("vacation days"), "/search?q=vacation+days");
    assert.equal(searchHref("a&b", true), "/search?q=a%26b&ask=1");
    assert.equal(tagSearchHref("on call"), "/search?q=tag%3A%22on+call%22");
    assert.equal(parseSearchQuery("x".repeat(5000)).text.length, SEARCH_QUERY_MAX);
    assert.equal(parseSearchQuery("a\0b").text, "a b");
  });
});

describe("starter questions", () => {
  const doc = (title: string, content = "", type = "knowledge") => ({ title, content, type: type as never });

  test("a question heading first, then titles, one a document", () => {
    const md = "```\n# What is this code?\n```\n# Intro\n\n## 2. **How** do I [reset](/x) my password?\n\n## What else?";
    assert.deepEqual(starterQuestions([doc("How to book a room"), doc("Expenses", "", "policy"), doc("Offboarding", "", "sop"), doc("Password FAQ", md), doc("Who is on call?")]), [
      "How do I reset my password?",
      "How do I book a room?",
      "What does “Expenses” say?",
      "What are the steps in “Offboarding”?",
    ]);
  });

  test("few pages give few, none give none, and nothing odd gets through", () => {
    assert.deepEqual(starterQuestions([]), []);
    assert.deepEqual(starterQuestions([doc("VPN setup")]), ["What should I know about “VPN setup”?"]);
    assert.deepEqual(starterQuestions([doc("x"), doc("y".repeat(100)), doc("Really?")]), []);
    assert.equal(starterQuestions([doc("Same"), doc("Same")]).length, 1);
    assert.deepEqual(starterQuestions([doc("How do I press <kbd>F5</kbd> <scr<b>ipt>here?")]), ["How do I press F5 here?"]);
    const t = Date.now();
    starterQuestions([doc("T".repeat(50) + " ".repeat(50_000), `${"# " + "[".repeat(250) + "\n"}`.repeat(80))]);
    assert.ok(Date.now() - t < 500);
  });
});

test("ask=1 counts when the page was reached from here, not from a link in an email or another site", () => {
  const h = (o: Record<string, string>) => askedHere(new Headers(o));
  assert.equal(h({ "sec-fetch-site": "same-origin" }), true);
  for (const site of ["none", "cross-site", "same-site"]) assert.equal(h({ "sec-fetch-site": site, host: "a.test", referer: "http://a.test/" }), false, site);
  assert.equal(h({ host: "a.test:3000", referer: "http://a.test:3000/" }), true, "plain http, where browsers don't say");
  assert.equal(h({ host: "a.test", referer: "http://evil.test/a.test" }), false);
  assert.equal(h({ host: "a.test", referer: "junk" }), false);
  assert.equal(h({ host: "a.test" }), false);
});

test("Copy: the words without their markers, and the documents they came from", () => {
  const sources = [{ id: 4, title: "Time Off" }, { id: 9, title: "Pay" }] as never;
  assert.equal(answerToCopy({ answer: "You get 20 days [Doc 1]. Ask Ann [Doc 1, Directory].", sources }, "https://docs.test"), "You get 20 days. Ask Ann.\n\nFrom:\nTime Off: https://docs.test/doc/4");
  assert.equal(answerToCopy({ answer: "20 days.", sources: [] }, "https://docs.test"), "20 days.");
});

describe("a snippet as it is read", () => {
  test("without the Markdown around it, with the matches still marked", () => {
    assert.equal(safeSnippet("help** 2. Pick *<mark>Time</mark> off* | Type | Days | | --- | --- | | <mark>Vacation</mark> | 25 | :::note Ask"), "help 2. Pick <mark>Time</mark> off · Type · Days · <mark>Vacation</mark> · 25 · Ask");
    assert.equal(safeSnippet("# Policy ## Accrual read [the FAQ](/doc/11)"), "Policy Accrual read the FAQ");
    assert.equal(safeSnippet("C# and 5 - 3 = 2, a_b"), "C# and 5 - 3 = 2, a_b");
  });
  test("1.39.3: a box's title, lists, ticks, quotes and links cut in two are words too", () => {
    assert.equal(safeSnippet("close out an <mark>incident</mark>. :::warning[Customer data at risk?]\nTreat it as **SEV1**"), "close out an <mark>incident</mark>. Customer data at risk? Treat it as SEV1");
    assert.equal(safeSnippet("Check usage.\n- [ ] Book a <mark>review</mark>.\n- [x] Send the quote\n* Call"), "Check usage. · Book a <mark>review</mark>. · Send the quote · Call");
    assert.equal(safeSnippet("Rollback Procedure](/doc/11).\n\nKeep the [<mark>Incident</mark> Runbook](/doc/2) open, see [Access <mark>Policy</mark>](/doc/8"), "Rollback Procedure. Keep the <mark>Incident</mark> Runbook open, see Access <mark>Policy</mark>");
    assert.equal(safeSnippet("colors.\n2. [Invite your"), "colors. 2. Invite your");
    assert.equal(safeSnippet("risk?]\nTreat it"), "risk? Treat it");
    assert.equal(safeSnippet("> [!NOTE] Ask first\n> then go\nuse \\*.log"), "Ask first then go use *.log");
    assert.equal(safeSnippet("list[0] and [draft] stay, 5 - 3, a > b"), "list[0] and [draft] stay, 5 - 3, a &gt; b");
  });
  test("still never markup of the document's, also not once the marks are gone", () => {
    assert.equal(safeSnippet("<img src=x onerror=alert(1)>"), "&lt;img src=x onerror=alert(1)&gt;");
    assert.equal(safeSnippet("<`img src=x>"), "&lt;img src=x&gt;");
  });
  test("a long run of marks takes no time", () => {
    const t = Date.now();
    for (const x of ["|".repeat(2000), "[".repeat(2000), "| --- ".repeat(330), "|".repeat(200_000)]) safeSnippet(x);
    assert.ok(Date.now() - t < 1000);
  });
});

test("a citation in an answer leads to the source it names, and nothing else becomes one", () => {
  const citations = [{ href: "/doc/4", title: "Time Off" }, { href: "/doc/9", title: "Sick \"leave\"" }];
  const html = (content: string) => renderToStaticMarkup(React.createElement(MarkdownView, { content, modelOutput: true, citations }));
  const links = (s: string) => [...html(s).matchAll(/<sup><a [^>]*href="([^"]+)"[^>]*>/g)].map((m) => m[1]);
  assert.deepEqual(links("You get **20 days [Doc 1]**. See [Doc 1, Doc 2] and [Doc 2]."), ["/doc/4", "/doc/4", "/doc/9", "/doc/9"]);
  assert.match(html("20 days [Doc 1]."), /20 days<sup>.*Source 1: Time Off.*<\/sup>\./);
  assert.match(html("Ask Ann [Doc 1, Directory]."), /<\/sup> \[Directory\]\./);
  for (const other of ["Ask Ann [Directory].", "See [Doc 3].", "Type `[Doc 1]`.", "See [the [Doc 1] page](/doc/8).", '<a data-cite="1">x</a>']) assert.deepEqual(links(other), [], other);
  assert.doesNotMatch(renderToStaticMarkup(React.createElement(MarkdownView, { content: "See [Doc 1]." })), /<sup>/);
});
