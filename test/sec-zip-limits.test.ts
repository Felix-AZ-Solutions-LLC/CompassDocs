// Uploaded zips are opened with limits (security review, input F10).
//
// The content import and the Notion/Confluence migration opened whatever
// archive they were given: any number of entries, and entries read whole
// into memory however far they inflate. lib/zip-limits loadZipCapped
// refuses an archive over its entry count or inflated size, and reads each
// entry through a counter that stops at the size the entry declares. The
// import also takes only scalars from front matter, so a few lines of YAML
// aliases cannot be flattened into a gigabyte title.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/sec-zip-limits.test.ts

import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import JSZip from "jszip";
import { pool, getSpaceBySlug } from "../src/lib/db";
import { CONTENT_ZIP_LIMITS, MIGRATION_ZIP_LIMITS, ZipLimitError, loadZipCapped, type ZipLimits } from "../src/lib/zip-limits";
import { importFromZip } from "../src/lib/transfer";
import { parseExport } from "../src/lib/importers";
import { fixtureQuery } from "./support/retry";

const STAMP = `seczip${Date.now()}`;
const MB = 1024 * 1024;
const SMALL: ZipLimits = { entries: 3, inflatedBytes: 2 * MB, entryBytes: MB };

const zipOf = async (files: Record<string, string | Buffer>) => {
  const zip = new JSZip();
  for (const [name, data] of Object.entries(files)) zip.file(name, data);
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
};

/** Rewrite every "uncompressed size" field (local headers and the central directory) to `size`. */
function lieAboutSize(zip: Buffer, size: number): Buffer {
  const out = Buffer.from(zip);
  for (let i = 0; i + 30 <= out.length; i++) {
    const sig = out.readUInt32LE(i);
    if (sig === 0x04034b50) out.writeUInt32LE(size, i + 22);
    else if (sig === 0x02014b50) out.writeUInt32LE(size, i + 24);
  }
  return out;
}

