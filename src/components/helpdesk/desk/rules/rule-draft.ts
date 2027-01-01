// A rule while it is being written (1.44.0, Desk settings → Rules): one shape
// for an automation and an assignment rule, so one editor writes both as
// "When … and … then …" chips. Pure, so the turning of a stored rule into
// chips and back is tested without a page (test/helpdesk-rule-draft.test.ts):
// opening a rule and saving it untouched changes nothing in it.

import { ANSWER_OPS, ANSWER_PREFIX, HD_ASSIGN_FIELDS, opTakesValue, type HdAssignAction, type HdAssignmentRule, type HdAssignOp } from "@/lib/helpdesk/assignment/shared";
import { HD_AUTOMATION_GIVE_WORDS_SHORT, MAX_RULE_CHECKS, RULE_CHECK_FIELDS, checkWords, quietWords } from "@/lib/helpdesk/rule-checks";
import { HD_ROLE_LABEL, type HdRole } from "@/lib/helpdesk/roles-shared";
import { criteriaText, type HdSkillCriteria } from "@/lib/helpdesk/skills/shared";
import {
  HD_PRIORITIES,
  HD_PRIORITY_LABEL,
  HD_SOURCES,
  HD_SOURCE_LABEL,
  HD_STATUS_LABEL,
  type HdAutomation,
  type HdAutomationActions,
  type HdAutomationConditions,
  type HdAutomationEvent,
  type HdAutomationQuiet,
  type HdRuleCheck,
  type HdStatus,
} from "@/lib/helpdesk/types";
import { copyDrafts, copyValuesOf, requesterActionsOf, requesterDraft, type CopyDraft, type RequesterDraft } from "../settings/AutomationBodyFields";

export type RuleKind = "automation" | "assignment";
export type CondOp = HdAssignOp | "matches";

/** One condition: a chip. `values` for a list to tick, `text` for what is typed (a line each), `pairs` for categories. */
export interface Cond {
  id: number;
  field: string;
  op: CondOp;
  values: string[];
  text: string;
  pairs: { categories: string[]; subcategories: { category: string; subcategory: string }[] };
  match_case: boolean;
}

export type ActType = "team" | "give" | "priority" | "status" | "category" | "tags" | "macro" | "checklists" | "notify" | "note" | "requester" | "copy" | "stop";

export type GiveHow = "team" | "round_robin" | "load_balanced" | "on_call" | "person" | "skills" | "queue";

export interface RuleDraft {
  kind: RuleKind;
  name: string;
  event: HdAutomationEvent;
  /** DeskDepartmentField's value (automations). */
  dept: string;
  /** Only this team's tickets (assignment rules). */
  scope: number | null;
  match: "all" | "any";
  quiet: HdAutomationQuiet;
  conds: Cond[];
  /** The actions shown, in the order they were added. */
  acts: ActType[];
  team: number | null;
  give: { how: GiveHow; user_id: number | null; min_role: HdRole | null; skills: HdSkillCriteria };
  priority: string;
  status: string;
  category: { category: string; subcategory: string };
  tags: string;
  macro: number | null;
  /** Checklists it adds (1.43.0). */
  checklists: number[];
  notify: string;
  note: string;
  requester: RequesterDraft;
  copies: CopyDraft[];
}

let next = 1;
export const newCondId = () => next++;

const NO_SKILLS: HdSkillCriteria = { language: null, skill_ids: [], fallback: "team" };
export const NO_PAIRS = { categories: [], subcategories: [] };
export const DEFAULT_QUIET: HdAutomationQuiet = { waiting_for: "us", amount: 2, unit: "days" };

export function emptyDraft(kind: RuleKind = "automation"): RuleDraft {
  return {
    kind,
    name: "",
    event: "ticket_created",
    dept: "",
    scope: null,
    match: "all",
    quiet: DEFAULT_QUIET,
    conds: [],
    acts: [],
    team: null,
    give: { how: "team", user_id: null, min_role: null, skills: NO_SKILLS },
    priority: "",
    status: "",
    category: { category: "", subcategory: "" },
    tags: "",
    macro: null,
    checklists: [],
    notify: "",
    note: "",
    requester: requesterDraft(undefined),
    copies: [],
  };
}

