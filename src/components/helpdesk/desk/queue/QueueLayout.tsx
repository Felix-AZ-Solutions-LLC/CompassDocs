"use client";

// /desk and /desk/tickets/[number]: the split view. Three panes side by
// side on a desktop (views and teams, the ticket list, the open ticket),
// so the list stays in view while a ticket is worked. Narrower, the views
// fold into the list's title menu (under xl) and the list and the ticket
// stack (under lg): a ticket fills the page with a link back to its list.
//
// Keyboard (single-key shortcuts, hotkeys.ts): j / k walk the list, Enter
// opens the row under focus. The ticket's own keys live in TicketPane.
//
// 1.20.19 live updates: a live signal (../live, through the counts) reloads
// the list at once, one request at a time; the reload animates (./motion)
// and never moves the agent's place: tickets put in above it show as the
// "N new tickets" pill. The saved views' counts follow, at most every 5 s.
//
// 1.20.36 (./queue-sort): the list's sort is the agent's desk preference,
// read on the server so the first paint is already in their order; an
// explicit ?sort= wins for its list and is never saved; the Parked view keeps
// its wake order and shows the Sort control off.
//
// 1.41.0 (./queue-steps, ./CardSteps): a request and its open steps are one
// card, or each step its own, as the person chose; the server lays them out.
//
// 1.27.0 (./groups): every list but a parked one comes in groups, what needs
// a reply first; the sort orders Everything else.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useScrollMemory } from "@/lib/scroll-memory";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowDownUp, ArrowUp, Check, ChevronDown, Filter, MessageSquareText, Plus, Workflow } from "lucide-react";
import { chipClass } from "@/components/Chip";
import { DeskLink } from "../DeskLink";
import { useCan, useDeskMe } from "../me";
import { buttonClass, iconButtonClass } from "@/components/Button";
import { railIconClass, railRowClass, RAIL_GROUP_TEXT } from "@/components/RailLink";
import { MenuItem, MenuSeparator, Popover } from "@/components/Popover";
import { Tooltip } from "@/components/Tooltip";
import { PARKED_ORDER_LABEL, PARKED_ORDER_REASON, cleanQueueSort } from "@/lib/helpdesk/queue-sort-shared";
import type { HdQueueGroups, HdTicketListRow } from "@/lib/helpdesk/types";
import { getJson, listOf } from "../api";
import { useDeskCounts } from "../counts";
import { useDeskKeys } from "../hotkeys";
import { PickMenu } from "../PickMenu";
import { TeamIcon } from "../TeamIcon";
import { TicketList } from "./TicketList";
import { BulkBar } from "../merge/BulkBar";
import { useRowSelection } from "../merge/selection";
import { NewTicketModal } from "./NewTicketModal";
import { useDeskStart } from "../workflow-start/DeskStart";
import { SORTS, VIEWS, VIEW_EMPTY, apiQs, fixSavedOrder, fixedOrder, readSel, selQs, type QueueSel } from "./views";
import { chooseQueueSort, useQueueSortPref } from "./queue-sort";
import { chooseQueueSteps, openableNumbers, selectableRows, useQueueSteps, useQueueStepsSaved, useStepFolds } from "./queue-steps";
import { savedApiQs, useSavedViews } from "../views/saved";
import { SavedViewsNav } from "../views/SavedViewsNav";
import { EditViewButton, SaveViewButton } from "../views/ViewControls";
import { ViewDialogs } from "../views/ViewDialogs";
import { IncidentsNav } from "../incidents/IncidentsNav";
import { TeamStatusBanner } from "../team-status/TeamStatusBanner";
import { RecycleBinNav } from "../recycle-bin/RecycleBinNav";
import { filterSummary } from "@/lib/helpdesk/saved-views-shared";
import { isCfFilterKey } from "@/lib/helpdesk/custom-field-filters-shared";
import { useDeskFilterFields, useFilterPeopleNames } from "../custom-fields/filters";
import { ExportCsvButton } from "../views/ExportCsvButton";
import { CustomFieldChips, withoutCustom } from "../views/CustomFieldChips";
import { LiveCount } from "../LiveCount";
import { useQueueMotion, type QueueMotion } from "./motion";
import { useQueueGroups } from "./groups";
import { SEND_SETTLED } from "../ticket/undo-send";
import { rememberRefs } from "@/lib/helpdesk/ref-memory";

