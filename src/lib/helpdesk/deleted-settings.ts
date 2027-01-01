// Deleted desk settings, for 30 days (1.29.14): macros, automations, request
// types, workflows, canned responses and (1.40.0) checklists.
//
// Deleting still deletes: the row leaves its own table in the same
// transaction, so nothing that runs, offers, searches or counts these can
// ever meet a deleted one, whatever reads the table (Claude's tools, the API,
// the enterprise overlay). What the row was, and what pointed at it, goes to
// hd_deleted_settings first. Putting it back is the same row under the same
// number, so the rules, checklists and settings that name it by number find
// it again, and its old requests, runs and schedules are joined up.
//
// Who may see and put back: whoever could delete it, asked again each time
// (mayManageDeleted). Someone's own macro or canned response stays theirs.
//
// Put back from the notice right after deleting, it is exactly as it was.
// Put back later from the list, a rule and a request type come back switched
// off: weeks on, nothing should start answering or be offered by itself.
// Server-only.

import "server-only";
import type { PoolClient } from "pg";
import type { SessionUser } from "../types";
import { UNDO_TOKEN_MS } from "../undo-token";
import { hq, hqOne, withTx } from "./db-core";
import { DELETED_SETTING_DAYS, type DeletedSetting, type DeletedSettingKind } from "./deleted-settings-shared";
import { prunePortalSettingsTx, readPortalTypeTx, restorePortalTypeTx, type PortalPruneResult } from "./portal-refs";

const TABLE: Record<DeletedSettingKind, string> = {
  macro: "hd_macros",
  automation: "hd_automations",
  request_type: "hd_request_types",
  workflow: "hd_workflows",
  canned: "hd_canned_responses",
  checklist: "hd_checklist_templates",
};

export interface DeletedBy {
  id: number | null;
  name: string;
}

interface Links {
  /** A request type: its groups (1.41.0: or a workflow's, who may start it), the schedules that file it, its place in the customer portal. */
  groups?: number[];
  recurring?: number[];
  portal?: { at: number; entry: unknown };
  /** A workflow: the request types that start it. */
  request_types?: number[];
  /** A canned response: who used it when, for its count. */
  uses?: [user: number | null, ticket: number | null, at: string][];
  /** 1.40.0, a checklist: the copies on tickets that came from it, for its count. */
  copies?: number[];
}

interface Row {
  id: number;
  kind: DeletedSettingKind;
  item_id: number;
  title: string;
  data: Record<string, unknown>;
  links: Links;
  owner_id: number | null;
  deleted_by: number | null;
  deleted_by_name: string;
  deleted_at: string;
}

const idsOf = async (client: PoolClient, sql: string, params: unknown[]) => (await hq<{ id: number }>(sql, params, client)).map((r) => r.id);

/**
 * Delete one, keeping what it takes to put it back, in the caller's
 * transaction. The number of the kept copy; null when there is no such row.
 */
