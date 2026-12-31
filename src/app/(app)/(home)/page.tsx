import Link from "next/link";
import { getAppSettings } from "@/lib/settings-store";
import { PageContainer } from "@/components/PageWidth";
import {
  listRecentlyViewedBy,
  listPendingAcksFor,
  countOverdueAcksFor,
  listActiveAnnouncementsFor,
  listDashboardNewslettersFor,
} from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { draftScopeFor, spaceScopeFor, userHolds, type SpaceScope } from "@/lib/access";
import type { DraftScope } from "@/lib/space-scope";
import { findScopeFor, type FindScope } from "@/lib/handbook-visibility";
import { navCapabilities, type NavCapabilities } from "@/lib/nav-capabilities";
import { featureEnabled } from "@/lib/ee";
import { timeAgo } from "@/lib/ui";
import { DASHBOARD_SECTIONS, getHiddenDashboardSections } from "@/lib/dashboard-sections";
import type { SessionUser } from "@/lib/types";
import { AnnouncementBoard } from "@/components/AnnouncementBoard";
import { NewsletterBoard } from "@/components/NewsletterBoard";
import { DashboardGreeting } from "@/components/DashboardGreeting";
import { PlanBannerSlot } from "@/components/plan/PlanBannerSlot";
import { StatusBadge } from "@/components/Badges";
import { Button, iconButtonClass } from "@/components/Button";
import { aiAvailable } from "@/lib/ai-config";
import { SEARCH_QUERY_MAX } from "@/lib/search-query";
import { TextInput } from "@/components/form";
import { myDrafts as listMyDrafts, reviewsDue as listReviewsDue, type WorkPage } from "@/lib/work-lists";
import { reviewWaiting } from "@/lib/review-queue";
import type { ReviewPart } from "@/lib/review-shared";
import { formatDue, settingsForUser } from "@/lib/format";
import { EditDashboardButton } from "@/components/dashboard/EditDashboardButton";
import { StatusStrip } from "@/components/dashboard/StatusStrip";
import { LatestTile } from "@/components/dashboard/LatestTile";
import { PopularTile } from "@/components/dashboard/PopularTile";
import { SpacesTile } from "@/components/dashboard/SpacesTile";
import { QuickLinksTile } from "@/components/dashboard/QuickLinksTile";
import { MyTeamTile } from "@/components/dashboard/MyTeamTile";
import { PeopleThisWeekTile } from "@/components/dashboard/PeopleThisWeekTile";
import { MyTrainingTile } from "@/components/dashboard/MyTrainingTile";
import { TeamComplianceTile } from "@/components/dashboard/TeamComplianceTile";
import { handbookConfirmHref } from "@/components/handbooks/ThroughHandbookTag";
import { helpdeskAttention } from "@/lib/helpdesk/attention";
import { openWhatsNew } from "@/lib/whats-new";
import {
  Search,
  Sparkles,
  CalendarClock,
  ClipboardCheck,
  GitPullRequest,
  MessageSquareText,
  PenLine,
  ChevronRight,
  Stamp,
  MessageCircleQuestion,
} from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dashboard" };

type AppSettings = Awaited<ReturnType<typeof getAppSettings>>;
const NO_WORK: WorkPage = { rows: [], total: 0 };
const NO_REVIEWS: ReviewPart = { rows: [], total: 0 };

/**
 * The pick-up cards' documents, started once and awaited twice: the cards
 * render them, and Latest leaves them out (1.9.3) without a second query.
 */
async function loadPickUp(user: SessionUser, scope: SpaceScope, isEditor: boolean, drafts: DraftScope, find: Promise<FindScope>) {
  const [recentlyViewed, { rows: myDrafts, total: draftTotal }] = await Promise.all([
    find.then((f) => listRecentlyViewedBy(user.id, scope, drafts, 5, f)), // Handbooks 1.18.0 (H6)
    isEditor ? listMyDrafts(user, { limit: 3 }) : Promise.resolve(NO_WORK),
  ]);
  // Drafts also appear in "recently viewed" — don't show them twice.
  const draftIds = new Set(myDrafts.map((d) => d.id));
  const continueDocs = recentlyViewed.filter((d) => !draftIds.has(d.id)).slice(0, 4);
  return { myDrafts, draftTotal, continueDocs };
}

