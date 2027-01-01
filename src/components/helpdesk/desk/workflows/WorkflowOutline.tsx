"use client";

// The workflow as an outline (1.42.0, STYLEGUIDE §The workflow outline):
// stages as folding groups, one line for each step, a step's other settings
// under its line. The rules of the order are ./outline's; this is the page:
// what is folded, open, selected and dragged, and the rows that add.

import { useCallback, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Bell, CalendarClock, ChevronDown, CircleCheck, ClipboardPaste, CopyPlus, Heading, LayoutList, Plus, Stamp, Trash2, Ungroup } from "lucide-react";
import { buttonClass, iconButtonClass } from "@/components/Button";
import { confirmDialog } from "@/components/Dialog";
import { MoreMenu } from "@/components/MoreMenu";
import { MenuItem, MenuSeparator, Popover } from "@/components/Popover";
import { toastUndo } from "@/components/toast-undo";
import { useBuilder } from "./builder-context";
import { OutlineBulk } from "./OutlineBulk";
import { OutlineGrip } from "./OutlineGrip";
import { LAND, NameBox, OutlineLine, step as stepTo } from "./OutlineLine";
import {
  addLines,
  addStage,
  canNudge,
  dissolveStage,
  duplicateStage,
  moveLines,
  moveStage,
  nudge,
  removeLines,
  removeStage,
  renameStage,
  restoreLines,
  toStage,
  type Line,
  type LineKind,
  type Problem,
  type Spot,
} from "./outline";
import { PasteList } from "./PasteList";
import { insertList, parseList } from "./paste-list";
import { sameLanding, useDrag, type Dragged, type Landing } from "./use-drag";

const KINDS: { kind: LineKind; label: string; hint: string; icon: ReactNode }[] = [
  { kind: "approval", label: "Approval", hint: "Somebody says yes or no", icon: <Stamp /> },
  { kind: "wait", label: "Wait", hint: "Until a date in the form, or for a while", icon: <CalendarClock /> },
  { kind: "notify", label: "Notify", hint: "An email and a bell to somebody", icon: <Bell /> },
  { kind: "finish", label: "Finish", hint: "Solve the request, and ask how it went", icon: <CircleCheck /> },
];

const count = (n: number) => `${n} ${n === 1 ? "step" : "steps"}`;

