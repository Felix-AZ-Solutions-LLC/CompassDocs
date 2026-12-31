// The sidebar's sections (1.29.2): a slim rail of icons for the sections and,
// beside it, a panel with what belongs to the one you are in. Which section a
// page is in, what its panel shows, and what this browser remembers. Pure:
// the server draws from it and the browser agrees (test/nav-sections).

import { NAV_ITEMS, type CapKey, type NavItem } from "./nav-items";

/** "other" is a page no section claims (the notifications inbox): nothing on the rail is lit. */
export type NavSection = "home" | "ask" | "spaces" | "handbooks" | "essentials" | "work" | "help" | "settings" | "account" | "other";

/** What the panel can show. */
export type PanelKey = "home" | "spaces" | "handbooks" | "essentials" | "work" | "help";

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
  const root = ROOTS.find(([at]) => isActivePath(pathname, at))?.[1];
  if (root) return root;
  const page = currentNavHref(pathname, NAV_ITEMS);
  return NAV_GROUPS.find((g) => page !== null && g.hrefs.includes(page))?.panel ?? "other";
}

/** The panel that belongs to a section. Ask is one box, and Settings and Account have a list of their own on the page, so none.
 *  Essentials has one on a phone alone: anywhere wider its pages are icons in the bar across the top (1.34.0). */
export function panelForSection(section: NavSection, phone = false): PanelKey | null {
  if (section === "ask" || section === "settings" || section === "account") return null;
  return section === "other" || (section === "essentials" && !phone) ? "home" : section;
}

export interface NavGroup {
  id: "essentials" | "work" | "manage";
  /** The section whose panel lists it. */
  panel: "essentials" | "work";
  label: string;
  /** Addresses of NAV_ITEMS, in order. */
  hrefs: string[];
}

/** The pages without an icon on the rail: what everyone looks things up in (icons in the bar across the top; a panel on a phone), and what waits on you. "manage" is folded under it. */
export const NAV_GROUPS: NavGroup[] = [
  { id: "essentials", panel: "essentials", label: "Essentials", hrefs: ["/directory", "/links", "/news", "/status"] },
  { id: "work", panel: "work", label: "My work", hrefs: ["/todo", "/my-drafts", "/due-for-review", "/review", "/training/overview", "/compliance/overview"] },
  { id: "manage", panel: "work", label: "Manage", hrefs: ["/analytics", "/trash"] },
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
