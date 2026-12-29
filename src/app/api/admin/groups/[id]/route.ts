import { NextResponse } from "next/server";
import {
  getGroup,
  renameGroup,
  deleteGroup,
  listGroupMembers,
  addGroupMember,
  removeGroupMember,
  getUserById,
} from "@/lib/db";
import { apiGuard } from "@/lib/api-auth";
import { audit, actorFrom, ipFrom } from "@/lib/audit";
import type { User } from "@/lib/types";
import { closedSince, dbNow, rejoinAsBefore } from "@/lib/take-back";
import type { ClosedRow } from "@/lib/take-back";
import { openUndo, sealUndo, UNDO_EXPIRED } from "@/lib/undo-token";

export const dynamic = "force-dynamic";

function memberView(u: User) {
  return { id: u.id, username: u.username, name: u.name, email: u.email, role: u.role };
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("admin", "group.read");
  if (gate instanceof NextResponse) return gate;

  const id = Number((await params).id);
  const group = Number.isInteger(id) ? await getGroup(id) : undefined;
  if (!group) return NextResponse.json({ error: "Group not found." }, { status: 404 });

  const members = (await listGroupMembers(id)).map(memberView);
  return NextResponse.json({ group, members });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("admin", "group.update");
  if (gate instanceof NextResponse) return gate;

  const id = Number((await params).id);
  const group = Number.isInteger(id) ? await getGroup(id) : undefined;
  if (!group) return NextResponse.json({ error: "Group not found." }, { status: 404 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  // Rename (manual groups only — Entra-synced groups keep their directory name).
  if (body?.name !== undefined) {
    if (group.source !== "manual") {
      return NextResponse.json(
        { error: "Synced groups are renamed in the directory, not here." },
        { status: 400 }
      );
    }
    const name = String(body.name).trim();
    if (name.length < 2 || name.length > 80) {
      return NextResponse.json({ error: "Group name must be 2–80 characters." }, { status: 400 });
    }
    await renameGroup(id, name);
    await audit({
      actor: actorFrom(gate),
      action: "group.rename",
      targetType: "group",
      targetId: id,
      targetLabel: name,
      details: { from: group.name },
      ip: ipFrom(req),
    });
  }

  // Membership changes. Manual edits are allowed on synced groups too (they'll
  // be overwritten on the next sync — the UI warns about this).
  const addId = Number(body?.addUserId);
  if (Number.isInteger(addId) && addId > 0) {
    const target = await getUserById(addId);
    if (!target) return NextResponse.json({ error: "User not found." }, { status: 404 });
    await addGroupMember(id, addId);
    await audit({
      actor: actorFrom(gate),
      action: "group.member_add",
      targetType: "group",
      targetId: id,
      targetLabel: group.name,
      details: { user: target.username },
      ip: ipFrom(req),
    });
  }
  const removeId = Number(body?.removeUserId);
  let undo: string | undefined;
  if (Number.isInteger(removeId) && removeId > 0) {
    const target = await getUserById(removeId);
    const wasMember = (await listGroupMembers(id)).some((m) => m.id === removeId);
    const since = await dbNow();
    await removeGroupMember(id, removeId);
    if (wasMember) undo = sealUndo("group.member_remove", gate.id, { group: id, user: removeId, closed: await closedSince(removeId, since) });
    await audit({
      actor: actorFrom(gate),
      action: "group.member_remove",
      targetType: "group",
      targetId: id,
      targetLabel: group.name,
      details: { user: target?.username ?? String(removeId) },
      ip: ipFrom(req),
    });
  }

  // Undo of a removal (1.29.0): back in, with the read confirmation deadlines
  // they had; adding again would date them afresh (lib/take-back).
  if (body?.undo !== undefined) {
    const was = openUndo<{ group: number; user: number; closed: ClosedRow[] }>(body.undo, "group.member_remove", gate.id);
    if (!was || was.group !== id) return NextResponse.json({ error: UNDO_EXPIRED }, { status: 409 });
    const reopened = await rejoinAsBefore(id, was.user, was.closed);
    if (reopened === null) return NextResponse.json({ error: "That person or group no longer exists." }, { status: 409 });
    await audit({
      actor: actorFrom(gate),
      action: "group.member_add",
      targetType: "group",
      targetId: id,
      targetLabel: group.name,
      details: { user: (await getUserById(was.user))?.username ?? String(was.user), undo: true, policies_reopened: reopened },
      ip: ipFrom(req),
    });
  }

  const members = (await listGroupMembers(id)).map(memberView);
  return NextResponse.json({ group: await getGroup(id), members, ...(undo ? { undo } : {}) });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("admin", "group.delete");
  if (gate instanceof NextResponse) return gate;

  const id = Number((await params).id);
  const group = Number.isInteger(id) ? await getGroup(id) : undefined;
  if (!group) return NextResponse.json({ error: "Group not found." }, { status: 404 });

  await deleteGroup(id);
  await audit({
    actor: actorFrom(gate),
    action: "group.delete",
    targetType: "group",
    targetId: id,
    targetLabel: group.name,
    ip: ipFrom(req),
  });
  return NextResponse.json({ ok: true });
}
