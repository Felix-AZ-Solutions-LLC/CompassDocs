// Tags as they are typed (1.29.4, lib/tag-suggest).
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/tag-suggest.test.ts

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { newTags, placeTag, suggestTags, tagAt } from "../src/lib/tag-suggest";

const KNOWN = [
  { tag: "deploy", count: 9 },
  { tag: "Security", count: 7 },
  { tag: "ci-cd", count: 5 },
  { tag: "deployment", count: 2 },
  { tag: "policy", count: 2 },
];
const names = (value: string, caret = value.length) => suggestTags(KNOWN, value, caret).map((t) => t.tag);

describe("tag suggestions", () => {
  test("the tag under the caret", () => {
    assert.deepEqual(tagAt("one, two, three", 7), { text: "two", from: 4, to: 8 });
    assert.equal(tagAt("", 0).text, "");
  });
  test("nothing typed: the most used, without the ones that are in", () => {
    assert.deepEqual(names(""), ["deploy", "Security", "ci-cd", "deployment", "policy"]);
    assert.deepEqual(names("deploy, ").slice(0, 2), ["Security", "ci-cd"]);
  });
  test("what is typed, however it is written", () => {
    assert.deepEqual(names("dep"), ["deploy", "deployment"]);
    assert.equal(names("deploys")[0], "deploy", "a plural finds the one in use");
    assert.equal(names("cicd")[0], "ci-cd");
    assert.equal(names("policies")[0], "policy");
    assert.equal(names("SEC")[0], "Security");
    assert.deepEqual(names("zebra"), []);
  });
  test("a chosen tag takes the place of what was typed, anywhere in the field", () => {
    assert.deepEqual(placeTag("one, dep", 8, "deploy"), { value: "one, deploy, ", caret: 13 });
    assert.equal(placeTag("dep, two", 3, "deploy").value, "deploy, two");
  });
  test("a new tag says so, once, and only a new one", () => {
    assert.deepEqual(newTags(KNOWN, "DEPLOY, deploys, deploys, security"), ["deploys"]);
  });
});
