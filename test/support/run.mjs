// Runs the node tests, each file on a clean database of its own.
//
//   DATABASE_URL=postgresql://… npm run test:integration
//   DATABASE_URL=postgresql://… npm run test:integration -- test/one.test.ts
//   … -- --test-shard=1/3        a third of the files (GitHub's jobs)
//   … -- --test-concurrency=2    fewer at a time
//
// DATABASE_URL names a server and a database on it; the run makes its own
// databases beside that one (the role needs CREATEDB) and never touches it.
// Exits with the tests' code, and fails if no test ran at all.

import { spawn, spawnSync } from "node:child_process";
import { globSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { sweep, withDatabase } from "./own-database.mjs";

const server = process.env.DATABASE_URL;
if (!server) {
  console.error("Set DATABASE_URL to a PostgreSQL server the tests may create databases on.");
  process.exit(2);
}
const args = process.argv.slice(2);
const flags = args.filter((a) => a.startsWith("-"));
const named = args.filter((a) => !a.startsWith("-"));
const files = (named.length ? named : globSync("test/**/*.test.ts")).sort();
if (!files.length) {
  console.error("No test files found.");
  process.exit(2);
}

const template = `cdtest_${process.pid}_${Date.now().toString(36)}`;
const dir = mkdtempSync(join(tmpdir(), "compass-tests-"));
const tsx = ["node_modules/tsx/dist/cli.mjs", "--tsconfig", "./tsconfig.test.json"];
const admin = async (work) => {
  const c = new pg.Client({ connectionString: server });
  await c.connect();
  try {
    await work(c);
  } finally {
    await c.end();
  }
};
const clean = () =>
  admin(async (c) => {
    await sweep(c, `${template}_`, dir, true);
    await c.query(`DROP DATABASE IF EXISTS "${template}" WITH (FORCE)`);
  }).catch((e) => console.error("Could not drop the run's databases:", e.message));

let code = 1;
try {
  await admin((c) => c.query(`CREATE DATABASE "${template}"`));
  const url = withDatabase(server, template);
  const boot = spawnSync(process.execPath, [...tsx, "test/support/boot.ts"], {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: url, COMPASSDOCS_DB_URL: url, COMPASSDOCS_UPLOAD_DIR: join(dir, "template") },
  });
  if (boot.status !== 0) throw new Error("The schema did not boot into an empty database.");
  const child = spawn(process.execPath, [...tsx, "--import", "./test/support/own-database.mjs", "--test", ...flags, ...files], {
    stdio: "inherit",
    env: { ...process.env, COMPASS_TEST_TEMPLATE: template, COMPASS_TEST_SERVER: server, COMPASS_TEST_DIR: dir },
  });
  for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => child.kill(s));
  code = await new Promise((r) => child.on("exit", (c) => r(c ?? 1)));
} catch (e) {
  console.error(e.message);
} finally {
  await clean();
  rmSync(dir, { recursive: true, force: true });
}
process.exit(code);
