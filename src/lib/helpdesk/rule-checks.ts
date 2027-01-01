// What a rule can check beyond its own lists (1.44.0): the assignment rules'
// fields (lib/helpdesk/assignment/shared), which automations didn't have,
// plus the ticket's status and its owner. One table for the editor, the
// validation, the words and the matching, so they can't disagree.
// Browser-safe.

import {
  ANSWER_OPS,
  ANSWER_PREFIX,
  ASSIGNMENT_LIMITS,
  HD_ASSIGN_FIELDS,
  HD_ASSIGN_OP_LABEL,
  conditionHolds,
  opTakesValue,
  validateConditions as validateAssignConditions,
  type HdAssignFacts,
  type HdAssignFieldDef,
} from "./assignment/shared";
import { HD_STATUSES, HD_STATUS_LABEL, type HdAutomationConditions, type HdAutomationGive, type HdAutomationQuiet, type HdRuleCheck } from "./types";

const CHOICE: HdAssignFieldDef["ops"] = ["in", "not_in"];

/** The fields `conditions.more` takes. Which team, category, priority, request type, way in and words have lists of their own. */
export const RULE_CHECK_FIELDS: Readonly<Record<string, HdAssignFieldDef>> = {
  status: { label: "Status", group: "Ticket", kind: "choice", ops: CHOICE, options: HD_STATUSES.map((s) => ({ value: s, label: HD_STATUS_LABEL[s] })) },
  // (Which team is `team_ids`; here only whether it has one.)
  team: { label: "Team", group: "Ticket", kind: "choice", ops: ["is_empty", "not_empty"] },
  owner: { label: "Owner", group: "Ticket", kind: "choice", ops: ["in", "not_in", "is_empty", "not_empty"] },
  tags: HD_ASSIGN_FIELDS.tags,
  language: HD_ASSIGN_FIELDS.language,
  automated: HD_ASSIGN_FIELDS.automated,
  integration: HD_ASSIGN_FIELDS.integration,
  requester_department: HD_ASSIGN_FIELDS.requester_department,
  requester_office: HD_ASSIGN_FIELDS.requester_office,
  requester_vip: HD_ASSIGN_FIELDS.requester_vip,
  hours: HD_ASSIGN_FIELDS.hours,
};

export function ruleCheckDef(field: string): HdAssignFieldDef | null {
  if (field.startsWith(ANSWER_PREFIX)) return { label: field.slice(ANSWER_PREFIX.length), group: "Form answers", kind: "text", ops: ANSWER_OPS };
  return Object.prototype.hasOwnProperty.call(RULE_CHECK_FIELDS, field) ? RULE_CHECK_FIELDS[field] : null;
}

/** 1.44.0: how a rule gives a ticket out, short enough for a chip: "Give to" and this. */
export const HD_AUTOMATION_GIVE_WORDS_SHORT: Record<HdAutomationGive, (team: string) => string> = {
  team: (t) => `${t}, the way it shares out`,
  round_robin: (t) => `${t}, in turn`,
  load_balanced: (t) => `the least busy in ${t}`,
  on_call: (t) => `who is on call for ${t}`,
};

type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

/** Checked here and not by the assignment rules' conditions. */
const OWN_FIELDS: ReadonlySet<string> = new Set(["status", "owner", "team"]);

export const MAX_RULE_CHECKS = ASSIGNMENT_LIMITS.conditions;

export function validateRuleChecks(raw: unknown): Checked<HdRuleCheck[] | undefined> {
  if (raw === undefined || raw === null) return { ok: true, value: undefined };
  if (!Array.isArray(raw) || raw.length > MAX_RULE_CHECKS) return { ok: false, error: `Send up to ${MAX_RULE_CHECKS} more conditions, each { field, op, value }.` };
  const out: HdRuleCheck[] = [];
  for (const c of raw as Record<string, unknown>[]) {
    const field = c && typeof c === "object" && typeof c.field === "string" ? c.field : "";
    const def = ruleCheckDef(field);
    if (!def) return { ok: false, error: `Unknown condition field "${field.slice(0, 60)}".` };
    if (!OWN_FIELDS.has(field)) {
      const v = validateAssignConditions({ rules: [c] });
      if (!v.ok) return v;
      out.push(v.value.rules[0]);
      continue;
    }
    if (!(def.ops as readonly unknown[]).includes(c.op)) return { ok: false, error: `That comparison doesn't fit ${field}.` };
    const op = c.op as HdRuleCheck["op"];
    if (!opTakesValue(op)) {
      out.push({ field, op });
      continue;
    }
    const vals = (Array.isArray(c.value) ? c.value : [c.value]).map((v) => String(v ?? "").trim()).filter(Boolean);
    if (!vals.length) return { ok: false, error: "Give each condition a value." };
    if (vals.length > ASSIGNMENT_LIMITS.values) return { ok: false, error: `Up to ${ASSIGNMENT_LIMITS.values} values.` };
    const bad = field === "status" ? vals.find((v) => !(HD_STATUSES as readonly string[]).includes(v)) : vals.find((v) => !/^[1-9]\d{0,9}$/.test(v));
    if (bad) return { ok: false, error: field === "status" ? `Unknown status: ${bad.slice(0, 40)}.` : "An owner is a person's id." };
    out.push({ field, op, value: [...new Set(vals)] });
  }
  return { ok: true, value: out.length ? out : undefined };
}

/** What the checks look at: the assignment rules' facts, and who owns it in which status. */
export type RuleFacts = HdAssignFacts & { status: string; owner_id: number | null };

