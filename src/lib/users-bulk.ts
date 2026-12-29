// Several users at once (1.29.14; Settings → Users): set a role, disable, add
// to a group. Each account goes through what one change goes through
// (lib/db updateUser with its last-administrator check, the audit log), one
// after the other, so the rules are the same and the last administrator is
// always left. The person's own account is never changed by it. Undo puts
// back exactly what was there, and leaves alone whoever was changed since.
//
// Callers check the rights (the route). Server-only.

import "server-only";
import { audit, actorFrom } from "./audit";
import { LastAdminError } from "./authz";
import { deleteUserSessions, getUserById, pool, reconcilePoliciesForGroup, updateUser, type Group } from "./db";
import { closedSince, dbNow, enableAsBefore, type ClosedRow } from "./take-back";
import type { Role, SessionUser, User } from "./types";
import { openUndo, sealUndo } from "./undo-token";
import type { UsersBulkResult } from "./users-bulk-shared";

type Undo =
  | { of: "role"; to: Role; people: [id: number, from: Role][] }
  | { of: "disable"; people: [id: number, closed: ClosedRow[]][] }
  | { of: "group"; group: number; people: number[] };

const nameOf = (u: User) => u.name || u.username;

async function people(ids: number[]): Promise<User[]> {
  const out: User[] = [];
  for (const id of ids) {
    const u = await getUserById(id);
    // A helpdesk token's or CompassDocs support's own account is nobody's to change here (listUsers leaves them out).
    if (u && (u.status as string) !== "service") out.push(u);
  }
  return out;
}

const auditOne = (admin: SessionUser, ip: string | null, action: string, u: User, details: Record<string, unknown> = {}) =>
  audit({ actor: actorFrom(admin), action, targetType: "user", targetId: u.id, targetLabel: u.username, details: { ...details, bulk: true }, ip });

/** Take rights away or give them, as PATCH /api/admin/users/[id] does. The reason it can't be, or undefined. */
async function setRole(u: User, role: Role): Promise<string | undefined> {
  try {
    await updateUser(u.id, { role }, { guardLastAdmin: u.role === "admin" && role !== "admin" });
  } catch (e) {
    if (e instanceof LastAdminError) return e.message;
    throw e;
  }
}

export async function setRoles(admin: SessionUser, ids: number[], role: Role, ip: string | null): Promise<UsersBulkResult> {
  const out: UsersBulkResult = { changed: 0, same: 0, skipped: [] };
  const was: [number, Role][] = [];
  for (const u of await people(ids)) {
    if (u.id === admin.id) out.skipped.push({ name: nameOf(u), reason: "you can't change your own role here." });
    else if (u.role === role) out.same++;
    else {
      const refused = await setRole(u, role);
      if (refused) {
        out.skipped.push({ name: nameOf(u), reason: refused });
        continue;
      }
      out.changed++;
      was.push([u.id, u.role]);
      await auditOne(admin, ip, "user.role_change", u, { from: u.role, to: role });
    }
  }
  if (was.length) out.undo = sealUndo("users.bulk", admin.id, { of: "role", to: role, people: was } satisfies Undo);
  return out;
}

export async function disableUsers(admin: SessionUser, ids: number[], ip: string | null): Promise<UsersBulkResult> {
  const out: UsersBulkResult = { changed: 0, same: 0, skipped: [] };
  const was: [number, ClosedRow[]][] = [];
  for (const u of await people(ids)) {
    if (u.id === admin.id) out.skipped.push({ name: nameOf(u), reason: "you can't disable your own account here." });
    else if (u.status === "disabled") out.same++;
    else {
      const since = await dbNow();
      try {
        await updateUser(u.id, { status: "disabled" }, { guardLastAdmin: true });
      } catch (e) {
        if (!(e instanceof LastAdminError)) throw e;
        out.skipped.push({ name: nameOf(u), reason: e.message });
        continue;
      }
      await deleteUserSessions(u.id);
      out.changed++;
      was.push([u.id, await closedSince(u.id, since)]);
      await auditOne(admin, ip, "user.disable", u);
    }
  }
  if (was.length) out.undo = sealUndo("users.bulk", admin.id, { of: "disable", people: was } satisfies Undo);
  return out;
}

