"use client";

// The Directory (1.29.12): search and filters on top, the people on the left, the person on the right. The search,
// the filters, the view, the order, how far the list was read and who is open are all in the address, so Back, a
// reload and a shared link show the same page.
//
// Every person here is one the server gave this viewer, with only the details they may see (lib/directory-viewer):
// the search, the counts, the export and "Copy emails" work from these and nothing else.

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BookUser, Cake, CalendarDays, LayoutGrid, List as ListIcon, Building2, Mail, Network, PartyPopper, Pin, Settings, Star, Table2, UserSearch } from "lucide-react";
import type { DirectoryField, DirectoryPerson } from "@/lib/directory";
import {
  NAME_SORT_MODES,
  availableColumns,
  cellValue,
  comparePeople,
  groupHeads,
  groupPeople,
  headsLabel,
  leadWithHeads,
  milestonesFor,
  nameSortKey,
  pinnedFirst,
  type NameSortMode,
} from "@/lib/directory-display";
import { managerField } from "@/lib/directory-org";
import { applyFilters, emailsOf, filterCount, filterFields, filterParam, knownFilters, oldFilter } from "@/lib/directory-filters";
import { fold, indexPeople, isEmptyQuery, rankPerson, readPeopleQuery } from "@/lib/people-search";
import { matching, oneOf, openRow, sortBy as sortParam, text, useListParam, whole, withParams } from "@/lib/use-list-state";
import { isWide, useWide } from "@/lib/use-wide";
import { CopyButton } from "./CopyButton";
import { EmptyState } from "./form";
import { ListFilter } from "./ListFilter";
import { PageHeader } from "./PageHeader";
import { Segmented, type SegmentedOption } from "./Segmented";
import { SettingsLink } from "./SettingsLink";
import { toast } from "./Toasts";
import { useFavorites } from "./nav/Favorites";
import { ExportMenu, type ExportFormat, type ExportPresetSummary } from "./directory/ExportMenu";
import { FilterChips, FilterMenu } from "./directory/FilterMenu";
import { OrgChart } from "./directory/OrgChart";
import { NobodyOpen, PersonPane } from "./directory/PersonPane";
import { PersonTable } from "./directory/PersonTable";
import { usePresence } from "./directory/Presence";
import { ViewMenu } from "./directory/ViewMenu";
import { GroupTile, MilestoneCard, PersonCard, PersonRow, SectionHeader } from "./directory/people";

/** "people" is the list with the person beside it; "list" is what List was before 1.29.12, the table. */
export type View = "people" | "list" | "cards" | "groups" | "org";
const VIEWS: SegmentedOption<View>[] = [
  { value: "people", label: "List", icon: ListIcon },
  { value: "list", label: "Table", icon: Table2 },
  { value: "cards", label: "Cards", icon: LayoutGrid },
  { value: "groups", label: "Groups", icon: Building2 },
  { value: "org", label: "Org chart", icon: Network },
];

/** A directory field's key in the address (?by=, ?sections=). */
const FIELD_KEY = /^[A-Za-z0-9_]+$/;
/** People drawn before "Show more", and by each one. */
const ROWS = 200;

// What this browser remembers. (Columns got a new key in 1.2.) Favorites were LS_MY_PINS until 1.29.12, which moved
// them to the account.
const LS_VIEW = "compass_dir_view";
const LS_COLS = "compass_dir_cols_v2";
const LS_GROUP = "compass_dir_group";
const LS_CARDS_GROUP = "compass_dir_cards_group";
const LS_MY_PINS = "compass_dir_mypins";
const LS_OFFICE_INFO = "compass_dir_office_info";
const LS_NAME_SORT = "compass_dir_name_sort";

const asNameSort = (v: unknown): NameSortMode | undefined => NAME_SORT_MODES.find((s) => s === v);

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function keep(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

const ordinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
};

interface Section {
  key: string;
  label: string;
  /** How many in all; `people` may be fewer, until "Show more". */
  count: number;
  people: DirectoryPerson[];
  icon?: React.ReactNode;
  meta?: string;
  fixHref?: string;
  heads?: Set<number>;
  /** Favorites go by the names this person gave them. */
  mine?: boolean;
  bare?: boolean;
}