export const cond = (field: string, op: CondOp, more: Partial<Cond> = {}): Cond => ({ id: newCondId(), field, op, values: [], text: "", pairs: NO_PAIRS, match_case: false, ...more });

// --- What a rule can check, and how ------------------------------------------------------

export interface FieldChoice {
  key: string;
  label: string;
  group: string;
  kind: "choice" | "text" | "bool" | "category";
  ops: readonly CondOp[];
  options?: { value: string; label: string }[];
  /** One of these per rule: a list whose entries are already "any of". */
  once?: boolean;
}

export interface RuleNames {
  teams: { id: number; name: string }[];
  types: { id: number; name: string }[];
  people: { id: number; name: string }[];
  integrations: { id: number; name: string }[];
  languages: { value: string; label: string }[];
  form_fields: { key: string; label: string }[];
  macros: { id: number; title: string }[];
  checklists: { id: number; name: string }[];
  skills: { id: number; name: string }[];
}

export const NO_NAMES: RuleNames = { teams: [], types: [], people: [], integrations: [], languages: [], form_fields: [], macros: [], checklists: [], skills: [] };

const IN: readonly CondOp[] = ["in"];
const opts = (xs: { id: number; name: string }[]) => xs.map((x) => ({ value: String(x.id), label: x.name }));

/** The conditions each kind of rule takes, in the order the picker lists them. */
export function fieldChoices(kind: RuleKind, n: RuleNames): FieldChoice[] {
  const answers: FieldChoice[] = n.form_fields.map((f) => ({ key: `${ANSWER_PREFIX}${f.key}`, label: f.label, group: "Form answers", kind: "text", ops: ANSWER_OPS }));
  const lists: Record<string, FieldChoice["options"]> = { team: opts(n.teams), request_type: opts(n.types), integration: opts(n.integrations), language: n.languages, owner: opts(n.people) };
  const some = (key: string) => key !== "integration" || n.integrations.length > 0;
  if (kind === "assignment") {
    return [
      ...Object.entries(HD_ASSIGN_FIELDS)
        .filter(([k]) => some(k))
        .map(([key, d]): FieldChoice => ({ key, label: d.label, group: d.group === "When" ? "Time" : d.group, kind: d.kind, ops: d.ops, options: lists[key] ?? ("options" in d ? d.options : undefined) })),
      ...answers,
    ];
  }
  const more = (key: string): FieldChoice => {
    const d = RULE_CHECK_FIELDS[key];
    return { key, label: d.label, group: d.group === "When" ? "Time" : d.group, kind: d.kind, ops: d.ops, options: lists[key] ?? d.options };
  };
  return [
    { key: "team", label: "Team", group: "Ticket", kind: "choice", ops: [...IN, "is_empty", "not_empty"], options: lists.team, once: true },
    { key: "request_type", label: "Request type", group: "Ticket", kind: "choice", ops: IN, options: lists.request_type, once: true },
    { key: "category", label: "Category", group: "Ticket", kind: "category", ops: IN, once: true },
    { key: "priority", label: "Priority", group: "Ticket", kind: "choice", ops: IN, options: HD_PRIORITIES.map((p) => ({ value: p, label: HD_PRIORITY_LABEL[p] })), once: true },
    more("status"),
    more("owner"),
    { key: "source", label: "Came in through", group: "Ticket", kind: "choice", ops: IN, options: HD_SOURCES.map((s) => ({ value: s, label: HD_SOURCE_LABEL[s] })), once: true },
    more("tags"),
    more("language"),
    ...(some("integration") ? [more("integration")] : []),
    more("automated"),
    { key: "words", label: "Words in the subject or message", group: "Words", kind: "text", ops: IN, once: true },
    { key: "subject", label: "Subject", group: "Words", kind: "text", ops: ["contains", "not_contains", "matches"] },
    { key: "body", label: "Message", group: "Words", kind: "text", ops: ["contains", "not_contains", "matches"] },
    more("requester_department"),
    more("requester_office"),
    more("requester_vip"),
    more("hours"),
    ...answers,
  ];
}

