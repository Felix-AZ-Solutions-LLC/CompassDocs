"use client";

// Settings → Automations: simple "When … If … Then …" rules, run in order
// (first to last) on ticket events. A list with an on/off switch per rule,
// Move up / Move down, Edit… and Delete…; New rule opens the editor in a
// dialog. Conditions are all optional (none = every ticket); a rule needs
// at least one action.
//
// 1.20.16: drafts from Claude. A new rule Claude drafted is off and
// unpublished (a "Draft from Claude" chip, no Turn on): its dialog opens with
// the dashed draft strip and Discard draft / Save draft / Publish rule
// (publishing switches it on). Changes Claude proposed to a running rule
// ("Changes from Claude") open in the dialog in place of the live rule, with
// Discard changes / Publish changes; until then the rule runs as it is.
// ?id=<rule> opens that rule (the links Claude hands out).
// Review fixes: the dialog shows and edits every action a rule can carry
// (Assign to, Notify one person by name, a shared macro by name even when the
// reviewer can't manage it), and a draft's strip lists "What this rule will
// do" from the server's plain words (every trigger, condition and action).
// 1.20.23: each rule is in a desk department (or All departments, a desk
// Admin's choice) and runs on that department's tickets: the dialog's Desk
// department field, the list's filter and chip. Rules the person doesn't
// manage show without controls; Move up / Move down swap their own rules only.
// 1.20.33: the subject and the body (./AutomationBodyFields): under If, "Subject
// and body" phrases and a closed "Advanced: patterns" with a Try it box; under
// Then, "Change the requester" (to a person, or from the message with the
// required "Only for messages from") and "Copy a value into a field" (into a
// custom field of the rule's desk department's teams, or a tag).

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowDownToLine, ArrowUp, ArrowUpToLine, Bot, Copy, FlaskConical, ListOrdered, Pencil, Plus, Trash2, TriangleAlert, X } from "lucide-react";
import { Button, iconButtonClass } from "@/components/Button";
import { Card } from "@/components/Card";
import { Chip, chipClass } from "@/components/Chip";
import { EmptyState, Field, FormError, SectionEmpty, Select, TextInput, Textarea } from "@/components/form";
import { Modal } from "@/components/Modal";
import { MoreMenu } from "@/components/MoreMenu";
import { PageHeader } from "@/components/PageHeader";
import { PageContainer } from "@/components/PageWidth";
import { LoadingRow } from "@/components/Spinner";
import { confirmDialog, promptDialog } from "@/components/Dialog";
import { RelativeTime } from "@/components/RelativeTime";
import { toast } from "@/components/Toasts";
import {
  HD_PRIORITIES,
  HD_PRIORITY_LABEL,
  HD_SOURCES,
  HD_SOURCE_LABEL,
  HD_STATUSES,
  HD_STATUS_LABEL,
  type HdAutomation,
  type HdAutomationActions,
  type HdAutomationConditions,
  type HdAutomationEvent,
  type HdMacro,
  type HdPriority,
  type HdSource,
  type HdStatus,
} from "@/lib/helpdesk/types";
import { getJson, listOf, sendJson } from "../api";
import { useRequestTypes, useTeams } from "../admin-data";
import { CategoryChecks, type CategoryPairs } from "../categories/CategoryChecks";
import { CategoryFields } from "../categories/CategoryFields";
import { draftChipLabel, waitsForReview } from "@/lib/helpdesk/claude-drafts-shared";
import { ClaudeDraftStrip } from "./ClaudeDraftStrip";
import {
  ALL_DEPTS,
  DeskDepartmentChip,
  DeskDepartmentFilter,
  DeskDepartmentSelect,
  byDeskDepartment,
  deptPayload,
  deptValue,
  deskDepartmentsChanged,
  useDeskDepartmentChoices, useDeskDepartmentFilter,
} from "./DeskDepartmentField";
import { ChecklistField } from "../checklists/ChecklistPicker";
import { DeletedSettings, toastDeletedSetting } from "./DeletedSettings";
import { TryRule, TryRuleDialog } from "./TryRule";
import { keywordHelp, notInTeam, placeAmong, ruleRunWords, ruleSentence, type RuleRuns, type RuleWords } from "./rule-list";
import { moveTo } from "@/lib/helpdesk/checklists-shared";
import { copyName } from "@/lib/copy-name";
import type { HdDeskDepartmentChoices } from "@/lib/helpdesk/desk-departments-shared";
import {
  CopyValuesAction,
  RequesterAction,
  SubjectBodyConditions,
  bodyConditionsDraft,
  bodyConditionsOf,
  copyDrafts,
  copyValuesOf,
  requesterActionsOf,
  requesterDraft,
  REQUESTER_EVENTS,
  type BodyConditionsDraft,
  type CopyDraft,
  type RequesterDraft,
  type RuleField,
} from "./AutomationBodyFields";

/** 1.20.16: a rule as GET lists it, with its plain words (and its draft's). 1.20.23: can_edit (its desk department is one the person manages). */
type RuleRow = HdAutomation & { in_words?: RuleWords; draft_in_words?: RuleWords | null; can_edit?: boolean; runs?: RuleRuns | null };
/** 1.40.0: with the teams each may be given tickets of. */
type RulePerson = { id: number; name: string; team_ids: number[]; all_teams: boolean };