export function DirectoryClient({
  initialPeople,
  fields,
  defaultColumns,
  defaultGroupBy,
  defaultNameSort = "full",
  presets,
  isAdmin = false,
  focus,
  hiddenColumns = [],
  presence = false,
  linkOrigin,
}: {
  initialPeople: DirectoryPerson[];
  fields: DirectoryField[];
  /** The administrator's default columns for the table. */
  defaultColumns: string[];
  /** The group_by field key the grouped view opens on. */
  defaultGroupBy: string;
  /** The default for "Sort names by"; a browser's own choice wins once made. */
  defaultNameSort?: NameSortMode;
  presets: ExportPresetSummary[];
  /** Admins get a link to Settings → Directory from the empty state. */
  isAdmin?: boolean;
  /** ?focus= on the URL: the org chart opens to this person. */
  focus?: number;
  /** Contact columns this viewer may not see (their values arrive blank). */
  hiddenColumns?: string[];
  /** Teams presence is on for this workspace (Enterprise): poll it for synced people. */
  presence?: boolean;
  /** Download links are built on the custom domain when one is set. */
  linkOrigin?: string;
}) {
  const router = useRouter();
  const wide = useWide();
  const presenceIds = useMemo(() => initialPeople.filter((p) => p.source === "graph").map((p) => p.id), [initialPeople]);
  const presenceMap = usePresence(presenceIds, presence);

  // --- what the address holds (lib/use-list-state)
  const [q, setQ] = useListParam("q", text(), { clears: ["rows"] });
  const [picked, setPicked] = useListParam("f", useMemo(filterParam, []), { clears: ["is", "rows"] });
  const [oldIs] = useListParam("is", matching(/\S/));
  const [pickedView, setPickedView] = useListParam("view", oneOf(["", "people", "list", "cards", "groups", "org"], ""), {
    clears: ["sort", "focus", "tree", "turned", "unplaced", "rows"],
  });
  const [openId, setOpenId] = useListParam("person", openRow());
  const [rows, setRows] = useListParam("rows", whole(ROWS, 100_000));
  const [pickedGroup, setPickedGroup] = useListParam("by", matching(FIELD_KEY));
  const [pickedSections, setPickedSections] = useListParam("sections", matching(FIELD_KEY));

  // --- what this browser remembers: a plain address shows its usual view
  const [usualView, setUsualView] = useState<View>("people");
  const [usualGroup, setUsualGroup] = useState(defaultGroupBy);
  const [usualSections, setUsualSections] = useState("");
  const [cols, setCols] = useState<string[]>(defaultColumns);
  const [nameSort, setNameSort] = useState<NameSortMode>(asNameSort(defaultNameSort) ?? "full");
  const [officeInfo, setOfficeInfo] = useState(true);
  const [exporting, setExporting] = useState(false);

  // The org chart is a view only when the registry has a Reports to field.
  const views = useMemo(() => (managerField(fields) ? VIEWS : VIEWS.filter((v) => v.value !== "org")), [fields]);
  const wantedView: View = pickedView || usualView;
  const view: View = views.some((v) => v.value === wantedView) ? wantedView : "people";
  const allColumns = useMemo(() => availableColumns(fields).filter((c) => !hiddenColumns.includes(c.key)), [fields, hiddenColumns]);
  const columns = useMemo(() => cols.filter((k) => allColumns.some((c) => c.key === k)), [cols, allColumns]);
  const [sort, setSort] = useListParam("sort", sortParam(allColumns.map((c) => c.key), { key: "name", dir: 1 }));
  // Sorting on Name sorts on the part of it this browser chose; every other
  // column is itself. The export of this list sends the same key.
  const sortKey = sort.key === "name" ? nameSortKey(nameSort) : sort.key;

  const groupFields = useMemo(() => fields.filter((f) => f.group_by), [fields]);
  const byKey = (key: string) => groupFields.find((f) => f.key === key);
  const groupField = byKey(pickedGroup || usualGroup) ?? groupFields[0];
  const sectionField = byKey(pickedSections === "none" ? "" : pickedSections || usualSections);

  useEffect(() => {
    try {
      const v = localStorage.getItem(LS_VIEW);
      if (v && views.some((x) => x.value === v)) setUsualView(v as View);
      else if (v === "departments") setUsualView("groups");
      const c = readJson<unknown>(LS_COLS, null);
      if (Array.isArray(c) && c.length) setCols(c.filter((k): k is string => typeof k === "string"));
      const g = localStorage.getItem(LS_GROUP);
      if (g && byKey(g)) setUsualGroup(g);
      const s = localStorage.getItem(LS_CARDS_GROUP);
      if (s !== null && (s === "" || byKey(s))) setUsualSections(s);
      setOfficeInfo(readJson<unknown>(LS_OFFICE_INFO, true) !== false);
      const ns = asNameSort(localStorage.getItem(LS_NAME_SORT));
      if (ns) setNameSort(ns);
    } catch {
      /* first visit */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- favorites (lib/favorites): on the account since 1.29.12
  const favorites = useFavorites();
  const starred = useMemo(() => favorites.list.filter((f) => f.kind === "person"), [favorites.list]);
  const labels = useMemo(() => new Map(starred.filter((f) => f.name).map((f) => [f.id, f.label])), [starred]);
  const { handOver } = favorites;
  const handed = useRef(false);
  useEffect(() => {
    // The ones this browser kept before: once, and only forgotten here when they have arrived there.
    if (handed.current) return;
    const pins = readJson<unknown>(LS_MY_PINS, null);
    const ids = Array.isArray(pins) ? [...new Set(pins)].filter((n): n is number => Number.isInteger(n) && n > 0).slice(0, 500) : [];
    if (!ids.length) return;
    handed.current = true;
    void handOver(ids).then((moved) => {
      if (!moved) return;
      try {
        localStorage.removeItem(LS_MY_PINS);
      } catch {}
    });
  }, [handOver]);

  // --- who is on the list
  const words = useDeferredValue(q);
  const index = useMemo(() => indexPeople(initialPeople, fields), [initialPeople, fields]);
  const search = useCallback(
    (typed: string): { p: DirectoryPerson; rank: number }[] => {
      const query = readPeopleQuery(typed);
      if (isEmptyQuery(query)) return typed.trim() ? [] : initialPeople.map((p) => ({ p, rank: 0 }));
      const own = fold(typed);
      return initialPeople.flatMap((p, i) => {
        // The name they gave a favorite finds that person too, and first.
        const label = labels.get(p.id);
        const rank = label && own && fold(label).includes(own) ? 0 : rankPerson(index[i], query);
        return rank === null ? [] : [{ p, rank }];
      });
    },
    [initialPeople, index, labels]
  );
  const filters = useMemo(() => {
    const asked = filterCount(picked) ? picked : oldFilter(groupField?.key, oldIs);
    return knownFilters(asked, initialPeople, fields);
  }, [picked, oldIs, groupField, initialPeople, fields]);
  const filtering = filterCount(filters) > 0;
  const searching = words.trim() !== "";
  const narrowed = searching || filtering;

  const arrange = useCallback(
    (found: { p: DirectoryPerson; rank: number }[], ranked: boolean) => {
      const rank = new Map(found.map((x) => [x.p.id, x.rank]));
      const by = comparePeople(fields, sortKey, sort.dir);
      const list = applyFilters(found.map((x) => x.p), filters, fields).sort(by);
      // The closest first, unless a column was asked for.
      return ranked ? list.sort((a, b) => rank.get(a.id)! - rank.get(b.id)!) : list;
    },
    [fields, filters, sortKey, sort.dir]
  );
  const sorted = sort.key !== "name" || sort.dir !== 1;
  const found = useMemo(() => search(words), [search, words]);
  const people = useMemo(() => arrange(found, searching && !sorted), [arrange, found, searching, sorted]);

  // Within a group: title order (the admin's, e.g. attorneys first), then
  // name; with no title options, the name as "Sort names by" reads it.
  const withinGroup = useMemo(
    () => comparePeople(fields, fields.find((f) => f.key === "title")?.options.length ? "title" : nameSortKey(nameSort)),
    [fields, nameSort]
  );
  const { pinned } = useMemo(() => pinnedFirst(people), [people]);

  // --- the sections of List, Cards and Groups, cut to the rows drawn so far
  const { sections, more } = useMemo(() => {
    const out: Section[] = [];
    if (view === "list" || view === "org") return { sections: out, more: 0 };
    if (!searching) {
      const byId = new Map(people.map((p) => [p.id, p]));
      const mine = starred.flatMap((f) => byId.get(f.id) ?? []);
      if (mine.length) out.push({ key: " mine", label: "Favorites", count: mine.length, people: mine, mine: true, icon: <Star className="h-3.5 w-3.5 text-amber-500" aria-hidden /> });
      if (pinned.length) out.push({ key: " pinned", label: "Pinned", count: pinned.length, people: pinned, icon: <Pin className="h-3.5 w-3.5 text-compass-500" aria-hidden /> });
    }
    const field = view === "groups" ? groupField : sectionField;
    if (field) {
      // The heads are drawn from the people on screen: one the search or the filters leave out leads no group.
      const byId = new Map(people.map((p) => [p.id, p]));
      for (const g of groupPeople(people, field)) {
        const members = [...g.members].sort(withinGroup);
        const heads = view === "groups" ? groupHeads(field, g.key, byId) : [];
        const list = leadWithHeads(members, heads);
        out.push({
          key: g.key || " none",
          label: g.label,
          count: list.length,
          people: list,
          meta: headsLabel(heads.map((h) => h.name)) || undefined,
          heads: new Set(heads.map((h) => h.id)),
          // "No office" is a to-do list for an admin: the People page, filtered to exactly those people.
          fixHref: isAdmin && !g.key ? `/admin/directory?missing=${encodeURIComponent(field.key)}` : undefined,
        });
      }
    } else out.push({ key: " all", label: "Everyone", count: people.length, people, bare: out.length === 0 });
    let left = rows;
    const cut = out.flatMap((s) => {
      const take = s.people.slice(0, left);
      left -= take.length;
      return take.length ? [{ ...s, people: take }] : [];
    });
    return { sections: cut, more: out.reduce((n, s) => n + s.people.length, 0) - (rows - left) };
  }, [view, people, starred, pinned, groupField, sectionField, withinGroup, searching, rows, isAdmin]);
  const tableRows = useMemo(() => (searching ? people : [...pinned, ...people.filter((p) => p.pin_order == null)]), [searching, people, pinned]);
  const left = view === "list" ? Math.max(0, tableRows.length - rows) : more;

  // Who started, marks an anniversary, or has a birthday this month: from
  // everyone, not the current filter, so the strip is the same for all.
  const month = useMemo(() => milestonesFor(initialPeople, fields, new Date()), [initialPeople, fields]);
  const milestones = !narrowed && month.started.length + month.anniversaries.length + month.birthdays.length > 0 && (
    <>
      <MilestoneCard icon={<PartyPopper className="h-4 w-4 text-emerald-600" />} title="Started this month" items={month.started.map((m) => ({ id: m.person.id, name: m.person.name, detail: m.person.title }))} />
      <MilestoneCard icon={<CalendarDays className="h-4 w-4 text-compass-600" />} title="Work anniversaries" items={month.anniversaries.map((m) => ({ id: m.person.id, name: m.person.name, detail: `${m.years} ${m.years === 1 ? "year" : "years"}` }))} />
      <MilestoneCard icon={<Cake className="h-4 w-4 text-amber-500" />} title="Birthdays this month" items={month.birthdays.map((m) => ({ id: m.person.id, name: m.person.name, detail: `on the ${ordinal(m.day)}` }))} />
    </>
  );

  // --- the person beside the list
  const area = useRef<HTMLDivElement>(null);
  /** On a phone the open person is an entry of its own, so Back closes them. */
  const pushed = useRef(false);
  const openRowOf = useRef<HTMLElement | null>(null);
  const shownId = view === "org" ? null : openId;
  const openRowData = useMemo(() => (shownId ? initialPeople.find((p) => p.id === shownId) : undefined), [shownId, initialPeople]);
  useEffect(() => {
    if (!openId) pushed.current = false;
  }, [openId]);

  const focusPane = () => requestAnimationFrame(() => area.current?.querySelector<HTMLElement>("[data-person-pane]")?.focus({ preventScroll: true }));
  function openPerson(id: number, how: { from?: HTMLElement | "pane"; focus?: boolean } = {}) {
    // Where focus goes back to: the row they were opened from, whoever was looked at in the pane since.
    if (how.from !== "pane") openRowOf.current = how.from ?? null;
    if (isWide()) {
      setOpenId(id);
      if (how.focus) focusPane();
    } else if (openId) setOpenId(id);
    else {
      const { pathname, hash } = window.location;
      // What was typed first: the entry Back returns to has it.
      const search = withParams(window.location.search, { q: text().write(q) });
      window.history.replaceState(null, "", `${pathname}${search}${hash}`);
      window.history.pushState(null, "", `${pathname}${withParams(search, { person: String(id) })}`);
      pushed.current = true;
    }
  }
  function closePerson() {
    if (pushed.current) {
      pushed.current = false;
      window.history.back();
      return;
    }
    const back = openRowOf.current?.isConnected ? openRowOf.current : area.current?.querySelector<HTMLElement>(`a[data-person-link][href="/directory/${openId}"]`);
    setOpenId(null);
    back?.focus({ preventScroll: true });
  }

  /** A plain click on anyone's name opens them here; a new tab, or "Open the full page", is the page. */
  function onClickCapture(e: React.MouseEvent) {
    if (view === "org" || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as HTMLElement).closest?.("a");
    if (!a || a.hasAttribute("data-open-page") || a.target) return;
    const id = /^\/directory\/(\d{1,9})$/.exec(a.getAttribute("href") ?? "")?.[1];
    if (!id) return;
    e.preventDefault();
    e.stopPropagation();
    const inPane = !!a.closest("[data-person-pane], [role=dialog]");
    // detail is 0 for a click the keyboard made: it goes on to the pane.
    openPerson(Number(id), { from: inPane ? "pane" : a, focus: e.detail === 0 || inPane });
  }

  function onSearchKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing || view === "org") return;
    if (e.key === "ArrowDown") {
      const first = area.current?.querySelector<HTMLElement>("a[data-person-link]");
      if (first) {
        e.preventDefault();
        first.focus();
      }
    } else if (e.key === "Enter" && q.trim()) {
      e.preventDefault();
      // Typed faster than the list was drawn: ask again.
      const first = (q === words ? people : arrange(search(q), !sorted))[0];
      if (!first) return;
      // Enter once more goes on to them.
      openPerson(first.id, { focus: openId === first.id });
    }
  }
  function onListKey(e: React.KeyboardEvent) {
    const here = document.activeElement as HTMLElement | null;
    if ((e.key !== "ArrowDown" && e.key !== "ArrowUp") || !here?.hasAttribute("data-person-link")) return;
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>("a[data-person-link]")];
    const next = all[all.indexOf(here) + (e.key === "ArrowDown" ? 1 : -1)];
    e.preventDefault();
    if (next) next.focus();
    else if (e.key === "ArrowUp") area.current?.querySelector<HTMLElement>("input")?.focus();
  }

  // --- more rows, when the end of the list comes into sight
  const end = useRef<HTMLDivElement>(null);
  const showMore = useCallback(() => setRows((n) => n + ROWS), [setRows]);
  useEffect(() => {
    if (!left || !end.current || typeof IntersectionObserver === "undefined") return;
    const seen = new IntersectionObserver((entries) => entries.some((x) => x.isIntersecting) && showMore(), { rootMargin: "400px" });
    seen.observe(end.current);
    return () => seen.disconnect();
  }, [left, rows, view, showMore]);

  // --- the menus
  function chooseView(v: View) {
    // A sort clicked in the table must not leak into the other views; the view takes it out of the address.
    setPickedView(v);
    setUsualView(v);
    keep(LS_VIEW, v);
    if (v === "org") setOpenId(null);
  }
  const mails = useMemo(() => emailsOf(people), [people]);

  async function exportNow(body: Record<string, unknown>, format: ExportFormat) {
    setExporting(true);
    try {
      const res = await fetch("/api/directory/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, format }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast("error", data?.error || "The export failed.");
        return;
      }
      const blob = await res.blob();
      const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") || "")?.[1] || `directory.${format}`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      toast("error", "The export failed. Check your connection and try again.");
    } finally {
      setExporting(false);
    }
  }
  /** The people on the list, with the screen's columns, sections and order. */
  function exportList(format: ExportFormat) {
    const by = view === "groups" ? groupField : view === "people" || view === "cards" ? sectionField : undefined;
    return exportNow(
      {
        ids: people.map((p) => p.id),
        columns: view === "list" ? columns : undefined,
        group_by: by?.key ?? "",
        sort: sortKey,
        sort_dir: sort.dir === 1 ? "asc" : "desc",
        pinned_first: view !== "list" && pinned.length > 0,
        office_info: officeInfo,
      },
      format
    );
  }

  // --- drawing
  const assistantLabel = fields.find((f) => f.key === "assistant")?.label ?? "Assistant";
  const grid = view === "groups" ? "card-grid gap-2 [--card-min:14rem]" : "card-grid gap-3 [--card-min:16rem]";
  const drawSections = sections.map((s) => {
    const items = s.people.map((p) => {
      const props = { p, open: p.id === shownId, presence: presenceMap[p.id], label: s.mine || searching ? labels.get(p.id) : undefined };
      return view === "people" ? (
        <PersonRow key={p.id} {...props} />
      ) : view === "cards" ? (
        <PersonCard key={p.id} {...props} fields={fields} />
      ) : (
        <GroupTile key={p.id} {...props} head={s.heads?.has(p.id) ?? false} assistantLabel={assistantLabel} />
      );
    });
    return (
      <section key={s.key} aria-label={s.label}>
        {!s.bare && <div className={view === "people" ? "px-2" : undefined}><SectionHeader label={s.label} count={s.count} meta={s.meta} icon={s.icon} fixHref={s.fixHref} /></div>}
        {view === "people" ? <ul>{items}</ul> : <div className={grid}>{items}</div>}
      </section>
    );
  });
  const list = (
    <div className="min-w-0" onKeyDown={onListKey}>
      {view === "list" ? (
        <PersonTable
          people={tableRows.slice(0, rows)}
          fields={fields}
          columns={columns.length ? columns : ["name"]}
          sort={sort}
          onSort={(key) => setSort((s) => ({ key, dir: s.key === key && s.dir === 1 ? -1 : 1 }))}
          openId={shownId}
          presence={presenceMap}
          labels={labels}
        />
      ) : view === "people" ? (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-surface p-2 shadow-xs">{drawSections}</div>
      ) : (
        <div className="space-y-6">{drawSections}</div>
      )}
      {left > 0 && (
        <div ref={end} className="mt-3 text-center">
          <button type="button" onClick={showMore} className="text-sm font-medium text-compass-600 hover:underline">
            Show more ({left} left)
          </button>
        </div>
      )}
    </div>
  );
  const beside = view === "people" || shownId !== null;

  return (
    <div>
      <PageHeader
        icon={<BookUser />}
        title="Directory"
        subtitle="Find a colleague by name, title, department, email or phone number."
        actions={
          initialPeople.length > 0 && (
            <ExportMenu
              count={people.length}
              narrowed={narrowed}
              busy={exporting}
              presets={presets}
              officeInfo={officeInfo}
              onOfficeInfo={(on) => { setOfficeInfo(on); keep(LS_OFFICE_INFO, JSON.stringify(on)); }}
              onList={exportList}
              onPreset={(preset) => exportNow({ preset }, "pdf")}
              linkOrigin={linkOrigin}
            />
          )
        }
      />
      {initialPeople.length === 0 ? (
        <EmptyState
          icon={<BookUser />}
          title="The directory is empty"
          body={
            isAdmin
              ? <>Add people, or connect Microsoft 365 or Google Workspace to sync them, under <SettingsLink href="/admin/directory" />.</>
              : <>Admins can add people (or connect a directory sync) under <SettingsLink href="/admin/directory" />.</>
          }
          action={isAdmin ? { href: "/admin/directory", label: "Directory settings", icon: <Settings /> } : undefined}
        />
      ) : (
        <div ref={area} onClickCapture={onClickCapture}>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <ListFilter
              value={q}
              onChange={setQ}
              label="Search people"
              placeholder="Name, title, phone…"
              shown={people.length}
              total={initialPeople.length}
              noun="people"
              narrowed={filtering}
              autoFocus={openId === null}
              onKeyDown={onSearchKey}
              className="min-w-0 flex-1 basis-72"
            />
            {filterFields(fields).length > 0 && <FilterMenu found={found.map((x) => x.p)} filters={filters} fields={fields} onChange={setPicked} />}
            <Segmented options={views} value={view} onChange={chooseView} label="Directory view" size="sm" className="order-last flex-wrap sm:order-none" />
            <ViewMenu
              sections={view === "people" || view === "cards" ? {
                value: sectionField?.key ?? "",
                options: groupFields,
                onChange: (key) => { setPickedSections(key || "none"); setUsualSections(key); keep(LS_CARDS_GROUP, key); },
              } : undefined}
              group={view === "groups" ? {
                value: groupField?.key ?? "",
                options: groupFields,
                onChange: (key) => {
                  // An old link's filter was a value of the field it named: keep it before the field changes.
                  if (oldIs && !filterCount(picked)) setPicked(filters);
                  setPickedGroup(key); setUsualGroup(key); keep(LS_GROUP, key);
                },
              } : undefined}
              names={{ value: nameSort, onChange: (v) => { const next = asNameSort(v) ?? "full"; setNameSort(next); keep(LS_NAME_SORT, next); } }}
              columns={view === "list" ? {
                value: columns,
                options: allColumns,
                count: (key) => initialPeople.filter((p) => cellValue(p, key, fields)).length,
                onChange: (next) => { setCols(next); keep(LS_COLS, JSON.stringify(next)); },
                onReset: () => { setCols(defaultColumns); keep(LS_COLS, JSON.stringify(defaultColumns)); },
              } : undefined}
            />
          </div>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <FilterChips filters={filters} fields={fields} onChange={setPicked} />
            {mails.emails.length > 0 && (
              <CopyButton
                text={() => mails.emails.join("; ")}
                icon={Mail}
                variant="ghost"
                label={`Copy ${mails.emails.length} ${mails.emails.length === 1 ? "email" : "emails"}`}
                className="ml-auto"
                onCopied={() => mails.without && toast("ok", `${mails.emails.length} copied. ${mails.without} ${mails.without === 1 ? "person has" : "people have"} no email here.`)}
              />
            )}
          </div>

          {/* Beside the list where there is room beside it, above the people everywhere else. */}
          {milestones && (view === "cards" || view === "groups" || (view === "people" && wide === false)) && (
            <div className="card-grid mb-5 gap-3 [--card-min:18rem]">{milestones}</div>
          )}

          <div className={beside ? `lg:grid lg:items-start lg:gap-5 ${view === "people" ? "lg:grid-cols-[minmax(17rem,22rem)_minmax(0,1fr)]" : "lg:grid-cols-[minmax(0,1fr)_24rem]"}` : undefined}>
            {people.length === 0 ? (
              <EmptyState
                icon={<UserSearch />}
                title={filtering && !searching ? "No one matches these filters" : "No one matches your search"}
                body={filtering ? "Try fewer words, or take a filter off." : "Try a shorter name, or part of a phone number."}
              />
            ) : view === "org" ? (
              <OrgChart people={initialPeople} fields={fields} matches={narrowed ? new Set(people.map((p) => p.id)) : null} focusId={focus} isAdmin={isAdmin} />
            ) : (
              list
            )}
            {shownId !== null ? (
              <PersonPane id={shownId} row={openRowData} fields={fields} wide={wide} onClose={closePerson} onChanged={() => router.refresh()} />
            ) : (
              view === "people" && <NobodyOpen>{milestones && wide !== false && <div className="card-grid gap-3 [--card-min:18rem]">{milestones}</div>}</NobodyOpen>
            )}
          </div>
          <p role="status" className="sr-only">{openRowData ? `${openRowData.name} is open.` : ""}</p>
        </div>
      )}
    </div>
  );
}
