"use client";

// The app sidebar (STYLEGUIDE §The sidebar): a slim rail of icons, each with
// its name under it, a tray at its foot (New document, the bell, your
// picture), and a panel with what belongs to the section you're in
// (nav/SidebarPanel) that slides out from behind the rail (1.32.0).
//
//   - Nothing in the rail moves, appears or goes when the panel opens or
//     closes. One round handle on the panel's edge does both, and so do the
//     section you're in and "[".
//   - Whether the panel is open is remembered per browser, in a cookie the
//     server reads, so the first paint is already right.
//   - Another section's button (Spaces, Essentials, My work) shows its panel
//     until the next page; that never changes what is remembered. Ask,
//     Settings and Account have no panel, so no handle either.
//   - On a phone the rail stays and the panel is a drawer over the page.
//     Both widths are drawn by CSS (md), never by a script, so nothing jumps.

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Blocks, BookOpen, BriefcaseBusiness, ChevronRight, FolderKanban, Headset, Home, LifeBuoy, Plus, Settings, Sparkles } from "lucide-react";
import { askLabel } from "@/lib/nav-items";
import { NAV_GROUPS, navCookie, panelForSection, sectionForPath, type NavPrefs, type PanelKey } from "@/lib/nav-sections";
import { readTreeOpen, treeCookie, turnBranch, type TreeOpen } from "@/lib/nav-tree";
import type { SessionUser } from "@/lib/types";
import { NotificationsBell, TRAY_BUTTON } from "./NotificationsBell";
import { UserMenu } from "./UserMenu";
import { LinkPending } from "./PendingLink";
import { useModalOverlay } from "./overlay/useModalOverlay";
import { useNewDocumentHref } from "./nav/new-document";
import { onPanelToggle } from "./nav/panel-toggle";
import { SidebarPanel, type NavBadges, type RecentDoc, type SpaceLite } from "./nav/SidebarPanel";

/** Where the choice was kept before 1.29.2 (read once, then dropped). */
const OLD_COLLAPSED = "compass_sidebar_collapsed";
const OLD_MORE = "compass_sidebar_more";

// Deliberately px: this must equal Tailwind's `md` breakpoint (48rem of the
// INITIAL font size = 768px). rem inside a media query resolves against the
// browser default, never the fluid root rule in globals.css, so neither side
// moves when the interface scales (STYLEGUIDE §Scaling).
const PHONE = "(max-width: 767px)";

/** Longer than the slide (globals.css --nav-slide), so what is leaving is drawn until it is out of sight. */
const SLIDE_MS = 300;
/** The Dashboard's panel lists this many of what they opened last. */
const RECENT_SHOWN = 6;

const RAIL_ITEM = "relative flex w-full flex-col items-center gap-0.5 rounded-lg py-1.5 text-center text-3xs font-medium leading-tight tracking-tight transition md:text-2xs";
/** `showing`: its panel is out while another section is the current one. */
const railItem = (active: boolean, showing = false) =>
  `${RAIL_ITEM} ${active ? "bg-surface text-compass-700" : showing ? "bg-white/15 text-white" : "text-white/85 hover:bg-white/10 hover:text-white"}`;

