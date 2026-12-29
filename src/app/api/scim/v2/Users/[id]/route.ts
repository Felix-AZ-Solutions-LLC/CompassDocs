import {
  scimGuard,
  scimLapsed,
  SCIM_LAPSED_DETAIL,
  scimJson,
  scimError,
  toScimUser,
  parseScimUser,
  applyScimPatch,
  scimTargetRefusal,
} from "@/lib/scim";
import { getUserById, getUserByUsername, getUserByAnyExternalId, scimUpdateUser, deleteUserSessions, ScimUpdateRefused } from "@/lib/db";
import { audit, ipFrom } from "@/lib/audit";
import type { User } from "@/lib/types";
import { requestOrigin } from "@/lib/oauth";

export const dynamic = "force-dynamic";

const SCIM_ACTOR = { name: "SCIM provisioning" };

async function findUser(idParam: string) {
  const id = Number(idParam);
  if (!Number.isInteger(id) || id <= 0) return undefined;
  return getUserById(id);
}

type Params = { params: Promise<{ id: string }> };

/**
 * SSO review F1: the token may not change or deactivate an administrator,
 * a break-glass account, a local account it did not create or a service
 * account (lib/scim scimTargetRefusal), and may not give an account an
 * externalId another account holds. Each refusal is audited and answered
 * with a SCIM error that says why. Null when the request may go ahead.
 */
async function refusal(req: Request, user: User, operation: "update" | "delete", externalId?: string): Promise<Response | null> {
  const refused = await scimTargetRefusal(user);
  const record = (reason: string) =>
    audit({
      actor: SCIM_ACTOR,
      action: "scim.refused",
      targetType: "user",
      targetId: user.id,
      targetLabel: user.username,
      details: { reason, operation },
      ip: ipFrom(req),
    });
  if (refused) {
    await record(refused.code);
    return scimError(403, refused.detail);
  }
  if (externalId && externalId.toLowerCase() !== (user.external_id ?? "").toLowerCase()) {
    // Uniqueness per provider: (provider, external_id) is what single sign-on signs in by.
    const holder = await getUserByAnyExternalId(externalId, user.auth_provider);
    if (holder && holder.id !== user.id) {
      await record("external_id_in_use");
      return scimError(409, `externalId "${externalId}" belongs to another user.`, "uniqueness");
    }
  }
  return null;
}

export async function GET(req: Request, { params }: Params) {
  const denied = await scimGuard(req);
  if (denied) return denied;
  const user = await findUser((await params).id);
  if (!user) return scimError(404, "User not found.");
  return scimJson(toScimUser(user, requestOrigin(req)));
}

/** Shared update path for PUT (full replace) and PATCH (operations). */
async function applyUpdate(
  req: Request,
  idParam: string,
  fields: {
    userName?: string;
    name?: string;
    email?: string;
    active?: boolean;
    externalId?: string;
  }
) {
  const user = await findUser(idParam);
  if (!user) return scimError(404, "User not found.");
  const refused = await refusal(req, user, "update", fields.externalId);
  if (refused) return refused;

  // 1.20.27 (security review M4): with the licence lapsed only a
  // deactivation is carried out; anything else in the request is ignored,
  // and a request that does not deactivate is refused.
  if (await scimLapsed()) {
    if (fields.active !== false) return scimError(403, SCIM_LAPSED_DETAIL);
    fields = { active: false };
  }

  // A username change must not collide with another account.
  if (fields.userName && fields.userName.toLowerCase() !== user.username.toLowerCase()) {
    const clash = await getUserByUsername(fields.userName);
    if (clash && clash.id !== user.id) {
      return scimError(409, `userName "${fields.userName}" is already in use.`, "uniqueness");
    }
  }

  const nextStatus =
    fields.active === undefined ? undefined : fields.active ? ("active" as const) : ("disabled" as const);
  let updated: User | undefined;
  try {
    updated = await scimUpdateUser(user.id, {
      username: fields.userName,
      name: fields.name,
      email: fields.email,
      status: nextStatus,
      externalId: fields.externalId,
    });
  } catch (e) {
    // The store's own last line (two pushes at once, or a caller that skipped the checks above).
    if (!(e instanceof ScimUpdateRefused)) throw e;
    await audit({ actor: SCIM_ACTOR, action: "scim.refused", targetType: "user", targetId: user.id, targetLabel: user.username, details: { reason: e.reason, operation: "update" }, ip: ipFrom(req) });
    return e.reason === "external_id_in_use" ? scimError(409, e.message, "uniqueness") : scimError(403, e.message);
  }
  if (!updated) return scimError(404, "User not found.");

  if (nextStatus === "disabled" && user.status === "active") {
    // Deactivation takes effect immediately — kill any live sessions.
    await deleteUserSessions(user.id);
    await audit({
      actor: SCIM_ACTOR,
      action: "scim.user_disable",
      targetType: "user",
      targetId: user.id,
      targetLabel: updated.username,
    });
  } else if (nextStatus === "active" && user.status === "disabled") {
    await audit({
      actor: SCIM_ACTOR,
      action: "scim.user_enable",
      targetType: "user",
      targetId: user.id,
      targetLabel: updated.username,
    });
  } else {
    await audit({
      actor: SCIM_ACTOR,
      action: "scim.user_update",
      targetType: "user",
      targetId: user.id,
      targetLabel: updated.username,
    });
  }
  return scimJson(toScimUser(updated, requestOrigin(req)));
}

export async function PUT(req: Request, { params }: Params) {
  const denied = await scimGuard(req);
  if (denied) return denied;
  let payload: any;
  try {
    payload = await req.json();
  } catch {
    return scimError(400, "Request body must be JSON.", "invalidSyntax");
  }
  return applyUpdate(req, (await params).id, parseScimUser(payload));
}

export async function PATCH(req: Request, { params }: Params) {
  const denied = await scimGuard(req);
  if (denied) return denied;
  let payload: any;
  try {
    payload = await req.json();
  } catch {
    return scimError(400, "Request body must be JSON.", "invalidSyntax");
  }
  const patch = applyScimPatch(payload?.Operations ?? []);
  // Given/family-only patches compose a display name.
  if (!patch.name && patch.nameParts) {
    const parts = [patch.nameParts.given, patch.nameParts.family].filter(Boolean);
    if (parts.length) patch.name = parts.join(" ");
  }
  return applyUpdate(req, (await params).id, patch);
}

/**
 * SCIM DELETE deactivates rather than destroys: document authorship, comments,
 * versions, and audit history keep their author. (Admins can hard-delete from
 * Settings → Users if ever truly needed.)
 */
export async function DELETE(req: Request, { params }: Params) {
  const denied = await scimGuard(req);
  if (denied) return denied;
  const user = await findUser((await params).id);
  if (!user) return scimError(404, "User not found.");
  const refused = await refusal(req, user, "delete");
  if (refused) return refused;
  if (user.status === "active") {
    await scimUpdateUser(user.id, { status: "disabled" });
    await deleteUserSessions(user.id);
    await audit({
      actor: SCIM_ACTOR,
      action: "scim.user_disable",
      targetType: "user",
      targetId: user.id,
      targetLabel: user.username,
      details: { via: "delete" },
    });
  }
  return new Response(null, { status: 204 });
}
