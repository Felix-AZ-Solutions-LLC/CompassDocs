"use client";

// The panel that slides out beside the rail (STYLEGUIDE §The sidebar): what belongs
// to the section you're in, with your favorites on top. Inside a space it is
// that space's own (1.37.0, SpacePanel): its name and its pages, and "All
// spaces" for the list, without leaving the page.

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, BookOpen, ChevronRight, FileText, Inbox, LifeBuoy, Plus, Send, ShieldCheck, UserRound, X } from "lucide-react";
import { iconButtonClass } from "@/components/Button";
import { chipClass } from "@/components/Chip";
import { SectionEmpty } from "@/components/form";
import { LinkPending } from "@/components/PendingLink";
import { RAIL_GROUP_TEXT, railIconClass, railRowClass } from "@/components/RailLink";
import { SidebarSpaceTree, type TreeTurns, type WithinSpace } from "@/components/SidebarSpaceTree";
import { NAV_ITEMS } from "@/lib/nav-items";
import { NAV_GROUPS, currentNavHref, isActivePath, type NavGroup, type PanelKey } from "@/lib/nav-sections";
import type { Place } from "@/lib/nav-tree";
import { useFavorites } from "./Favorites";

export interface SpaceLite {
  id: number;
  slug: string;
  name: string;
  icon: string;
}

/** Work waiting on a page, by its address: the number and what it counts. */
export type NavBadges = Record<string, { count: number; label: string } | undefined>;

/** A document they opened lately. */
export interface RecentDoc {
  id: number;
  title: string;
  draft: boolean;
}

export function SidebarPanel({
  show,
  allowed,
  badges,
  spaces,
  handbooks,
  recents,
  recentShown,
  isAdmin,
  manageOpen,
  onManage,
  tree,
  place,
  current,
  within,
}: {
  show: PanelKey;
  /** The addresses this person's sidebar has (lib/nav-capabilities). */
  allowed: string[];
  badges: NavBadges;
  spaces: SpaceLite[];
  handbooks: { id: number; title: string; draft: boolean }[];
  recents: RecentDoc[];
  /** At most this many of them. */
  recentShown: number;
  isAdmin: boolean;
  manageOpen: boolean;
  onManage: (open: boolean) => void;
  /** Which branches of the spaces' tree are open. */
  tree: TreeTurns;
  /** Where the document being read is. */
  place: Place | null;
  /** The space the page is in, when it is in one. */
  current: number | null;
  within: WithinSpace;
}) {
  const pathname = usePathname();
  // "All spaces" was pressed: the list is there until the next page.
  const [listing, setListing] = useState(false);
  const [at, setAt] = useState(pathname);
  if (at !== pathname) {
    setAt(pathname);
    setListing(false);
  }
  const box = useRef<HTMLDivElement>(null);
  const turned = useRef(false);
  function list(on: boolean) {
    turned.current = true;
    setListing(on);
  }
  // The button pressed is gone: the keyboard goes on from its counterpart.
  useEffect(() => {
    if (!turned.current) return;
    turned.current = false;
    box.current?.querySelector<HTMLElement>(listing ? "[data-current-space] a" : "[data-all-spaces]")?.focus({ preventScroll: !listing });
  }, [listing]);

  const space = show === "spaces" ? spaces.find((s) => s.id === current) : undefined;
  if (space && !listing) {
    return (
      <div ref={box} className={turned.current ? "nav-swap" : undefined}>
        <SpacePanel key={space.id} {...{ space, tree, within }} place={place?.spaceId === space.id ? place : null} onAll={() => list(true)} />
      </div>
    );
  }
  return (
    <div
      ref={box}
      className={space && turned.current ? "nav-swap" : undefined}
      // A link to the page that is already on screen goes nowhere, so it gives the space's own panel back.
      onClick={(e: MouseEvent) => {
        const to = (e.target as HTMLElement).closest("a")?.getAttribute("href");
        if (space && to === pathname) list(false);
      }}
    >
      <FavoritesList />
      {show === "home" && <Recent recents={recents} most={recentShown} />}
      {NAV_GROUPS.filter((g) => g.panel === show).map((g) => <Group key={g.id} group={g} {...{ allowed, badges, manageOpen, onManage }} />)}
      {show === "spaces" && <Spaces {...{ spaces, isAdmin, tree, place }} />}
      {show === "handbooks" && <Handbooks handbooks={handbooks} />}
      {show === "help" && (
        <PanelNav label="Get help" title="Get help">
          <PanelRow href="/help" exact icon={<LifeBuoy />} label="Guides and requests" />
          <PanelRow href="/help/new" icon={<Send />} label="Send a request" />
          <PanelRow href="/help/requests" icon={<Inbox />} label="My requests" />
          <PanelRow href="/help/approvals" icon={<ShieldCheck />} label="Approvals" />
        </PanelNav>
      )}
    </div>
  );
}