describe("zip limits", () => {
  after(async () => {
    const sp = await getSpaceBySlug(STAMP);
    if (sp) {
      await fixtureQuery(`DELETE FROM documents WHERE space_id = $1`, [sp.id]);
      await fixtureQuery(`DELETE FROM spaces WHERE id = $1`, [sp.id]);
    }
    await pool().end();
  });

  test("the limits each importer opens its upload with", () => {
    assert.deepEqual(CONTENT_ZIP_LIMITS, { entries: 20_000, inflatedBytes: 512 * MB, entryBytes: 32 * MB });
    assert.deepEqual(MIGRATION_ZIP_LIMITS, { entries: 50_000, inflatedBytes: 1024 * MB, entryBytes: 256 * MB });
  });

  test("an archive within the limits reads as before", async () => {
    const zip = await loadZipCapped(await zipOf({ "a.md": "héllo ✓", "dir/b.bin": Buffer.from([0, 1, 2, 255]) }), SMALL);
    assert.equal(await zip.file("a.md")!.async("string"), "héllo ✓");
    assert.deepEqual([...(await zip.file("dir/b.bin")!.async("uint8array"))], [0, 1, 2, 255]);
    assert.deepEqual([...(await zip.file("dir/b.bin")!.async("nodebuffer"))], [0, 1, 2, 255]);
  });

  test("too many entries are refused before anything is read", async () => {
    const files: Record<string, string> = {};
    for (let i = 0; i < 4; i++) files[`f${i}.md`] = "x";
    await assert.rejects(loadZipCapped(await zipOf(files), SMALL), (e: Error) => e instanceof ZipLimitError && /holds 4 files; the most an import reads is 3/.test(e.message));
  });

  test("an entry, or the archive, that inflates past its limit is refused by what it declares", async () => {
    // 1.5 MB of zeros is about 1.5 KB compressed.
    const big = await zipOf({ "big.md": Buffer.alloc(1.5 * MB) });
    assert.ok(big.length < 10_000);
    await assert.rejects(loadZipCapped(big, SMALL), (e: Error) => e instanceof ZipLimitError && /"big\.md" unpacks to 2 MB; the most one file may be is 1 MB/.test(e.message));
    const many = await zipOf({ "a.md": Buffer.alloc(0.9 * MB), "b.md": Buffer.alloc(0.9 * MB), "c.md": Buffer.alloc(0.9 * MB) });
    await assert.rejects(loadZipCapped(many, SMALL), (e: Error) => e instanceof ZipLimitError && /unpacks to more than 2 MB/.test(e.message));
  });

  test("an entry that inflates past the size it declares is cut off there", async () => {
    const honest = await zipOf({ "bomb.md": Buffer.alloc(24 * MB, 0x61) });
    const lying = lieAboutSize(honest, 1000);
    const zip = await loadZipCapped(lying, SMALL); // it declares 1,000 bytes: within every limit
    // The read stops at the first chunk past 1,000 bytes: the rest is never collected, and the inflater is paused.
    await assert.rejects(zip.file("bomb.md")!.async("string"), (e: Error) => e instanceof ZipLimitError && /larger than the archive says it is/.test(e.message));
    await assert.rejects(zip.file("bomb.md")!.async("uint8array"), ZipLimitError);
    // The honest archive is refused by its declared size instead.
    await assert.rejects(loadZipCapped(honest, SMALL), ZipLimitError);
  });

  test("the content import refuses an over-large entry with a plain message", async () => {
    const zip = await zipOf({ [`documents/${STAMP}/huge.md`]: "---\ntitle: Huge\n---\n" + "a".repeat(33 * MB) });
    assert.ok(zip.length < MB, "about 33 KB uploaded");
    await assert.rejects(importFromZip(zip, { id: null, name: "Sec Test" }), (e: Error) => e instanceof ZipLimitError && /unpacks to 33 MB; the most one file may be is 32 MB/.test(e.message));
    assert.equal(await getSpaceBySlug(STAMP), undefined, "nothing was imported");
  });

  test("the migration opens its upload with limits too", async () => {
    const files: Record<string, string> = {};
    for (let i = 0; i < 50_001; i++) files[`p${i}.md`] = "";
    await assert.rejects(parseExport(await zipOf(files)), (e: Error) => e instanceof ZipLimitError && /50,001 files/.test(e.message));
  });

  test("no importer opens a zip without them", () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.tsx?$/.test(name) && !p.endsWith(join("lib", "zip-limits.ts")) && /\.loadAsync\(/.test(readFileSync(p, "utf8"))) offenders.push(p);
      }
    };
    walk(join(__dirname, "..", "src"));
    assert.deepEqual(offenders, []);
  });

  test("front matter built from YAML aliases is not flattened into a title", async () => {
    let yaml = "---\na0: &a0 [x, x]\n";
    for (let i = 1; i <= 40; i++) yaml += `a${i}: &a${i} [*a${i - 1}, *a${i - 1}]\n`;
    yaml += `title: *a40\nspace: *a40\nsummary: *a40\nauthor: *a40\ntags: *a40\n---\nbody\n`;
    const ok = `---\ntitle: Fine ${STAMP}\ntags: [one, 2, [nested]]\nsummary: 2026\n---\nbody\n`;
    const zip = await zipOf({ [`documents/${STAMP}/bomb.md`]: yaml, [`documents/${STAMP}/ok.md`]: ok });
    const t = performance.now();
    const res = await importFromZip(zip, { id: null, name: "Sec Test" });
    assert.ok(performance.now() - t < 5000, "no exponential flattening");
    assert.equal(res.created, 1);
    assert.deepEqual(res.errors, [`documents/${STAMP}/bomb.md: missing title`]);
    const sp = await getSpaceBySlug(STAMP);
    const doc = (await pool().query<{ title: string; tags: string; summary: string }>(`SELECT title, tags, summary FROM documents WHERE space_id = $1`, [sp!.id])).rows[0];
    assert.equal(doc.title, `Fine ${STAMP}`);
    assert.equal(doc.tags, "one,2");
    assert.equal(doc.summary, "2026");
  });
});
