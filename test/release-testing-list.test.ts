// RELEASE-TESTING.md says what checks each line; the release check believes it
// (test/release/answer.mjs). So what it says has to exist, and the answer has to
// be "not ready" whenever a line that should have been checked wasn't.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { lines, verdict } from "./release/answer.mjs";

const list = readFileSync("RELEASE-TESTING.md", "utf8");
const workflow = readFileSync(".github/workflows/release-check.yml", "utf8");
type Line = { id: string; what: string; by: string };
const all = lines(list) as Line[];
const jobNames = [...workflow.matchAll(/^ {4}name: (.+)$/gm)].map((m) => m[1]);
const froms = workflow.match(/from: \[(.+)\]/)![1].split(", ");
const names = jobNames.flatMap((n) => (n.includes("matrix.from") ? froms.map((f) => n.replace(/\$\{\{ matrix\.from \}\}/, f)) : [n]));

test("every line says what checks it, and every job it names exists", () => {
  assert.ok(all.length >= 79, `${all.length} lines`);
  assert.equal(new Set(all.map((l) => l.id)).size, all.length, "a number is used twice");
  for (const l of all) {
    const named = l.by.match(/^(?:Release check|After publishing): ([^.]+)/);
    assert.ok(named || /^(Every time|Partly\. |Not yet)/.test(l.by), `${l.id}: "${l.by}" is none of the forms the list explains`);
    if (named) assert.ok(names.some((n) => n.startsWith(named[1].trim())), `${l.id} names "${named[1]}", which is no job of release-check.yml: ${names.join(", ")}`);
  }
});

test("the counts at the top are right", () => {
  const n = (...begin: string[]) => all.filter((l) => begin.some((b) => l.by.startsWith(b))).length;
  const head = `${all.length} lines: ${n("Every time")} run every time, ${n("Release check", "After publishing")} in the release check, ${n("Partly")} partly or by hand, ${n("Not yet")} not yet.`;
  assert.ok(list.includes(head), `the list should start with: ${head}`);
});

test("a line is passed only by a job that ran and passed", () => {
  const job = (name: string, conclusion: string) => ({ name, conclusion });
  const candidate = (by: string, jobs: object[], everyTime = true) => verdict(by, { jobs, round: "candidate", everyTime });
  const both = [job("Fresh install (Intel)", "success"), job("Fresh install (ARM)", "success")];
  assert.equal(candidate("Release check: Fresh install", both), "ok");
  assert.equal(candidate("Release check: Fresh install", [both[0], job("Fresh install (ARM)", "failure")]), "failed");
  assert.equal(candidate("Release check: Fresh install", []), "failed", "a job that is gone");
  assert.equal(candidate("Release check: Fresh install", [job("Fresh install (Intel)", "skipped")]), "failed", "a job that was skipped");
  assert.equal(candidate("Release check: HTTPS and a domain", [job("check / HTTPS and a domain / tls-smoke", "success")]), "ok");
  assert.equal(candidate("Every time", [], false), "failed");
  assert.equal(candidate("Partly. By hand", both), "unchecked");
  assert.equal(candidate("After publishing: Fresh install", both), "after");
  const published = (by: string, jobs: object[]) => verdict(by, { jobs, round: "published", everyTime: true });
  assert.equal(published("After publishing: Fresh install", both), "ok");
  assert.equal(published("Release check: Fresh install", both), "before");
  assert.equal(published("After publishing: Our website", [job("Our website, docs and services", "skipped")]), "other");
});
