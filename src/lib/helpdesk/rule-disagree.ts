// Two rules that disagree (1.44.0): both can run on one ticket, for the same
// event, and set the same thing to different values, so the later one undoes
// the earlier one. Pure, over the rules as they are stored; the Rules page
// and the editor's check show what it finds as a warning, never a refusal.
//
// It warns only when it can't rule the pair out, and keeps quiet about the
// ordinary shapes:
//   - a general rule first and an exception to it below (every ticket goes to
//     IT; payroll goes to HR): the later one is meant to win;
//   - a first rule that says "stop here";
//   - conditions no one ticket meets (different teams, priorities, types …),
//     counting what the first rule itself changes;
//   - each looking for its own words, with none in common.

import type { HdAssignConditions, HdAssignmentRule } from "./assignment/shared";
import type { HdAutomation, HdAutomationConditions, HdAutomationEvent } from "./types";

export type DisagreeField = "team" | "owner" | "priority" | "status" | "category" | "requester";

export const DISAGREE_WORDS: Record<DisagreeField, string> = {
  team: "the team",
  owner: "who owns it",
  priority: "the priority",
  status: "the status",
  category: "the category",
  requester: "the requester",
};

/** A rule as this check sees it. `key`: "a12" (an automation) or "r3" (an assignment rule); in the order they run. */
export interface RuleView {
  key: string;
  name: string;
  event: HdAutomationEvent;
  /** null = every desk department. */
  dept: number | null;
  /** Conditions as lists of values a ticket has one of, by what they look at; null: too loose to say (any of these …). */
  lists: Map<string, Set<string>> | null;
  /** Yes and no conditions, by what they look at. */
  flags: Map<string, boolean>;
  /** Words looked for in the subject or the message. */
  words: Set<string> | null;
  conditions: number;
  sets: Partial<Record<DisagreeField, string>>;
  stop: boolean;
}

const lower = (xs: readonly (string | number)[] | undefined) => new Set((xs ?? []).map((x) => String(x).toLowerCase()));

function fromChecks(rules: HdAssignConditions["rules"], v: Pick<RuleView, "flags" | "words"> & { lists: Map<string, Set<string>> }): void {
  const words = new Set(v.words ?? []);
  for (const c of rules) {
    const vals = Array.isArray(c.value) ? c.value : c.value ? [c.value] : [];
    if (c.op === "is_true" || c.op === "is_false") v.flags.set(c.field, c.op === "is_true");
    else if (c.op === "is_empty" || c.op === "not_empty") v.flags.set(`${c.field}:set`, c.op === "not_empty");
    else if (c.field === "tags") {
      // (A ticket has many tags, so only "tagged x" and "not tagged x" can't both be.)
      if (vals.length === 1) v.flags.set(`tag:${vals[0].toLowerCase()}`, c.op !== "not_in" && c.op !== "not_equals" && c.op !== "not_contains");
    } else if (c.op === "contains" && ["subject", "body", "text"].includes(c.field)) for (const x of vals) words.add(x.toLowerCase());
    else if (c.op === "in" || c.op === "equals") v.lists.set(c.field, lower(vals));
  }
  v.words = words.size ? words : null;
}

export function automationView(a: Pick<HdAutomation, "id" | "name" | "event" | "conditions" | "actions" | "desk_department_id">): RuleView {
  const c: HdAutomationConditions = a.conditions ?? {};
  const x = a.actions ?? {};
  const lists = new Map<string, Set<string>>();
  const flags = new Map<string, boolean>();
  if (c.team_ids?.length) lists.set("team", lower(c.team_ids));
  if (c.categories?.length || c.subcategories?.length) lists.set("category", lower([...(c.categories ?? []), ...(c.subcategories ?? []).map((s) => s.category)]));
  if (c.priorities?.length) lists.set("priority", lower(c.priorities));
  if (c.request_type_ids?.length) lists.set("request_type", lower(c.request_type_ids));
  if (c.sources?.length) lists.set("source", lower(c.sources));
  const looked = [...(c.keywords ?? []), ...(c.subject_contains ?? []), ...(c.body_contains ?? []), ...[c.subject_pattern?.pattern, c.body_pattern?.pattern].filter((p): p is string => !!p).map((p) => `/${p}/`)];
  const v = { lists, flags, words: looked.length ? lower(looked) : null };
  fromChecks((c.more ?? []) as HdAssignConditions["rules"], v);
  const n = Object.entries(c).reduce((sum, [k, val]) => sum + (k === "match" || k === "quiet" ? 0 : k === "more" ? (c.more?.length ?? 0) : Array.isArray(val) ? (val.length ? 1 : 0) : val ? 1 : 0), 0);
  const requester = x.requester_set ? String(x.requester_set.user_id ?? x.requester_set.email) : x.requester_from_message ? "from the message" : undefined;
  return {
    key: `a${a.id}`,
    name: a.name,
    event: a.event,
    dept: a.desk_department_id ?? null,
    lists: c.match === "any" && n > 1 ? null : lists,
    flags: c.match === "any" && n > 1 ? new Map() : flags,
    words: c.match === "any" && n > 1 ? null : v.words,
    conditions: n,
    sets: {
      ...(x.team_id ? { team: String(x.team_id) } : {}),
      ...(x.assignee_id ? { owner: String(x.assignee_id) } : x.give ? { owner: `give:${x.give}` } : {}),
      ...(x.priority ? { priority: x.priority } : {}),
      ...(x.status ? { status: x.status } : {}),
      ...(x.category ? { category: x.subcategory ? `${x.category} › ${x.subcategory}` : x.category } : {}),
      ...(requester ? { requester } : {}),
    },
    stop: x.stop === true,
  };
}

