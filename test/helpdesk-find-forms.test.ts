import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { askedFor, matchRequestTypes } from "../src/lib/helpdesk/find-forms";

// 1.29.7: one search that finds the request form too (lib/helpdesk/find-forms). Pure.

const forms = [
  { id: 1, title: "New laptop", description: "Order a machine for you or somebody who starts soon" },
  { id: 2, title: "Something is broken", description: "Laptop, phone, printer or an app that won't open" },
  { id: 3, title: "Time off", description: "Ask for days off" },
  { id: 4, title: "Password reset", description: "Locked out of an account" },
  { id: 5, title: "Purchase approval", description: "Anything over $500" },
];
const found = (q: string, own?: string[][]) => matchRequestTypes(forms, q, 5, own).map((t) => t.id);

describe("which forms a search finds", () => {
  test("the title first, then the description, as the words are typed", () => {
    assert.deepEqual(found("laptop"), [1, 2]);
    assert.deepEqual(found("lap"), [1, 2]);
    assert.deepEqual(found("pass res"), [4]);
    assert.deepEqual(found("l"), []);
    assert.deepEqual(found("zzz"), []);
    assert.equal(matchRequestTypes(forms, "laptop", 1).length, 1);
    assert.deepEqual(matchRequestTypes(forms, "laptop", 0), []);
  });

  test("everyday words: what means the same, after what was typed, and only as whole words", () => {
    assert.deepEqual(found("computer"), [1, 2]);
    assert.deepEqual(found("PTO"), [3]);
    assert.deepEqual(found("vacation"), [3]);
    assert.ok(!found("software").includes(5), "“app” means software; “approval” doesn't");
    assert.ok(found("software").includes(2));
  });

  test("small words are left out, and one telling word is enough when no form has them all", () => {
    assert.deepEqual(found("I need a laptop"), [1, 2]);
    assert.deepEqual(found("my laptop screen is cracked"), [1]);
    assert.deepEqual(found("please help"), [], "nothing but politeness finds nothing by chance");
    assert.deepEqual(matchRequestTypes([{ id: 1, title: "Laptop A", description: "" }, { id: 2, title: "Laptop B", description: "" }], "laptop zebra", 5), [], "nor does a word every form is called by");
  });

  test("the workspace's own words work only where they are handed in (never in the portal)", () => {
    assert.deepEqual(found("bat phone"), []);
    assert.deepEqual(found("bat phone", [["bat phone", "password reset"]]), [4]);
  });

  test("a phrase stays whole", () => {
    assert.deepEqual(askedFor("time off")[0].words, ["time", "off"]);
    assert.ok(askedFor("time off")[0].also.length > 0);
    assert.deepEqual(askedFor("the of"), [{ words: ["the"], also: [] }, { words: ["of"], also: [] }], "nothing but small words: they are looked for as they are");
  });
});
