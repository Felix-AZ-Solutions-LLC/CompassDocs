// A clean database and uploads folder for each test file (RELEASE-TESTING.md).
//
// test/support/run.mjs boots the schema once into a template and loads this
// file into every test process, before the test's own imports: it has the
// template copied (well under a second) and points DATABASE_URL at the copy.
// Files run at the same time, so without it one file's people, settings,
// counts and locks show up in another's.
//
// The copy is made by a program of its own: a test that watches `pg` being
// loaded (telemetry) must find it not loaded yet.

import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const { COMPASS_TEST_TEMPLATE: template, COMPASS_TEST_SERVER: server, COMPASS_TEST_DIR: dir } = process.env;

// Only in the runner's test processes: not in the runner itself, and not in a program a test starts.
if (template && server && dir && process.env.NODE_TEST_CONTEXT && !process.env.COMPASS_TEST_OWN) {
  const name = `${template}_${process.pid}`;
  const made = spawnSync(process.execPath, [fileURLToPath(new URL("./own-database.mjs", import.meta.url)), server, `${template}_`, name, template, dir], { encoding: "utf8", env: { PATH: process.env.PATH } });
  if (made.status !== 0) throw new Error(`No database for this test file: ${made.stderr}`);
  const url = new URL(server);
  url.pathname = `/${name}`;
  process.env.COMPASS_TEST_OWN = name;
  process.env.DATABASE_URL = url.toString();
  if (process.env.COMPASSDOCS_DB_URL) process.env.COMPASSDOCS_DB_URL = process.env.DATABASE_URL;
  process.env.COMPASSDOCS_UPLOAD_DIR = join(dir, String(process.pid));
  mkdirSync(process.env.COMPASSDOCS_UPLOAD_DIR, { recursive: true });
  // The app's own default, /backups, is a container's: nobody else may write there.
  process.env.COMPASSDOCS_BACKUP_DIR = join(dir, `${process.pid}-backups`);
}
