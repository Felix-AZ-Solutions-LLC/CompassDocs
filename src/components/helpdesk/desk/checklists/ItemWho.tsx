"use client";

// Who does an item, in the checklist editor (1.43.0): a quiet button with the
// name on it, opening one searched list, as a workflow step's "who" is in the
// builder's outline: anyone, the ticket's owner, a team, or a person with
// their team. A team is the item's owner team; a person is kept beside it.

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { EntityPicker, type PickerOption } from "@/components/EntityPicker";
import { Popover } from "@/components/Popover";
import type { HdChecklistTemplateItem } from "@/lib/helpdesk/checklists-shared";
import type { PersonLite } from "../people";

export interface ItemTeam {
  id: number;
  name: string;
  member_ids?: number[];
}

type Change = Pick<HdChecklistTemplateItem, "team_id" | "assign">;

// The picker's ids are numbers: people keep theirs, the rest go below zero.
const ANYONE = -1;
const OWNER = -2;
const teamKey = (id: number) => -10 - id;

/** What an item's who reads as, '' when it is anyone's. */
export function whoReads(it: Change, teams: readonly ItemTeam[], name: (id: number) => string | undefined): string {
  if (it.assign?.kind === "request_owner") return "Ticket's owner";
  if (it.assign?.kind === "user") return name(it.assign.user_id) ?? "Someone who left";
  return it.team_id ? (teams.find((t) => t.id === it.team_id)?.name ?? "A deleted team") : "";
}

export function ItemWho({ item, label, teams, people, readOnly, onChange }: { item: HdChecklistTemplateItem; label: string; teams: ItemTeam[]; people: PersonLite[]; readOnly: boolean; onChange: (p: Change) => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // The search box takes the focus once the panel is placed: its list opens with it.
  useEffect(() => {
    if (!open) return;
    const f = requestAnimationFrame(() => box.current?.querySelector("input")?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(f);
  }, [open]);
  const options = useMemo<PickerOption[]>(
    () => [
      { id: ANYONE, label: "Anyone", sublabel: "on the ticket" },
      { id: OWNER, label: "Ticket's owner", sublabel: "moves with it" },
      ...teams.map((t) => ({ id: teamKey(t.id), label: t.name, sublabel: "Team" })),
      ...people.map((p) => ({ id: p.id, label: p.name || p.username, sublabel: teams.find((t) => t.member_ids?.includes(p.id))?.name })),
    ],
    [teams, people]
  );
  const text = whoReads(item, teams, (id) => people.find((p) => p.id === id)?.name || undefined);
  if (readOnly) return <span className="max-w-40 truncate px-2 text-sm text-slate-600">{text}</span>;
  return (
    <span className="relative min-w-0">
      <button
        ref={ref}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Who does ${label}: ${text || "anyone"}`}
        onClick={() => setOpen((o) => !o)}
        className={`flex min-h-8 w-36 items-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-left text-sm transition hover:border-slate-200 aria-expanded:border-slate-300 ${text ? "text-slate-700" : "text-slate-500"}`}
      >
        <span className="min-w-0 flex-1 truncate">{text || "Anyone"}</span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} triggerRef={ref} label={`Who does ${label}`} align="end" width="w-72" padding="p-2">
        <div ref={box} className="min-h-76">
          <EntityPicker
            options={options}
            label="Search teams and people"
            placeholder="Search teams and people…"
            emptyText="Nobody by that name."
            onPick={(id) => {
              setOpen(false);
              ref.current?.focus();
              if (id === ANYONE) onChange({ team_id: undefined, assign: undefined });
              else if (id === OWNER) onChange({ assign: { kind: "request_owner" } });
              else if (id < 0) onChange({ team_id: -10 - id, assign: undefined });
              else onChange({ assign: { kind: "user", user_id: id } });
            }}
          />
        </div>
      </Popover>
    </span>
  );
}
