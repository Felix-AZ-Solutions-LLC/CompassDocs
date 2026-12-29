// Front matter is YAML and nothing else (security review, input F1).
//
// gray-matter picks its parser from the word after the opening `---`, and
// its default `javascript` engine evaluates the block. lib/transfer parses
// every imported file through parseFrontMatter, which refuses any language
// but YAML before a parser sees the text, and the export hands gray-matter
// the document's text as an object so a document that itself opens with
// `---js` is never parsed on the way out.
//
// The hostile blocks only set a marker on globalThis; nothing else runs.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/sec-import-front-matter.test.ts

import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { pool, getSpaceBySlug } from "../src/lib/db";
import { parseFrontMatter, importFromZip, buildExportZip } from "../src/lib/transfer";
import { fixtureQuery } from "./support/retry";

const STAMP = `secfm${Date.now()}`;
const MARK = `__${STAMP}`;
const marked = () => (globalThis as Record<string, unknown>)[MARK];

/** A block that, evaluated, sets the marker and yields a title. */
const hostile = (lang: string) => `---${lang}\n(globalThis[${JSON.stringify(MARK)}] = 1, { title: "Ran ${STAMP}" })\n---\nBody\n`;

describe("front matter is YAML only", () => {
  after(async () => {
    const sp = await getSpaceBySlug(STAMP);
    if (sp) {
      await fixtureQuery(`DELETE FROM documents WHERE space_id = $1`, [sp.id]);
      await fixtureQuery(`DELETE FROM spaces WHERE id = $1`, [sp.id]);
    }
    await pool().end();
  });

  test("an executable or foreign front-matter language throws and nothing runs", () => {
    for (const lang of ["js", "javascript", "JS", "JavaScript", " js", "js ", "coffee", "coffeescript", "cson", "json", "toml", "constructor", "__proto__"]) {
      assert.throws(() => parseFrontMatter(hostile(lang)), /front matter must be YAML/, `---${lang}`);
      assert.throws(() => parseFrontMatter("﻿" + hostile(lang)), /front matter must be YAML/, `BOM then ---${lang}`);
      assert.throws(() => parseFrontMatter(hostile(lang).replace(/\n/g, "\r\n")), /front matter must be YAML/, `CRLF ---${lang}`);
    }
    assert.throws(() => parseFrontMatter("---js"), /front matter must be YAML/, "no newline at all");
    assert.equal(marked(), undefined, "no block was evaluated");
  });

  test("YAML parses on the safe schema: a tag that would construct a function is an error", () => {
    assert.throws(() => parseFrontMatter(`---\ntitle: !!js/function "function () { globalThis[${JSON.stringify(MARK)}] = 1 }"\n---\nBody\n`));
    assert.throws(() => parseFrontMatter(`---\ntitle: !!js/regexp /a/\n---\nBody\n`));
    assert.equal(marked(), undefined);
  });

  test("plain ---, ---yaml and ---yml parse as before; no front matter is no data", () => {
    for (const open of ["---", "---yaml", "---yml", "---YAML", "--- yaml"]) {
      const p = parseFrontMatter(`${open}\ntitle: Hello\ntags: [a, b]\n---\nBody text\n`);
      assert.equal(p.data.title, "Hello", open);
      assert.deepEqual(p.data.tags, ["a", "b"], open);
      assert.equal(p.content, "Body text\n", open);
    }
    assert.deepEqual(parseFrontMatter("Just text\n"), { data: {}, content: "Just text\n" });
    assert.deepEqual(parseFrontMatter(""), { data: {}, content: "" });
    // A rule of four dashes is not a front-matter fence.
    assert.equal(parseFrontMatter("----js\ntext\n").content, "----js\ntext\n");
    // A scalar block carries no fields.
    assert.deepEqual(parseFrontMatter("---\njust words\n---\nBody\n").data, {});
  });

  test("import: the ---js file is skipped with a plain error; ---yaml and --- still import", async () => {
    const zip = new JSZip();
    zip.file(`documents/${STAMP}/evil.md`, hostile("js"));
    zip.file(`documents/${STAMP}/evil2.md`, hostile("javascript"));
    zip.file(`documents/${STAMP}/yaml.md`, `---yaml\ntitle: Yaml ${STAMP}\n---\nFrom a yaml block\n`);
    zip.file(`documents/${STAMP}/plain.md`, `---\ntitle: Plain ${STAMP}\n---\nFrom a plain block\n`);
    const res = await importFromZip(await zip.generateAsync({ type: "nodebuffer" }), { id: null, name: "Sec Test" });

    assert.equal(marked(), undefined, "nothing in the zip was evaluated");
    assert.equal(res.created, 2);
    assert.equal(res.skipped, 2);
    assert.deepEqual(
      res.errors.sort(),
      [
        `documents/${STAMP}/evil.md: front matter must be YAML ("---js" is not imported)`,
        `documents/${STAMP}/evil2.md: front matter must be YAML ("---javascript" is not imported)`,
      ]
    );
    const sp = await getSpaceBySlug(STAMP);
    assert.ok(sp, "the space the two good files name");
    const docs = await pool().query<{ title: string; content: string }>(`SELECT title, content FROM documents WHERE space_id = $1 ORDER BY title`, [sp!.id]);
    assert.deepEqual(
      docs.rows.map((r) => [r.title, r.content.trim()]),
      [
        [`Plain ${STAMP}`, "From a plain block"],
        [`Yaml ${STAMP}`, "From a yaml block"],
      ]
    );
  });

  test("export: a document whose own text opens with ---js is written out, not evaluated", async () => {
    const sp = await getSpaceBySlug(STAMP);
    assert.ok(sp);
    const content = `---js\n(globalThis[${JSON.stringify(MARK)}] = 1, { title: "Hijacked" })\n---\nAfter the block\n`;
    const ruled = `---\nA document that opens with a rule\n`;
    await fixtureQuery(
      `INSERT INTO documents (space_id, title, slug, type, status, content, summary, author)
       VALUES ($1, $2, $3, 'knowledge', 'draft', $4, '', 'Sec Test'), ($1, $5, $6, 'knowledge', 'draft', $7, '', 'Sec Test')`,
      [sp!.id, `Opens ${STAMP}`, `opens-${STAMP}`, content, `Ruled ${STAMP}`, `ruled-${STAMP}`, ruled]
    );
    const zip = await JSZip.loadAsync(await buildExportZip());
    assert.equal(marked(), undefined, "the export evaluated nothing");

    const out = await zip.file(`documents/${STAMP}/opens-${STAMP}.md`)!.async("string");
    const back = parseFrontMatter(out);
    assert.equal(back.data.title, `Opens ${STAMP}`, "the metadata is the document's, not the block's");
    assert.equal(back.content, content, "the text round-trips whole");

    const out2 = parseFrontMatter(await zip.file(`documents/${STAMP}/ruled-${STAMP}.md`)!.async("string"));
    assert.equal(out2.data.title, `Ruled ${STAMP}`);
    assert.equal(out2.content, ruled);
    assert.equal(marked(), undefined);
  });
});
