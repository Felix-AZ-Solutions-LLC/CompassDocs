// The app's navigation destinations, as data. The command palette uses this to
// offer "Go to" results and to bind the `g` chords; the sidebar renders the
// same set. Isomorphic — icons are component references, gates are capability
// keys the server evaluates (see lib/nav-capabilities).

import type { LucideIcon } from "lucide-react";
import {
  Activity,
  BookOpen,
  BookUser,
  GraduationCap,
  Headset,
  Home,
  LifeBuoy,
  Newspaper,
  ChartColumn,
  Settings,
  ShieldCheck,
  Sparkles,
  SquareArrowOutUpRight,
  CalendarClock,
  ClipboardList,
  FilePen,
  ListTodo,
  Trash2,
} from "lucide-react";

/** Keys into NavCapabilities. `null` means everyone sees it. */
export type CapKey =
  | "isEditor"
  | "isApprover"
  | "isAdmin"
  /** Settings (1.29.14): at least one settings page opens for this person. */
  | "showSettings"
  | "showNewsletter"
  | "showAnnouncements"
  /** My to-dos (1.29.10): policies, training and approvals that wait on this person, or a team to follow. */
  | "showTodo"
  /** The Compliance section's own pages: licensed, and the section held. */
  | "showCompliance"
  /** Training's own pages: licensed, and the section held. */
  | "showTraining"
  | "showHandbooks"
  /** Get help (1.19.0): the helpdesk is licensed and the person holds helpdesk.request. */
  | "showHelp"
  /** The desk (1.19.0): licensed, and an agent, a helpdesk admin or a reports reader. */
  | "showDesk"
  /** 1.41.0: may start a workflow on the desk with no ticket (lib/helpdesk/workflow-starters). */
  | "startWorkflows"
  | "canAuthor";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Extra words people search for. */
  keywords: string;
  /** Capability required to show this destination; null = always. */
  cap: CapKey | null;
  /** The second key of its `g` chord, when it has one. */
  chord?: string;
  /** 1.29.10: the addresses it is current on, when they aren't simply its own and those below it (Training runs at /training/overview; a deck being taken at /training/take is a to-do). */
  at?: readonly string[];
  /** Opens in its own tab (the desk, 1.19.0, is a workspace that stays open beside CompassDocs). */
  external?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Dashboard", icon: Home, keywords: "home start overview my work", cap: null, chord: "h" },
  { href: "/search", label: "Ask", icon: Sparkles, keywords: "ai answers question search everything", cap: null, chord: "a" },
  { href: "/directory", label: "Directory", icon: BookUser, keywords: "people staff phone contact who", cap: null, chord: "p" },
  { href: "/links", label: "Links", icon: SquareArrowOutUpRight, keywords: "shortcuts tools launchpad apps", cap: null, chord: "l" },
  { href: "/news", label: "News", icon: Newspaper, keywords: "announcements notices newsletters posts updates archive", cap: null, chord: "n", at: ["/news", "/announcements", "/newsletter"] },
  { href: "/status", label: "Status", icon: Activity, keywords: "service incidents uptime outage", cap: null, chord: "s" },
  { href: "/handbooks", label: "Handbooks", icon: BookOpen, keywords: "handbook policies sops procedures bundle read print confirm employee staff onboarding", cap: "showHandbooks" },
  { href: "/help", label: "Get help", icon: LifeBuoy, keywords: "helpdesk support it hr facilities request ticket problem broken access laptop approvals", cap: "showHelp" },
  { href: "/desk", label: "Desk", icon: Headset, keywords: "helpdesk agent tickets queue support workspace", cap: "showDesk", external: true },
  {
    href: "/todo",
    label: "My to-dos",
    icon: ListTodo,
    keywords: "my policies policy read confirm confirmation acknowledge training courses learning approvals decide due overdue team todo",
    cap: "showTodo",
    chord: "t",
    at: ["/todo", "/training/take", "/training/certificate", "/compliance/person/me"],
  },
  {
    href: "/training/overview",
    label: "Training",
    icon: GraduationCap,
    keywords: "run training courses decks programs assign people learning",
    cap: "showTraining",
    at: ["/training/overview", "/training/decks", "/training/people", "/training/programs", "/training/evidence", "/training/settings", "/training/person", "/training/preview", "/training/archived"],
  },
  { href: "/review", label: "Review queue", icon: ClipboardList, keywords: "approve suggestions change requests pending", cap: "isApprover", chord: "r" },
  { href: "/my-drafts", label: "My drafts", icon: FilePen, keywords: "unfinished writing documents mine continue", cap: "isEditor" },
  { href: "/due-for-review", label: "Due for review", icon: CalendarClock, keywords: "overdue outdated check again schedule documents", cap: "isEditor" },
  { href: "/compliance/overview", label: "Compliance", icon: ShieldCheck, keywords: "run policies policy read confirmations acknowledgments acknowledgements people sets evidence", cap: "showCompliance", chord: "c", at: ["/compliance"] },
  { href: "/analytics", label: "Analytics", icon: ChartColumn, keywords: "usage views reports metrics", cap: "isApprover" },
  { href: "/trash", label: "Trash", icon: Trash2, keywords: "deleted removed restore recycle", cap: "isEditor" },
  { href: "/admin", label: "Settings", icon: Settings, keywords: "admin configure workspace system", cap: "showSettings", chord: "," },
];

/** The Ask destination's label everywhere it appears (sidebar, dashboard
 *  hero, the page itself): one source, so they cannot disagree. */
export function askLabel(companyName?: string | null): string {
  return `Ask ${companyName || "CompassDocs"}`;
}

/** The chord map: second key → destination, filtered by capability. */
export function navChords(allowed: (cap: CapKey | null) => boolean): Map<string, NavItem> {
  const m = new Map<string, NavItem>();
  for (const item of NAV_ITEMS) {
    if (item.chord && allowed(item.cap)) m.set(item.chord, item);
  }
  return m;
}
