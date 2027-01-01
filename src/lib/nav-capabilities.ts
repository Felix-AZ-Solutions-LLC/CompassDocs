import "server-only";
import { sectionHiddenInMode } from "./cloud";

// What this user is allowed to see in navigation, resolved once per request.
// The sidebar and the command palette both consume it, so the two can't drift
// — and the palette never has to evaluate an entitlement client-side (it
// couldn't: entitlements and space grants aren't on the session).

import { canAccessSection } from "./section-access";
import { canUseNewsletter } from "./newsletter-access";
import { featureEnabled } from "./ee";
import { canSeeDrafts, editableScopeFor, spaceScopeFor, userHolds } from "./access";
import { hasPolicyInScope } from "./db";
import { teamViewAllowed } from "./team-access";
import { seesHandbooks } from "./handbooks";
import { helpdeskCapabilities } from "./helpdesk/access";
import { reachableSettingsSections } from "./auth";
import type { SessionUser } from "./types";
import type { CapKey } from "./nav-items";
import { NAV_ITEMS } from "./nav-items";
import { PALETTE_COMMANDS } from "./palette-commands";

// The names are historical — they were role rungs until 1.0, and the nav item
// definitions key off them — but each is now a permission question.
export interface NavCapabilities {
  /** Sees drafts: the trash, draft badges, the staff-only nav rows. */
  isEditor: boolean;
  /** Reviews queued changes. */
  isApprover: boolean;
  isAdmin: boolean;
  /** Settings (1.29.14): at least one settings page opens for this person, whatever role gave it. */
  showSettings: boolean;
  showNewsletter: boolean;
  showAnnouncements: boolean;
  /** My to-dos (1.29.10): training is licensed, a policy is in scope, or there is a team to follow. Approvals alone stay under Get help. */
  showTodo: boolean;
  /** Runs read confirmations: licensed, and the Compliance section held. */
  showCompliance: boolean;
  /** Runs training: licensed, and the Training section held. */
  showTraining: boolean;
  /** Training is licensed: a person's own assignments, for the dashboard. */
  hasTraining: boolean;
  /** A policy can be asked of this person (or they run the program): the badge's count. */
  hasPolicies: boolean;
  /** Reads at least one handbook, or may create one (1.18.0). */
  showHandbooks: boolean;
  /** Get help (1.19.0): helpdesk licensed and helpdesk.request held. */
  showHelp: boolean;
  /** The desk (1.19.0): licensed, and an agent, a helpdesk admin or a reports reader. */
  showDesk: boolean;
  /** 1.41.0: may start a workflow on the desk with no ticket first (lib/helpdesk/workflow-starters). */
  startWorkflows: boolean;
  /** Has at least one space they may write in. */
  canAuthor: boolean;
}

/**
 * True when the user has somewhere to put a new document. Computed rather than
 * assumed: offering "New document" to someone with no grants walks them into
 * the "No editable spaces" dead end.
 *
 * No separate rung check any more — editableScopeFor already returns nothing
 * for a user with no authoring rights, and "all" for one holding
 * space.author_all. Asking twice was how the two could disagree.
 */
async function canAuthorFor(user: SessionUser): Promise<boolean> {
  const scope = await editableScopeFor(user);
  return scope === "all" || scope.length > 0;
}

/**
 * Read confirmations in the nav (B4, 1.12.0): the licence first, then the
 * portal's section grant (the Compliance pages) or a policy the person can
 * be asked to confirm (My to-dos). It keeps the to-dos off the sidebar of
 * someone whose workspace keeps every policy in spaces they cannot see, and
 * they stay once everything is confirmed (the EXISTS asks whether a policy
 * is in scope, not whether one is pending).
 */
async function complianceFor(user: SessionUser): Promise<{ runs: boolean; asked: boolean }> {
  if (!(await featureEnabled("policy_ack"))) return { runs: false, asked: false };
  if (await canAccessSection(user, "compliance")) return { runs: true, asked: true };
  return { runs: false, asked: (await hasPolicyInScope(user.id, await spaceScopeFor(user))) || (await teamViewAllowed(user.id)) };
}

async function trainingFor(user: SessionUser): Promise<{ runs: boolean; licensed: boolean }> {
  if (!(await featureEnabled("training"))) return { runs: false, licensed: false };
  return { runs: await canAccessSection(user, "training"), licensed: true };
}

export async function navCapabilities(user: SessionUser): Promise<NavCapabilities> {
  const [showAnnouncements, compliance, training, showHandbooks, canAuthor, isEditor, isApprover, helpdesk, settings] =
    await Promise.all([
      canAccessSection(user, "announcements"),
      complianceFor(user),
      trainingFor(user),
      seesHandbooks(user),
      canAuthorFor(user),
      canSeeDrafts(user),
      userHolds(user, "change_request.read", { legacyMin: "approver" }),
      // A helpdesk that cannot answer (its tables mid-migration) hides the
      // entries rather than breaking every page's shell.
      helpdeskCapabilities(user).catch(() => null),
      reachableSettingsSections(user),
    ]);
  return {
    isEditor,
    isApprover,
    isAdmin: user.role === "admin",
    showSettings: settings.length > 0,
    showNewsletter: canUseNewsletter(user),
    showAnnouncements,
    showTodo: training.licensed || compliance.asked,
    showCompliance: compliance.runs,
    showTraining: training.runs,
    hasTraining: training.licensed,
    hasPolicies: compliance.asked,
    showHandbooks,
    showHelp: !!helpdesk?.licensed && helpdesk.request,
    showDesk: !!helpdesk?.licensed && (helpdesk.agent || helpdesk.admin || helpdesk.reports),
    startWorkflows: !!helpdesk?.licensed && helpdesk.start_workflows,
    canAuthor,
  };
}

export function capAllowed(caps: NavCapabilities, cap: CapKey | null): boolean {
  return cap === null ? true : caps[cap];
}

/** Nav destinations this user may reach. */
export function allowedNavHrefs(caps: NavCapabilities): string[] {
  return NAV_ITEMS.filter((i) => capAllowed(caps, i.cap)).map((i) => i.href);
}

/**
 * The allow-list of command ids the palette may render. Computed server-side
 * so a gated action can't be surfaced — or invoked — from the client.
 */
export function allowedCommandIds(caps: NavCapabilities): string[] {
  // 1.21.0: no command opens a settings section CompassDocs Cloud manages (lib/cloud).
  return PALETTE_COMMANDS.filter((c) => capAllowed(caps, c.cap) && !(c.href && sectionHiddenInMode(c.href))).map((c) => c.id);
}