export async function deleteSettingTx(client: PoolClient, kind: DeletedSettingKind, id: number, by?: DeletedBy, out?: { portal?: PortalPruneResult | null }): Promise<number | null> {
  const table = TABLE[kind];
  const row = await hqOne<{ data: Record<string, unknown> }>(`SELECT to_jsonb(x) AS data FROM ${table} x WHERE id = $1 FOR UPDATE`, [id], client);
  if (!row) return null;
  const links: Links = {};
  if (kind === "request_type") {
    links.groups = await idsOf(client, "SELECT group_id AS id FROM hd_request_type_groups WHERE request_type_id = $1", [id]);
    links.recurring = await idsOf(client, "SELECT id FROM hd_recurring WHERE request_type_id = $1", [id]);
    links.portal = (await readPortalTypeTx(client, id)) ?? undefined;
    await client.query(
      "INSERT INTO hd_request_types_gone (request_type_id, title, form) SELECT id, title, form FROM hd_request_types WHERE id = $1 ON CONFLICT (request_type_id) DO UPDATE SET title = excluded.title, form = excluded.form",
      [id]
    );
    await client.query("UPDATE hd_tickets SET former_request_type_id = $1, request_type_id = NULL WHERE request_type_id = $1", [id]);
  } else if (kind === "workflow") {
    links.request_types = await idsOf(client, "SELECT id FROM hd_request_types WHERE workflow_id = $1", [id]);
    links.groups = await idsOf(client, "SELECT group_id AS id FROM hd_workflow_start_groups WHERE workflow_id = $1", [id]); // 1.41.0: who may start it
    await client.query("UPDATE hd_workflow_runs SET former_workflow_id = $1, workflow_id = NULL WHERE workflow_id = $1", [id]);
  } else if (kind === "canned") {
    const uses = await hq<{ user_id: number | null; ticket_id: number | null; at: string }>("SELECT user_id, ticket_id, used_at AS at FROM hd_canned_uses WHERE canned_id = $1 ORDER BY used_at DESC LIMIT 2000", [id], client);
    links.uses = uses.map((u) => [u.user_id, u.ticket_id, u.at]);
  } else if (kind === "checklist") {
    links.copies = await idsOf(client, "SELECT id FROM hd_ticket_checklists WHERE template_id = $1 ORDER BY id DESC LIMIT 20000", [id]);
  }
  const kept = await hqOne<{ id: number }>(
    `INSERT INTO hd_deleted_settings (kind, item_id, title, data, links, owner_id, deleted_by, deleted_by_name)
     VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6, $7, $8)
     ON CONFLICT (kind, item_id) DO UPDATE SET title = excluded.title, data = excluded.data, links = excluded.links, owner_id = excluded.owner_id,
       deleted_by = excluded.deleted_by, deleted_by_name = excluded.deleted_by_name, deleted_at = now()
     RETURNING id`,
    [kind, id, String(row.data.title ?? row.data.name ?? ""), JSON.stringify(row.data), JSON.stringify(links), (row.data.owner_id as number | null) ?? null, by?.id ?? null, (by?.name ?? "").slice(0, 200)],
    client
  );
  await client.query(`DELETE FROM ${table} WHERE id = $1`, [id]);
  if (kind === "request_type") {
    const pruned = await prunePortalSettingsTx(client);
    if (out) out.portal = pruned;
  }
  return kept!.id;
}

// --- Who -------------------------------------------------------------------------------

/** May this person put this one back (and see that it was deleted)? What deleting it takes, asked of the row as it was. */
export async function mayManageDeleted(user: SessionUser, row: Pick<Row, "kind" | "data">): Promise<boolean> {
  const d = { owner_id: (row.data.owner_id as number | null) ?? null, team_id: (row.data.team_id as number | null) ?? null, desk_department_id: (row.data.desk_department_id as number | null) ?? null };
  if (d.owner_id && d.owner_id !== user.id) return false;
  const { hdCan } = await import("./roles");
  const { deskDepartmentAccess, mayManageDept, DESK_DEPARTMENT_FEATURE_CAPS } = await import("./desk-departments");
  if (row.kind === "macro") {
    const { macroManageable } = await import("./macros");
    return macroManageable(user, await deskDepartmentAccess(user, "macros"), d);
  }
  if (row.kind === "canned") {
    const { mayManageCanned } = await import("./canned");
    return mayManageCanned(user, d, await deskDepartmentAccess(user, "canned"));
  }
  const feature = row.kind === "automation" ? "automations" : row.kind === "request_type" ? "request_types" : row.kind === "checklist" ? "checklists" : "workflows";
  let may = await hdCan(user, "departments.manage");
  for (const cap of DESK_DEPARTMENT_FEATURE_CAPS[feature]) may ||= await hdCan(user, cap);
  return may && mayManageDept(await deskDepartmentAccess(user, feature), d.desk_department_id);
}

const COLS = "id, kind, item_id, title, data, links, owner_id, deleted_by, deleted_by_name, deleted_at";
const KEPT = `deleted_at > now() - interval '${DELETED_SETTING_DAYS} days'`;

const listed = (r: Row): DeletedSetting => ({
  id: r.id,
  kind: r.kind,
  item_id: r.item_id,
  title: r.title,
  deleted_by_name: r.deleted_by_name,
  deleted_at: r.deleted_at,
  days_left: Math.max(1, Math.ceil((Date.parse(r.deleted_at) + DELETED_SETTING_DAYS * 86_400_000 - Date.now()) / 86_400_000)),
});