type PickUp = Awaited<ReturnType<typeof loadPickUp>>;

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ latest?: string }>;
}) {
  const user = await requireUser();
  await openWhatsNew(user, "app", "navigation");
  const [{ latest: latestView }, caps, scope, drafts, appSettings, hidden, canCreateSpace, ackOn, ai] = await Promise.all([
    searchParams,
    // Same resolution the sidebar and palette use, so the dashboard cannot
    // show a review queue the nav says you have no access to.
    navCapabilities(user),
    spaceScopeFor(user),
    // Continue, Latest and Popular show a draft only in the spaces where the
    // viewer holds document.read_draft (input F6), not wherever they can read.
    draftScopeFor(user),
    getAppSettings(),
    getHiddenDashboardSections(user.id),
    // "New space" on the Spaces tile: the create permission and the page
    // that holds the form (Settings → Spaces).
    Promise.all([
      userHolds(user, "space.create", { legacyMin: "admin" }),
      userHolds(user, "space.manage_members", { legacyMin: "admin" }),
    ]).then(([create, page]) => create && page),
    featureEnabled("policy_ack"),
    aiAvailable(),
  ]);
  const show = (key: string) => !hidden.has(key);
  // Handbooks 1.18.0 (H6): Continue, Latest, Popular and the Spaces tile leave
  // handbook-only documents out for readers (policies to confirm, training
  // and team compliance stay: they are a task, not a find). Started here,
  // awaited by each tile; findScopeFor is cached per request.
  const find = findScopeFor(user);
  // Started here, awaited by the pinned blocks and by Latest.
  const pickUp = loadPickUp(user, scope, caps.isEditor, drafts, find);

  // Edit dashboard offers what this workspace has: no Training switch
  // without the training feature, no Team compliance without read
  // confirmations.
  const editable = DASHBOARD_SECTIONS.filter(
    (s) => (s.key !== "training" || caps.hasTraining) && (s.key !== "compliance" || ackOn)
  ).map(({ key, label, help }) => ({ key, label, help }));

  return (
    <PageContainer>
      {/* Greeting + hero search */}
      <header className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        {/* Edit dashboard sits on the date's line: the greeting's own box
            dissolves into this row (its h1 takes a line of its own), so the
            link follows the date however long the weekday is, and wraps
            under it on a phone. */}
        <div className="flex flex-wrap items-baseline gap-x-3 [&>div]:contents [&_h1]:basis-full">
          <DashboardGreeting name={user.name || user.username} />
          <EditDashboardButton sections={editable} hidden={[...hidden]} />
        </div>
        {/* A real box (1.29.2). Enter, or the magnifier, only searches; Ask
            puts it to the AI as /search opens (1.29.6). The first submit
            button is the one Enter presses, so the magnifier comes first. */}
        <form action="/search" role="search" className="flex w-full gap-2 lg:w-auto lg:min-w-80 lg:max-w-2xl lg:flex-1">
          <span className="relative min-w-0 flex-1">
            <button type="submit" aria-label="Search" data-tt="Search" className={iconButtonClass("quiet", "sm", "absolute left-2 top-1/2 z-10 -translate-y-1/2")}>
              <Search aria-hidden />
            </button>
            <TextInput
              name="q"
              type="search"
              required
              maxLength={SEARCH_QUERY_MAX}
              autoComplete="off"
              enterKeyHint="search"
              aria-label={ai ? "Ask a question or search by keyword" : "Search by keyword"}
              placeholder={ai ? "Search or ask…" : "Search…"}
              className="py-3 pl-10"
            />
          </span>
          {ai ? (
            <Button type="submit" name="ask" value="1" size="lg" icon={<Sparkles />}>
              Ask
            </Button>
          ) : (
            <Button type="submit" size="lg">
              Search
            </Button>
          )}
        </form>
      </header>

      {/* 1.22.0: the CompassDocs Cloud plan's warnings, for admins only (design B1, B2): cloud mode, never self-hosted. */}
      <PlanBannerSlot user={user} place="dashboard" />

      <PinnedBlocks
        user={user}
        caps={caps}
        scope={scope}
        appSettings={appSettings}
        ackOn={ackOn}
        pickUp={pickUp}
        // The status strip replaces the old problems banner (1.17.0).
        status={show("status") && <StatusStrip />}
      />

      {/* The tiles (STYLEGUIDE §Dashboard tiles): two columns once the
          content column is at least 56rem (a container query, not a
          viewport breakpoint, so Normal stacks and Wide/Full split whatever
          the monitor), the right one 19rem; one column below, the right
          column's tiles after the left's. Every tile fetches its own data,
          so the sections render in parallel, and a tile that does not apply
          returns nothing; a column left empty disappears with its gap.
          Overlays inside are portalled Modals: a container is a containing
          block for fixed descendants (STYLEGUIDE §Overlays). */}
      <div className="@container">
        <div className="flex flex-col gap-6 @4xl:flex-row @4xl:items-start">
          <div className="flex min-w-0 flex-1 flex-col gap-6 [&:not(:has(section))]:hidden">
            {show("latest") && (
              <LatestTile
                user={user}
                scope={scope}
                includeDrafts={drafts}
                view={latestView}
                find={find}
                excludeIds={pickUp.then((p) => [...p.myDrafts, ...p.continueDocs].map((d) => d.id))}
              />
            )}
            {show("popular") && <PopularTile scope={scope} includeDrafts={drafts} find={find} />}
            {show("spaces") && <SpacesTile scope={scope} canCreate={canCreateSpace} find={find} />}
            {/* Side by side when both apply and fit; one alone takes the row. */}
            <div className="grid gap-6 empty:hidden [grid-template-columns:repeat(auto-fit,minmax(min(100%,18rem),1fr))]">
              {show("training") && caps.hasTraining && <MyTrainingTile user={user} />}
              {show("compliance") && ackOn && <TeamComplianceTile user={user} />}
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-6 empty:hidden @4xl:w-[19rem] @4xl:shrink-0">
            {show("quick_links") && <QuickLinksTile user={user} />}
            {show("my_team") && <MyTeamTile user={user} />}
            {show("people") && <PeopleThisWeekTile user={user} />}
          </div>
        </div>
      </div>
    </PageContainer>
  );
}

