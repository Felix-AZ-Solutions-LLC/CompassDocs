import { redirect } from "next/navigation";
import { requireUser, reachableSettingsSections, currentPagePath } from "@/lib/auth";
import { safeReturnPath } from "@/lib/return-to";
import { AppBar } from "@/components/AppBar";
import { Sidebar } from "@/components/Sidebar";
import { ScrollPane } from "@/components/ScrollPane";
import { WidthProvider } from "@/components/PageWidth";
import { SettingsProvider } from "@/components/SettingsProvider";
import { DraftOwner } from "@/components/drafts/DraftOwner";
import { accountDrafts } from "@/lib/drafts";
import { getAppSettings } from "@/lib/settings-store";
import { settingsForUser } from "@/lib/format";
import { reviewWaiting } from "@/lib/review-queue";
import { ErrorReporter } from "@/components/ErrorReporter";
import { ToastHost } from "@/components/Toasts";
import { DialogHost } from "@/components/Dialog";
import { ReachableSettingsProvider } from "@/components/SettingsLink";
import { UiScaleSync } from "@/components/UiScale";
import { BrowserZoneSync } from "@/components/BrowserZoneSync";
import { DarkStyleSync } from "@/components/DarkStyleSync";
import { resolveDarkStyle } from "@/lib/dark-style";
import { CommandPalette } from "@/components/palette/CommandPalette";
import { allowedNavHrefs, navCapabilities } from "@/lib/nav-capabilities";
import { spaceScopeFor } from "@/lib/access";
import { listSpaces, listStatusProblems, unreadNotificationCount } from "@/lib/db";
import { WaitingFileTray } from "@/components/WaitingFileTray";
import { waitingFilesFor } from "@/lib/file-requests";
import { listFavorites } from "@/lib/favorites";
import { readableHandbookTitles } from "@/lib/handbooks";
import { FavoritesProvider } from "@/components/nav/Favorites";
import { SupportBanner } from "@/components/support/SupportBanner";
import { AiPlanProvider } from "@/components/plan/AiPlan";
import { PLAN_SECTION } from "@/lib/cloud";
import { deskViewerFor } from "@/lib/helpdesk/desk-viewer";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();

  // Force the first-login password change before anything else is usable —
  // and come back to this page once it is done.
  if (user.must_change_password) {
    const back = safeReturnPath(await currentPagePath());
    redirect(back === "/" ? "/account/password" : `/account/password?next=${encodeURIComponent(back)}`);
  }

  // The badge counts are the capabilities they gate, so they follow rather
  // than race them: no point counting a review queue the user cannot open.
  const caps = await navCapabilities(user);
  const reachable = await reachableSettingsSections(user);
  const [reviewCount, paletteSpaces, workspaceSettings, waitingFiles, favorites, handbooks, unreadNotifications, serviceProblems] = await Promise.all([
    // What this person may review, never the whole workspace's (1.29.13).
    caps.isApprover ? reviewWaiting(user).then((w) => w.changes.total + w.suggestions.total) : Promise.resolve(0),
    spaceScopeFor(user).then((scope) => listSpaces(scope)),
    getAppSettings(),
    // 1.29.1: files Claude is waiting for (none, in one indexed read, for almost everyone).
    user.support ? [] : waitingFilesFor(user.id).catch(() => []),
    listFavorites(user),
    caps.showHandbooks ? readableHandbookTitles(user) : Promise.resolve([]),
    unreadNotificationCount(user.id),
    listStatusProblems().then((list) => list.length).catch(() => 0),
  ]);
  // Workspace defaults with this user's own time zone (their choice, else
  // their browser's: lib/zone) and date format on top.
  const settings = settingsForUser(workspaceSettings, user);
  // 1.22.0: the CompassDocs Cloud plan's AI allowance where people use AI (null outside cloud mode or without a plan).
  const aiPlan = await (await import("@/lib/plan-usage")).aiPlanStatus(reachable.includes(PLAN_SECTION));

  return (
    // dvh: on a phone the browser's own bar comes and goes, and what is at the
    // bottom of the page (a document's reading bar) stays above it.
    <div className="flex h-dvh flex-col overflow-hidden print:h-auto print:overflow-visible">
      {/* Keyboard users: jump past the sidebar straight to the page content. */}
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-compass-600 focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to content
      </a>
      <UiScaleSync accountPref={user.ui_scale} />
      <BrowserZoneSync known={user.browser_timezone ?? ""} rendered={settings.timezone} />
      <DarkStyleSync style={resolveDarkStyle(user.dark_style, workspaceSettings.dark_style)} pref={user.dark_style ?? "workspace"} />
      <FavoritesProvider initial={favorites}>
      <AppBar
        companyName={workspaceSettings.company_name}
        logoUrl={workspaceSettings.logo_url || undefined}
        wordUrl={workspaceSettings.wordmark_url || undefined}
        logoLook={workspaceSettings.logo_look}
        user={user}
        spaces={paletteSpaces.map((s) => ({ id: s.id, slug: s.slug }))}
        allowed={allowedNavHrefs(caps)}
        serviceProblems={serviceProblems}
        canWrite={caps.isEditor}
        unreadNotifications={unreadNotifications}
      />
      <div className="flex min-h-0 flex-1">
      <Sidebar user={user} caps={caps} reviewCount={reviewCount} handbooks={handbooks} serviceProblems={serviceProblems} />
      {/* tabIndex -1 so the skip link really lands here; outline-none because
          a focused scroll container would otherwise ring the whole content
          area in Safari; relative so text placed off screen (sr-only) stays
          inside it instead of making the whole window scroll. */}
      <ScrollPane as="main" id="main" tabIndex={-1} className="app-pane relative flex-1 overflow-y-auto outline-none print:overflow-visible">
        <SettingsProvider value={settings}>
        {/* 1.29.0: what they write is kept in this browser until it is saved (lib/drafts). */}
        <DraftOwner owner={accountDrafts(user.id)}>
        <ReachableSettingsProvider sections={reachable}>
        <AiPlanProvider value={aiPlan}>
        {/* 1.21.4: a CompassDocs support session says so on every page (lib/support). */}
        {user.support && <SupportBanner support={user.support} />}
        <WidthProvider initial={user.page_width} reading={user.reading}>{children}
        <ToastHost />
        <ErrorReporter />
        <DialogHost /></WidthProvider>
        </AiPlanProvider>
        </ReachableSettingsProvider>
        </DraftOwner>
        </SettingsProvider>
      </ScrollPane>
      </div>
      {!user.support && <WaitingFileTray initial={waitingFiles} />}
      <CommandPalette
        userId={user.id}
        caps={caps}
        singleKey={user.single_key_shortcuts}
        spaces={paletteSpaces.map((s) => ({
          id: s.id,
          name: s.name,
          slug: s.slug,
          icon: s.icon,
          category: s.description || null,
        }))}
        handbooks={handbooks}
        reachable={reachable}
        desk={caps.showDesk ? await deskViewerFor(user, reachable) : null}
        companyName={workspaceSettings.company_name}
      />
      </FavoritesProvider>
    </div>
  );
}
