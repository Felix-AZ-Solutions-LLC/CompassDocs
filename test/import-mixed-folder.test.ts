// A folder as people have them, brought in (RELEASE-TESTING.md 7.6): pages in
// Markdown, web pages, a Word file, pictures, a zip in the zip, names with
// percent signs, brackets, umlauts and Japanese, what a Mac adds by itself,
// one damaged page and one damaged picture. Every file lands or is named as
// left out, and a bad one takes nothing else with it. The same for a
// Confluence export, and for a content import: what was exported comes back
// the same, two pages with one title included.
//
// How much an archive may hold is in sec-zip-limits, front matter in
// sec-import-front-matter, and a policy an import may not touch in ack-tokens.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/import-mixed-folder.test.ts

import "./support/ee-stub";
import { call, fixtures, request } from "./support/route-harness";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";

/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
const db = () => require("../src/lib/db") as typeof import("../src/lib/db");
const route = (p: string): any => require(`../src/app/api/${p}/route`);
/* eslint-enable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */

const STAMP = `mixed${Date.now()}`;
const fx = fixtures(STAMP);
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
let admin = "";

before(async () => {
  await db().getSetting("__schema_bootstrap__");
  admin = await fx.session(await fx.user("admin", "admin"));
});
after(async () => {
  const q = (sql: string) => db().pool().query(sql, [`${STAMP}%`]);
  await q("DELETE FROM documents WHERE space_id IN (SELECT id FROM spaces WHERE name LIKE $1)");
  await q("DELETE FROM spaces WHERE name LIKE $1");
  await fx.cleanup();
});

type Files = Record<string, string | Buffer>;

/** A zip of these files, with the ones in `damaged` unreadable inside an archive that still opens. */
async function zipOf(files: Files, damaged: string[] = []): Promise<Buffer> {
  const zip = new JSZip();
  // Something to compress, so there is something to break.
  for (const [name, body] of Object.entries(files)) zip.file(name, damaged.includes(name) ? "All of this is lost. ".repeat(50) : body);
  const out = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  for (const name of damaged) {
    const at = out.indexOf(Buffer.from(name)) + Buffer.byteLength(name); // the entry's own header comes before the directory's
    out.fill(0xff, at, at + 12);
  }
  return out;
}

async function send(path: string, file: Buffer, fields: Record<string, string> = {}) {
  const form = new FormData();
  form.append("file", new File([new Uint8Array(file)], "folder.zip", { type: "application/zip" }));
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  const r = await call(route(path).POST, request("POST", `/api/${path}`, admin, form));
  return { status: r.status, body: r.body };
}

interface Doc { id: number; title: string; content: string; status: string; parent_id: number | null; tags: string }
const docsOf = async (space: number) => (await db().pool().query("SELECT id, title, content, status, parent_id, tags FROM documents WHERE space_id = $1 AND deleted_at IS NULL ORDER BY id", [space])).rows as Doc[];
const filesOf = async (space: number) =>
  (await db().pool().query("SELECT a.id, a.document_id, a.filename, a.mime_type, a.size FROM attachments a JOIN documents d ON d.id = a.document_id WHERE d.space_id = $1 ORDER BY a.id", [space])).rows as { id: number; document_id: number; filename: string; mime_type: string; size: number }[];
/** The bytes a reader's browser gets for a picture in the page. */
async function picture(id: number): Promise<Buffer> {
  const { withRequest } = await import("./support/route-harness");
  const req = request("GET", `/api/attachments/${id}`, admin);
  const res: Response = await withRequest(req, () => route("attachments/[id]").GET(req, { params: Promise.resolve({ id: String(id) }) }));
  assert.equal(res.status, 200);
  return Buffer.from(await res.arrayBuffer());
}

