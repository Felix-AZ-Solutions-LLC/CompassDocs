"use client";

// One line of the workflow outline (1.42.0, STYLEGUIDE §The workflow
// outline): grip, number, the step's name edited in place, its marks, who
// does it, when it is due, its settings and its menu. On a narrow pane the
// name takes the first row and who and when the second.
//
// Keys in a name: Enter adds the next step (at the very start, one above;
// on an empty line it ends the group it is in, then the list), Backspace on
// an empty line takes it away, Up and Down go to the line above and below,
// Alt+Up and Alt+Down move the step, Tab goes on to who and when. Ctrl+Enter
// anywhere on the line adds the next step, so a whole workflow can be typed.

import { useId, type ClipboardEvent, type KeyboardEvent, type ReactNode } from "react";
import { ArrowDownToLine, ArrowUpToLine, ChevronDown, CopyPlus, Inbox, ListEnd, SlidersHorizontal, Split, Ticket, Trash2, Unlink } from "lucide-react";
import { iconButtonClass } from "@/components/Button";
import { MoreMenu } from "@/components/MoreMenu";
import { useBuilder } from "./builder-context";
import { KIND_LABEL } from "./model";
import { LineMarks, TicketMark } from "./LineMarks";
import { OUTLINE_MAX, addLines, duplicateLines, joinAbove, leaveGroup, setWho, splitAbove, stageFrom, withAbove, type Line, type Problem } from "./outline";
import { StepSettings } from "./StepSettings";
import { WhenCell } from "./WhenCell";
import { WhoCell } from "./WhoCell";

export const LAND = "before:pointer-events-none before:absolute before:inset-x-2 before:-top-px before:z-10 before:h-0.5 before:rounded-full before:bg-compass-600 before:content-['']";

/** A name that grows with its text: a copy of the words sets the height, the box lies over it. */
export function NameBox({
  value,
  label,
  placeholder,
  strong = false,
  bad,
  dataKey,
  onChange,
  onKeyDown,
  onPaste,
}: {
  value: string;
  label: string;
  placeholder?: string;
  strong?: boolean;
  /** The id of what is wrong with it. */
  bad?: string;
  dataKey: string;
  onChange: (v: string) => void;
  onKeyDown?: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
  onPaste?: (e: ClipboardEvent<HTMLTextAreaElement>) => void;
}) {
  // 16px on a phone, so the page doesn't zoom into it (§Forms).
  const text = `col-start-1 row-start-1 min-w-0 whitespace-pre-wrap px-2 py-1.5 text-base leading-6 [overflow-wrap:anywhere] sm:text-sm sm:leading-6 ${strong ? "font-semibold text-slate-900" : "font-medium text-slate-900"}`;
  return (
    <span
      className={`grid min-w-0 flex-1 rounded-md transition hover:bg-slate-100/70 has-[:focus-visible]:bg-surface has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-compass-600 dark:has-[:focus-visible]:outline-compass-300 ${bad ? "ring-1 ring-red-300" : ""}`}
    >
      <span className={`invisible ${text}`} aria-hidden>
        {value || placeholder || " "}
      </span>
      <textarea
        rows={1}
        data-name={dataKey}
        aria-label={label}
        aria-invalid={bad ? true : undefined}
        aria-describedby={bad}
        placeholder={placeholder}
        maxLength={OUTLINE_MAX.title}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\n/g, " "))}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        className={`frame-input resize-none overflow-hidden bg-transparent placeholder:font-normal placeholder:text-slate-400 ${text}`}
      />
    </span>
  );
}

/** Go to the same place on the line above or below. */
export function step(from: HTMLElement, dir: -1 | 1): boolean {
  const list = from.closest("[data-outline]");
  const kind = from.dataset.cell;
  const all = Array.from(list?.querySelectorAll<HTMLElement>(kind ? `[data-cell="${kind}"]` : "[data-name]") ?? []);
  const to = all[all.indexOf(from) + dir];
  if (!to) return false;
  to.focus();
  if (to instanceof HTMLTextAreaElement) to.setSelectionRange(to.value.length, to.value.length);
  return true;
}

