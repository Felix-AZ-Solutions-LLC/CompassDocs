// The Directory's filters (1.29.12, lib/directory-filters): several at once, in the address, and old links.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/directory-filters.test.ts

import { test } from "node:test";
import assert from "node:assert/strict";
import { applyFilters, emailsOf, filterChoices, filterCount, filterFields, filterParam, knownFilters, oldFilter, withFilter, type DirectoryFilters } from "../src/lib/directory-filters";
import type { FieldLike, PersonLike } from "../src/lib/directory-display";

const field = (key: string, extra: Partial<FieldLike> = {}) =>
  ({ key, label: key[0].toUpperCase() + key.slice(1), kind: "text", builtin: key === "office" || key === "department" ? 1 : 0, options: [], multi: 0, value_format: "label", display: "field", group_by: 1, ...extra }) as unknown as FieldLike;
const FIELDS = [
  field("department"),
  field("office", { options: [{ value: "CHI", label: "Chicago", matches: ["Chi-1"] }, { value: "PHX", label: "Phoenix", matches: [] }] as never }),
  field("teams", { multi: 1 }),
  field("manager", { kind: "people" as never }),
];
const person = (name: string, department: string, office: string, teams = "") =>
  ({ id: name.length, name, title: "", department, email: "", phone: "", mobile: "", office, custom: { teams }, links: {}, linked_by: {} }) as unknown as PersonLike;
const PEOPLE = [person("Ann", "Tax", "CHI", "Red; Blue"), person("Ben", "Tax", "PHX", "Red"), person("Cy", "Audit", "Chi-1"), person("Dee", "", "")];
const names = (p: PersonLike[]) => p.map((x) => x.name).join(" ");
const p = filterParam();

test("two fields narrow, two values of one widen", () => {
  assert.equal(names(applyFilters(PEOPLE, { department: ["Tax"], office: ["CHI"] }, FIELDS)), "Ann");
  assert.equal(names(applyFilters(PEOPLE, { office: ["CHI", "PHX"] }, FIELDS)), "Ann Ben Cy");
  assert.equal(names(applyFilters(PEOPLE, { teams: ["blue"] }, FIELDS)), "Ann");
  assert.equal(names(applyFilters(PEOPLE, {}, FIELDS)), "Ann Ben Cy Dee");
});

test("the address: there and back, whatever a value holds, and never a broken page", () => {
  const cases: DirectoryFilters[] = [{ office: ["CHI", "PHX"], department: ["Tax"] }, { department: ["R*D", "*", "a.b", "50% & more", "**x"] }, {}];
  for (const f of cases) {
    const url = new URLSearchParams();
    const raw = p.write(f);
    if (raw !== null) url.set("f", raw);
    assert.deepEqual(p.read(new URLSearchParams(url.toString()).get("f")), f);
  }
  assert.equal(p.write({}), null);
  for (const bad of ["", "*", "***", "office", ".x", "of fice.x", "__proto__.x", "x".repeat(5000)]) assert.deepEqual(p.read(bad), {}, bad.slice(0, 20));
  assert.equal(filterCount(p.read(Array.from({ length: 90 }, (_, i) => `office.v${i}`).join("*"))), 40);
});

test("a value nobody has, or a field the viewer doesn't get, filters nothing", () => {
  assert.deepEqual(knownFilters({ office: ["CHI", "LON"], salary: ["9"], manager: ["Ann"] }, PEOPLE, FIELDS), { office: ["CHI"] });
  assert.equal(names(applyFilters(PEOPLE, { salary: ["9"] }, FIELDS)), "Ann Ben Cy Dee", "no hint that such a field exists");
  assert.deepEqual(filterFields(FIELDS).map((f) => f.key), ["department", "office", "teams"]);
});

test("the choices count what each would show with the others as they are", () => {
  const c = filterChoices(PEOPLE, { department: ["Tax"] }, FIELDS);
  const of = (k: string) => c.find((x) => x.field.key === k)!.choices.map((x) => `${x.label}:${x.count}${x.on ? "*" : ""}`);
  assert.deepEqual(of("office"), ["Chicago:1", "Phoenix:1"]);
  assert.deepEqual(of("department"), ["Audit:1", "Tax:2*"], "its own filter doesn't hide its other values");
  const none = filterChoices([], { office: ["CHI"] }, FIELDS);
  assert.deepEqual(none[0].choices, [{ value: "CHI", label: "Chicago", count: 0, on: true }], "can still be taken off");
});

test("on and off, and the one filter old links had", () => {
  const f = withFilter({}, "office", "CHI", true);
  assert.deepEqual(withFilter(f, "office", "chi", true), { office: ["chi"] });
  assert.deepEqual(withFilter(f, "office", "CHI", false), {});
  assert.deepEqual(oldFilter("office", "CHI"), f);
  assert.deepEqual(oldFilter("office", ""), {});
});

test("emails: once each, and how many have none", () => {
  assert.deepEqual(emailsOf([{ email: "a@x.test" }, { email: "" }, { email: "A@x.test" }, { email: " b@x.test " }]), { emails: ["a@x.test", "b@x.test"], without: 1 });
});
