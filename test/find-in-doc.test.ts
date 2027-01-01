// A search result opens the document at the words (1.36.0): which words the
// address carries, where they are in the text on screen, and that a hidden
// tab or a closed accordion is opened on the way.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/find-in-doc.test.ts

import { dom } from "./support/dom";
import { afterEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { foundHref, matchersFor, termsFor, termsInHash } from "../src/lib/find-in-doc";
import { findWords, type FoundMatch } from "../src/lib/found-words";
import { assignHeadingIds, openHeading, partOf, reveal, SHOW_TAB } from "../src/lib/open-heading";
import { docItems } from "../src/components/palette/sources";

const page = (html: string): HTMLElement => {
  document.body.innerHTML = `<article>${html}</article>`;
  return document.querySelector("article")!;
};
const said = (m: FoundMatch) => {
  const r = document.createRange();
  r.setStart(m.startContainer, m.startOffset);
  r.setEnd(m.endContainer, m.endOffset);
  return r.toString();
};
/** What the page would mark for a search. */
const marked = (html: string, query: string, hit = {}) => {
  const root = page(html);
  for (const re of matchersFor(termsInHash(foundHref(query, { id: 1, ...hit }).split("/doc/1")[1]))) {
    const all = findWords(root, re);
    if (all.length) return all.map(said);
  }
  return [];
};
afterEach(() => void (document.body.innerHTML = ""));

describe("what the address says", () => {
  test("the words are after the #, which a browser never sends", () => {
    const href = foundHref("reset password", { id: 18 });
    assert.match(href, /^\/doc\/18#find=/);
    assert.deepEqual(termsInHash(href.slice(href.indexOf("#"))).slice(0, 1), ["reset password"]);
    assert.ok(new URL(href, "http://x").search === "");
  });
  test("filters, stop words and words searched without are not looked for", () => {
    assert.equal(foundHref("tag:release type:sop", { id: 1 }), "/doc/1");
    assert.equal(foundHref("the of", { id: 1 }), "/doc/1");
    assert.equal(foundHref("", { id: 1 }), "/doc/1");
    assert.deepEqual(termsFor("vpn -draft space:it"), ["vpn"]);
  });
  test("what the index matched instead comes along, but not half of a phrase", () => {
    const terms = termsFor("vacation", { also: { word: "vacation", found: "time off" }, snippet: "Ask for <mark>Time</mark> <mark>off</mark> or <mark>Holidays</mark>" });
    assert.deepEqual(terms, ["vacation", "time off", "Holidays"]);
  });
  test("it stays short, whatever was typed", () => {
    const long = Array.from({ length: 80 }, (_, i) => `word${i}`).join(" ");
    assert.ok(termsFor(long).join("|").length <= 200);
    assert.ok(termsInHash(foundHref("a|b quokka", { id: 1 }).slice(6)).every((t) => !t.includes("|")));
  });
  test("any other #part is a heading, and a broken one is nothing", () => {
    assert.deepEqual(termsInHash("#scope"), []);
    assert.deepEqual(termsInHash("#find=%E0%A4%A"), []);
  });
  test("Ctrl K's documents carry them", () => {
    const hit = { id: 5, title: "VPN", space_name: "IT", space_icon: "x", snippet: "the <mark>VPN</mark>" } as never;
    assert.equal(docItems([hit], "vpn")[0].href, "/doc/5#find=vpn");
    assert.equal(docItems([hit])[0].href, "/doc/5");
  });
});

describe("where the words are", () => {
  test("the phrase as typed when it is there, else any of its words", () => {
    assert.deepEqual(marked("<p>Reset it. Reset the password. To reset password, call.</p>", "reset password"), ["reset password"]);
    assert.deepEqual(marked("<p>Reset it. The passwords are old.</p>", "reset password"), ["Reset", "passwords"]);
  });
  test("across elements, but never across two paragraphs or cells", () => {
    assert.deepEqual(marked("<p>The <b>quo</b>kka, and a service <em>desk</em>.</p>", "quokka"), ["quokka"]);
    assert.deepEqual(marked("<p>service</p><p>desk</p>", "service desk"), ["service", "desk"]);
  });
  test("a control's words and a drawing's are not the text's; a sorting heading's are", () => {
    assert.deepEqual(marked("<button>dock</button><svg><text>dock</text></svg><div data-not-text>dock</div><table><thead><tr><th><button class='md-sort'>Dock</button></th></tr></thead></table>", "dock"), ["Dock"]);
  });
  test("nothing there word for word is nothing", () => {
    assert.deepEqual(marked("<p>About something else.</p>", "vpn"), []);
  });
});

describe("opening what hides it", () => {
  const tabs = (inner: string) => `<div class="md-tab-panels" data-ready><div class="md-tab" data-on>One</div><div class="md-tab" id="two">${inner}</div></div>`;

  test("a heading in a hidden tab, in a closed accordion, opens both, outermost first", () => {
    const root = page(tabs("<details><summary>More</summary><h3>Shipping it</h3></details>"));
    const order: string[] = [];
    root.addEventListener(SHOW_TAB, (e) => order.push((e.target as Element).id));
    assignHeadingIds(root);
    let went = 0;
    dom.window.HTMLElement.prototype.scrollIntoView = () => void went++;
    assert.equal(openHeading("#shipping-it"), true);
    assert.deepEqual(order, ["two"]);
    assert.equal(root.querySelector("details")!.open, true);
    assert.equal(went, 1);
    assert.equal(openHeading("#not-there"), false);
  });
  test("nothing is touched when it is in view already", () => {
    const root = page("<h2>Scope</h2>");
    assert.equal(reveal(root.querySelector("h2")!), false);
  });
  test("headings are numbered as the contents list numbers them, an h4 after them", () => {
    const root = page("<h4>Scope</h4><h2>Scope</h2><h2 id='mine'>Scope</h2><h3>Scope</h3>");
    assignHeadingIds(root);
    assert.deepEqual([...root.querySelectorAll("h2, h3, h4")].map((h) => h.id), ["scope-4", "scope", "mine", "scope-3"]);
    assert.equal(partOf("#scope")!.tagName, "H2");
    assert.equal(partOf(""), null);
  });
});
