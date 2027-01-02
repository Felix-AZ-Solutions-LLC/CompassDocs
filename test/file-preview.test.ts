// Opening a file in a new tab (1.29.8, lib/file-preview): what a preview shows is read from the bytes, nothing a
// stranger sends is ever a page of ours, the plain address stays a download, and next.config.js says the same policies.
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/file-preview.test.ts

import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileLinkProps, opensInTab, previewHref } from "../src/lib/file-preview-shared";
import { PREVIEW_MEDIA_CSP, PREVIEW_PAGE_CSP, PREVIEW_PDF_CSP, TEXT_BYTES, previewAsked, servePreview, sniffPreview } from "../src/lib/file-preview";
import { saveUpload } from "../src/lib/uploads";

const dir = mkdtempSync(join(tmpdir(), "cd-preview-"));
process.env.COMPASSDOCS_UPLOAD_DIR = dir;
after(() => rmSync(dir, { recursive: true, force: true }));

const PDF = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF");
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40)]);
const ftyp = (brand: string) => Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from(`ftyp${brand}`), Buffer.alloc(16)]);

test("which names open in a tab", () => {
  for (const n of ["a.pdf", "A.PDF", "x.png", "log.txt", "x.log", "rows.csv", "fix.ps1", "voice.mp3", "clip.mp4", "Dockerfile"]) assert.equal(opensInTab(n), true, n);
  for (const n of ["a.docx", "a.xlsx", "a.zip", "a.html", "a.htm", "a.svg", "a.xml", "a.drawio", "a.exe", "mail.eml", "mail.msg", "noext", "a.constructor"]) assert.equal(opensInTab(n), false, n);
  assert.equal(previewHref("/api/attachments/3?share=t"), "/api/attachments/3?share=t&preview=1");
  assert.deepEqual(fileLinkProps("/f/1", "a.pdf"), { href: "/f/1?preview=1", target: "_blank", rel: "noopener noreferrer" });
  assert.deepEqual(fileLinkProps("/f/1", "a.docx"), { href: "/f/1", download: "a.docx" });
});

test("the bytes decide what a file is", () => {
  const kind = (b: Buffer | string) => sniffPreview(Buffer.from(b as Buffer)).kind;
  assert.equal(kind(PDF), "pdf");
  assert.equal(kind(PNG), "image");
  assert.deepEqual(sniffPreview(ftyp("isom")), { kind: "video", mime: "video/mp4" });
  assert.deepEqual(sniffPreview(ftyp("M4A ")), { kind: "audio", mime: "audio/mp4" });
  assert.equal(kind(ftyp("heic")), "none");
  assert.equal(kind("ID3\u0003rest"), "audio");
  assert.equal(kind("a,b\n1,2\n"), "text");
  assert.equal(kind(Buffer.from([0xff, 0xfe, 0x41, 0, 0x42, 0])), "text");
  assert.deepEqual(sniffPreview(Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x0a])), { kind: "text", charset: "windows-1252" });
  // A letter cut in half at the end of what is read is still UTF-8.
  assert.deepEqual(sniffPreview(Buffer.from("héé").subarray(0, 4)), { kind: "text", charset: "utf-8" });
  assert.equal(kind("PK\u0003\u0004\u0000\u0000"), "none");
  assert.equal(kind("{\\rtf1 hello}"), "none");
  assert.equal(kind("\u0001\u0002\u0003\u0004 binary"), "none");
  for (const page of [
    "<html><script>alert(1)</script>", "<!DOCTYPE html>", "\n\n  <svg xmlns='x' onload='x'>", "<?xml version='1.0'?><a/>", "\ufeff<script>x</script>", "<!-- c --><html>", "<body onload=x>", "<x:script>", "<iframe src=x>",
  ])
    assert.equal(kind(page), "none", page);
  const wide = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("<script>x</script>", "utf16le")]);
  assert.equal(kind(wide), "none", "markup in UTF-16");
});

