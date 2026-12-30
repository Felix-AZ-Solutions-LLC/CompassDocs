// POST /api/admin/users/bulk
//   { action: "role", ids, role }          user.update_role, as one person's role
//   { action: "disable", ids }             user.update_role, as disabling one person
//   { action: "group", ids, group_id }     group.update, as adding one person; a group CompassDocs keeps, never a synced one
//   { undo }                               the token of one of these, within 15 minutes, by the person who made the change: the same right again
// 1.29.14: 200 people at most. Answers { changed, same, skipped: [{ name, reason }], undo? }: the caller's own account and the last
// administrator are left alone and named. Audited per person, as one change is, with bulk: true (lib/users-bulk).

import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { ipFrom } from "@/lib/audit";
import { readTextCapped } from "@/lib/body-reader";
import { getGroup } from "@/lib/db";
import { ROLE_ORDER, type Role } from "@/lib/types";
import { UNDO_EXPIRED } from "@/lib/undo-token";
import { addUsersToGroup, disableUsers, setRoles, undoUsersBulk, usersUndoOf } from "@/lib/users-bulk";
import { USERS_BULK_MAX } from "@/lib/users-bulk-shared";

export const dynamic = "force-dynamic";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function POST(req: Request) {
  // Signed in and from here before the body is read; the action's own right right after.
  const session = await apiGuard("viewer");
  if (session instanceof NextResponse) return session;
  let body: Record<string, unknown>;
  try {
    // An Undo of 200 people carries their closed read confirmation rows.
    body = JSON.parse((await readTextCapped(req, 1_100_000)) ?? "null");
    if (!body || typeof body !== "object") throw new Error();
  } catch {
    return bad("Invalid request.");
  }
  const ip = ipFrom(req);

  const was = body.undo !== undefined ? usersUndoOf(session, body.undo) : null;
  const action = body.undo !== undefined ? was?.of : body.action;
  const gate = await apiGuard("admin", action === "group" ? "group.update" : "user.update_role");
  if (gate instanceof NextResponse) return gate;
  if (body.undo !== undefined) return was ? NextResponse.json(await undoUsersBulk(gate, was, ip)) : bad(UNDO_EXPIRED, 409);

  const ids = Array.isArray(body.ids) ? [...new Set(body.ids)] : [];
  if (!ids.length || !ids.every((n) => Number.isInteger(n) && (n as number) > 0 && (n as number) < 2 ** 31)) return bad("Choose at least one person.");
  if (ids.length > USERS_BULK_MAX) return bad(`Up to ${USERS_BULK_MAX} people at a time.`);
  if (action === "role") {
    if (!ROLE_ORDER.includes(body.role as Role)) return bad("Invalid role.");
    return NextResponse.json(await setRoles(gate, ids as number[], body.role as Role, ip));
  }
  if (action === "disable") return NextResponse.json(await disableUsers(gate, ids as number[], ip));
  if (action === "group") {
    const group = Number.isInteger(body.group_id) ? await getGroup(body.group_id as number) : undefined;
    if (!group) return bad("Group not found.", 404);
    if (group.source !== "manual") return bad(`${group.name} is synced from your directory. Add people to it there.`);
    return NextResponse.json(await addUsersToGroup(gate, ids as number[], group, ip));
  }
  return bad("Choose what to do.");
}
