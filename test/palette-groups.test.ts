// Ctrl K: groups that only match loosely come after the real matches (1.29.2).

import assert from "node:assert/strict";
import { test } from "node:test";
import { fuzzy } from "../src/lib/palette-score";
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
