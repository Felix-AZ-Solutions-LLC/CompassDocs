"use client";

// The checklists something adds to a ticket (1.43.0; taken out of the
// workflow builder's Task step, 1.19.2): a row for each one chosen with a
// remove button, and "Add a checklist", a picker of the library. Shared by a
// workflow task, a rule, a macro and a recurring ticket, so the four read the
// same.

import { useEffect, useState } from "react";
import { Plus, X } from "lucide-react";
import { buttonClass, iconButtonClass } from "@/components/Button";
import { SectionEmpty } from "@/components/form";
import { CHECKLIST_LIMITS } from "@/lib/helpdesk/checklists-shared";
import { getJson } from "../api";
import { PickMenu } from "../PickMenu";
import { onDeskDepartmentsChanged } from "../settings/DeskDepartmentField";

type Option = { id: number; name: string; items: number; required: number; desk_department_id?: number | null };

let cache: Promise<Option[]> | null = null;
/** The library changed (a checklist was saved): the next picker reads it again. */
export function dropChecklistLibrary(): void {
  cache = null;
}
// 1.20.23: the library is the person's desk departments' checklists (and All departments'): a change drops this copy.
onDeskDepartmentsChanged(dropChecklistLibrary);
function library(): Promise<Option[]> {
  if (!cache) {
    cache = getJson<{ templates: Option[] }>("/api/helpdesk/checklists", "Couldn't load the checklists.")
      .then((r) => r.templates)
      .catch((e) => {
        cache = null;
        throw e;
      });
  }
  return cache;
}

/** The library by name, for what says a checklist without listing them (a rule's chip). */
export const checklistNames = () => library().then((xs) => xs.map(({ id, name }) => ({ id, name })));

const hintOf = (o: Option) => `${o.items} ${o.items === 1 ? "item" : "items"}${o.required ? ` · ${o.required} required` : ""}`;

export function ChecklistPicker({
  ids,
  onChange,
  from,
  dept,
}: {
  ids: readonly number[];
  onChange: (ids: number[]) => void;
  /** What it is taken off, for the remove button's name: "the task", "the rule". */
  from: string;
  /** The desk department of what adds them (null = All departments): only checklists it may add are offered. Left out: every one the person sees. */
  dept?: number | null;
}) {
  const [options, setOptions] = useState<Option[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    library()
      .then((o) => live && setOptions(o))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, []);
  const byId = new Map((options ?? []).map((o) => [o.id, o]));
  const fits = (o: Option) => dept === undefined || (o.desk_department_id ?? null) === null || o.desk_department_id === dept;
  const free = (options ?? []).filter((o) => !ids.includes(o.id) && fits(o));
  return (
    <>
      {error && <p className="mt-2 text-xs ink-warn">{error}</p>}
      {ids.length > 0 && (
        <ul className="mt-2">
          {ids.map((id) => {
            const o = byId.get(id);
            return (
              <li key={id} className="flex items-center gap-2 border-b border-slate-100 py-1.5 last:border-b-0">
                <span className="min-w-0 flex-1 truncate text-sm text-slate-800">{o ? o.name : options ? "A checklist you can't see, or a deleted one" : "…"}</span>
                {o && <span className="shrink-0 text-xs text-slate-500">{hintOf(o)}</span>}
                <button
                  type="button"
                  onClick={() => onChange(ids.filter((x) => x !== id))}
                  aria-label={`Take ${o?.name ?? "this checklist"} off ${from}`}
                  data-tt="Remove"
                  className={iconButtonClass("quiet", "sm", "hover-danger")}
                >
                  <X aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {options && options.length === 0 && (
        <SectionEmpty className="mt-2" action={{ href: "/desk/settings/checklists", label: "Make one" }}>
          No checklists in the library yet.
        </SectionEmpty>
      )}
      {free.length > 0 && ids.length < CHECKLIST_LIMITS.perTask && (
        <PickMenu
          label="Add checklist"
          value={null}
          options={free.map((o) => ({ value: o.id, label: o.name, hint: hintOf(o) }))}
          align="start"
          width="w-64"
          onPick={(id) => onChange([...ids, id])}
          trigger={(p) => (
            <button {...p} type="button" className={buttonClass("secondary", "sm", "mt-2 [&>svg]:h-3.5 [&>svg]:w-3.5")}>
              <Plus aria-hidden />
              Add checklist
            </button>
          )}
        />
      )}
    </>
  );
}

/** The picker as one field of a form (a rule, a macro, a recurring ticket): its label, a line of help, the rows. */
export function ChecklistField({ help, className = "", ...rest }: { help?: string; className?: string } & React.ComponentProps<typeof ChecklistPicker>) {
  return (
    <div role="group" aria-label="Add checklists" className={className} data-testid="checklist-field">
      <p className="text-xs font-medium text-slate-500">Add checklists</p>
      {help && <p className="mt-0.5 text-xs text-slate-500">{help}</p>}
      <ChecklistPicker {...rest} />
    </div>
  );
}
