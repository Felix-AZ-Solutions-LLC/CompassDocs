// Finding people (1.29.12, lib/people-search): the rules the Directory page, its export, /api/directory and Ctrl K
// share. The same names are asked of the browser's search and of the SQL one, so they can't drift apart, and a
// viewer who may see less finds nobody by what is kept from them.
//
// The workspace setting directory_column_visibility is written under the advisory lock the other suites that touch
// it hold (728461), and restored.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/people-search.test.ts

import { call, fixtures, request } from "./support/route-harness";
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import type { PoolClient } from "pg";
import { digitsOf, findPeople, fold, FOLD_FROM, FOLD_TO, readPeopleQuery } from "../src/lib/people-search";

/* eslint-disable @typescript-eslint/no-require-imports */
const db = () => require("../src/lib/db") as typeof import("../src/lib/db");
const directory = () => require("../src/lib/directory") as typeof import("../src/lib/directory");
const list = () => require("../src/app/api/directory/route") as typeof import("../src/app/api/directory/route");
const typeahead = () => require("../src/app/api/directory/search/route") as typeof import("../src/app/api/directory/search/route");
const exporting = () => require("../src/app/api/directory/export/route") as typeof import("../src/app/api/directory/export/route");
/* eslint-enable @typescript-eslint/no-require-imports */

const person = (id: number, name: string, over: Record<string, unknown> = {}) => ({
  id, name, title: "", department: "", email: "", phone: "", mobile: "", office: "", custom: {} as Record<string, string>, links: {}, linked_by: {}, ...over,
});
const field = (key: string, over: Record<string, unknown> = {}) =>
  ({ key, label: key, kind: "text", multi: 0, builtin: 0, group_by: 0, options: [], value_format: "raw", display: "field", show_with: "", highlight: 0, inverse_label: "", show_in_card: 0, ...over }) as never;

describe("what is typed", () => {
  test("letters without their accents, words without what is between them", () => {
    assert.equal(fold("José Núñez-García"), "jose nunez garcia");
    assert.equal(fold("Straße, Łódź"), "strasse lodz");
    assert.equal(fold("O’Brien"), fold("OBrien"));
    assert.equal(fold("Jose\u0301"), "jose", "an accent stored apart from its letter");
    assert.equal(FOLD_FROM.length > FOLD_TO.length, true, "accents on their own are past the end: taken out");
    for (const [a, b] of [["É", "e"], ["ü", "u"], ["Ø", "o"], ["ž", "z"]]) assert.equal(FOLD_TO[FOLD_FROM.indexOf(a)], b);
  });

  test("a phone number is one when it is written like one", () => {
    assert.deepEqual(readPeopleQuery("(312) 555-0142").phone, ["3125550142", "125550142"]);
    assert.deepEqual(readPeopleQuery("0142").phone, ["0142"]);
    assert.deepEqual(readPeopleQuery("42").phone, []);
    assert.deepEqual(readPeopleQuery("smith 312").phone, []);
    assert.deepEqual(readPeopleQuery("  Smith,  John. ").words, ["smith", "john"]);
    assert.ok(readPeopleQuery("a ".repeat(5000)).words.length <= 8, "bounded");
    assert.equal(digitsOf("+1 (312) 555"), "1312555");
  });

  test("an extension is part of a number, and a long run of them is read at once", () => {
    for (const q of ["312 555 0142 ext. 7", "312-555-0142 ext 7", "312.555.0142x7", "312 555 0142 EXT.7"]) assert.equal(readPeopleQuery(q).phone[0], "31255501427", q);
    const t = performance.now();
    assert.deepEqual(readPeopleQuery(`ext${".ext".repeat(27)}!`).phone, []);
    assert.ok(performance.now() - t < 500, "doubled with every .ext before (CodeQL, exponential backtracking)");
  });
});