/** The space being read, and nothing else: back to them all, its name, its pages. */
function SpacePanel({ space, place, tree, within, onAll }: { space: SpaceLite; place: Place | null; tree: TreeTurns; within: WithinSpace; onAll: () => void }) {
  const here = usePathname() === `/spaces/${space.slug}`;
  return (
    <nav aria-label={`Pages in ${space.name}`} className="px-2 pb-3">
      <button type="button" data-all-spaces onClick={onAll} className={`${railRowClass(false, { dense: true })} w-full pointer-coarse:min-h-11`}>
        <ArrowLeft className={`h-4 w-4 ${railIconClass(false)}`} aria-hidden />
        All spaces
      </button>
      <hr className="mx-3 my-2 border-slate-200" />
      <Link
        href={`/spaces/${space.slug}`}
        aria-current={here ? "page" : "true"}
        className={`mb-1 flex items-start gap-2 rounded-lg px-3 py-1.5 text-sm font-semibold pointer-coarse:min-h-11 pointer-coarse:items-center ${here ? "bg-compass-50 text-compass-700" : "text-slate-900 hover:bg-slate-100"}`}
      >
        <span aria-hidden>{space.icon}</span>
        <span className="min-w-0 flex-1 break-words leading-snug">{space.name}</span>
        <LinkPending />
      </Link>
      <SidebarSpaceTree space={space} place={place} tree={tree} within={within} />
    </nav>
  );
}

function PanelNav({ label, title, action, children }: { label: string; title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <nav aria-label={label} className="px-2 pb-3">
      <div className="flex min-h-7 items-center justify-between gap-2 px-3">
        <h2 className={RAIL_GROUP_TEXT}>{title}</h2>
        {action}
      </div>
      {children}
    </nav>
  );
}

function PanelRow({
  href,
  icon,
  label,
  exact = false,
  current,
  badge,
  wrap = false,
  children,
}: {
  href: string;
  icon: ReactNode;
  label: string;
  /** Current only on this address, not on the ones below it. */
  exact?: boolean;
  /** Said by the list it is in (a page whose addresses aren't simply its own and those below). */
  current?: boolean;
  badge?: { count: number; label: string };
  /** A name someone wrote (a handbook's title) wraps; a page's label is short. */
  wrap?: boolean;
  children?: ReactNode;
}) {
  const pathname = usePathname();
  const active = current ?? (exact ? pathname === href : isActivePath(pathname, href));
  return (
    <Link href={href} aria-current={active ? "page" : undefined} className={railRowClass(active, { dense: true })}>
      <span className={`${railIconClass(active)} [&>svg]:h-4 [&>svg]:w-4`} aria-hidden>
        {icon}
      </span>
      <span className={`min-w-0 flex-1 ${wrap ? "break-words leading-snug" : "truncate"}`}>{label}</span>
      {children}
      <LinkPending />
      {badge && badge.count > 0 ? (
        <span className={chipClass("accent")}>
          {badge.count}
          <span className="sr-only"> {badge.label}</span>
        </span>
      ) : null}
    </Link>
  );
}

