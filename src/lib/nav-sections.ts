// The sidebar's sections (1.29.2): a slim rail of icons for the sections and,
// beside it, a panel with what belongs to the one you are in. Which section a
// page is in, what its panel shows, and what this browser remembers. Pure:
// the server draws from it and the browser agrees (test/nav-sections).

import type { CapKey, NavItem } from "./nav-items";

export type NavSection = "home" | "ask" | "spaces" | "handbooks" | "help" | "more" | "settings" | "account";

/** What the panel can show. */
export type PanelKey = "browse" | "spaces" | "handbooks" | "help";

/** Is `href` the page we're on? The dashboard exactly, any other with what is
 *  below it, on whole segments (/spaces/eng isn't /spaces/eng-ops). */
export function isActivePath(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Is this page of the navigation the one we're on? The longest match wins, so your own record (/compliance/person/me) is a to-do, not the program. */
export function currentNavHref(pathname: string, items: readonly Pick<NavItem, "href" | "at">[]): string | null {
  let best: { href: string; length: number } | null = null;
  for (const i of items) {
    for (const at of i.at ?? [i.href]) {
      if (isActivePath(pathname, at) && at.length > (best?.length ?? 0)) best = { href: i.href, length: at.length };
    }
  }
  return best?.href ?? null;
}

const ROOTS: [string, NavSection][] = [
  ["/search", "ask"],
  ["/spaces", "spaces"],
  ["/doc", "spaces"],
  ["/handbooks", "handbooks"],
  ["/help", "help"],
  ["/admin", "settings"],
  ["/account", "account"],
];

export function sectionForPath(pathname: string): NavSection {
  if (pathname === "/") return "home";
  return ROOTS.find(([root]) => isActivePath(pathname, root))?.[1] ?? "more";
}

/** The panel that belongs to a section. Settings and Account have a list of their own on the page, so none. */
export function panelForSection(section: NavSection): PanelKey | null {
  if (section === "settings" || section === "account") return null;
  return section === "spaces" || section === "handbooks" || section === "help" ? section : "browse";
}

export interface NavGroup {
  id: "everyday" | "work" | "manage";
  label: string;
  /** Addresses of NAV_ITEMS, in order. */
  hrefs: string[];
}

/** The pages without an icon of their own, grouped by what people do. "manage" is folded. */
export const NAV_GROUPS: NavGroup[] = [
  { id: "everyday", label: "Everyday", hrefs: ["/directory", "/links", "/status"] },
  { id: "work", label: "Your work", hrefs: ["/todo", "/my-drafts", "/due-for-review", "/review", "/training/overview", "/compliance/overview"] },
  { id: "manage", label: "Manage", hrefs: ["/announcements", "/newsletter", "/analytics", "/trash"] },
];

/** Pages with an icon on the rail. Every other NAV_ITEMS page is in a group above (test/nav-sections holds the two together). */
export const RAIL_HREFS = ["/", "/search", "/handbooks", "/help", "/desk", "/admin"];

export type CapCheck = (cap: CapKey | null) => boolean;

/* --- What this browser remembers --------------------------------------------
 * One small cookie, read by the server, so the first paint is already right:
 * whether the panel is open and whether "Manage" is unfolded. */

export const NAV_COOKIE = "compass-nav";

export interface NavPrefs {
  panel: boolean;
  manage: boolean;
}

/** null: nothing remembered yet (the panel is open, "Manage" folded). */
export function readNavPrefs(raw: string | undefined | null): NavPrefs | null {
  const m = /^p([01])m([01])$/.exec(raw ?? "");
  return m ? { panel: m[1] === "1", manage: m[2] === "1" } : null;
}

export function navCookie(p: NavPrefs, secure = false): string {
  return `${NAV_COOKIE}=p${p.panel ? 1 : 0}m${p.manage ? 1 : 0}; Path=/; Max-Age=31536000; SameSite=Lax${secure ? "; Secure" : ""}`;
}
