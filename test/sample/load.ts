// Loads the sample company (test/sample/company.ts) into a database that has
// been started once and is otherwise empty, and its files into the uploads
// folder:
//
//   npx tsx --tsconfig ./tsconfig.test.json test/sample/load.ts \
//     --db postgresql://… --uploads <folder> [--now 2027-01-05T15:00:00Z] [--older]
//
// --now is the moment the company's dates are counted from (default: now).
// --older leaves out what an earlier release has no column for, and says so.
// Prints the counts of test/sample/counts.ts as one line of JSON.

import { parseArgs } from "node:util";
import { Client } from "pg";
import { buildCompany, type Company } from "./build";
import { FIRST_ID } from "./company";
import { counts } from "./counts";
import { writeTables } from "./write";

export async function loadCompany(opts: { db: string; uploads: string; now?: number; older?: boolean }): Promise<Company> {
  const db = new Client({ connectionString: opts.db });
  await db.connect();
  try {
    await db.query("SET TIME ZONE 'UTC'");
    const taken = await db.query("SELECT 1 FROM users WHERE id >= $1 LIMIT 1", [FIRST_ID]);
    if (taken.rowCount) throw new Error("This database already has people in it: load the sample into a fresh one.");
    const roles = await db.query<{ key: string; id: number }>("SELECT key, id FROM roles");
    const company = await buildCompany(opts.now ?? Date.now(), new Map(roles.rows.map((r) => [r.key, r.id])));
    await db.query("BEGIN");
    const { leftOut } = await writeTables(db, company.tables, { older: opts.older });
    await db.query("COMMIT");
    if (leftOut.length) console.error(`Left out, as this database doesn't have them: ${leftOut.join(", ")}`);
    await db.query("ANALYZE");
    company.files.writeTo(opts.uploads);
    return company;
  } finally {
    await db.end();
  }
}

async function main(): Promise<void> {
  const { values: v } = parseArgs({ options: { db: { type: "string" }, uploads: { type: "string" }, now: { type: "string" }, older: { type: "boolean" } } });
  const now = v.now ? Date.parse(v.now) : undefined;
  if (!v.db || !v.uploads || Number.isNaN(now)) throw new Error("Usage: load.ts --db <postgres url> --uploads <folder> [--now <ISO time>] [--older]");
  await loadCompany({ db: v.db, uploads: v.uploads, now, older: v.older });
  console.log(JSON.stringify(await counts({ db: v.db, uploads: v.uploads })));
}

if (require.main === module) main().catch((e) => (console.error((e as Error).message), (process.exitCode = 1)));
