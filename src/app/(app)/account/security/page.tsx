import { cookies } from "next/headers";
import { AccountPage } from "@/components/AccountPage";
import { requireUser, SESSION_COOKIE } from "@/lib/auth";
import { listUserSessions, getTotpState, getUserByUsername } from "@/lib/db";
import { SecurityPanel } from "@/components/SecurityPanel";
import { ChangePasswordForm } from "@/components/ChangePasswordForm";
import { twoStepRequiredFor } from "@/lib/sign-in-security";

export const dynamic = "force-dynamic";
export const metadata = { title: "Security" };

export default async function SecurityPage() {
  const user = await requireUser();
  const token = (await cookies()).get(SESSION_COOKIE)?.value ?? "";
  const [sessions, totp, record] = await Promise.all([listUserSessions(user.id, token), getTotpState(user.id), getUserByUsername(user.username)]);
  // 1.20.27: "Require two-step sign-in" covers this account (or it is a break-glass account under SSO only), so it cannot be turned off.
  const required = await twoStepRequiredFor(user);

  return (
    <AccountPage href="/account/security">
      <div className="space-y-4">
        <div className="rounded-xl border border-slate-200 bg-surface p-5 shadow-xs">
          <h3 className="mb-1 text-sm font-semibold text-slate-900">Change password</h3>
          <p className="mb-3 text-sm text-slate-500">
            Choose a strong password you don&apos;t use anywhere else.
          </p>
          <ChangePasswordForm forced={false} />
        </div>
        <SecurityPanel
          initialSessions={sessions}
          initialTotp={{
            enabled: Boolean(totp?.enabled),
            recovery_left: totp?.enabled ? totp.recovery_left : 0,
            required,
            // Sign-in review F7: setting two-step up asks for the current password (an account without one is not asked).
            password_needed: Boolean(record?.password_hash),
          }}
        />
      </div>
    </AccountPage>
  );
}