const phrases = (s: string) => s.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
/** One line: separated by commas. More lines: one each, commas and all. */
const words = (s: string) => (/[\r\n]/.test(s) ? phrases(s) : s.split(",").map((x) => x.trim()).filter(Boolean));
/** A stored list as text that reads back as the same list. */
const asText = (xs: string[]) => `${xs.join("\n")}${xs.length === 1 && xs[0].includes(",") ? "\n" : ""}`;
/** Whole phrases go a line each; single words may be separated by commas too. */
const typed = (c: Pick<Cond, "field" | "op" | "text">) => (["subject", "body", "text"].includes(c.field) ? phrases(c.text) : words(c.text));
const LISTS: readonly CondOp[] = ["in", "not_in", "contains", "not_contains"];

/** What the stored condition holds: the ticked values, or the typed ones. */
function valueOf(c: Cond, f: FieldChoice | undefined): string | string[] | undefined {
  if (c.op === "matches") return c.text;
  if (!opTakesValue(c.op)) return undefined;
  const ticked = !!f?.options && f.kind === "choice";
  if (LISTS.includes(c.op)) return ticked ? c.values : typed(c);
  // (A stored "is" may hold several: any of them.)
  const several = ticked ? c.values : phrases(c.text);
  return several.length > 1 ? several : (several[0] ?? "");
}

const isEmpty = (v: string | string[] | undefined) => v === undefined || (Array.isArray(v) ? v.length === 0 : !v.trim());

// --- From a stored rule, and back ----------------------------------------------------------

function fromCheck(c: HdRuleCheck): Cond {
  const vals = Array.isArray(c.value) ? c.value : c.value !== undefined ? [c.value] : [];
  return cond(c.field, c.op, { values: vals, text: asText(vals) });
}

export function draftOfAutomation(r: Pick<HdAutomation, "name" | "event" | "conditions" | "actions">, dept: string): RuleDraft {
  const c = r.conditions ?? {};
  const a = r.actions ?? {};
  const d: RuleDraft = { ...emptyDraft("automation"), name: r.name, event: r.event, dept, match: c.match === "any" ? "any" : "all", quiet: c.quiet ?? DEFAULT_QUIET };
  const ids = (field: string, xs: (string | number)[] | undefined) => xs?.length && d.conds.push(cond(field, "in", { values: xs.map(String) }));
  const text = (field: string, op: CondOp, xs: string[] | undefined) => xs?.length && d.conds.push(cond(field, op, { text: asText(xs) }));
  ids("team", c.team_ids);
  ids("request_type", c.request_type_ids);
  if (c.categories?.length || c.subcategories?.length) d.conds.push(cond("category", "in", { pairs: { categories: c.categories ?? [], subcategories: c.subcategories ?? [] } }));
  ids("priority", c.priorities);
  ids("source", c.sources);
  text("words", "in", c.keywords);
  text("subject", "contains", c.subject_contains);
  text("subject", "not_contains", c.subject_not_contains);
  text("body", "contains", c.body_contains);
  text("body", "not_contains", c.body_not_contains);
  for (const [field, p] of [["subject", c.subject_pattern], ["body", c.body_pattern]] as const) if (p?.pattern) d.conds.push(cond(field, "matches", { text: p.pattern, match_case: p.match_case === true }));
  for (const m of c.more ?? []) d.conds.push(fromCheck(m));
  const put = (t: ActType, set: Partial<RuleDraft> = {}) => {
    d.acts.push(t);
    Object.assign(d, set);
  };
  if (a.team_id) put("team", { team: a.team_id });
  if (a.assignee_id) put("give", { give: { ...d.give, how: "person", user_id: a.assignee_id } });
  else if (a.give) put("give", { give: { ...d.give, how: a.give } });
  if (a.priority) put("priority", { priority: a.priority });
  if (a.status) put("status", { status: a.status });
  if (a.category) put("category", { category: { category: a.category, subcategory: a.subcategory ?? "" } });
  if (a.tags_add?.length) put("tags", { tags: a.tags_add.join(", ") });
  if (a.macro_id) put("macro", { macro: a.macro_id });
  if (a.checklist_ids?.length) put("checklists", { checklists: a.checklist_ids });
  if (a.notify) put("notify", { notify: typeof a.notify === "string" ? a.notify : `user:${a.notify.user_id}` });
  if (a.internal_note) put("note", { note: a.internal_note });
  if (a.requester_set || a.requester_from_message) put("requester");
  d.requester = requesterDraft(a);
  d.copies = copyDrafts(a);
  if (d.copies.length) put("copy");
  if (a.stop) put("stop");
  return d;
}

