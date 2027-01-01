"use client";

// The small marks after a line's name (1.42.0, STYLEGUIDE §The workflow
// outline): what is set on the step beyond its name, person and day. Each is
// a button that opens the step's settings, with the full sentence as its
// tooltip. A plain step has none.

import type { ReactNode } from "react";
import { CircleSlash, ClipboardList, Filter, ListChecks, Signpost, Split, Ticket } from "lucide-react";
import { chipClass, type ChipTone } from "@/components/Chip";
import { conditionFields, conditionSummary, findField, routeFields, routeSummary } from "../workflow-multi/conditions";
import { useBuilder } from "./builder-context";
import { startsWith, withAbove, type Line } from "./outline";

interface Mark {
  key: string;
  tone: ChipTone;
  icon: ReactNode;
  text: string;
  /** The whole sentence. */
  says: string;
}

export function LineMarks({ line, name, onOpen }: { line: Line; name: string; onOpen: () => void }) {
  const b = useBuilder();
  const s = line.step;
  const task = s.kind === "task" ? s : null;
  const icon = "h-3 w-3 shrink-0";
  const marks: Mark[] = [];
  const when = conditionSummary(s.when, conditionFields(b.form, b.def, s.key));
  if (when) marks.push({ key: "when", tone: "accent", icon: <Filter className={icon} aria-hidden />, text: `Only if: ${when.replace(/^Only if /, "")}`, says: `${when}.` });
  // Said once, on the first of them: the bar beside the names shows which they are.
  if (line.group && !withAbove(b.outline, s.key)) {
    const g = b.outline.groups[line.group] ?? {};
    const gw = conditionSummary(g.when, conditionFields(b.form, b.def, line.group));
    const n = startsWith(b.outline, s.key).length + 1;
    marks.push({
      key: "group",
      tone: "neutral",
      icon: <Split className={icon} aria-hidden />,
      text: `${g.title ? `${g.title}: ` : ""}${n} at the same time${gw ? `, only if ${gw.replace(/^Only if /, "")}` : ""}`,
      says: `${n === 1 ? "This step" : `These ${n} steps`} ${n === 1 ? "starts" : "start"} at the same time.${gw ? ` ${gw}.` : ""}`,
    });
  }
  if (task?.route) {
    const fields = routeFields(b.form);
    marks.push({
      key: "route",
      tone: "info",
      icon: <Signpost className={icon} aria-hidden />,
      text: `By ${(findField(fields, task.route)?.label ?? task.route.field).toLowerCase()}`,
      says: `${routeSummary(task.route, fields, (id) => b.teams.find((t) => t.id === id)?.name ?? "no team", task.team_id)}.`,
    });
  }
  const lists = task?.checklist_ids?.length ?? 0;
  if (lists) marks.push({ key: "lists", tone: "neutral", icon: <ListChecks className={icon} aria-hidden />, text: `${lists} ${lists === 1 ? "checklist" : "checklists"}`, says: "Added when the step starts." });
  if (task?.outputs?.length)
    marks.push({
      key: "outputs",
      tone: "neutral",
      icon: <ClipboardList className={icon} aria-hidden />,
      text: `${task.outputs.length} hand-off ${task.outputs.length === 1 ? "field" : "fields"}`,
      says: `Hands on: ${task.outputs.map((o) => `${o.label || o.key}${o.required ? "" : " (optional)"}`).join(", ")}.`,
    });
  if (task?.on_cant_do === "continue") marks.push({ key: "cant", tone: "neutral", icon: <CircleSlash className={icon} aria-hidden />, text: "Carries on", says: "If the team can't do it, the workflow carries on." });
  if (!marks.length) return null;
  return (
    <ul className="flex min-w-0 flex-wrap gap-1 pb-1.5" aria-label={`Set on ${name}`}>
      {marks.map((m) => (
        <li key={m.key} className="min-w-0 max-w-full">
          <button
            type="button"
            onClick={onOpen}
            aria-label={`${m.text}. ${m.says}`}
            data-tt={m.says}
            data-tt-wrap
            className={chipClass(m.tone, "sm", "min-h-5 max-w-full hover:ring-1 hover:ring-slate-300")}
          >
            {m.icon}
            <span className="min-w-0 truncate">{m.text}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Beside the name rather than under it, so a workflow of tickets is no taller than one of lines. */
export function TicketMark({ line, onOpen }: { line: Line; onOpen: () => void }) {
  if (line.step.kind !== "task" || line.step.where === "line") return null;
  return (
    <button type="button" onClick={onOpen} aria-label="Gets a ticket of its own." data-tt="Gets a ticket of its own" className={chipClass("neutral", "sm", "mt-2 min-h-5 shrink-0 hover:ring-1 hover:ring-slate-300")}>
      <Ticket className="h-3 w-3 shrink-0" aria-hidden />
    </button>
  );
}