export function OutlineLine({
  line,
  n,
  grip,
  landing,
  moving,
  selected,
  picking,
  onSelect,
  open,
  onOpen,
  problems,
  onPasteList,
  onRemove,
  onMove,
}: {
  line: Line;
  /** Its number in the whole workflow. */
  n: number;
  grip: ReactNode;
  /** Something dragged would land above it. */
  landing: boolean;
  moving: boolean;
  selected: boolean;
  /** Steps are being selected: the boxes show without pointing at them. */
  picking: boolean;
  onSelect: (on: boolean, range: boolean) => void;
  open: boolean;
  onOpen: (open: boolean) => void;
  problems: Problem[];
  /** A list pasted into the name: steps, where the line is. */
  onPasteList: (text: string, key: string) => void;
  onRemove: (keys: string[]) => void;
  onMove: (key: string, dir: -1 | 1) => void;
}) {
  const b = useBuilder();
  const id = useId();
  const s = line.step;
  const title = s.title ?? "";
  const name = title.trim() || `step ${n}`;
  const joined = withAbove(b.outline, s.key);
  const i = b.outline.lines.indexOf(line);
  const above = b.outline.lines[i - 1];
  const finish = s.kind === "finish";
  const at = (where: Problem["at"]) => (problems.some((p) => p.at === where) ? `${id}-bad` : undefined);

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    const el = e.currentTarget;
    const start = el.selectionStart === 0 && el.selectionEnd === 0;
    if (e.key === "Enter" && !e.nativeEvent.isComposing && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      // "Order the laptop | Ivy Chen | 7 days before" in one go.
      if (/\s\|\s/.test(title) && s.kind === "task") return onPasteList(title, s.key);
      if (!title.trim()) {
        if (line.group) b.run(leaveGroup(b.def, s.key), { focus: s.key, said: "Starts on its own." });
        return;
      }
      const r = addLines(b.def, start && title ? { before: s.key } : { after: s.key }, [{}]);
      b.run(r, { focus: r.ok ? r.keys[0] : undefined });
    } else if (e.key === "Backspace" && start && !title && !finish) {
      e.preventDefault();
      const to = above?.step.key ?? b.outline.lines[i + 1]?.step.key;
      onRemove([s.key]);
      if (to) b.focus(to);
    } else if ((e.key === "ArrowUp" || e.key === "ArrowDown") && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
      const dir = e.key === "ArrowUp" ? -1 : 1;
      if (e.altKey) {
        e.preventDefault();
        onMove(s.key, dir);
        return;
      }
      // Inside a name of more than one row the arrows stay in it until its edge.
      const tall = el.clientHeight > 44;
      if (tall && (dir < 0 ? el.selectionStart > 0 : el.selectionEnd < el.value.length)) return;
      if (step(el, dir)) e.preventDefault();
    }
  }

  /** On who and when: up and down the column, and on to the next step. */
  function onRowKey(e: KeyboardEvent<HTMLElement>) {
    if (b.readOnly || e.defaultPrevented || !(e.target instanceof HTMLElement) || e.target.closest('[role="dialog"], [role="menu"], [role="region"]')) return;
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      const r = addLines(b.def, { after: s.key }, [{}]);
      b.run(r, { focus: r.ok ? r.keys[0] : undefined });
    } else if (e.target.dataset.cell && (e.key === "ArrowUp" || e.key === "ArrowDown") && !e.altKey && e.target.getAttribute("aria-expanded") !== "true") {
      if (step(e.target, e.key === "ArrowUp" ? -1 : 1)) e.preventDefault();
    }
  }

  return (
    <li
      onKeyDown={onRowKey}
      data-line={s.key}
      data-last={finish ? "" : undefined}
      className={`group/line relative border-t border-slate-100 ${landing ? LAND : ""} ${moving ? "opacity-50" : ""} ${selected ? "bg-compass-50/60" : open ? "bg-slate-50/60" : ""}`}
    >
      <div className="flex items-start gap-x-1 px-2 py-1 @2xl:gap-x-2">
        {!b.readOnly && <span className="mt-1 flex w-7 shrink-0 justify-center">{!finish && grip}</span>}
        {/* The number; pointing at the line, or selecting, turns it into its box. */}
        <label className="relative mt-1 grid h-7 w-7 shrink-0 cursor-pointer place-items-center text-sm tabular-nums text-slate-500">
          {!b.readOnly && !finish && (
            <input
              type="checkbox"
              checked={selected}
              aria-label={`Select ${name}`}
              onChange={() => {}}
              onClick={(e) => onSelect(!selected, e.shiftKey)}
              className={`peer absolute inset-0 m-auto h-4 w-4 ${picking ? "" : "opacity-0 focus-visible:opacity-100 pointer-fine:group-hover/line:opacity-100 pointer-coarse:pointer-events-none"}`}
            />
          )}
          <span className={b.readOnly || finish ? "" : picking ? "invisible" : "peer-focus-visible:invisible pointer-fine:group-hover/line:invisible"}>
            <span className="sr-only">Step </span>
            {n}
          </span>
        </label>
        <div className="grid min-w-0 flex-1 gap-x-2 @2xl:grid-cols-[minmax(0,1fr)_13rem_11rem]">
          <div className={`min-w-0 ${line.group ? "border-l-2 border-compass-300 pl-1.5 dark:border-compass-500/40" : ""}`}>
            {line.group && <span className="sr-only">{joined ? "At the same time as the step above." : "The first of those that start at the same time."}</span>}
            <div className="flex min-w-0 items-start gap-1">
              <div className="min-w-0 flex-1">
                {b.readOnly ? (
                  <p className="px-2 py-1.5 text-sm font-medium leading-6 text-slate-900 [overflow-wrap:anywhere]">{title}</p>
                ) : (
                  <NameBox
                    value={title}
                    label={`Name of step ${n}`}
                    placeholder={finish ? KIND_LABEL.finish : "Name this step"}
                    bad={at("title")}
                    dataKey={s.key}
                    onChange={(v) => b.edit([s.key], (x) => ({ ...x, title: v }), `${s.key}:title`)}
                    onKeyDown={onKeyDown}
                    onPaste={(e) => {
                      const t = e.clipboardData.getData("text/plain");
                      // One line goes into the name; a list becomes steps.
                      if (!/\r?\n/.test(t.trim())) return;
                      e.preventDefault();
                      onPasteList(t, s.key);
                    }}
                  />
                )}
              </div>
              <TicketMark line={line} onOpen={() => onOpen(!open)} />
            </div>
            <div className="pl-2">
              <LineMarks line={line} name={name} onOpen={() => onOpen(!open)} />
            </div>
          </div>
          {/* Who and when share the second row of a narrow pane. */}
          <div className={`flex min-w-0 items-center gap-1 pb-1 @2xl:contents ${finish || s.kind === "notify" ? "@max-2xl:[&>*]:flex-1" : "@max-2xl:[&>*]:flex-1 @max-2xl:[&>*]:basis-0"}`}>
            <div className="min-w-0 @2xl:pt-0.5">
              <WhoCell
                step={s}
                name={name}
                bad={at("who")}
                onDone={(w) => b.edit([s.key], (x) => setWho(x, w, (k) => { const from = b.outline.lines.find((l) => l.step.key === k)?.step; return from?.kind === "task" ? from.team_id : null; }))}
              />
            </div>
            <div className="min-w-0 @2xl:pt-0.5">
              <WhenCell step={s} name={name} bad={at("due")} onCount={() => onOpen(true)} />
            </div>
          </div>
        </div>
        <div className="mt-1 flex shrink-0 items-center print:hidden @max-2xl:flex-col-reverse">
          <button
            type="button"
            onClick={() => onOpen(!open)}
            aria-expanded={open}
            aria-controls={open ? `${id}-settings` : undefined}
            aria-label={`Settings of ${name}`}
            data-tt={open ? "Close the settings" : "Settings"}
            className={iconButtonClass("quiet", "sm", open ? "bg-slate-100 text-slate-700" : "")}
          >
            {open ? <ChevronDown className="rotate-180" aria-hidden /> : <SlidersHorizontal aria-hidden />}
          </button>
          {!b.readOnly && (
            <MoreMenu
              name={name}
              width="w-64"
              items={[
                !finish && { key: "below", label: "Add a step below", icon: <ArrowDownToLine />, onClick: () => { const r = addLines(b.def, { after: s.key }, [{}]); b.run(r, { focus: r.ok ? r.keys[0] : undefined }); } },
                { key: "above", label: "Add a step above", icon: <ArrowUpToLine />, onClick: () => { const r = addLines(b.def, { before: s.key }, [{}]); b.run(r, { focus: r.ok ? r.keys[0] : undefined }); } },
                !finish && { key: "stage", label: "Start a new stage here", icon: <ListEnd />, onClick: () => { const r = stageFrom(b.def, s.key); b.run(r, { focus: r.stage, all: true }); } },
                !finish && { key: "copy", label: "Duplicate", icon: <CopyPlus />, separated: true, onClick: () => { const r = duplicateLines(b.def, [s.key]); b.run(r, { focus: r.ok ? r.keys[0] : undefined }); } },
                s.kind === "task" && above?.step.kind === "task" && above.stage === line.stage && !joined && { key: "join", label: "Start at the same time as the step above", icon: <Split />, onClick: () => b.run(joinAbove(b.def, s.key), { said: "Starts at the same time as the step above." }) },
                joined && { key: "split", label: "Start after the step above", icon: <Unlink />, onClick: () => b.run(splitAbove(b.def, s.key), { said: "Starts after the step above." }) },
                s.kind === "task" && (s.where === "line"
                  ? { key: "where", label: "Give it its own ticket", icon: <Ticket />, onClick: () => b.edit([s.key], (x) => (x.kind === "task" ? { ...x, where: "ticket" } : x)) }
                  : { key: "where", label: "Do it in the request", icon: <Inbox />, onClick: () => b.edit([s.key], (x) => (x.kind === "task" ? { ...x, where: "line" } : x)) }),
                { key: "remove", label: "Remove", icon: <Trash2 />, danger: true, onClick: () => onRemove([s.key]) },
              ]}
            />
          )}
        </div>
      </div>
      {problems.length > 0 && (
        <ul id={`${id}-bad`} className={`space-y-0.5 pb-2 pr-4 text-xs text-red-600 ${b.readOnly ? "pl-11" : "pl-20"}`}>
          {problems.map((p) => (
            <li key={p.text}>
              {p.at === "settings" && !open ? (
                <button type="button" className="text-left underline underline-offset-2" onClick={() => onOpen(true)}>
                  {p.text}
                </button>
              ) : (
                p.text
              )}
            </li>
          ))}
        </ul>
      )}
      {open && (
        <div id={`${id}-settings`} role="region" aria-label={`Settings of ${name}`} className="border-t border-slate-100 bg-surface px-4 py-4 @2xl:pl-20 @2xl:pr-6">
          <StepSettings step={s} name={name} />
        </div>
      )}
    </li>
  );
}
