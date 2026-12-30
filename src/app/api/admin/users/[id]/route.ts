import { NextResponse } from "next/server";
import { passwordProblem } from "@/lib/password-policy";
import {
  getUserById,
  updateUser,
  setUserPassword,
  deleteUser,
  pool,
  deleteUserSessions,
  disableTotp,
  countUserAttestations,
  setUserEmailByAdmin,
  revokeUserBearerCredentials,
  clearAccountChecks,
  deleteOtherSessions,
  getUserByUsername,
  unlinkSsoIdentity,
} from "@/lib/db";
import { isSecurityAdmin } from "@/lib/sign-in-security";
import { currentSession } from "@/lib/auth";
import { clearIdentifierThrottle } from "@/lib/login-guard";
import { countGlobalUserAdmins, LastAdminError } from "@/lib/authz";
import { hashPassword } from "@/lib/password";
import { apiGuard } from "@/lib/api-auth";
import { audit, actorFrom, ipFrom } from "@/lib/audit";
import { ROLE_ORDER } from "@/lib/types";
import type { Role, SessionUser } from "@/lib/types";
import { closedSince, dbNow, enableAsBefore } from "@/lib/take-back";
import type { ClosedRow } from "@/lib/take-back";
import { openUndo, sealUndo, UNDO_EXPIRED } from "@/lib/undo-token";

