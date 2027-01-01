"use client";

// /desk/settings/rules/<key> (1.44.0): one rule, written as a plain sentence
// (./RuleSentence), with what it would do and what it did beside it
// (./RuleSide). "new" starts from a recipe (?recipe=), a copy of another
// rule (?copy=a12) or nothing. One editor for both kinds of rule: an
// assignment rule is the one whose When reads "A ticket is created, and
// needs an owner", which is settled when it is first saved.
//
// Drafts from Claude (1.20.16) open here: a new one is off and unpublished
// until a person presses Publish rule, and changes to a running rule show in
// its place with Discard changes and Publish changes; the rule runs as it was
// meanwhile. Publishing names the draft the page showed (draft_at), so a
// newer one is refused, never published unseen.
//
// Someone who may look but not change (a team lead) gets the same page to
// read. The server holds that line; this only follows it.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, ListOrdered, Trash2 } from "lucide-react";
import { Button } from "@/components/Button";
import { CARD_CLASS } from "@/components/Card";
import { confirmDialog } from "@/components/Dialog";
import { EmptyState, Field, FormError, TextInput } from "@/components/form";
import { MoreMenu } from "@/components/MoreMenu";
import { PageHeader } from "@/components/PageHeader";
import { PageContainer } from "@/components/PageWidth";
import { LoadingRow } from "@/components/Spinner";
import { toast } from "@/components/Toasts";
import { copyName } from "@/lib/copy-name";
import { useLeaveGuard, useUnsavedChanges } from "@/lib/use-unsaved";
import { waitsForReview } from "@/lib/helpdesk/claude-drafts-shared";
import type { HdAssignmentRule } from "@/lib/helpdesk/assignment/shared";
import { movesPickedTeam } from "@/lib/helpdesk/rule-checks";
import { RULES_HREF, parseRuleKey, ruleHref, type RuleDisagreement, type RuleRow, type RulesAnswer } from "@/lib/helpdesk/rules-page-shared";
import type { HdAutomation } from "@/lib/helpdesk/types";
import { sendJson } from "../api";
import { useRequestTypes, useTeams } from "../admin-data";
import type { AssignmentChoices } from "../assignment/data";
import { ClaudeDraftStrip } from "../settings/ClaudeDraftStrip";
import { deptPayload, deptValue, deskDepartmentsChanged, useDeskDepartmentChoices } from "../settings/DeskDepartmentField";
import { toastDeletedSetting } from "../settings/DeletedSettings";
import { DisagreeNotes, MovesPickedTeam, RecipeCards, RuleToRead } from "./RuleParts";
import { RuleSentence, type RuleChoices } from "./RuleSentence";
import { HistoryCard, TryCard, askOf, type Ask } from "./RuleSide";
import { RECIPES, asKind, assignmentPayload, automationActions, automationConditions, canLimitToNoTeam, draftOfAssignment, draftOfAutomation, emptyDraft, fieldChoices, firstProblem, onlyWithNoTeam, suggestedName, type Recipe, type RuleDraft } from "./rule-draft";
import { getAssignmentRules, getAutomations, getChecklists, getMacros, namesOf, useRules, type AutomationRow, type AutomationsAnswer } from "./use-rules";

const BACK = { href: RULES_HREF, label: "Rules" };

export function RuleEditor({ ruleKey }: { ruleKey: string }) {
  const { data, error, load } = useRules();
  const row = data?.rules.find((r) => r.key === ruleKey);
  // (A later refresh that fails leaves the rule being written where it is.)
  if (!data)
    return (
      <PageContainer>
        <PageHeader back={BACK} icon={<ListOrdered />} title="Rule" />
        {error ? <p className="notice-error rounded-lg border px-3 py-2 text-sm">{error}</p> : <LoadingRow className="py-10" />}
      </PageContainer>
    );
  const isNew = ruleKey === "new";
  if (!isNew && !row)
    return (
      <PageContainer>
        <PageHeader back={BACK} icon={<ListOrdered />} title="Rule" />
        <EmptyState icon={<ListOrdered />} title="This rule isn't here" body="It was deleted, or it is one you can't open." action={{ href: RULES_HREF, label: "See every rule" }} />
      </PageContainer>
    );
  if (row && !row.can_edit) return <ReadRule row={row} data={data} />;
  if (isNew && !data.may.automation && !data.may.assignment)
    return (
      <PageContainer>
        <PageHeader back={BACK} icon={<ListOrdered />} title="New rule" />
        <EmptyState icon={<ListOrdered />} title="You can look, not change" body="Someone who manages rules can write one for your team." action={{ href: RULES_HREF, label: "See the rules" }} />
      </PageContainer>
    );
  return <EditRule ruleKey={ruleKey} row={row} data={data} reload={load} />;
}