const FROM_ASSIGN: Record<HdAssignAction["assign"], GiveHow> = {
  team_mode: "team",
  skills: "skills",
  user: "person",
  round_robin_in_team: "round_robin",
  load_balanced_in_team: "load_balanced",
  on_call: "on_call",
  leave_unassigned: "queue",
};
const TO_ASSIGN = Object.fromEntries(Object.entries(FROM_ASSIGN).map(([k, v]) => [v, k])) as Record<GiveHow, HdAssignAction["assign"]>;

export function draftOfAssignment(r: Pick<HdAssignmentRule, "name" | "conditions" | "action" | "scope_team_id" | "stop">): RuleDraft {
  const a = r.action ?? { assign: "team_mode" };
  const d: RuleDraft = { ...emptyDraft("assignment"), name: r.name, scope: r.scope_team_id ?? null, match: r.conditions?.match === "any" ? "any" : "all", conds: (r.conditions?.rules ?? []).map(fromCheck) };
  const put = (t: ActType, set: Partial<RuleDraft> = {}) => {
    d.acts.push(t);
    Object.assign(d, set);
  };
  if (a.team_id) put("team", { team: a.team_id });
  d.acts.push("give");
  d.give = { how: FROM_ASSIGN[a.assign] ?? "team", user_id: a.user_id ?? null, min_role: a.min_role ?? null, skills: a.skills ?? NO_SKILLS };
  if (a.set_priority) put("priority", { priority: a.set_priority });
  if (a.add_tags?.length) put("tags", { tags: a.add_tags.join(", ") });
  if (r.stop) d.acts.push("stop");
  return d;
}

const ONE_KEY: Record<string, keyof HdAutomationConditions> = {
  "team:in": "team_ids",
  "request_type:in": "request_type_ids",
  "priority:in": "priorities",
  "source:in": "sources",
  "words:in": "keywords",
  "subject:contains": "subject_contains",
  "subject:not_contains": "subject_not_contains",
  "body:contains": "body_contains",
  "body:not_contains": "body_not_contains",
  "subject:matches": "subject_pattern",
  "body:matches": "body_pattern",
};

/** Whether one press can limit it: with "any of these" and several conditions, one more would widen it instead. */
export const canLimitToNoTeam = (d: RuleDraft) => d.match === "all" || d.conds.length < 2;

/** The same rule, only for tickets nobody gave a team. */
export const onlyWithNoTeam = (d: RuleDraft): RuleDraft => ({ ...d, match: "all", conds: [...d.conds, cond("team", "is_empty")] });

export function automationConditions(d: RuleDraft, fields: FieldChoice[]): HdAutomationConditions {
  const out: Record<string, unknown> = {};
  const more: HdRuleCheck[] = [];
  for (const c of d.conds) {
    const f = fields.find((x) => x.key === c.field);
    if (c.field === "category") {
      if (c.pairs.categories.length) out.categories = c.pairs.categories;
      if (c.pairs.subcategories.length) out.subcategories = c.pairs.subcategories;
      continue;
    }
    const v = valueOf(c, f);
    if (opTakesValue(c.op as HdAssignOp) && isEmpty(v)) continue;
    const key = ONE_KEY[`${c.field}:${c.op}`];
    if (c.op === "matches") out[key] = { pattern: c.text, ...(c.match_case ? { match_case: true } : {}) };
    else if (key) out[key] = c.field === "team" || c.field === "request_type" ? (v as string[]).map(Number) : v;
    else more.push({ field: c.field, op: c.op as HdAssignOp, ...(v !== undefined ? { value: v } : {}) });
  }
  if (more.length) out.more = more;
  if (d.match === "any" && Object.keys(out).length) out.match = "any";
  if (d.event === "ticket_quiet") out.quiet = d.quiet;
  return out as HdAutomationConditions;
}

