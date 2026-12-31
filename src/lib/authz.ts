// The authorization engine: resolve what a principal may do, and prove why.
//
// Model, deliberately small:
//   - Roles hold permissions. Assignments bind a role to a subject (a user, or
//     a group they belong to) at a scope (global, or one space).
//   - Effective permissions are the UNION of every assignment that applies.
//   - There are no deny rules, no hierarchy, and no wildcards. A permission is
//     held or it is not. Deny precedence is where these systems become
//     impossible to reason about at 2am; the restrictive posture is available
//     by granting narrowly instead.
//   - `admin` is not special to the checker. The Administrator preset simply
//     holds nearly every key, and can be edited like any other role.
//
// Unknown permission keys — a downgrade reading rows written by a newer build —
// are ignored, so an unrecognised grant denies rather than allows.
//
// Server-only.

import "server-only";
import { cache } from "react";
import { pool } from "./db";
import { AUTHORING_IMPLIES, isPermissionKey, permission } from "./permissions";
import type { PermissionKey } from "./permissions";
import { supportPermissionAllowed, type SupportLevel } from "./support-policy";

/**
 * Is the legacy role ladder still the enforcement authority?
 *
 * The break-glass for the 0.93 flip. If a workspace hits an authorization edge
 * we did not foresee — role assignments lost to a partial restore, say — an
 * operator sets COMPASSDOCS_AUTHZ_LEGACY=1 and restarts to get the pre-0.93
 * behaviour back. Deliberately an environment variable and not a setting: the
 * failure mode it exists for is "nobody can sign in to change the setting".
 */
export function legacyAuthzEnforcement(): boolean {
  return process.env.COMPASSDOCS_AUTHZ_LEGACY === "1";
}

/** Everything a principal holds, resolved once and then queried in memory. */
export interface Grants {
  userId: number;
  /** Permissions held everywhere. */
  global: Set<PermissionKey>;
  /** Permissions held only within specific spaces: permission → space ids. */
  perSpace: Map<PermissionKey, Set<number>>;
}

interface GrantRow {
  permission: string;
  scope_type: string;
  space_id: number | null;
  role_name: string;
  via_group: string | null;
  /** 1.21.4: the level of the support session this account is (lib/support), else null. */
  support_level?: string | null;
}

/**
 * One query per request. Joins the user's direct assignments and the ones they
 * inherit through group membership, and returns the permission rows plus enough
 * provenance for the explainer below.
 */
async function grantRows(userId: number): Promise<GrantRow[]> {
  const { rows } = await pool().query<GrantRow>(
    `SELECT rp.permission, ra.scope_type, ra.space_id, r.name AS role_name, g.name AS via_group,
            (SELECT ss.level FROM support_sessions ss WHERE ss.principal_id = $1 LIMIT 1) AS support_level
       FROM role_assignments ra
       JOIN roles r ON r.id = ra.role_id
       JOIN role_permissions rp ON rp.role_id = ra.role_id
       LEFT JOIN groups g ON g.id = ra.group_id
      WHERE ra.user_id = $1
         OR ra.group_id IN (SELECT group_id FROM group_members WHERE user_id = $1)`,
    [userId]
  );
  return withImplied(rows);
}

/** The rows, plus what "Author in space" (or in every space) carries with it, from the same role at the same scope. */
function withImplied(rows: GrantRow[]): GrantRow[] {
  const at = (r: GrantRow, key: string) => JSON.stringify([key, r.scope_type, r.space_id, r.role_name, r.via_group]);
  const seen = new Set(rows.map((r) => at(r, r.permission)));
  const out = [...rows];
  for (const r of rows) {
    if (r.permission !== "space.author" && r.permission !== "space.author_all") continue;
    for (const key of AUTHORING_IMPLIES) {
      if (seen.has(at(r, key))) continue;
      seen.add(at(r, key));
      out.push({ ...r, permission: key });
    }
  }
  return out;
}

/**
 * Resolve everything a principal holds, once per request.
 *
 * Wrapped in React's `cache()` because authorization moved onto the hot path in
 * 0.93: the API guard resolves grants, the page guard resolves grants, and the
 * session builder derives capabilities from them. Without deduplication a
 * single page render would run this query three or four times for the same
 * user. `cache()` is scoped to one request, so there is no staleness window —
 * a permission edit applies to the next request, not the next restart.
 */
export const grantsFor = cache(resolveGrants);

