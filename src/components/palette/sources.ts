"use client";

// Where palette results come from. Local sources (commands, nav, spaces,
// recents) score instantly against what's already in memory; remote sources
// (documents, people) hit an API and are debounced and abortable by the
// caller. New surfaces can register their own source without touching the
// palette component.

import type { SearchHit } from "@/lib/types";
import type { Favorite } from "@/lib/favorites-shared";
import { AREA_LABEL, findSettings } from "@/lib/settings-find";
import type { DeskSettingsViewer } from "@/lib/helpdesk/desk-settings-registry";
import type { PaletteItem } from "@/lib/palette-types";
import { bestScore, fuzzy, SCORE_FLOOR } from "@/lib/palette-score";
import { askLabel, NAV_ITEMS, type CapKey } from "@/lib/nav-items";
import { PALETTE_COMMANDS } from "@/lib/palette-commands";
import { foundHref } from "@/lib/find-in-doc";
import { searchHref } from "@/lib/search-query";
import type { PageCommand } from "./palette-store";

export interface SpaceLite {
  id: number;
  name: string;
  slug: string;
  icon?: string;
  category?: string | null;
}

export interface RecentDoc {
  id: number;
  title: string;
  space_name: string;
  space_icon?: string;
}

/** A Links launchpad shortcut, as the bootstrap payload carries it. */
export interface LinkLite {
  id: number;
  title: string;
  url: string;
  description?: string;
}

export interface PersonHit {
  id: number;
  name: string;
  title?: string;
  department?: string;
  email?: string;
  has_photo?: boolean;
}

export interface SourceContext {
  query: string;
  allowedNav: (cap: CapKey | null) => boolean;
  commandIds: Set<string>;
  spaces: SpaceLite[];
  recents: RecentDoc[];
  links: LinkLite[];
  pageCommands: PageCommand[];
  favorites: Favorite[];
  handbooks: { id: number; title: string; draft: boolean }[];
  /** The settings pages this person may open (lib/auth reachableSettingsSections). */
  reachable: Set<string>;
  /** And of the desk's settings (lib/helpdesk/desk-viewer); null without a desk. */
  desk: DeskSettingsViewer | null;
  companyName: string;
  /** Ids most recently activated, best first — used to break score ties. */
  frecency: (id: string) => number;
}

const LIMIT_PER_GROUP = 6;

function take(items: PaletteItem[]): PaletteItem[] {
  return items
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
    .slice(0, LIMIT_PER_GROUP);
}

/** A match on whole letters in a row, not on letters scattered through it: what fuzzy scores 500 and up. */
const SOLID = 500;

/** What this page can do (usePageCommands), then what any page can. In the page's own order. */
export function pageItems(ctx: SourceContext): PaletteItem[] {
  const out: PaletteItem[] = [];
  for (const p of ctx.pageCommands) {
    const label = fuzzy(ctx.query, p.label);
    // They sit above everything, so only a query that really means them brings them up.
    const named = !ctx.query || (label?.score ?? 0) >= SOLID || (p.keywords ?? "").split(" ").some((w) => w.startsWith(ctx.query.toLowerCase()));
    if (!named) continue;
    out.push({ id: `page:${p.id}`, kind: "page", label: p.label, run: p.run, ranges: (label?.score ?? 0) >= SOLID ? label!.ranges : [], hint: p.hotkey });
  }
  return out;
}

/** Actions: the commands the user is allowed, wherever they are. */
export function commandItems(ctx: SourceContext): PaletteItem[] {
  const out: PaletteItem[] = [];
  for (const c of PALETTE_COMMANDS) {
    if (!ctx.commandIds.has(c.id)) continue;
    const m = bestScore(ctx.query, [
      { text: c.label, weight: 1, primary: true },
      { text: c.keywords, weight: 0.55 },
    ]);
    if (!m || m.score < SCORE_FLOOR) continue;
    out.push({
      id: `command:${c.id}`,
      kind: "command",
      label: c.label,
      sub: c.hint,
      href: c.href,
      external: c.external,
      ranges: m.ranges,
      hint: c.keyHint,
      score: m.score + ctx.frecency(`command:${c.id}`),
    });
  }
  return take(out);
}

/** Go to: navigation destinations this user can reach. */
export function navItems(ctx: SourceContext): PaletteItem[] {
  const out: PaletteItem[] = [];
  for (const n of NAV_ITEMS) {
    if (!ctx.allowedNav(n.cap)) continue;
    const m = bestScore(ctx.query, [
      { text: n.label, weight: 1, primary: true },
      { text: n.keywords, weight: 0.55 },
    ]);
    if (!m || m.score < SCORE_FLOOR) continue;
    out.push({
      id: `nav:${n.href}`,
      kind: "nav",
      label: n.label,
      href: n.href,
      external: n.external,
      sub: n.external ? "opens in a new tab" : undefined,
      ranges: m.ranges,
      hint: n.chord ? `g ${n.chord}` : undefined,
      score: m.score + ctx.frecency(`nav:${n.href}`),
    });
  }
  return take(out);
}

export function spaceItems(ctx: SourceContext): PaletteItem[] {
  const out: PaletteItem[] = [];
  for (const s of ctx.spaces) {
    const m = bestScore(ctx.query, [
      { text: s.name, weight: 1, primary: true },
      { text: s.category ?? "", weight: 0.4 },
    ]);
    if (!m || m.score < SCORE_FLOOR) continue;
    out.push({
      id: `space:${s.id}`,
      kind: "space",
      label: s.name,
      sub: s.category ?? undefined,
      href: `/spaces/${s.slug}`,
      emoji: s.icon,
      ranges: m.ranges,
      score: m.score + ctx.frecency(`space:${s.id}`),
    });
  }
  return take(out);
}

