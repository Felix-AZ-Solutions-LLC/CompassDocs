"use client";

// The handbook editor's Contents card (1.18.0, mock-ups 1-editor and
// 7-where-found): the sections in order, then their items numbered across the
// whole handbook, each with "Where people find it" and Remove. Every change
// is local until the page's Save.
//
// Putting things in their place (1.29.9) is the house's drag recipe
// (STYLEGUIDE §A space's page, components/space/PageTree): the grip drags a
// row before or after another, into any section, or a whole section past
// another, and documents dragged out of the library land the same way.
// Clicked, or from the keyboard, the grip opens the same moves as a menu
// (Move up, Move down, Move to section…). The arrows stay, one place at a
// time and across a section's edge. "Add here" on a section puts the ticked
// documents in it, or opens the library for it.
//
// Focus never falls to <body>: a move keeps focus on the button that was
// pressed (the grip after its menu), a remove moves it to the next row's
// Remove (the previous row's, else Add section). A change is also said in a
// polite live region ("Moved Leave policy to 3 of 8, in Time off."), since a
// pressed arrow that keeps focus gives no other feedback.
//
// A document from a space this editor can't add from (HandbookItem.restricted)
// is a locked placeholder: a Lock and "A document you can't open" in muted
// ink, a line saying why, and only the moves and Remove: no "Where people
// find it" menu and nothing that opens it (its title, space and version never
// reach this page).

import { useEffect, useId, useRef, useState, type DragEvent, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronDown, ChevronUp, FolderInput, FolderPlus, GripVertical, Lock, Pencil, Plus, X } from "lucide-react";
import { Button, iconButtonClass } from "@/components/Button";
import { CARD_CLASS } from "@/components/Card";
import { promptDialog } from "@/components/Dialog";
import { SectionEmpty } from "@/components/form";
import { CardTitle, EYEBROW_TEXT } from "@/components/Heading";
import { MenuItem, Popover } from "@/components/Popover";
import { useFormatDate } from "@/components/SettingsProvider";
import type { FindMode } from "@/lib/handbooks";
import { FindModeMenu } from "./FindModeMenu";
import {
  SECTIONS_MAX,
  SECTION_TITLE_MAX,
  allItems,
  canMove,
  itemsLabel,
  placeItems,
  placeSection,
  type DraftItem,
  type DraftSection,
  type Place,
} from "./model";

function sectionTitleProblem(v: string): string | undefined {
  const t = v.trim();
  if (!t) return "Give the section a name.";
  if (t.length > SECTION_TITLE_MAX) return `Up to ${SECTION_TITLE_MAX} characters.`;
  return undefined;
}

const LINE = "before:pointer-events-none before:absolute before:inset-x-2 before:z-10 before:h-0.5 before:rounded-full before:bg-compass-600 before:content-['']";
const BEFORE = `${LINE} before:-top-px`;
const AFTER = `${LINE} before:-bottom-px`;
const INTO = "rounded-md bg-compass-50 outline-2 -outline-offset-2 outline-compass-600";

/** What is being dragged: rows of the contents, or a section. The library's are the `incoming` prop. */
type Drag = { items: DraftItem[] } | { section: string };
/** Where it would land. */
type Over = { at: Place } | { section: number };