export async function addUsersToGroup(admin: SessionUser, ids: number[], group: Group, ip: string | null): Promise<UsersBulkResult> {
  const found = await people(ids);
  const { rows } = await pool().query<{ user_id: number }>(
    "INSERT INTO group_members (group_id, user_id) SELECT $1, u.id FROM users u WHERE u.id = ANY($2::int[]) ON CONFLICT DO NOTHING RETURNING user_id",
    [group.id, found.map((u) => u.id)]
  );
  const added = new Set(rows.map((r) => r.user_id));
  if (added.size) await groupChanged(group.id);
  for (const u of found) {
    if (added.has(u.id)) await auditGroup(admin, ip, "group.member_add", group, u);
  }
  return {
    changed: added.size,
    same: found.length - added.size,
    skipped: [],
    ...(added.size ? { undo: sealUndo("users.bulk", admin.id, { of: "group", group: group.id, people: [...added] } satisfies Undo) } : {}),
  };
}

// The policies the group reaches follow, once for everyone (lib/db addGroupMember does it per person).
const groupChanged = (id: number) => reconcilePoliciesForGroup(id).catch((e) => console.error("[ack] could not reconcile the group's policies:", e));

const auditGroup = (admin: SessionUser, ip: string | null, action: string, group: Pick<Group, "id" | "name">, u: User, details: Record<string, unknown> = {}) =>
  audit({ actor: actorFrom(admin), action, targetType: "group", targetId: group.id, targetLabel: group.name, details: { user: u.username, ...details, bulk: true }, ip });

/** What an Undo is of, so the route can ask for that right before anything happens. */
export function usersUndoOf(admin: SessionUser, token: unknown): Undo | null {
  return openUndo<Undo>(token, "users.bulk", admin.id);
}

export async function undoUsersBulk(admin: SessionUser, was: Undo, ip: string | null): Promise<UsersBulkResult> {
  const out: UsersBulkResult = { changed: 0, same: 0, skipped: [] };
  const since = "changed since, so left as it is.";
  if (was.of === "group") {
    const group = (await pool().query<Group>("SELECT * FROM groups WHERE id = $1", [was.group])).rows[0];
    if (!group) return out;
    const { rows } = await pool().query<{ user_id: number }>("DELETE FROM group_members WHERE group_id = $1 AND user_id = ANY($2::int[]) RETURNING user_id", [group.id, was.people]);
    const gone = new Set(rows.map((r) => r.user_id));
    if (gone.size) await groupChanged(group.id);
    for (const u of await people([...gone])) await auditGroup(admin, ip, "group.member_remove", group, u, { undo: true });
    out.changed = gone.size;
    return out;
  }
  if (was.of === "disable") {
    const closed = new Map(was.people);
    for (const u of await people([...closed.keys()])) {
      const reopened = await enableAsBefore(u.id, closed.get(u.id)!);
      if (reopened === null) {
        out.same++;
        continue;
      }
      out.changed++;
      await auditOne(admin, ip, "user.enable", u, { undo: true, policies_reopened: reopened });
    }
    return out;
  }
  const from = new Map(was.people);
  for (const u of await people([...from.keys()])) {
    const role = from.get(u.id)!;
    const refused = u.id === admin.id || u.role !== was.to ? since : await setRole(u, role);
    if (refused) {
      out.skipped.push({ name: nameOf(u), reason: refused });
      continue;
    }
    out.changed++;
    await auditOne(admin, ip, "user.role_change", u, { from: was.to, to: role, undo: true });
  }
  return out;
}