function Group({
  group,
  allowed,
  badges,
  manageOpen,
  onManage,
}: {
  group: NavGroup;
  allowed: string[];
  badges: NavBadges;
  manageOpen: boolean;
  onManage: (open: boolean) => void;
}) {
  const pathname = usePathname();
  const items = group.hrefs.flatMap((href) => (allowed.includes(href) ? NAV_ITEMS.filter((i) => i.href === href) : []));
  if (items.length === 0) return null;
  const at = currentNavHref(pathname, NAV_ITEMS);
  const rows = items.map((i) => <PanelRow key={i.href} href={i.href} icon={<i.icon />} label={i.label} badge={badges[i.href]} current={i.href === at} />);
  if (group.id !== "manage") {
    return (
      <PanelNav label={group.label} title={group.label}>
        {rows}
      </PanelNav>
    );
  }
  // Rarely opened, so folded; never while it holds the page you're on.
  const here = items.some((i) => i.href === at);
  const open = manageOpen || here;
  return (
    <nav aria-label={group.label} className="px-2 pb-3">
      <h2>
        <button
          type="button"
          onClick={() => onManage(!open)}
          disabled={here}
          aria-expanded={open}
          className={`flex min-h-7 w-full items-center justify-between gap-2 rounded-lg px-3 hover:bg-slate-100 disabled:hover:bg-transparent ${RAIL_GROUP_TEXT}`}
        >
          {group.label}
          {!here && <ChevronRight className={`h-4 w-4 text-slate-400 transition-transform ${open ? "rotate-90" : ""}`} aria-hidden />}
        </button>
      </h2>
      {open && rows}
    </nav>
  );
}

/** People come after the pages, this many of them: the rest are a click away, at the top of the Directory. */
const PEOPLE_SHOWN = 5;

function FavoritesList() {
  const { list: everything, remove } = useFavorites();
  const people = everything.filter((f) => f.kind === "person");
  const list = [...everything.filter((f) => f.kind !== "person"), ...people.slice(0, PEOPLE_SHOWN)];
  const pathname = usePathname();
  const box = useRef<HTMLElement>(null);
  const [busy, setBusy] = useState(false);
  async function off(at: number) {
    if (busy) return;
    setBusy(true);
    const done = await remove(list[at].kind, list[at].id);
    setBusy(false);
    // The button just went away: keep the keyboard in the list, on the row that took its place.
    if (done) requestAnimationFrame(() => (box.current?.querySelectorAll<HTMLElement>("li a")[Math.min(at, list.length - 2)] ?? box.current)?.focus());
  }
  return (
    <nav ref={box} tabIndex={-1} aria-label="Favorites" className="px-2 pb-3 outline-none">
      <h2 className={`${RAIL_GROUP_TEXT} flex min-h-7 items-center px-3`}>Favorites</h2>
      {list.length === 0 ? (
        <SectionEmpty className="px-3 text-xs">Star a page, a space or a person to keep it here.</SectionEmpty>
      ) : (
        <ul>
          {list.map((f, i) => {
            const active = f.kind === "space" ? isActivePath(pathname, f.href) : pathname === f.href;
            return (
              <li key={`${f.kind}${f.id}`} className={`group flex items-center rounded-lg pr-1 ${active ? "bg-compass-50 text-compass-700" : "text-slate-600 hover:bg-slate-100"}`}>
                <Link href={f.href} prefetch={false} aria-current={active ? "page" : undefined} className="flex min-w-0 flex-1 items-start gap-2 rounded-lg py-1.5 pl-3 text-sm font-medium">
                  <span aria-hidden>{f.kind === "person" ? <UserRound className={`mt-0.5 h-4 w-4 ${railIconClass(active)}`} /> : f.icon}</span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 break-words leading-snug">{f.label}</span>
                    {f.sub && (
                      <span className="block truncate text-xs font-normal text-slate-500">
                        {f.sub}
                        {f.draft && " · Draft"}
                      </span>
                    )}
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={() => void off(i)}
                  data-tt="Remove"
                  aria-label={`Remove ${f.label} from favorites`}
                  className={iconButtonClass("quiet", "sm", "opacity-0 focus-visible:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100")}
                >
                  <X aria-hidden />
                </button>
              </li>
            );
          })}
          {people.length > PEOPLE_SHOWN && (
            <li>
              <Link href="/directory" className="block rounded-lg px-3 py-1.5 text-xs font-medium text-compass-600 hover:underline">
                All {people.length} people
              </Link>
            </li>
          )}
        </ul>
      )}
    </nav>
  );
}

