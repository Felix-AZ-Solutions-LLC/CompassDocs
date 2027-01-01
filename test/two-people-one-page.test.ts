// Two people, one page (1.29.4): what each changed since the version both
// started from, and the text their choices make, to the byte.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/two-people-one-page.test.ts

import "./support/dom";
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { assemble, chunksOf, mapOffset, textParts } from "../src/lib/merge-text";
import { allOf, clashOf, firstChoices, resolveClash, type ClashFields, type ClashNames } from "../src/components/editor/clash";
import { asEditorWrites } from "../src/components/RichTextEditor";

const names: ClashNames = { type: (v) => v, space: (id) => `Space ${id}`, category: (id) => (id === null ? "" : `Category ${id}`), when: (l) => l };
const BASE: ClashFields = {
  title: "Travel policy",
  content: "# Travel\n\nBook early.\n\n- Train first\n- Then plane\n\n```sh\necho a\n\necho b\n```\n\n:::tip[Pro tip]\nAsk Kim.\n\nReally.\n:::\n\nThe cap is 100.\n",
  summary: "How to book",
  tags: "travel, money",
  type: "policy",
  space_id: 1,
  category_id: null,
  parent_id: null,
  publish_at: "",
  archive_at: "",
  points: ["Book early"],
  applies_to: "Everyone",
  cover: false,
};
const but = (p: Partial<ClashFields>): ClashFields => ({ ...BASE, ...p });

describe("a text in parts", () => {
  const corpus = Object.values(JSON.parse(readFileSync(path.join(__dirname, "fixtures", "editor-roundtrip.json"), "utf8")) as Record<string, unknown>)
    .flatMap((v) => (typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).filter((x): x is string => typeof x === "string") : []))
    .concat([BASE.content, "", "\n\n\nafter blanks", "a\r\n\r\nb\r\n", "no end", "end  \n   \n\n", "```\nnever closed\n\nstill in"]);

  test("the chunks put together are the text again, whatever it holds", () => {
    assert.ok(corpus.length > 20, "the round-trip corpus is there");
    for (const t of corpus) assert.equal(chunksOf(t).map((c) => c.text + c.sep).join(""), t);
  });
  test("nobody changed anything: mine, byte for byte", () => {
    for (const t of corpus) {
      const parts = textParts(t, t, t)!;
      assert.ok(parts.every((p) => p.kind === "same"));
      assert.equal(assemble(parts, () => "theirs"), t);
    }
  });
  test("mine everywhere is my text, whatever they did", () => {
    const mine = BASE.content.replace("Book early", "Book very early").replace("100", "120");
    const theirs = BASE.content.replace("Book early.", "Book late.\n\nOr not.").replace("- Then plane\n", "");
    assert.equal(assemble(textParts(BASE.content, mine, theirs)!, () => "mine"), mine);
  });
  test("a list, a code block and a callout stay in one piece", () => {
    const texts = chunksOf(BASE.content).map((c) => c.text);
    assert.ok(texts.includes("```sh\necho a\n\necho b\n```"));
    assert.ok(texts.includes(":::tip[Pro tip]\nAsk Kim.\n\nReally.\n:::"));
    assert.ok(texts.includes("- Train first\n- Then plane"));
  });
  test("a place in the text moves along with what is typed before it", () => {
    assert.equal(mapOffset("hello world", "hello big world", 11), 15);
    assert.equal(mapOffset("hello world", "hello big world", 3), 3);
    assert.equal(mapOffset("hello world", "world", 11), 5);
    assert.equal(mapOffset("same", "same", 2), 2);
  });
});

