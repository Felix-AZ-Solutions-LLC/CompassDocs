// Assignment rules in plain words (1.44.0), for the Rules page, what a run
// keeps and "Why did this happen?" on a ticket: the same wording as an
// automation's (lib/helpdesk/automations automationsInWords), so one list
// reads as one kind of thing. One batch of lookups for all the rules.
// Server-only.

import "server-only";
import { hq } from "../db-core";
import { checkWords } from "../rule-checks";
import { HD_PRIORITY_LABEL, HD_SOURCE_LABEL, type HdSource } from "../types";
import { HD_ROLE_LABEL } from "../roles-shared";
import { criteriaText, languageName } from "../skills/shared";
import { ANSWER_PREFIX, type HdAssignCondition, type HdAssignmentRule } from "./shared";

export interface AssignmentRuleWords {
  when: string;
  conds: { cond: HdAssignCondition; text: string }[];
  any: boolean;
  then: string[];
}

const values = (c: HdAssignCondition) => (Array.isArray(c.value) ? c.value : c.value ? [c.value] : []);

export async function assignmentRulesInWords(rules: Pick<HdAssignmentRule, "conditions" | "action" | "scope_team_id" | "stop">[]): Promise<AssignmentRuleWords[]> {
  const of = (field: string) => [...new Set(rules.flatMap((r) => (r.conditions?.rules ?? []).filter((c) => c.field === field).flatMap(values)))];
  const teamIds = [...new Set([...of("team").map(Number), ...rules.flatMap((r) => [r.scope_team_id, r.action?.team_id]).filter((x): x is number => !!x)])].filter(Number.isInteger);
  const people = [...new Set(rules.map((r) => r.action?.user_id).filter((x): x is number => !!x))];
  const skillIds = [...new Set(rules.flatMap((r) => r.action?.skills?.skill_ids ?? []))];
  const keys = rules.some((r) => r.conditions?.rules?.some((c) => c.field.startsWith(ANSWER_PREFIX)));
  const names = async (sql: string, ids: unknown[]) => new Map(ids.length ? (await hq<{ id: string; name: string }>(sql, [ids]).catch(() => [])).map((r) => [String(r.id), r.name]) : []);
  const [teams, types, integrations, users, skills, forms] = await Promise.all([
    names("SELECT id::text AS id, name FROM hd_teams WHERE id = ANY($1::int[])", teamIds),
    names("SELECT id::text AS id, title AS name FROM hd_request_types WHERE id::text = ANY($1::text[])", of("request_type")),
    names("SELECT id::text AS id, name FROM hd_integrations WHERE id::text = ANY($1::text[])", of("integration")),
    names("SELECT id::text AS id, COALESCE(NULLIF(name, ''), username) AS name FROM users WHERE id = ANY($1::int[])", people),
    names("SELECT id::text AS id, name FROM hd_skills WHERE id = ANY($1::int[])", skillIds),
    keys ? hq<{ form: { key?: string; label?: string }[] }>("SELECT form FROM hd_request_types ORDER BY position, title") : Promise.resolve([]),
  ]);
  const labels = new Map<string, string>();
  for (const f of forms.flatMap((t) => (Array.isArray(t.form) ? t.form : []))) if (f?.key && !labels.has(f.key)) labels.set(f.key, f.label || f.key);
  const nameOf = (field: string, v: string): string | undefined =>
    field === "team"
      ? (teams.get(v) ?? `team ${v}`)
      : field === "request_type"
        ? (types.get(v) ?? `request type ${v}`)
        : field === "integration"
          ? integrations.get(v)
          : field === "language"
            ? languageName(v)
            : field === "priority"
              ? HD_PRIORITY_LABEL[v as keyof typeof HD_PRIORITY_LABEL]
              : field === "source"
                ? HD_SOURCE_LABEL[v as HdSource]
                : undefined;
  const LABEL: Record<string, string> = {
    source: "the way in",
    request_type: "the request type",
    team: "the team",
    priority: "the priority",
    category: "the category",
    subject: "the subject",
    body: "the message",
    text: "the subject or message",
  };
  const words = (c: HdAssignCondition) => {
    const key = c.field.startsWith(ANSWER_PREFIX) ? c.field.slice(ANSWER_PREFIX.length) : null;
    return checkWords(c, nameOf, key !== null ? `the answer to "${labels.get(key) ?? key}"` : LABEL[c.field]);
  };
  return rules.map((r) => {
    const a = r.action ?? { assign: "team_mode" };
    const then: string[] = [];
    if (a.team_id) then.push(`move it to ${teams.get(String(a.team_id)) ?? `team ${a.team_id}`}`);
    if (a.set_priority) then.push(a.set_priority === "from_severity" ? "take the priority from the alert's severity" : `set the priority to ${HD_PRIORITY_LABEL[a.set_priority]}`);
    if (a.add_tags?.length) then.push(`add the ${a.add_tags.length === 1 ? "tag" : "tags"} ${a.add_tags.join(", ")}`);
    const senior = a.min_role ? `, ${HD_ROLE_LABEL[a.min_role].toLowerCase()} or above` : "";
    if (a.assign === "user") then.push(`assign it to ${users.get(String(a.user_id)) ?? "someone"}`);
    else if (a.assign === "skills" && a.skills) {
      const who = criteriaText(a.skills, (id) => skills.get(String(id)) ?? "a deleted skill") || "has the right skills";
      then.push(`give it to someone who ${who}${senior} (nobody free: ${a.skills.fallback === "queue" ? "it waits in the queue" : "the team's turn"})`);
    } else if (a.assign === "round_robin_in_team") then.push(`give it to the next person in the team, in turn${senior}`);
    else if (a.assign === "load_balanced_in_team") then.push(`give it to the least busy person in the team${senior}`);
    else if (a.assign === "on_call") then.push("give it to who is on call");
    else if (a.assign === "leave_unassigned") then.push("leave it in the queue");
    else then.push(`share it out the way the team does${senior}`);
    if (r.stop) then.push("stop here");
    const conds = (r.conditions?.rules ?? []).map((c) => ({ cond: c, text: words(c) }));
    return {
      when: r.scope_team_id ? `A ticket is created for ${teams.get(String(r.scope_team_id)) ?? `team ${r.scope_team_id}`}` : "A ticket is created",
      conds,
      any: r.conditions?.match === "any",
      then,
    };
  });
}
