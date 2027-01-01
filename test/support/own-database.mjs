// A clean database and uploads folder for each test file (RELEASE-TESTING.md).
//
// test/support/run.mjs boots the schema once into a template and loads this
// file into every test process, before the test's own imports: it copies the
// template (well under a second) and points DATABASE_URL at the copy. Files
// run at the same time, so without it one file's people, settings, counts and
// locks show up in another's.
//
// A process can't drop its own database on the way out, so each one first
// drops those whose process has ended. The runner drops the rest.

import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
};

/** Drop the run's databases and folders whose test process has ended; all of them when `all`. */
export async function sweep(client, prefix, dir, all = false) {
  const { rows } = await client.query("SELECT datname FROM pg_database WHERE left(datname, $2) = $1", [prefix, prefix.length]);
  for (const { datname } of rows) {
    const pid = Number(datname.slice(prefix.length));
    if (!Number.isInteger(pid) || (!all && alive(pid))) continue;
    // Two processes may both get here: whoever is second finds it gone, or busy being dropped.
    await client.query(`DROP DATABASE IF EXISTS "${datname}" WITH (FORCE)`).catch(() => undefined);
    rmSync(join(dir, String(pid)), { recursive: true, force: true });
  }
}

export const withDatabase = (url, name) => {
  const u = new URL(url);
  u.pathname = `/${name}`;
  return u.toString();
};

const { COMPASS_TEST_TEMPLATE: template, COMPASS_TEST_SERVER: server, COMPASS_TEST_DIR: dir } = process.env;

// Only in the runner's test processes: not in the runner itself, and not in a program a test starts.
if (template && server && dir && process.env.NODE_TEST_CONTEXT && !process.env.COMPASS_TEST_OWN) {
  const prefix = `${template}_`;
  const name = `${prefix}${process.pid}`;
  const client = new pg.Client({ connectionString: server });
  await client.connect();
  try {
    await sweep(client, prefix, dir);
    await client.query(`CREATE DATABASE "${name}" TEMPLATE "${template}"`);
  } finally {
    await client.end();
  }
  process.env.COMPASS_TEST_OWN = name;
  process.env.DATABASE_URL = withDatabase(server, name);
  if (process.env.COMPASSDOCS_DB_URL) process.env.COMPASSDOCS_DB_URL = process.env.DATABASE_URL;
  const uploads = join(dir, String(process.pid));
  mkdirSync(uploads, { recursive: true });
  process.env.COMPASSDOCS_UPLOAD_DIR = uploads;
}
