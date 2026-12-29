"use client";

// The Calendar page's views (1.20.6, STYLEGUIDE §Helpdesk: the event
// calendar): the day and week time grids, the month grid, and the list that
// stands in for all three on a narrow screen. Every item is a link to its
// ticket, in reading order (day by day, then by time), so the whole calendar
// is reachable with Tab; a day's heading opens that day.
//
// An event is drawn with its setup block (hatched) above it. A due time or a
// recurring ticket (the optional layers) is an outline, never a filled
// block. Colour follows the team or the status, and each item also says
// which in words.
//
// 1.29.8: a click on a day's free space adds an event there, and an event
// drags to another day (in the day and week grids to another time too). Both
// have a control that needs neither: "Add an event on …" in the day's
// heading, and Change beside the event, which opens its dialog.

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Check, Clock, MapPin, Pencil, Plus, Repeat, TriangleAlert } from "lucide-react";
import { SectionEmpty } from "@/components/form";
import { addDays, dayLabel, dayOf, daysBetween, parseDay, timeLabel, wallMinutes, weekdayShort, type HdCalendarColour, type HdCalendarView } from "@/lib/helpdesk/desk-calendar-shared";
import { iconButtonClass } from "@/components/Button";
import { canMove, dayBlocks, dayItems, movedTimes, type CalSpot, itemStartLabel, itemSummary, itemTime, itemTone, layerShort, type CalItem, type GridBlock } from "./calendar-model";
import styles from "./Calendar.module.css";

export interface ViewProps {
  days: string[];
  items: CalItem[];
  tz: string;
  h12: boolean;
  today: string;
  colour: HdCalendarColour;
  slots: Map<number, number>;
  /** Open one day in the Day view. */
  onOpenDay: (day: string) => void;
  /** Add an event here. */
  onAdd: (spot: CalSpot) => void;
  /** An event was dropped `days` along and `minutes` down. */
  onMove: (i: CalItem, days: number, minutes: number) => void;
  /** Open the event's dialog. */
  onChange: (i: CalItem) => void;
}

/** The event being dragged: the day it was taken hold of on, and the minute under the pointer (0 where only days count). */
interface Held {
  item: CalItem;
  day: string;
  at: number;
}
type Hold = (i: CalItem, day: string, e: React.DragEvent) => void;

/** The minute of the day under the pointer, in a day's column of the time grid; 0 anywhere else. */
function minuteAt(e: { clientY: number; currentTarget: EventTarget }): number {
  const col = (e.currentTarget as HTMLElement).closest<HTMLElement>("[data-minutes]");
  if (!col) return 0;
  const r = col.getBoundingClientRect();
  return Math.min(1439, Math.max(0, ((e.clientY - r.top) / r.height) * 1440));
}

/** A day's free space was clicked, not something on it. */
const onFree = (e: React.MouseEvent) => !(e.target as Element).closest("a, button, [data-cal-item]");

function useDrag(p: ViewProps) {
  const held = useRef<Held | null>(null);
  const hold: Hold = (item, day, e) => {
    held.current = { item, day, at: minuteAt(e) };
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", item.number ? `#${item.number} ${item.title}` : item.title);
  };
  /** How far the held event has come at this place; null when nothing is held. */
  const by = (day: string, e: React.DragEvent) => {
    const h = held.current;
    return h && { item: h.item, days: daysBetween(h.day, day), minutes: minuteAt(e) - h.at };
  };
  const drop = (day: string, e: React.DragEvent) => {
    const m = by(day, e);
    held.current = null;
    if (!m) return;
    e.preventDefault();
    p.onMove(m.item, m.days, m.minutes);
  };
  return { hold, by, drop, end: () => (held.current = null) };
}

const REVEAL = "opacity-0 transition-opacity focus-visible:opacity-100 pointer-coarse:opacity-100 print:hidden motion-reduce:transition-none";

