// Helpdesk 1.41.0: who can start workflows from the desk.
//
// The desk has one list of groups (Desk settings → Workflows). A workflow
// follows it ("Same as the desk"), has a list of its own, or is for desk
// Admins only. Being in a listed group is the right, whatever the person's
// desk role; they still need a desk role, because without one they can't
// open the desk. Membership is read each time, never kept.
//
//   governed   the desk's list has been set, or the workflow doesn't follow
//              it: only its groups and desk Admins start it, by every way
//              there is (Start a workflow on the desk, a ticket's … menu,
//              New ticket's Request type, a Claude suggestion)
//   not        no list yet (every desk until an admin sets one): a ticket's
//              … menu, New ticket and Claude go by the desk role's "Start a
//              workflow" (workflows.start) exactly as before 1.41.0, and the
//              desk-wide Start a workflow is desk Admins' alone
//
// A list stays set when its groups are deleted: it then names nobody, and
// only desk Admins start workflows. It never falls back to the roles by
// itself, which would let in more people than the admin chose. Saving it
// empty is what goes back.
//
// Changing the desk's list takes the right to edit workflows
// (workflows.manage); on a desk with several desk departments it covers all
// of them, so a desk Admin's (mayEditDeskList). A workflow's own list takes
// the right to edit that workflow.
//
// Server-only.

import "server-only";
import type { PoolClient } from "pg";
import type { Role } from "../types";
import { hq, hqOne, withTx, type HdQueryable } from "./db-core";
import type { HdStartBy } from "./workflow-start-shared";

type U = { id: number; role: Role };

/** '1' once an admin has chosen groups for the desk (hd_workflow_start_groups rows with no workflow). */
export const DESK_START_LIST_KEY = "helpdesk_workflow_start_list";
export const START_GROUPS_MAX = 100;

/** What one person's groups give them. */
export interface StartLists {
  /** The desk has a list. */
  listSet: boolean;
  /** They are in one of its groups. */
  inList: boolean;
  /** Workflows with a list of their own naming one of their groups. */
  own: Set<number>;
}

export interface Starter extends StartLists {
  /** Has a desk role. */
  agent: boolean;
  /** Desk Admin. */
  admin: boolean;
}

/** The lists as they are now. With `client`, inside the caller's transaction. */
export async function startListsFor(userId: number, client?: HdQueryable): Promise<StartLists> {
  const r = await hqOne<{ list_set: boolean; in_list: boolean; own: number[] | null }>(
    `SELECT coalesce((SELECT value = '1' FROM settings WHERE key = $2), false) AS list_set,
            coalesce(bool_or(s.workflow_id IS NULL), false) AS in_list,
            array_agg(DISTINCT s.workflow_id) FILTER (WHERE s.workflow_id IS NOT NULL) AS own
       FROM hd_workflow_start_groups s JOIN group_members m ON m.group_id = s.group_id AND m.user_id = $1`,
    [userId, DESK_START_LIST_KEY],
    client
  );
  return { listSet: !!r?.list_set, inList: !!r?.in_list, own: new Set((r?.own ?? []).map(Number)) };
}

export async function starterOf(user: U): Promise<Starter> {
  const [{ isAgent, isHelpdeskAdmin }, lists] = await Promise.all([import("./access"), startListsFor(user.id)]);
  const [agent, admin] = await Promise.all([isAgent(user), isHelpdeskAdmin(user)]);
  return { ...lists, agent, admin };
}

/**
 * Why this person may start that workflow: as a desk Admin or by a listed
 * group (a list applies), or "role" (no list applies: the desk role
 * decides, and only a desk Admin starts it without a ticket). Null: a list
 * applies and they are not on it, or they can't open the desk.
 */
export function startRight(s: Starter, w: { id: number; start_by?: HdStartBy | null }): "admin" | "listed" | "role" | null {
  if (!s.agent) return null;
  const by = w.start_by ?? "desk";
  if (by === "desk" && !s.listSet) return "role";
  if (s.admin) return "admin";
  if (by === "desk") return s.inList ? "listed" : null;
  return by === "groups" && s.own.has(w.id) ? "listed" : null;
}

/** May they start it with no ticket to start from? */
export function startsFromDesk(s: Starter, w: { id: number; start_by?: HdStartBy | null }): boolean {
  const right = startRight(s, w);
  return right === "admin" || right === "listed" || (right === "role" && s.admin);
}

/** Is there anything they could start with no ticket (the desk's button)? */
export const mayStartOnDesk = (s: Starter): boolean => s.agent && (s.admin || s.inList || s.own.size > 0);

/** May they be offered Start a workflow on a ticket of this team? Each workflow is checked again on its own. */
export async function mayStartFromTicket(user: U, teamId: number | null, starter?: Starter): Promise<boolean> {
  const s = starter ?? (await starterOf(user));
  if (mayStartOnDesk(s)) return true;
  if (!s.agent) return false;
  // With a desk list every workflow goes by a list, so the role gives nothing.
  if (s.listSet) return false;
  const { hdCan } = await import("./roles");
  return hdCan(user, "workflows.start", { teamId });
}

// --- The lists, for the people who set them ---------------------------------------------

export interface StartGroup {
  id: number;
  name: string;
  /** Active accounts in it. */
  members: number;
  /** Of those, how many have no desk role, so being listed gives them nothing yet. */
  no_desk: number;
}

/** Every group of the workspace, with how many of its people can't open the desk. */
export async function startGroups(): Promise<StartGroup[]> {
  const desk = await (await import("./roles-agents")).deskAgentIds();
  return hq<StartGroup>(
    `SELECT g.id, g.name, count(u.id)::int AS members, (count(u.id) FILTER (WHERE NOT (u.id = ANY($1::int[]))))::int AS no_desk
       FROM groups g LEFT JOIN group_members m ON m.group_id = g.id LEFT JOIN users u ON u.id = m.user_id AND u.status = 'active'
      GROUP BY g.id ORDER BY lower(g.name), g.id`,
    [desk]
  );
}

