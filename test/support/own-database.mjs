// Makes and drops the test files' own databases (test/support/run.mjs, own.mjs).
//
// A process can't drop its own database on the way out, so each one first
// drops those whose process has ended. The runner drops the rest.

import { rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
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

/** One test process's database, swept and copied. */
async function create(server, prefix, name, template, dir) {
  const client = new pg.Client({ connectionString: server });
  await client.connect();
  try {
    await sweep(client, prefix, dir);
    await client.query(`CREATE DATABASE "${name}" TEMPLATE "${template}"`);
  } finally {
    await client.end();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await create(...process.argv.slice(2));