export function ContentsCard({
  sections,
  published,
  disabled,
  said,
  onSay,
  incoming,
  ticked,
  onAddHere,
  onOpenLibrary,
  onPlace,
  onPlaceSection,
  onAddSection,
  onRenameSection,
  onRemoveSection,
  onMove,
  onRemove,
  onFindMode,
  emptyHint,
}: {
  sections: DraftSection[];
  /** The handbook is published: "Handbook only" is in effect (the no-orphans rule). */
  published: boolean;
  disabled: boolean;
  /** The live region's line, and saying something in it. */
  said: string;
  onSay: (text: string) => void;
  /** Documents being dragged out of the library, or null. */
  incoming: DraftItem[] | null;
  /** How many are ticked in the library, for Add here. */
  ticked: number;
  onAddHere: (key: string) => void;
  /** Under lg the library is a dialog, opened from this card. */
  onOpenLibrary: () => void;
  onPlace: (items: DraftItem[], at?: Place) => void;
  onPlaceSection: (key: string, index: number) => void;
  onAddSection: (title: string) => void;
  onRenameSection: (key: string, title: string) => void;
  onRemoveSection: (key: string) => void;
  onMove: (docId: number, direction: "up" | "down") => void;
  onRemove: (docId: number) => void;
  onFindMode: (docId: number, mode: FindMode) => void;
  /** What fills the card while it is empty. */
  emptyHint: string;
}) {
  const fmt = useFormatDate();
  const titleId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const [focusAfter, setFocusAfter] = useState<{ doc: number; act: string } | { section: string } | { add: true } | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [over, setOver] = useState<Over | null>(null);

  const flat = allItems(sections);
  const total = flat.length;
  const hidden = flat.filter((i) => i.find_mode === "handbook_only").length;

  // Focus lands after React has committed the moved or shortened list; the
  // live region says where the moved row now is, from that same list.
  useEffect(() => {
    if (!focusAfter) return;
    if ("add" in focusAfter) addRef.current?.focus();
    else if ("section" in focusAfter) {
      const at = sections.findIndex((s) => s.key === focusAfter.section);
      if (at >= 0) onSay(`Moved section ${sections[at].title} to ${at + 1} of ${sections.length}.`);
      listRef.current?.querySelector<HTMLElement>(`[data-section-grip="${focusAfter.section}"]`)?.focus();
    } else {
      if (focusAfter.act !== "remove") {
        const list = allItems(sections);
        const at = list.findIndex((i) => i.doc_id === focusAfter.doc);
        const home = sections.find((x) => x.items.some((i) => i.doc_id === focusAfter.doc));
        if (at >= 0 && home) onSay(`Moved ${list[at].title} to ${at + 1} of ${list.length}, in ${home.title}.`);
      }
      const row = listRef.current?.querySelector<HTMLElement>(`[data-doc="${focusAfter.doc}"]`);
      const want = row?.querySelector<HTMLButtonElement>(`[data-act="${focusAfter.act}"]`);
      // At the top (or bottom) the pressed arrow is now disabled: its partner takes focus.
      const partner = focusAfter.act === "up" ? "down" : focusAfter.act === "down" ? "up" : "remove";
      (want && !want.disabled ? want : row?.querySelector<HTMLElement>(`[data-act="${partner}"]`))?.focus();
    }
    setFocusAfter(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per press, against the list it committed
  }, [focusAfter]);

  async function addSection() {
    const title = await promptDialog({
      title: "Add section",
      label: "Section name",
      placeholder: "Working here",
      confirmLabel: "Add section",
      validate: sectionTitleProblem,
    });
    if (title !== null) onAddSection(title);
  }

  async function rename(s: DraftSection) {
    const title = await promptDialog({
      title: "Rename section",
      label: "Section name",
      initial: s.title,
      confirmLabel: "Rename section",
      validate: sectionTitleProblem,
    });
    if (title !== null && title.trim() !== s.title) onRenameSection(s.key, title);
  }

  function move(docId: number, direction: "up" | "down", act: string = direction) {
    onMove(docId, direction);
    setFocusAfter({ doc: docId, act });
  }

  async function moveToSection(item: DraftItem, name: string) {
    const home = sections.find((s) => s.items.some((i) => i.doc_id === item.doc_id));
    const to = await promptDialog({
      title: item.restricted ? `Move ${name}` : `Move "${item.title}" to a section`,
      body: "It goes to the end of that section.",
      label: "Section",
      options: sections.flatMap((s, i) => (s === home ? [] : [{ value: s.key, label: `${i + 1} · ${s.title}` }])),
      validate: (v) => (v ? undefined : "Choose a section."),
      confirmLabel: "Move",
    });
    if (!to) return;
    onPlace([item], { key: to, index: Infinity });
    setFocusAfter({ doc: item.doc_id, act: "grip" });
  }

  function moveSection(key: string, by: -1 | 1) {
    const at = sections.findIndex((s) => s.key === key);
    onPlaceSection(key, by < 0 ? at - 1 : at + 2);
    setFocusAfter({ section: key });
  }

  function remove(docId: number) {
    const i = flat.findIndex((x) => x.doc_id === docId);
    const neighbour = flat[i + 1] ?? flat[i - 1];
    if (i >= 0) onSay(`Removed ${flat[i].title} from the handbook.`);
    onRemove(docId);
    setFocusAfter(neighbour ? { doc: neighbour.doc_id, act: "remove" } : { add: true });
  }

  function removeSection(key: string) {
    const gone = sections.find((x) => x.key === key);
    if (gone) onSay(`Removed section ${gone.title}.`);
    onRemoveSection(key);
    setFocusAfter({ add: true });
  }

  // --- Dragging ---

  const items = incoming ?? (drag && "items" in drag ? drag.items : null);
  const stop = () => {
    setDrag(null);
    setOver(null);
  };
  /** Shows where it would land, if it would land anywhere new. */
  function aim(e: DragEvent<HTMLElement>, next: Over) {
    const lands = "at" in next ? items && placeItems(sections, items, next.at) !== sections : drag && "section" in drag && placeSection(sections, drag.section, next.section) !== sections;
    if (!lands) {
      if (over) setOver(null);
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = incoming ? "copy" : "move";
    if (JSON.stringify(over) !== JSON.stringify(next)) setOver(next);
  }
  const lower = (e: DragEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return e.clientY > r.top + r.height / 2;
  };
  function drop(e: DragEvent<HTMLElement>) {
    e.preventDefault();
    const to = over;
    const what = drag;
    const moving = items;
    stop();
    if (!to) return;
    if ("section" in to) {
      if (!what || !("section" in what)) return;
      onPlaceSection(what.section, to.section);
      setFocusAfter({ section: what.section });
    } else if (moving) {
      onPlace(moving, to.at);
      if (!incoming) setFocusAfter({ doc: moving[0].doc_id, act: "grip" });
    }
  }
  const markAt = (key: string, index: number) => over !== null && "at" in over && over.at.key === key && over.at.index === index;

  let n = 0;
  return (
    // CARD_CLASS rather than <Card padding="none">: that Card clips its
    // overflow, and each row's "Where people find it" menu hangs below it. The
    // card is as wide as the library leaves it, so its rows go by its own
    // width (a leaf @container: nothing inside it is `fixed`).
    <section className={`${CARD_CLASS} @container min-w-0`} aria-labelledby={titleId}>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <CardTitle id={titleId} className="min-w-0 flex-wrap">
          Contents{" "}
          <span className="text-sm font-normal text-slate-500">
            · {itemsLabel(sections)}
            {hidden > 0 && ` · ${hidden} handbook only`}
          </span>
        </CardTitle>
        <span className="flex flex-wrap items-center gap-2">
          <Button ref={addRef} variant="secondary" size="sm" icon={<FolderPlus />} disabled={disabled || sections.length >= SECTIONS_MAX} onClick={addSection}>
            Add section
          </Button>
          <Button size="sm" icon={<Plus />} disabled={disabled} onClick={onOpenLibrary} className="lg:hidden">
            Add documents
          </Button>
        </span>
      </div>
      {hidden > 0 && !published && (
        <p className="border-b border-slate-100 px-4 py-2 text-xs text-slate-500">
          Handbook only takes effect once the handbook is published. Until then these documents stay listed in their spaces.
        </p>
      )}
      {/* Always mounted, so a screen reader is listening before the first move. */}
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {said}
      </p>
      <div
        ref={listRef}
        onDrop={drop}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
        }}
      >
        {sections.map((s, si) => (
          <section
            key={s.key}
            aria-labelledby={`hb-sec-${s.key}`}
            onDragOver={(e) => {
              if (drag && "section" in drag) aim(e, { section: lower(e) ? si + 1 : si });
            }}
            className={`relative ${over && "section" in over ? (over.section === si ? BEFORE : over.section === si + 1 && si === sections.length - 1 ? AFTER : "") : ""} ${
              drag && "section" in drag && drag.section === s.key ? "opacity-50" : ""
            }`.trim()}
          >
            <SectionHeader
              number={si + 1}
              count={sections.length}
              section={s}
              disabled={disabled}
              ticked={ticked}
              into={s.items.length > 0 && markAt(s.key, 0)}
              onAddHere={() => onAddHere(s.key)}
              onRename={() => void rename(s)}
              onRemove={() => removeSection(s.key)}
              onMove={(by) => moveSection(s.key, by)}
              onDragStart={() => setDrag({ section: s.key })}
              onDragEnd={stop}
              onDragOver={(e) => items && aim(e, { at: { key: s.key, index: 0 } })}
            />
            {s.items.length === 0 ? (
              total > 0 && (
                <div onDragOver={(e) => items && aim(e, { at: { key: s.key, index: 0 } })} className={`border-t border-slate-100 ${markAt(s.key, 0) ? INTO : ""}`}>
                  <SectionEmpty className="px-4 py-3">{items ? "Drop here" : "Empty. Drag documents here, or use Add here."}</SectionEmpty>
                </div>
              )
            ) : (
              <ol className="list-none">
                {s.items.map((item, ii) => {
                  n += 1;
                  // Placeholders share one title: their controls are told apart by number.
                  const name = item.restricted ? `item ${n} (a document you can't open)` : item.title;
                  const meta = [item.version !== null ? `v${item.version}` : "", item.version_at ? fmt.date(item.version_at) : ""].filter(Boolean);
                  return (
                    <Row
                      key={item.doc_id}
                      item={item}
                      dragging={items !== null && !incoming && items.some((i) => i.doc_id === item.doc_id)}
                      // A line above a section's first row is drawn under its header.
                      mark={ii > 0 && markAt(s.key, ii) ? BEFORE : ii === s.items.length - 1 && markAt(s.key, ii + 1) ? AFTER : ""}
                      onDragStart={() => setDrag({ items: [item] })}
                      onDragEnd={stop}
                      onDragOver={(e) => items && aim(e, { at: { key: s.key, index: lower(e) ? ii + 1 : ii } })}
                      grip={(hold) => (
                        <Grip name={name} act="grip" disabled={disabled} onHold={hold}>
                          {(act) => (
                            <>
                              <MenuItem icon={<ArrowUp />} disabled={!canMove(sections, item.doc_id, "up")} onClick={() => act(() => move(item.doc_id, "up", "grip"))}>
                                Move up
                              </MenuItem>
                              <MenuItem icon={<ArrowDown />} disabled={!canMove(sections, item.doc_id, "down")} onClick={() => act(() => move(item.doc_id, "down", "grip"))}>
                                Move down
                              </MenuItem>
                              <MenuItem icon={<FolderInput />} disabled={sections.length < 2} onClick={() => act(() => void moveToSection(item, name))}>
                                Move to section…
                              </MenuItem>
                            </>
                          )}
                        </Grip>
                      )}
                    >
                      <span className="w-5 shrink-0 text-sm font-semibold text-slate-500" aria-hidden>
                        {n}
                      </span>
                      {item.restricted ? (
                        // The locked placeholder: muted, a Lock, and why.
                        <span className="min-w-0 flex-1 @max-xl:basis-[calc(100%-5rem)]" data-restricted="">
                          {/* items-start + a nudge: the Lock leads the title's first line however it wraps. */}
                          <span className="flex items-start gap-1.5 text-sm font-medium text-slate-500">
                            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                            <span className="min-w-0 [overflow-wrap:anywhere] @xl:truncate">
                              <span className="sr-only">{n}. </span>
                              {item.title}
                            </span>
                          </span>
                          <span className="block text-xs text-slate-500">From a space you can&apos;t add from. You can move or remove it.</span>
                        </span>
                      ) : (
                        <>
                          <span className="min-w-0 flex-1 @max-xl:basis-[calc(100%-5rem)]">
                            <span className="block text-sm font-semibold [overflow-wrap:anywhere] text-slate-900 @xl:truncate">
                              <span className="sr-only">{n}. </span>
                              {item.title}
                            </span>
                            <span className="block truncate text-xs text-slate-500">
                              {item.space_icon && <span aria-hidden>{item.space_icon} </span>}
                              {item.space_name}
                              {meta.length > 0 && ` · ${meta.join(" · ")}`}
                              {item.doc_status !== "published" && " · draft, hidden from readers"}
                            </span>
                          </span>
                          <span className="pl-17 @xl:pl-0">
                            <FindModeMenu
                              mode={item.find_mode}
                              title={item.title}
                              spaceName={item.space_name}
                              disabled={disabled}
                              onChange={(m) => onFindMode(item.doc_id, m)}
                            />
                          </span>
                        </>
                      )}
                      <span className="ml-auto flex items-center @xl:ml-0">
                        <button
                          type="button"
                          data-act="up"
                          data-tt="Move up"
                          aria-label={`Move ${name} up`}
                          disabled={disabled || !canMove(sections, item.doc_id, "up")}
                          onClick={() => move(item.doc_id, "up")}
                          className={iconButtonClass("quiet", "sm")}
                        >
                          <ChevronUp aria-hidden />
                        </button>
                        <button
                          type="button"
                          data-act="down"
                          data-tt="Move down"
                          aria-label={`Move ${name} down`}
                          disabled={disabled || !canMove(sections, item.doc_id, "down")}
                          onClick={() => move(item.doc_id, "down")}
                          className={iconButtonClass("quiet", "sm")}
                        >
                          <ChevronDown aria-hidden />
                        </button>
                        <button
                          type="button"
                          data-act="remove"
                          // Short: the bubble is centred on a button at the
                          // row's right edge, and a long label widens a phone's
                          // page. The aria-label keeps the full sentence.
                          data-tt="Remove"
                          aria-label={`Remove ${name} from the handbook`}
                          disabled={disabled}
                          onClick={() => remove(item.doc_id)}
                          className={iconButtonClass("quiet", "sm", "hover-danger")}
                        >
                          <X aria-hidden />
                        </button>
                      </span>
                    </Row>
                  );
                })}
              </ol>
            )}
          </section>
        ))}
        {total === 0 && (
          <div
            onDragOver={(e) => items && aim(e, { at: { key: sections[sections.length - 1]?.key ?? "", index: 0 } })}
            className={over && "at" in over ? INTO : ""}
          >
            <SectionEmpty className="px-4 py-6">{items ? "Drop here" : emptyHint}</SectionEmpty>
          </div>
        )}
      </div>
    </section>
  );
}

