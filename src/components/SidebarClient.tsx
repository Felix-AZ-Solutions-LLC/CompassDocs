"use client";

// The app sidebar (1.29.2, STYLEGUIDE §The sidebar): a slim rail of icons,
// each with its name under it, and beside it a panel with what belongs to
// the section you're in (nav/SidebarPanel).
//
//   - Whether the panel is open is remembered per browser, in a cookie the
//     server reads, so the first paint is already right.
//   - Spaces and More open their panel in place, until the next page; that
//     never changes what is remembered. Settings and Account have a list of
//     their own on the page, so they have no panel.
//   - On a phone the rail stays and the panel is a drawer over the page.
//     Both widths are drawn by CSS (md), never by a script, so nothing jumps.

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, FolderKanban, Headset, Home, LifeBuoy, MoreHorizontal, PanelLeftClose, PanelLeftOpen, Plus, Settings, Sparkles } from "lucide-react";
import { buttonClass, iconButtonClass } from "@/components/Button";
import { askLabel } from "@/lib/nav-items";
import { navCookie, panelForSection, sectionForPath, type NavPrefs, type PanelKey } from "@/lib/nav-sections";
import { readTreeOpen, treeCookie, turnBranch, type TreeOpen } from "@/lib/nav-tree";
import type { SessionUser } from "@/lib/types";
import { PaletteTrigger } from "./palette/PaletteTrigger";
import { NotificationsBell } from "./NotificationsBell";
import { UserMenu } from "./UserMenu";
import { BrandTile } from "./Brand";
import { LinkPending } from "./PendingLink";
import { useModalOverlay } from "./overlay/useModalOverlay";
import { useNewDocumentHref } from "./nav/new-document";
import { SidebarPanel, type NavBadges, type SpaceLite } from "./nav/SidebarPanel";

/** Where the choice was kept before 1.29.2 (read once, then dropped). */
const OLD_COLLAPSED = "compass_sidebar_collapsed";
const OLD_MORE = "compass_sidebar_more";

// Deliberately px: this must equal Tailwind's `md` breakpoint (48rem of the
// INITIAL font size = 768px). rem inside a media query resolves against the
// browser default, never the fluid root rule in globals.css, so neither side
// moves when the interface scales (STYLEGUIDE §Scaling).
const PHONE = "(max-width: 767px)";

const RAIL_ITEM = "relative flex w-full flex-col items-center gap-0.5 rounded-lg py-1.5 text-center text-3xs font-medium leading-tight tracking-tight transition md:text-2xs";
const railItem = (active: boolean) => `${RAIL_ITEM} ${active ? "bg-surface text-compass-700" : "text-white/85 hover:bg-white/10 hover:text-white"}`;