function Spaces({
  spaces,
  isAdmin,
  tree,
  place,
}: {
  spaces: SpaceLite[];
  isAdmin: boolean;
  tree: TreeTurns;
  place: Place | null;
}) {
  const pathname = usePathname();
  // A document's address doesn't name its space: the page says it (nav-place).
  const inDoc = /^\/doc\/\d/.test(pathname) ? place : null;
  return (
    <PanelNav
      label="Spaces"
      title="Spaces"
      action={
        isAdmin && (
          <Link href="/admin/spaces" data-tt="Manage spaces" aria-label="Manage spaces" className={iconButtonClass("quiet")}>
            <Plus aria-hidden />
          </Link>
        )
      }
    >
      {spaces.length === 0 && <SectionEmpty className="px-3 text-xs">No spaces yet.</SectionEmpty>}
      <ul>
        {spaces.map((s) => {
          const active = isActivePath(pathname, `/spaces/${s.slug}`);
          const holds = inDoc?.spaceId === s.id;
          const open = tree.isOpen("spaces", s.id, active || holds);
          // Reading a document in it: its own row is lit while the pages show, the space's when they're folded away.
          const lit = active || (holds && !open);
          return (
            <li key={s.id} data-current-space={active || holds ? "" : undefined}>
              <span className={`flex items-center rounded-lg ${lit ? "bg-compass-50 text-compass-700" : holds ? "text-compass-700 hover:bg-slate-100" : "text-slate-600 hover:bg-slate-100"}`}>
                <button
                  type="button"
                  onClick={() => tree.turn("spaces", s.id, !open)}
                  aria-expanded={open}
                  aria-label={`Pages in ${s.name}`}
                  data-tt={open ? "Hide pages" : "Show pages"}
                  className={iconButtonClass("quiet")}
                >
                  <ChevronRight className={`transition-transform ${open ? "rotate-90" : ""}`} />
                </button>
                <Link href={`/spaces/${s.slug}`} aria-current={active ? "page" : holds ? "true" : undefined} className="flex min-w-0 flex-1 items-start gap-2 rounded-lg py-1.5 pr-2 text-sm font-medium">
                  <span aria-hidden>{s.icon}</span>
                  <span className="min-w-0 break-words leading-snug">{s.name}</span>
                </Link>
              </span>
              {open && <SidebarSpaceTree space={s} place={holds ? inDoc : null} tree={tree} />}
            </li>
          );
        })}
      </ul>
    </PanelNav>
  );
}

/** What they read last, for the way back. A favorite is already above, so it isn't listed twice. */
function Recent({ recents, most }: { recents: RecentDoc[]; most: number }) {
  const { has } = useFavorites();
  const list = recents.filter((d) => !has("doc", d.id)).slice(0, most);
  if (list.length === 0) return null;
  return (
    <PanelNav label="Recently opened" title="Recently opened">
      {list.map((d) => (
        <PanelRow key={d.id} href={`/doc/${d.id}`} icon={<FileText />} label={d.title} wrap>
          {d.draft && <span className={chipClass("neutral", "sm")}>Draft</span>}
        </PanelRow>
      ))}
    </PanelNav>
  );
}

function Handbooks({ handbooks }: { handbooks: { id: number; title: string; draft: boolean }[] }) {
  return (
    <PanelNav label="Handbooks" title="Handbooks">
      <PanelRow href="/handbooks" exact icon={<BookOpen />} label="All handbooks" />
      {handbooks.map((h) => (
        <PanelRow key={h.id} href={`/handbooks/${h.id}`} icon={<BookOpen />} label={h.title} wrap>
          {h.draft && <span className={chipClass("neutral", "sm")}>Draft</span>}
        </PanelRow>
      ))}
    </PanelNav>
  );
}
