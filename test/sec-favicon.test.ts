// The favicon proxy (security review, input F8): the page's <link> tags are
// read in one pass, what is stored is an image by its bytes, and a signed-in
// user gets a budget of sites not seen before.
//
// Nothing leaves this machine: fetchFavicon is driven with a fake fetcher,
// and the route test answers every DNS lookup with a failure.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/sec-favicon.test.ts

import { call, fixtures, request } from "./support/route-harness";
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

for (const k of ["HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy"]) delete process.env[k];

/* eslint-disable @typescript-eslint/no-require-imports */
const favicon = () => require("../src/lib/favicon") as typeof import("../src/lib/favicon");
const rate = () => require("../src/lib/rate-limit") as typeof import("../src/lib/rate-limit");
const safeFetch = () => require("../src/lib/safe-fetch") as typeof import("../src/lib/safe-fetch");
const db = () => require("../src/lib/db") as typeof import("../src/lib/db");
/* eslint-enable @typescript-eslint/no-require-imports */

const STAMP = `secfav${Date.now()}`;
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32, 1)]);
const ICO = Buffer.concat([Buffer.from([0, 0, 1, 0, 1, 0]), Buffer.alloc(32, 2)]);
const HTML = Buffer.from("<!doctype html><html><script>alert(1)</script></html>");
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>');

let uploads = "";
const savedDir = process.env.COMPASSDOCS_UPLOAD_DIR;

before(async () => {
  uploads = await mkdtemp(join(tmpdir(), `${STAMP}-`));
  process.env.COMPASSDOCS_UPLOAD_DIR = uploads;
});

after(async () => {
  if (savedDir === undefined) delete process.env.COMPASSDOCS_UPLOAD_DIR;
  else process.env.COMPASSDOCS_UPLOAD_DIR = savedDir;
  await rm(uploads, { recursive: true, force: true });
});

describe("the page's icon links are read in one pass", () => {
  test("256 KB of <link that never closes is cheap", () => {
    const { iconHrefsFromHtml } = favicon();
    for (const [name, html] of [
      ["no closing bracket at all", "<link ".repeat(43_000)],
      ["one closing bracket at the very end", "<link rel=icon href=/a.png ".repeat(9_500) + ">"],
      ["rel and spaces inside one long tag", "<link " + "rel   ".repeat(40_000) + ">"],
      ["many short tags", '<link rel="icon" href="/a.png">'.repeat(8_000)],
    ] as const) {
      const t = performance.now();
      const out = iconHrefsFromHtml(html, "https://site.example/");
      const ms = performance.now() - t;
      assert.ok(ms < 200, `${name}: ${ms.toFixed(0)} ms`);
      assert.ok(out.length <= 200, `${name}: at most 200 tags are read`);
    }
  });

  test("the same icons, best first, as before", () => {
    const { iconHrefsFromHtml } = favicon();
    const html = `<html><head>
      <LINK REL="stylesheet" href="/s.css">
      <link rel="icon" href="/favicon.ico">
      <link rel="icon" type="image/png" sizes="32x32" href="/i32.png">
      <link rel='apple-touch-icon' href='/touch.png'>
      <link rel="icon" href="/vector.svg">
      <link
        rel="shortcut icon"
        href="//cdn.example/x.png">
      </head></html>`;
    assert.deepEqual(iconHrefsFromHtml(html, "https://site.example/app/"), [
      "https://site.example/touch.png",
      "https://site.example/i32.png",
      "https://cdn.example/x.png",
      "https://site.example/favicon.ico",
    ]);
  });
});

