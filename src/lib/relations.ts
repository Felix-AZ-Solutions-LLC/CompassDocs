// Typed relationships between documents. A link is stored once
// (doc_id → target_id, kind) and shown on BOTH documents with
// direction-appropriate labels: a procedure linked to its policy via
// "procedure_for" appears as "Procedure for" on the procedure and under
// "Procedures" on the policy. Visibility is enforced at query time — a
// related document the viewer can't open is simply not listed. Server-only.

import "server-only";
import { pool } from "./db";
import type { SpaceScope } from "./access";
// Handbooks 1.18.0 (H6): related documents leave handbook-only ones out for ordinary readers.
import { handbookFilterSql } from "./handbook-visibility";
import { draftFilterSql } from "./space-scope";
import type { DraftScope } from "./space-scope";
import type { FindScope } from "./handbook-visibility";
import type { DocStatus, DocType } from "./types";

async function q<T = any>(sql: string, params: any[] = []): Promise<T[]> {
  return (await pool().query(sql, params)).rows as T[];
}

export type RelationKind = "related" | "procedure_for" | "supersedes";

export const RELATION_KINDS: {
  kind: RelationKind;
  /** Label on the source doc (doc_id side). */
  forward: string;
  /** Label on the target doc (target_id side). */
  reverse: string;
  /** How the picker phrases it: "This document <phrase> …" */
  phrase: string;
}[] = [
  { kind: "related", forward: "Related", reverse: "Related", phrase: "is related to" },
  { kind: "procedure_for", forward: "Procedure for", reverse: "Procedures", phrase: "is a procedure for" },
  { kind: "supersedes", forward: "Supersedes", reverse: "Superseded by", phrase: "supersedes" },
];

export interface RelatedDoc {
  relation_id: number;
  kind: RelationKind;
  /** Group heading this entry renders under on the current doc. */
  label: string;
  /** Which side of the link the current doc is on ("out" = it is the source): what re-creates the same link. */
  direction: "out" | "in";
  id: number;
  title: string;
  /** What its card says under the title; "" without one. */
  summary: string;
  type: DocType;
  status: DocStatus;
  space_name: string;
  space_icon: string;
}

/**
 * Every relation touching this doc, resolved to the "other" document, with
 * the label as seen FROM this doc. Filtered to documents the viewer can see
 * (space scope, drafts only for editors, never branches or trashed docs).
 */
export async function relationsFor(
  docId: number,
  scope: SpaceScope,
  includeDrafts: DraftScope,
  /** Handbooks 1.18.0 (H6): hide handbook-only documents outside these spaces; omit for none hidden. */
  find?: FindScope
): Promise<RelatedDoc[]> {
  const params: any[] = Array.isArray(scope) ? [docId, scope] : [docId];
  const filter =
    draftFilterSql(includeDrafts) +
    (Array.isArray(scope) ? " AND d.space_id = ANY($2)" : "") +
    handbookFilterSql("d", find, params); // Handbooks 1.18.0 (H6)
  const rows = await q(
    `SELECT r.id AS relation_id, r.kind,
            (r.doc_id = $1) AS outgoing,
            d.id, d.title, d.summary, d.type, d.status,
            s.name AS space_name, s.icon AS space_icon
     FROM doc_relations r
     JOIN documents d ON d.id = CASE WHEN r.doc_id = $1 THEN r.target_id ELSE r.doc_id END
     JOIN spaces s ON s.id = d.space_id
     WHERE (r.doc_id = $1 OR r.target_id = $1)
       AND d.deleted_at IS NULL AND d.branch_of IS NULL${filter}
     ORDER BY r.created_at`,
    params
  );
  return rows.map((r) => {
    const def = RELATION_KINDS.find((k) => k.kind === r.kind) ?? RELATION_KINDS[0];
    return {
      relation_id: r.relation_id,
      kind: r.kind,
      label: r.outgoing ? def.forward : def.reverse,
      direction: r.outgoing ? "out" : "in",
      id: r.id,
      title: r.title,
      summary: r.summary ?? "",
      type: r.type,
      status: r.status,
      space_name: r.space_name,
      space_icon: r.space_icon,
    };
  });
}

/** Create a link; returns false when it already exists. */
export async function addRelation(
  docId: number,
  targetId: number,
  kind: RelationKind,
  createdBy: number
): Promise<boolean> {
  const res = await pool().query(
    `INSERT INTO doc_relations (doc_id, target_id, kind, created_by)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (doc_id, target_id, kind) DO NOTHING`,
    [docId, targetId, kind, createdBy]
  );
  return (res.rowCount ?? 0) > 0;
}

/** A link as the audit log names it, seen from one of its two documents. */
export interface LinkRecord {
  kind: RelationKind;
  /** The other document. */
  target_id: number;
  target: string;
  /** "in" when the other document is the one the link starts at. */
  direction: "out" | "in";
}

/** Remove a link by id, but only if it touches the given doc (route guard). Answers what the link was; null when there is none. */
export async function removeRelation(relationId: number, docId: number): Promise<LinkRecord | null> {
  const [was] = await q<LinkRecord>(
    `WITH gone AS (DELETE FROM doc_relations WHERE id = $1 AND (doc_id = $2 OR target_id = $2) RETURNING doc_id, target_id, kind)
     SELECT g.kind, d.id AS target_id, d.title AS target, CASE WHEN g.doc_id = $2 THEN 'out' ELSE 'in' END AS direction
     FROM gone g JOIN documents d ON d.id = CASE WHEN g.doc_id = $2 THEN g.target_id ELSE g.doc_id END`,
    [relationId, docId]
  );
  return was ?? null;
}
