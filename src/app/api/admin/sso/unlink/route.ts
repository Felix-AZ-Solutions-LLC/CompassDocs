import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { ssoLinkedAccounts, unlinkSsoIdentity } from "@/lib/db";
import { ADMIN_KEYS } from "@/lib/sign-in-security";
import { audit, actorFrom, ipFrom } from "@/lib/audit";

export const dynamic = "force-dynamic";

/**
 * "Let everyone link again" (1.28.1), after a move to another identity
 * provider or tenant. Single sign-on refuses to move an account from the
 * identity it is linked to to another one, so without this every account
 * would have to be unlinked by hand. Administrators are left as they are:
 * single sign-on never links them by email. (One account: Users, ⋯, Unlink
 * from single sign-on.)
 */
export async function POST(req: Request) {
  const gate = await apiGuard("admin", "identity.sso_manage");
  if (gate instanceof NextResponse) return gate;
  let unlinked = 0;
  for (const id of await ssoLinkedAccounts(ADMIN_KEYS)) {
    if (id !== gate.id && (await unlinkSsoIdentity(id))) unlinked++;
  }
  await audit({ actor: actorFrom(gate), action: "settings.sso_unlink_all", details: { accounts: unlinked }, ip: ipFrom(req) });
  return NextResponse.json({ ok: true, unlinked });
}
