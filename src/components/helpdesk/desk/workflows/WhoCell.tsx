"use client";

// Who does a line (1.42.0, STYLEGUIDE §The workflow outline): a quiet button
// with the name on it. It opens a searched list of teams, people with their
// team, and the ways decided when the step starts; typing on the button
// opens it with what was typed, so a whole line is filled in without the
// mouse. The same list sets several selected steps at once.

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import { Check, ChevronDown, Hourglass, Search } from "lucide-react";
import { Popover } from "@/components/Popover";
import { controlClass } from "@/components/form";
import { useBuilder } from "./builder-context";
import { nobodyGets, whoOf, type LineKind, type LineStep, type Who } from "./outline";
import { filterWho, whoChoices, whoText } from "./who-text";

/** The look of a line's two quiet cells. */
export const CELL =
  "flex min-h-9 w-full min-w-0 items-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-left text-sm text-slate-700 transition hover:border-slate-200 hover:bg-surface aria-expanded:border-slate-300 aria-expanded:bg-surface";

/** A letter or digit typed on a closed cell. */
export const typed = (e: KeyboardEvent) => (e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey ? e.key : null);

const LIST_MAX = 60;

export function WhoList({ kind, step, onPick, first = "", note }: { kind: LineKind; step: LineStep | null; onPick: (w: Who) => void; /** What was typed on the button. */ first?: string; note?: ReactNode }) {
  const b = useBuilder();
  const id = useId();
  const [q, setQ] = useState(first);
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const all = useMemo(() => whoChoices(kind, b, b.def, step?.key ?? null), [kind, b, step?.key]);
  const found = useMemo(() => filterWho(all, q, step?.kind === "task" ? step.team_id : null), [all, q, step]);
  const shown = found.slice(0, LIST_MAX);
  const now = step ? JSON.stringify(whoOf(step)) : "";
  useEffect(() => {
    const el = input.current;
    el?.focus({ preventScroll: true });
    el?.setSelectionRange(el.value.length, el.value.length);
  }, []);
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [at]);

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setAt((i) => (shown.length ? (i + (e.key === "ArrowDown" ? 1 : shown.length - 1)) % shown.length : 0));
    } else if (e.key === "Enter" || (e.key === "Tab" && !e.shiftKey && q.trim())) {
      if (e.key === "Enter") e.preventDefault();
      if (shown[at]) onPick(shown[at].who);
    }
  }

  let group = "";
  return (
    <>
      <span className="relative block">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
        <input
          ref={input}
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls={`${id}-list`}
          aria-activedescendant={shown[at] ? `${id}-${shown[at].id}` : undefined}
          aria-label="Search teams and people"
          placeholder="Search teams and people…"
          autoComplete="off"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setAt(0);
          }}
          onKeyDown={onKeyDown}
          className={controlClass(false, "pl-8", true)}
        />
      </span>
      {note}
      <ul ref={list} id={`${id}-list`} role="listbox" aria-label="Who" className="mt-1 max-h-64 overflow-y-auto">
        {shown.map((c, i) => {
          const head = c.group !== group && !q.trim() ? c.group : "";
          group = c.group;
          const on = JSON.stringify(c.who) === now;
          return (
            <li key={c.id} role="presentation">
              {head && (
                <p className="px-2 pb-0.5 pt-2 text-2xs font-semibold uppercase tracking-wider text-slate-500" aria-hidden>
                  {head}
                </p>
              )}
              <div
                id={`${id}-${c.id}`}
                role="option"
                aria-selected={i === at}
                onMouseMove={() => at !== i && setAt(i)}
                // The box keeps the focus until the choice is made.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onPick(c.who)}
                className={`flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm ${i === at ? "bg-slate-100 text-slate-900" : "text-slate-700"}`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{c.label}</span>
                  {c.hint && <span className="block truncate text-xs text-slate-500">{c.hint}</span>}
                </span>
                {on && <Check className="h-4 w-4 shrink-0 text-compass-600" aria-label="Chosen now" />}
              </div>
            </li>
          );
        })}
      </ul>
      {!shown.length && <p className="px-2 py-2 text-sm text-slate-500">Nobody by that name.</p>}
      {found.length > shown.length && <p className="px-2 pt-1 text-xs text-slate-500">{found.length - shown.length} more. Keep typing.</p>}
    </>
  );
}

/** What is said of a team that shares nothing out, with the two ways out (1.40.0). */
export function NobodyNote({ team }: { team: string }) {
  return (
    <p className="mt-2 px-2 text-xs ink-warn" role="status">
      {team} doesn&apos;t share its tickets out, so this step waits until someone takes it. Choose a person here, or{" "}
      <Link href="/desk/settings/assignment" className="link">
        change how {team} shares tickets
      </Link>
      .
    </p>
  );
}

const ASKS: Partial<Record<LineKind, string>> = { task: "Who does it", approval: "Who approves", notify: "Who to tell" };

export function WhoCell({ step, name, bad, onDone }: { step: LineStep; /** The step's name, for the labels. */ name: string; /** The id of what is wrong with it. */ bad?: string; onDone: (w: Who) => void }) {
  const b = useBuilder();
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [first, setFirst] = useState("");
  const asks = ASKS[step.kind];
  const titleOf = (k: string) => b.outline.lines.find((l) => l.step.key === k)?.step.title;
  const text = whoText(step, b, titleOf);
  const waits = nobodyGets(step, b.teams);
  if (!asks) return <p className="flex min-h-9 items-center px-2 text-sm text-slate-500">{step.kind === "wait" ? "Wait" : "Finish"}</p>;
  if (b.readOnly) return <p className="flex min-h-9 items-center px-2 text-sm text-slate-700">{text}</p>;
  const label = text || asks;
  return (
    <div className="relative min-w-0">
      <button
        ref={ref}
        type="button"
        data-cell="who"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${asks}, ${name}: ${text || "nobody yet"}${waits ? ", waits until someone takes it" : ""}`}
        aria-describedby={bad}
        onClick={() => {
          setFirst("");
          setOpen((o) => !o);
        }}
        onKeyDown={(e) => {
          const c = typed(e);
          if (!c || open) return;
          e.preventDefault();
          setFirst(c);
          setOpen(true);
        }}
        className={`${CELL} ${bad ? "border-red-300! text-red-600!" : !text ? "text-slate-500!" : ""}`}
      >
        <span className="flex min-w-0 flex-1 items-center gap-1.5">
          <span className="min-w-0 @2xl:truncate">{label}</span>
          {waits && (
            <span className="shrink-0 ink-warn" data-tt="Waits until someone takes it" data-testid="waits">
              <Hourglass className="h-3.5 w-3.5" aria-hidden />
            </span>
          )}
        </span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400 @max-2xl:hidden" aria-hidden />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} triggerRef={ref} label={`${asks}: ${name}`} width="w-72" padding="p-2">
        <WhoList
          kind={step.kind}
          step={step}
          first={first}
          note={waits ? <NobodyNote team={b.teams.find((t) => step.kind === "task" && t.id === step.team_id)?.name ?? "This team"} /> : undefined}
          onPick={(w) => {
            setOpen(false);
            ref.current?.focus();
            onDone(w);
          }}
        />
      </Popover>
    </div>
  );
}