describe("an icon is stored only when its bytes are an image", () => {
  test("sniffIcon: the inline image types and .ico, nothing else", () => {
    const { sniffIcon } = favicon();
    assert.deepEqual(sniffIcon(PNG), { mime: "image/png", ext: ".png" });
    assert.deepEqual(sniffIcon(ICO), { mime: "image/x-icon", ext: ".ico" });
    assert.equal(sniffIcon(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]))?.mime, "image/jpeg");
    assert.equal(sniffIcon(Buffer.from("GIF89a......"))?.mime, "image/gif");
    assert.equal(sniffIcon(Buffer.from("RIFF\0\0\0\0WEBPVP8 "))?.mime, "image/webp");
    assert.equal(sniffIcon(HTML), null);
    assert.equal(sniffIcon(SVG), null);
    assert.equal(sniffIcon(Buffer.alloc(0)), null);
    assert.equal(sniffIcon(Buffer.concat([Buffer.from([0, 0, 2, 0, 1, 0]), Buffer.alloc(32)])), null, "a cursor file");
    assert.equal(sniffIcon(Buffer.from([0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])), null, "an icon with no image in it");
  });

  test("a page or an SVG served as an image is not kept; the next candidate is tried", async () => {
    const { fetchFavicon } = favicon();
    const asked: string[] = [];
    const site = (answers: Record<string, { buf: Buffer; contentType: string }>) => async (url: string) => {
      asked.push(url);
      return answers[url] ?? null;
    };
    const page = { buf: Buffer.from('<link rel="icon" href="/a.png"><link rel="apple-touch-icon" href="/touch.png">'), contentType: "text/html" };

    // Everything the site calls an icon is something else.
    const none = await fetchFavicon(
      "https://liar.example/",
      site({
        "https://liar.example/": page,
        "https://liar.example/touch.png": { buf: HTML, contentType: "image/png" },
        "https://liar.example/a.png": { buf: SVG, contentType: "image/png" },
        "https://liar.example/favicon.ico": { buf: HTML, contentType: "image/x-icon" },
      })
    );
    assert.equal(none, null);
    assert.deepEqual(asked, ["https://liar.example/", "https://liar.example/touch.png", "https://liar.example/a.png", "https://liar.example/favicon.ico"]);
    assert.deepEqual(await readdir(uploads), [], "nothing was written to the upload store");

    // A PNG behind favicon.ico is stored as the PNG it is.
    const png = await fetchFavicon(
      "https://ok.example/",
      site({
        "https://ok.example/": page,
        "https://ok.example/touch.png": { buf: HTML, contentType: "image/png" },
        "https://ok.example/favicon.ico": { buf: PNG, contentType: "image/x-icon" },
      })
    );
    assert.equal(png?.mime, "image/png");
    assert.match(png!.stored, /\.png$/);

    // A real .ico sent as a download, named by its extension, as before.
    const ico = await fetchFavicon("https://ico.example/", site({ "https://ico.example/favicon.ico": { buf: ICO, contentType: "application/octet-stream" } }));
    assert.equal(ico?.mime, "image/x-icon");
    assert.match(ico!.stored, /\.ico$/);
    assert.equal((await readdir(uploads)).length, 2);
  });
});

describe("a signed-in user's budget of sites not seen before", () => {
  const fx = fixtures(STAMP);
  let ana = "";
  let ben = "";

  before(async () => {
    ana = await fx.session(await fx.user("ana"));
    ben = await fx.session(await fx.user("ben"));
    // No lookup answers: every fetch fails before a connection is opened.
    safeFetch().setSafeFetchResolverForTests(async () => {
      throw new Error("no DNS in this test");
    });
  });

  after(async () => {
    safeFetch().setSafeFetchResolverForTests(null);
    await db().pool().query("DELETE FROM site_icons WHERE host LIKE $1", [`%.${STAMP}.example`]);
    await fx.cleanup();
    await db().pool().end();
  });

  test("the limiter: 20 a minute per user, each user their own", () => {
    const { faviconFetchRateLimited } = rate();
    for (let i = 0; i < 20; i++) assert.equal(faviconFetchRateLimited(`${STAMP}-a`), false, `fetch ${i + 1}`);
    assert.equal(faviconFetchRateLimited(`${STAMP}-a`), true);
    assert.equal(faviconFetchRateLimited(`${STAMP}-b`), false);
  });

  test("/api/favicon: the 21st new site in a minute is refused, and not remembered as having no icon", async () => {
    const { GET } = require("../src/app/api/favicon/route") as typeof import("../src/app/api/favicon/route"); // eslint-disable-line @typescript-eslint/no-require-imports
    const ask = (session: string | null, host: string) => call(GET, request("GET", `/api/favicon?host=${host}`, session));

    assert.equal((await ask(null, `s0.${STAMP}.example`)).status, 401, "signed-in users only");
    for (let i = 0; i < 20; i++) {
      const res = await ask(ana, `s${i}.${STAMP}.example`);
      assert.equal(res.status, 404, `site ${i + 1}: fetched (no icon)`);
    }
    const refused = await ask(ana, `s20.${STAMP}.example`);
    assert.equal(refused.status, 429);
    assert.equal(refused.headers.get("retry-after"), "60");
    assert.equal(await db().getSiteIcon(`s20.${STAMP}.example`), undefined, "a refusal is not cached as 'no icon'");
    assert.ok(await db().getSiteIcon(`s19.${STAMP}.example`), "a fetched site is remembered");

    // A site the workspace has already seen costs nothing.
    assert.equal((await ask(ana, `s3.${STAMP}.example`)).status, 404);
    // Another person has their own budget.
    assert.equal((await ask(ben, `s20.${STAMP}.example`)).status, 404);
  });
});
