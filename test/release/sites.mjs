// What people find around a release (RELEASE-TESTING.md 15.4, 15.5, 15.6):
// the website's What's new, every link of the docs site, and that our own
// addresses answer.
//
//   node test/release/sites.mjs

import { readFileSync } from "node:fs";
import { must } from "./client.mjs";

const get = async (url, tries = 3) => {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(20_000) });
      if (r.status < 500 || i >= tries) return r;
    } catch (e) {
      if (i >= tries) return { status: 0, text: async () => String(e.message) };
    }
    await new Promise((r) => setTimeout(r, 2_000 * i));
  }
};

const version = JSON.parse(readFileSync("package.json", "utf8")).version;
const news = JSON.parse(await (await get("https://compassdocs.io/whats-new.json")).text());
must(news.releases.some((r) => r.version === version), `The website's What's new has ${version}`);

for (const url of ["https://compassdocs.io/", "https://docs.compassdocs.io/", "https://license.compassdocs.io/"]) {
  const r = await get(url);
  must(r.status === 200, `${url} answers`, r.status);
}

const DOCS = "https://docs.compassdocs.io";
const index = await (await get(`${DOCS}/sitemap-index.xml`)).text();
const maps = [...index.matchAll(/<loc>([^<]+)</g)].map((m) => m[1]);
const pages = (await Promise.all(maps.map(async (m) => [...(await (await get(m)).text()).matchAll(/<loc>([^<]+)</g)].map((x) => x[1])))).flat();
must(pages.length > 50, `The docs site lists its pages (${pages.length})`);
const html = new Map();
const todo = [...pages];
await Promise.all(Array.from({ length: 6 }, async () => {
  while (todo.length) {
    const url = todo.shift();
    const r = await get(url);
    html.set(new URL(url).pathname, r.status === 200 ? await r.text() : null);
  }
}));
const broken = [];
for (const [path, text] of html) {
  if (text === null) {
    broken.push(`${path} does not open`);
    continue;
  }
  for (const [, href] of text.matchAll(/<a\b[^>]*\shref="([^"]+)"/g)) {
    const to = new URL(href.replaceAll("&amp;", "&"), DOCS + path);
    if (to.origin !== DOCS || /\.\w+$/.test(to.pathname)) continue;
    const there = html.get(to.pathname.endsWith("/") ? to.pathname : `${to.pathname}/`);
    if (!there) broken.push(`${path} links to ${to.pathname}, which is not there`);
    else if (to.hash.length > 1 && !there.includes(`id="${decodeURIComponent(to.hash.slice(1))}"`)) broken.push(`${path} links to ${to.pathname}${to.hash}, and that part is not there`);
  }
}
must(!broken.length, "Every link inside the docs leads somewhere", [...new Set(broken)].slice(0, 20));
