"use client";

// The bar while steps are selected (1.42.0, §Tables "A bulk bar"): who, when,
// where, stage, at the same time, duplicate, remove. Each opens the same
// list or form a single line has.

import { useRef, useState, type ReactNode } from "react";
import { ChevronDown, CopyPlus, Split, Trash2 } from "lucide-react";
import { BulkBar, BulkButton } from "@/components/BulkBar";
import { buttonClass } from "@/components/Button";
import { MenuItem, Popover } from "@/components/Popover";
import { useBuilder } from "./builder-context";
import { duplicateLines, sameTime, setWho, toStage, type LineKind } from "./outline";
import { WhenForm, likely, withWhen } from "./WhenCell";
import { WhoList } from "./WhoCell";

function Drop({ label, menu = false, width, children }: { label: string; menu?: boolean; width: string; children: (close: () => void) => ReactNode }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const close = () => {
    setOpen(false);
    ref.current?.focus();
  };
  return (
    <div className="relative">
      <button ref={ref} type="button" aria-haspopup={menu ? "menu" : "dialog"} aria-expanded={open} onClick={() => setOpen((o) => !o)} className={buttonClass("secondary", "sm", "gap-1")}>
        {label}
        <ChevronDown className="h-3.5 w-3.5" aria-hidden />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} triggerRef={ref} role={menu ? "menu" : "dialog"} label={`${label}, the selected steps`} width={width} padding={menu ? "p-1" : "p-3"}>
        {children(close)}
      </Popover>
    </div>
  );
}

export function OutlineBulk({ keys, onClear, onRemove, onSelect }: { keys: string[]; onClear: () => void; onRemove: () => void; onSelect: (keys: string[]) => void }) {
  const b = useBuilder();
  const lines = b.outline.lines.filter((l) => keys.includes(l.step.key));
  const has = (k: LineKind) => lines.some((l) => l.step.kind === k);
  const whoKind: LineKind | null = has("task") ? "task" : has("approval") ? "approval" : has("notify") ? "notify" : null;
  const whenKind = has("task") ? "task" : has("wait") ? "wait" : has("approval") ? "approval" : null;
  const teamOf = (k: string) => {
    const s = b.outline.lines.find((l) => l.step.key === k)?.step;
    return s?.kind === "task" ? s.team_id : null;
  };
  return (
    <div className="sticky top-0 z-20 -mx-1 bg-surface px-1 pt-1">
      <BulkBar label="Selected steps" count={keys.length} onClear={onClear}>
        {whoKind && (
          <Drop label="Who" width="w-72">
            {(close) => (
              <WhoList
                kind={whoKind}
                step={null}
                onPick={(w) => {
                  close();
                  b.edit(keys, (s) => setWho(s, w, teamOf));
                }}
              />
            )}
          </Drop>
        )}
        {whenKind && (
          <Drop label="When" width="w-80">
            {(close) => (
              <WhenForm
                kind={whenKind}
                form={b.form}
                mode="calendar"
                start={{ due: undefined, like: likely(b.outline.lines, keys[0], b.form) }}
                onSet={(d) => {
                  close();
                  b.edit(keys, (s) => (s.kind === whenKind ? withWhen(s, d) : s));
                }}
              />
            )}
          </Drop>
        )}
        {has("task") && (
          <Drop label="Where" menu width="w-64">
            {(close) =>
              (["line", "ticket"] as const).map((where) => (
                <MenuItem
                  key={where}
                  onClick={() => {
                    close();
                    b.edit(keys, (s) => (s.kind === "task" ? { ...s, where } : s));
                  }}
                >
                  {where === "line" ? "In the request" : "Its own ticket"}
                </MenuItem>
              ))
            }
          </Drop>
        )}
        {b.outline.stages.length > 1 && (
          <Drop label="Stage" menu width="w-64">
            {(close) =>
              b.outline.stages.map((g) => (
                <MenuItem
                  key={g.key}
                  onClick={() => {
                    close();
                    b.run(toStage(b.def, keys, g.key), { said: `Moved to ${g.title}.` });
                  }}
                >
                  {g.title || "A stage without a name"}
                </MenuItem>
              ))
            }
          </Drop>
        )}
        {lines.length > 1 && (
          <BulkButton icon={<Split />} onClick={() => b.run(sameTime(b.def, keys), { said: "They start at the same time." })}>
            At the same time
          </BulkButton>
        )}
        <BulkButton
          icon={<CopyPlus />}
          onClick={() => {
            const r = duplicateLines(b.def, keys);
            // The copies are what comes next: move them, or give them to somebody else.
            if (b.run(r, { said: "Duplicated. The copies are selected." }) && r.ok) onSelect(r.keys);
          }}
        >
          Duplicate
        </BulkButton>
        <BulkButton icon={<Trash2 />} danger onClick={onRemove}>
          Remove
        </BulkButton>
      </BulkBar>
    </div>
  );
}