function ChangeButton({ i, p, className }: { i: CalItem; p: ViewProps; className: string }) {
  return (
    <button type="button" onClick={() => p.onChange(i)} aria-label={`Change the event on #${i.number}`} data-tt="Change" className={`grid h-5 w-5 place-items-center rounded bg-surface text-slate-600 shadow-xs ring-1 ring-slate-200 hover:text-slate-900 ${REVEAL} group-hover/item:opacity-100 ${className}`}>
      <Pencil className="h-3 w-3" aria-hidden />
    </button>
  );
}

/** `list`: the row's own size, as in a list; else the small one of a grid's day. */
function AddButton({ day, p, list = false, className = "" }: { day: string; p: ViewProps; list?: boolean; className?: string }) {
  return (
    <button type="button" onClick={() => p.onAdd({ day, minutes: null })} aria-label={`Add an event on ${dayLabel(day, { long: true })}`} data-tt="Add an event" className={list ? iconButtonClass("quiet", "sm", "print:hidden") : `grid h-6 w-6 place-items-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-700 print:hidden [&>svg]:h-3.5 [&>svg]:w-3.5 ${className}`}>
      <Plus aria-hidden />
    </button>
  );
}

const ev = (color: string) => ({ "--ev": color }) as React.CSSProperties;

function Marks({ i }: { i: CalItem }) {
  if (i.kind === "due") return <Clock className={`h-3 w-3 shrink-0 ${i.overdue ? "text-red-600" : "text-slate-500"}`} aria-hidden />;
  if (i.kind === "recurring") return <Repeat className="h-3 w-3 shrink-0 text-slate-500" aria-hidden />;
  return (
    <>
      {i.conflicts.length > 0 && !i.cancelled && <TriangleAlert className="h-3 w-3 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden />}
      {i.setupComplete && !i.cancelled && <Check className="h-3 w-3 shrink-0 text-emerald-700 dark:text-emerald-300" aria-hidden />}
    </>
  );
}

/** What the visible words leave out, for a screen reader. */
function Hidden({ i }: { i: CalItem }) {
  if (i.kind !== "event") return <span className="sr-only">{i.overdue ? ", overdue" : ""}</span>;
  return (
    <span className="sr-only">
      , {i.statusLabel}
      {i.cancelled ? ", canceled" : i.setupComplete ? ", setup complete" : ", setup not complete"}
      {i.conflicts.length > 0 && !i.cancelled ? ", double-booked" : ""}
    </span>
  );
}

/** One line: the month's cells and the whole-day strip. */
function ItemRow({ i, day, p, hold, end }: { i: CalItem; day: string; p: ViewProps; hold: Hold; end: () => void }) {
  const tone = itemTone(i, p.colour, p.slots);
  const cls = `${styles.row} ${i.kind !== "event" ? styles.rowLayer : ""} ${i.cancelled ? styles.cancelled : ""}`;
  const inner = (
    <>
      <span className={styles.tag}>{tone.tag}</span>
      <Marks i={i} />
      <span className="shrink-0 tabular-nums">{itemStartLabel(i, day, p.tz, p.h12)}</span>
      <span className={`min-w-0 truncate ${styles.title}`}>
        {i.kind !== "event" && <span className="font-semibold">{layerShort(i)} </span>}
        {i.number ? `#${i.number} ` : ""}
        {i.title}
      </span>
      <Hidden i={i} />
    </>
  );
  const tip = itemSummary(i, day, p.tz, p.h12);
  if (i.href && canMove(i)) {
    return (
      <span className="group/item relative flex min-w-0">
        <Link href={i.href} className={`${cls} flex-1`} style={ev(tone.color)} data-tt={tip} data-tt-wrap data-cal-item={i.key} draggable onDragStart={(e) => hold(i, day, e)} onDragEnd={end}>
          {inner}
        </Link>
        <ChangeButton i={i} p={p} className="absolute inset-y-0 right-0 my-auto" />
      </span>
    );
  }
  return i.href ? (
    <Link href={i.href} className={cls} style={ev(tone.color)} data-tt={tip} data-tt-wrap data-cal-item={i.key}>
      {inner}
    </Link>
  ) : (
    <span className={cls} style={ev(tone.color)} tabIndex={0} data-tt={tip} data-tt-wrap data-cal-item={i.key}>
      {inner}
    </span>
  );
}

// --- Day and week: the time grid ------------------------------------------------------

function Block({ b, day, p, wide, hold, end }: { b: GridBlock; day: string; p: ViewProps; wide: boolean; hold: Hold; end: () => void }) {
  const i = b.item;
  const tone = itemTone(i, p.colour, p.slots);
  const top = (b.top / 1440) * 100;
  const height = ((b.bottom - b.top) / 1440) * 100;
  const width = 100 / b.cols;
  const style: React.CSSProperties = { ...ev(tone.color), top: `${top}%`, height: `${height}%`, left: `calc(${b.col * width}% + 1px)`, width: `calc(${width}% - 3px)` };
  const setupShare = i.kind === "event" && b.eventTop > b.top ? ((b.eventTop - b.top) / (b.bottom - b.top)) * 100 : 0;
  const tip = itemSummary(i, day, p.tz, p.h12);
  const cls = `${styles.block} ${i.kind !== "event" ? styles.layer : ""} ${i.cancelled ? styles.cancelled : ""}`;
  // A short block (a layer item, a half-hour event) is one line: its time, then its words.
  const compact = i.kind !== "event" || b.bottom - b.eventTop < 45;
  const inner = (
    <>
      {setupShare > 0 && (
        <span className={styles.setup} style={{ height: `${setupShare}%` }}>
          Setup<span className="sr-only"> from {timeLabel(i.ready, p.tz, p.h12)}. </span>
        </span>
      )}
      {compact ? (
        <span className={`${styles.body} flex items-center gap-1 text-2xs leading-tight`}>
          <Marks i={i} />
          <span className="shrink-0 font-semibold tabular-nums text-slate-700">
            {i.kind === "event" ? timeLabel(i.start, p.tz, p.h12) : `${layerShort(i)} ${timeLabel(i.start, p.tz, p.h12)}`}
          </span>
          <span className={`min-w-0 truncate font-semibold ${styles.title}`}>
            {i.number ? `#${i.number} ` : ""}
            {i.title}
          </span>
          <span className="sr-only">
            {i.kind === "event" ? `, until ${timeLabel(i.end, p.tz, p.h12)}${i.place ? `, ${i.place}` : ""}` : i.kind === "recurring" ? ", a recurring ticket" : ""}, {tone.label}
          </span>
          <Hidden i={i} />
        </span>
      ) : (
        <span className={styles.body}>
          <span className="flex items-center gap-1 text-2xs font-semibold tabular-nums text-slate-700">
            <Marks i={i} />
            <span className="truncate">{itemTime(i, day, p.tz, p.h12)}</span>
          </span>
          <span className={`block text-xs font-semibold leading-tight ${wide ? "" : "break-words"} ${styles.title}`}>
            {i.number ? `#${i.number} ` : ""}
            {i.title}
          </span>
          {i.place && (
            <span className="mt-0.5 flex items-start gap-0.5 text-2xs leading-tight text-slate-700">
              <MapPin className="mt-px h-2.5 w-2.5 shrink-0" aria-hidden />
              <span className="min-w-0 break-words">{i.place}</span>
            </span>
          )}
          <span className="mt-0.5 block truncate text-2xs leading-tight text-slate-600">
            {tone.label}
            {wide && i.assignee ? ` · ${i.assignee}` : ""}
          </span>
          <Hidden i={i} />
        </span>
      )}
    </>
  );
  if (i.href && canMove(i)) {
    return (
      <div className="group/item">
        <Link href={i.href} className={cls} style={style} data-tt={tip} data-tt-wrap data-cal-item={i.key} draggable onDragStart={(e) => hold(i, day, e)} onDragEnd={end}>
          {inner}
        </Link>
        <span className="pointer-events-none absolute z-[5] flex justify-end p-0.5" style={{ top: style.top, left: style.left, width: style.width }}>
          <ChangeButton i={i} p={p} className="pointer-events-auto" />
        </span>
      </div>
    );
  }
  return i.href ? (
    <Link href={i.href} className={cls} style={style} data-tt={tip} data-tt-wrap data-cal-item={i.key}>
      {inner}
    </Link>
  ) : (
    <span className={cls} style={style} tabIndex={0} data-tt={tip} data-tt-wrap data-cal-item={i.key}>
      {inner}
    </span>
  );
}

export function TimeGrid(p: ViewProps) {
  const { days, items, tz, h12, today } = p;
  const wide = days.length === 1;
  const drag = useDrag(p);
  // Where the held event would start, as a line with its time.
  const [aim, setAim] = useState<{ day: string; top: number; label: string } | null>(null);
  function over(day: string, e: React.DragEvent) {
    const m = drag.by(day, e);
    if (!m || m.item.allDay) return;
    e.preventDefault();
    const t = movedTimes(m.item, m.days, m.minutes, tz);
    const start = t && !t.all_day ? Date.parse(t.starts_at) : m.item.start;
    const next = { day: dayOf(start, tz), top: wallMinutes(start, tz), label: timeLabel(start, tz, h12) };
    setAim((a) => (a && a.day === next.day && a.top === next.top ? a : next));
  }
  const release = () => {
    drag.end();
    setAim(null);
  };
  const scroller = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  const perDay = useMemo(() => days.map((d) => ({ day: d, blocks: dayBlocks(items, d, tz), allDay: items.filter((i) => i.kind === "event" && i.allDay && i.startDate! <= d && i.endDate! >= d) })), [days, items, tz]);
  const first = Math.min(8 * 60, ...perDay.flatMap((d) => d.blocks.map((b) => b.top)));
  const key = days.join(",");
  // Open on the working day (or just above the first thing on it), not on midnight.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = Math.max(0, (el.scrollHeight * (first - 30)) / 1440);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const anyAllDay = perDay.some((d) => d.allDay.length > 0);
  const cols = `3.25rem repeat(${days.length}, minmax(0, 1fr))`;
  const hours = Array.from({ length: 24 }, (_, h) => h);
  const hourText = (h: number) => (h12 ? `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? "AM" : "PM"}` : `${String(h).padStart(2, "0")}:00`);

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-xs" data-testid="calendar-grid">
      <div className="grid border-b border-slate-200" style={{ gridTemplateColumns: cols }}>
        <div />
        {days.map((d) => {
          const dd = parseDay(d)!;
          const isToday = d === today;
          return (
            <div key={d} className="group/day relative min-w-0 border-l border-slate-200 px-1 py-1.5 text-center">
              <AddButton day={d} p={p} className="absolute right-0 top-0.5" />
              {wide ? (
                <p className={`text-sm font-semibold ${isToday ? "text-compass-700" : "text-slate-800"}`}>
                  {dayLabel(d, { long: true })}
                  {isToday && <span className="sr-only"> (today)</span>}
                </p>
              ) : (
                <button type="button" onClick={() => p.onOpenDay(d)} aria-label={`Open ${dayLabel(d, { long: true })}${isToday ? " (today)" : ""}`} className="rounded-md px-1.5 py-0.5 hover:bg-slate-100">
                  <span className="block text-2xs font-semibold uppercase tracking-wider text-slate-500">{weekdayShort(d)}</span>
                  <span className={`mx-auto mt-0.5 grid h-7 w-7 place-items-center rounded-full text-sm font-semibold ${isToday ? "bg-compass-600 text-white" : "text-slate-800"}`}>{dd.d}</span>
                </button>
              )}
            </div>
          );
        })}
      </div>
      {/* Its strip is there for a whole-day event only; one drags along it from day to day. */}
      {anyAllDay && (
        <div className="grid border-b border-slate-200" style={{ gridTemplateColumns: cols }}>
          <div className="px-1 py-1 text-right text-2xs text-slate-500">All day</div>
          {perDay.map((d) => (
            <div
              key={d.day}
              className="flex min-w-0 flex-col gap-0.5 border-l border-slate-200 p-0.5"
              onDragOver={(e) => drag.by(d.day, e)?.item.allDay && e.preventDefault()}
              onDrop={(e) => drag.by(d.day, e)?.item.allDay && drag.drop(d.day, e)}
            >
              {d.allDay.map((i) => (
                <ItemRow key={i.key} i={i} day={d.day} p={p} hold={drag.hold} end={release} />
              ))}
            </div>
          ))}
        </div>
      )}
      <div ref={scroller} className="max-h-[calc(100dvh-19rem)] min-h-80 overflow-y-auto" tabIndex={0} role="group" aria-label="Hours of the day">
        <div className="grid" style={{ gridTemplateColumns: cols }}>
          <div className={styles.hours} aria-hidden>
            {hours.map((h) =>
              h === 0 ? null : (
                <span key={h} className={styles.hourLabel} style={{ top: `${(h / 24) * 100}%` }}>
                  {hourText(h)}
                </span>
              )
            )}
          </div>
          {perDay.map((d) => (
            <div
              key={d.day}
              className={`${styles.dayCol} ${d.day === today ? styles.today : ""}`}
              data-day={d.day}
              data-minutes=""
              // The half hour clicked. The keyboard's way is the day's own "Add an event".
              onClick={(e) => onFree(e) && p.onAdd({ day: d.day, minutes: Math.floor(minuteAt(e) / 30) * 30 })}
              onDragOver={(e) => over(d.day, e)}
              onDrop={(e) => {
                if (drag.by(d.day, e)?.item.allDay) return;
                drag.drop(d.day, e);
                setAim(null);
              }}
            >
              {aim?.day === d.day && (
                <span className={styles.aim} style={{ top: `${(aim.top / 1440) * 100}%` }} aria-hidden>
                  <span className={styles.aimLabel}>{aim.label}</span>
                </span>
              )}
              {now !== null && dayOf(now, tz) === d.day && <span className={styles.nowLine} style={{ top: `${(wallMinutes(now, tz) / 1440) * 100}%` }} aria-hidden />}
              {d.blocks.map((b) => (
                <Block key={b.item.key} b={b} day={d.day} p={p} wide={wide} hold={drag.hold} end={release} />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// --- Month -------------------------------------------------------------------------

const MONTH_ROWS = 3;

export function MonthGrid(p: ViewProps & { month: number }) {
  const { days, items, tz, today } = p;
  const drag = useDrag(p);
  const weeks: string[][] = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-xs" data-testid="calendar-grid">
      <div className="grid grid-cols-7 border-b border-slate-200">
        {days.slice(0, 7).map((d) => (
          <div key={d} className="px-2 py-1.5 text-2xs font-semibold uppercase tracking-wider text-slate-500">
            {weekdayShort(d)}
          </div>
        ))}
      </div>
      {weeks.map((w) => (
        <div key={w[0]} className="grid grid-cols-7 border-b border-slate-200 last:border-b-0">
          {w.map((d, di) => {
            const dd = parseDay(d)!;
            const list = dayItems(items, d, tz);
            const out = dd.m !== p.month;
            const isToday = d === today;
            return (
              <div
                key={d}
                className={`group/day min-h-28 min-w-0 p-1 hover:bg-slate-50 ${di > 0 ? "border-l border-slate-200" : ""} ${out ? "bg-canvas" : ""}`}
                data-day={d}
                // The keyboard's way is the day's own "Add an event".
                onClick={(e) => onFree(e) && p.onAdd({ day: d, minutes: null })}
                onDragOver={(e) => drag.by(d, e) && e.preventDefault()}
                onDrop={(e) => drag.drop(d, e)}
              >
                <AddButton day={d} p={p} className={`float-right -mr-0.5 -mt-0.5 ${REVEAL} group-hover/day:opacity-100`} />
                <button
                  type="button"
                  onClick={() => p.onOpenDay(d)}
                  aria-label={`Open ${dayLabel(d, { long: true })}${isToday ? " (today)" : ""}, ${list.length} ${list.length === 1 ? "item" : "items"}`}
                  className={`grid h-6 min-w-6 place-items-center rounded-full px-1 text-xs font-semibold hover:bg-slate-100 ${isToday ? "bg-compass-600 text-white hover:bg-compass-600" : out ? "text-slate-500" : "text-slate-800"}`}
                >
                  {dd.d}
                </button>
                <div className="mt-0.5 flex flex-col gap-0.5">
                  {list.slice(0, MONTH_ROWS).map((i) => (
                    <ItemRow key={i.key} i={i} day={d} p={p} hold={drag.hold} end={drag.end} />
                  ))}
                  {list.length > MONTH_ROWS && (
                    <button type="button" onClick={() => p.onOpenDay(d)} className="rounded px-1 text-left text-2xs font-medium text-slate-600 hover:bg-slate-100">
                      {list.length - MONTH_ROWS} more<span className="sr-only"> on {dayLabel(d, { long: true })}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

// --- The list (narrow screens) ----------------------------------------------------------

export function AgendaList(p: ViewProps & { view: HdCalendarView; month?: number }) {
  const { days, items, tz, h12, today } = p;
  const shown = days.filter((d) => (p.view === "month" && p.month ? parseDay(d)!.m === p.month : true));
  const groups = shown.map((d) => ({ day: d, list: dayItems(items, d, tz) })).filter((g) => p.view === "day" || g.list.length > 0);
  return (
    <div className="flex flex-col gap-3" data-testid="calendar-list">
      {groups.map((g) => (
        <section key={g.day} aria-labelledby={`cal-day-${g.day}`} className="overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-xs">
          <div className="flex items-center gap-2 border-b border-slate-100 py-1 pl-3 pr-1.5">
            <h3 id={`cal-day-${g.day}`} className={`min-w-0 flex-1 text-sm font-semibold ${g.day === today ? "text-compass-700" : "text-slate-800"}`}>
              {dayLabel(g.day, { long: true })}
              {g.day === today && <span className="font-normal text-slate-500"> · Today</span>}
            </h3>
            <AddButton day={g.day} p={p} list />
          </div>
          {g.list.length === 0 ? (
            <SectionEmpty className="px-3 py-4">Nothing is on the calendar this day.</SectionEmpty>
          ) : (
            <ul className="divide-y divide-slate-100">
              {g.list.map((i) => {
                const tone = itemTone(i, p.colour, p.slots);
                const body = (
                  <>
                    <span className={`${styles.swatch} mt-1 ${i.kind !== "event" ? styles.swatchLayer : ""}`} style={ev(tone.color)} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-1.5 text-xs tabular-nums text-slate-600">
                        <Marks i={i} />
                        {i.kind === "event" ? itemTime(i, g.day, tz, h12) : `${i.layerLabel} ${timeLabel(i.start, tz, h12)}`}
                        {i.kind === "event" && !i.cancelled && i.ready < i.start && <span>· setup from {timeLabel(i.ready, tz, h12)}</span>}
                      </span>
                      <span className={`block text-sm font-semibold text-slate-900 ${i.cancelled ? "line-through" : ""}`}>
                        {i.number ? `#${i.number} ` : ""}
                        {i.title}
                      </span>
                      <span className="block text-xs text-slate-600">{[i.place, tone.label, i.kind === "event" ? (i.cancelled ? "Canceled" : i.setupComplete ? "Setup complete" : "Setup not complete") : "", i.conflicts.length && !i.cancelled ? "Double-booked" : ""].filter(Boolean).join(" · ")}</span>
                    </span>
                  </>
                );
                return (
                  <li key={i.key} className="flex items-start">
                    {i.href ? (
                      <Link href={i.href} className="flex min-w-0 flex-1 items-start gap-2 px-3 py-2 hover:bg-slate-50" data-cal-item={i.key}>
                        {body}
                      </Link>
                    ) : (
                      <div className="flex min-w-0 flex-1 items-start gap-2 px-3 py-2" data-cal-item={i.key}>
                        {body}
                      </div>
                    )}
                    {canMove(i) && (
                      <button type="button" onClick={() => p.onChange(i)} aria-label={`Change the event on #${i.number}`} data-tt="Change" className={iconButtonClass("quiet", "sm", "m-1.5 print:hidden")}>
                        <Pencil aria-hidden />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}

/** The day after the last one shown, for "does anything fall in this view". */
export const afterLast = (days: string[]) => addDays(days[days.length - 1], 1);
