// The release gate (scripts/check-whats-new.mjs, RELEASING.md): what it lets
// through, the copy it writes for a release, and the website check.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/whats-new-gate.test.ts

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

let dir = "";
before(() => (dir = mkdtempSync(path.join(os.tmpdir(), "whats-new-gate-"))));
after(() => rmSync(dir, { recursive: true, force: true }));

function run(...args: string[]): Promise<{ code: number; out: string }> {
  // No proxy: the website check below talks to a server on this machine.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/_proxy$|^NODE_USE_ENV_PROXY$/i.test(k))) as NodeJS.ProcessEnv;
  return new Promise((resolve) =>
    execFile(process.execPath, ["scripts/check-whats-new.mjs", ...args], { env }, (e, stdout, stderr) => resolve({ code: e ? Number(e.code) : 0, out: stdout + stderr }))
  );
}

const entry = (version: string, date = "2026-03-01", href = "/desk/tickets/12") => ({
  version,
  date,
  title: "A release",
  items: [{ for: "everyone", title: "A thing", text: "It does this.", link: { label: "Open it", href } }],
});

function repo(version: string, releases: unknown[], changelog = "") {
  writeFileSync(path.join(dir, "package.json"), JSON.stringify({ version }));
  writeFileSync(path.join(dir, "whats-new.json"), JSON.stringify({ schema: 1, releases }));
  writeFileSync(path.join(dir, "CHANGELOG.md"), changelog);
  for (const p of ["src/app/(desk)/desk/tickets/[number]", "src/app/(app)/(home)"]) {
    mkdirSync(path.join(dir, p), { recursive: true });
    writeFileSync(path.join(dir, p, "page.tsx"), "");
  }
}

test("this repository passes", async () => {
  const r = await run();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /What's new check passed/);
});

test("the version being released needs an entry: items, or nothing and why", async () => {
  repo("1.3.0", [entry("1.2.0")]);
  let r = await run("--dir", dir);
  assert.equal(r.code, 1);
  assert.match(r.out, /1\.3\.0 \(package\.json's version\) has no entry/);
  repo("1.3.0", [{ version: "1.3.0", date: "2026-03-02" }, entry("1.2.0")]);
  r = await run("--dir", dir);
  assert.equal(r.code, 1);
  repo("1.3.0", [{ version: "1.3.0", date: "2026-03-02", nothing: "Only internal work." }, entry("1.2.0")]);
  r = await run("--dir", dir);
  assert.equal(r.code, 0, r.out);
});

test("dates follow the changelog, and links are pages of the app", async () => {
  repo("1.2.0", [entry("1.2.0")], "# Changelog\n\n## [1.2.0] - 2026-03-04\n");
  let r = await run("--dir", dir);
  assert.equal(r.code, 1);
  assert.match(r.out, /CHANGELOG\.md says 2026-03-04/);
  repo("1.2.0", [entry("1.2.0", "2026-03-04", "/desk/nowhere")], "## [1.2.0] - 2026-03-04\n");
  r = await run("--dir", dir);
  assert.equal(r.code, 1);
  assert.match(r.out, /no page at \/desk\/nowhere/);
  repo("1.2.0", [entry("1.2.0", "2026-03-04", "/")], "## [1.2.0] - 2026-03-04\n");
  assert.equal((await run("--dir", dir)).code, 0);
});

test("--max: the released file names nothing that isn't out", async () => {
  repo("1.2.0", [entry("1.3.0", "2026-04-01"), entry("1.2.0"), entry("1.1.0", "2026-02-01")]);
  const out = path.join(dir, "out.json");
  let r = await run("--dir", dir, "--out", out, "--max", "1.2.0");
  assert.equal(r.code, 0, r.out);
  const doc = JSON.parse(readFileSync(out, "utf8"));
  assert.equal(doc.schema, 1);
  assert.deepEqual(doc.releases.map((x: { version: string }) => x.version), ["1.2.0", "1.1.0"]);
  r = await run("--dir", dir, "--out", out, "--max", "1.2.5");
  assert.equal(r.code, 1);
  assert.match(r.out, /1\.2\.5 has no entry/);
  assert.equal((await run("--dir", dir, "--out", out)).code, 1, "--out without --max");
});

test("--published: has the website got it?", async () => {
  repo("1.3.0", [entry("1.3.0")]);
  let body = JSON.stringify({ schema: 1, releases: [entry("1.2.0")] });
  const server = http.createServer((_, res) => res.end(body));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/whats-new.json`;
  try {
    let r = await run("--dir", dir, "--published", url);
    assert.equal(r.code, 1);
    assert.match(r.out, /doesn't have 1\.3\.0 yet: its newest release is 1\.2\.0/);
    body = JSON.stringify({ schema: 1, releases: [entry("1.3.0"), entry("1.2.0")] });
    r = await run("--dir", dir, "--published", url);
    assert.equal(r.code, 0, r.out);
    body = "<html>";
    assert.equal((await run("--dir", dir, "--published", url)).code, 1);
  } finally {
    server.close();
  }
});