export async function deskStartList(client?: HdQueryable): Promise<{ set: boolean; group_ids: number[] }> {
  const r = await hqOne<{ set: boolean; ids: number[] | null }>(
    `SELECT coalesce((SELECT value = '1' FROM settings WHERE key = $1), false) AS set,
            (SELECT array_agg(group_id ORDER BY group_id) FROM hd_workflow_start_groups WHERE workflow_id IS NULL) AS ids`,
    [DESK_START_LIST_KEY],
    client
  );
  return { set: !!r?.set, group_ids: (r?.ids ?? []).map(Number) };
}

/** Each workflow's own choice, by id. */
export async function workflowStartRules(ids?: number[]): Promise<Map<number, { start_by: HdStartBy; group_ids: number[] }>> {
  const rows = await hq<{ id: number; start_by: HdStartBy; ids: number[] | null }>(
    `SELECT w.id, w.start_by, (SELECT array_agg(s.group_id ORDER BY s.group_id) FROM hd_workflow_start_groups s WHERE s.workflow_id = w.id) AS ids
       FROM hd_workflows w WHERE $1::int[] IS NULL OR w.id = ANY($1::int[])`,
    [ids ?? null]
  );
  return new Map(rows.map((r) => [r.id, { start_by: r.start_by, group_ids: (r.ids ?? []).map(Number) }]));
}

/** Group ids as sent: whole, known, no more than the list takes. */
export async function checkGroupIds(raw: unknown): Promise<{ ok: true; value: number[] } | { ok: false; error: string }> {
  if (!Array.isArray(raw) || raw.some((x) => !Number.isInteger(x) || (x as number) <= 0)) return { ok: false, error: "Send group_ids: a list of group ids." };
  const ids = [...new Set(raw as number[])];
  if (ids.length > START_GROUPS_MAX) return { ok: false, error: `At most ${START_GROUPS_MAX} groups.` };
  const known = new Set((await hq<{ id: number }>("SELECT id FROM groups WHERE id = ANY($1::int[])", [ids])).map((g) => g.id));
  return ids.every((id) => known.has(id)) ? { ok: true, value: ids } : { ok: false, error: "One of those groups no longer exists. Reload and choose again." };
}

async function writeGroups(client: PoolClient, workflowId: number | null, ids: number[]): Promise<void> {
  await client.query("DELETE FROM hd_workflow_start_groups WHERE workflow_id IS NOT DISTINCT FROM $1::int", [workflowId]);
  await client.query("INSERT INTO hd_workflow_start_groups (workflow_id, group_id) SELECT $1::int, g.id FROM groups g WHERE g.id = ANY($2::int[])", [workflowId, ids]);
}

/** Set the desk's list; an empty one takes it away (today's roles decide again). Answers what it was. */
export async function saveDeskStartList(ids: number[]): Promise<{ set: boolean; group_ids: number[] }> {
  return withTx(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('hd_workflow_start_groups'))");
    const before = await deskStartList(client);
    await writeGroups(client, null, ids);
    await client.query("INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [DESK_START_LIST_KEY, ids.length ? "1" : "0"]);
    return before;
  });
}

/** Set one workflow's choice; its groups are kept only for "groups". False when it is gone. */
export async function saveWorkflowStartRule(id: number, by: HdStartBy, ids: number[]): Promise<boolean> {
  return withTx(async (client) => {
    const r = await client.query("UPDATE hd_workflows SET start_by = $2 WHERE id = $1", [id, by]);
    if (!r.rowCount) return false;
    await writeGroups(client, id, by === "groups" ? ids : []);
    return true;
  });
}

/** A copy of a workflow is for the people the original is for. */
export async function copyStartRule(fromId: number, toId: number): Promise<void> {
  const r = (await workflowStartRules([fromId])).get(fromId);
  if (r && r.start_by !== "desk") await saveWorkflowStartRule(toId, r.start_by, r.group_ids);
}

/** The desk's list covers every desk department: a desk Admin's, or, with one department, anyone's who edits workflows. */
export async function mayEditDeskList(user: U): Promise<boolean> {
  const { hdCan } = await import("./roles");
  if (await hdCan(user, "settings.manage")) return true;
  if (!(await hdCan(user, "workflows.manage"))) return false;
  return Number((await hqOne<{ n: number }>("SELECT count(*)::int AS n FROM hd_desk_departments"))?.n ?? 0) <= 1;
}

/** Who can start each workflow from the desk, in words (the connector's hd_list_workflows). */
export async function startersInWords(): Promise<(id: number) => string> {
  const [list, rules, groups] = await Promise.all([deskStartList(), workflowStartRules(), hq<{ id: number; name: string }>("SELECT id, name FROM groups")]);
  const names = new Map(groups.map((g) => [g.id, g.name]));
  const say = (ids: number[]) => (ids.length ? `desk Admins and these groups: ${ids.map((i) => names.get(i) ?? "").filter(Boolean).join(", ")}` : "desk Admins only");
  return (id) => {
    const r = rules.get(id);
    if (r && r.start_by !== "desk") return say(r.start_by === "groups" ? r.group_ids : []);
    return list.set ? say(list.group_ids) : "desk Admins; from a ticket, anyone whose desk role can start workflows";
  };
}

/** "IT, People team" for the audit. */
export async function groupNames(ids: readonly number[]): Promise<string[]> {
  return (await hq<{ name: string }>("SELECT name FROM groups WHERE id = ANY($1::int[]) ORDER BY lower(name)", [[...ids]])).map((g) => g.name);
}