/** The ones of a kind this person may put back, latest first. */
export async function listDeletedSettings(user: SessionUser, kind: DeletedSettingKind): Promise<DeletedSetting[]> {
  const rows = await hq<Row>(
    `SELECT id, kind, item_id, title, jsonb_build_object('owner_id', data->'owner_id', 'team_id', data->'team_id', 'desk_department_id', data->'desk_department_id') AS data,
            '{}'::jsonb AS links, owner_id, deleted_by, deleted_by_name, deleted_at
       FROM hd_deleted_settings WHERE kind = $1 AND (owner_id IS NULL OR owner_id = $2) AND ${KEPT} ORDER BY deleted_at DESC, id DESC LIMIT 200`,
    [kind, user.id]
  );
  // The answer depends only on where it was shared, so it is asked once per place.
  const known = new Map<string, boolean>();
  const mine: DeletedSetting[] = [];
  for (const r of rows) {
    const key = JSON.stringify([r.data.owner_id, r.data.team_id, r.data.desk_department_id]);
    if (!known.has(key)) known.set(key, await mayManageDeleted(user, r));
    if (known.get(key)) mine.push(listed(r));
  }
  return mine;
}

// --- Putting back -----------------------------------------------------------------------

export type RestoreOutcome =
  | { ok: true; kind: DeletedSettingKind; id: number; title: string; /** It came back switched off. */ off: boolean; /** Its address name was taken, so it has another. */ slug?: string }
  | { ok: false; status: 404 | 409; error: string };

const GONE: RestoreOutcome = { ok: false, status: 404, error: "It isn't kept any more." };