const ASSIGN_GIVE: Record<string, string> = { round_robin_in_team: "give:round_robin", load_balanced_in_team: "give:load_balanced", on_call: "give:on_call", skills: "give:skills", leave_unassigned: "give:nobody" };

export function assignmentRuleView(r: Pick<HdAssignmentRule, "id" | "name" | "conditions" | "action" | "scope_team_id" | "stop">): RuleView {
  const rules = r.conditions?.rules ?? [];
  const any = r.conditions?.match === "any" && rules.length > 1;
  const v = { lists: new Map<string, Set<string>>(), flags: new Map<string, boolean>(), words: null as Set<string> | null };
  if (!any) fromChecks(rules, v);
  if (r.scope_team_id) v.lists.set("team", lower([r.scope_team_id]));
  const a = r.action ?? { assign: "team_mode" };
  const owner = a.assign === "user" && a.user_id ? String(a.user_id) : ASSIGN_GIVE[a.assign];
  return {
    key: `r${r.id}`,
    name: r.name,
    event: "ticket_created",
    dept: null,
    lists: any && !r.scope_team_id ? null : v.lists,
    flags: v.flags,
    words: v.words,
    conditions: rules.length + (r.scope_team_id ? 1 : 0),
    sets: { ...(a.team_id ? { team: String(a.team_id) } : {}), ...(owner ? { owner } : {}), ...(a.set_priority && a.set_priority !== "from_severity" ? { priority: a.set_priority } : {}) },
    // (An assignment rule's "stop" ends the assignment rules, not the rules after them.)
    stop: r.stop === 1,
  };
}

/** Whether one ticket can meet both, `first` having done its work. */
function canMeet(first: RuleView, then: RuleView): boolean {
  if (first.dept !== null && then.dept !== null && first.dept !== then.dept) return false;
  if (first.lists && then.lists) {
    for (const [what, want] of then.lists) {
      const set = first.sets[what as DisagreeField];
      // What the first one sets is what the second one finds (a sub-category counts as its category).
      const has = set !== undefined && !set.startsWith("give:") ? lower([set.split(" › ")[0]]) : first.lists.get(what);
      if (has && ![...has].some((x) => want.has(x))) return false;
    }
  }
  for (const [what, yes] of then.flags) {
    // (A team or an owner the first one sets is there for the second one.)
    const set = what.endsWith(":set") && first.sets[what.slice(0, -4) as DisagreeField] !== undefined ? true : first.flags.get(what);
    if (set !== undefined && set !== yes) return false;
  }
  if (first.words && then.words && ![...first.words].some((w) => then.words!.has(w))) return false;
  return true;
}

/** `then` is `first` and something more: the exception under a general rule. */
function refines(first: RuleView, then: RuleView): boolean {
  if (then.conditions <= first.conditions) return false;
  if (!first.conditions) return true;
  if (!first.lists || !then.lists) return false;
  for (const [what, want] of first.lists) {
    const have = then.lists.get(what);
    if (!have || ![...have].every((x) => want.has(x))) return false;
  }
  for (const [what, yes] of first.flags) if (then.flags.get(what) !== yes) return false;
  return !first.words || (!!then.words && [...then.words].every((w) => first.words!.has(w)));
}

export interface Disagreement {
  field: DisagreeField;
  /** The one that runs first, and the one whose value stays. */
  first: { key: string; name: string; value: string };
  then: { key: string; name: string; value: string };
}

/** Pairs among `rules` (in the order they run; the ones switched on), or only those with `key` in them. */
export function disagreements(rules: RuleView[], key?: string): Disagreement[] {
  const out: Disagreement[] = [];
  for (let i = 0; i < rules.length; i++) {
    for (let j = i + 1; j < rules.length; j++) {
      const a = rules[i];
      const b = rules[j];
      if (key && a.key !== key && b.key !== key) continue;
      if (a.event !== b.event || (a.stop && (a.key[0] === b.key[0] || a.key[0] === "a"))) continue;
      const fields = (Object.keys(b.sets) as DisagreeField[]).filter((f) => a.sets[f] !== undefined && a.sets[f]!.toLowerCase() !== b.sets[f]!.toLowerCase());
      if (!fields.length || refines(a, b) || !canMeet(a, b)) continue;
      for (const field of fields) {
        // A rule that gives it out fills an empty place on an update or a message: it doesn't undo an owner.
        if (field === "owner" && b.sets.owner!.startsWith("give:") && (a.event === "ticket_updated" || a.event === "requester_message")) continue;
        out.push({ field, first: { key: a.key, name: a.name, value: a.sets[field]! }, then: { key: b.key, name: b.name, value: b.sets[field]! } });
      }
    }
  }
  return out;
}
