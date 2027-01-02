// Ctrl K: groups that only match loosely come after the real matches (1.29.2).

import assert from "node:assert/strict";
import { test } from "node:test";
import { bestScore, fuzzy } from "../src/lib/palette-score";
import { looseLast } from "../src/lib/palette-types";

const group = (kind: string, q: string, ...labels: string[]) => ({ kind, items: labels.map((l) => ({ score: fuzzy(q, l)?.score ?? 0 })) });
const order = (g: { kind: string }[]) => g.map((x) => x.kind).join(" ");

test("a setting named by the query comes before letters scattered through other names", () => {
  const groups = [group("command", "sing", "Keyboard shortcuts"), group("nav", "sing", "Settings", "Training"), { kind: "doc", items: [{}] }, group("setting", "sing", "Single sign-on")];
  assert.equal(order(looseLast(groups, "sing")), "doc setting command nav");
});

test("real matches keep the usual order, and so does the empty box", () => {
  const groups = [group("command", "new", "New document"), group("nav", "new", "Newsletters"), group("setting", "new", "Newsletter")];
  assert.equal(order(looseLast(groups, "new")), "command nav setting");
  const loose = [group("command", "sing", "Keyboard shortcuts"), group("setting", "sing", "Single sign-on")];
  assert.equal(order(looseLast(loose, " ")), "command setting");
});

test("what was typed is found, and what only has its letters somewhere is not", () => {
  const finds = (q: string, label: string) => fuzzy(q, label) !== null;
  for (const [q, label] of [
    ["doc", "New document"],
    ["document new", "New document"],
    ["setings", "Settings"],
    ["analitycs", "Analytics"],
    ["hepl", "Get help"],
    ["signin", "Sign-in page"],
    ["nd", "New document"],
    ["board", "Dashboard"],
  ]) assert.ok(finds(q, label), `${q}: ${label}`);
  for (const [q, label] of [
    ["sing", "Keyboard shortcuts in settings"],
    ["sing", "Status: managing"],
    ["print", "Approvals in this team"],
    ["desk", "Description"],
    ["team", "New template"],
    ["at", "Status"],
    ["new people", "New document"],
  ]) assert.ok(!finds(q, label), `${q}: ${label}`);
  assert.deepEqual(fuzzy("document new", "New document")!.ranges, [[0, 3], [4, 12]]);
  assert.deepEqual(fuzzy("wifi", "Office Wi-Fi")!.ranges, [[7, 9], [10, 12]]);
  // Keywords nobody sees count from the start of a word.
  const withKeywords = (q: string) => bestScore(q, [{ text: "Desk", weight: 1, primary: true }, { text: "support tickets", weight: 0.55 }]);
  assert.ok(withKeywords("tick"));
  assert.equal(withKeywords("port"), null);
});
