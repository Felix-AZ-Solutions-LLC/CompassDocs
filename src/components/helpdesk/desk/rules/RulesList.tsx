"use client";

// /desk/settings/rules (1.44.0): every rule that acts on tickets by itself,
// on one page, in the order they run: first the ones that say who gets a new
// ticket (the assignment rules), then the others (the automations). Each row
// is the rule as a plain sentence, when it last ran, what it couldn't do and
// the rules it disagrees with, with on/off, its place and More. A rule opens
// on its own page (./RuleEditor). With no rule yet, ready-made ones come
// first. Someone who leads a team sees the rules that touch it and changes
// none of them (the server's word: can_edit).

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowDownToLine, ArrowUp, ArrowUpToLine, Copy, Eye, GripVertical, ListOrdered, Pencil, Plus, Trash2, TriangleAlert } from "lucide-react";
import { Button, buttonClass, iconButtonClass } from "@/components/Button";
import { CARD_CLASS } from "@/components/Card";
import { Chip, chipClass } from "@/components/Chip";
import { promptDialog } from "@/components/Dialog";
import { EmptyState, SectionEmpty } from "@/components/form";
import { MoreMenu } from "@/components/MoreMenu";
import { PageHeader } from "@/components/PageHeader";
import { PageContainer } from "@/components/PageWidth";
import { RelativeTime } from "@/components/RelativeTime";
import { LoadingRow } from "@/components/Spinner";
import { toast } from "@/components/Toasts";
import { moveTo } from "@/lib/helpdesk/checklists-shared";
import { draftChipLabel } from "@/lib/helpdesk/claude-drafts-shared";
import { ruleHref, type RuleRow, type RuleRuns, type RulesAnswer } from "@/lib/helpdesk/rules-page-shared";
import { sendJson } from "../api";
import { ticketRef } from "@/lib/helpdesk/ticket-ref";
import type { AssignmentChoices } from "../assignment/data";
import { DeskDepartmentChip, DeskDepartmentFilter, byDeskDepartment, useDeskDepartmentChoices, useDeskDepartmentFilter } from "../settings/DeskDepartmentField";
import { DeletedSettings } from "../settings/DeletedSettings";
import { placeAmong, ruleRunWords, ruleSentence } from "../settings/rule-list";
import { deleteRule } from "./RuleEditor";
import { DisagreeNotes, RecipeCards } from "./RuleParts";
import { TestTicket } from "./TestTicket";
import { getAssignmentRules, useRules } from "./use-rules";

const PARTS = [
  { kind: "assignment", title: "Who gets a new ticket", says: "Once, when a ticket is created, before its team's own way of sharing tickets out." },
  { kind: "automation", title: "Everything else", says: "After those, each time what it waits for happens." },
] as const;