const placeOf = (row: RuleRow, data: RulesAnswer) => `Rule ${data.rules.indexOf(row) + 1} of ${data.rules.length} · ${!row.published ? "a draft, off" : row.on ? "on" : "off"}`;

function ReadRule({ row, data }: { row: RuleRow; data: RulesAnswer }) {
  return (
    <PageContainer>
      <PageHeader back={BACK} icon={<ListOrdered />} title={row.name} subtitle={`${placeOf(row, data)}. You can look, not change.`} />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="space-y-3">
          <RuleToRead words={row.words} />
          {row.moves_picked_team && <MovesPickedTeam />}
          <DisagreeNotes found={row.disagree} />
        </div>
        <HistoryCard ruleKey={row.key} />
      </div>
    </PageContainer>
  );
}

interface Stored {
  autos: AutomationsAnswer | null;
  assign: { rules: HdAssignmentRule[]; choices: AssignmentChoices } | null;
  macros: { id: number; title: string }[];
  checklists: { id: number; name: string }[];
}

/** The rule as its page starts, before anyone touches it. */
function start(ruleKey: string, s: Stored, data: RulesAnswer): { draft: RuleDraft; recipe: string | null; copy: boolean } | null {
  const of = (key: string): RuleDraft | null => {
    const k = parseRuleKey(key);
    if (k?.kind === "assignment") {
      const r = s.assign?.rules.find((x) => x.id === k.id);
      return r ? draftOfAssignment(r) : null;
    }
    const a = k && s.autos?.automations.find((x) => x.id === k.id);
    if (!a) return null;
    // Changes from Claude show in place of the rule as it runs, on its own page; a copy is of the rule as it runs.
    const shown = key === ruleKey && a.published !== false && a.draft ? { ...a, ...a.draft } : a;
    return draftOfAutomation(shown, deptValue(a.desk_department_id));
  };
  if (ruleKey !== "new") {
    const draft = of(ruleKey);
    return draft && { draft, recipe: null, copy: false };
  }
  const q = new URLSearchParams(window.location.search);
  const from = of(q.get("copy") ?? "");
  if (from) return { draft: { ...from, name: copyName(from.name, data.rules.map((r) => r.name)) }, recipe: null, copy: true };
  const recipe = RECIPES.find((r) => r.key === q.get("recipe"));
  return { draft: recipe ? { ...emptyDraft(recipe.kind), ...recipe.make() } : emptyDraft(data.may.automation ? "automation" : "assignment"), recipe: recipe?.key ?? null, copy: false };
}

