// Puts the sample company's rows into a database: one statement a table,
// whatever release made the tables.
//
// A column the database doesn't have is an error, so a renamed one is
// noticed the same day. With `older` it is left out and named on stderr: the
// sample is also loaded into earlier releases, to be updated from there.

import type { Client } from "pg";
import type { Row, Tables } from "./kit";

interface Column {
  name: string;
  type: string;
  fallback: string;
  generated: boolean;
  identity: boolean;
  /** Its sequence, for an id that counts up. */
  sequence: string | null;
}

async function columnsOf(db: Client): Promise<Map<string, Map<string, Column>>> {
  const { rows } = await db.query<Column & { tbl: string }>(
    `SELECT c.relname AS tbl, a.attname AS name, format_type(a.atttypid, a.atttypmod) AS type, COALESCE(pg_get_expr(d.adbin, d.adrelid), 'NULL') AS fallback,
            a.attgenerated <> '' AS generated, a.attidentity <> '' AS identity, pg_get_serial_sequence(format('%I.%I', n.nspname, c.relname), a.attname) AS sequence
       FROM pg_attribute a
       JOIN pg_class c ON c.oid = a.attrelid AND c.relkind = 'r'
       JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
       LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
      WHERE a.attnum > 0 AND NOT a.attisdropped`
  );
  const out = new Map<string, Map<string, Column>>();
  for (const { tbl, ...c } of rows) {
    if (!out.has(tbl)) out.set(tbl, new Map());
    out.get(tbl)!.set(c.name, c);
  }
  return out;
}

/** Table → its references to other tables, by column. */
async function referencesOf(db: Client): Promise<Map<string, { column: string; to: string }[]>> {
  const { rows } = await db.query<{ tbl: string; column: string; to: string }>(
    `SELECT c.conrelid::regclass::text AS tbl, a.attname AS column, c.confrelid::regclass::text AS to
       FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
      WHERE c.contype = 'f' AND array_length(c.conkey, 1) = 1`
  );
  const out = new Map<string, { column: string; to: string }[]>();
  for (const { tbl, ...r } of rows) out.set(tbl, [...(out.get(tbl) ?? []), r]);
  return out;
}

export async function writeTables(db: Client, tables: Tables, opts: { older?: boolean } = {}): Promise<{ rows: number; leftOut: string[] }> {
  const known = await columnsOf(db);
  const references = await referencesOf(db);
  const leftOut: string[] = [];
  const order = [...tables.rows.keys()];
  const later: { table: string; column: Column; rows: Row[] }[] = [];
  let count = 0;

  for (const [i, table] of order.entries()) {
    const rows = tables.of(table);
    if (!rows.length) continue;
    const columns = known.get(table);
    const names = [...new Set(rows.flatMap((r) => Object.keys(r).filter((k) => r[k] !== undefined)))];
    const missing = columns ? names.filter((n) => !columns.has(n)) : [];
    if (!columns) leftOut.push(table);
    leftOut.push(...missing.map((n) => `${table}.${n}`));
    if (!columns || missing.length) {
      if (!opts.older) throw new Error(`This database has no ${!columns ? `table ${table}` : `${table}.${missing[0]}`}. Bring test/sample up to date, or pass --older for an earlier release.`);
      if (!columns) continue;
    }
    // A row may point at one that only comes in with a later table: that column is filled in at the end.
    const waits = new Set((references.get(table) ?? []).filter((r) => names.includes(r.column) && order.indexOf(r.to) > i).map((r) => r.column));
    const use = names.filter((n) => !missing.includes(n)).map((n) => columns.get(n)!);
    for (const column of use) if (waits.has(column.name)) later.push({ table, column, rows: rows.filter((r) => r[column.name] != null) });
    const now = use.filter((c) => !waits.has(c.name));
    const list = now.map((c) => `"${c.name}"`).join(", ");
    try {
      await db.query(
        `INSERT INTO "${table}" (${list}) OVERRIDING SYSTEM VALUE
         SELECT ${now.map((c) => `CASE WHEN j ? '${c.name}' THEN x."${c.name}" ELSE ${c.fallback} END`).join(", ")}
           FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY AS e(j, nth), LATERAL jsonb_to_record(j) AS x(${now.map((c) => `"${c.name}" ${c.type}`).join(", ")})
          ORDER BY nth${table === "settings" ? " ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value" : ""}`,
        [JSON.stringify(rows)]
      );
    } catch (e) {
      throw new Error(`${table}: ${(e as Error).message} ${(e as { detail?: string }).detail ?? ""}`);
    }
    count += rows.length;
  }
  for (const { table, column, rows } of later) {
    await db.query(`UPDATE "${table}" t SET "${column.name}" = x.v FROM jsonb_to_recordset($1::jsonb) AS x(id int, v ${column.type}) WHERE t.id = x.id`, [JSON.stringify(rows.map((r) => ({ id: r.id, v: r[column.name] })))]);
  }
  // The next row the app adds counts on from here.
  for (const table of order) {
    for (const c of known.get(table)?.values() ?? []) {
      const sequence = c.sequence ?? /nextval\('([^']+)'/.exec(c.fallback)?.[1];
      if (sequence) await db.query(`SELECT setval($1::regclass, GREATEST((SELECT COALESCE(MAX("${c.name}"), 0) FROM "${table}"), (SELECT last_value FROM ${sequence})))`, [sequence]);
    }
  }
  return { rows: count, leftOut };
}
