import "server-only";

// A space's documents for its page, counted and a page at a time (1.37.0).
// Everything here lists what listDocumentsBySpace lists for the same person:
// no Trash, no draft branches, drafts only for who may read them there, and
// handbook-only documents only for who looks after the space. Filters, orders
// and counts are the database's, so they are right for the whole space
// whatever is on screen.

import { pool } from "./db";
import { SIBLING_ORDER } from "./doc-tree";
import { handbookFilterSql, handbookOnlyMarks, type FindScope } from "./handbook-visibility";
import { type CensusRow, type Group, type IndexDoc, type ListPage, type ListQuery, type SortKey, type SpaceDoc } from "./space-list-shared";
import type { Show, TypeFilter } from "./space-filter";

/** Whose list it is. */
export interface ListFor {
  spaceId: number;
  drafts: boolean;
  find: FindScope | undefined;
  /** The names this person's documents carry. */
  me: string[];
  nested: boolean;
}

const q = async <T>(sql: string, params: unknown[]): Promise<T[]> => (await pool().query(sql, params)).rows as T[];

/** The documents this person sees in the space, as `alias`. `params` starts with the space's id. */
const seen = (alias: string, f: ListFor, params: unknown[]) =>
  `${alias}.space_id = $1 AND ${alias}.deleted_at IS NULL AND ${alias}.branch_of IS NULL${f.drafts ? "" : ` AND ${alias}.status = 'published'`}${handbookFilterSql(alias, f.find, params)}`;

const OVERDUE = (a: string) => `(${a}.status = 'published' AND ${a}.review_due_at IS NOT NULL AND ${a}.review_due_at <= now())`;
function mine(alias: string, f: ListFor, params: unknown[]): string {
  params.push(f.me.map((n) => n.toLowerCase()));
  return `LOWER(${alias}.author) = ANY($${params.length}::text[])`;
}

/** lib/space-filter `keeps`, and one pile of the board. */
function kept(alias: string, f: ListFor, show: Show, type: TypeFilter, group: Group, params: unknown[]): string {
  const is = (column: string, value: string) => ` AND ${alias}.${column} = $${params.push(value)}`;
  return [
    type ? is("type", type) : "",
    show === "drafts" ? is("status", "draft") : show === "overdue" ? ` AND ${OVERDUE(alias)}` : show === "mine" ? ` AND ${mine(alias, f, params)}` : "",
    group === "" ? "" : group === "overdue" ? ` AND ${OVERDUE(alias)}` : group === "draft" || group === "published" ? is("status", group) : is("type", group),
  ].join("");
}

const LIGHT = "d.id, d.title, d.type, d.status, d.updated_at, d.category_id, d.parent_id, d.position";
const COLUMNS = `${LIGHT}, d.author, d.summary, d.tags, d.review_due_at`;
const tagList = (raw: string) => (raw ? raw.split(",").map((t) => t.trim()).filter(Boolean) : []);
const mapped = (rows: object[]): SpaceDoc[] => rows.map((r) => ({ ...r, tags: tagList((r as { tags?: string }).tags ?? "") }) as unknown as SpaceDoc);

/** Every document counted once, by what the filters tell apart. */
export async function spaceCensus(f: ListFor): Promise<CensusRow[]> {
  const params: unknown[] = [f.spaceId];
  const where = seen("d", f, params);
  return q<CensusRow>(
    `SELECT d.type, d.status = 'draft' AS draft, ${OVERDUE("d")} AS overdue, ${mine("d", f, params)} AS mine, COUNT(*)::int AS n
       FROM documents d WHERE ${where} GROUP BY 1, 2, 3, 4`,
    params
  );
}

/** Every document by title and place, in the order the tree reads them in. */
export async function spaceIndex(f: ListFor, show: Show = "", type: TypeFilter = ""): Promise<IndexDoc[]> {
  const params: unknown[] = [f.spaceId];
  const where = `${seen("d", f, params)}${kept("d", f, show, type, "", params)}`;
  return q<IndexDoc>(`SELECT ${LIGHT} FROM documents d WHERE ${where} ORDER BY ${SIBLING_ORDER}`, params);
}

/** The whole of a small space, newest first. */
export async function spaceDocs(f: ListFor): Promise<SpaceDoc[]> {
  const params: unknown[] = [f.spaceId];
  return mapped(await q<object>(`SELECT ${COLUMNS} FROM documents d WHERE ${seen("d", f, params)} ORDER BY d.updated_at DESC, d.id`, params));
}

/** These documents, where this person sees them in the space. */
export async function spaceDocsById(f: ListFor, ids: number[]): Promise<SpaceDoc[]> {
  if (ids.length === 0) return [];
  const params: unknown[] = [f.spaceId, ids];
  return mapped(await q<object>(`SELECT ${COLUMNS} FROM documents d WHERE ${seen("d", f, params)} AND d.id = ANY($2::int[])`, params));
}