interface QueueCtx {
  rows: HdTicketListRow[] | null;
  /** 1.41.0: the tickets of the list in order, a step's own for a card that is here for its steps (Next and Previous). */
  places: { number: number }[] | null;
  /** How many tickets the list has in all (it may show fewer); null while it loads. */
  total: number | null;
  qs: string;
  sel: QueueSel;
  /** Reload the list and the counts (after a change to a ticket). */
  refresh: () => void;
  title: string;
}

const Ctx = createContext<QueueCtx>({ rows: null, places: null, total: null, qs: "", sel: { view: "mine", team: null, sort: "due", drill: null }, refresh: () => {}, title: "My open" });
export const useQueue = () => useContext(Ctx);

export function QueueLayout({ children }: { children: ReactNode }) {
  const sp = useSearchParams();
  const params = useParams<{ number?: string }>();
  const router = useRouter();
  const me = useDeskMe();
  // 1.20.36: the agent's sort (their desk preference, then this window's picks); ?sort= and Parked come first.
  const sortPref = useQueueSortPref({ refresh: true });
  // 1.19.1 saved views (agent V4, ../views): ?saved=12 lists the view's own filters.
  const sv = useSavedViews();
  const addressSel = useMemo(() => readSel(sp, sortPref), [sp, sortPref]);
  const savedView = addressSel.saved ? sv.list?.views.find((v) => v.id === addressSel.saved) : undefined;
  const sel = useMemo(() => fixSavedOrder(addressSel, savedView?.filters), [addressSel, savedView]);
  const qs = selQs(sel);
  const selected = params?.number ? Number(params.number) : null;
  // 1.19.4 (C7): /desk/recycle-bin pages bring their own list; the queue's list column stays out.
  const binPage = (usePathname() ?? "").startsWith("/desk/recycle-bin");
  const { counts, refresh: refreshCounts, live = 0 } = useDeskCounts();
  const [rows, setRows] = useState<HdTicketListRow[] | null>(null);
  const [counted, setCounted] = useState<HdQueueGroups | null>(null);
  const { groups, folded, toggle: toggleGroup, visible } = useQueueGroups(rows, counted);
  // 1.20.8: every ticket the list holds (all pages), for Export CSV's cap question.
  const [total, setTotal] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [newOpen, setNewOpen] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const motion = useQueueMotion(listRef);
  const { snapshot: snapshotMotion, reset: resetMotion } = motion;
  // The list the rows on screen belong to (a reload of the same list animates), and one load at a time.
  const shownKey = useRef<string | null>(null);
  const loading = useRef<Promise<void> | null>(null);
  const loadAgain = useRef(false);

  const listQs = sel.saved ? savedApiQs(sel, sv.list?.views) : apiQs(sel);
  const grouped = !fixedOrder(sel);
  const savedGone = !!sel.saved && !!sv.list && !listQs;
  // 1.20.8: custom field conditions as chips under the filter strip.
  const cfFields = useDeskFilterFields(!!sel.drill && Object.keys(sel.drill).some(isCfFilterKey));
  const cfNames = useFilterPeopleNames(sel.drill, cfFields);

  const load = useCallback((): void => {
    if (!listQs) {
      if (savedGone) setError("This saved view was deleted, or it isn't shared with you any more.");
      return;
    }
    if (loading.current) {
      loadAgain.current = true;
      return;
    }
    const key = listQs;
    const req: Promise<void> = getJson(`/api/helpdesk/tickets?${key}&cards=1${grouped ? "&groups=1" : ""}`, "Couldn't load the tickets.")
      .then((d) => {
        if (loading.current !== req) return; // the list changed meanwhile: this answer is for another one
        if (shownKey.current === key) snapshotMotion(key);
        shownKey.current = key;
        const next = listOf<HdTicketListRow>(d, "tickets", "rows");
        rememberRefs([...next, ...next.flatMap((t) => (t.steps?.items ?? []).map((s) => ({ number: s.ticket_number ?? 0, step_ref: s.ref })))]);
        setRows(next);
        setCounted((d as { groups?: HdQueueGroups } | null)?.groups ?? null);
        const n = (d as { total?: unknown } | null)?.total;
        setTotal(typeof n === "number" ? n : null);
        setError("");
      })
      .catch((e: Error) => {
        if (loading.current === req) setError(e.message);
      })
      .finally(() => {
        if (loading.current !== req) return;
        loading.current = null;
        if (loadAgain.current) {
          loadAgain.current = false;
          loadRef.current();
        }
      });
    loading.current = req;
  }, [listQs, savedGone, snapshotMotion, grouped]);
  const loadRef = useRef(load);
  loadRef.current = load;
  // 1.29.0: Back to a list (from another list, another page, or a ticket that covered it on a phone) finds its place.
  useScrollMemory(listRef, "queue", listQs);

  // 1.20.36: a change of sort alone (a pick, or another window's) keeps the rows on screen until the reordered ones
  // arrive: the list never blanks, and the place, focus and bulk selection (the same tickets) stay.
  const listBase = listQs === null ? null : listQs.replace(/(^|&)sort=[^&]*/, "");
  const shownBase = useRef<string | null>(null);
  // 1.41.0: how steps are shown changed: the server lays the same list out again.
  const stepsSaved = useQueueStepsSaved();
  useEffect(() => {
    const sortOnly = listBase !== null && shownBase.current === listBase;
    shownBase.current = listBase;
    if (!sortOnly) setRows(null);
    shownKey.current = null;
    loading.current = null;
    loadAgain.current = false;
    resetMotion();
    load();
    const t = setInterval(() => document.visibilityState === "visible" && load(), 60_000);
    return () => clearInterval(t);
  }, [load, resetMotion, listBase, stepsSaved]);
  useEffect(() => void (stepsSaved && (refreshCounts(), sv.refresh())), [stepsSaved]); // eslint-disable-line react-hooks/exhaustive-deps

  const refreshViews = sv.refresh;

  // A live signal: the list now; the saved views' counts (a count per view) at most every 5 s.
  const viewsAt = useRef(0);
  const viewsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!live) return;
    loadRef.current();
    if (viewsTimer.current) return;
    const wait = Math.max(0, viewsAt.current + 5_000 - Date.now());
    viewsTimer.current = setTimeout(() => {
      viewsTimer.current = null;
      viewsAt.current = Date.now();
      refreshViews();
    }, wait);
  }, [live, refreshViews]);
  useEffect(() => () => void (viewsTimer.current && clearTimeout(viewsTimer.current)), []);
  const refresh = useCallback(() => {
    load();
    refreshCounts();
    refreshViews();
  }, [load, refreshCounts, refreshViews]);

  // 1.29.8: a reply or a solve that waited went out, or was taken back, whichever ticket is open now.
  useEffect(() => {
    window.addEventListener(SEND_SETTLED, refresh);
    return () => window.removeEventListener(SEND_SETTLED, refresh);
  }, [refresh]);

  const can = useCan();
  const deskStart = useDeskStart();
  // Replies from newbies waiting for a lead (agent J's review queue), in the counts.
  const reviewer = can("replies.review");
  const reviews = reviewer ? counts?.reviews_pending ?? 0 : 0;
  const team = sel.team ? counts?.teams.find((t) => t.team_id === sel.team) : null;
  const title = sel.saved ? savedView?.name ?? "Saved view" : sel.drill && sel.origin === "filter" ? "Filtered tickets" : sel.drill ? "Report drill-down" : sel.team ? team?.name ?? "Team" : VIEWS.find((v) => v.key === sel.view)?.label ?? "My open";

  // j / k move focus through the list's rows; Enter (on a focused row) is
  // the link's own. Focus is real, so the outline shows where you are.
  const move = (dir: 1 | -1) => {
    const links = Array.from(listRef.current?.querySelectorAll<HTMLAnchorElement>("a[data-row]") ?? []);
    if (!links.length) return;
    const cur = links.findIndex((a) => a === document.activeElement);
    const sel = links.findIndex((a) => a.getAttribute("aria-current") === "page");
    const from = cur >= 0 ? cur : sel;
    const next = from < 0 ? 0 : Math.max(0, Math.min(links.length - 1, from + dir));
    links[next].focus();
    links[next].scrollIntoView({ block: "nearest" });
  };
  // Row selection and the bulk bar (1.19.1, agent V2, ../merge): x toggles the focused row.
  const selectable = can("tickets.bulk") || can("tickets.merge") || can("tickets.delete"); // 1.19.4: bulk delete (C7)
  const folds = useStepFolds();
  const steps = useQueueSteps();
  const pickable = useMemo(() => selectableRows(visible, folds.isOpen), [visible, folds.isOpen]);
  const places = useMemo(() => openableNumbers(rows), [rows]);
  const selection = useRowSelection(pickable.rows, pickable.all);
  useDeskKeys({
    j: () => move(1),
    k: () => move(-1),
    ...(selectable ? { x: () => selection.toggleFocused(listRef) } : {}),
    Enter: () => {
      const links = Array.from(listRef.current?.querySelectorAll<HTMLAnchorElement>("a[data-row]") ?? []);
      const first = links[0];
      if (!selected && first) router.push(first.getAttribute("href") || "/desk");
    },
  });

  const viewLinks = (onPick?: () => void, asMenu = false) => (
    <>
      <p className={`${RAIL_GROUP_TEXT} mb-1 mt-1 px-3`}>Views</p>
      {VIEWS.map((v) => {
        const on = !binPage && !sel.drill && !sel.team && sel.view === v.key;
        const n = counts?.views?.[v.key];
        const Icon = v.icon;
        return (
          <DeskLink
            key={v.key}
            href={`/desk${selQs({ ...sel, drill: null, team: null, view: v.key, sortFrom: undefined })}`}
            onClick={onPick}
            role={asMenu ? "menuitem" : undefined}
            aria-current={on ? "page" : undefined}
            className={railRowClass(on)}
          >
            <Icon className={`h-4 w-4 ${railIconClass(on)}`} aria-hidden />
            <span className="min-w-0 flex-1 truncate">{v.label}</span>
            {n !== undefined && (
              <span className={`text-xs tabular-nums ${v.alarm && n > 0 ? "font-semibold text-red-600" : "text-slate-500"}`}>
                <LiveCount value={n} />
                <span className="sr-only"> tickets</span>
              </span>
            )}
          </DeskLink>
        );
      })}
      {reviewer && (
        <DeskLink
          href="/desk/reviews"
          onClick={onPick}
          role={asMenu ? "menuitem" : undefined}
          className={railRowClass(false)}
        >
          <MessageSquareText className={`h-4 w-4 ${railIconClass(false)}`} aria-hidden />
          <span className="min-w-0 flex-1 truncate">Reviews</span>
          {reviews > 0 && (
            <span className={chipClass("accent", "sm")}>
              <LiveCount value={reviews} />
              <span className="sr-only"> replies to review</span>
            </span>
          )}
        </DeskLink>
      )}
      <SavedViewsNav sv={sv} sel={sel} onPick={onPick} asMenu={asMenu} />
      {/* Open major incidents (1.19.2, agent W1, ../incidents). */}
      <IncidentsNav selected={selected} qs={qs} onPick={onPick} asMenu={asMenu} />
      {/* The recycle bin (1.19.4, area C7, ../recycle-bin): tickets.delete only. */}
      <RecycleBinNav refreshKey={counts} onPick={onPick} asMenu={asMenu} />
      {counts && counts.teams.length > 0 && (
        <>
          <p className={`${RAIL_GROUP_TEXT} mb-1 mt-4 px-3`}>Teams</p>
          {counts.teams.map((t) => {
            const on = !binPage && !sel.drill && sel.team === t.team_id;
            return (
              <DeskLink
                key={t.team_id}
                href={`/desk${selQs({ ...sel, drill: null, view: null, team: t.team_id, sortFrom: undefined })}`}
                onClick={onPick}
                role={asMenu ? "menuitem" : undefined}
                aria-current={on ? "page" : undefined}
                className={railRowClass(on)}
              >
                <span className={railIconClass(on)}>
                  <TeamIcon name={t.icon} />
                </span>
                <span className="min-w-0 flex-1 truncate">{t.name}</span>
                <span className="text-xs tabular-nums text-slate-500">
                  <LiveCount value={t.open} />
                  <span className="sr-only"> open tickets</span>
                </span>
              </DeskLink>
            );
          })}
        </>
      )}
    </>
  );

  return (
    <Ctx.Provider value={{ rows, places, total, qs, sel, refresh, title }}>
      <div className="flex min-h-0 min-w-0 flex-1">
        <nav aria-label="Ticket views" className="hidden w-rail shrink-0 overflow-y-auto border-r border-slate-200 px-2 py-3 xl:block">
          {viewLinks()}
        </nav>
        <section
          aria-labelledby="queue-title"
          // 1.20.27: lg:border-r: alone on a phone the list runs to the screen edge, with no stray line there.
          className={`min-h-0 w-full shrink-0 flex-col border-slate-200 bg-surface lg:w-[23rem] lg:border-r ${binPage ? "hidden" : selected ? "hidden lg:flex" : "flex lg:flex"}`}
        >
          <div className="flex h-12 shrink-0 items-center gap-1.5 border-b border-slate-200 px-3">
            <QueueTitle title={title} count={rows?.length} viewLinks={viewLinks} />
            <div className="ml-auto flex items-center gap-1">
              <EditViewButton sv={sv} sel={sel} />
              <ExportCsvButton listQs={listQs} total={total} />
              {sel.saved && !sv.list ? (
                // 1.20.36: a saved view's filters (which may start from Parked) are still loading: no pick yet.
                <button type="button" disabled aria-label={`Sort: ${SORTS.find((s) => s.value === sel.sort)?.label}`} className={`${SORT_TRIGGER} ${SORT_OFF}`}>
                  <ArrowDownUp className="h-3.5 w-3.5 sm:hidden" aria-hidden />
                  <span className="hidden sm:inline">{SORTS.find((s) => s.value === sel.sort)?.label}</span>
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden />
                </button>
              ) : fixedOrder(sel) ? (
                // 1.20.36: Parked lists soonest to wake first whatever the agent's sort; the control says so, off.
                <Tooltip label={PARKED_ORDER_REASON}>
                  <button type="button" disabled aria-label={`Sort: ${PARKED_ORDER_LABEL}`} className={`${SORT_TRIGGER} ${SORT_OFF}`}>
                    <ArrowDownUp className="h-3.5 w-3.5 sm:hidden" aria-hidden />
                    <span className="hidden sm:inline">{PARKED_ORDER_LABEL}</span>
                  </button>
                </Tooltip>
              ) : (
                <PickMenu
                  label="Sort"
                  value={sel.sort}
                  options={SORTS}
                  onPick={(sort) => {
                    // Saved as the agent's sort (optimistic; a refusal puts the last one back with a toast). A list
                    // whose address named a sort drops it, so the agent's own choice is what the address now means.
                    void chooseQueueSort(me.id, sort, cleanQueueSort(me.queue_sort));
                    if (sel.sortFrom === "url") router.push(`${selected ? `/desk/tickets/${selected}` : "/desk"}${selQs({ ...sel, sort, sortFrom: undefined })}`);
                  }}
                  footer={(close) => (
                    <>
                      <MenuSeparator />
                      <MenuItem
                        role="menuitemcheckbox"
                        aria-checked={steps === "own"}
                        icon={steps === "own" ? <Check /> : <Workflow />}
                        onClick={() => {
                          close();
                          void chooseQueueSteps(steps === "own" ? "folded" : "own", steps);
                        }}
                      >
                        Steps as their own cards
                      </MenuItem>
                    </>
                  )}
                  trigger={(p) => (
                    <button {...p} type="button" aria-label={`Sort: ${SORTS.find((s) => s.value === sel.sort)?.label}`} className={SORT_TRIGGER}>
                      <ArrowDownUp className="h-3.5 w-3.5 sm:hidden" aria-hidden />
                      <span className="hidden sm:inline">{SORTS.find((s) => s.value === sel.sort)?.label}</span>
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  )}
                />
              )}
              <button
                type="button"
                onClick={() => setNewOpen(true)}
                data-tt="New ticket"
                aria-label="New ticket"
                className={iconButtonClass("quiet", "sm")}
              >
                <Plus aria-hidden />
              </button>
              {/* 1.41.0: with no ticket first (../workflow-start/DeskStart). */}
              {deskStart.allowed && (
                <button type="button" onClick={deskStart.open} data-tt="Start a workflow" aria-label="Start a workflow" className={iconButtonClass("quiet", "sm")}>
                  <Workflow aria-hidden />
                </button>
              )}
            </div>
          </div>
          {sel.drill && (
            <div className="border-b border-compass-200 bg-compass-50/70 text-xs text-slate-700 dark:border-compass-500/40">
              <div className="flex items-center gap-2 px-3 py-2">
                <Filter className="h-3.5 w-3.5 shrink-0 text-compass-600" aria-hidden />
                <span className="min-w-0 flex-1 truncate">
                  {sel.origin === "filter" ? (
                    <>
                      Filtered: <span className="font-medium">{filterSummary(withoutCustom(sel.drill), counts?.teams ?? [])}</span>
                    </>
                  ) : (
                    <>
                      Filtered from Reports: <span className="font-medium">{drillSummary(sel.drill, counts?.teams ?? [])}</span>
                    </>
                  )}
                </span>
                <SaveViewButton sv={sv} sel={sel} />
                <DeskLink href="/desk" className="link shrink-0 font-medium">
                  Clear
                </DeskLink>
              </div>
              {/* 1.20.8: custom field conditions as chips under the line (../views/CustomFieldChips). */}
              {sel.origin === "filter" && (
                <CustomFieldChips sel={sel} fields={cfFields} names={cfNames} basePath={selected ? `/desk/tickets/${selected}` : "/desk"} />
              )}
            </div>
          )}
          {/* A followed Status page service in trouble (1.19.2, agent W6, ../team-status). */}
          {sel.team && !sel.drill && <TeamStatusBanner teamId={sel.team} />}
          {selectable && <BulkBar selection={selection} onDone={refresh} />}
          {/* 1.20.19: the pill sits over the list; the browser's own scroll anchoring is off (./motion keeps the place). */}
          <div className="relative flex min-h-0 flex-1 flex-col">
            <NewAbovePill motion={motion} />
            <div ref={listRef} onScroll={motion.onScroll} className="desk-queue-ground min-h-0 flex-1 overflow-y-auto [overflow-anchor:none]">
              <TicketList
                rows={visible}
                groups={groups}
                folded={folded}
                onFold={toggleGroup}
                error={error}
                selected={selected}
                qs={qs}
                onRetry={load}
                title={title}
                emptyHint={sel.saved || sel.drill ? "Tickets that match appear here." : sel.team ? "New tickets for this team appear here as they arrive." : VIEW_EMPTY[sel.view as keyof typeof VIEW_EMPTY]}
                selection={selectable ? selection : undefined}
                stepsOpen={folds.isOpen}
                onSteps={folds.toggle}
                onChanged={refresh}
                motion={motion}
                listKey={listQs ?? ""}
                showAssignee={!!sel.saved || !!sel.drill || !!sel.team || (sel.view !== "mine" && sel.view !== "unassigned")}
              />
            </div>
          </div>
        </section>
        <div className={`min-h-0 min-w-0 flex-1 ${selected || binPage ? "flex" : "hidden lg:flex"}`}>{children}</div>
      </div>
      <NewTicketModal open={newOpen} onClose={() => setNewOpen(false)} onCreated={(n, href) => { setNewOpen(false); refresh(); if (href !== null) router.push(href?.startsWith("/desk/requests/") ? href : `/desk/tickets/${n}${qs}`); }} />
      <ViewDialogs sv={sv} sel={sel} teams={counts?.teams ?? []} title={title} basePath={selected ? `/desk/tickets/${selected}` : "/desk"} />
    </Ctx.Provider>
  );
}

