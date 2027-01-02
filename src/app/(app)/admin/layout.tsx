import { ShieldAlert } from "lucide-react";
import { currentPagePath, noAccess, requireUser, reachableSettingsSections } from "@/lib/auth";
import { settingsSection } from "@/lib/settings-sections";
import { SettingsNav } from "@/components/SettingsNav";
import { SettingsJumpHighlight } from "@/components/SettingsJumpHighlight";
import { PageContainer } from "@/components/PageWidth";
import { SettingsEyebrow } from "@/components/SettingsEyebrow";
import { getAllSettings } from "@/lib/db";
import { duoSwitchedOn } from "@/lib/duo-policy";
import { licenseGraceDays, licenseState } from "@/lib/license";
import { licenceDaysLeft } from "@/lib/license-enforcement";
import { eePresent } from "@/lib/ee";
import { deskViewerFor } from "@/lib/helpdesk/desk-viewer";
import { ssoOnlyDisabledByEnv } from "@/lib/sign-in-security-shared";
import { SUPPORT_SECTION } from "@/lib/cloud";
import { PlanBannerSlot } from "@/components/plan/PlanBannerSlot";

/** Days before expiry the settings pages start saying so (1.20.27, security review M4). */
const LICENCE_WARN_DAYS = 30;

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // Enforcement lives on each page, not here (0.93): the console is no longer
  // all-or-nothing, so a role holding one settings permission gets that section
  // and nothing else. The layout only decides whether there is anything at all
  // to show, and which entries the rail may link to.
  const user = await requireUser();
  const reachable = await reachableSettingsSections(user);
  // Said here with the page's own permission: this is where somebody with no settings at all is stopped.
  if (reachable.length === 0) noAccess(settingsSection((await currentPagePath()).split("?")[0])?.permission);
  // 1.29.14: the rail's search finds the desk's settings too.
  const desk = await deskViewerFor(user, reachable);
  // 1.20.5: the server's emergency switch is holding the Duo rules off. Say so
  // on every settings page until it is removed. Read only when the switch is set.
  const duoHeldOff = process.env.COMPASSDOCS_DUO_DISABLED === "1" && duoSwitchedOn(await getAllSettings());
  // 1.20.27 (second review H1): the same for SSO only's emergency switch, while SSO only is saved as on.
  const ssoOnlyHeldOff = ssoOnlyDisabledByEnv() && (await getAllSettings()).sso_only === "1";
  // 1.20.27 (security review M4): a licence about to lapse, or lapsed, is
  // said on every settings page to whoever can open the License section.
  // Its security controls keep being enforced after it lapses; only their
  // settings stop changing.
  let licenceNote: { days: number; expires: string } | null = null;
  if (eePresent() && reachable.includes("/admin/license")) {
    const state = await licenseState();
    const days = licenceDaysLeft(state);
    // 1.24.0: a CompassDocs Cloud trial's licence ends with the trial, so
    // while it runs the plan's banner says "Trial: N days left" instead.
    const trialRunning = "license" in state && days !== null && days >= 0 && licenseGraceDays(state.license) === 0;
    if (days !== null && days <= LICENCE_WARN_DAYS && "license" in state && !trialRunning) licenceNote = { days, expires: state.license.expires };
  }

  // 1.21.4: CompassDocs support used emergency access (lib/support): said on
  // every settings page, to whoever can open Support access, until one of
  // them marks it reviewed.
  const emergencies =
    reachable.includes(SUPPORT_SECTION) && !user.support ? await (await import("@/lib/support")).unreviewedEmergencies() : 0;

  return (
    <PageContainer>
      {/* An eyebrow, not a heading: the section (SettingsPage) is the page's
          h1. "Settings — Manage your workspace" on every admin page pushed the
          first control 250px down and gave the console two h1-sized titles.
          1.29.14: it leads to the front page, which has the title itself. */}
      <SettingsEyebrow />
      {duoHeldOff && (
        <div className="notice-warn mb-4 rounded-lg border px-3 py-2 text-sm">
          Duo is switched off on the server (<code className="font-mono text-xs">COMPASSDOCS_DUO_DISABLED=1</code>). Nobody is being asked
          for Duo. Remove it and restart to enforce your Duo rules again.
        </div>
      )}
      {ssoOnlyHeldOff && (
        <div className="notice-warn mb-4 rounded-lg border px-3 py-2 text-sm">
          SSO only is switched off on the server (<code className="font-mono text-xs">COMPASSDOCS_SSO_ONLY_DISABLED=1</code>). Every account
          with a password can sign in with it. Remove it and restart to enforce SSO only again.
        </div>
      )}
      {emergencies > 0 && (
        <div className="notice-warn mb-4 flex items-start gap-2 rounded-lg border px-3 py-2 text-sm" role="note" data-testid="support-emergency-note">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <p>
            CompassDocs support used emergency access {emergencies === 1 ? "once" : `${emergencies} times`} without waiting for approval.{" "}
            <a href="/admin/support-access" className="link font-medium">
              Review it in Support access
            </a>
          </p>
        </div>
      )}
      {licenceNote && (
        <div className={`${licenceNote.days < 0 ? "notice-error" : "notice-warn"} mb-4 rounded-lg border px-3 py-2 text-sm`}>
          {licenceNote.days > 0
            ? `Your Enterprise license expires in ${licenceNote.days} day${licenceNote.days === 1 ? "" : "s"}. `
            : licenceNote.days === 0
              ? "Your Enterprise license expires today. "
              : "Your Enterprise license has expired. "}
          After it lapses, SSO only (and single sign-on with it), SCIM deprovisioning and Duo keep being enforced, but no new accounts are
          created at sign-in, their settings can only be relaxed (SSO only off, the break-glass accounts, a new client secret), and other
          Enterprise features stop, until it is renewed.{" "}
          <a href="/admin/license" className="link font-medium">
            Open License
          </a>
        </div>
      )}
      {/* 1.22.0: the CompassDocs Cloud plan's warnings and a licence for the wrong workspace (design B1, F), admins only. */}
      <PlanBannerSlot user={user} place="settings" />
      <div className="flex flex-col gap-6 sm:flex-row sm:gap-8">
        {/* Sticky and self-scrolling: the 20-entry rail stays put while a long
            page (Workspace, Notifications, Backups) scrolls, and fits a
            900px-tall laptop by scrolling inside its own box. self-start is
            what lets a flex child stick at all. */}
        <div className="shrink-0 sm:sticky sm:top-6 sm:max-h-[calc(var(--pane-h,100vh)-3rem)] sm:self-start sm:overflow-y-auto sm:overscroll-contain">
          <SettingsNav reachable={reachable} desk={desk} />
        </div>
        <div className="min-w-0 flex-1">{children}</div>
      </div>
      {/* 1.20.13: a search result's #anchor scrolls to its card and flashes it. */}
      <SettingsJumpHighlight />
    </PageContainer>
  );
}