export function automationActions(d: RuleDraft): HdAutomationActions {
  const a: HdAutomationActions = {};
  for (const t of d.acts) {
    if (t === "team" && d.team) a.team_id = d.team;
    if (t === "give") {
      if (d.give.how === "person") {
        if (d.give.user_id) a.assignee_id = d.give.user_id;
      } else if (d.give.how !== "skills" && d.give.how !== "queue") a.give = d.give.how;
    }
    if (t === "priority" && d.priority && d.priority !== "from_severity") a.priority = d.priority as HdAutomationActions["priority"];
    if (t === "status" && d.status) a.status = d.status as HdStatus;
    if (t === "category" && d.category.category) {
      a.category = d.category.category;
      if (d.category.subcategory) a.subcategory = d.category.subcategory;
    }
    if (t === "tags" && words(d.tags).length) a.tags_add = words(d.tags).map((x) => x.toLowerCase());
    if (t === "macro" && d.macro) a.macro_id = d.macro;
    if (t === "checklists" && d.checklists.length) a.checklist_ids = d.checklists;
    if (t === "notify" && d.notify) a.notify = d.notify.startsWith("user:") ? { user_id: Number(d.notify.slice(5)) } : (d.notify as "assignee" | "team");
    if (t === "note" && d.note.trim()) a.internal_note = d.note;
    if (t === "requester") Object.assign(a, requesterActionsOf(d.requester, d.event).actions);
    if (t === "copy") {
      const { copies } = copyValuesOf(d.copies);
      if (copies.length) a.copy_values = copies;
    }
    if (t === "stop") a.stop = true;
  }
  return a;
}

export function assignmentPayload(d: RuleDraft, fields: FieldChoice[]): { conditions: { match: "all" | "any"; rules: HdRuleCheck[] }; action: HdAssignAction; scope_team_id: number | null; stop: 0 | 1 } {
  const rules: HdRuleCheck[] = [];
  for (const c of d.conds) {
    const v = valueOf(c, fields.find((x) => x.key === c.field));
    if (opTakesValue(c.op as HdAssignOp) && isEmpty(v)) continue;
    rules.push({ field: c.field, op: c.op as HdAssignOp, ...(v !== undefined ? { value: v } : {}) });
  }
  const on = (t: ActType) => d.acts.includes(t);
  const assign = on("give") ? TO_ASSIGN[d.give.how] : "team_mode";
  const tags = on("tags") ? words(d.tags).map((x) => x.toLowerCase()) : [];
  return {
    conditions: { match: d.match, rules },
    action: {
      assign,
      ...(on("team") && d.team ? { team_id: d.team } : {}),
      ...(assign === "user" ? { user_id: d.give.user_id } : {}),
      ...(assign === "skills" ? { skills: d.give.skills } : {}),
      ...(on("give") && d.give.min_role && assign !== "user" ? { min_role: d.give.min_role } : {}),
      ...(on("priority") && d.priority ? { set_priority: d.priority as HdAssignAction["set_priority"] } : {}),
      ...(tags.length ? { add_tags: tags } : {}),
    },
    scope_team_id: d.scope,
    stop: on("stop") ? 1 : 0,
  };
}