export function checkHolds(c: HdRuleCheck, f: RuleFacts): boolean {
  if (OWN_FIELDS.has(c.field)) {
    const id = c.field === "team" ? f.team_id : f.owner_id;
    const now = c.field === "status" ? f.status : id === null ? "" : String(id);
    const vals = Array.isArray(c.value) ? c.value : c.value ? [c.value] : [];
    if (c.op === "is_empty") return now === "";
    if (c.op === "not_empty") return now !== "";
    return c.op === "not_in" ? !vals.includes(now) : vals.includes(now);
  }
  return conditionHolds(c, f);
}

/** One check in the words a rule's sentence uses. `name` turns a value into what people call it (a person, an integration, a language). */
export function checkWords(c: HdRuleCheck, name: (field: string, value: string) => string | undefined, label?: string): string {
  const vals = (Array.isArray(c.value) ? c.value : c.value ? [c.value] : []).map((v) => name(c.field, v) ?? ruleCheckDef(c.field)?.options?.find((o) => o.value === v)?.label ?? v);
  const or = vals.join(" or ");
  const not = c.op === "not_in" || c.op === "not_equals";
  switch (c.field) {
    case "hours":
      return or.toLowerCase() === "closed" ? "the team is closed" : "the team is open";
    case "requester_vip":
      return c.op === "is_true" ? "the requester is a VIP" : "the requester isn't a VIP";
    case "automated":
      return c.op === "is_true" ? "a machine sent it" : "a person sent it";
    case "team":
      if (c.op === "is_empty") return "no team is set";
      if (c.op === "not_empty") return "a team is set";
      break;
    case "owner":
      if (c.op === "is_empty") return "nobody owns it";
      if (c.op === "not_empty") return "somebody owns it";
      return not ? `the owner isn't ${or}` : `the owner is ${or}`;
    case "tags":
      if (c.op === "is_empty") return "it has no tags";
      if (c.op === "not_empty") return "it has a tag";
      return not ? `it isn't tagged ${or}` : `it is tagged ${or}`;
  }
  const what =
    label ?? { status: "the status", language: "the ticket's language", integration: "the integration", requester_department: "the requester's department", requester_office: "the requester's office" }[c.field] ?? `the answer to "${ruleCheckDef(c.field)?.label ?? c.field}"`;
  if (!opTakesValue(c.op)) return c.op === "is_true" ? `${what} is yes` : c.op === "is_false" ? `${what} is no` : `${what} ${HD_ASSIGN_OP_LABEL[c.op]}`;
  if (c.op === "contains" || c.op === "not_contains") return `${what} ${c.op === "contains" ? "contains" : "doesn't contain"} ${or}`;
  return `${what} ${not ? "isn't" : "is"} ${or}`;
}

// --- Quiet tickets -------------------------------------------------------------------

export const QUIET_LIMITS = { hours: 240, days: 90 } as const;

export function validateQuiet(raw: unknown): Checked<HdAutomationQuiet | undefined> {
  if (raw === undefined || raw === null) return { ok: true, value: undefined };
  const q = raw as Record<string, unknown>;
  if (typeof q !== "object" || Array.isArray(q)) return { ok: false, error: "A quiet ticket is { waiting_for, amount, unit, working }." };
  for (const k of Object.keys(q)) if (!["waiting_for", "amount", "unit", "working"].includes(k)) return { ok: false, error: `Quiet tickets: unknown setting ${k.slice(0, 40)}.` };
  if (q.waiting_for !== "us" && q.waiting_for !== "requester" && q.waiting_for !== "anyone") return { ok: false, error: 'Quiet tickets: say who it waits for: "us", "requester" or "anyone".' };
  const unit = q.unit === "hours" ? "hours" : q.unit === "days" || q.unit === undefined ? "days" : null;
  if (!unit) return { ok: false, error: 'Quiet tickets: count "hours" or "days".' };
  const n = Number(q.amount);
  if (!Number.isInteger(n) || n < 1 || n > QUIET_LIMITS[unit]) return { ok: false, error: `Quiet tickets: from 1 to ${QUIET_LIMITS[unit]} ${unit}.` };
  if (q.working !== undefined && typeof q.working !== "boolean") return { ok: false, error: "Quiet tickets: working is true or false." };
  return { ok: true, value: { waiting_for: q.waiting_for, amount: n, unit, ...(q.working === false ? { working: false } : {}) } };
}

export function quietSpan(q: HdAutomationQuiet): string {
  const unit = q.amount === 1 ? q.unit.slice(0, -1) : q.unit;
  return q.working === false ? `${q.amount} ${unit}` : q.unit === "days" ? `${q.amount} working ${unit}` : `${q.amount} office ${unit}`;
}

/** "Nobody has answered the requester for 2 working days". */
export function quietWords(q: HdAutomationQuiet | undefined): string {
  if (!q) return "A ticket goes quiet";
  const who = q.waiting_for === "us" ? "Nobody has answered the requester" : q.waiting_for === "requester" ? "The requester hasn't answered" : "Nobody has written";
  return `${who} for ${quietSpan(q)}`;
}

/**
 * A rule that moves a new ticket whatever team it is in already: one an agent picked in New ticket, or its form or
 * mailbox set. True of every such rule that asks nothing about the team; its page says so and offers to limit it.
 */
export function movesPickedTeam(r: { event: string; conditions?: HdAutomationConditions | null; actions?: { team_id?: number } | null }): boolean {
  const c = r.conditions ?? {};
  return r.event === "ticket_created" && !!r.actions?.team_id && !c.team_ids?.length && !(c.more ?? []).some((m) => m.field === "team");
}

/** The conditions a rule has, without how they combine and without "quiet" (which is its When). */
export function hasConditions(c: HdAutomationConditions | null | undefined): boolean {
  return Object.entries(c ?? {}).some(([k, v]) => k !== "match" && k !== "quiet" && (Array.isArray(v) ? v.length > 0 : !!v));
}
