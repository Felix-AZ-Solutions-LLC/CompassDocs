"use client";

// The workflow builder (/desk/workflows/[slug]). Since 1.42.0 it is an
// outline (./WorkflowOutline, STYLEGUIDE §The workflow outline): what starts
// the workflow on one line, then its steps in stages, one line each, edited
// where they stand. Picture shows the same workflow as cards, to look at and
// to print. This file is the workflow around it: loading, saving, undo,
// publishing, its name and its desk department.
//
// Edits go into a working draft: Save draft keeps it unpublished, Test run
// shows what each step would do (a dry run on the server), Publish changes
// makes it what new requests run. Running requests keep the version they
// started with. What keeps a draft from being saved is said on the line it
// belongs to (./outline problems).
//
// 1.20.23: the Desk department field under the header moves the workflow
// (saved at once, like Rename); a workflow of a department the person
// doesn't manage opens read-only (Test run only).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, Copy, Layers, ListTree, Pencil, Printer, Redo2, SquareCheck, Trash2, Undo2, Workflow, Waypoints } from "lucide-react";
import { Button, iconButtonClass } from "@/components/Button";
import { CARD_CLASS } from "@/components/Card";
import { MoreMenu } from "@/components/MoreMenu";
import { PageHeader } from "@/components/PageHeader";
import { Segmented } from "@/components/Segmented";
import { LoadingRow } from "@/components/Spinner";
import { EmptyState, Select, Toggle } from "@/components/form";
import { confirmDialog, promptDialog } from "@/components/Dialog";
import { toast } from "@/components/Toasts";
import { useLeaveGuard, useUnsavedChanges } from "@/lib/use-unsaved";
import type { HdFormField, HdRequestType, HdWorkflowDefinition } from "@/lib/helpdesk/types";
import type { HdWorkflowListRow } from "@/lib/helpdesk/workflows";
import { getJson, itemOf, sendJson } from "../api";
import { useTeams } from "../admin-data";
import { usePeople } from "../people";
import { useWorkflows, workflowHref } from "./WorkflowsLayout";
import { TestRunModal } from "./TestRunModal";
import { toastDeletedSetting } from "../settings/DeletedSettings";
import { showsSteps } from "@/lib/helpdesk/run-steps-shared";
import { DeskDepartmentSelect, deptPayload, deptValue, deskDepartmentsChanged, useDeskDepartmentChoices } from "../settings/DeskDepartmentField";
import { deskDepartmentLabel } from "@/lib/helpdesk/desk-departments-shared";
import { WorkflowStartersLine } from "../settings/WorkflowStarters";
import { BuilderCtx, type Builder } from "./builder-context";
import { startedBy } from "./model";
import { brokeSaid, changeLines, nobodyGets, problems as problemsOf, read, suggestStages, withoutBlanks, type Known } from "./outline";
import { useHistory } from "./use-history";
import { WorkflowOutline, useFocusAfter } from "./WorkflowOutline";
import { WorkflowPicture } from "./WorkflowPicture";

const NO_FORM: HdFormField[] = [];