test("a preview is asked for once, in one of three ways", () => {
  const ask = (q: string) => previewAsked(new Request(`http://x/f/1${q}`));
  assert.deepEqual(["", "?preview=1", "?preview=pdf", "?preview=media", "?preview=html", "?preview", "?preview=1&preview=pdf"].map(ask), [null, "page", "pdf", "media", null, null, null]);
});

async function stored(name: string, bytes: Buffer | string, mime = "application/octet-stream") {
  const buf = Buffer.from(bytes as Buffer);
  return { filename: name, stored_name: await saveUpload(buf, ""), mime_type: mime, size: buf.length };
}
type Stored = Awaited<ReturnType<typeof stored>>;
const open = (f: Stored, ask: "page" | "pdf" | "media", init?: RequestInit, query = "") => servePreview(new Request(`http://x/api/attachments/7?${query}preview=${ask === "page" ? 1 : ask}`, init), f, ask);

test("a PDF: a page with the frame and Download, then the bytes, in parts when asked", async () => {
  const f = await stored('Quote "A" <b>.pdf', PDF);
  const { res, opened } = await open(f, "page", undefined, "share=tok&");
  assert.ok(res);
  assert.equal(opened, true);
  assert.equal(res.headers.get("content-security-policy"), PREVIEW_PAGE_CSP);
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  const html = await res.text();
  assert.match(html, /<iframe src="7\?share=tok&amp;preview=pdf"/);
  assert.match(html, /<a class="main" href="7\?share=tok" download="Quote &quot;A&quot; &lt;b&gt;\.pdf">Download<\/a>/);
  assert.ok(!html.includes("<b>"), "the name is escaped");
  assert.ok(!/<script/i.test(html));

  const raw = (await open(f, "pdf")).res!;
  assert.equal(raw.headers.get("content-type"), "application/pdf");
  assert.match(raw.headers.get("content-disposition")!, /^inline;/);
  assert.equal(raw.headers.get("content-security-policy"), PREVIEW_PDF_CSP);
  assert.equal(raw.headers.get("x-content-type-options"), "nosniff");
  assert.deepEqual(Buffer.from(await raw.arrayBuffer()), PDF);
  const part = (await open(f, "pdf", { headers: { range: "bytes=0-4" } })).res!;
  assert.equal(part.status, 206);
  assert.equal(await part.text(), "%PDF-");
  assert.equal((await open(f, "media")).res, null, "a PDF is never answered without its own policy");
});

test("a file that is not what it says is never sent as itself", async () => {
  const evil = "<html><script>alert(document.cookie)</script></html>";
  for (const [name, mime] of [["invoice.pdf", "application/pdf"], ["photo.png", "image/png"], ["notes.txt", "text/plain"], ["page.html", "text/html"], ["art.svg", "image/svg+xml"], ["clip.mp4", "video/mp4"]]) {
    const f = await stored(name, name.endsWith("svg") ? "<svg onload='alert(1)'/>" : evil, mime);
    assert.equal((await open(f, "pdf")).res, null, name);
    assert.equal((await open(f, "media")).res, null, name);
    const { res, opened } = await open(f, "page");
    const html = await res!.text();
    assert.match(html, /can’t be previewed/, name);
    assert.match(html, />Download</, name);
    assert.ok(!/alert|<script|<svg/i.test(html), name);
    assert.equal(opened, false);
  }
});

test("text is escaped into the page, bounded, and says when it is cut", async () => {
  const f = await stored("run.log", "ok </pre><script>alert(1)</script> & done\n");
  const html = await (await open(f, "page")).res!.text();
  assert.match(html, /<pre>ok &lt;\/pre&gt;&lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; done\n<\/pre>/);
  const big = await stored("big.csv", Buffer.alloc(TEXT_BYTES + 5000, "a,b\n"));
  const cut = await (await open(big, "page")).res!.text();
  assert.match(cut, /This is the first 512 KB\./);
  assert.ok(cut.length < TEXT_BYTES + 10_000);
  assert.match(await (await open(await stored("empty.txt", ""), "page")).res!.text(), /This file is empty\./);
});