export function SidebarClient({
  user,
  spaces,
  handbooks = [],
  recents: recentsAtFirst = [],
  companyName,
  prefs,
  kept: keptAtFirst,
  allowed,
  badges = {},
  unreadNotifications = 0,
  isEditor,
  isAdmin,
}: {
  user: SessionUser;
  spaces: SpaceLite[];
  /** The handbooks they may read, by title. */
  handbooks?: { id: number; title: string; draft: boolean }[];
  /** What they opened last, newest first. */
  recents?: RecentDoc[];
  companyName: string;
  /** What this browser remembers (lib/nav-sections NAV_COOKIE); null when nothing yet. */
  prefs: NavPrefs | null;
  /** The branches of the tree this browser keeps open (lib/nav-tree). */
  kept?: TreeOpen;
  /** The addresses this person's sidebar has (lib/nav-capabilities). */
  allowed: string[];
  /** Work waiting, by address. */
  badges?: NavBadges;
  /** Unread inbox notifications: the bell's first badge. */
  unreadNotifications?: number;
  isEditor: boolean;
  isAdmin: boolean;
}) {
  const pathname = usePathname();
  const section = sectionForPath(pathname);
  const asideRef = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(prefs?.panel ?? true);
  const [manage, setManage] = useState(prefs?.manage ?? false);
  // A panel opened (or put away) for this page only.
  const [peek, setPeek] = useState<PanelKey | "none" | null>(null);
  // The phone's drawer.
  const [drawer, setDrawer] = useState<PanelKey | null>(null);
  const [at, setAt] = useState(pathname);
  const [kept, setKept] = useState<TreeOpen>(keptAtFirst ?? readTreeOpen(null));
  // Turned by hand on this visit; what was opened is kept as well.
  const [turned, setTurned] = useState<Record<string, boolean>>({});
  const newDocument = useNewDocumentHref(spaces);
  // null until the browser has said how wide it is.
  const [phone, setPhone] = useState<boolean | null>(null);
  if (at !== pathname) {
    setAt(pathname);
    setPeek(null);
    setDrawer(null);
  }

  const own = panelForSection(section);
  const shown: PanelKey | null = peek === "none" ? null : (peek ?? (open ? own : null));
  const panel = phone ? drawer : shown;

  // What is drawn: the panel showing, and the last one while it slides away.
  const [drawn, setDrawn] = useState(panel);
  const [swapped, setSwapped] = useState(false);
  if (panel && panel !== drawn) {
    setDrawn(panel);
    setSwapped(drawn !== null);
  }
  useEffect(() => {
    if (panel || !drawn) return;
    const t = setTimeout(() => setDrawn(null), SLIDE_MS);
    return () => clearTimeout(t);
  }, [panel, drawn]);

  // What they opened last: the server's answer on arrival, asked again when
  // the list comes back into view, since they have read something since.
  const [recents, setRecents] = useState(recentsAtFirst);
  const arrived = useRef(false);
  useEffect(() => {
    const first = !arrived.current;
    arrived.current = true;
    if (first || panel !== "home") return;
    const ac = new AbortController();
    fetch("/api/palette/bootstrap?limit=8", { cache: "no-store", signal: ac.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.recent_docs)) setRecents(d.recent_docs.map((x: { id: number; title: string; status: string }) => ({ id: x.id, title: x.title, draft: x.status === "draft" })));
      })
      .catch(() => {});
    return () => ac.abort();
  }, [panel, pathname]);

  useEffect(() => {
    const mq = window.matchMedia(PHONE);
    const apply = () => {
      setPhone(mq.matches);
      if (!mq.matches) setDrawer(null);
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  function remember(next: NavPrefs) {
    setOpen(next.panel);
    setManage(next.manage);
    document.cookie = navCookie(next, location.protocol === "https:");
  }

  function turnBranchOf(kind: keyof TreeOpen, id: number, on: boolean) {
    setTurned((t) => ({ ...t, [`${kind}${id}`]: on }));
    const next = turnBranch(kept, kind, id, on);
    setKept(next);
    document.cookie = treeCookie(next, location.protocol === "https:");
  }

  // Someone who had the sidebar folded away before 1.29.2 keeps it so.
  useEffect(() => {
    if (prefs) return;
    try {
      const was = { panel: localStorage.getItem(OLD_COLLAPSED) !== "1", manage: localStorage.getItem(OLD_MORE) === "1" };
      if (!was.panel || was.manage) remember(was);
      localStorage.removeItem(OLD_COLLAPSED);
      localStorage.removeItem(OLD_MORE);
    } catch {}
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isPhone = () => window.matchMedia(PHONE).matches;
  /** The handle, "[" and the section you're in: open or closed, and remembered. */
  function toggle() {
    if (isPhone()) return setDrawer((d) => (d ? null : own));
    if (own) remember({ panel: !shown, manage });
    setPeek(null);
  }
  /** A section on the rail: its panel, or away with it when it is the one showing. */
  function turn(key: PanelKey) {
    if (isPhone()) return setDrawer((d) => (d === key ? null : key));
    if (key !== own) return setPeek(shown === key ? "none" : key);
    remember({ panel: shown !== key, manage });
    setPeek(null);
  }
  const toggler = useRef(toggle);
  useEffect(() => {
    toggler.current = toggle;
  });
  useEffect(() => onPanelToggle(() => toggler.current()), []);

  // Over the page on a phone the panel is a modal, so it owes the page
  // everything useModalOverlay hands out (inert background, scroll lock,
  // focus return, Escape). panelRef is the <aside> itself: an inert target
  // that contains the panel is skipped, so the drawer doesn't make itself
  // inert while #main does.
  const overlay = drawer !== null;
  useModalOverlay(overlay, () => setDrawer(null), { panelRef: asideRef });

  const has = (href: string) => allowed.includes(href);
  const waiting = NAV_GROUPS.filter((g) => g.panel === "work").flatMap((g) => g.hrefs).reduce((n, href) => n + (badges[href]?.count ?? 0), 0);
  const sectionProps = (key: PanelKey) => ({ active: section === key, showing: panel === key, onTurn: () => turn(key) });
  const handle = own !== null || panel !== null;
  const handleLabel = panel ? "Close the side panel" : "Open the side panel";

  return (
    <>
      {overlay && (
        // .cmd-scrim, not a slate tint: the slate ramp inverts in dark mode, so
        // bg-slate-900/40 paints a near-white wash over the page there.
        <div className="cmd-scrim fixed inset-0 z-30 print:hidden" aria-hidden onClick={() => setDrawer(null)} />
      )}
      <aside
        ref={asideRef}
        data-app-sidebar
        data-live={phone === null ? undefined : ""}
        role={overlay ? "dialog" : undefined}
        aria-modal={overlay ? true : undefined}
        aria-label={overlay ? "Main navigation" : "Sidebar"}
        onClickCapture={(e) => {
          // Going somewhere from the drawer also closes it (the address may be the one we're on).
          if (overlay && (e.target as HTMLElement).closest("a[href]:not([aria-expanded])")) setDrawer(null);
        }}
        className={`relative flex shrink-0 print:hidden ${overlay ? "z-40" : ""}`}
      >
        <div className="nav-rail flex w-sidebar-rail shrink-0 flex-col items-center gap-2 bg-compass-800 px-0.5 pb-2 pt-1 md:w-nav-rail md:px-1 md:pt-2">
          <nav aria-label="Main" className="nav-rail-list min-h-0 w-full flex-1 space-y-0.5 overflow-y-auto p-0.5">
            <RailLink href="/" icon={<Home />} label="Dashboard" {...sectionProps("home")} badge={badges["/"]} />
            <RailLink href="/search" icon={<Sparkles />} label="Ask" name={askLabel(companyName)} active={section === "ask"} />
            <RailButton icon={<FolderKanban />} label="Spaces" {...sectionProps("spaces")} />
            {has("/handbooks") && <RailLink href="/handbooks" icon={<BookOpen />} label="Handbooks" {...sectionProps("handbooks")} />}
            <RailButton icon={<Blocks />} label="Essentials" {...sectionProps("essentials")} />
            {NAV_GROUPS.some((g) => g.panel === "work" && g.hrefs.some(has)) && (
              // The panel shows the numbers on their own rows, so the sum goes while it is out.
              <RailButton icon={<BriefcaseBusiness />} label="My work" {...sectionProps("work")} badge={panel === "work" ? undefined : { count: waiting, label: "waiting for you" }} />
            )}
            {has("/help") && <RailLink href="/help" icon={<LifeBuoy />} label="Get help" {...sectionProps("help")} badge={badges["/help"]} />}
            {has("/desk") && (
              // The desk is a workspace of its own that stays open beside
              // CompassDocs: a plain anchor into a new tab, never a client
              // navigation.
              <a href="/desk" target="_blank" rel="noopener" className={railItem(false)}>
                <Headset className="h-5 w-5" aria-hidden />
                <span>
                  Desk<span className="sr-only"> (opens in a new tab)</span>
                </span>
              </a>
            )}
            {has("/admin") && <RailLink href="/admin" icon={<Settings />} label="Settings" active={section === "settings"} />}
          </nav>

          <div className="nav-tray flex w-full shrink-0 flex-col items-center gap-0.5 rounded-2xl bg-black/20 py-1.5">
            {isEditor && (
              <Link href={newDocument} data-tt="New document" data-tt-pos="right" aria-label="New document" className={TRAY_BUTTON}>
                <Plus className="h-4.5 w-4.5" aria-hidden />
              </Link>
            )}
            <NotificationsBell initialUnread={unreadNotifications} />
            <UserMenu user={user} />
          </div>
        </div>

        <div className="nav-slide" data-open={shown ? "" : undefined} data-drawer={drawer ? "" : undefined}>
          {drawn && (
            <div id="nav-panel" className="absolute inset-y-0 right-0 flex w-nav-panel max-w-[calc(100vw-5rem)] flex-col border-r border-slate-200 bg-surface">
              <div key={drawn} className={`min-h-0 flex-1 overflow-y-auto pt-4 ${swapped ? "nav-swap" : ""}`}>
                <SidebarPanel
                  show={drawn}
                  allowed={allowed}
                  badges={badges}
                  spaces={spaces}
                  handbooks={handbooks}
                  recents={recents}
                  recentShown={RECENT_SHOWN}
                  isAdmin={isAdmin}
                  manageOpen={manage}
                  onManage={(m) => remember({ panel: open, manage: m })}
                  tree={{ isOpen: (kind, id, here) => turned[`${kind}${id}`] ?? (here || kept[kind].includes(id)), turn: turnBranchOf }}
                />
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={toggle}
          data-open={shown ? "" : undefined}
          data-drawer={drawer ? "" : undefined}
          data-none={handle ? undefined : ""}
          aria-expanded={panel !== null}
          aria-label={handleLabel}
          data-tt={handleLabel}
          data-tt-pos="bottom"
          className="nav-handle"
        >
          <ChevronRight aria-hidden />
        </button>
      </aside>
    </>
  );
}

interface RailBadge {
  count: number;
  label: string;
}

/** Icon, name, and the work waiting there (said after the name to a screen reader). */
function RailFace({ icon, label, badge }: { icon: ReactNode; label: string; badge?: RailBadge }) {
  return (
    <>
      <span className="[&>svg]:h-5 [&>svg]:w-5" aria-hidden>
        {icon}
      </span>
      <span className="max-w-full break-words">{label}</span>
      {badge && badge.count > 0 && (
        <span className="absolute right-1 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-amber-400 px-1 text-3xs font-bold leading-none text-black">
          {badge.count > 99 ? "99+" : badge.count}
          <span className="sr-only"> {badge.label}</span>
        </span>
      )}
    </>
  );
}

interface RailItemProps {
  icon: ReactNode;
  label: string;
  active: boolean;
  /** Its panel is the one that is out. */
  showing?: boolean;
  /** Open its panel, or put it away. */
  onTurn?: () => void;
  badge?: RailBadge;
}

function RailLink({ href, icon, label, name, active, showing = false, onTurn, badge }: RailItemProps & { href: string; /** The accessible name when it says more than the label. */ name?: string }) {
  const exact = usePathname() === href;
  // Already on it: there is nowhere to go, so it opens and closes its panel, as the buttons do.
  const turns = exact && onTurn !== undefined;
  function onClick(e: MouseEvent) {
    if (!turns || window.location.search || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onTurn();
  }
  return (
    <Link href={href} onClick={onClick} aria-label={name} aria-current={active ? (exact ? "page" : "true") : undefined} aria-expanded={turns ? showing : undefined} className={railItem(active)}>
      <RailFace icon={icon} label={label} badge={badge} />
      <LinkPending className="absolute bottom-0.5 right-0.5" />
    </Link>
  );
}

/** A section without a page of its own: it opens its panel. */
function RailButton({ icon, label, active, showing = false, onTurn, badge }: RailItemProps) {
  return (
    <button type="button" onClick={onTurn} aria-expanded={showing} aria-current={active ? "true" : undefined} className={railItem(active, showing)}>
      <RailFace icon={icon} label={label} badge={badge} />
    </button>
  );
}