const LONG = "A very long title ".repeat(14).trim();
const TABLE = "| Day | Who |\n| --- | --- |\n| Monday | Ana |";
const FOLDER: Files = {
  "Office/Welcome.md": `# Welcome to the office\n\n## Who is where\n\n${TABLE}\n\n![The door](pics/The%20door%20%281%29.png)\n![The same door](pics/The%20door%20(1).png)\n![Spaces](<pics/two words.png>)\n![Gone](pics/torn.png)\n![Not ours](https://example.test/a.png)\n\nSee [the old site](old%20site.html), [the plans](%C3%9Cbersicht%20%26%20Pl%C3%A4ne.md) and [the form](forms/Leave%20form.docx).\n`,
  "Office/Welcome/Your first day.md": "# Your first day\n\nBack to [Welcome](../Welcome.md).\n",
  "Office/Übersicht & Pläne.md": "# Übersicht & Pläne\n\nStraße, Öl, ß.\n",
  "Office/100% done.md": "No heading here. 50%25 of it.\n",
  "Office/日本語 メモ.md": "# 日本語 メモ\n\nこんにちは\n",
  "Office/long.md": `# ${LONG}\n\nText.\n`,
  "Office/empty.md": "",
  "Office/Torn page.md": "",
  "Office/pics/The door (1).png": PNG,
  "Office/pics/two words.png": PNG,
  "Office/pics/torn.png": PNG,
  "Office/pics/nobody shows this.png": PNG,
  "Office/forms/Leave form.docx": Buffer.from("PK\u0003\u0004 a Word file"),
  "Office/forms/Old rules.docx": Buffer.from("PK\u0003\u0004 another one"),
  "Office/old site.html": `<html><head><title>ignored when there is a heading</title><style>h1{}</style><script>alert(1)</script></head><body><h1>Old site</h1><p>Be <strong>kind</strong>. <a href="Welcome.md">Welcome</a></p><img alt="Door" src="pics/The%20door%20(1).png"></body></html>`,
  "Office/no heading.htm": "<html><head><title>Only a title</title></head><body><p>Text.</p></body></html>",
  "Office/torn site.html": "",
  "Office/more.zip": Buffer.from("PK\u0003\u0004"),
  "Office/read me.txt": "Please.",
  "Office/people.csv": "name\nAna\n",
  "__MACOSX/Office/._Welcome.md": Buffer.from([0, 5, 22, 7]),
  "Office/.DS_Store": Buffer.from([0, 0, 0, 1]),
};