// --- The chips' words --------------------------------------------------------------------------

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const quoted = (xs: string[]) => xs.map((x) => `“${x}”`).join(" or ");
const short = (s: string, n = 60) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function condText(c: Cond, fields: FieldChoice[]): string {
  const f = fields.find((x) => x.key === c.field);
  const label = f?.label ?? (c.field.startsWith(ANSWER_PREFIX) ? c.field.slice(ANSWER_PREFIX.length) : c.field);
  if (condProblem(c, fields)) return `${label}…`;
  if (c.field === "category" && f?.kind === "category") return short(`Category is ${[...c.pairs.categories, ...c.pairs.subcategories.map((p) => `${p.category} › ${p.subcategory}`)].join(" or ")}`, 90);
  const v = valueOf(c, f);
  const list = Array.isArray(v) ? v : v ? [v] : [];
  const what = { words: "Subject or message", text: "Subject or message", subject: "Subject", body: "Message" }[c.field];
  if (what) return short(c.op === "matches" ? `${what} matches /${c.text}/` : `${what} ${c.op === "not_contains" ? "doesn't say" : "says"} ${quoted(list)}`, 90);
  const name = (_: string, x: string) => f?.options?.find((o) => o.value === x)?.label ?? (f?.options && /^\d+$/.test(x) ? "a deleted one" : undefined);
  const lower = { team: "the team", request_type: "the request type", priority: "the priority", source: "the way in", category: "the category" }[c.field];
  const check = { field: c.field, op: c.op as HdAssignOp, ...(v !== undefined ? { value: v } : {}) };
  return short(cap(checkWords(check, name, lower ?? (c.field.startsWith(ANSWER_PREFIX) ? `“${label}”` : undefined)).replace(/^the /, "")), 90);
}

export function actText(t: ActType, d: RuleDraft, n: RuleNames): string {
  const team = (id: number | null) => n.teams.find((x) => x.id === id)?.name ?? "a deleted team";
  const person = (id: number | null) => n.people.find((x) => x.id === id)?.name ?? "someone not on the desk";
  if (actProblem(t, d)) return { team: "Move to a team…", give: "Give to…", priority: "Priority…", status: "Status…", category: "Category…", tags: "Add tags…", macro: "Send a reply…", checklists: "Add a checklist…", notify: "Tell…", note: "Add a note…", requester: "Requester…", copy: "Copy a value…", stop: "" }[t];
  switch (t) {
    case "team":
      return `Move to ${team(d.team)}`;
    case "give": {
      const where = d.acts.includes("team") && d.team ? team(d.team) : "the team";
      const senior = d.kind === "assignment" && d.give.min_role && d.give.how !== "person" && d.give.how !== "queue" ? `, ${HD_ROLE_LABEL[d.give.min_role].toLowerCase()} or above` : "";
      if (d.give.how === "person") return `Give to ${person(d.give.user_id)}`;
      if (d.give.how === "queue") return "Leave it in the queue";
      if (d.give.how === "skills") return `Give to someone who ${criteriaText(d.give.skills, (id) => n.skills.find((s) => s.id === id)?.name ?? "a deleted skill")}${senior}`;
      return `Give to ${HD_AUTOMATION_GIVE_WORDS_SHORT[d.give.how](where)}${senior}`;
    }
    case "priority":
      return d.priority === "from_severity" ? "Priority from the alert's severity" : `Set priority ${HD_PRIORITY_LABEL[d.priority as keyof typeof HD_PRIORITY_LABEL]}`;
    case "status":
      return `Set status ${HD_STATUS_LABEL[d.status as HdStatus]}`;
    case "category":
      return `Set category ${d.category.subcategory ? `${d.category.category} › ${d.category.subcategory}` : d.category.category}`;
    case "tags": {
      const xs = words(d.tags);
      return short(`Add ${xs.length === 1 ? "tag" : "tags"} ${xs.map((x) => `“${x.toLowerCase()}”`).join(", ")}`, 90);
    }
    case "macro":
      return `Send “${n.macros.find((m) => m.id === d.macro)?.title ?? "a macro"}”`;
    case "checklists":
      return d.checklists.length === 1 ? `Add checklist “${n.checklists.find((x) => x.id === d.checklists[0])?.name ?? "a checklist you can't see"}”` : `Add ${d.checklists.length} checklists`;
    case "notify":
      return d.notify === "assignee" ? "Tell the owner" : d.notify === "team" ? "Tell the team" : `Tell ${person(Number(d.notify.slice(5)))}`;
    case "note":
      return `Add the note “${short(d.note.trim().replace(/\s+/g, " "), 40)}”`;
    case "requester":
      return d.requester.mode === "message" ? "Requester from the message" : `Requester: ${d.requester.name || d.requester.email || "the person picked"}`;
    case "copy":
      return d.copies.length === 1 ? "Copy a value" : `Copy ${d.copies.length} values`;
    case "stop":
      return "Stop here";
  }
}