export function SidebarClient({
  user,
  spaces,
  handbooks = [],
  companyName,
  logoUrl,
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
  companyName: string;
  logoUrl?: string;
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
  const openBtn = useRef<HTMLButtonElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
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
  const panel = drawer ?? shown;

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
  /** A section button: its panel, or away with it when it is the one showing. */
  function turn(key: PanelKey) {
    if (isPhone()) setDrawer((d) => (d === key ? null : key));
    else setPeek(shown === key ? "none" : key);
  }
  /** The button goes away with the click, so the focus moves to the one that takes its place. */
  const focusSoon = (ref: RefObject<HTMLButtonElement | null>) => requestAnimationFrame(() => ref.current?.focus());
  function expand() {
    if (isPhone()) {
      setDrawer((d) => (d ? null : (own ?? "browse")));
      return;
    }
    if (own) remember({ panel: true, manage });
    setPeek(own ? null : "browse");
    focusSoon(closeBtn);
  }
  function collapse() {
    if (own) remember({ panel: false, manage });
    setPeek(null);
    focusSoon(openBtn);
  }

  // Over the page on a phone the panel is a modal, so it owes the page
  // everything useModalOverlay hands out (inert background, scroll lock,
  // focus return, Escape). panelRef is the <aside> itself: an inert target
  // that contains the panel is skipped, so the drawer doesn't make itself
  // inert while #main does.
  const overlay = drawer !== null;
  useModalOverlay(overlay, () => setDrawer(null), { panelRef: asideRef });

  /** In the rail only while the panel, which has it too, isn't showing. */
  const railOnly = drawer ? "hidden" : shown ? "md:hidden" : "";
  // Sign out and the theme live in one place at a time, once the width is known.
  const railUser = !drawer && (phone !== false || !shown);
  const has = (href: string) => allowed.includes(href);
  const waiting = Object.entries(badges).reduce((n, [href, b]) => n + (href === "/" || href === "/help" || href === "/status" ? 0 : (b?.count ?? 0)), 0);
  const DrawerIcon = drawer ? PanelLeftClose : PanelLeftOpen;
  const drawerLabel = drawer ? "Collapse sidebar" : "Expand sidebar";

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
        role={overlay ? "dialog" : undefined}
        aria-modal={overlay ? true : undefined}
        aria-label={overlay ? "Main navigation" : "Sidebar"}
        onClickCapture={(e) => {
          // Going somewhere from the drawer also closes it (the address may be the one we're on).
          if (overlay && (e.target as HTMLElement).closest("a")) setDrawer(null);
        }}
        className={`flex shrink-0 print:hidden ${overlay ? "relative z-40" : ""}`}
      >
        <div className="nav-rail flex w-sidebar-rail shrink-0 flex-col items-center gap-1 bg-compass-800 px-0.5 py-2 md:w-nav-rail md:px-1">
          <Link href="/" data-tt={companyName} data-tt-pos="right" aria-label={companyName} className="mb-1 rounded-xl">
            <BrandTile logoUrl={logoUrl} className="h-9 w-9" />
          </Link>
          <button
            ref={openBtn}
            type="button"
            onClick={expand}
            data-tt={drawerLabel}
            data-tt-pos="right"
            aria-label={drawerLabel}
            className={`rounded-md p-2.5 md:p-2 ${shown && !drawer ? "md:hidden" : ""}`}
          >
            <DrawerIcon className="h-4 w-4" aria-hidden />
          </button>
          <div className={railOnly}>
            <PaletteTrigger collapsed />
          </div>

          <nav aria-label="Main" className="nav-rail-list min-h-0 w-full flex-1 space-y-0.5 overflow-y-auto p-0.5">
            <RailLink href="/" icon={<Home />} label="Dashboard" active={section === "home"} badge={badges["/"]} />
            <RailLink href="/search" icon={<Sparkles />} label="Ask" name={askLabel(companyName)} active={section === "ask"} />
            <RailButton icon={<FolderKanban />} label="Spaces" active={section === "spaces"} expanded={panel === "spaces"} onClick={() => turn("spaces")} />
            {has("/handbooks") && <RailLink href="/handbooks" icon={<BookOpen />} label="Handbooks" active={section === "handbooks"} />}
            {has("/help") && <RailLink href="/help" icon={<LifeBuoy />} label="Get help" active={section === "help"} badge={badges["/help"]} />}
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
            <RailButton
              icon={<MoreHorizontal />}
              label="More"
              active={section === "more"}
              expanded={panel === "browse"}
              onClick={() => turn("browse")}
              // The panel shows these on their own rows.
              badge={drawer === "browse" || waiting === 0 ? undefined : { count: waiting, label: "waiting for you", className: shown === "browse" ? "md:hidden" : "" }}
            />
            {has("/admin") && <RailLink href="/admin" icon={<Settings />} label="Settings" active={section === "settings"} />}
          </nav>

          {isEditor && (
            <Link href={newDocument} data-tt="New document" data-tt-pos="right" aria-label="New document" className={`rounded-lg border border-white/40 p-2 ${railOnly}`}>
              <Plus className="h-4 w-4" aria-hidden />
            </Link>
          )}
          <NotificationsBell initialUnread={unreadNotifications} tip="right" />
          {railUser && (
            <div className={shown ? "md:hidden" : ""}>
              <UserMenu user={user} collapsed />
            </div>
          )}
        </div>

        {panel && (
          <div
            id="nav-panel"
            className={`w-nav-panel min-h-0 flex-col border-r border-slate-200 bg-surface ${
              drawer ? "absolute inset-y-0 left-full flex max-w-[calc(100vw-5rem)] shadow-2xl" : "hidden md:flex"
            }`}
          >
            <div className="flex items-start justify-between gap-1 px-5 pb-3 pt-4">
              <p className="line-clamp-2 min-w-0 break-words text-base font-bold leading-snug tracking-tight text-slate-900">{companyName}</p>
              {!drawer && (
                <button
                  ref={closeBtn}
                  type="button"
                  onClick={collapse}
                  data-tt="Collapse sidebar"
                  data-tt-pos="bottom"
                  aria-label="Collapse sidebar"
                  className={iconButtonClass("quiet", "sm", "-mr-2")}
                >
                  <PanelLeftClose aria-hidden />
                </button>
              )}
            </div>
            <div className="px-3 pb-3">
              <PaletteTrigger />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <SidebarPanel
                show={panel}
                allowed={allowed}
                badges={badges}
                spaces={spaces}
                handbooks={handbooks}
                isAdmin={isAdmin}
                manageOpen={manage}
                onManage={(m) => remember({ panel: open, manage: m })}
                tree={{ isOpen: (kind, id, here) => turned[`${kind}${id}`] ?? (here || kept[kind].includes(id)), turn: turnBranchOf }}
              />
            </div>
            {isEditor && (
              <div className="border-t border-slate-100 p-3">
                <Link href={newDocument} className={buttonClass("primary", "md", "w-full")}>
                  <Plus className="h-4 w-4" aria-hidden /> New document
                </Link>
              </div>
            )}
            {(drawer || phone !== true) && <UserMenu user={user} />}
          </div>
        )}
      </aside>
    </>
  );
}

interface RailBadge {
  count: number;
  label: string;
  className?: string;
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
        <span className={`absolute right-1 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-amber-400 px-1 text-3xs font-bold leading-none text-black ${badge.className ?? ""}`}>
          {badge.count > 99 ? "99+" : badge.count}
          <span className="sr-only"> {badge.label}</span>
        </span>
      )}
    </>
  );
}

function RailLink({ href, icon, label, name, active, badge }: { href: string; icon: ReactNode; label: string; /** The accessible name when it says more than the label. */ name?: string; active: boolean; badge?: RailBadge }) {
  const exact = usePathname() === href;
  return (
    <Link href={href} aria-label={name} aria-current={active ? (exact ? "page" : "true") : undefined} className={railItem(active)}>
      <RailFace icon={icon} label={label} badge={badge} />
      <LinkPending className="absolute bottom-0.5 right-0.5" />
    </Link>
  );
}

/** A section without a page of its own: it opens its panel. */
function RailButton({ icon, label, active, expanded, onClick, badge }: { icon: ReactNode; label: string; active: boolean; expanded: boolean; onClick: () => void; badge?: RailBadge }) {
  return (
    <button type="button" onClick={onClick} aria-expanded={expanded} aria-current={active ? "true" : undefined} className={railItem(active)}>
      <RailFace icon={icon} label={label} badge={badge} />
    </button>
  );
}