test("pictures, audio and video keep the sandbox", async () => {
  const f = await stored("shot.png", PNG, "text/html");
  assert.match(await (await open(f, "page")).res!.text(), /<img src="7\?preview=media"/);
  const raw = (await open(f, "media")).res!;
  assert.equal(raw.headers.get("content-type"), "image/png");
  assert.equal(raw.headers.get("content-security-policy"), PREVIEW_MEDIA_CSP);
  assert.match(PREVIEW_MEDIA_CSP, /sandbox/);
});

test("no preview policy allows a script, and only our own pages may frame a PDF", () => {
  for (const csp of [PREVIEW_PAGE_CSP, PREVIEW_PDF_CSP, PREVIEW_MEDIA_CSP]) {
    assert.match(csp, /^default-src 'none'/);
    assert.ok(!/script-src|connect-src|https:|\*/.test(csp), csp);
  }
  assert.match(PREVIEW_PAGE_CSP, /frame-ancestors 'none'/);
  assert.match(PREVIEW_PDF_CSP, /frame-ancestors 'self'/);
});

test("next.config.js, whose headers win on a built server, states the same policies on every address that serves files", async () => {
  type Rule = { source: string; has?: { type: string; key: string; value?: string }[]; headers: { key: string; value: string }[] };
  const config = createRequire(import.meta.url)("../next.config.js") as { headers: () => Promise<Rule[]> };
  const rules = await config.headers();
  const general = rules.findIndex((r) => r.source === "/((?!addin).*)");
  for (const source of ["/api/attachments/:id", "/api/helpdesk/attachments/:id", "/support/api/files/:id", "/support/api/help/files/:id"])
    for (const [value, csp] of [["1", PREVIEW_PAGE_CSP], ["pdf", PREVIEW_PDF_CSP], ["media", PREVIEW_MEDIA_CSP]]) {
      const at = rules.findIndex((r) => r.source === source && r.has?.length === 1 && r.has[0].type === "query" && r.has[0].key === "preview" && r.has[0].value === value);
      assert.ok(at > general, `${source} ${value}`);
      assert.equal(rules[at].headers.find((h) => h.key === "Content-Security-Policy")?.value, csp);
      const plain = rules.findIndex((r) => r.source === source && !r.has);
      assert.ok(plain < at, `${source}: its preview's policy comes after its own`);
    }
});

test("next.config.js states the policy of every route that answers with a file or a picture, as the route does", async () => {
  type Rule = { source: string; has?: unknown[]; headers: { key: string; value: string }[] };
  const config = createRequire(import.meta.url)("../next.config.js") as { headers: () => Promise<Rule[]> };
  const rules = await config.headers();
  const general = rules.findIndex((r) => r.source === "/((?!addin).*)");
  const app = new URL("../src/app/", import.meta.url).pathname;
  const routes = readdirSync(app, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith("/route.ts"));
  const stated = routes.flatMap((f) => {
    const csp = /"Content-Security-Policy": "([^"]+)"/.exec(readFileSync(`${app}${f}`, "utf8"))?.[1];
    return csp ? [{ source: `/${f.replace(/\/route\.ts$/, "").replace(/\(\w+\)\//g, "").replace(/\[(\w+)\]/g, ":$1")}`, csp }] : [];
  });
  assert.ok(stated.length >= 6, `${stated.length} routes found`);
  for (const { source, csp } of stated) {
    const at = rules.findIndex((r) => r.source === source && !r.has);
    assert.ok(at > general, `${source} has no rule after the general one`);
    assert.equal(rules[at].headers.find((h) => h.key === "Content-Security-Policy")?.value, csp, source);
  }
});