export function WorkflowBuilder({ slug }: { slug: string }) {
  const router = useRouter();
  const { workflows, types, reload, reloadTypes } = useWorkflows();
  const { teams } = useTeams();
  const people = usePeople();
  const listRow = workflows?.find((w) => w.slug === slug || String(w.id) === slug) ?? null;
  const [wf, setWf] = useState<HdWorkflowListRow | null>(null);
  const { def, load: setDef, change: changeDef, undo, redo, canUndo, canRedo } = useHistory();
  const [view, setView] = useState<"outline" | "picture">("outline");
  // What is set once and rarely again stays folded, so the steps come first.
  const [setup, setSetup] = useState(false);
  const [picking, setPicking] = useState(false);
  const [settings, setSettings] = useState<ReadonlySet<string>>(new Set());
  /** A save was tried: everything missing is said, not only what a move or the form broke. */
  const [tried, setTried] = useState(false);
  /** What just happened, for a screen reader. */
  const [said, setSaid] = useState("");
  const focus = useFocusAfter();
  const pane = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState<"" | "save" | "publish">("");
  const [testOpen, setTestOpen] = useState(false);
  const [error, setError] = useState("");
  const snapshot = JSON.stringify(def);
  const { dirty, markDirty, markClean, hasUnsavedChanges } = useUnsavedChanges(snapshot);
  useLeaveGuard(dirty, hasUnsavedChanges);
  // 1.20.23: the workflow's desk department (settings/DeskDepartmentField), changed on its own like the name.
  const depts = useDeskDepartmentChoices("workflows");

  const load = useCallback(
    (id: number) =>
      getJson(`/api/helpdesk/admin/workflows/${id}`, "Couldn't load the workflow.")
        .then((d) => {
          const w = itemOf<HdWorkflowListRow>(d, "workflow");
          setWf(w);
          setDef(w.draft ?? w.definition);
          setError("");
        })
        .catch((e: Error) => setError(e.message)),
    [setDef]
  );

  useEffect(() => {
    if (listRow && listRow.id !== wf?.id) {
      setSettings(new Set());
      setTried(false);
      setPicking(false);
      void load(listRow.id);
    }
  }, [listRow, wf?.id, load]);

  const teamOptions = useMemo(() => (teams ?? []).map((t) => ({ id: t.id, name: t.name, member_ids: t.members.map((m) => m.user_id), manual: t.assignment_mode === "manual" })), [teams]);
  const trigger = types?.find((t) => t.id === def?.trigger.request_type_id) ?? types?.find((t) => t.workflow_id === wf?.id) ?? null;
  const form: HdFormField[] = trigger?.form ?? NO_FORM;
  const outline = useMemo(() => (def ? read(def) : null), [def]);
  const saved = useMemo(() => new Set(wf ? read(wf.draft ?? wf.definition).lines.map((l) => l.step.key) : []), [wf]);
  const known: Known = useMemo(() => ({ form, hasForm: !!trigger, teams: teamOptions, people, saved }), [form, trigger, teamOptions, people, saved]);
  // The teams and people load after the workflow: nothing is missing until they are here.
  const problems = useMemo(() => (def && teams && people && types ? problemsOf(def, known) : []), [def, known, teams, people, types]);

  if (workflows && !listRow) {
    return (
      <div className="min-w-0 flex-1 overflow-y-auto p-6">
        <EmptyState icon={<Workflow />} title="There's no such workflow" body="It may have been deleted or renamed." action={{ href: "/desk/workflows", label: "All workflows" }} />
      </div>
    );
  }
  if (error) {
    return (
      <div className="min-w-0 flex-1 p-6">
        <p className="notice-error rounded-lg border px-3 py-2 text-sm">{error}</p>
      </div>
    );
  }
  if (!wf || !def) return <LoadingRow className="flex-1 py-16" />;

  const readOnly = (wf as HdWorkflowListRow & { can_edit?: boolean }).can_edit === false;

  const change: Builder["change"] = (next, tag) => {
    if (readOnly) return;
    markDirty();
    changeDef(next, tag);
  };
  const builder: Builder = {
    def,
    outline: outline!,
    form,
    teams: teamOptions,
    people: people ?? [],
    requestTeamId: trigger?.team_id ?? null,
    readOnly,
    change,
    focus,
    edit: (keys, fn, tag) => change((now) => changeLines(now, keys, fn), tag),
    run: (r, then) => {
      if (!r.ok) {
        toast("error", r.why);
        return false;
      }
      if (then?.focus) focus(then.focus, then.all ? "all" : "end");
      change(r.def);
      const at = read(r.def).lines;
      const i = at.findIndex((l) => l.step.key === r.keys[0]);
      // A move says where it went, and what it put before the step it reads from.
      const broke = brokeSaid(def, r.def, known);
      setSaid(then?.said === "moved" ? (i >= 0 ? `Moved to place ${i + 1} of ${at.length}.` : "") : (then?.said ?? ""));
      if (broke) toast("error", broke);
      return true;
    },
  };
  const openSettings = (key: string, on: boolean) =>
    setSettings((was) => {
      const next = new Set(was);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });

  /** Say what is missing on its lines and go to the first; true when nothing is. */
  function complete(): boolean {
    if (!problems.length) return true;
    setTried(true);
    setView("outline");
    const first = problems[0];
    if (first.at === "settings") openSettings(first.key, true);
    requestAnimationFrame(() => {
      const line = document.querySelector<HTMLElement>(`[data-line="${CSS.escape(first.key)}"]`);
      const to = (first.at === "who" || first.at === "due" ? line?.querySelector<HTMLElement>(`[data-cell="${first.at === "who" ? "who" : "when"}"]`) : null) ?? document.querySelector<HTMLElement>(`[data-outline] [data-name="${CSS.escape(first.key)}"]`);
      to?.focus();
      to?.scrollIntoView({ block: "center" });
    });
    const n = new Set(problems.map((p) => p.key)).size;
    toast("error", n === 1 ? "One step needs something first. It is said on its line." : `${n} steps need something first. It is said on their lines.`);
    return false;
  }

  /** Ctrl+Z and Ctrl+Shift+Z (or Ctrl+Y) anywhere in the outline; a list's search box keeps its own. */
  function onKeyDown(e: React.KeyboardEvent) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || readOnly) return;
    const k = e.key.toLowerCase();
    if (k !== "z" && k !== "y") return;
    if (e.target instanceof Element && e.target.closest('[role="dialog"]')) return;
    e.preventDefault();
    takeBack(k === "z" && !e.shiftKey);
  }
  function takeBack(back: boolean) {
    if (back ? !canUndo : !canRedo) return;
    markDirty();
    (back ? undo : redo)();
    setSaid(back ? "Undone." : "Redone.");
    // The line that had the cursor may be gone with it.
    requestAnimationFrame(() => document.activeElement === document.body && pane.current?.focus({ preventScroll: true }));
  }

  async function save(): Promise<boolean> {
    if (!wf || !def || !complete()) return false;
    setBusy("save");
    try {
      // A line nobody filled in is no step.
      const d = await sendJson(`/api/helpdesk/admin/workflows/${wf.id}`, "PATCH", { draft: withoutBlanks(def, saved) }, "Couldn't save the draft.");
      const w = itemOf<HdWorkflowListRow>(d, "workflow");
      markClean(snapshot);
      setTried(false);
      if (w?.id) setWf(w);
      reload();
      return true;
    } catch (e) {
      toast("error", (e as Error).message);
      return false;
    } finally {
      setBusy("");
    }
  }

  async function publish() {
    if (!wf) return;
    if (!complete() || (dirty && !(await save()))) return;
    const ok = await confirmDialog({
      title: `Publish ${wf.title}?`,
      body:
        wf.runs_open > 0
          ? `New requests use these steps from now on. The ${wf.runs_open} already on their way finish on the version they started with.`
          : "New requests use these steps from now on.",
      confirmLabel: "Publish changes",
    });
    if (ok !== true) return;
    setBusy("publish");
    try {
      const d = await sendJson<{ workflow?: HdWorkflowListRow; version?: number }>(`/api/helpdesk/admin/workflows/${wf.id}/publish`, "POST", {}, "Couldn't publish the workflow.");
      toast("ok", `Published${d.version ? ` as version ${d.version}` : ""}.`);
      if (d.workflow) {
        setWf(d.workflow);
        setDef(d.workflow.draft ?? d.workflow.definition);
      }
      markClean(d.workflow ? JSON.stringify(d.workflow.draft ?? d.workflow.definition) : undefined);
      reload();
      if (trigger && !trigger.active) await offerForm(trigger);
    } catch (e) {
      toast("error", (e as Error).message);
    } finally {
      setBusy("");
    }
  }

  /** A ready-made workflow's form is made switched off: published, it is time to show it. */
  async function offerForm(t: HdRequestType) {
    const ok = await confirmDialog({
      title: `Show ${t.title} in Get help?`,
      body: "Its request form is switched off, so nobody can send it yet. Read its questions first if you haven't: Desk settings → Request types.",
      confirmLabel: "Show it",
      cancelLabel: "Not yet",
    });
    if (ok !== true) return;
    try {
      await sendJson(`/api/helpdesk/admin/request-types/${t.id}`, "PATCH", { active: 1 }, "Couldn't switch the form on.");
      toast("ok", `${t.title} is in Get help now.`);
      reloadTypes();
    } catch (e) {
      toast("error", (e as Error).message);
    }
  }

  async function rename() {
    if (!wf) return;
    const v = await promptDialog({ title: "Rename workflow", label: "Name", initial: wf.title, confirmLabel: "Rename" });
    if (!v || v.trim() === wf.title) return;
    try {
      const d = await sendJson(`/api/helpdesk/admin/workflows/${wf.id}`, "PATCH", { title: v.trim() }, "Couldn't rename the workflow.");
      const w = itemOf<HdWorkflowListRow>(d, "workflow");
      toast("ok", "Workflow renamed.");
      reload();
      if (w?.slug && w.slug !== slug) router.replace(`${workflowHref(w)}${window.location.search}`);
      else setWf((prev) => (prev ? { ...prev, title: v.trim() } : prev));
    } catch (e) {
      toast("error", (e as Error).message);
    }
  }

  /** 1.20.23: move the workflow to another desk department (or All departments, a desk Admin's choice). */
  async function moveDept(v: string) {
    if (!wf) return;
    try {
      const d = await sendJson(`/api/helpdesk/admin/workflows/${wf.id}`, "PATCH", { desk_department_id: deptPayload(v) }, "Couldn't move the workflow.");
      const w = itemOf<HdWorkflowListRow>(d, "workflow");
      setWf((prev) => (prev ? { ...prev, desk_department_id: w?.desk_department_id ?? deptPayload(v) } : prev));
      deskDepartmentsChanged();
      reload();
      toast("ok", "Desk department changed.");
    } catch (e) {
      toast("error", (e as Error).message);
    }
  }

  async function discard() {
    if (!wf) return;
    const ok = await confirmDialog({
      title: "Discard the unpublished changes?",
      body: "The workflow goes back to its published steps. This cannot be undone.",
      confirmLabel: "Discard changes",
      danger: true,
    });
    if (ok !== true) return;
    try {
      const d = await sendJson(`/api/helpdesk/admin/workflows/${wf.id}`, "PATCH", { draft: null }, "Couldn't discard the changes.");
      const w = itemOf<HdWorkflowListRow>(d, "workflow");
      setWf(w);
      setDef(w.draft ?? w.definition);
      markClean(JSON.stringify(w.draft ?? w.definition));
      reload();
      toast("ok", "Changes discarded.");
    } catch (e) {
      toast("error", (e as Error).message);
    }
  }

  async function remove() {
    if (!wf) return;
    const ok = await confirmDialog({
      title: `Delete ${wf.title}?`,
      body: `${wf.request_types.length ? `${wf.request_types.map((r) => r.title).join(", ")} stop starting it. ` : ""}Requests already on their way finish their steps. You can put it back for 30 days.`,
      confirmLabel: "Delete workflow",
      danger: true,
    });
    if (ok !== true) return;
    try {
      const d = await sendJson<{ kept?: number }>(`/api/helpdesk/admin/workflows/${wf.id}`, "DELETE", undefined, "Couldn't delete the workflow.");
      markClean();
      toastDeletedSetting("workflow", wf.title, d.kept, () => {
        reload();
        router.push(workflowHref(wf));
      });
      reload();
      router.push(`/desk/workflows${window.location.search}`);
    } catch (e) {
      toast("error", (e as Error).message);
    }
  }

  /** 1.29.14: a copy as an unpublished draft, opened for editing. */
  async function duplicate() {
    if (!wf) return;
    try {
      const d = await sendJson(`/api/helpdesk/admin/workflows/${wf.id}/duplicate`, "POST", {}, "Couldn't duplicate the workflow.");
      const copy = itemOf<HdWorkflowListRow>(d, "workflow");
      toast("ok", `${copy.title} is ready to edit. Nothing runs until you publish it.`);
      reload();
      router.push(workflowHref(copy));
    } catch (e) {
      toast("error", (e as Error).message);
    }
  }

  const lines = outline!.lines.filter((l) => l.step.title?.trim() || l.step.kind !== "task");
  const n = lines.length;
  const stages = outline!.stages.length;
  const state = !wf.published ? "not published yet" : dirty || wf.has_changes ? "unpublished changes" : "published";
  const starters = startedBy(wf, types ?? []);
  const said_now = tried ? problems : problems.filter((p) => p.broken);
  const waiting = lines.filter((l) => nobodyGets(l.step, teamOptions));
  const waitTeams = [...new Set(waiting.map((l) => (l.step.kind === "task" ? l.step.team_id : 0)))].map((id) => teamOptions.find((t) => t.id === id)?.name).filter(Boolean) as string[];
  const inStages = readOnly || stages ? null : suggestStages(withoutBlanks(def, saved), form);

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto print:overflow-visible">
      {/* 1.20.27: sm:py-8, so the title sits where every PageContainer page puts it. */}
      <section ref={pane} tabIndex={-1} aria-label="Steps" onKeyDown={onKeyDown} className="mx-auto w-full min-w-0 max-w-5xl px-4 py-5 outline-none sm:px-6 sm:py-8">
        <PageHeader
          icon={<Workflow />}
          title={wf.title}
          subtitle={`${n} ${n === 1 ? "step" : "steps"}${stages ? ` in ${stages} ${stages === 1 ? "stage" : "stages"}` : ""} · ${state}`}
          className="mb-5"
          actions={
            <span className="contents print:hidden">
              <Button variant="secondary" onClick={() => complete() && setTestOpen(true)}>
                Test run
              </Button>
              {readOnly ? (
                <Button variant="secondary" icon={<Copy />} onClick={duplicate}>
                  Duplicate
                </Button>
              ) : (
                <>
                  {dirty && (
                    <Button variant="secondary" busy={busy === "save"} disabled={!!busy} onClick={() => void save().then((ok) => ok && toast("ok", "Draft saved."))}>
                      Save draft
                    </Button>
                  )}
                  <Button busy={busy === "publish"} disabled={!!busy || (!dirty && !wf.has_changes && !!wf.published)} onClick={publish}>
                    {wf.published ? "Publish changes" : "Publish"}
                  </Button>
                  <MoreMenu
                    name={wf.title}
                    variant="bordered"
                    size="md"
                    items={[
                      { key: "rename", label: "Rename…", icon: <Pencil />, onClick: rename },
                      { key: "copy", label: "Duplicate", icon: <Copy />, onClick: duplicate },
                      wf.has_changes && { key: "discard", label: "Discard unpublished changes…", icon: <Undo2 />, onClick: discard },
                      { key: "delete", label: "Delete workflow…", icon: <Trash2 />, danger: true, onClick: remove },
                    ]}
                  />
                </>
              )}
            </span>
          }
        />
        {dirty && <p className="-mt-3 mb-4 text-xs ink-warn print:hidden">Unsaved changes</p>}
        {readOnly ? (
          <p className="mb-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700" role="note">
            This workflow belongs to {deskDepartmentLabel(wf.desk_department_id, depts?.departments ?? [])}, which you don&apos;t manage. You can read it and test it, not change it.
          </p>
        ) : (
          <div className="-mt-3 mb-4 print:hidden">
            <button type="button" aria-expanded={setup} aria-controls="wf-setup" onClick={() => setSetup((o) => !o)} className="-ml-1.5 inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-md px-1.5 text-left text-sm font-medium text-slate-700 transition hover:bg-slate-100 pointer-coarse:min-h-11">
              <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform motion-reduce:transition-none ${setup ? "" : "-rotate-90"}`} aria-hidden />
              Who sees it and who can start it
            </button>
            {setup && (
              <div id="wf-setup" className="mb-5 mt-2 max-w-md">
                <DeskDepartmentSelect
                  choices={depts}
                  value={deptValue(wf.desk_department_id)}
                  onChange={(v) => void moveDept(v)}
                  disabled={!!busy}
                  help="Agents of this desk department's teams can start its request types from the desk. Requests already on their way are not affected."
                />
                <Toggle
                  className="mt-3"
                  label="The person who asked sees each step"
                  help={def.stages?.length ? "Off: they see the stages, with how much of each is done." : "Off: they see only how many steps are done."}
                  checked={showsSteps(def)}
                  onChange={(on) => change({ ...def, show_steps: on })}
                />
                <WorkflowStartersLine key={wf.id} workflowId={wf.id} />
              </div>
            )}
          </div>
        )}

        <BuilderCtx.Provider value={builder}>
          <div className={CARD_CLASS}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-slate-200 px-4 py-3">
              <label htmlFor="wf-form" className="text-sm text-slate-600">
                Starts when someone sends
              </label>
              <span className="min-w-0 max-w-full flex-1 basis-48 sm:max-w-xs">
                <Select id="wf-form" dense disabled={readOnly} value={def.trigger.request_type_id ?? ""} onChange={(e) => change({ ...def, trigger: { request_type_id: e.target.value ? Number(e.target.value) : null } })}>
                  <option value="">Choose a request form</option>
                  {(types ?? []).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </Select>
              </span>
              <span className="text-xs text-slate-500 print:hidden">
                {starters.length ? `Started now by ${starters.map((l) => l.title).join(", ")}.` : def.trigger.request_type_id ? "From when you publish." : ""}{" "}
                <Link href="/desk/settings/request-types" className="link">
                  Request types
                </Link>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-3 py-2 print:hidden">
              <Segmented
                size="sm"
                label="View"
                value={view}
                onChange={setView}
                options={[
                  { value: "outline", label: "Outline", icon: ListTree },
                  { value: "picture", label: "Picture", icon: Waypoints },
                ]}
              />
              <span className="flex-1" />
              {view === "picture" ? (
                <Button variant="secondary" size="sm" icon={<Printer />} onClick={() => window.print()}>
                  Print
                </Button>
              ) : (
                !readOnly && (
                  <>
                    {inStages && (
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={<Layers />}
                        onClick={() => {
                          change(inStages);
                          toast("ok", `In ${inStages.stages!.length} stages, by ${form.some((f) => f.type === "date") ? "their dates" : "what comes first"}. No step moved: rename the stages, or undo.`);
                        }}
                      >
                        Put these in stages
                      </Button>
                    )}
                    {n > 1 && (
                      <Button variant={picking ? "secondary" : "ghost"} size="sm" icon={<SquareCheck />} aria-pressed={picking} onClick={() => setPicking(!picking)}>
                        Select
                      </Button>
                    )}
                    <span className="flex shrink-0">
                      <button type="button" aria-label="Undo" data-tt="Undo (Ctrl+Z)" disabled={!canUndo} onClick={() => takeBack(true)} className={iconButtonClass("quiet", "sm")}>
                        <Undo2 aria-hidden />
                      </button>
                      <button type="button" aria-label="Redo" data-tt="Redo (Ctrl+Shift+Z)" disabled={!canRedo} onClick={() => takeBack(false)} className={iconButtonClass("quiet", "sm")}>
                        <Redo2 aria-hidden />
                      </button>
                    </span>
                  </>
                )
              )}
            </div>
            {waiting.length > 0 && !readOnly && view === "outline" && (
              <p className="border-b border-slate-200 px-4 py-2 text-xs ink-warn" role="status">
                {waiting.length === 1 ? "1 step waits" : `${waiting.length} steps wait`} until someone takes {waiting.length === 1 ? "it" : "them"}: {waitTeams.length > 1 ? `${waitTeams.slice(0, -1).join(", ")} and ${waitTeams[waitTeams.length - 1]} don't share their tickets out` : `${waitTeams[0]} doesn't share its tickets out`}. Choose people, or{" "}
                <Link href="/desk/settings/assignment" className="link">
                  change how {waitTeams.length > 1 ? "they share" : `${waitTeams[0]} shares`} tickets
                </Link>
                .
              </p>
            )}
            {view === "picture" ? (
              <WorkflowPicture
                trigger={trigger ? `Someone sends the ${trigger.title} form` : "No request form starts it yet"}
                teamIcon={(id) => teams?.find((t) => t.id === id)?.icon}
                onOpen={(key) => {
                  setView("outline");
                  focus(key);
                }}
              />
            ) : (
              <WorkflowOutline key={wf.id} problems={said_now} picking={picking} onPicking={setPicking} settings={settings} onSettings={openSettings} />
            )}
          </div>
          <p className="sr-only" role="status">
            {said}
          </p>
        </BuilderCtx.Provider>
      </section>

      <TestRunModal open={testOpen} onClose={() => setTestOpen(false)} workflowId={wf.id} definition={withoutBlanks(def, saved)} form={form} />
    </div>
  );
}