describe("a clash", () => {
  test("different parts: both are in the result, and nothing of mine is lost", () => {
    const mine = but({ content: BASE.content.replace("Book early", "Book very early"), tags: "travel" });
    const theirs = but({ content: BASE.content.replace("100", "120"), title: "Travel and expenses" });
    const c = clashOf(BASE, mine, theirs, names);
    assert.deepEqual(c.parts.map((p) => [p.label, p.kind]), [["Title", "theirs"], ["Tags", "mine"], ["Text, change 1 of 2", "mine"], ["Text, change 2 of 2", "theirs"]]);
    const { fields, mineLoses } = resolveClash(c, firstChoices(c));
    assert.equal(fields.title, "Travel and expenses");
    assert.equal(fields.tags, "travel");
    assert.equal(fields.content, BASE.content.replace("Book early", "Book very early").replace("100", "120"));
    assert.equal(mineLoses, false);
  });
  test("the same part: nothing is chosen until the person does", () => {
    const mine = but({ content: BASE.content.replace("100", "150") });
    const theirs = but({ content: BASE.content.replace("100", "120") });
    const c = clashOf(BASE, mine, theirs, names);
    assert.deepEqual(c.parts.map((p) => p.kind), ["both"]);
    assert.deepEqual(Object.values(firstChoices(c)), [undefined]);
    const their = resolveClash(c, allOf(c, "theirs"));
    assert.deepEqual([their.fields.content, their.mineLoses], [theirs.content, true]);
    const my = resolveClash(c, allOf(c, "mine"));
    assert.deepEqual([my.fields.content, my.mineLoses], [mine.content, false]);
  });
  test("the same change twice, and spacing in the tags, are no clash", () => {
    const same = but({ content: BASE.content.replace("100", "120"), tags: "travel,money" });
    assert.deepEqual(clashOf(BASE, same, but({ content: same.content }), names).parts, []);
  });
  test("moved pages, schedules and the handbook wording are parts too", () => {
    const c = clashOf(BASE, but({ space_id: 2, category_id: 4 }), but({ points: ["Book late"], applies_to: "Office", publish_at: "2027-01-05T09:00", cover: true }), names);
    assert.deepEqual(c.parts.map((p) => [p.key, p.kind]), [["place", "mine"], ["schedule", "theirs"], ["points", "theirs"], ["applies_to", "theirs"], ["cover", "theirs"]]);
    assert.equal(c.parts[0].mine, "Space 2, Category 4");
    const { fields } = resolveClash(c, firstChoices(c));
    assert.deepEqual([fields.space_id, fields.category_id, fields.publish_at, fields.applies_to], [2, 4, "2027-01-05T09:00", "Office"]);
  });
  test("the rich editor's own style is not a change", () => {
    const base = but({ content: "* one\n* two\n\nMiddle\n\nEnd\n" });
    const mine = but({ content: asEditorWrites(base.content).replace("End", "The end") });
    const theirs = but({ content: base.content.replace("two", "three") });
    const c = clashOf(base, mine, theirs, names, asEditorWrites);
    assert.deepEqual(c.parts.map((p) => p.kind), ["theirs", "mine"]);
    assert.equal(resolveClash(c, firstChoices(c)).fields.content, "- one\n- three\n\nMiddle\n\nThe end");
    assert.equal(resolveClash(c, allOf(c, "theirs")).fields.content, theirs.content, "all theirs is theirs as stored");
  });
  test("changes side by side, with nothing unchanged between them, are one question", () => {
    const c = clashOf(but({ content: "One.\n\nTwo." }), but({ content: "One!\n\nTwo." }), but({ content: "One.\n\nTwo!" }), names);
    assert.deepEqual(c.parts.map((p) => p.kind), ["both"]);
  });
  test("two texts too different to show in parts are chosen whole", () => {
    const long = (w: string) => Array.from({ length: 1600 }, (_, i) => `${w} ${i}`).join("\n\n");
    const c = clashOf(but({ content: long("a") }), but({ content: long("b") }), but({ content: long("c") }), names);
    assert.equal(c.text, null);
    assert.deepEqual(c.parts.map((p) => [p.key, p.kind]), [["content", "both"]]);
    assert.equal(resolveClash(c, { content: "theirs" }).fields.content, long("c"));
    assert.equal(resolveClash(c, { content: "mine" }).fields.content, long("b"));
  });
});