export const whenText = (d: RuleDraft, events: Record<string, string>, n: RuleNames): string =>
  d.kind === "assignment"
    ? `A ticket is created${d.scope ? ` for ${n.teams.find((t) => t.id === d.scope)?.name ?? "a deleted team"}` : ""}, and needs an owner`
    : d.event === "ticket_quiet"
      ? quietWords(d.quiet)
      : (events[d.event] ?? d.event);

/** A name for a rule nobody named: what it does, and the first thing it looks for. */
export function suggestedName(d: RuleDraft, fields: FieldChoice[], n: RuleNames): string {
  const a = d.acts.find((t) => !actProblem(t, d) && t !== "stop") ?? d.acts.find((t) => t === "stop");
  if (!a) return "";
  const c = d.conds.find((x) => !condProblem(x, fields));
  return short(`${actText(a, d, n)}${c ? `: ${condText(c, fields).replace(/^(Subject or message|Subject|Message) says /, "")}` : ""}`, 110);
}

// --- What is still missing -------------------------------------------------------------------------

export function condProblem(c: Cond, fields: FieldChoice[]): string | undefined {
  const f = fields.find((x) => x.key === c.field);
  if (c.field === "category" && f?.kind === "category") return c.pairs.categories.length || c.pairs.subcategories.length ? undefined : "Tick a category.";
  if (!opTakesValue(c.op as HdAssignOp)) return undefined;
  if (!isEmpty(valueOf(c, f))) return undefined;
  return c.op === "matches" ? "Write a pattern." : f?.options && f.kind === "choice" ? "Choose at least one." : "Write what to look for.";
}

export function actProblem(t: ActType, d: RuleDraft): string | undefined {
  switch (t) {
    case "team":
      return d.team ? undefined : "Choose a team.";
    case "give":
      if (d.give.how === "person" && !d.give.user_id) return "Choose a person.";
      if (d.give.how === "skills" && !d.give.skills.language && !d.give.skills.skill_ids.length) return "Choose a language, or at least one skill.";
      if (d.kind === "automation" && (d.give.how === "skills" || d.give.how === "queue")) return "Choose who gets it.";
      return undefined;
    case "priority":
      return d.priority ? undefined : "Choose a priority.";
    case "status":
      return d.status ? undefined : "Choose a status.";
    case "category":
      return d.category.category ? undefined : "Choose a category.";
    case "tags":
      return words(d.tags).length ? undefined : "Write at least one tag.";
    case "macro":
      return d.macro ? undefined : "Choose a macro.";
    case "checklists":
      return d.checklists.length ? undefined : "Choose a checklist.";
    case "notify":
      return d.notify ? undefined : "Choose who to tell.";
    case "note":
      return d.note.trim() ? undefined : "Write the note.";
    case "requester":
      return d.requester.mode === "none" ? "Choose who becomes the requester." : requesterActionsOf(d.requester, d.event).error;
    case "copy":
      return d.copies.length ? copyValuesOf(d.copies).error : "Add a value to copy.";
    default:
      return undefined;
  }
}

/** Two chips that would be stored in one place: the second would take the first one's. */
export function twice(d: RuleDraft): Cond | undefined {
  if (d.kind === "assignment") return undefined;
  const seen = new Set<string>();
  return d.conds.find((c) => {
    const key = `${c.field}:${c.op}`;
    if (!(key in ONE_KEY) && c.field !== "category") return false;
    if (seen.has(key)) return true;
    seen.add(key);
    return false;
  });
}

/** Room for another condition (a list of its own, like Team, doesn't count towards an automation's). */
export const checksLeft = (d: RuleDraft) => d.conds.filter((c) => d.kind === "assignment" || (c.field !== "category" && !(`${c.field}:${c.op}` in ONE_KEY))).length < MAX_RULE_CHECKS;