export function WorkflowOutline({
  problems,
  picking,
  onPicking,
  settings,
  onSettings,
}: {
  /** What to say on the lines now. */
  problems: Problem[];
  picking: boolean;
  onPicking: (on: boolean) => void;
  /** The lines whose settings are open. */
  settings: ReadonlySet<string>;
  onSettings: (key: string, open: boolean) => void;
}) {
  const b = useBuilder();
  const { def, outline: o } = b;
  const root = useRef<HTMLDivElement>(null);
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const last = useRef<string | null>(null);
  const [pasteAt, setPasteAt] = useState<Spot | null>(null);

  // A step that is gone is no longer selected.
  const keys = o.lines.map((l) => l.step.key).filter((k) => chosen.has(k));
  const staged = o.stages.length > 0;
  const known = { form: b.form, teams: b.teams, people: b.people };

  function select(key: string, on: boolean, range: boolean) {
    const order = o.lines.filter((l) => l.step.kind !== "finish").map((l) => l.step.key);
    const from = range && last.current ? order.indexOf(last.current) : -1;
    const to = order.indexOf(key);
    const some = from >= 0 ? order.slice(Math.min(from, to), Math.max(from, to) + 1) : [key];
    last.current = key;
    const next = new Set(chosen);
    for (const k of some) {
      if (on) next.add(k);
      else next.delete(k);
    }
    setChosen(next);
  }

  function remove(which: string[], said: string) {
    const before = def;
    const after = removeLines(def, which);
    b.change(after);
    toastUndo(said, () => {
      b.change((now) => restoreLines(now, before, after, which));
      return { ok: true, text: which.length === 1 ? "The step is back." : "The steps are back." };
    }, { refresh: false });
  }

  function removeKeys(which: string[]) {
    const gone = o.lines.filter((l) => which.includes(l.step.key));
    // An empty line has nothing to give back.
    if (gone.length === 1 && !gone[0].step.title?.trim()) b.change(removeLines(def, which));
    else if (gone.length) remove(which, gone.length === 1 ? `Removed ${gone[0].step.title}.` : `Removed ${count(gone.length)}.`);
  }

  const place = (key: string, after = o) => after.lines.findIndex((l) => l.step.key === key) + 1;
  const move = (key: string, dir: -1 | 1) => {
    const r = nudge(def, key, dir);
    b.run(r, { focus: document.activeElement instanceof HTMLTextAreaElement ? key : undefined, said: r.ok ? "moved" : undefined });
  };

  const onDrop = useCallback(
    (d: Dragged, to: Landing) => {
      if (d.what === "stage") {
        if ("stage" in to) b.change(moveStage(def, d.key, to.stage));
        return;
      }
      if ("stage" in to) return;
      // Several selected steps move together when one of them is dragged.
      const which = chosen.has(d.key) ? o.lines.map((l) => l.step.key).filter((k) => chosen.has(k)) : [d.key];
      b.run(moveLines(def, which, to), { said: "moved" });
    },
    [b, def, chosen, o]
  );
  const drag = useDrag(root, onDrop);
  const going = (k: string) => drag.dragging?.what === "line" && (drag.dragging.key === k || (chosen.has(drag.dragging.key) && chosen.has(k)));

  function addStageAt(index: number) {
    const r = addStage(def, index, "New stage");
    b.run(r, { focus: r.stage, all: true });
  }
  function add(spot: Spot, kind: LineKind = "task") {
    const r = addLines(def, spot, [{ kind }]);
    // An approval or a wait comes with a name: type over it, or leave it.
    b.run(r, { focus: r.ok ? r.keys[0] : undefined, all: true });
  }

  /** A list pasted into a name: where the line is, in its place when it was empty. */
  function pasteInto(text: string, key: string) {
    const l = o.lines.find((x) => x.step.key === key);
    const own = !l?.step.title?.trim() || l.step.title === text;
    const r = insertList(def, { after: key }, parseList(text, known), known);
    if (r.ok && own) b.run({ ...r, def: removeLines(r.def, [key]) }, { focus: r.keys[r.keys.length - 1] });
    else b.run(r, { focus: r.ok ? r.keys[r.keys.length - 1] : undefined });
  }

  const row = (l: Line) => {
    const k = l.step.key;
    const name = l.step.title?.trim() || `step ${place(k)}`;
    return (
      <OutlineLine
        key={k}
        line={l}
        n={place(k)}
        landing={sameLanding(drag.over, { before: k })}
        moving={going(k)}
        selected={chosen.has(k)}
        picking={picking || keys.length > 0}
        onSelect={(on, range) => select(k, on, range)}
        open={settings.has(k)}
        onOpen={(on) => onSettings(k, on)}
        problems={problems.filter((p) => p.key === k)}
        onPasteList={pasteInto}
        onRemove={removeKeys}
        onMove={move}
        grip={
          <OutlineGrip
            name={name}
            drag={drag.grip({ what: "line", key: k })}
            justDropped={drag.justDropped}
            up={canNudge(def, k, -1) ? () => move(k, -1) : undefined}
            down={canNudge(def, k, 1) ? () => move(k, 1) : undefined}
            places={o.stages.filter((g) => g.key !== l.stage).map((g) => ({ key: g.key, label: g.title || "a stage without a name", go: () => b.run(toStage(def, [k], g.key), { said: "moved" }) }))}
          />
        }
      />
    );
  };

  /** The lines of a stage; the row that adds stands above Finish, since nothing goes under it. */
  const body = (stage: string, name: string) => {
    const mine = o.lines.filter((l) => l.stage === stage);
    const finish = mine.filter((l) => l.step.kind === "finish");
    return (
      <ol aria-label={name ? `Steps of ${name}` : "Steps"}>
        {mine.filter((l) => l.step.kind !== "finish").map(row)}
        {!b.readOnly && (
          <AddRow
            stage={stage}
            name={name}
            landing={sameLanding(drag.over, { end: stage })}
            hasFinish={o.lines.some((l) => l.step.kind === "finish")}
            onAdd={(kind) => add({ stage }, kind)}
            onPaste={() => setPasteAt({ stage })}
            onStage={() => addStageAt(staged ? o.stages.findIndex((g) => g.key === stage) + 1 : 1)}
          />
        )}
        {finish.map(row)}
      </ol>
    );
  };

  return (
    <div ref={root} data-outline className="@container">
      {keys.length > 0 && !b.readOnly && (
        <OutlineBulk
          keys={keys}
          onClear={() => {
            setChosen(new Set());
            onPicking(false);
          }}
          onRemove={() => {
            removeKeys(keys);
            setChosen(new Set());
          }}
          onSelect={(k) => setChosen(new Set(k))}
        />
      )}
      {!staged && body("", "")}
      {o.stages.map((g, i) => {
        const mine = o.lines.filter((l) => l.stage === g.key);
        const shut = folded.has(g.key);
        const bad = problems.filter((p) => p.key === g.key);
        const inside = problems.filter((p) => mine.some((l) => l.step.key === p.key)).length;
        return (
          <StageBox
            key={g.key}
            stage={g.key}
            title={g.title}
            n={i + 1}
            steps={mine.length}
            folded={shut}
            onFold={() =>
              setFolded((f) => {
                const next = new Set(f);
                if (!next.delete(g.key)) next.add(g.key);
                return next;
              })
            }
            bad={bad[0]?.text}
            inside={shut ? inside : 0}
            landing={sameLanding(drag.over, { stage: i }) ? "top" : i === o.stages.length - 1 && sameLanding(drag.over, { stage: i + 1 }) ? "bottom" : shut && sameLanding(drag.over, { end: g.key }) ? "fold" : ""}
            moving={drag.dragging?.what === "stage" && drag.dragging.key === g.key}
            grip={
              <OutlineGrip
                name={`stage ${g.title || i + 1}`}
                drag={drag.grip({ what: "stage", key: g.key })}
                justDropped={drag.justDropped}
                up={i > 0 ? () => b.change(moveStage(def, g.key, i - 1)) : undefined}
                down={i < o.stages.length - 1 ? () => b.change(moveStage(def, g.key, i + 2)) : undefined}
              />
            }
            onTitle={(v) => b.change(renameStage(def, g.key, v), `${g.key}:title`)}
            onEnter={() => add(mine.length && mine[0].step.kind !== "finish" ? { before: mine[0].step.key } : { stage: g.key })}
            menu={[
              { key: "copy", label: "Duplicate", icon: <CopyPlus />, onClick: () => { const r = duplicateStage(def, g.key); b.run(r, { focus: r.stage }); } },
              { key: "add", label: "Add a stage below", icon: <Heading />, onClick: () => addStageAt(i + 1) },
              { key: "pick", label: "Select its steps", icon: <LayoutList />, disabled: !mine.length, onClick: () => setChosen(new Set([...chosen, ...mine.filter((l) => l.step.kind !== "finish").map((l) => l.step.key)])) },
              { key: "ungroup", label: "Remove the heading, keep the steps", icon: <Ungroup />, onClick: () => b.change(dissolveStage(def, g.key)) },
              {
                key: "remove",
                label: mine.some((l) => l.step.kind !== "finish") ? "Remove the stage and its steps…" : "Remove the stage",
                icon: <Trash2 />,
                danger: true,
                onClick: async () => {
                  const n = mine.filter((l) => l.step.kind !== "finish").length;
                  if (n && (await confirmDialog({ title: `Remove ${g.title}?`, body: `Its ${count(n)} ${n === 1 ? "goes" : "go"} with it. Undo brings ${n === 1 ? "it" : "them"} back.`, confirmLabel: "Remove stage", danger: true })) !== true) return;
                  b.change(removeStage(def, g.key));
                },
              },
            ]}
          >
            {body(g.key, g.title)}
          </StageBox>
        );
      })}
      {pasteAt && (
        <PasteList
          onClose={() => setPasteAt(null)}
          onAdd={(p) => {
            const at = pasteAt;
            setPasteAt(null);
            const r = insertList(def, at, p, known);
            b.run(r, { focus: r.ok ? r.keys[0] : undefined });
          }}
        />
      )}
    </div>
  );
}