test("a mixed folder: what is a page lands with its table, pictures and links; everything else is named", async () => {
  const zip = await zipOf(FOLDER, ["Office/Torn page.md", "Office/torn site.html", "Office/pics/torn.png"]);
  const seen = await send("admin/migrate", zip, { mode: "preview" });
  assert.equal(seen.status, 200, JSON.stringify(seen.body));
  assert.equal(seen.body.pageCount, 9);
  assert.equal((await db().pool().query("SELECT 1 FROM spaces WHERE name LIKE $1", [`${STAMP} Office%`])).rowCount, 0, "looking changes nothing");

  const done = await send("admin/migrate", zip, { mode: "commit", newSpaceName: `${STAMP} Office`, publish: "true" });
  assert.equal(done.status, 200, JSON.stringify(done.body));
  const docs = await docsOf(done.body.spaceId);
  assert.deepEqual(docs.map((d) => d.title).sort(), ["100% done", "Old site", "Only a title", "Welcome to the office", "Your first day", LONG.slice(0, 200), "empty", "Übersicht & Pläne", "日本語 メモ"].sort());
  assert.deepEqual([done.body.pagesCreated, done.body.skipped], [9, 0]);
  const at = (title: string) => docs.find((d) => d.title === title)!;
  const welcome = at("Welcome to the office");
  assert.equal(at("Your first day").parent_id, welcome.id, "a page in the folder of a page is under it");
  assert.equal(at("日本語 メモ").content, "こんにちは\n");
  assert.equal(at("100% done").content, "No heading here. 50%25 of it.\n");

  // 1.44.6: a web page is a page too, by the converter the Confluence import has.
  assert.match(at("Old site").content, new RegExp(`^Be \\*\\*kind\\*\\*\\. \\[Welcome\\]\\(/doc/${welcome.id}\\)\\s+!\\[Door\\]\\(/api/attachments/\\d+\\)\\n$`));
  assert.equal(at("Only a title").content, "Text.\n");
  assert.ok(welcome.content.includes(`[the old site](/doc/${at("Old site").id})`));

  const files = await filesOf(done.body.spaceId);
  const id = (name: string) => files.find((f) => f.filename === name)?.id;
  assert.ok(welcome.content.includes(TABLE), "the table is whole");
  assert.ok(!/^# /m.test(welcome.content) && /^## Who is where$/m.test(welcome.content), "the title is the title, the headings stay");
  for (const shown of [`![The door](/api/attachments/`, `![The same door](/api/attachments/`, `![Spaces](/api/attachments/${id("two words.png")})`, "![Not ours](https://example.test/a.png)", `[the plans](/doc/${at("Übersicht & Pläne").id})`, `[the form](/api/attachments/${id("Leave form.docx")})`]) {
    assert.ok(welcome.content.includes(shown), `${shown} is in:\n${welcome.content}`);
  }
  assert.ok(at("Your first day").content.includes(`[Welcome](/doc/${welcome.id})`));
  assert.deepEqual(await picture(id("two words.png")!), PNG);
  assert.match(files.find((f) => f.filename === "Leave form.docx")!.mime_type, /wordprocessingml/);

  // Every file of the folder is a page, in a page, or named; and nothing is said about what nobody put there.
  const said = (done.body.warnings as string[]).join("\n");
  const missing = Object.keys(FOLDER).filter((f) => !/__MACOSX|DS_Store|\.csv$/.test(f) && !said.includes(f) && !files.some((a) => f.endsWith(`/${a.filename}`)) && !/(Welcome|Your first day|Pläne|100% done|メモ|long|empty)\.md$|(old site|no heading)\.html?$/.test(f));
  assert.deepEqual(missing, [], said);
  for (const named of ["Torn page.md: this file is damaged", "pics/torn.png: this file could not be read", "nobody shows this.png", "Old rules.docx", "torn site.html: this file is damaged", "more.zip", "read me.txt", "1 Notion database CSV file"]) assert.ok(said.includes(named), `${named} is named in:\n${said}`);
  assert.ok(!/__MACOSX|DS_Store/.test(said));
  assert.match((seen.body.warnings as string[]).join("\n"), /Old rules\.docx/, "said before it is done, too");
});

test("in Notion's own export a web page is a file somebody attached, and stays one", async () => {
  const hex = "0123456789abcdef0123456789abcdef";
  const zip = await zipOf({ [`Notes ${hex}.md`]: "# Notes\n\n[mock-up](mock.html)\n", "mock.html": "<h1>Mock-up</h1>" });
  const done = await send("admin/migrate", zip, { mode: "commit", newSpaceName: `${STAMP} Notion` });
  assert.deepEqual([done.status, done.body.pagesCreated, done.body.attachmentsCreated], [200, 1, 1], JSON.stringify(done.body));
});

test("a Confluence export: the tree, a table, a picture and a link between pages; the file no page uses is named", async () => {
  const page = (title: string, body: string) => `<html><head><title>${STAMP} Wiki : ${title}</title></head><body><div id="main-content">${body}</div></body></html>`;
  const files: Files = {
    "index.html": `<html><body><div id="main-content"><ul><li><a href="Home_1.html">Home</a><ul><li><a href="50%25-rule_2.html">50% rule</a></li></ul></li></ul></div></body></html>`,
    "Home_1.html": page("Home", `<h2>Plan</h2><table><tr><th>Day</th><th>Who</th></tr><tr><td>Monday</td><td>Ana</td></tr></table><p><img alt="Map" src="attachments/1/Floor plan (2).png"><a href="Torn_3.html">torn</a> <a href="Rules_4.html">rules</a></p>`),
    "Rules_4.html": page("Rules", "<p>Be <strong>kind</strong>.</p>"),
    "Torn_3.html": "",
    "attachments/1/Floor plan (2).png": PNG,
    "attachments/1/Budget.xlsx": Buffer.from("PK\u0003\u0004"),
    "images/icons/home.gif": PNG,
    "styles/site.css": "a{}",
  };
  const done = await send("admin/migrate", await zipOf(files, ["Torn_3.html"]), { mode: "commit", newSpaceName: `${STAMP} Wiki` });
  assert.equal(done.status, 200, JSON.stringify(done.body));
  const docs = await docsOf(done.body.spaceId);
  assert.deepEqual(docs.map((d) => [d.title, d.status]), [["Home", "draft"], ["Rules", "draft"]]);
  const home = docs[0];
  const [map] = await filesOf(done.body.spaceId);
  assert.match(home.content, /^## Plan$/m);
  assert.match(home.content, /\| Day +\| Who \|\n\| -+ \| -+ \|\n\| Monday \| Ana \|/);
  assert.ok(home.content.includes(`![Map](/api/attachments/${map.id})`), home.content);
  assert.ok(home.content.includes(`[rules](/doc/${docs[1].id})`), home.content);
  assert.equal(docs[1].content, "Be **kind**.\n");
  const said = (done.body.warnings as string[]).join("\n");
  assert.match(said, /Torn_3\.html: /);
  assert.match(said, /^1 file was not brought in: attachments\/1\/Budget\.xlsx\.$/m);
});

test("something that is no folder of pages is refused whole, and leaves nothing behind", async () => {
  const before = (await db().pool().query("SELECT COUNT(*)::int AS n FROM spaces")).rows[0].n;
  for (const [what, file, says] of [
    ["not a zip", Buffer.from("just text"), /./],
    ["a zip cut short", (await zipOf(FOLDER)).subarray(0, 900), /./],
    ["only Word files", await zipOf({ "a.docx": "x", "b.docx": "y" }), /Notion or Confluence/],
  ] as const) {
    const r = await send("admin/migrate", file, { mode: "commit", newSpaceName: `${STAMP} No` });
    assert.equal(r.status, 400, what);
    assert.match(r.body.error, says, what);
    const i = await send("import", file);
    assert.ok(i.status === 400 || i.body.created === 0, `${what}: ${JSON.stringify(i.body)}`);
  }
  assert.equal((await db().pool().query("SELECT COUNT(*)::int AS n FROM spaces")).rows[0].n, before);
});

test("exported and brought back: every page the same, two with one title included, and a second time changes nothing and adds none", async () => {
  const space = (await db().createSpace({ slug: `${STAMP}-trip`, name: `${STAMP} Trip`, description: "" })).id;
  const body = `## Plan\n\n${TABLE}\n\n---\n\nEnds with a rule and "quotes": {yes}.\n`;
  const make = (title: string, content: string, status: "draft" | "published", tags: string[] = []) =>
    db().createDocument({ space_id: space, title, type: "sop", status, content, summary: "In short: a 'summary'", tags, author: "Ana" });
  await make("Meeting notes", "Monday's.\n", "published", ["week one"]);
  await make("Meeting notes", "Tuesday's.\n", "draft");
  await make(`${STAMP}: 100% "odd" # title`, body, "published", ["a", "b"]);
  await make("日本語 メモ", "---\nA page that opens with a rule.\n", "published");
  const facts = async () => (await docsOf((await db().getSpaceBySlug(`${STAMP}-trip`))!.id)).map((d) => [d.title, d.content.trim(), d.status, d.tags]).sort();
  const were = await facts();

  const { buildExportZip } = await import("../src/lib/transfer");
  const whole = await JSZip.loadAsync(await buildExportZip());
  const mine: Files = { "manifest.json": await whole.file("manifest.json")!.async("string"), "notes.txt": "not a page", "__MACOSX/documents/._x.md": "junk" };
  for (const f of Object.values(whole.files)) if (f.name.startsWith(`documents/${STAMP}-trip/`) && !f.dir) mine[f.name] = await f.async("string");
  assert.equal(Object.keys(mine).length, 4 + 3);

  await db().pool().query("DELETE FROM documents WHERE space_id = $1", [space]);
  await db().pool().query("DELETE FROM spaces WHERE id = $1", [space]);
  const back = await send("import", await zipOf(mine));
  assert.deepEqual([back.body.created, back.body.updated, back.body.spacesCreated, back.body.skipped], [4, 0, 1, 1], JSON.stringify(back.body));
  assert.deepEqual(back.body.errors, ["1 file was not brought in: notes.txt."]);
  assert.deepEqual(await facts(), were);
  assert.equal((await db().getSpaceBySlug(`${STAMP}-trip`))!.name, `${STAMP} Trip`);

  const again = await send("import", await zipOf(mine, []));
  assert.deepEqual([again.body.created, again.body.updated], [0, 4], JSON.stringify(again.body));
  assert.deepEqual(await facts(), were);
});

test("one damaged page in a content import is named, and the ones after it still come", async () => {
  const fm = (title: string) => `---\ntitle: ${title}\nspace: ${STAMP}-torn\nspace_name: ${STAMP} Torn\n---\nText of ${title}.\n`;
  const r = await send("import", await zipOf({ "a.md": fm("First"), "b.md": fm("Lost"), "c.md": fm("Last"), "d.md": "No title at all." }, ["b.md"]));
  assert.deepEqual([r.status, r.body.created, r.body.skipped], [200, 2, 2], JSON.stringify(r.body));
  assert.ok(r.body.errors[0].startsWith("b.md: ") && r.body.errors[1] === "d.md: missing title", r.body.errors.join("\n"));
});
