// One search over every setting (1.29.14): the workspace's settings
// (lib/settings-sections) and the desk's (lib/helpdesk/desk-settings-registry),
// from either rail, from the front page and from Ctrl K. Only rows the
// person may open are ever ranked. Pure, client-safe.

import type { LucideIcon } from "lucide-react";
import { rankSettings } from "./settings-search";
import { SETTINGS_INDEX, SETTINGS_SECTIONS, canOpenEntry, canOpenPage, canOpenSection, sectionLanding } from "./settings-sections";
import {
  DESK_SETTINGS_HOME,
  DESK_SETTINGS_INDEX,
  canOpenDeskSettingsPage,
  deskSectionLanding,
  deskSectionPages,
  deskSettingsPageFor,
  type DeskSettingsViewer,
} from "./helpdesk/desk-settings-registry";

/** The front page of Settings. */
export const SETTINGS_HOME = "/admin";

export type SettingsArea = "workspace" | "desk";

/** What one person may open. `desk` is null for someone who has no desk. */
export interface SettingsReach {
  reachable: readonly string[];
  desk: DeskSettingsViewer | null;
}

export interface SettingsHit {
  key: string;
  area: SettingsArea;
  kind: "section" | "page" | "topic";
  href: string;
  label: string;
  icon: LucideIcon;
  /** Where it is, without the area: ["Workspace"], ["Email"]. */
  trail: string[];
  haystack: string;
}

export const AREA_LABEL: Record<SettingsArea, string> = { workspace: "Workspace settings", desk: "Desk settings" };

function workspaceRows(reachable: readonly string[]): SettingsHit[] {
  const set = new Set(reachable);
  return SETTINGS_INDEX.filter((e) => canOpenEntry(set, e)).map((e) => ({
    key: `workspace:${e.kind}:${e.href}`,
    area: "workspace",
    kind: e.kind,
    href: e.kind === "section" ? sectionLanding(set, e.section) : e.href,
    label: e.label,
    icon: e.section.icon,
    trail: e.kind === "section" ? [] : [e.section.label],
    haystack: e.haystack,
  }));
}

function deskRows(viewer: DeskSettingsViewer): SettingsHit[] {
  return DESK_SETTINGS_INDEX.filter((h) =>
    h.kind === "section" ? deskSectionPages(viewer, h.section).length > 0 : canOpenDeskSettingsPage(viewer, h.page)
  ).map((h) => ({
    key: `desk:${h.kind}:${h.kind === "section" ? h.section.key : h.href}`,
    area: "desk",
    kind: h.kind,
    href: h.kind === "section" ? deskSectionLanding(viewer, h.section) : h.href,
    label: h.label,
    icon: h.section.icon,
    trail: h.trail,
    haystack: `${h.haystack} desk helpdesk`,
  }));
}

/**
 * The settings that match, best first. Equal matches keep the area the
 * person is in first. A setting both areas list (the Duo check) is one row.
 */
export function findSettings(reach: SettingsReach, query: string, opts: { from?: SettingsArea; limit?: number } = {}): SettingsHit[] {
  const workspace = workspaceRows(reach.reachable);
  const desk = reach.desk ? deskRows(reach.desk) : [];
  const rows = opts.from === "desk" ? [...desk, ...workspace] : [...workspace, ...desk];
  const seen = new Set<string>();
  return rankSettings(rows, query, (r) => r.label, (r) => r.haystack)
    .filter((r) => {
      // The section and its first page share an address; only another area's copy of the same place goes.
      const at = `${r.href}|${r.area}`;
      if (seen.has(`${r.href}|${r.area === "desk" ? "workspace" : "desk"}`)) return false;
      seen.add(at);
      return true;
    })
    .slice(0, opts.limit ?? 12);
}

/** A page someone can come back to: a section's own page, or one of its pages. */
export interface SettingsPlace {
  href: string;
  label: string;
  /** Whose page it is, when the label alone doesn't say: "Directory", "Desk". */
  of?: string;
  icon: LucideIcon;
  area: SettingsArea;
}

/** The settings page an address is, if this person may open it; null for anything else. */
export function settingsPlace(reach: SettingsReach, path: string): SettingsPlace | null {
  if (path === DESK_SETTINGS_HOME) return null;
  if (path.startsWith(`${DESK_SETTINGS_HOME}/`) || path === "/desk/setup") {
    const at = reach.desk && deskSettingsPageFor(path);
    if (!at || at.page.unlisted || !canOpenDeskSettingsPage(reach.desk!, at.page)) return null;
    return { href: at.page.href, label: at.page.label === "Settings" ? at.section.label : at.page.label, of: "Desk", icon: at.page.icon, area: "desk" };
  }
  const under = (href: string) => path === href || path.startsWith(`${href}/`);
  const section = SETTINGS_SECTIONS.filter((s) => under(s.href)).sort((a, b) => b.href.length - a.href.length)[0];
  if (!section) return null;
  const page = (section.pages ?? []).filter((p) => p.href !== section.href && under(p.href)).sort((a, b) => b.href.length - a.href.length)[0];
  if (page) return canOpenPage(reach.reachable, section, page) ? { href: page.href, label: page.label, of: section.label, icon: page.icon ?? section.icon, area: "workspace" } : null;
  return reach.reachable.includes(section.href) ? { href: section.href, label: section.label, icon: section.icon, area: "workspace" } : null;
}

/** Where most workspaces go first, for someone who has not been anywhere yet. */
const COMMON = ["/admin/users", "/admin/workspace", "/admin/spaces", "/admin/groups", "/admin/sso", "/admin/notifications/email", "/admin/ai", "/admin/links", "/admin/audit"];

/** The pages to offer: the ones used most, then common ones, then whatever this person may open. Never one they may not. */
export function usualPlaces(reach: SettingsReach, used: readonly string[], limit = 6): { places: SettingsPlace[]; used: number } {
  const out = new Map<string, SettingsPlace>();
  const add = (href: string) => {
    const p = settingsPlace(reach, href);
    if (p && out.size < limit) out.set(p.href, p);
  };
  used.forEach(add);
  const n = out.size;
  COMMON.forEach(add);
  for (const s of SETTINGS_SECTIONS) if (canOpenSection(reach.reachable, s)) add(sectionLanding(reach.reachable, s));
  return { places: [...out.values()], used: n };
}

/** Whether a settings address opens for this person: its page's own permission, wherever it is. */
export function canOpenSettingsHref(reach: SettingsReach, href: string): boolean {
  const path = href.split(/[?#]/)[0];
  if (path === SETTINGS_HOME) return reach.reachable.length > 0;
  if (path === DESK_SETTINGS_HOME) return reach.desk !== null;
  return settingsPlace(reach, path) !== null;
}


