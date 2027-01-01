"use client";

// /desk/workflows: the workflows rail (each with its request type's icon
// and how many requests it ran this month) beside the builder. Under lg
// the rail and the builder stack: the rail alone at /desk/workflows, the
// builder alone (with a link back) once a workflow is open.
// 1.20.23: the rail lists the person's desk departments' workflows and All
// departments'; with more than one department, a Desk department filter and
// each row's department under its name (settings/DeskDepartmentField).

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useScrollMemory } from "@/lib/scroll-memory";
import { withParams } from "@/lib/list-params";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Plus, Workflow } from "lucide-react";
import { iconButtonClass } from "@/components/Button";
import { railRowClass, railIconClass } from "@/components/RailLink";
import { LoadingRow } from "@/components/Spinner";
import { SectionEmpty } from "@/components/form";
import type { HdRequestType } from "@/lib/helpdesk/types";
import type { HdWorkflowListRow } from "@/lib/helpdesk/workflows";
import { getJson, listOf } from "../api";
import { useRequestTypes } from "../admin-data";
import { TeamIcon } from "../TeamIcon";
import { DeletedSettings } from "../settings/DeletedSettings";
import { DeskDepartmentFilter, deptPayload, byDeskDepartment, useDeskDepartmentChoices, useDeskDepartmentFilter } from "../settings/DeskDepartmentField";
import { NewWorkflow, type NewWhat } from "./NewWorkflow";
import { deskDepartmentLabel } from "@/lib/helpdesk/desk-departments-shared";

interface Ctx {
  workflows: HdWorkflowListRow[] | null;
  types: HdRequestType[] | null;
  reload: () => void;
  reloadTypes: () => void;
  /** Open New workflow, or one of its choices. */
  create: (what?: NewWhat) => void;
}
const WfCtx = createContext<Ctx>({ workflows: null, types: null, reload: () => {}, reloadTypes: () => {}, create: () => {} });
export const useWorkflows = () => useContext(WfCtx);

export function workflowHref(w: { slug: string; id: number }) {
  return `/desk/workflows/${encodeURIComponent(w.slug || String(w.id))}`;
}

export function WorkflowsLayout({ children }: { children: ReactNode }) {
  const [workflows, setWorkflows] = useState<HdWorkflowListRow[] | null>(null);
  const [error, setError] = useState("");
  const { types, reload: reloadTypes } = useRequestTypes();
  const params = useParams<{ slug?: string }>();
  const router = useRouter();
  const open = params?.slug ? decodeURIComponent(params.slug) : null;
  const depts = useDeskDepartmentChoices("workflows");
  const [deptFilter, setDeptFilter] = useDeskDepartmentFilter(depts);

  const listRef = useRef<HTMLDivElement>(null);
  useScrollMemory(listRef, "workflows", deptFilter);

  const reload = useCallback(() => {
    getJson("/api/helpdesk/admin/workflows", "Couldn't load the workflows.")
      .then((d) => {
        setWorkflows(listOf<HdWorkflowListRow>(d, "workflows"));
        setError("");
      })
      .catch((e: Error) => setError(e.message));
  }, []);
  useEffect(() => reload(), [reload]);

  const [making, setMaking] = useState<{ what: NewWhat } | null>(null);
  const create = useCallback((what: NewWhat = null) => setMaking({ what }), []);

  const iconFor = (w: HdWorkflowListRow) => {
    const rt = types?.find((t) => t.workflow_id === w.id || w.request_types?.some((x) => x.id === t.id));
    return rt?.icon || "";
  };

  return (
    <WfCtx.Provider value={{ workflows, types, reload, reloadTypes, create }}>
      <div className="flex min-h-0 min-w-0 flex-1">
        <aside
          aria-label="Workflows"
          className={`min-h-0 w-full shrink-0 flex-col border-slate-200 bg-surface print:hidden! lg:flex lg:w-64 lg:border-r ${open ? "hidden" : "flex"}`}
        >
          <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-4">
            <h2 className="text-base font-semibold text-slate-900">Workflows</h2>
            <button type="button" onClick={() => create()} data-tt="New workflow" aria-label="New workflow" className={iconButtonClass("bordered", "sm")}>
              <Plus aria-hidden />
            </button>
          </div>
          {depts?.filter && (
            <div className="px-4 pb-2">
              <DeskDepartmentFilter choices={depts} value={deptFilter} onChange={setDeptFilter} />
            </div>
          )}
          <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
            {error && <p className="px-2 py-3 text-sm text-red-600">{error}</p>}
            {workflows && workflows.length > 0 && byDeskDepartment(workflows, deptFilter).length === 0 && (
              <SectionEmpty className="px-2 py-3" action={{ onClick: () => setDeptFilter(""), label: "Show every desk department" }}>
                No workflow in this desk department.
              </SectionEmpty>
            )}
            {!error && workflows === null && <LoadingRow className="py-6" />}
            {workflows && workflows.length === 0 && (
              <SectionEmpty className="px-2 py-3" action={{ onClick: () => create(), label: "New workflow" }}>
                No workflows yet. Start from a ready-made one, or build your own.
              </SectionEmpty>
            )}
            <ul className="flex flex-col gap-0.5">
              {(workflows ? byDeskDepartment(workflows, deptFilter) : null)?.map((w) => {
                const on = open === w.slug || open === String(w.id);
                return (
                  <li key={w.id}>
                    <Link href={`${workflowHref(w)}${withParams("", { dept: deptFilter || null })}`} aria-current={on ? "page" : undefined} className={`${railRowClass(on)} items-start`}>
                      <span className={`mt-0.5 ${railIconClass(on)}`}>
                        {iconFor(w) ? <TeamIcon name={iconFor(w)} /> : <Workflow className="h-4 w-4" aria-hidden />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{w.title}</span>
                        <span className="block text-xs font-normal text-slate-500">
                          {w.runs_recent} this month
                          {!w.published ? " · draft" : w.has_changes ? " · unpublished changes" : ""}
                          {depts?.filter ? ` · ${deskDepartmentLabel(w.desk_department_id, depts.departments)}` : ""}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <DeletedSettings kind="workflow" when={workflows} onBack={() => reload()} className="mt-4 px-2" />
          </div>
        </aside>
        <div className={`min-h-0 min-w-0 flex-1 ${open ? "flex" : "hidden lg:flex"}`}>{children}</div>
      </div>
      {making && (
        <NewWorkflow
          start={making.what}
          // Filtered to one desk department, the new one goes there.
          deptId={deptFilter ? deptPayload(deptFilter) : undefined}
          onClose={() => setMaking(null)}
          onMade={(w) => {
            setMaking(null);
            reload();
            reloadTypes();
            router.push(workflowHref(w));
          }}
        />
      )}
    </WfCtx.Provider>
  );
}
