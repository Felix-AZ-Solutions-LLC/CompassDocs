// Server wrapper: fetches the sidebar's data and hands it to the client
// component, which owns what is open.

import { cookies } from "next/headers";
import {
  listSpaces,
  listActiveAnnouncementsFor,
  listDashboardNewslettersFor,
  listRecentlyViewedBy,
  countMyOpenTraining,
  countPendingAcksFor,
} from "@/lib/db";
import { countMyPendingApprovals } from "@/lib/helpdesk/approvals";
import { draftScopeFor, spaceScopeFor } from "@/lib/access";
import { currentPagePath } from "@/lib/auth";
import { findScopeFor } from "@/lib/handbook-visibility";
import { getAppSettings } from "@/lib/settings-store";
import { allowedNavHrefs, type NavCapabilities } from "@/lib/nav-capabilities";
import { NAV_COOKIE, readNavPrefs } from "@/lib/nav-sections";
import { readTreeOpen, TREE_COOKIE } from "@/lib/nav-tree";
import { panelStart } from "@/lib/space-panel";
import type { SessionUser } from "@/lib/types";
import { SidebarClient } from "./SidebarClient";
import { helpBadgeCount } from "./helpdesk/help/badge";

// `caps` and `handbooks` come from the layout, which already resolved them
// for the command palette. Recomputing here is how the sidebar and the
// palette used to be able to disagree about the same user.
export async function Sidebar({
  user,
  caps,
  reviewCount,
  handbooks,
  serviceProblems,
}: {
  user: SessionUser;
  caps: NavCapabilities;
  reviewCount: number;
  handbooks: { id: number; title: string; draft: boolean }[];
  /** Services with a problem right now (the bar shows them too). */
  serviceProblems: number;
}) {
  const scope = await spaceScopeFor(user);
  const [spaces, settings, announcements, freshNewsletters, helpCount, trainingCount, pendingAckCount, approvalCount, recents, jar, start] =
    await Promise.all([
      listSpaces(scope),
      getAppSettings(),
      listActiveAnnouncementsFor(user.id),
      listDashboardNewslettersFor(user.id),
      // Counted only when the item shows: approvals waiting for this person
      // plus their requests waiting on them; open assignments; the policies
      // to confirm (B4).
      caps.showHelp ? helpBadgeCount(user) : 0,
      caps.hasTraining ? countMyOpenTraining(user.id) : 0,
      caps.hasPolicies ? countPendingAcksFor(user.id, scope) : 0,
      // The To do list names them too, so its badge counts them (1.29.10).
      caps.showTodo && caps.showHelp ? countMyPendingApprovals(user).catch(() => 0) : 0,
      // The Dashboard's panel: a favorite among them is left out, so a few more than it shows.
      Promise.all([draftScopeFor(user), findScopeFor(user)]).then(([drafts, find]) => listRecentlyViewedBy(user.id, scope, drafts, 8, find)),
      cookies(),
      // Inside a space the panel is that space's: its pages come with the first paint. Never what keeps a page from loading.
      Promise.all([currentPagePath(), getAppSettings()])
        .then(([path, s]) => panelStart(user, scope, path, s.nested_pages_enabled))
        .catch(() => null),
    ]);

  return (
    <SidebarClient
      spaces={spaces.map((s) => ({ id: s.id, slug: s.slug, name: s.name, icon: s.icon }))}
      handbooks={handbooks}
      companyName={settings.company_name}
      recents={recents.map((d) => ({ id: d.id, title: d.title, draft: d.status === "draft" }))}
      prefs={readNavPrefs(jar.get(NAV_COOKIE)?.value)}
      kept={readTreeOpen(jar.get(TREE_COOKIE)?.value)}
      start={start}
      allowed={allowedNavHrefs(caps)}
      badges={{
        "/": { count: announcements.length + freshNewsletters.length, label: "new announcements" },
        "/status": { count: serviceProblems, label: "service problems" },
        "/help": { count: helpCount, label: "waiting on you" },
        "/todo": { count: trainingCount + pendingAckCount + approvalCount, label: "to do" },
        "/review": { count: reviewCount, label: "pending reviews" },
      }}
      isAdmin={caps.isAdmin}
    />
  );
}
