"use client";

// What the Rules pages read (1.44.0): the list as this person sees it, and
// for someone who may change rules, the stored rules and what the pickers
// offer. A team lead gets the list alone: the other two answers are for
// people who manage rules, and the server refuses them.

import { useCallback, useEffect, useState } from "react";
import { HD_DETECTABLE_LANGUAGES, languageOptions } from "@/lib/helpdesk/skills/shared";
import type { HdAssignmentRule } from "@/lib/helpdesk/assignment/shared";
import type { RulesAnswer } from "@/lib/helpdesk/rules-page-shared";
import type { HdAutomation, HdMacro } from "@/lib/helpdesk/types";
import { getJson, listOf } from "../api";
import type { AssignmentChoices } from "../assignment/data";
import { checklistNames } from "../checklists/ChecklistPicker";
import type { RuleField } from "../settings/AutomationBodyFields";
import { NO_NAMES, type RuleNames } from "./rule-draft";

export function useRules() {
  const [data, setData] = useState<RulesAnswer | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(
    () =>
      getJson<RulesAnswer>("/api/helpdesk/admin/rules", "Couldn't load the rules.")
        .then((d) => {
          setData(d);
          setError("");
          return d;
        })
        .catch((e: Error) => {
          setError(e.message);
          return null;
        }),
    []
  );
  useEffect(() => void load(), [load]);
  return { data, error, load };
}

export type AutomationRow = HdAutomation & { in_words?: { when: string; if: string[]; then: string[] }; draft_in_words?: { when: string; if: string[]; then: string[] } | null; can_edit?: boolean };

export interface AutomationsAnswer {
  automations: AutomationRow[];
  events: Record<string, string>;
  people: { id: number; name: string; team_ids: number[]; all_teams: boolean }[];
  macros: { id: number; title: string }[];
  requesters: { id: number; name: string }[];
  integrations: { id: number; name: string }[];
  languages: { code: string; name: string }[];
  form_fields: { key: string; label: string }[];
  fields: RuleField[];
}

export const getAutomations = () => getJson<AutomationsAnswer>("/api/helpdesk/admin/automations", "Couldn't load the rule.");
export const getAssignmentRules = () => getJson<{ rules: HdAssignmentRule[]; choices: AssignmentChoices }>("/api/helpdesk/admin/assignment/rules", "Couldn't load the rule.");
/** The macros this person manages, for the picker. Without them it still shows the ones rules send. */
export const getMacros = () => getJson("/api/helpdesk/admin/macros").then((d) => listOf<HdMacro>(d, "macros").map((m) => ({ id: m.id, title: m.title }))).catch(() => []);

/** The library's checklists by name, for the chip. Without them the chip says so and the picker tells why. */
export const getChecklists = () => checklistNames().catch(() => []);

/** The choices of both kinds of rule as one set of names. */
export function namesOf(autos: AutomationsAnswer | null, assign: AssignmentChoices | null, macros: { id: number; title: string }[], teams: { id: number; name: string }[], types: { id: number; name: string }[], checklists: { id: number; name: string }[] = []): RuleNames {
  const langs = assign?.languages ?? autos?.languages ?? [];
  const more = (autos?.macros ?? []).filter((m) => !macros.some((x) => x.id === m.id));
  return {
    ...NO_NAMES,
    teams: assign?.teams ?? teams,
    types: assign?.request_types ?? types,
    integrations: assign?.integrations ?? autos?.integrations ?? [],
    // The ticket's language: the workspace's, and the ones the detector knows.
    languages: languageOptions([...new Set([...langs.map((l) => l.code), ...HD_DETECTABLE_LANGUAGES])]),
    form_fields: assign?.form_fields ?? autos?.form_fields ?? [],
    macros: [...macros, ...more],
    checklists,
    skills: assign?.skills ?? [],
  };
}