/** The Sort pill's quiet trigger (STYLEGUIDE §Buttons: pointer-coarse:h-9 beside the sm icon buttons). */
const SORT_OFF = "disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent disabled:hover:text-slate-500";
const SORT_TRIGGER =
  "inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 pointer-coarse:h-9 pointer-coarse:px-2";

/** 1.20.19: "3 new tickets ↑" over the list when tickets came in above the agent's place; a click goes up to them. */
function NewAbovePill({ motion }: { motion: QueueMotion }) {
  const n = motion.above.length;
  return (
    <div aria-live="polite" className="pointer-events-none absolute inset-x-0 top-2 z-10 flex justify-center print:hidden">
      {n > 0 && (
        <button
          type="button"
          onClick={motion.showAbove}
          data-testid="queue-new-above"
          className={buttonClass("primary", "sm", "pointer-events-auto shadow-float starting:-translate-y-1 starting:opacity-0")}
        >
          <ArrowUp className="h-3.5 w-3.5" aria-hidden />
          {n === 1 ? "1 new ticket" : `${n} new tickets`}
        </button>
      )}
    </div>
  );
}

/** The list's title: plain under xl it opens the views menu (the views column is folded). */
function QueueTitle({
  title,
  count,
  viewLinks,
}: {
  title: string;
  count: number | undefined;
  viewLinks: (onPick?: () => void, asMenu?: boolean) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  return (
    <div className="relative flex min-w-0 items-center gap-2">
      <h2 id="queue-title" className="hidden min-w-0 items-baseline gap-2 text-base font-semibold text-slate-900 xl:flex">
        <span className="truncate">{title}</span>
        {count !== undefined && <span className="text-xs font-normal text-slate-500">{count}<span className="sr-only"> tickets</span></span>}
      </h2>
      <button
        ref={btn}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex min-w-0 items-center gap-1.5 rounded-md px-1 py-1 text-base font-semibold text-slate-900 hover:bg-slate-100 xl:hidden"
      >
        <span className="truncate">{title}</span>
        {count !== undefined && <span className="text-xs font-normal text-slate-500">{count}<span className="sr-only"> tickets</span></span>}
        <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
        <span className="sr-only">, change view</span>
      </button>
      <Popover open={open} onClose={() => setOpen(false)} triggerRef={btn} role="menu" label="Ticket views" width="w-64" className="mt-1 max-h-[70vh] overflow-y-auto xl:hidden">
        {viewLinks(() => setOpen(false), true)}
      </Popover>
    </div>
  );
}

const DRILL_LABEL: Record<string, string> = {
  assignee: "owner",
  priority: "priority",
  request_type: "request type",
  channel: "channel",
  status: "status",
  tag: "tag",
  created_from: "created from",
  created_to: "created to",
  solved_from: "solved from",
  solved_to: "solved to",
  requester: "requester",
  requester_email: "requester",
  category: "category",
  subcategory: "sub-category",
  department: "department",
  office: "office",
};

/** "IT · priority high · created from 2026-10-01" for the drill-down bar. */
function drillSummary(d: Record<string, string>, teams: { team_id: number; name: string }[]): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(d)) {
    if (k === "team") parts.push(teams.find((t) => String(t.team_id) === v)?.name ?? `team ${v}`);
    else if (k === "breached") parts.push(v === "now" ? "past a target now" : "missed a target");
    else if (k === "origin") parts.push(v === "automated" ? "automated only" : "people only");
    else if (k === "steps") parts.push("requests only");
    else if (k === "status_group") parts.push("open");
    else if (k === "vip") parts.push(v === "yes" ? "VIP requesters" : "not VIP requesters");
    else if (k === "integration") parts.push(v === "none" ? "no integration" : `integration ${v}`);
    else if (k === "mailbox") parts.push(`address ${v}`);
    else parts.push(`${DRILL_LABEL[k] ?? k} ${v.replace(/_/g, " ")}`);
  }
  return parts.join(" · ") || "all tickets";
}