const EVENT_FALLBACK: Record<HdAutomationEvent, string> = {
  ticket_created: "A ticket is created",
  ticket_updated: "A ticket is updated",
  requester_message: "The requester sends a message",
  sla_nearing: "An SLA target is close",
  sla_breached: "An SLA target is missed",
};

export function AutomationsSettings() {
  const [rows, setRows] = useState<RuleRow[] | null>(null);
  const [events, setEvents] = useState<Record<string, string>>(EVENT_FALLBACK);
  // 1.20.16 review fix: who a rule may assign or notify (desk agents), and the names of the macros rules send.
  const [people, setPeople] = useState<RulePerson[]>([]);
  const [ruleMacros, setRuleMacros] = useState<{ id: number; title: string; shared: boolean }[]>([]);
  // 1.20.33: the people rules make the requester (by name), and the custom fields rules can copy into.
  const [requesters, setRequesters] = useState<{ id: number; name: string }[]>([]);
  const [fields, setFields] = useState<RuleField[]>([]);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<RuleRow | "new" | null>(null);
  const [copying, setCopying] = useState<RuleRow | null>(null);
  const [trying, setTrying] = useState<RuleRow | null>(null);
  const [busy, setBusy] = useState(false);
  const asked = useRef(false);
  const { teams } = useTeams();
  const { types } = useRequestTypes();
  // 1.20.23: rules by desk department (settings/DeskDepartmentField).
  const depts = useDeskDepartmentChoices("automations");
  const [deptFilter, setDeptFilter] = useDeskDepartmentFilter(depts);
  const shown = rows ? byDeskDepartment(rows, deptFilter) : null;
  const mine = (rows ?? []).filter((r) => r.can_edit !== false).map((r) => r.id);

  const load = () =>
    getJson<{
      automations: RuleRow[];
      events?: Record<string, string>;
      people?: RulePerson[];
      macros?: { id: number; title: string; shared: boolean }[];
      requesters?: { id: number; name: string }[];
      fields?: RuleField[];
    }>(
      "/api/helpdesk/admin/automations",
      "Couldn't load the automations."
    )
      .then((d) => {
        const list = listOf<RuleRow>(d, "automations");
        setRows(list);
        if (d.events) setEvents(d.events);
        setPeople(Array.isArray(d.people) ? d.people : []);
        setRuleMacros(Array.isArray(d.macros) ? d.macros : []);
        setRequesters(Array.isArray(d.requesters) ? d.requesters : []);
        setFields(Array.isArray(d.fields) ? d.fields : []);
        // 1.20.16: ?id= opens that rule (a link from Claude) on the first load.
        if (!asked.current) {
          asked.current = true;
          let id: number | null = null;
          try {
            id = Number(new URLSearchParams(window.location.search).get("id")) || null;
          } catch {
            id = null;
          }
          const hit = id ? list.find((r) => r.id === id) : undefined;
          if (hit) setEditing(hit);
        }
      })
      .catch((e: Error) => setError(e.message));
  useEffect(() => void load(), []);

  async function toggle(a: HdAutomation) {
    try {
      await sendJson(`/api/helpdesk/admin/automations/${a.id}`, "PATCH", { active: a.active ? 0 : 1 }, "Couldn't change the rule.");
      toast("ok", a.active ? `${a.name} is off.` : `${a.name} is on.`);
      void load();
    } catch (e) {
      toast("error", (e as Error).message);
    }
  }

  /** 1.20.23: the rules this person manages swap places among themselves; others' order is never touched (the reorder route). */
  async function move(id: number, to: number) {
    const i = mine.indexOf(id);
    if (i < 0 || to < 0 || to >= mine.length || to === i) return;
    const ids = moveTo(mine, i, to);
    setBusy(true);
    try {
      await sendJson<{ automations: HdAutomation[] }>("/api/helpdesk/admin/automations/reorder", "POST", { ids }, "Couldn't change the order.");
      await load();
    } catch (e) {
      toast("error", (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  /** 1.40.0: to a place in the list by its number, for a list too long for one step at a time. */
  async function moveToPosition(a: RuleRow) {
    const all = (rows ?? []).map((r) => r.id);
    const v = await promptDialog({
      title: `Move ${a.name}`,
      label: "Position",
      type: "number",
      min: 1,
      max: all.length,
      initial: String(all.indexOf(a.id) + 1),
      help: `From 1, which runs first, to ${all.length}.`,
      confirmLabel: "Move",
    });
    if (v !== null) await move(a.id, placeAmong(mine, all, Number(v)));
  }

  async function remove(a: HdAutomation) {
    try {
      const d = await sendJson<{ kept?: number }>(`/api/helpdesk/admin/automations/${a.id}`, "DELETE", undefined, "Couldn't delete the rule.");
      toastDeletedSetting("automation", a.name, d.kept, () => void load());
      void load();
    } catch (e) {
      toast("error", (e as Error).message);
    }
  }

  /** 1.29.14: a new rule that starts as this one runs, switched off. Nothing is saved until it is, and changes waiting on it stay with it. */
  function duplicate(a: RuleRow) {
    setCopying({ ...a, name: copyName(a.name, (rows ?? []).map((r) => r.name)), draft: null, published: true });
  }

  return (
    <PageContainer>
      <PageHeader
        icon={<Bot />}
        title="Automations"
        subtitle="Each rule acts on a ticket event. They run in this order, first to last; turn one off to pause it."
        actions={
          <Button icon={<Plus />} onClick={() => setEditing("new")}>
            New rule
          </Button>
        }
      />
      {error && <p className="notice-error mb-4 rounded-lg border px-3 py-2 text-sm">{error}</p>}
      {rows === null && !error && <LoadingRow className="py-10" />}
      {rows && rows.length === 0 && (
        <EmptyState icon={<Bot />} title="No rules yet" body="For example: when a ticket mentions VPN, move it to IT and set it High." action={{ onClick: () => setEditing("new"), label: "New rule", icon: <Plus /> }} />
      )}
      {rows && rows.length > 0 && depts?.filter && (
        <div className="mb-3 flex justify-end">
          <DeskDepartmentFilter choices={depts} value={deptFilter} onChange={setDeptFilter} />
        </div>
      )}
      {rows && rows.length > 0 && shown && (
        <Card padding="none">
          {shown.length === 0 && (
            <SectionEmpty className="px-4 py-6" action={{ label: "Show every desk department", onClick: () => setDeptFilter("") }}>
              No rule in this desk department.
            </SectionEmpty>
          )}
          <ol className="divide-y divide-slate-100">
            {shown.map((a) => (
              <li key={a.id} className="flex flex-wrap items-start gap-3 px-4 py-3 sm:flex-nowrap">
                <span className="mt-0.5 w-5 shrink-0 text-right text-xs tabular-nums text-slate-500">{rows.indexOf(a) + 1}</span>
                {/* 1.20.27: a 12rem floor, so on a phone the actions wrap under the rule (indented to its text)
                    instead of squeezing it to a word a line. */}
                <div className="min-w-[12rem] flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900">
                    {a.name}
                    {!a.active && <Chip tone="neutral" size="sm">Off</Chip>}
                    <DeskDepartmentChip id={a.desk_department_id} choices={depts} />
                    {draftChipLabel({ published: a.published !== false, draft: a.draft }) && (
                      <span className={chipClass("accent", "sm")}>{draftChipLabel({ published: a.published !== false, draft: a.draft })}</span>
                    )}
                  </p>
                  {a.in_words && (
                    <p className="mt-0.5 text-xs text-slate-500 [overflow-wrap:anywhere]" data-testid="rule-words">
                      {ruleSentence(a.in_words).when} <span className="text-slate-700">{ruleSentence(a.in_words).then}</span>
                    </p>
                  )}
                  {a.runs && a.published !== false && <RunLine runs={a.runs} />}
                </div>
                <div className={`flex shrink-0 items-center gap-1 max-sm:ml-8 ${a.can_edit === false ? "hidden" : ""}`}>
                  {a.published === false ? (
                    // Only a person's publish switches a draft on (the dialog's Publish rule).
                    <Button variant="secondary" size="sm" onClick={() => setEditing(a)}>
                      Review
                      <span className="sr-only"> {a.name}</span>
                    </Button>
                  ) : (
                    <Button variant="secondary" size="sm" onClick={() => toggle(a)}>
                      {a.active ? "Turn off" : "Turn on"}
                      <span className="sr-only"> {a.name}</span>
                    </Button>
                  )}
                  <button type="button" disabled={busy || mine.indexOf(a.id) <= 0} onClick={() => move(a.id, mine.indexOf(a.id) - 1)} aria-label={`Move ${a.name} up`} data-tt="Move up" className={iconButtonClass("quiet", "sm")}>
                    <ArrowUp aria-hidden />
                  </button>
                  <button type="button" disabled={busy || mine.indexOf(a.id) === mine.length - 1} onClick={() => move(a.id, mine.indexOf(a.id) + 1)} aria-label={`Move ${a.name} down`} data-tt="Move down" className={iconButtonClass("quiet", "sm")}>
                    <ArrowDown aria-hidden />
                  </button>
                  <button type="button" onClick={() => setEditing(a)} aria-label={`Edit ${a.name}`} data-tt="Edit" className={iconButtonClass("quiet", "sm")}>
                    <Pencil aria-hidden />
                  </button>
                </div>
                <MoreMenu
                  name={a.name}
                  items={[
                    { key: "try", label: "Try it on recent tickets", icon: <FlaskConical />, onClick: () => setTrying(a) },
                    { key: "copy", label: "Duplicate", icon: <Copy />, onClick: () => duplicate(a) },
                    a.can_edit !== false && mine.length > 2 && { key: "top", label: "Move to top", icon: <ArrowUpToLine />, separated: true, disabled: busy || mine[0] === a.id, onClick: () => move(a.id, 0) },
                    a.can_edit !== false && mine.length > 2 && { key: "bottom", label: "Move to bottom", icon: <ArrowDownToLine />, disabled: busy || mine[mine.length - 1] === a.id, onClick: () => move(a.id, mine.length - 1) },
                    a.can_edit !== false && mine.length > 2 && { key: "position", label: "Move to position…", icon: <ListOrdered />, disabled: busy, onClick: () => moveToPosition(a) },
                    a.can_edit !== false && { key: "delete", label: "Delete", icon: <Trash2 />, danger: true, onClick: () => remove(a) },
                  ]}
                />
              </li>
            ))}
          </ol>
        </Card>
      )}
      <TryRuleDialog rule={trying} onClose={() => setTrying(null)} />
      <DeletedSettings kind="automation" when={rows} onBack={() => void load()} />
      <RuleDialog
        rule={copying ? "new" : editing}
        from={copying}
        events={events}
        teams={(teams ?? []).map((t) => ({ id: t.id, name: t.name }))}
        types={(types ?? []).map((t) => ({ id: t.id, name: t.title }))}
        people={people}
        ruleMacros={ruleMacros}
        requesters={requesters}
        fields={fields}
        teamDepts={(teams ?? []).map((t) => ({ id: t.id, dept: t.desk_department_id ?? null }))}
        depts={depts}
        onClose={() => {
          setEditing(null);
          setCopying(null);
        }}
        onSaved={(saved) => {
          setEditing(null);
          setCopying(null);
          // 1.20.27: the saved rule goes into its row at once. Until the reload lands, a Review straight after
          // Save draft opened the draft as it was before the save, and its Publish was refused as stale.
          if (saved) setRows((cur) => cur && cur.map((r) => (r.id === saved.id ? { ...r, ...saved } : r)));
          deskDepartmentsChanged();
          void load();
        }}
      />
    </PageContainer>
  );
}

/** 1.40.0: did it run? How often this week and where last, and under it what it matched and couldn't do. */
function RunLine({ runs }: { runs: RuleRuns }) {
  const at = (n: number | null) =>
    n ? (
      <>
        {" "}
        on{" "}
        <Link href={`/desk/tickets/${n}`} className="font-medium text-compass-700 hover:underline">
          #{n}
        </Link>
      </>
    ) : null;
  return (
    <>
      <p className="mt-1 text-xs text-slate-500" data-testid="rule-runs">
        {ruleRunWords(runs)}
        {runs.last_at && (
          <>
            {" · last "}
            <RelativeTime value={runs.last_at} />
            {at(runs.last_ticket)}
          </>
        )}
      </p>
      {runs.couldnt && (
        <p className="mt-1 flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-300" data-testid="rule-couldnt">
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {runs.couldnt_week === 1 ? "It matched a ticket but couldn't do all of it" : `It matched ${runs.couldnt_week} tickets this week but couldn't do all of it`}. Last <RelativeTime value={runs.couldnt.at} />
            {at(runs.couldnt.ticket)}: {runs.couldnt.reason}.
          </span>
        </p>
      )}
    </>
  );
}

const split = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

function RuleDialog({
  rule,
  from,
  events,
  teams,
  types,
  people,
  ruleMacros,
  requesters,
  fields,
  teamDepts,
  depts,
  onClose,
  onSaved,
}: {
  rule: RuleRow | "new" | null;
  /** A new rule that starts as a copy of this one, its name included. */
  from: RuleRow | null;
  events: Record<string, string>;
  teams: { id: number; name: string }[];
  types: { id: number; name: string }[];
  people: RulePerson[];
  ruleMacros: { id: number; title: string; shared: boolean }[];
  requesters: { id: number; name: string }[];
  fields: RuleField[];
  teamDepts: { id: number; dept: number | null }[];
  depts: HdDeskDepartmentChoices | null;
  onClose: () => void;
  onSaved: (saved?: HdAutomation) => void;
}) {
  const titleId = useId();
  const existing = rule && rule !== "new" ? rule : null;
  const [name, setName] = useState("");
  const [event, setEvent] = useState<HdAutomationEvent>("ticket_created");
  const [c, setC] = useState<HdAutomationConditions>({});
  const [keywords, setKeywords] = useState("");
  const [categories, setCategories] = useState<CategoryPairs>({ categories: [], subcategories: [] });
  const [x, setX] = useState<HdAutomationActions>({});
  const [tags, setTags] = useState("");
  // 1.20.33: the subject and body conditions, the requester and the values copied (./AutomationBodyFields).
  const [bodyC, setBodyC] = useState<BodyConditionsDraft>(bodyConditionsDraft(undefined));
  const [req, setReq] = useState<RequesterDraft>(requesterDraft(undefined));
  const [copies, setCopies] = useState<CopyDraft[]>([]);
  const [macros, setMacros] = useState<HdMacro[]>([]);
  // 1.20.23: the rule's desk department: it runs on that department's tickets (All departments: every ticket).
  const [dept, setDept] = useState(ALL_DEPTS);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // 1.20.16: a new draft, or changes waiting beside a running rule; the dialog shows the draft.
  const claude = existing && waitsForReview({ published: existing.published !== false, draft: existing.draft }) ? existing : null;
  const changesWaiting = !!claude && claude.published !== false;

  useEffect(() => {
    if (!rule) return;
    const r = rule === "new" ? from : rule.published !== false && rule.draft ? { ...rule, ...rule.draft } : rule;
    setName(r?.name ?? "");
    setEvent(r?.event ?? "ticket_created");
    setC(r?.conditions ?? {});
    setKeywords((r?.conditions?.keywords ?? []).join(", "));
    setCategories({ categories: r?.conditions?.categories ?? [], subcategories: r?.conditions?.subcategories ?? [] });
    setX(r?.actions ?? {});
    setTags((r?.actions?.tags_add ?? []).join(", "));
    setBodyC(bodyConditionsDraft(r?.conditions));
    setReq(requesterDraft(r?.actions));
    setCopies(copyDrafts(r?.actions));
    setDept(deptValue(r && !(rule === "new" && r.can_edit === false) ? r.desk_department_id : (depts?.default_id ?? null)));
    setTried(false);
    setError("");
    getJson("/api/helpdesk/admin/macros").then((d) => setMacros(listOf<HdMacro>(d, "macros"))).catch(() => setMacros([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset when another rule opens, not when the choices load
  }, [rule, from]);
  const startDept = depts?.default_id ?? null;
  useEffect(() => {
    if (rule === "new" && !from) setDept(deptValue(startDept));
  }, [rule, from, startDept]);

  // 1.20.33: the requester and copy actions come from their own parts of the form.
  const reqOut = requesterActionsOf(req, event);
  const copyOut = copyValuesOf(copies);
  const { requester_set: _rs, requester_from_message: _rm, copy_values: _cv, ...plain } = x;
  const actions: HdAutomationActions = {
    ...plain,
    tags_add: split(tags).length ? split(tags).map((t) => t.toLowerCase()) : undefined,
    ...reqOut.actions,
    ...(copyOut.copies.length ? { copy_values: copyOut.copies } : {}),
  };
  for (const k of Object.keys(actions) as (keyof HdAutomationActions)[]) {
    const v = actions[k];
    if (v === undefined || v === "" || v === null) delete actions[k];
  }
  const errs = {
    name: !name.trim() ? "Name the rule." : undefined,
    actions: Object.keys(actions).length === 0 && !reqOut.error && !copyOut.error ? "Choose at least one thing for the rule to do." : undefined,
    requester: reqOut.error,
    copies: copyOut.error,
  };
  // 1.20.33: the fields this rule may copy into: its desk department's teams' and all teams' (All departments: any).
  // One it already names that isn't offered (archived, another department's) is listed by name so it can be changed.
  const ruleDept = deptPayload(dept);
  const inDept = (f: RuleField) => ruleDept === null || f.all_teams || f.team_ids.some((id) => teamDepts.find((t) => t.id === id)?.dept === ruleDept);
  const offered: RuleField[] = fields.filter((f) => !f.archived && inDept(f));
  for (const c of copies) {
    const f = c.field_key ? fields.find((y) => y.key === c.field_key) : undefined;
    if (f && !offered.some((o) => o.key === f.key)) offered.push({ ...f, label: `${f.label} (${f.archived ? "archived" : "not a field of this department's teams"})` });
  }

  const leftOut = notInTeam(people.find((p) => p.id === x.assignee_id), teams.find((t) => t.id === x.team_id));

  const conditions: HdAutomationConditions = {
    ...bodyConditionsOf(bodyC),
    ...(c.team_ids?.length ? { team_ids: c.team_ids } : {}),
    ...(c.priorities?.length ? { priorities: c.priorities } : {}),
    ...(c.sources?.length ? { sources: c.sources } : {}),
    ...(c.request_type_ids?.length ? { request_type_ids: c.request_type_ids } : {}),
    ...(split(keywords).length ? { keywords: split(keywords) } : {}),
    ...(categories.categories.length ? { categories: categories.categories } : {}),
    ...(categories.subcategories.length ? { subcategories: categories.subcategories } : {}),
  };

  // Which submit button was used (a ref: the form's submit runs before a state update would show).
  const mode = useRef<"save" | "publish">("save");
  const form = useRef<HTMLFormElement>(null);
  /** Publish is never the form's default (Enter saves a draft at most). */
  const publish = () => {
    mode.current = "publish";
    form.current?.requestSubmit();
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    if (errs.name || errs.actions || errs.requester || errs.copies) return;
    setBusy(true);
    setError("");
    try {
      const payload = { name: name.trim(), event, conditions, actions, desk_department_id: deptPayload(dept) };
      // 1.20.16: publishing names the draft this dialog showed (draft_at); a newer one is refused (409), never published unseen.
      const publishing = mode.current === "publish" && claude ? (changesWaiting ? { publish_draft: true, draft_at: claude.draft_at } : { publish: true, draft_at: claude.draft_at }) : {};
      let saved: HdAutomation | undefined;
      let notices: string[] = [];
      if (existing) {
        const r = await sendJson<{ automation?: HdAutomation; notices?: string[] }>(`/api/helpdesk/admin/automations/${existing.id}`, "PATCH", { ...payload, ...publishing }, "Couldn't save the rule.");
        saved = r.automation;
        notices = r.notices ?? [];
      } else await sendJson("/api/helpdesk/admin/automations", "POST", { ...payload, active: from ? 0 : 1 }, "Couldn't create the rule.");
      const done =
        claude
          ? mode.current === "publish"
            ? changesWaiting
              ? "Changes published. The rule runs with them now."
              : "Rule published and switched on."
            : "Draft saved. It stays off."
          : existing
            ? "Rule saved."
            : from
              ? "Rule created. It's off: turn it on when you're ready."
              : "Rule created.";
      // 1.20.30: with what the save changed by itself (a deleted team the rule no longer moves tickets to).
      toast("ok", [done, ...notices].join(" "));
      onSaved(saved);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  /** 1.20.16: drop a new draft (DELETE) or the changes waiting (the running rule stays). */
  async function discard() {
    if (!claude) return;
    if (!changesWaiting) {
      const ok = await confirmDialog({ title: `Discard the draft ${claude.name}?`, body: "It was never published, so it never ran.", confirmLabel: "Discard draft", danger: true });
      if (ok !== true) return;
    }
    setBusy(true);
    setError("");
    try {
      if (changesWaiting) {
        await sendJson(`/api/helpdesk/admin/automations/${claude.id}`, "PATCH", { discard_draft: true, draft_at: claude.draft_at }, "Couldn't discard the changes.");
        toast("ok", "Changes discarded. The rule runs as it did.");
      } else {
        await sendJson(`/api/helpdesk/admin/automations/${claude.id}`, "DELETE", undefined, "Couldn't discard the draft.");
        toast("ok", "Draft discarded. It's under Recently deleted for 30 days.");
      }
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const toggleIn = <T,>(list: T[] | undefined, v: T): T[] => (list?.includes(v) ? list.filter((y) => y !== v) : [...(list ?? []), v]);

  return (
    <Modal open={!!rule} onClose={onClose} labelledBy={titleId} className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-surface p-5 shadow-modal">
      <form ref={form} onSubmit={save} noValidate>
        <div className="flex items-start justify-between gap-3">
          <h2 id={titleId} className="text-base font-semibold text-slate-900">
            {existing ? `${claude && !changesWaiting ? "Draft" : "Edit"} ${existing.name}` : from ? "Duplicate rule" : "New rule"}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" data-tt="Close" className={iconButtonClass("quiet", "sm", "-mr-1 -mt-1")}>
            <X aria-hidden />
          </button>
        </div>
        {claude && (
          <ClaudeDraftStrip changes={changesWaiting} askedBy={claude.draft_by_name ?? ""} at={claude.draft_at ?? null} className="mt-3">
            <p>
              {changesWaiting
                ? "Review the changes below. The rule keeps running as it is until you publish them."
                : "Review it below. It is off and runs on no ticket until you publish it. Publishing switches it on."}
            </p>
            {/* Review fix: everything Claude's draft would do, read-only, before the editable form. */}
            {(changesWaiting ? claude.draft_in_words : claude.in_words) && <RuleSummary words={(changesWaiting ? claude.draft_in_words : claude.in_words)!} />}
          </ClaudeDraftStrip>
        )}
        <div className="mt-4 space-y-4">
          <Field label="Name" error={tried ? errs.name : undefined}>
            <TextInput value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="VPN and network" />
          </Field>
          <DeskDepartmentSelect
            choices={depts}
            value={dept}
            onChange={setDept}
            help="It runs on tickets of this desk department's teams; a ticket with no team counts as the default department's. Shared with all departments, it runs on every ticket."
          />
          <Field label="When">
            <Select value={event} onChange={(e) => setEvent(e.target.value as HdAutomationEvent)}>
              {Object.entries(events).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </Select>
          </Field>
          <fieldset className="rounded-lg border border-slate-200 p-3">
            <legend className="px-1 text-sm font-semibold text-slate-800">If (all optional)</legend>
            <div className="space-y-3">
              <CheckRow
                label="Team"
                items={teams.map((t) => ({ value: t.id, label: t.name }))}
                chosen={c.team_ids ?? []}
                onToggle={(v) => setC({ ...c, team_ids: toggleIn(c.team_ids, v) })}
                gone={{ label: "A deleted team", onRemove: () => setC({ ...c, team_ids: (c.team_ids ?? []).filter((id) => teams.some((t) => t.id === id)) }) }}
              />
              <CheckRow label="Priority" items={HD_PRIORITIES.map((p) => ({ value: p, label: HD_PRIORITY_LABEL[p] }))} chosen={c.priorities ?? []} onToggle={(v) => setC({ ...c, priorities: toggleIn(c.priorities, v as HdPriority) })} />
              <CheckRow label="Came in through" items={HD_SOURCES.map((s) => ({ value: s, label: HD_SOURCE_LABEL[s] }))} chosen={c.sources ?? []} onToggle={(v) => setC({ ...c, sources: toggleIn(c.sources, v as HdSource) })} />
              {/* 1.40.0: a step's ticket (lib/helpdesk/events afterTaskStarted). */}
              <p className="-mt-2 text-xs text-slate-500">A workflow&apos;s steps are left alone unless {HD_SOURCE_LABEL.workflow} is ticked here. Then the rule also runs when a step&apos;s own ticket starts. A step that is a line in its request has no ticket, so no rule sees it.</p>
              {(types.length > 0 || (c.request_type_ids?.length ?? 0) > 0) && (
                <CheckRow
                  label="Request type"
                  items={types.map((t) => ({ value: t.id, label: t.name }))}
                  chosen={c.request_type_ids ?? []}
                  onToggle={(v) => setC({ ...c, request_type_ids: toggleIn(c.request_type_ids, v) })}
                  gone={{ label: "A deleted request type", onRemove: () => setC({ ...c, request_type_ids: (c.request_type_ids ?? []).filter((id) => types.some((t) => t.id === id)) }) }}
                />
              )}
              <Field label="Mentions any of these words" help={keywordHelp(event)}>
                <TextInput value={keywords} onChange={(e) => setKeywords(e.target.value)} placeholder="vpn, wifi, network" />
              </Field>
              {/* 1.20.6: ticked from the desk admin's list (Desk settings → Categories), never typed. */}
              <CategoryChecks label="Category is any of" value={categories} onChange={setCategories} />
              {/* 1.20.33: phrases, and patterns under a closed "Advanced". */}
              <SubjectBodyConditions value={bodyC} onChange={setBodyC} />
            </div>
          </fieldset>
          <TryRule rule={{ event, conditions, desk_department_id: deptPayload(dept) }} />
          <fieldset className="rounded-lg border border-slate-200 p-3">
            <legend className="px-1 text-sm font-semibold text-slate-800">Then</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Move to team">
                <Select value={x.team_id ?? ""} onChange={(e) => setX({ ...x, team_id: e.target.value ? Number(e.target.value) : undefined })}>
                  <option value="">Leave as it is</option>
                  {/* 1.20.30: a team deleted since is shown, so it can be changed (saving drops it and says so). */}
                  {x.team_id && !teams.some((t) => t.id === x.team_id) ? <option value={x.team_id}>A deleted team</option> : null}
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Set the priority">
                <Select value={x.priority ?? ""} onChange={(e) => setX({ ...x, priority: (e.target.value || undefined) as HdPriority | undefined })}>
                  <option value="">Leave as it is</option>
                  {HD_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {HD_PRIORITY_LABEL[p]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Set the status">
                <Select value={x.status ?? ""} onChange={(e) => setX({ ...x, status: (e.target.value || undefined) as HdStatus | undefined })}>
                  <option value="">Leave as it is</option>
                  {HD_STATUSES.filter((s) => s !== "new").map((s) => (
                    <option key={s} value={s}>
                      {HD_STATUS_LABEL[s]}
                    </option>
                  ))}
                </Select>
              </Field>
              {/* 1.20.6: picked from the desk admin's list; the sub-category goes with its category. */}
              <CategoryFields
                value={{ category: x.category ?? "", subcategory: x.subcategory ?? "" }}
                onChange={(next) => setX({ ...x, category: next.category || undefined, subcategory: next.category && next.subcategory ? next.subcategory : undefined })}
                labels={{ category: "Set the category", subcategory: "Set the sub-category" }}
                none="Leave as it is"
                noneSub="Leave as it is"
                testid="rule"
              />
              <Field label="Add tags" help="Comma-separated.">
                <TextInput value={tags} onChange={(e) => setTags(e.target.value)} />
              </Field>
              <Field label="Send a macro reply">
                <Select value={x.macro_id ?? ""} onChange={(e) => setX({ ...x, macro_id: e.target.value ? Number(e.target.value) : undefined })}>
                  <option value="">None</option>
                  {macros.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.title}
                    </option>
                  ))}
                  {/* Review fix: a rule's macro is shown by name even when it isn't one this person manages. */}
                  {x.macro_id && !macros.some((m) => m.id === x.macro_id) && (
                    <option value={x.macro_id}>{ruleMacros.find((m) => m.id === x.macro_id)?.title ?? `Macro ${x.macro_id}`}</option>
                  )}
                </Select>
              </Field>
              <Field label="Assign to">
                <Select value={x.assignee_id ?? ""} onChange={(e) => setX({ ...x, assignee_id: e.target.value ? Number(e.target.value) : undefined })}>
                  <option value="">Leave as it is</option>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                  {x.assignee_id && !people.some((p) => p.id === x.assignee_id) && <option value={x.assignee_id}>{`Not on the desk (person ${x.assignee_id})`}</option>}
                </Select>
              </Field>
              <Field label="Notify" help={x.notify === "assignee" ? "With no owner, the team is told." : undefined}>
                <Select
                  value={typeof x.notify === "string" ? x.notify : x.notify ? `user:${x.notify.user_id}` : ""}
                  onChange={(e) => {
                    const v = e.target.value;
                    setX({ ...x, notify: v.startsWith("user:") ? { user_id: Number(v.slice(5)) } : ((v || undefined) as "assignee" | "team" | undefined) });
                  }}
                >
                  <option value="">Nobody</option>
                  <option value="assignee">The owner</option>
                  <option value="team">The team</option>
                  {/* Review fix: one person, by name. */}
                  {people.map((p) => (
                    <option key={p.id} value={`user:${p.id}`}>
                      {p.name}
                    </option>
                  ))}
                  {typeof x.notify === "object" && x.notify && !people.some((p) => typeof x.notify === "object" && p.id === x.notify.user_id) && (
                    <option value={`user:${x.notify.user_id}`}>{`Not on the desk (person ${x.notify.user_id})`}</option>
                  )}
                </Select>
              </Field>
              {/* 1.40.0: said here, before it is saved; the rule would keep the move and drop the person. */}
              {leftOut && (
                <p role="status" className="notice-warn rounded-lg border px-3 py-2 text-sm sm:col-span-2" data-testid="rule-left-out">
                  {leftOut}
                </p>
              )}
              {/* 1.43.0 */}
              <ChecklistField
                className="sm:col-span-2"
                help="Each is added once. One that is already on the ticket stays as it is."
                ids={x.checklist_ids ?? []}
                onChange={(ids) => setX({ ...x, checklist_ids: ids.length ? ids : undefined })}
                from="the rule"
                dept={ruleDept}
              />
              <Field label="Add an internal note" className="sm:col-span-2">
                <Textarea value={x.internal_note ?? ""} onChange={(e) => setX({ ...x, internal_note: e.target.value || undefined })} className="h-20" maxLength={5000} />
              </Field>
              {/* 1.20.33: the requester, and values copied from the subject or the message. */}
              <RequesterAction value={req} onChange={setReq} names={requesters} tried={tried} error={errs.requester} eventAllowed={REQUESTER_EVENTS.includes(event)} />
              <CopyValuesAction rows={copies} onChange={setCopies} fields={offered} tried={tried} error={errs.copies} />
            </div>
            {tried && errs.actions && (
              <p role="alert" className="mt-2 text-xs text-red-600">
                {errs.actions}
              </p>
            )}
          </fieldset>
          <FormError>{error}</FormError>
        </div>
        {claude ? (
          <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
            {changesWaiting ? (
              <>
                <Button variant="ghost" className="mr-auto" onClick={onClose}>
                  Cancel
                </Button>
                <Button variant="secondary" busy={busy} onClick={discard}>
                  Discard changes
                </Button>
                <Button busy={busy} onClick={() => publish()}>
                  Publish changes
                </Button>
              </>
            ) : (
              <>
                <Button variant="ghost" icon={<Trash2 />} className="mr-auto hover-danger" busy={busy} onClick={discard}>
                  Discard draft
                </Button>
                <Button type="submit" variant="secondary" busy={busy} onClick={() => (mode.current = "save")}>
                  Save draft
                </Button>
                <Button busy={busy} onClick={() => publish()}>
                  Publish rule
                </Button>
              </>
            )}
          </div>
        ) : (
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" busy={busy} onClick={() => (mode.current = "save")}>
              {existing ? "Save rule" : "Create rule"}
            </Button>
          </div>
        )}
      </form>
    </Modal>
  );
}

/** 1.20.16 review fix: a rule in plain words (When, If, Then), read-only, as the server describes it. */
function RuleSummary({ words }: { words: RuleWords }) {
  const lower = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
  return (
    <div className="mt-2 rounded-lg border border-slate-200 bg-surface px-3 py-2" data-testid="rule-summary">
      <p className="text-xs font-semibold text-slate-700">What this rule will do</p>
      <ul aria-label="What this rule will do" className="mt-1 space-y-0.5 text-xs text-slate-700">
        <li>When {lower(words.when)}</li>
        <li>If {words.if.join(", and ")}</li>
        {words.then.map((t, i) => (
          <li key={i}>{i === 0 ? "Then " : "and "}{t}</li>
        ))}
      </ul>
    </div>
  );
}

function CheckRow<T extends string | number>({
  label,
  items,
  chosen,
  onToggle,
  gone,
}: {
  label: string;
  items: { value: T; label: string }[];
  chosen: T[];
  onToggle: (v: T) => void;
  /** 1.20.30: chosen entries that were deleted ("A deleted team"), shown so they can be removed. */
  gone?: { label: string; onRemove: () => void };
}) {
  const missing = chosen.filter((v) => !items.some((i) => i.value === v)).length;
  return (
    <fieldset>
      <legend className="mb-1 text-xs font-medium text-slate-500">{label}</legend>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        {items.map((i) => (
          <label key={String(i.value)} className="inline-flex items-center gap-1.5 text-sm text-slate-700">
            <input type="checkbox" checked={chosen.includes(i.value)} onChange={() => onToggle(i.value)} />
            {i.label}
          </label>
        ))}
        {gone && missing > 0 && (
          <span className={chipClass("warn", "md", "pr-1 text-sm")}>
            <span>{missing === 1 ? gone.label : `${missing} deleted`}</span>
            <button type="button" className="ml-0.5 rounded-full p-0.5 hover:bg-slate-200" aria-label={`Remove ${missing === 1 ? gone.label.toLowerCase() : "the deleted ones"}`} data-tt="Remove" onClick={gone.onRemove}>
              <X className="h-3 w-3" aria-hidden />
            </button>
          </span>
        )}
      </div>
    </fieldset>
  );
}