export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("admin", "user.update_role");
  if (gate instanceof NextResponse) return gate;
  const admin = gate as SessionUser;

  const { id } = await params;
  const target = await getUserById(Number(id));
  if (!target) return NextResponse.json({ error: "User not found." }, { status: 404 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  // Password reset (issues a new temp password requiring change on next login).
  if (typeof body?.resetPassword === "string") {
    const pwProblem = passwordProblem(body.resetPassword);
    if (pwProblem) {
      return NextResponse.json({ error: pwProblem }, { status: 400 });
    }
    const { hash, salt } = await hashPassword(body.resetPassword);
    await setUserPassword(target.id, hash, salt, true);
    await deleteUserSessions(target.id); // force re-login with the new password
    // 1.20.27 (security review H4): and every bearer credential the old
    // password could have minted. The new password is temporary: it must be
    // changed at first sign-in, within 72 hours (db TEMP_PASSWORD_HOURS).
    const revoked = await revokeUserBearerCredentials(target.id);
    // The owner can sign in at once, whatever an attacker did to the account's sign-in budget
    // (lib/login-guard). The budget's key has been the account's id since 1.20.27, so it is
    // cleared by id, and with it the budgets of the names it was typed under; the two names
    // are cleared as well, for what was counted under them alone.
    clearIdentifierThrottle(target.id);
    clearIdentifierThrottle(target.username);
    if (target.email) clearIdentifierThrottle(target.email);
    // And the account's own count of wrong re-checks (sign-in review F1, lib/db beginAccountCheck).
    await clearAccountChecks(target.id);
    await audit({
      actor: actorFrom(admin),
      action: "user.reset_password",
      targetType: "user",
      targetId: target.id,
      targetLabel: target.username,
      details: revoked,
      ip: ipFrom(req),
    });
    return NextResponse.json({ ok: true, revoked });
  }

  // 2FA reset — the admin escape hatch for a user who lost their authenticator
  // AND recovery codes. Clears the secret so they can sign in and re-enroll.
  if (body?.reset2fa === true) {
    await disableTotp(target.id);
    await clearAccountChecks(target.id);
    // Sign-in review F7: the account's sessions end with its second factor, so a session someone
    // else holds does not outlive the reset. An administrator resetting their own keeps this session.
    let signedOut: number | "all" = "all";
    if (target.id === admin.id) {
      const own = await currentSession();
      signedOut = own ? await deleteOtherSessions(admin.id, own.token) : 0;
    } else await deleteUserSessions(target.id);
    await audit({
      actor: actorFrom(admin),
      action: "user.reset_2fa",
      targetType: "user",
      targetId: target.id,
      targetLabel: target.username,
      details: { sessions_ended: signedOut },
      ip: ipFrom(req),
    });
    return NextResponse.json({ ok: true });
  }

  // Unlink from single sign-on (after 1.28.0): single sign-on refuses to move
  // an account from the identity it is linked to to another one, so when that
  // identity is gone (a new directory account, a new name ID) an administrator
  // lets go of the old one here, and the next sign-in with the email links again.
  if (body?.unlinkSso === true) {
    if (target.auth_provider !== "oidc" && target.auth_provider !== "saml") {
      return NextResponse.json({ error: "This account isn't linked to single sign-on." }, { status: 409 });
    }
    // Single sign-on never links an administrator by email: without a password there would be no way back in.
    if ((await isSecurityAdmin(target)) && !(await getUserByUsername(target.username))?.password_hash) {
      return NextResponse.json(
        { error: "This administrator has no password, and single sign-on never links administrators by email. Use Reset password first, then unlink." },
        { status: 409 }
      );
    }
    await unlinkSsoIdentity(target.id);
    await audit({
      actor: actorFrom(admin),
      action: "user.unlink_sso",
      targetType: "user",
      targetId: target.id,
      targetLabel: target.username,
      details: { provider: target.auth_provider },
      ip: ipFrom(req),
    });
    return NextResponse.json({ ok: true });
  }

  // Email (1.16.0). An administrator's save vouches for the address, even
  // an unchanged one: an email its owner set on their profile links to SSO
  // and matches synced groups only once an administrator has saved it here.
  if (typeof body?.email === "string") {
    const email = body.email.trim();
    if (email !== "" && (email.length > 200 || !EMAIL_RE.test(email))) {
      return NextResponse.json({ error: "That email address doesn't look valid." }, { status: 400 });
    }
    if (!(await setUserEmailByAdmin(target.id, email))) {
      return NextResponse.json({ error: "That email address is already used by another account." }, { status: 409 });
    }
    await audit({
      actor: actorFrom(admin),
      action: "user.email_change",
      targetType: "user",
      targetId: target.id,
      targetLabel: target.username,
      details: {
        changed: email.toLowerCase() !== target.email.toLowerCase(),
        was_self_set: (target as { email_self_set?: number }).email_self_set === 1,
      },
      ip: ipFrom(req),
    });
    return NextResponse.json({ user: await getUserById(target.id) });
  }

  // Undo of Disable (1.29.0). Not the same as Enable, which asks the person
  // to confirm every policy afresh: this puts back what the disabling closed
  // (lib/take-back). They still sign in again; those sessions are gone.
  if (body?.undo !== undefined) {
    const was = openUndo<{ id: number; closed: ClosedRow[] }>(body.undo, "user.disable", admin.id);
    if (!was || was.id !== target.id) return NextResponse.json({ error: UNDO_EXPIRED }, { status: 409 });
    const reopened = await enableAsBefore(target.id, was.closed);
    if (reopened === null) return NextResponse.json({ error: "This account isn't disabled any more." }, { status: 409 });
    await audit({
      actor: actorFrom(admin),
      action: "user.enable",
      targetType: "user",
      targetId: target.id,
      targetLabel: target.username,
      details: { undo: true, policies_reopened: reopened },
      ip: ipFrom(req),
    });
    return NextResponse.json({ user: await getUserById(target.id) });
  }

  const role = body?.role as Role | undefined;
  const status = body?.status as "active" | "disabled" | undefined;
  if (role !== undefined && !ROLE_ORDER.includes(role)) {
    return NextResponse.json({ error: "Invalid role." }, { status: 400 });
  }

  // Never leave the workspace with nobody able to restore access.
  //
  // Until 1.0 this counted rows with role = 'admin', which asks the wrong
  // question once roles are custom: a workspace where five people hold
  // user.update_role through a custom role still could not demote its last
  // legacy admin. The question that matters is whether anyone would be left
  // holding the recovery permission — which is what the RBAC mutation paths
  // have checked since 0.94.
  const demoting = role !== undefined && target.role === "admin" && role !== "admin";
  const disabling = status === "disabled" && target.status !== "disabled";
  // 1.29.14: as with Delete, never their own: somebody else would have to let them back in.
  if (disabling && target.id === admin.id) return NextResponse.json({ error: "You can't disable your own account." }, { status: 400 });
  if ((demoting || disabling) && (await countGlobalUserAdmins(pool(), target.id)) === 0) {
    return NextResponse.json(
      { error: "That would leave nobody able to administer users." },
      { status: 400 }
    );
  }

  // The check above is the quick answer. The one that counts runs again
  // inside the transaction that makes the change, with the administrators'
  // rows locked, so two demotions at the same moment cannot both pass and
  // leave nobody (tokens review F8).
  const since = disabling ? await dbNow() : "";
  let updated;
  try {
    updated = await updateUser(target.id, { role, status }, { guardLastAdmin: demoting || disabling });
  } catch (e) {
    if (e instanceof LastAdminError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
  if (status === "disabled") await deleteUserSessions(target.id);
  if (role !== undefined && role !== target.role) {
    await audit({
      actor: actorFrom(admin),
      action: "user.role_change",
      targetType: "user",
      targetId: target.id,
      targetLabel: target.username,
      details: { from: target.role, to: role },
      ip: ipFrom(req),
    });
  }
  if (status !== undefined && status !== target.status) {
    await audit({
      actor: actorFrom(admin),
      action: status === "disabled" ? "user.disable" : "user.enable",
      targetType: "user",
      targetId: target.id,
      targetLabel: target.username,
      ip: ipFrom(req),
    });
  }
  const undo =
    disabling && role === undefined
      ? sealUndo("user.disable", admin.id, { id: target.id, closed: await closedSince(target.id, since) })
      : undefined;
  return NextResponse.json({ user: updated, ...(undo ? { undo } : {}) });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("admin", "user.delete");
  if (gate instanceof NextResponse) return gate;
  const admin = gate as SessionUser;

  const { id } = await params;
  const target = await getUserById(Number(id));
  if (!target) return NextResponse.json({ error: "User not found." }, { status: 404 });
  if (target.id === admin.id) {
    return NextResponse.json({ error: "You can't delete your own account." }, { status: 400 });
  }
  if ((await countGlobalUserAdmins(pool(), target.id)) === 0) {
    return NextResponse.json(
      { error: "That would leave nobody able to administer users." },
      { status: 400 }
    );
  }

  // Attestation records outlive the account (C5): count them before the row
  // goes so the audit entry says what was kept.
  const attestationsRetained = await countUserAttestations(target.id);
  // As for a demotion: the check runs again in the deleting transaction, under the lock (tokens review F8).
  try {
    await deleteUser(target.id, { guardLastAdmin: true });
  } catch (e) {
    if (e instanceof LastAdminError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
  await audit({
    actor: actorFrom(admin),
    action: "user.delete",
    targetType: "user",
    targetId: target.id,
    targetLabel: target.username,
    details: { role: target.role, attestations_retained: attestationsRetained },
    ip: ipFrom(_req),
  });
  return NextResponse.json({ ok: true });
}
