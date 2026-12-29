"use client";

// The settings rail: sections grouped by area (Platform / Content / People &
// access / AI / Operations) with a search box over everything the console
// contains — sections, their routed pages and the cards inside them
// ("Workspace › Trash retention" links straight to the card). Section
// identity lives in lib/settings-sections, shared with each page's
// SettingsPage header and SubNav. Rows and group labels are the shared rail
// recipe (components/RailLink).
//
// The search box, results and grouped rows are the shared SettingsRail
// (1.20.13), which the desk's settings rail uses too; this file decides what
// the rows are and who may see them. Keyboard and the live count: see there.

import { usePathname } from "next/navigation";
import { LayoutGrid } from "lucide-react";
import { SETTINGS_GROUPS, SETTINGS_SECTIONS, canOpenSection, sectionLanding } from "@/lib/settings-sections";
import { SETTINGS_HOME } from "@/lib/settings-find";
import type { DeskSettingsViewer } from "@/lib/helpdesk/desk-settings-registry";
import { RailLink } from "./RailLink";
import { SettingsRail } from "./SettingsRail";
import { railHits, useSettingsVisit } from "./settings-hits";

export function SettingsNav({ reachable, desk = null }: { reachable: string[]; /** What this person may open of the desk's settings, for the search (1.29.14). */ desk?: DeskSettingsViewer | null }) {
  const pathname = usePathname();
  useSettingsVisit({ reachable, desk }, pathname);
  // A section may have pages of its own (/admin/directory/fields); the rail
  // entry stays lit for all of them. The longest match wins.
  const path =
    SETTINGS_SECTIONS.filter((s) => pathname === s.href || pathname.startsWith(`${s.href}/`))
      .sort((a, b) => b.href.length - a.href.length)[0]?.href ?? pathname;
  // The rail lists only what this user may open — the layout resolves that from
  // each section's permission, so a delegated role sees its one section rather
  // than twenty links that redirect home. Pages and topics inherit their
  // section's reachability, except a page with its own permission (1.19.1):
  // it shows for its holders, and a section reached only through such a
  // page is listed and lands on it.
  const allowed = new Set(reachable);
  const sections = SETTINGS_SECTIONS.filter((s) => canOpenSection(allowed, s));
  const groups = SETTINGS_GROUPS.map((g) => ({
    label: g.label,
    entries: g.sections
      .filter((s) => canOpenSection(allowed, s))
      .map((s) => ({ href: sectionLanding(allowed, s), icon: s.icon, label: s.label, active: path === s.href })),
  })).filter((g) => g.entries.length > 0);
  const search = (q: string) => railHits({ reachable, desk }, q, "workspace", (href) => path === href);
  const home = { href: SETTINGS_HOME, icon: LayoutGrid, label: "Overview", active: pathname === SETTINGS_HOME };

  return (
    <div className="flex shrink-0 flex-col gap-1 sm:w-rail">
      <SettingsRail
        label="Settings sections"
        home={home}
        groups={groups}
        search={search}
        phone={
          /* Mobile: one horizontally scrollable flat row. */
          <nav aria-label="Settings sections" className="flex gap-1 overflow-x-auto sm:hidden">
            <span className="shrink-0 whitespace-nowrap">
              <RailLink href={home.href} icon={home.icon} label={home.label} active={home.active} />
            </span>
            {sections.map((s) => (
              <span key={s.href} className="shrink-0 whitespace-nowrap">
                <RailLink href={sectionLanding(allowed, s)} icon={s.icon} label={s.label} active={path === s.href} />
              </span>
            ))}
          </nav>
        }
      />
    </div>
  );
}