function StageBox({
  stage,
  title,
  n,
  steps,
  folded,
  onFold,
  bad,
  inside,
  landing,
  moving,
  grip,
  menu,
  onTitle,
  onEnter,
  children,
}: {
  stage: string;
  title: string;
  n: number;
  steps: number;
  folded: boolean;
  onFold: () => void;
  bad?: string;
  /** How many things are missing in it while it is folded. */
  inside: number;
  landing: "" | "top" | "bottom" | "fold";
  moving: boolean;
  grip: ReactNode;
  menu: React.ComponentProps<typeof MoreMenu>["items"];
  onTitle: (v: string) => void;
  onEnter: () => void;
  children: ReactNode;
}) {
  const b = useBuilder();
  const id = useId();
  return (
    <section
      data-stage-box
      aria-label={title || `Stage ${n}`}
      className={`relative border-t border-slate-200 first:border-t-0 ${landing === "top" ? LAND : landing === "bottom" ? `${LAND} before:top-auto! before:-bottom-px` : ""} ${moving ? "opacity-50" : ""}`}
    >
      <div
        data-stage-folded={folded ? stage : undefined}
        className={`relative flex items-start gap-1 bg-slate-50 px-2 py-1 @2xl:gap-2 ${landing === "fold" ? `${LAND} before:top-auto! before:-bottom-px` : ""}`}
      >
        {!b.readOnly && <span className="mt-1 flex w-7 shrink-0 justify-center">{grip}</span>}
        <button type="button" onClick={onFold} aria-expanded={!folded} aria-label={`${folded ? "Show" : "Hide"} the steps of ${title || `stage ${n}`}`} className={iconButtonClass("quiet", "sm", "mt-1 shrink-0")}>
          <ChevronDown className={`transition ${folded ? "-rotate-90" : ""}`} aria-hidden />
        </button>
        {b.readOnly ? (
          <h3 className="min-w-0 flex-1 px-2 py-1.5 text-sm font-semibold leading-6 text-slate-900">{title}</h3>
        ) : (
          <NameBox
            strong
            value={title}
            label={`Name of stage ${n}`}
            placeholder="Name this stage"
            bad={bad ? id : undefined}
            dataKey={stage}
            onChange={onTitle}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (folded) onFold();
                onEnter();
              } else if ((e.key === "ArrowUp" || e.key === "ArrowDown") && stepTo(e.currentTarget, e.key === "ArrowUp" ? -1 : 1)) e.preventDefault();
            }}
          />
        )}
        <span className="mt-2 shrink-0 whitespace-nowrap px-1 text-xs leading-5 text-slate-500">
          {inside > 0 && <span className="text-red-600">{inside} to fill in · </span>}
          {count(steps)}
        </span>
        {!b.readOnly && (
          <span className="mt-1 shrink-0">
            <MoreMenu name={title || `stage ${n}`} items={menu} width="w-64" />
          </span>
        )}
      </div>
      {bad && (
        <p id={id} className="bg-slate-50 pb-2 pl-20 text-xs text-red-600">
          {bad}
        </p>
      )}
      {!folded && children}
    </section>
  );
}