describe("who is found, in the browser", () => {
  const fields = [field("office", { builtin: 1, value_format: "label", options: [{ value: "CHI", label: "Chicago" }] }), field("pager", { display: "phone" })];
  const people = [
    person(1, "Aaron Adams", { links: { manager: [{ id: 2, name: "John Smith" }] } }),
    person(2, "John Smith", { department: "Tax", office: "CHI", phone: "+1 312 555 0142" }),
    person(3, "José Vega", { department: "Tax", mobile: "020 7946 0958" }),
    person(4, "Smitha Johnson", { department: "IT", custom: { pager: "x20-44" } }),
    person(5, "O'Brien, Mary-Ann", { email: "mary-ann@acme.test" }),
  ];
  const ids = (q: string, best = true) => findPeople(people, fields, q, best).map((p) => p.id);

  test("any word order, and the closest first", () => {
    assert.deepEqual(ids("Smith John"), [2, 4, 1], "the name, then a name with both inside, then who reports to them");
    assert.deepEqual(ids("smith, john")[0], 2);
    assert.deepEqual(ids("tax john"), [2]);
    assert.deepEqual(ids("smith john", false), [1, 2, 4], "without `best`, the order given");
  });
  test("accents, apostrophes and hyphens don't matter", () => {
    assert.deepEqual(ids("jose"), [3]);
    assert.deepEqual(ids("JOSÉ"), [3]);
    assert.deepEqual(ids("obrien"), [5]);
    assert.deepEqual(ids("mary ann o'brien"), [5]);
    assert.deepEqual(ids("mary-ann@acme.test"), [5]);
  });
  test("a number by its digits, with or without the country code", () => {
    assert.deepEqual(ids("555-0142"), [2]);
    assert.deepEqual(ids("(312) 5550142"), [2]);
    assert.deepEqual(ids("+44 20 7946 0958"), [3]);
    assert.deepEqual(ids("x2044"), [4], "a phone field an admin added");
    assert.deepEqual(ids("john 0142"), [2]);
    assert.deepEqual(ids("5550142020"), [], "never across two numbers");
  });
  test("a value by its label as well as its code; nothing typed finds everyone, only marks nobody", () => {
    assert.deepEqual(ids("chicago"), [2]);
    assert.deepEqual(ids("chi"), [2]);
    assert.equal(ids("").length, 5);
    assert.deepEqual(ids("--"), []);
  });
});

const STAMP = `pplq${Date.now()}`;
const COLUMNS_LOCK = 728461; // directory_column_visibility (test/helpdesk-contact-cards)
const fx = fixtures(STAMP);
const made: Record<string, number> = {};
let fieldId = 0;
let lock: PoolClient;
let saved: string | undefined;
let viewer = "";
let admin = "";