async function resolveGrants(userId: number): Promise<Grants> {
  const rows = await grantRows(userId);
  const global = new Set<PermissionKey>();
  const perSpace = new Map<PermissionKey, Set<number>>();
  // 1.21.4: a CompassDocs support session's account (lib/support) holds only
  // what lib/support-policy allows its level, whatever its role grants.
  const supportLevel = rows.find((r) => r.support_level)?.support_level;
  const level: SupportLevel | null = supportLevel === "admin" || supportLevel === "read_only" ? supportLevel : null;
  for (const r of rows) {
    if (!isPermissionKey(r.permission)) continue; // unknown key ⇒ no grant
    const key = r.permission as PermissionKey;
    if (level && !supportPermissionAllowed(level, key)) continue;
    if (r.scope_type === "global") {
      global.add(key);
    } else if (r.space_id !== null) {
      let set = perSpace.get(key);
      if (!set) perSpace.set(key, (set = new Set()));
      set.add(r.space_id);
    }
  }
  return { userId, global, perSpace };
}

/**
 * Does this principal hold `key`?
 *
 * `spaceId` is required for space-scoped permissions and rejected for the
 * others, so "did I remember to pass the space?" is a type-level question at
 * the call sites rather than a runtime accident. A space-scoped permission held
 * globally applies in every space.
 */
export function holds(g: Grants, key: PermissionKey, spaceId?: number): boolean {
  if (g.global.has(key)) return true;
  if (spaceId === undefined) return false;
  return g.perSpace.get(key)?.has(spaceId) === true;
}

/** The space ids in which this principal holds `key`, or "all". */
export function spacesWith(g: Grants, key: PermissionKey): "all" | number[] {
  if (g.global.has(key)) return "all";
  return [...(g.perSpace.get(key) ?? [])];
}

/** Held globally, or in at least one space. */
export function holdsAnywhere(g: Grants, key: PermissionKey): boolean {
  return g.global.has(key) || (g.perSpace.get(key)?.size ?? 0) > 0;
}

/**
 * The admission test an API guard applies.
 *
 * A guard runs before the route knows which space it is dealing with — the
 * document has not been loaded yet, and loading it first would mean doing
 * unauthenticated work. So for a space-scoped permission with no space in hand,
 * this admits a principal who holds it *somewhere* and leaves the narrowing to
 * the route's existing `SpaceScope` / `canEditSpace` checks, which is where
 * per-space filtering has always happened.
 *
 * That is the same shape as the ladder it replaces (the ladder was global too),
 * so the flip preserves behaviour rather than quietly widening it. When a route
 * does know its space it should pass `spaceId`, and this becomes exact.
 */
export function admits(g: Grants, key: PermissionKey, spaceId?: number): boolean {
  if (spaceId !== undefined) return holds(g, key, spaceId);
  if (permission(key).scope === "space") return holdsAnywhere(g, key);
  return holds(g, key);
}

// --- Explaining a decision -------------------------------------------------

export interface GrantExplanation {
  permission: PermissionKey;
  label: string;
  granted: boolean;
  /** Every assignment that confers it, in the order they were found. */
  via: { role: string; scope: string; group: string | null }[];
}

/**
 * "Why can Priya publish in Engineering?" — traces a decision back to the
 * assignments that produced it. Cheap now that grants are relational, and the
 * difference between an RBAC system people trust and one they fight.
 */
export async function explain(
  userId: number,
  key: PermissionKey,
  spaceId?: number
): Promise<GrantExplanation> {
  const rows = await grantRows(userId);
  const via = rows
    .filter((r) => r.permission === key)
    .filter((r) => r.scope_type === "global" || (spaceId !== undefined && r.space_id === spaceId))
    .map((r) => ({
      role: r.role_name,
      scope: r.scope_type === "global" ? "the whole workspace" : `this space`,
      group: r.via_group,
    }));
  return {
    permission: key,
    label: permission(key).label,
    granted: via.length > 0,
    via,
  };
}

/**
 * Everything a principal effectively holds, with provenance — the data behind
 * "show me what this person can actually do". One query, then grouped in
 * memory: the console needs the whole picture at once, and asking the database
 * 208 times to build a matrix would be absurd.
 */
export interface EffectivePermission {
  permission: PermissionKey;
  label: string;
  scope: "global" | number[];
  via: { role: string; group: string | null; spaceId: number | null }[];
}

export async function effectivePermissions(userId: number): Promise<EffectivePermission[]> {
  const rows = await grantRows(userId);
  const byKey = new Map<PermissionKey, EffectivePermission>();
  for (const r of rows) {
    if (!isPermissionKey(r.permission)) continue;
    const key = r.permission as PermissionKey;
    let e = byKey.get(key);
    if (!e) byKey.set(key, (e = { permission: key, label: permission(key).label, scope: [], via: [] }));
    if (r.scope_type === "global") e.scope = "global";
    else if (e.scope !== "global" && r.space_id !== null && !e.scope.includes(r.space_id)) {
      e.scope.push(r.space_id);
    }
    e.via.push({ role: r.role_name, group: r.via_group, spaceId: r.space_id });
  }
  return [...byKey.values()].sort((a, b) => a.permission.localeCompare(b.permission));
}