/** "Add a step" at the end of a stage, and beside it everything else there is to add. */
function AddRow({
  stage,
  name,
  landing,
  hasFinish,
  onAdd,
  onPaste,
  onStage,
}: {
  stage: string;
  name: string;
  landing: boolean;
  hasFinish: boolean;
  onAdd: (kind: LineKind) => void;
  onPaste: () => void;
  onStage: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const act = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };
  const to = name ? ` to ${name}` : "";
  return (
    <li data-stage-end={stage} className={`relative flex items-center gap-1 border-t border-slate-100 px-2 py-1 print:hidden ${landing ? LAND : ""}`}>
      <button type="button" onClick={() => onAdd("task")} aria-label={`Add a step${to}`} className={buttonClass("ghost", "sm", "text-slate-600")}>
        <Plus aria-hidden />
        Add a step
      </button>
      <span className="relative">
        <button ref={ref} type="button" aria-haspopup="menu" aria-expanded={open} aria-label={`Add something else${to}`} data-tt={open ? undefined : "An approval, a wait, a list…"} onClick={() => setOpen((v) => !v)} className={iconButtonClass("quiet", "sm")}>
          <ChevronDown aria-hidden />
        </button>
        <Popover open={open} onClose={() => setOpen(false)} triggerRef={ref} role="menu" label="Add something else" width="w-72">
          {KINDS.filter((k) => k.kind !== "finish" || !hasFinish).map((k) => (
            <MenuItem key={k.kind} icon={k.icon} aria-label={k.label} onClick={act(() => onAdd(k.kind))}>
              <span className="block">{k.label}</span>
              <span className="block truncate text-xs text-slate-500">{k.hint}</span>
            </MenuItem>
          ))}
          <MenuSeparator />
          <MenuItem icon={<ClipboardPaste />} onClick={act(onPaste)}>
            Paste a list
          </MenuItem>
          <MenuItem icon={<Heading />} onClick={act(onStage)}>
            Stage
          </MenuItem>
        </Popover>
      </span>
    </li>
  );
}

/** Keep the cursor where the next change puts it. */
export function useFocusAfter() {
  const want = useRef<{ key: string; where: "start" | "end" | "all" } | null>(null);
  useLayoutEffect(() => {
    const w = want.current;
    if (!w) return;
    const el = document.querySelector<HTMLTextAreaElement>(`[data-outline] [data-name="${CSS.escape(w.key)}"]`);
    if (!el) return;
    want.current = null;
    el.focus();
    const n = el.value.length;
    if (w.where === "all") el.select();
    else el.setSelectionRange(w.where === "start" ? 0 : n, w.where === "start" ? 0 : n);
  });
  return useCallback((key: string, where: "start" | "end" | "all" = "end") => {
    want.current = { key, where };
  }, []);
}