describe("who is found, on the server", () => {
  before(async () => {
    await db().getSetting("__schema_bootstrap__");
    lock = await db().pool().connect();
    await lock.query("SELECT pg_advisory_lock($1)", [COLUMNS_LOCK]);
    saved = await db().getSetting("directory_column_visibility");
    await db().setSetting("directory_column_visibility", JSON.stringify({ email: "admins", mobile: "admins" }));
    const f = await directory().createField({ label: `Home ${STAMP}`, key: `home_${STAMP}`.slice(0, 40), visibility: "admins" });
    fieldId = f.id;
    const add = async (tag: string, input: Parameters<ReturnType<typeof directory>["createPerson"]>[0]) => (made[tag] = (await directory().createPerson(input)).id);
    await add("john", { name: `John Smith${STAMP}`, department: `Tax${STAMP}`, phone: "+1 (312) 555-0142", mobile: "773 555 8899", email: `private.${STAMP}@example.test`, custom: { [f.key]: `Tucson${STAMP}` } });
    await add("jose", { name: `José Núñez${STAMP}`, title: "Straße lead" });
    await add("gone", { name: `Hidden Smith${STAMP}`, phone: "312 555 0142" });
    await directory().updatePerson(made.gone, { hidden: true });
    viewer = await fx.session(await fx.user("viewer", "viewer"));
    admin = await fx.session(await fx.user("admin", "admin"));
  });
  after(async () => {
    if (saved === undefined) await db().pool().query("DELETE FROM settings WHERE key = 'directory_column_visibility'");
    else await db().setSetting("directory_column_visibility", saved);
    await lock.query("SELECT pg_advisory_unlock($1)", [COLUMNS_LOCK]).catch(() => {});
    lock.release();
    await db().pool().query("DELETE FROM directory_people WHERE name LIKE '%' || $1 OR name LIKE 'Bulk ' || $1 || '%'", [STAMP]);
    if (fieldId) await directory().deleteField(fieldId);
    await fx.cleanup();
    await db().pool().end();
  });

  const ask = async (route: (r: any) => Promise<any>, who: string, q: string) => {
    const res = await call(route as never, request("GET", `/x?q=${encodeURIComponent(q)}`, who), {});
    assert.equal(res.status, 200, res.text);
    return (res.body.people as { id: number }[]).map((p) => p.id).filter((id) => Object.values(made).includes(id));
  };

  test("Ctrl K and the list find the same people", async () => {
    for (const [q, tag] of [
      [`smith${STAMP} john`, "john"],
      [`Smith${STAMP}, John`, "john"],
      [`tax${STAMP} jo`, "john"],
      [`jose nunez${STAMP}`, "jose"],
      [`JOSÉ NÚÑEZ${STAMP}`, "jose"],
      [`strasse jose nunez${STAMP}`, "jose"],
    ] as const) {
      assert.deepEqual(await ask(typeahead().GET, viewer, q), [made[tag]], `Ctrl K: ${q}`);
      assert.deepEqual(await ask(list().GET, viewer, q), [made[tag]], `the list: ${q}`);
    }
    for (const q of ["312-555-0142", "(312) 5550142", "13125550142"]) {
      assert.ok((await ask(typeahead().GET, viewer, q)).includes(made.john), q);
      assert.ok((await ask(list().GET, viewer, q)).includes(made.john), q);
    }
  });

  test("what is typed is only ever letters to look for", async () => {
    for (const q of ["%", "_", "' OR 1=1 --", "\\", "100%_", "\u0000"]) assert.deepEqual(await ask(typeahead().GET, viewer, `${q} ${STAMP}zz`), []);
    assert.deepEqual(await ask(typeahead().GET, viewer, `jo%n smith${STAMP}`), []);
  });

  test("hidden people are never found, by anyone", async () => {
    for (const who of [viewer, admin]) {
      assert.deepEqual(await ask(typeahead().GET, who, `hidden smith${STAMP}`), []);
      assert.ok(!(await ask(typeahead().GET, who, "3125550142")).includes(made.gone));
      assert.deepEqual(await ask(list().GET, who, `hidden smith${STAMP}`), []);
    }
  });

  test("a detail kept to administrators finds nobody for anyone else, and isn't in the answer", async () => {
    for (const q of [`private.${STAMP}@example.test`, "773 555 8899", `Tucson${STAMP}`]) {
      assert.ok(!(await ask(typeahead().GET, viewer, q)).length, `Ctrl K: ${q}`);
      assert.ok(!(await ask(list().GET, viewer, q)).length, `the list: ${q}`);
      assert.deepEqual(await ask(list().GET, admin, q), [made.john], `an administrator: ${q}`);
    }
    assert.deepEqual(await ask(typeahead().GET, admin, `private.${STAMP}@example.test`), [made.john]);
    const res = await call(typeahead().GET as never, request("GET", `/x?q=smith${STAMP}`, viewer), {});
    assert.equal(res.body.people[0].email, "");
    assert.ok(!res.text.includes("example.test"));
    // The export's own search.
    const csv = async (who: string, q: string) => (await call(exporting().POST as never, request("POST", "/x", who, { format: "csv", columns: ["name"], q }), {})).text;
    assert.ok(!(await csv(viewer, `Tucson${STAMP}`)).includes(STAMP));
    assert.ok((await csv(admin, `Tucson${STAMP}`)).includes(`John Smith${STAMP}`));
    assert.ok((await csv(viewer, `smith${STAMP} john`)).includes(`John Smith${STAMP}`));
  });

  test("an empty list exports nobody", async () => {
    const res = await call(exporting().POST as never, request("POST", "/x", viewer, { format: "csv", ids: [] }), {});
    assert.equal(res.status, 400);
  });

  test("quick on 5,000 people, in the browser and in SQL", async () => {
    await db().pool().query(
      `INSERT INTO directory_people (name, title, department, email, phone)
       SELECT 'Bulk ' || $1 || (CASE WHEN n % 5 = 0 THEN ' Zoë Müller ' ELSE ' Anna Miller ' END) || n, 'Associate', 'Audit', 'bulk' || n || '@example.test', '312 555 ' || lpad(n::text, 4, '0') FROM generate_series(1, 5000) n`,
      [STAMP]
    );
    let t = performance.now();
    assert.equal((await directory().searchPeopleTypeahead("muller zoe", 20)).length, 20);
    const sql = performance.now() - t;
    const everyone = await directory().listPeople({ photoUrls: true });
    const fields = await directory().listFields();
    t = performance.now();
    assert.equal(findPeople(everyone, fields, `muller zoe ${STAMP}`).length, 1000);
    const js = performance.now() - t;
    console.log(`# 5,000 people: SQL ${sql.toFixed(0)} ms, browser ${js.toFixed(0)} ms`);
    assert.ok(sql < 2000 && js < 2000, "generous: this machine is shared");
  });
});