// --- The lockout guard -----------------------------------------------------

/**
 * The permission that defines "can still let everyone else back in". Typed as a
 * PermissionKey rather than inlined into the SQL below, so renaming it in the
 * catalog is a compile error here instead of a query that silently counts zero
 * and bricks the workspace.
 */
export const RECOVERY_PERMISSION: PermissionKey = "user.update_role";

/**
 * How many ACTIVE users can still administer other users?
 *
 * This replaces countAdmins(). Under custom roles there is no `admin` row to
 * count — what matters is whether anyone can still restore everyone else's
 * access, which is exactly "holds RECOVERY_PERMISSION at global scope".
 *
 * Callers MUST pass the client of the transaction performing the demotion or
 * deletion. Counting on a different connection is a time-of-check/time-of-use
 * race: two concurrent demotions each see two admins, and the workspace ends up
 * with none and no recovery short of database surgery.
 */
export async function countGlobalUserAdmins(
  client: { query: (sql: string, params?: unknown[]) => Promise<{ rows: { n: string }[] }> },
  excludingUserId?: number
): Promise<number> {
  const { rows } = await client.query(
    `SELECT count(DISTINCT u.id)::text AS n
       FROM users u
       JOIN role_assignments ra
         ON ra.user_id = u.id
         OR ra.group_id IN (SELECT group_id FROM group_members WHERE user_id = u.id)
       JOIN role_permissions rp ON rp.role_id = ra.role_id
      WHERE u.status = 'active'
        AND ra.scope_type = 'global'
        AND rp.permission = $1
        AND ($2::int IS NULL OR u.id <> $2)`,
    [RECOVERY_PERMISSION, excludingUserId ?? null]
  );
  return Number(rows[0]?.n ?? 0);
}

/**
 * Take the row locks that make the lockout guard hold under concurrency: the
 * user rows of everyone who can administer users now, in id order, FOR
 * UPDATE. Call it first in the transaction that demotes, disables or
 * removes one of them, then count (countGlobalUserAdmins on the same
 * client), then make the change.
 *
 * Counting inside the transaction is not enough by itself (tokens review
 * F8). Under READ COMMITTED two transactions that each demote a different
 * one of the last two administrators both count the other as still there,
 * and both commit: nobody is left. With the locks the second waits for the
 * first to finish, and its count (a new statement, so a new snapshot) sees
 * what the first did.
 */
export async function lockRecoveryHolders(client: { query: (sql: string, params?: unknown[]) => Promise<unknown> }): Promise<void> {
  await client.query(
    `SELECT id FROM users
      WHERE id IN (
        SELECT u.id
          FROM users u
          JOIN role_assignments ra
            ON ra.user_id = u.id
            OR ra.group_id IN (SELECT group_id FROM group_members WHERE user_id = u.id)
          JOIN role_permissions rp ON rp.role_id = ra.role_id
         WHERE ra.scope_type = 'global' AND rp.permission = $1)
      ORDER BY id
        FOR UPDATE`,
    [RECOVERY_PERMISSION]
  );
}

/** The change would leave nobody able to administer users; nothing was changed. */
export class LastAdminError extends Error {
  constructor() {
    super("That would leave nobody able to administer users.");
  }
}

/**
 * Who, specifically, can still administer users? The console needs this to
 * answer "if I demote this person, is anyone left?" before the admin clicks,
 * rather than only refusing afterwards.
 */
export async function recoveryHolders(): Promise<{ id: number; username: string; name: string }[]> {
  const { rows } = await pool().query<{ id: number; username: string; name: string }>(
    `SELECT DISTINCT u.id, u.username, u.name
       FROM users u
       JOIN role_assignments ra
         ON ra.user_id = u.id
         OR ra.group_id IN (SELECT group_id FROM group_members WHERE user_id = u.id)
       JOIN role_permissions rp ON rp.role_id = ra.role_id
      WHERE u.status = 'active' AND ra.scope_type = 'global' AND rp.permission = $1
      ORDER BY u.username`,
    [RECOVERY_PERMISSION]
  );
  return rows;
}

/**
 * Would this change leave nobody able to administer users? Run inside the same
 * transaction as the change itself.
 */
export async function wouldOrphanWorkspace(
  client: { query: (sql: string, params?: unknown[]) => Promise<{ rows: { n: string }[] }> },
  userIdBeingRemoved: number
): Promise<boolean> {
  return (await countGlobalUserAdmins(client, userIdBeingRemoved)) === 0;
}