export function RulesList() {
  const router = useRouter();
  const { data, error, load } = useRules();
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);
  const dragFrom = useRef<string | null>(null);
  const depts = useDeskDepartmentChoices("automations");
  const [deptFilter, setDeptFilter] = useDeskDepartmentFilter(depts);
  const [choices, setChoices] = useState<AssignmentChoices | null>(null);
  const mayAssign = !!data?.may.assignment;
  useEffect(() => {
    if (!mayAssign) return;
    getAssignmentRules()
      .then((d) => setChoices(d.choices))
      .catch(() => {});
  }, [mayAssign]);

  const rules = data?.rules ?? [];
  const mayWrite = !!data && (data.may.automation || data.may.assignment);
  // (An assignment rule is in no department: it is shared with all of them.)
  const shown = byDeskDepartment(rules, deptFilter);
  const mine = (kind: RuleRow["kind"]) => rules.filter((r) => r.kind === kind && r.can_edit).map((r) => r.key);

  async function toggle(r: RuleRow) {
    try {
      if (r.kind === "automation") await sendJson(`/api/helpdesk/admin/automations/${r.id}`, "PATCH", { active: r.on ? 0 : 1 }, "Couldn't change the rule.");
      else await sendJson(`/api/helpdesk/admin/assignment/rules/${r.id}`, "PATCH", { enabled: r.on ? 0 : 1 }, "Couldn't change the rule.");
      toast("ok", r.on ? `${r.name} is off.` : `${r.name} is on.`);
      await load();
    } catch (e) {
      toast("error", (e as Error).message);
    }
  }

  /** The rules this person manages swap places among themselves, each kind in its own part; others' order is never touched. */
  async function move(r: RuleRow, to: number) {
    const keys = mine(r.kind);
    const from = keys.indexOf(r.key);
    if (from < 0 || to < 0 || to >= keys.length || to === from) return;
    setBusy(true);
    try {
      await sendJson(r.kind === "automation" ? "/api/helpdesk/admin/automations/reorder" : "/api/helpdesk/admin/assignment/rules/reorder", "POST", { ids: moveTo(keys, from, to).map((k) => Number(k.slice(1))) }, "Couldn't change the order.");
      const after = await load();
      const at = after ? after.rules.findIndex((x) => x.key === r.key) : -1;
      if (at >= 0) toast("ok", `${r.name} is now rule ${at + 1}.`);
    } catch (e) {
      toast("error", (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function moveToPosition(r: RuleRow) {
    const part = rules.filter((x) => x.kind === r.kind).map((x) => x.key);
    const first = rules.findIndex((x) => x.kind === r.kind) + 1;
    const v = await promptDialog({
      title: `Move ${r.name}`,
      label: "Position",
      type: "number",
      min: first,
      max: first + part.length - 1,
      initial: String(rules.indexOf(r) + 1),
      help: `From ${first}, which runs first, to ${first + part.length - 1}.`,
      confirmLabel: "Move",
    });
    if (v === null) return;
    const ids = part.map((k) => Number(k.slice(1)));
    await move(r, placeAmong(mine(r.kind).map((k) => Number(k.slice(1))), ids, Number(v) - first + 1));
  }

  async function remove(r: RuleRow) {
    if (await deleteRule(r, () => void load())) await load();
  }

  const newRule = (
    <Button icon={<Plus />} href={ruleHref("new")}>
      New rule
    </Button>
  );

  return (
    <PageContainer>
      <PageHeader
        icon={<ListOrdered />}
        title="Rules"
        subtitle={data && !mayWrite ? "What happens to your teams' tickets by itself, in this order, first to last. You can look, not change." : "Rules run in this order, first to last; turn one off to pause it."}
        actions={mayWrite ? newRule : undefined}
      />
      {error && <p className="notice-error mb-4 rounded-lg border px-3 py-2 text-sm">{error}</p>}
      {!data && !error && <LoadingRow className="py-10" />}
      {data && rules.length === 0 && mayWrite && (
        <section aria-label="Start with a ready-made rule">
          <h3 className="text-base font-semibold text-slate-900">No rules yet. Start with one of these.</h3>
          <p className="mb-3 mt-1 text-sm text-slate-600">Each opens as a sentence you can change, and nothing runs until you turn it on.</p>
          <RecipeCards may={data.may} />
          <Link href={ruleHref("new")} className={buttonClass("secondary", "md", "mt-3")}>
            <Plus className="h-4 w-4" aria-hidden />
            Start empty
          </Link>
        </section>
      )}
      {data && rules.length === 0 && !mayWrite && <EmptyState icon={<ListOrdered />} title="No rules for your teams" body="When someone adds a rule that touches a team you lead, it shows here." />}
      {rules.length > 0 && depts?.filter && (
        <div className="mb-3 flex justify-end">
          <DeskDepartmentFilter choices={depts} value={deptFilter} onChange={setDeptFilter} />
        </div>
      )}
      {rules.length > 0 && shown.length === 0 && (
        <SectionEmpty className={`${CARD_CLASS} px-4 py-6`} action={{ label: "Show every desk department", onClick: () => setDeptFilter("") }}>
          No rule in this desk department.
        </SectionEmpty>
      )}
      {data &&
        PARTS.map((part) => {
          const rows = shown.filter((r) => r.kind === part.kind);
          if (!rows.length) return null;
          const keys = mine(part.kind);
          return (
            <section key={part.kind} aria-label={part.title} className="mb-5">
              <h3 className="text-sm font-semibold text-slate-900">{part.title}</h3>
              <p className="mb-2 text-xs text-slate-500">{part.says}</p>
              <ol className={`${CARD_CLASS} divide-y divide-slate-100`} aria-label={`${part.title}, in run order`}>
                {rows.map((r) => (
                  <Row
                    key={r.key}
                    r={r}
                    n={rules.indexOf(r) + 1}
                    at={keys.indexOf(r.key)}
                    of={keys.length}
                    busy={busy}
                    chip={r.kind === "automation" ? <DeskDepartmentChip id={r.desk_department_id} choices={depts} /> : null}
                    dragging={dragging === r.key}
                    onDrag={(on) => {
                      dragFrom.current = on ? r.key : null;
                      setDragging(on ? r.key : null);
                    }}
                    onDropHere={() => {
                      const from = rules.find((x) => x.key === dragFrom.current);
                      dragFrom.current = null;
                      setDragging(null);
                      if (from && from.kind === r.kind && r.can_edit) void move(from, keys.indexOf(r.key));
                    }}
                    onToggle={() => toggle(r)}
                    onMove={(to) => move(r, to)}
                    onPosition={() => moveToPosition(r)}
                    onCopy={() => router.push(`${ruleHref("new")}?copy=${r.key}`)}
                    onDelete={() => remove(r)}
                  />
                ))}
              </ol>
            </section>
          );
        })}
      {data && <Also also={data.also} />}
      {data?.may.automation && <DeletedSettings kind="automation" when={data} onBack={() => void load()} />}
      {choices && rules.length > 0 && <TestTicket choices={choices} />}
    </PageContainer>
  );
}

/** What else happens by itself and is set somewhere else, so nobody hunts for it here. */
function Also({ also }: { also: RulesAnswer["also"] }) {
  const parts = [
    also.workflows > 0 && { key: "w", n: also.workflows, text: also.workflows === 1 ? "1 request type starts a workflow" : `${also.workflows} request types start a workflow`, href: "/desk/settings/request-types" },
    also.checklists > 0 && { key: "c", n: also.checklists, text: also.checklists === 1 ? "1 checklist is added by its request type" : `${also.checklists} checklists are added by their request types`, href: "/desk/settings/checklists" },
  ].filter((x) => !!x);
  if (!parts.length) return null;
  return (
    <p className="text-xs text-slate-500" data-testid="rules-also">
      Also by itself:{" "}
      {parts.map((p, i) => (
        <span key={p.key}>
          {i > 0 && ", and "}
          <Link href={p.href} className="link">
            {p.text}
          </Link>
        </span>
      ))}
      .
    </p>
  );
}

function Row({
  r,
  n,
  at,
  of,
  busy,
  chip,
  dragging,
  onDrag,
  onDropHere,
  onToggle,
  onMove,
  onPosition,
  onCopy,
  onDelete,
}: {
  r: RuleRow;
  n: number;
  /** Its place among the rules this person may move, and how many those are. */
  at: number;
  of: number;
  busy: boolean;
  chip: React.ReactNode;
  dragging: boolean;
  onDrag: (on: boolean) => void;
  onDropHere: () => void;
  onToggle: () => void;
  onMove: (to: number) => void;
  onPosition: () => void;
  onCopy: () => void;
  onDelete: () => void;
}) {
  const s = ruleSentence(r.words);
  const draft = draftChipLabel({ published: r.published, draft: r.has_draft || null });
  return (
    <li
      onDragOver={(e) => r.can_edit && e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        onDropHere();
      }}
      className={`flex flex-wrap items-start gap-3 px-4 py-3 sm:flex-nowrap ${dragging ? "opacity-50" : ""}`}
      data-rule={r.key}
    >
      {r.can_edit && of > 1 && (
        <span
          draggable
          onDragStart={(e) => {
            onDrag(true);
            e.dataTransfer.effectAllowed = "move";
          }}
          onDragEnd={() => onDrag(false)}
          className="mt-0.5 hidden cursor-grab text-slate-400 hover:text-slate-600 sm:block"
          data-tt="Drag to reorder"
          aria-hidden
        >
          <GripVertical className="h-4 w-4" />
        </span>
      )}
      <span className="mt-0.5 w-5 shrink-0 text-right text-xs tabular-nums text-slate-500">{n}</span>
      {/* A 12rem floor, so on a phone the actions wrap under the rule instead of squeezing it to a word a line. */}
      <div className="min-w-[12rem] flex-1">
        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900">
          <Link href={ruleHref(r.key)} className="[overflow-wrap:anywhere] hover:text-compass-700 hover:underline">
            {r.name}
          </Link>
          {!r.on && (
            <Chip tone="neutral" size="sm">
              Off
            </Chip>
          )}
          {chip}
          {draft && <span className={chipClass("accent", "sm")}>{draft}</span>}
        </p>
        <p className="mt-0.5 text-sm text-slate-500 [overflow-wrap:anywhere]" data-testid="rule-words">
          {s.when} <span className="text-slate-700">{s.then}</span>
        </p>
        {r.published && <RunLine runs={r.runs} />}
        <DisagreeNotes found={r.disagree} className="mt-1" />
      </div>
      {r.can_edit ? (
        <div className="flex shrink-0 items-center gap-1 max-sm:ml-8">
          {r.published ? (
            <Button variant="secondary" size="sm" onClick={onToggle}>
              {r.on ? "Turn off" : "Turn on"}
              <span className="sr-only"> {r.name}</span>
            </Button>
          ) : (
            // Only a person's publish switches a draft on (its page's Publish rule).
            <Button variant="secondary" size="sm" href={ruleHref(r.key)}>
              Review<span className="sr-only"> {r.name}</span>
            </Button>
          )}
          <button type="button" disabled={busy || at <= 0} onClick={() => onMove(at - 1)} aria-label={`Move ${r.name} up`} data-tt="Move up" className={iconButtonClass("quiet", "sm")}>
            <ArrowUp aria-hidden />
          </button>
          <button type="button" disabled={busy || at === of - 1} onClick={() => onMove(at + 1)} aria-label={`Move ${r.name} down`} data-tt="Move down" className={iconButtonClass("quiet", "sm")}>
            <ArrowDown aria-hidden />
          </button>
          <Link href={ruleHref(r.key)} aria-label={`Edit ${r.name}`} data-tt="Edit" className={iconButtonClass("quiet", "sm")}>
            <Pencil aria-hidden />
          </Link>
          <MoreMenu
            name={r.name}
            items={[
              { key: "copy", label: "Duplicate", icon: <Copy />, onClick: onCopy },
              of > 2 && { key: "top", label: "Move to top", icon: <ArrowUpToLine />, separated: true, disabled: busy || at === 0, onClick: () => onMove(0) },
              of > 2 && { key: "bottom", label: "Move to bottom", icon: <ArrowDownToLine />, disabled: busy || at === of - 1, onClick: () => onMove(of - 1) },
              of > 2 && { key: "position", label: "Move to position…", icon: <ListOrdered />, disabled: busy, onClick: onPosition },
              { key: "delete", label: "Delete", icon: <Trash2 />, danger: true, onClick: onDelete },
            ]}
          />
        </div>
      ) : (
        <Link href={ruleHref(r.key)} aria-label={`Look at ${r.name}`} data-tt="Look" className={iconButtonClass("quiet", "sm", "shrink-0 max-sm:ml-8")}>
          <Eye aria-hidden />
        </Link>
      )}
    </li>
  );
}

/** Did it run? How often this week and where last, and under it what it matched and couldn't do. */
function RunLine({ runs }: { runs: RuleRuns }) {
  const on = (n: number | null, ref?: string) =>
    n ? (
      <>
        {" "}
        on{" "}
        <Link href={`/desk/tickets/${n}`} className="font-medium text-compass-700 hover:underline">
          {ticketRef({ number: n, step_ref: ref })}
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
            {on(runs.last_ticket, runs.last_ref)}
          </>
        )}
      </p>
      {runs.couldnt && (
        <p className="mt-1 flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-300" data-testid="rule-couldnt">
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {runs.couldnt_week === 1 ? "It matched a ticket but couldn't do all of it" : `It matched ${runs.couldnt_week} tickets this week but couldn't do all of it`}. Last <RelativeTime value={runs.couldnt.at} />
            {on(runs.couldnt.ticket, runs.couldnt.ref)}: {runs.couldnt.reason}.
          </span>
        </p>
      )}
    </>
  );
}