/** `undo`: from the notice, by whoever deleted it a moment ago: exactly as it was. */
export async function restoreDeletedSetting(user: SessionUser, keptId: number, opts: { undo?: boolean } = {}): Promise<RestoreOutcome> {
  const seen = await hqOne<Row>(`SELECT ${COLS} FROM hd_deleted_settings WHERE id = $1 AND ${KEPT}`, [keptId]);
  if (!seen || !(await mayManageDeleted(user, seen))) return GONE;
  try {
    return await withTx(async (client): Promise<RestoreOutcome> => {
      // A rule names categories: the list stays as it is until it is back (as when one is saved).
      if (seen.kind === "automation") await client.query((await import("./categories")).CATEGORY_LIST_SHARED_LOCK_SQL);
      const r = await hqOne<Row>(`DELETE FROM hd_deleted_settings WHERE id = $1 RETURNING ${COLS}`, [keptId], client);
      if (!r) return GONE;
      const { kind, item_id: id, links } = r;
      const table = TABLE[kind];
      const data = { ...r.data };
      const there = async (t: string, ref: unknown) => !!(await hqOne(`SELECT 1 FROM ${t} WHERE id = $1`, [ref], client));

      // What it belonged to must still be there. Without its team a macro would be everyone's, and without
      // its desk department it would be every department's: never wider than it was.
      if (data.desk_department_id && !(await there("hd_desk_departments", data.desk_department_id))) throw new CantRestore("Its desk department was deleted, so it can't be put back.");
      if (data.team_id && !(await there("hd_teams", data.team_id))) {
        if (kind !== "request_type") throw new CantRestore("Its team was deleted, so it can't be put back.");
        data.team_id = null; // As for any type whose team goes: the rules decide.
      }
      for (const col of ["created_by", "draft_by"]) if (data[col] && !(await there("users", data[col]))) data[col] = null;
      if (data.workflow_id && !(await there("hd_workflows", data.workflow_id))) data.workflow_id = null;

      const asItWas = !!opts.undo && r.deleted_by === user.id && Date.now() - Date.parse(r.deleted_at) < UNDO_TOKEN_MS;
      const off = !asItWas && (kind === "automation" || kind === "request_type") && data.active === 1;
      if (off) data.active = 0;

      let slug: string | undefined;
      if (typeof data.slug === "string") {
        const base = data.slug;
        for (let n = 2; await hqOne(`SELECT 1 FROM ${table} WHERE slug = $1`, [data.slug], client); n++) data.slug = `${base.slice(0, 56)}-${n}`;
        if (data.slug !== base) slug = data.slug as string;
      }

      // A checklist is added to new requests of the types it still may be: one deleted since, or moved to another
      // desk department, is left out.
      if (kind === "checklist" && Array.isArray(data.request_type_ids) && data.request_type_ids.length) {
        data.request_type_ids = await idsOf(client, "SELECT id FROM hd_request_types WHERE id = ANY($1::int[]) AND ($2::int IS NULL OR desk_department_id IS NULL OR desk_department_id = $2)", [data.request_type_ids, data.desk_department_id ?? null]);
      }

      // The columns the table has now that the copy has too; a column added since takes its default.
      const cols = (await hq<{ c: string }>("SELECT quote_ident(column_name) AS c, column_name AS n FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1 AND column_name = ANY($2::text[]) ORDER BY ordinal_position", [table, Object.keys(data)], client)).map((c) => c.c);
      await client.query(`INSERT INTO ${table} (${cols.join(", ")}) OVERRIDING SYSTEM VALUE SELECT ${cols.join(", ")} FROM jsonb_populate_record(NULL::${table}, $1::jsonb)`, [JSON.stringify(data)]);
      // 1.44.0: what a quiet rule had done went with it, so it starts again with the tickets that go quiet from now on.
      if (kind === "automation") await client.query("UPDATE hd_automations SET quiet_from = now() WHERE id = $1 AND event = 'ticket_quiet'", [id]);

      if (kind === "request_type") {
        await client.query("INSERT INTO hd_request_type_groups (request_type_id, group_id) SELECT $1, g.id FROM groups g WHERE g.id = ANY($2::int[]) ON CONFLICT DO NOTHING", [id, links.groups ?? []]);
        await client.query("UPDATE hd_recurring SET request_type_id = $1 WHERE id = ANY($2::int[]) AND request_type_id IS NULL", [id, links.recurring ?? []]);
        await client.query("UPDATE hd_tickets SET request_type_id = COALESCE(request_type_id, $1), former_request_type_id = NULL WHERE former_request_type_id = $1", [id]);
        await client.query("DELETE FROM hd_request_types_gone WHERE request_type_id = $1", [id]);
        if (links.portal) await restorePortalTypeTx(client, id, links.portal);
      } else if (kind === "workflow") {
        await client.query(
          `UPDATE hd_request_types rt SET workflow_id = w.id FROM hd_workflows w
            WHERE w.id = $1 AND rt.id = ANY($2::int[]) AND rt.workflow_id IS NULL AND (w.desk_department_id IS NULL OR w.desk_department_id = rt.desk_department_id)`,
          [id, links.request_types ?? []]
        );
        await client.query("INSERT INTO hd_workflow_start_groups (workflow_id, group_id) SELECT $1, g.id FROM groups g WHERE g.id = ANY($2::int[]) ON CONFLICT DO NOTHING", [id, links.groups ?? []]);
        await client.query("UPDATE hd_workflow_runs SET workflow_id = COALESCE(workflow_id, $1), former_workflow_id = NULL WHERE former_workflow_id = $1", [id]);
      } else if (kind === "checklist") {
        await client.query("UPDATE hd_ticket_checklists SET template_id = $1 WHERE id = ANY($2::int[]) AND template_id IS NULL", [id, links.copies ?? []]);
      } else if (kind === "canned" && links.uses?.length) {
        await client.query(
          `INSERT INTO hd_canned_uses (canned_id, user_id, ticket_id, used_at)
           SELECT $1, u.id, t.id, x.at FROM unnest($2::int[], $3::int[], $4::timestamptz[]) AS x(user_id, ticket_id, at)
             LEFT JOIN users u ON u.id = x.user_id LEFT JOIN hd_tickets t ON t.id = x.ticket_id`,
          [id, links.uses.map((u) => u[0]), links.uses.map((u) => u[1]), links.uses.map((u) => u[2])]
        );
      }
      return { ok: true, kind, id, title: r.title, off, ...(slug ? { slug } : {}) };
    });
  } catch (e) {
    if (e instanceof CantRestore) return { ok: false, status: 409, error: e.message };
    throw e;
  }
}

class CantRestore extends Error {}

// --- After 30 days ------------------------------------------------------------------------

let lastPurge = 0;

/** Forget the ones deleted 30 days ago (lib/periodic, at most hourly per process). How many went. */
export async function purgeDeletedSettings(opts: { force?: boolean } = {}): Promise<number> {
  if (!opts.force && Date.now() - lastPurge < 3_600_000) return 0;
  lastPurge = Date.now();
  const gone = await hq<{ kind: DeletedSettingKind }>(`DELETE FROM hd_deleted_settings WHERE NOT (${KEPT}) RETURNING kind`);
  if (gone.length) {
    const counts: Record<string, number> = {};
    for (const g of gone) counts[g.kind] = (counts[g.kind] ?? 0) + 1;
    const { audit, actorFrom } = await import("../audit");
    await audit({ actor: actorFrom(null), action: "helpdesk.deleted_settings.purged", targetType: "helpdesk_settings", targetLabel: "Deleted desk settings", details: { count: gone.length, days: DELETED_SETTING_DAYS, ...counts } });
  }
  return gone.length;
}