const ORDER: Record<SortKey, string> = { title: "LOWER(d.title)", type: "d.type", status: "d.status", author: "LOWER(d.author)", updated_at: "d.updated_at" };

export async function spaceList(f: ListFor, query: ListQuery, at: { offset: number; limit: number }): Promise<ListPage<IndexDoc> | ListPage> {
  const { show, type, group, sort } = query;
  if (query.list === "index") {
    const docs = await spaceIndex(f, show, type);
    return { docs, rows: docs.length, next: null, handbooks: await marks(f, docs) };
  }
  const params: unknown[] = [f.spaceId];
  const where = `${seen("d", f, params)}${kept("d", f, show, type, group, params)}`;
  const page = `LIMIT ${at.limit + 1} OFFSET ${at.offset}`;
  const end = (n: number) => (n > at.limit ? at.offset + at.limit : null);

  if (query.list === "tags") {
    const rows = await q<SpaceDoc & { tag: string | null; tags: string }>(
      `SELECT t.tag, ${COLUMNS} FROM documents d
         CROSS JOIN LATERAL (
           SELECT DISTINCT btrim(x) AS tag FROM unnest(string_to_array(d.tags, ',')) x WHERE btrim(x) <> ''
           UNION ALL SELECT NULL WHERE btrim(replace(d.tags, ',', '')) = ''
         ) t
        WHERE ${where} ORDER BY t.tag IS NULL, LOWER(t.tag), t.tag, d.updated_at DESC, d.id ${page}`,
      params
    );
    const shown = rows.slice(0, at.limit);
    const docs = mapped(shown.map(({ tag: _, ...d }) => d));
    return { docs, under: shown.map((r) => r.tag), rows: shown.length, next: end(rows.length), handbooks: await marks(f, docs) };
  }

  if (query.list === "cards") {
    // A page under one that is listed is on that one's card.
    const top = f.nested ? ` AND NOT EXISTS (SELECT 1 FROM documents p WHERE p.id = d.parent_id AND ${seen("p", f, params)}${kept("p", f, show, type, group, params)})` : "";
    const rows = await q<{ id: number }>(
      `SELECT ${COLUMNS} FROM documents d LEFT JOIN space_categories c ON c.id = d.category_id AND c.space_id = d.space_id
        WHERE ${where}${top} ORDER BY c.id IS NULL, c.position, c.name, c.id, d.updated_at DESC, d.id ${page}`,
      params
    );
    const shown = rows.slice(0, at.limit);
    const docs = mapped([...shown, ...(f.nested ? await under(f, show, type, shown.map((r) => r.id)) : [])]);
    return { docs, rows: shown.length, next: end(rows.length), handbooks: await marks(f, docs) };
  }

  const order = query.list === "table" ? `${ORDER[sort.key]} ${sort.dir === 1 ? "ASC" : "DESC"}, d.updated_at DESC, d.id` : "d.updated_at DESC, d.id";
  const rows = await q<object>(`SELECT ${COLUMNS} FROM documents d WHERE ${where} ORDER BY ${order} ${page}`, params);
  const docs = mapped(rows.slice(0, at.limit));
  return { docs, rows: docs.length, next: end(rows.length), handbooks: await marks(f, docs) };
}

/** The pages under these, all the way down, by title and place. */
async function under(f: ListFor, show: Show, type: TypeFilter, parents: number[]): Promise<object[]> {
  if (parents.length === 0) return [];
  const params: unknown[] = [f.spaceId, parents];
  return q(
    `WITH RECURSIVE down AS (
       SELECT d.id, 1 AS depth FROM documents d WHERE d.parent_id = ANY($2::int[]) AND ${seen("d", f, params)}${kept("d", f, show, type, "", params)}
       UNION ALL
       SELECT c.id, down.depth + 1 FROM documents c JOIN down ON c.parent_id = down.id
        WHERE down.depth < 10 AND ${seen("c", f, params)}${kept("c", f, show, type, "", params)}
     )
     SELECT ${LIGHT}, '' AS author, '' AS summary, '' AS tags FROM documents d WHERE d.id IN (SELECT id FROM down) ORDER BY ${SIBLING_ORDER}`,
    params
  );
}

async function marks(f: ListFor, docs: { id: number }[]): Promise<Record<number, string[]>> {
  // For who looks after the space alone: nobody else is listed one.
  if (f.find !== undefined && f.find !== "all" && !f.find.includes(f.spaceId)) return {};
  const found = await handbookOnlyMarks(docs.map((d) => d.id));
  return Object.fromEntries([...found].map(([id, m]) => [id, m.handbooks.map((h) => h.title)]));
}