/**
 * Everything above the tiles, in the order it matters (1.29.2): a critical
 * notice, Needs your attention, the status strip, the other news, Pick up
 * where you left off. Only the strip can be hidden.
 */
async function PinnedBlocks({
  user,
  caps,
  scope,
  appSettings,
  ackOn,
  pickUp,
  status,
}: {
  user: SessionUser;
  caps: NavCapabilities;
  scope: SpaceScope;
  appSettings: AppSettings;
  /** The read-confirmation feature (policy_ack) is on. */
  ackOn: boolean;
  pickUp: Promise<PickUp>;
  status: React.ReactNode;
}) {
  const { isEditor, isApprover } = caps;
  const [
    { myDrafts, draftTotal, continueDocs },
    pendingAcks,
    overdueAcks,
    announcements,
    newsletters,
    { rows: reviewsDue, total: reviewTotal },
    { changes: pendingCrs, suggestions: openSuggestions },
    helpdeskRows,
  ] = await Promise.all([
    pickUp,
    // The policies to confirm, in the person's priority (overdue first, then
    // the soonest deadline), and how many are overdue (E1, 1.13.0).
    ackOn ? listPendingAcksFor(user.id, scope) : Promise.resolve([]),
    ackOn ? countOverdueAcksFor(user.id, scope) : Promise.resolve(0),
    listActiveAnnouncementsFor(user.id),
    listDashboardNewslettersFor(user.id),
    isEditor ? listReviewsDue(user, { limit: 3 }) : Promise.resolve(NO_WORK),
    isApprover ? reviewWaiting(user, 3) : Promise.resolve({ changes: NO_REVIEWS, suggestions: NO_REVIEWS }),
    // Helpdesk 1.19.0: approvals waiting for this person and their requests
    // waiting on them. A helpdesk that cannot answer adds no rows.
    caps.showHelp ? helpdeskAttention(user).catch(() => []) : Promise.resolve([]),
  ]);

  const attentionCount =
    pendingAcks.length +
    reviewTotal +
    pendingCrs.total +
    openSuggestions.total +
    helpdeskRows.reduce((n, r) => n + r.count, 0);

  const board = (list: typeof announcements) => (
    <AnnouncementBoard
      initial={list.map((a) => ({
        id: a.id,
        title: a.title,
        body: a.body,
        level: a.level,
        author_name: a.author_name,
        posted_at: String(a.posted_at ?? a.created_at),
        edited_at: a.edited_at ? String(a.edited_at) : null,
        personal: a.target_user_id !== null,
        link: a.link,
      }))}
    />
  );

  return (
    <>
      {board(announcements.filter((a) => a.level === "critical"))}

      {/* Needs your attention — one card for everything waiting on YOU */}
      {attentionCount > 0 && (
        <section className="mb-6 rounded-xl border border-amber-300 bg-amber-50 dark:border-amber-700/60 dark:bg-amber-950/40">
          <h2 className="border-b border-amber-200/70 px-4 py-2.5 text-sm font-semibold text-amber-900 dark:border-amber-800/50 dark:text-amber-200">
            Needs your attention ({attentionCount})
          </h2>
          <div className="divide-y divide-amber-200/60 dark:divide-amber-800/40">
            {pendingCrs.total > 0 && (
              <AttentionRow
                href="/review"
                icon={<GitPullRequest className="h-4 w-4" aria-hidden />}
                label={`${pendingCrs.total} change request${pendingCrs.total === 1 ? "" : "s"} waiting for your review`}
                detail={pendingCrs.rows
                  .map((cr) => cr.title)
                  .join(" · ")}
              />
            )}
            {pendingAcks.length > 0 && (
              // One policy: straight to its confirmation card. More: My
              // policies, which lists them all (B4). The count is the whole
              // list, no longer the first twenty. The label counts the
              // overdue ones and the detail names each deadline (E1). A
              // policy asked through a handbook (1.18.3) is named "{title}
              // (in {handbook})" with no space icon, and alone it opens the
              // handbook reader's confirm bar, never /doc.
              <AttentionRow
                href={
                  pendingAcks.length === 1
                    ? pendingAcks[0].via_handbook
                      ? handbookConfirmHref(pendingAcks[0].via_handbook.id, pendingAcks[0].id)
                      : `/doc/${pendingAcks[0].id}#confirm-reading`
                    : "/todo?kind=policies"
                }
                icon={<ClipboardCheck className="h-4 w-4" aria-hidden />}
                label={`${pendingAcks.length} ${pendingAcks.length === 1 ? "policy needs" : "policies need"} your read confirmation${
                  overdueAcks > 0 ? ` · ${overdueAcks} overdue` : ""
                }`}
                detail={pendingAcks
                  .slice(0, 3)
                  .map((d) => {
                    const due = d.due_at ? `due ${formatDue(d.due_at, settingsForUser(appSettings, user))}` : "";
                    // "Whistleblowing (in Employee Handbook, due 20 Nov)": one bracket, never two.
                    if (d.via_handbook) return `${d.title} (in ${d.via_handbook.title}${due ? `, ${due}` : ""})`;
                    return `${d.space_icon} ${d.title}${due ? ` (${due})` : ""}`;
                  })
                  .join(" · ")}
              />
            )}
            {reviewTotal > 0 && (
              // One: the document itself. More: the whole list (1.29.2).
              <AttentionRow
                href={reviewTotal === 1 ? `/doc/${reviewsDue[0].id}` : "/due-for-review"}
                icon={<CalendarClock className="h-4 w-4" aria-hidden />}
                label={`${reviewTotal} document${reviewTotal === 1 ? "" : "s"} due for content review`}
                detail={reviewsDue
                  .map((d) => `${d.title} (due ${formatDue(d.review_due_at!, settingsForUser(appSettings, user))})`)
                  .join(" · ")}
              />
            )}
            {helpdeskRows.map((r) => (
              <AttentionRow
                key={r.key}
                href={r.href}
                icon={
                  r.key === "hd_approvals" ? (
                    <Stamp className="h-4 w-4" aria-hidden />
                  ) : (
                    <MessageCircleQuestion className="h-4 w-4" aria-hidden />
                  )
                }
                label={r.label}
              />
            ))}
            {openSuggestions.total > 0 && (
              <AttentionRow
                href="/review"
                icon={<MessageSquareText className="h-4 w-4" aria-hidden />}
                label={`${openSuggestions.total} open suggestion${openSuggestions.total === 1 ? "" : "s"} from readers`}
              />
            )}
          </div>
        </section>
      )}

      {status}

      {board(announcements.filter((a) => a.level !== "critical"))}

      <NewsletterBoard
        initial={newsletters.map((n) => ({
          id: n.id,
          subject: n.subject,
          author_name: n.author_name,
          sent_at: String(n.sent_at),
        }))}
      />

      {/* Pick up where you left off */}
      {(continueDocs.length > 0 || myDrafts.length > 0) && (
        <section className="mb-6">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 className="text-lg font-semibold text-slate-900">Pick up where you left off</h2>
            {draftTotal > myDrafts.length && (
              <Link href="/my-drafts" className="text-sm font-medium text-compass-600 hover:text-compass-700">
                All {draftTotal} drafts
              </Link>
            )}
          </div>
          <div className="card-grid gap-3 [--card-min:20rem]">
            {myDrafts.map((d) => (
              <Link
                key={`draft-${d.id}`}
                href={`/doc/${d.id}/edit`}
                className="group flex items-center gap-3 rounded-xl border border-slate-200 bg-surface p-3.5 shadow-xs transition hover:border-compass-300 hover:shadow-md"
              >
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-compass-50 text-compass-600">
                  <PenLine className="h-4 w-4" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-slate-900 group-hover:text-compass-700">
                    {d.title}
                  </span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                    <StatusBadge status="draft" />
                    {d.space_icon} {d.space_name} · {timeAgo(d.updated_at)}
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-300 group-hover:text-compass-500" aria-hidden />
              </Link>
            ))}
            {continueDocs.map((d) => (
              <Link
                key={d.id}
                href={`/doc/${d.id}`}
                className="group flex items-center gap-3 rounded-xl border border-slate-200 bg-surface p-3.5 shadow-xs transition hover:border-compass-300 hover:shadow-md"
              >
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-lg" style={{ backgroundColor: `${d.space_color}1a` }}>
                  {d.space_icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-slate-900 group-hover:text-compass-700">
                    {d.title}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-slate-500">
                    {d.space_name} · updated {timeAgo(d.updated_at)}
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-300 group-hover:text-compass-500" aria-hidden />
              </Link>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function AttentionRow({
  href,
  icon,
  label,
  detail,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
  detail?: string;
}) {
  return (
    <Link
      href={href}
      className="group flex items-start gap-2.5 px-4 py-2.5 transition hover:bg-amber-100/60 dark:hover:bg-amber-900/30"
    >
      <span className="mt-0.5 text-amber-700 dark:text-amber-300">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-amber-900 dark:text-amber-200">{label}</span>
        {detail && (
          <span className="mt-0.5 block truncate text-xs text-amber-700/80 dark:text-amber-300/70">
            {detail}
          </span>
        )}
      </span>
      <ChevronRight
        className="mt-0.5 h-4 w-4 shrink-0 text-amber-400 group-hover:text-amber-600 dark:group-hover:text-amber-300"
        aria-hidden
      />
    </Link>
  );
}