/** The person's favorites, in their order until something is typed. */
export function favoriteItems(ctx: SourceContext): PaletteItem[] {
  const out: PaletteItem[] = [];
  ctx.favorites.forEach((f, i) => {
    // 1.29.12: a person with a name of one's own ("Payroll") is still found by theirs.
    const m = bestScore(ctx.query, [
      { text: f.label, weight: 1, primary: true },
      { text: f.name ?? "", weight: 0.9 },
    ]);
    if (!m || m.score < SCORE_FLOOR) return;
    out.push({
      id: `favorite:${f.kind}${f.id}`,
      kind: "favorite",
      label: f.label,
      sub: f.kind === "space" ? "Space" : f.sub,
      href: f.href,
      emoji: f.icon || undefined,
      ranges: fuzzy(ctx.query, f.label)?.ranges ?? [],
      score: m.score - (ctx.query ? 0 : i),
    });
  });
  return take(out);
}

export function handbookItems(ctx: SourceContext): PaletteItem[] {
  if (!ctx.query) return [];
  const out: PaletteItem[] = [];
  for (const h of ctx.handbooks) {
    const m = fuzzy(ctx.query, h.title);
    if (!m || m.score < SCORE_FLOOR) continue;
    out.push({ id: `handbook:${h.id}`, kind: "handbook", label: h.title, sub: h.draft ? "Draft" : undefined, href: `/handbooks/${h.id}`, ranges: m.ranges, score: m.score + ctx.frecency(`handbook:${h.id}`) });
  }
  return take(out);
}

/** Settings, the workspace's and the desk's: the same search as the settings rails' (lib/settings-find), and only what this person may open. */
export function settingItems(ctx: SourceContext): PaletteItem[] {
  if (ctx.query.length < 2 || (ctx.reachable.size === 0 && !ctx.desk)) return [];
  return findSettings({ reachable: [...ctx.reachable], desk: ctx.desk }, ctx.query, { limit: LIMIT_PER_GROUP }).map((h) => ({
    id: `setting:${h.area === "desk" ? "desk:" : ""}${h.kind}:${h.href}`,
    kind: "setting" as const,
    label: h.label,
    sub: [...(h.area === "desk" ? [AREA_LABEL.desk] : []), ...h.trail].join(" › ") || undefined,
    href: h.href,
  }));
}

/** Whatever was typed can still be searched for and asked: the palette never ends in nothing. */
export function fallbackItems(ctx: SourceContext): PaletteItem[] {
  if (!ctx.query) return [];
  return [
    { id: "fallback:search", kind: "fallback", label: `Search everything for “${ctx.query}”`, href: searchHref(ctx.query) },
    { id: "fallback:ask", kind: "fallback", label: `${askLabel(ctx.companyName)}: “${ctx.query}”`, href: searchHref(ctx.query, true) },
  ];
}

/** Recently viewed documents — the empty-query default. */
export function recentItems(ctx: SourceContext): PaletteItem[] {
  if (ctx.query) return [];
  return ctx.recents.filter((r) => !ctx.favorites.some((f) => f.kind === "doc" && f.id === r.id)).slice(0, LIMIT_PER_GROUP).map((r) => ({
    id: `recent:${r.id}`,
    kind: "recent" as const,
    label: r.title,
    sub: r.space_name,
    href: `/doc/${r.id}`,
    emoji: r.space_icon,
  }));
}

/** `query` is what they were found by: each opens at the words (lib/find-in-doc). */
export function docItems(hits: SearchHit[], query = ""): PaletteItem[] {
  return hits.map((h) => ({
    id: `doc:${h.id}`,
    kind: "doc" as const,
    label: h.title,
    sub: h.space_name,
    href: foundHref(query, h),
    emoji: h.space_icon,
    snippetHtml: h.snippet || undefined,
  }));
}

export function personItems(people: PersonHit[]): PaletteItem[] {
  return people.map((p) => ({
    id: `person:${p.id}`,
    kind: "person" as const,
    label: p.name,
    sub: [p.title, p.department].filter(Boolean).join(" · ") || p.email,
    href: `/directory/${p.id}`,
    photoId: p.has_photo ? p.id : undefined,
  }));
}

/** Links: the launchpad's shortcuts, indexed so "Clio" finds the tool. */
export function linkItems(ctx: SourceContext): PaletteItem[] {
  if (!ctx.query) return [];
  const out: PaletteItem[] = [];
  for (const l of ctx.links) {
    let host = "";
    try {
      host = new URL(l.url).hostname.replace(/^www\./, "");
    } catch {
      host = l.url;
    }
    const m = bestScore(ctx.query, [
      { text: l.title, weight: 1, primary: true },
      { text: l.description ?? "", weight: 0.4 },
      { text: host, weight: 0.5 },
    ]);
    if (!m || m.score < SCORE_FLOOR) continue;
    out.push({
      id: `link:${l.id}`,
      kind: "link",
      label: l.title,
      sub: l.description || host,
      href: l.url,
      external: true,
      ranges: m.ranges,
      score: m.score + ctx.frecency(`link:${l.id}`),
    });
  }
  return take(out);
}
