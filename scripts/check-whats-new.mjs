#!/usr/bin/env node
// The What's new gate (RELEASING.md): every release says what changed, in
// plain words, for users, helpdesk agents and admins, or says why there is
// nothing to tell. Plain Node with no dependencies, so it runs before
// `npm ci` in the e2e job and in release.yml before anything is tagged.
//
//   node scripts/check-whats-new.mjs
//       checks whats-new.json: its format (src/lib/whats-new/format.mjs, the
//       rules the app reads it by), an entry for package.json's version, the
//       dates against CHANGELOG.md, and that every link is a page of the app
//   … --out FILE --max VERSION
//       the same, then writes a copy with only the releases up to VERSION:
//       the file release.yml attaches to the GitHub release
//   … --published [URL] [--minutes N]
//       is this version in the file the website serves? Asks again for up to
//       N minutes (default: once)
//
//   --dir DIR   read whats-new.json, package.json, CHANGELOG.md and src/app
//               there instead (test/whats-new-gate.test.ts)

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { documentProblems, isVersion, upTo } from "../src/lib/whats-new/format.mjs";

const WEBSITE = "https://compassdocs.io/whats-new.json";

function fail(lines) {
  for (const l of lines) console.error(`  ${l}`);
  console.error(`\nWhat's new check failed: ${lines.length} problem${lines.length === 1 ? "" : "s"}. RELEASING.md step 1 says what an entry needs.`);
  process.exit(1);
}

/** The app's pages, as lists of path segments (route groups dropped). */
function pages(dir, at = []) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (!e.isDirectory()) return e.name === "page.tsx" ? [at] : [];
    return pages(path.join(dir, e.name), /^\(.*\)$/.test(e.name) ? at : [...at, e.name]);
  });
}

function isPage(href, all) {
  const want = href.split(/[?#]/)[0].split("/").filter(Boolean);
  return all.some((p) => p.length === want.length && p.every((seg, i) => /^\[.*\]$/.test(seg) || seg === want[i]));
}

function check(doc, version, changelog, all) {
  const out = documentProblems(doc);
  if (out.length) return out;
  if (!doc.releases.some((r) => r.version === version)) {
    out.push(`${version} (package.json's version) has no entry. Add one at the top, with "items" in plain words for "everyone", "agents" or "admins", or with "nothing": the reason there is nothing to tell.`);
  }
  for (const r of doc.releases) {
    const dated = new RegExp(`^## \\[${r.version.replaceAll(".", "\\.")}\\] - (\\S+)`, "m").exec(changelog);
    if (dated && dated[1] !== r.date) out.push(`${r.version} is dated ${r.date}, but CHANGELOG.md says ${dated[1]}`);
    for (const i of r.items ?? []) {
      if (i.link && !isPage(i.link.href, all)) out.push(`${r.version}, "${i.title}": the app has no page at ${i.link.href}`);
    }
  }
  return out;
}

/** Null when the published file holds `version`, else why it doesn't count. */
async function published(url, version) {
  try {
    const res = await fetch(url, { headers: { "cache-control": "no-cache" }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return `HTTP ${res.status}`;
    const doc = await res.json();
    const problem = documentProblems(doc)[0];
    if (problem) return problem;
    return doc.releases.some((r) => r.version === version) ? null : `its newest release is ${doc.releases[0].version}`;
  } catch (e) {
    return e?.cause?.message ?? e?.message ?? "no answer";
  }
}

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: { out: { type: "string" }, max: { type: "string" }, published: { type: "boolean" }, minutes: { type: "string" }, dir: { type: "string" } },
});
const root = opt.dir ? path.resolve(opt.dir) : path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(path.join(root, f), "utf8");
const version = JSON.parse(read("package.json")).version;

if (opt.published) {
  const url = positionals[0] ?? WEBSITE;
  const until = Date.now() + Number(opt.minutes ?? 0) * 60_000;
  for (;;) {
    const why = await published(url, version);
    if (!why) {
      console.log(`${url} has ${version}.`);
      process.exit(0);
    }
    console.log(`${url} doesn't have ${version} yet: ${why}.`);
    if (!(Date.now() + 20_000 <= until)) process.exit(1);
    await new Promise((r) => setTimeout(r, 20_000));
  }
}

let doc;
try {
  doc = JSON.parse(read("whats-new.json"));
} catch (e) {
  fail([`whats-new.json can't be read: ${e.message}`]);
}
const problems = check(doc, version, existsSync(path.join(root, "CHANGELOG.md")) ? read("CHANGELOG.md") : "", pages(path.join(root, "src/app")));
if (problems.length) fail(problems);

if (opt.out) {
  if (!isVersion(opt.max)) fail(['--out needs --max with a version, like 1.27.0']);
  const copy = upTo(doc, opt.max);
  if (copy.releases[0]?.version !== opt.max) fail([`${opt.max} has no entry, so there is no file for it`]);
  writeFileSync(opt.out, `${JSON.stringify(copy, null, 2)}\n`);
  console.log(`Wrote ${opt.out}: ${copy.releases.length} releases, newest ${opt.max}.`);
}
console.log(`What's new check passed: ${version} has its entry.`);