function EditRule({ ruleKey, row, data, reload }: { ruleKey: string; row: RuleRow | undefined; data: RulesAnswer; reload: () => Promise<RulesAnswer | null> }) {
  const router = useRouter();
  const isNew = ruleKey === "new";
  const { may } = data;
  const [stored, setStored] = useState<Stored | null>(null);
  const [draft, setDraft] = useState<RuleDraft | null>(null);
  const [recipe, setRecipe] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [saveError, setSaveError] = useState("");
  const [disagree, setDisagree] = useState<RuleDisagreement[]>(row?.disagree ?? []);
  const { teams } = useTeams();
  const { types } = useRequestTypes();
  const depts = useDeskDepartmentChoices("automations");

  const read = useCallback(
    () => Promise.all([may.automation ? getAutomations() : null, may.assignment ? getAssignmentRules() : null, getMacros(), getChecklists()]).then(([autos, assign, macros, checklists]): Stored => ({ autos, assign, macros, checklists })),
    [may.automation, may.assignment]
  );
  const firstData = useRef(data);
  const begin = useCallback(
    async (gone: () => boolean = () => false) => {
      const s = await read();
      // (An answer that comes late never replaces what is being written.)
      if (gone()) return;
      const at = start(ruleKey, s, firstData.current);
      setStored(s);
      if (!at) return setError("This rule couldn't be opened. Someone may have deleted it just now.");
      setDraft(at.draft);
      if (at.recipe || at.copy) setRecipe(at.recipe ?? "copy");
    },
    [read, ruleKey]
  );
  useEffect(() => {
    let gone = false;
    begin(() => gone).catch((e: Error) => !gone && setError(e.message));
    return () => {
      gone = true;
    };
  }, [begin]);

  // A new rule starts in the person's own desk department, known once the departments have loaded.
  const startDept = depts ? deptValue(depts.default_id) : null;
  useEffect(() => {
    if (isNew && startDept !== null && recipe !== "copy") setDraft((d) => d && (d.dept === "" || d.dept === "all" ? { ...d, dept: startDept } : d));
  }, [isNew, startDept, stored, recipe]);

  const snapshot = JSON.stringify(draft);
  const unsaved = useUnsavedChanges(snapshot);
  useLeaveGuard(true, unsaved.hasUnsavedChanges);
  const change = (next: RuleDraft) => {
    unsaved.markDirty();
    setSaveError("");
    setDraft(next);
  };

  const names = useMemo(
    () => namesOf(stored?.autos ?? null, stored?.assign?.choices ?? null, stored?.macros ?? [], (teams ?? []).map((t) => ({ id: t.id, name: t.name })), (types ?? []).map((t) => ({ id: t.id, name: t.title })), stored?.checklists ?? []),
    [stored, teams, types]
  );
  const kind = draft?.kind ?? "automation";
  const people = kind === "assignment" ? (stored?.assign?.choices.agents ?? []) : (stored?.autos?.people ?? []);
  const withPeople = { ...names, people };
  const fields = fieldChoices(kind, withPeople);

  // The fields a rule may copy into: its desk department's teams' and all teams' (All departments: any). One it names
  // already that isn't offered (archived, another department's) is listed by name so it can be changed.
  const ruleDept = draft ? deptPayload(draft.dept) : null;
  const allFields = stored?.autos?.fields ?? [];
  const copyFields = allFields.filter((f) => !f.archived && (ruleDept === null || f.all_teams || f.team_ids.some((id) => (teams ?? []).find((t) => t.id === id)?.desk_department_id === ruleDept)));
  for (const c of draft?.copies ?? []) {
    const f = c.field_key ? allFields.find((y) => y.key === c.field_key) : undefined;
    if (f && !copyFields.some((o) => o.key === f.key)) copyFields.push({ ...f, label: `${f.label} (${f.archived ? "archived" : "not a field of this department's teams"})` });
  }
  const choices: RuleChoices = {
    names: withPeople,
    fields,
    events: stored?.autos?.events ?? { ticket_created: "A ticket is created" },
    depts,
    people,
    languages: stored?.assign?.choices.languages ?? stored?.autos?.languages ?? [],
    requesters: stored?.autos?.requesters ?? [],
    copyFields,
  };

  const problem = draft && firstProblem(draft, fields);
  const movesPicked = draft?.kind === "automation" && movesPickedTeam({ event: draft.event, conditions: automationConditions(draft, fields), actions: { team_id: draft.acts.includes("team") ? (draft.team ?? undefined) : undefined } });
  const existing: AutomationRow | undefined = row?.kind === "automation" ? stored?.autos?.automations.find((a) => a.id === row.id) : undefined;
  const claude = existing && waitsForReview({ published: existing.published !== false, draft: existing.draft }) ? existing : null;
  const changesWaiting = !!claude && claude.published !== false;

  // What the two "try" addresses are asked: the rule as the page shows it.
  let ask: Ask | null = null;
  if (draft?.kind === "assignment") {
    const p = assignmentPayload(draft, fields);
    ask = { url: "/api/helpdesk/admin/assignment/rules/try", body: { ...p, ...(row ? { id: row.id } : {}) }, about: JSON.stringify(p) };
  } else if (draft) {
    const actions = automationActions(draft);
    const p = { event: draft.event, conditions: automationConditions(draft, fields), ...(Object.keys(actions).length ? { actions } : {}) };
    ask = { url: "/api/helpdesk/admin/automations/try", body: { ...p, desk_department_id: ruleDept, ...(row ? { id: row.id } : {}) }, about: JSON.stringify(p) };
  }
  const ready = !!ask && (!problem || problem.at === "then");
  const askKey = ready ? JSON.stringify(ask!.body) : "";
  const askNow = useRef(ask);
  askNow.current = ask;
  // Said while the rule is written: another rule that is on sets the same thing to something else.
  useEffect(() => {
    if (!askKey) return;
    let on = true;
    const t = setTimeout(() => {
      askOf(askNow.current!, { only_check: true })
        .then((r) => on && setDisagree(r.disagree ?? []))
        .catch(() => {});
    }, 500);
    return () => {
      on = false;
      clearTimeout(t);
    };
  }, [askKey]);

  const name = draft ? draft.name.trim() || suggestedName(draft, fields, withPeople) : "";

  async function save(how: "save" | "on" | "off" | "draft" | "publish") {
    if (!draft || !ask) return;
    setTried(true);
    setSaveError("");
    if (problem) {
      setOpen(problem.at === "then" ? null : problem.at);
      return;
    }
    setBusy(how);
    const at = snapshot;
    try {
      let key = ruleKey;
      let notices: string[] = [];
      if (draft.kind === "assignment") {
        const payload = { name, ...assignmentPayload(draft, fields) };
        if (row) await sendJson(`/api/helpdesk/admin/assignment/rules/${row.id}`, "PATCH", payload, "Couldn't save the rule.");
        else key = `r${(await sendJson<{ rule: { id: number } }>("/api/helpdesk/admin/assignment/rules", "POST", { ...payload, enabled: how === "on" ? 1 : 0 }, "Couldn't create the rule.")).rule.id}`;
      } else {
        const payload = { name, event: draft.event, conditions: automationConditions(draft, fields), actions: automationActions(draft), desk_department_id: ruleDept };
        const publishing = how === "publish" && claude ? { [changesWaiting ? "publish_draft" : "publish"]: true, draft_at: claude.draft_at } : {};
        if (row) notices = (await sendJson<{ notices?: string[] }>(`/api/helpdesk/admin/automations/${row.id}`, "PATCH", { ...payload, ...publishing }, "Couldn't save the rule.")).notices ?? [];
        else key = `a${(await sendJson<{ automation: HdAutomation }>("/api/helpdesk/admin/automations", "POST", { ...payload, active: how === "on" ? 1 : 0 }, "Couldn't create the rule.")).automation.id}`;
        deskDepartmentsChanged();
      }
      unsaved.markClean(at);
      const done = {
        save: "Rule saved.",
        on: "Rule saved. It's on.",
        off: "Rule saved. It's off: turn it on when you're ready.",
        draft: "Draft saved. It stays off.",
        publish: changesWaiting ? "Changes published. The rule runs with them now." : "Rule published and switched on.",
      }[how];
      // With what the save changed by itself (a deleted team the rule no longer moves tickets to).
      toast("ok", [done, ...notices].join(" "));
      if (isNew) return router.replace(ruleHref(key));
      setOpen(null);
      setTried(false);
      await reload();
      await begin();
    } catch (e) {
      setSaveError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function toggle() {
    if (!row) return;
    setBusy("toggle");
    try {
      if (row.kind === "automation") await sendJson(`/api/helpdesk/admin/automations/${row.id}`, "PATCH", { active: row.on ? 0 : 1 }, "Couldn't change the rule.");
      else await sendJson(`/api/helpdesk/admin/assignment/rules/${row.id}`, "PATCH", { enabled: row.on ? 0 : 1 }, "Couldn't change the rule.");
      toast("ok", row.on ? `${row.name} is off.` : `${row.name} is on.`);
      await reload();
    } catch (e) {
      toast("error", (e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!row) return;
    const leave = () => {
      unsaved.markClean(snapshot);
      router.push(RULES_HREF);
    };
    if (await deleteRule(row, () => undefined)) leave();
  }

  /** Drop a new draft, or the changes waiting beside a rule that runs (it stays as it is). */
  async function discard() {
    if (!claude) return;
    if (!changesWaiting && (await confirmDialog({ title: `Discard the draft ${claude.name}?`, body: "It was never published, so it never ran.", confirmLabel: "Discard draft", danger: true })) !== true) return;
    setBusy("discard");
    try {
      if (changesWaiting) await sendJson(`/api/helpdesk/admin/automations/${claude.id}`, "PATCH", { discard_draft: true, draft_at: claude.draft_at }, "Couldn't discard the changes.");
      else await sendJson(`/api/helpdesk/admin/automations/${claude.id}`, "DELETE", undefined, "Couldn't discard the draft.");
      unsaved.markClean(snapshot);
      toast("ok", changesWaiting ? "Changes discarded. The rule runs as it did." : "Draft discarded. It's under Recently deleted for 30 days.");
      if (!changesWaiting) return router.push(RULES_HREF);
      await reload();
      await begin();
    } catch (e) {
      setSaveError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const pick = (r: Recipe) => {
    setRecipe(r.key);
    const next = { ...emptyDraft(r.kind), ...r.make(), dept: draft?.dept ?? "" };
    setDraft(next);
    // The first thing the recipe leaves open is what to fill in.
    setOpen(firstProblem(next, fieldChoices(r.kind, withPeople))?.at ?? null);
  };
  const askedRecipe = useRef(false);
  useEffect(() => {
    if (askedRecipe.current || !isNew || !draft || !recipe || recipe === "copy") return;
    askedRecipe.current = true;
    setOpen(firstProblem(draft, fields)?.at ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when a recipe's rule is first shown
  }, [isNew, draft, recipe]);

  const buttons = !draft ? null : claude ? (
    changesWaiting ? (
      <>
        <Button variant="secondary" busy={busy === "discard"} disabled={!!busy} onClick={discard}>
          Discard changes
        </Button>
        <Button busy={busy === "publish"} disabled={!!busy} onClick={() => save("publish")}>
          Publish changes
        </Button>
      </>
    ) : (
      <>
        <Button variant="ghost" className="hover-danger" busy={busy === "discard"} disabled={!!busy} onClick={discard}>
          Discard draft
        </Button>
        <Button variant="secondary" busy={busy === "draft"} disabled={!!busy} onClick={() => save("draft")}>
          Save draft
        </Button>
        <Button busy={busy === "publish"} disabled={!!busy} onClick={() => save("publish")}>
          Publish rule
        </Button>
      </>
    )
  ) : isNew ? (
    <>
      <Button variant="secondary" busy={busy === "off"} disabled={!!busy} onClick={() => save("off")}>
        Save, keep off
      </Button>
      <Button busy={busy === "on"} disabled={!!busy} onClick={() => save("on")}>
        Save and turn on
      </Button>
    </>
  ) : (
    <>
      <Button variant="secondary" busy={busy === "toggle"} disabled={!!busy} onClick={toggle}>
        {row!.on ? "Turn off" : "Turn on"}
      </Button>
      <Button busy={busy === "save"} disabled={!!busy} onClick={() => save("save")}>
        Save
      </Button>
    </>
  );

  return (
    <PageContainer>
      <PageHeader
        back={BACK}
        icon={<ListOrdered />}
        title={isNew ? "New rule" : (row?.name ?? "Rule")}
        subtitle={row ? placeOf(row, data) : "Say when it runs, what it looks for and what it does."}
        actions={
          <>
            {buttons}
            {row && !claude && (
              <MoreMenu
                name={row.name}
                variant="bordered"
                size="md"
                items={[
                  { key: "copy", label: "Duplicate", icon: <Copy />, href: `${ruleHref("new")}?copy=${row.key}` },
                  { key: "delete", label: "Delete", icon: <Trash2 />, danger: true, onClick: remove },
                ]}
              />
            )}
          </>
        }
      />
      {error && <p className="notice-error mb-4 rounded-lg border px-3 py-2 text-sm">{error}</p>}
      {!draft && !error && <LoadingRow className="py-10" />}
      {draft && ask && (
        <>
          {isNew && !recipe && !unsaved.dirty && (
            <section aria-label="Start from a ready-made rule" className="mb-5">
              <p className="mb-2 text-sm text-slate-600">Start from one of these, or write your own below.</p>
              <RecipeCards may={may} onPick={pick} />
            </section>
          )}
          {claude && (
            <ClaudeDraftStrip changes={changesWaiting} askedBy={claude.draft_by_name ?? ""} at={claude.draft_at ?? null} className="mb-4">
              <p>{changesWaiting ? "The changes are below. The rule keeps running as it is until you publish them." : "It is below. It is off and runs on no ticket until you publish it. Publishing switches it on."}</p>
              {/* Everything the draft would do, in full: a chip is shorter than what stands behind it. */}
              {(changesWaiting ? claude.draft_in_words : claude.in_words) && <WholeRule words={(changesWaiting ? claude.draft_in_words : claude.in_words)!} />}
            </ClaudeDraftStrip>
          )}
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
            <div className="min-w-0 space-y-3">
              <div className={`${CARD_CLASS} px-4 py-3`}>
                <Field label="Name" help={draft.name.trim() || !name ? undefined : "Left empty, it is called this."}>
                  <TextInput value={draft.name} onChange={(e) => change({ ...draft, name: e.target.value })} maxLength={120} placeholder={name || "Payroll goes to HR"} />
                </Field>
              </div>
              <RuleSentence
                draft={draft}
                onChange={change}
                choices={choices}
                open={open}
                onOpen={setOpen}
                tried={tried}
                problem={problem}
                onKind={isNew && may.assignment && may.automation ? (k) => change(asKind(draft, k, fieldChoices(k, withPeople))) : undefined}
              />
              {movesPicked && <MovesPickedTeam onLimit={canLimitToNoTeam(draft) ? () => change(onlyWithNoTeam(draft)) : undefined} />}
              <DisagreeNotes found={disagree} />
              <FormError>{saveError}</FormError>
            </div>
            <div className="space-y-4">
              <TryCard ask={ask} blocked={ready ? undefined : "Finish the rule first, then see which of your tickets it would meet."} />
              {row && row.published && <HistoryCard ruleKey={row.key} />}
            </div>
          </div>
        </>
      )}
    </PageContainer>
  );
}

/** A drafted rule in plain words, read-only, as the server describes it. */
function WholeRule({ words }: { words: { when: string; if: string[]; then: string[] } }) {
  return (
    <div className="mt-2 rounded-lg border border-slate-200 bg-surface px-3 py-2" data-testid="rule-summary">
      <p className="text-xs font-semibold text-slate-700">What this rule will do</p>
      <ul aria-label="What this rule will do" className="mt-1 space-y-0.5 text-xs text-slate-700 [overflow-wrap:anywhere]">
        <li>When {words.when.charAt(0).toLowerCase() + words.when.slice(1)}</li>
        <li>If {words.if.join(", and ")}</li>
        {words.then.map((t, i) => (
          <li key={i}>
            {i === 0 ? "Then " : "and "}
            {t}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Delete a rule: an automation goes to Recently deleted for 30 days, an assignment rule asks first. True when it is gone. */
export async function deleteRule(r: RuleRow, after: () => void): Promise<boolean> {
  try {
    if (r.kind === "automation") {
      const d = await sendJson<{ kept?: number }>(`/api/helpdesk/admin/automations/${r.id}`, "DELETE", undefined, "Couldn't delete the rule.");
      toastDeletedSetting("automation", r.name, d.kept, after);
    } else {
      if ((await confirmDialog({ title: `Delete ${r.name}?`, body: "Tickets it already gave out keep their owner. This cannot be undone.", confirmLabel: "Delete rule", danger: true })) !== true) return false;
      await sendJson(`/api/helpdesk/admin/assignment/rules/${r.id}`, "DELETE", undefined, "Couldn't delete the rule.");
      toast("ok", "Rule deleted.");
    }
    return true;
  } catch (e) {
    toast("error", (e as Error).message);
    return false;
  }
}
