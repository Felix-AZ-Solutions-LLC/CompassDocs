// Who a line names and when it is due, in the few words its row has room for
// (1.42.0), and the choices the Who list offers. No React here.

import { countedHoursLabel, countMode } from "@/lib/helpdesk/business-waits-shared";
import type { HdCountDef, HdFormField } from "@/lib/helpdesk/types";
import { earlierTasks } from "../workflow-multi/conditions";
import type { PersonLite } from "../people";
import type { TeamWithPeople } from "../workflow-multi/WhoDoesIt";
import type { HdWorkflowDefinition } from "@/lib/helpdesk/types";
import { takesWho, whoOf, type LineKind, type LineStep, type Who } from "./outline";

interface Names {
  teams: readonly TeamWithPeople[];
  people: readonly PersonLite[];
}

const nameOf = (p: PersonLite) => p.name || p.username;

/** "Ivy Chen, IT Support", "IT Support", "Same as Order the laptop". */
export function whoText(s: LineStep, n: Names, titleOf: (key: string) => string | undefined): string {
  const w = whoOf(s);
  const team = (id: number | null) => n.teams.find((t) => t.id === id)?.name;
  switch (w?.kind) {
    case "team":
      return w.team_id ? (team(w.team_id) ?? "A deleted team") : "";
    case "user": {
      if (!w.user_id) return "";
      const p = n.people.find((x) => x.id === w.user_id);
      const who = p ? nameOf(p) : n.people.length ? "No longer active" : "A named person";
      const t = team(w.team_id);
      return t ? `${who}, ${t}` : who;
    }
    case "request_owner":
      return "The request's owner";
    case "step":
      return titleOf(w.step_key) ? `Same as ${titleOf(w.step_key)}` : "Same as an earlier step";
    case "manager":
      return "Their manager";
    case "requester":
      return "The requester";
    case "space_owner":
      return "The space's owner";
    default:
      return "";
  }
}

const shortDate = (form: readonly HdFormField[], key: string) => {
  const f = form.find((x) => x.key === key);
  const dates = form.filter((x) => x.type === "date").length;
  // One date on the form: "7 days before" says it all.
  return dates > 1 && f ? ` ${f.label.charAt(0).toLowerCase()}${f.label.slice(1)}` : "";
};

/** "7 days before", "That day", "2 days after it starts"; a wait says when it ends, an approval when it reminds. */
export function whenText(s: LineStep, form: readonly HdFormField[]): string {
  const mode = countMode(s as HdCountDef);
  if (s.kind === "approval") return s.remind_after_hours ? `Reminder after ${countedHoursLabel(s.remind_after_hours, mode)}` : "";
  const d = s.kind === "task" ? s.due : s.kind === "wait" ? s.until : undefined;
  if (!d) return "";
  if ("after_hours" in d) return s.kind === "wait" ? countedHoursLabel(d.after_hours, mode) : `${countedHoursLabel(d.after_hours, mode)} after it starts`;
  const n = d.offset_days ?? 0;
  const date = shortDate(form, d.field);
  if (!n) return date ? `On the${date}` : "That day";
  const days = `${Math.abs(n)} ${mode === "business" ? "business " : ""}${Math.abs(n) === 1 ? "day" : "days"}`;
  return `${days} ${n < 0 ? "before" : "after"}${date}`;
}

export interface WhoChoice {
  id: string;
  label: string;
  /** What it means, or the person's team. */
  hint?: string;
  who: Who;
  group: "Anyone in the team" | "People" | "Decided when it starts";
}

/**
 * Everybody a line of this kind can name. People are listed with each team
 * they are in, since a step belongs to a team; somebody in none (they work
 * every team's tickets) keeps the step's own.
 */
export function whoChoices(kind: LineKind, n: Names, def: HdWorkflowDefinition, key: string | null): WhoChoice[] {
  const out: WhoChoice[] = [];
  if (takesWho(kind, "manager")) out.push({ id: "manager", label: "Their manager", hint: "From the directory", who: { kind: "manager" }, group: "Decided when it starts" });
  if (takesWho(kind, "requester")) out.push({ id: "requester", label: "The requester", who: { kind: "requester" }, group: "Decided when it starts" });
  for (const t of n.teams)
    out.push({
      id: `team-${t.id}`,
      label: t.name,
      hint: kind !== "task" ? (kind === "approval" ? "Any one member" : "Everyone in it") : t.manual ? "Waits until someone takes it" : "Shared out the team's usual way",
      who: { kind: "team", team_id: t.id },
      group: "Anyone in the team",
    });
  for (const p of n.people) {
    const mine = kind === "task" ? n.teams.filter((t) => t.member_ids?.includes(p.id)) : [];
    if (mine.length) for (const t of mine) out.push({ id: `user-${p.id}-${t.id}`, label: nameOf(p), hint: t.name, who: { kind: "user", user_id: p.id, team_id: t.id }, group: "People" });
    else out.push({ id: `user-${p.id}`, label: nameOf(p), ...(kind === "task" ? { hint: "In no team" } : {}), who: { kind: "user", user_id: p.id, team_id: null }, group: "People" });
  }
  if (kind === "task") {
    out.push({ id: "owner", label: "The request's owner", hint: "Whoever owns it when this step starts", who: { kind: "request_owner" }, group: "Decided when it starts" });
    if (key) for (const t of earlierTasks(def, key)) out.push({ id: `step-${t.key}`, label: `Same as ${t.title || "an unnamed step"}`, hint: "Whoever did that step", who: { kind: "step", step_key: t.key }, group: "Decided when it starts" });
  }
  return out;
}

/** The choices for what was typed: names that start with it first. With nothing typed: teams, this team's people, the rest of the ways. */
export function filterWho(all: WhoChoice[], query: string, teamId: number | null): WhoChoice[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    const people = all.filter((c) => c.who.kind === "user" && c.who.team_id === teamId && teamId);
    return [...people, ...all.filter((c) => c.who.kind !== "user"), ...all.filter((c) => c.who.kind === "user" && !people.includes(c))];
  }
  const rank = (c: WhoChoice) => {
    const l = c.label.toLowerCase();
    if (l === q) return 0;
    // The step's own team before a namesake in another.
    const own = c.who.kind === "user" && c.who.team_id === teamId ? 0 : 0.5;
    if (l.startsWith(q)) return 1 + own;
    if (l.split(/\s+/).some((w) => w.startsWith(q))) return 2 + own;
    return `${l} ${(c.hint ?? "").toLowerCase()}`.includes(q) ? 3 + own : 9;
  };
  return all
    .map((c, i) => ({ c, i, r: rank(c) }))
    .filter((x) => x.r < 9)
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.c);
}