/** The first thing to fix before a save, and which chip it is on ("c12" a condition, "team" an action). */
export function firstProblem(d: RuleDraft, fields: FieldChoice[]): { at: string; text: string } | null {
  if (d.kind === "automation" && d.event === "ticket_quiet" && d.quiet.amount < 1) return { at: "when", text: "Say how long it has to be quiet." };
  for (const c of d.conds) {
    const p = condProblem(c, fields);
    if (p) return { at: `c${c.id}`, text: p };
  }
  const two = twice(d);
  if (two) return { at: `c${two.id}`, text: "This is here twice. Put both in one: any of them is enough." };
  for (const t of d.acts) {
    const p = actProblem(t, d);
    if (p) return { at: t, text: p };
  }
  if (!d.acts.length) return { at: "then", text: "Choose at least one thing for the rule to do." };
  return null;
}

/** The actions a kind of rule takes. */
export const ACTS: Record<RuleKind, readonly ActType[]> = {
  automation: ["team", "give", "priority", "status", "category", "tags", "macro", "checklists", "notify", "note", "requester", "copy", "stop"],
  assignment: ["team", "give", "priority", "tags", "stop"],
};

/** A draft turned into the other kind, before it is ever saved: what the other kind can't do is left out. */
export function asKind(d: RuleDraft, kind: RuleKind, fields: FieldChoice[]): RuleDraft {
  if (d.kind === kind) return d;
  const acts = d.acts.filter((t) => ACTS[kind].includes(t));
  const conds = d.conds.filter((c) => fields.some((f) => f.key === c.field && f.ops.includes(c.op)));
  return {
    ...d,
    kind,
    event: "ticket_created",
    conds,
    acts: kind === "assignment" && !acts.includes("give") ? [...acts, "give"] : acts,
    give: kind === "automation" && (d.give.how === "skills" || d.give.how === "queue") ? { ...d.give, how: "team" } : d.give,
    priority: kind === "automation" && d.priority === "from_severity" ? "" : d.priority,
  };
}

// --- Recipes ------------------------------------------------------------------------------------------

export interface Recipe {
  key: string;
  title: string;
  body: string;
  kind: RuleKind;
  make: () => Partial<RuleDraft>;
}

const vip = () => cond("requester_vip", "is_true");

export const RECIPES: readonly Recipe[] = [
  { key: "word", title: "Send a word to a team", body: "A new ticket says “payroll”: move it to that team, and give it to the next person in turn.", kind: "automation", make: () => ({ event: "ticket_created", conds: [cond("words", "in")], acts: ["team", "give"], give: { ...emptyDraft().give, how: "round_robin" } }) },
  { key: "quiet", title: "Chase a quiet ticket", body: "Nobody has answered the requester for 2 working days: tell the owner.", kind: "automation", make: () => ({ event: "ticket_quiet", quiet: DEFAULT_QUIET, acts: ["notify"], notify: "assignee", name: "Chase a quiet ticket" }) },
  { key: "late", title: "Warn before it is late", body: "A reply target is close: tell the owner while there is still time.", kind: "automation", make: () => ({ event: "sla_nearing", acts: ["notify"], notify: "assignee", name: "Warn before it is late" }) },
  { key: "vip", title: "VIPs get a named person", body: "The requester is on your VIP list: give it to one person, and set it High.", kind: "automation", make: () => ({ event: "ticket_created", conds: [vip()], acts: ["give", "priority"], give: { ...emptyDraft().give, how: "person" }, priority: "high" }) },
  { key: "sender", title: "Sort by who asked", body: "Requests from one department go to the team that looks after it.", kind: "automation", make: () => ({ event: "ticket_created", conds: [cond("requester_department", "contains")], acts: ["team"] }) },
  { key: "language", title: "Someone who speaks their language", body: "A new ticket goes to an agent who speaks the language it is written in.", kind: "assignment", make: () => ({ conds: [], acts: ["give", "stop"], give: { ...emptyDraft().give, how: "skills", skills: { language: "ticket", skill_ids: [], fallback: "team" } }, name: "Someone who speaks their language" }) },
];