/** A Contents row. A button can't be dragged in every browser, so the row is, once its grip is held. */
function Row({
  item,
  dragging,
  mark,
  grip,
  onDragStart,
  onDragEnd,
  onDragOver,
  children,
}: {
  item: DraftItem;
  dragging: boolean;
  mark: string;
  grip: (hold: (on: boolean) => void) => ReactNode;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDragOver: (e: DragEvent<HTMLElement>) => void;
  children: ReactNode;
}) {
  const [held, setHeld] = useState(false);
  return (
    <li
      data-doc={item.doc_id}
      data-title={item.title}
      draggable={held}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", item.title);
        onDragStart();
      }}
      onDragEnd={() => {
        setHeld(false);
        onDragEnd();
      }}
      onDragOver={onDragOver}
      // In a narrow card the title takes the first line whole and the
      // controls follow under it, in the same order.
      className={`group relative flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-slate-100 py-2.5 pr-4 pl-2 @xl:flex-nowrap ${mark} ${dragging ? "opacity-50" : ""}`.trim()}
    >
      {grip(setHeld)}
      {children}
    </li>
  );
}

/** The grip of the house: held it drags, clicked it is the menu of the same moves. */
function Grip({
  name,
  act,
  section,
  disabled,
  onHold,
  children,
}: {
  name: string;
  act?: string;
  /** The section's key, for a section's grip. */
  section?: string;
  disabled: boolean;
  onHold: (on: boolean) => void;
  children: (act: (fn: () => void) => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <span className="relative shrink-0 print:hidden">
      <button
        ref={ref}
        type="button"
        data-act={act}
        data-section-grip={section}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Move ${name}`}
        data-tt={open ? undefined : "Drag, or click for the menu"}
        disabled={disabled}
        onPointerDown={(e) => onHold(e.pointerType !== "touch")}
        onPointerUp={() => onHold(false)}
        onClick={() => setOpen((o) => !o)}
        className={`${iconButtonClass("quiet", "sm")} -mr-2 cursor-grab text-slate-400 group-hover:text-slate-500 focus-visible:text-slate-500 active:cursor-grabbing`}
      >
        <GripVertical aria-hidden />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} triggerRef={ref} role="menu" label={`Move ${name}`} width="w-52">
        {children((fn) => {
          setOpen(false);
          ref.current?.focus();
          fn();
        })}
      </Popover>
    </span>
  );
}

function SectionHeader({
  number,
  count,
  section,
  disabled,
  ticked,
  into,
  onAddHere,
  onRename,
  onRemove,
  onMove,
  onDragStart,
  onDragEnd,
  onDragOver,
}: {
  number: number;
  /** How many sections there are: the last one can't be removed, and one alone can't move. */
  count: number;
  section: DraftSection;
  disabled: boolean;
  ticked: number;
  /** A dragged document would land first in this section. */
  into: boolean;
  onAddHere: () => void;
  onRename: () => void;
  onRemove: () => void;
  onMove: (by: -1 | 1) => void;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDragOver: (e: DragEvent<HTMLElement>) => void;
}) {
  const [held, setHeld] = useState(false);
  return (
    <div
      draggable={held}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", section.title);
        onDragStart();
      }}
      onDragEnd={() => {
        setHeld(false);
        onDragEnd();
      }}
      onDragOver={onDragOver}
      className={`group relative flex items-center gap-2 pt-3 pr-4 pb-1.5 ${count > 1 ? "pl-2" : "pl-4"} ${into ? AFTER : ""}`.trim()}
    >
      {count > 1 && (
        <Grip name={`section ${section.title}`} section={section.key} disabled={disabled} onHold={setHeld}>
          {(act) => (
            <>
              <MenuItem icon={<ArrowUp />} disabled={number === 1} onClick={() => act(() => onMove(-1))}>
                Move section up
              </MenuItem>
              <MenuItem icon={<ArrowDown />} disabled={number === count} onClick={() => act(() => onMove(1))}>
                Move section down
              </MenuItem>
            </>
          )}
        </Grip>
      )}
      <h4 id={`hb-sec-${section.key}`} className={`${EYEBROW_TEXT} min-w-0 flex-1 truncate @lg:flex-none`}>
        {number} · {section.title}
      </h4>
      <span className="hidden h-px flex-1 bg-slate-100 @lg:block" aria-hidden />
      <Button size="sm" variant="ghost" icon={<Plus />} disabled={disabled} onClick={onAddHere}>
        {ticked > 0 ? `Add ${ticked} here` : "Add here"}
        <span className="sr-only">, in {section.title}</span>
      </Button>
      {/* In a narrow card the words give way to the pencil; the name stays for readers.
          Icon-only there, so it carries the tooltip there and only there. */}
      <Button size="sm" variant="ghost" icon={<Pencil />} disabled={disabled} onClick={onRename} data-tt="Rename section" className="@2xl:after:hidden!">
        <span className="@max-2xl:sr-only">Rename section</span>
        <span className="sr-only"> {section.title}</span>
      </Button>
      {count > 1 && (
        <button
          type="button"
          // Short, as on the rows: it sits at the card's right edge.
          data-tt="Remove"
          aria-label={`Remove section ${section.title}`}
          disabled={disabled}
          onClick={onRemove}
          className={iconButtonClass("quiet", "sm", "hover-danger")}
        >
          <X aria-hidden />
        </button>
      )}
    </div>
  );
}
