"use client";

// Who can start workflows from the desk (1.41.0, lib/helpdesk/workflow-starters).
//
//   WorkflowSettings       Desk settings → Workflows: the desk's list of groups, and each workflow's own choice
//   WorkflowStartersLine   one workflow's choice in words with Change, for the builder
//   StartersNotice         the people in the chosen groups who can't open the desk

import { useCallback, useEffect, useId, useState } from "react";
import Link from "next/link";
import { Workflow } from "lucide-react";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { EntityPicker } from "@/components/EntityPicker";
import { FormError, SectionEmpty } from "@/components/form";
import { Modal } from "@/components/Modal";
import { PageHeader } from "@/components/PageHeader";
import { PageContainer } from "@/components/PageWidth";
import { RadioCards } from "@/components/PolicyFields";
import { SaveRow } from "@/components/SaveRow";
import { LoadingRow } from "@/components/Spinner";
import { toast } from "@/components/Toasts";
import { useLeaveGuard, useUnsavedChanges } from "@/lib/use-unsaved";
import { HD_START_BY_LABEL, type HdStartBy, type HdWorkflowStarters } from "@/lib/helpdesk/workflow-start-shared";
import { getJson, sendJson } from "../api";
import { useCan } from "../me";

const URL_ = "/api/helpdesk/admin/workflow-starters";
type Group = HdWorkflowStarters["groups"][number];
type Row = HdWorkflowStarters["workflows"][number];

function useStarters() {
  const [data, setData] = useState<HdWorkflowStarters | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      setData(await getJson<HdWorkflowStarters>(URL_, "Couldn't load who can start workflows."));
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => void load(), [load]);
  return { data, error, load };
}

const peopleCount = (n: number) => (n === 1 ? "1 person" : `${n} people`);

/** "3 of the 12 people in Payroll can't open the desk": being listed gives them nothing until they can. */
function StartersNotice({ groups, ids }: { groups: Group[]; ids: number[] }) {
  const can = useCan();
  const some = groups.filter((g) => ids.includes(g.id) && g.no_desk > 0);
  const empty = groups.filter((g) => ids.includes(g.id) && g.members === 0);
  if (!some.length && !empty.length) return null;
  return (
    <ul className="mt-2 space-y-1 text-xs text-slate-500" aria-live="polite">
      {some.map((g) => (
        <li key={g.id}>
          {g.no_desk === g.members ? (g.members === 1 ? "The one person" : `All ${g.members} people`) : `${g.no_desk} of the ${peopleCount(g.members)}`} in {g.name} can&apos;t open the desk, so can&apos;t start one.{" "}
          {can("agents.assign_roles") && (
            <Link href="/desk/settings/agents" className="link">
              Give them a desk role
            </Link>
          )}
        </li>
      ))}
      {empty.map((g) => (
        <li key={g.id}>{g.name} has nobody in it.</li>
      ))}
    </ul>
  );
}

function GroupsPicker({ groups, ids, onChange }: { groups: Group[]; ids: number[]; onChange: (ids: number[]) => void }) {
  return (
    <>
      <EntityPicker
        options={groups.map((g) => ({ id: g.id, label: g.name, sublabel: peopleCount(g.members) }))}
        value={ids}
        onChange={onChange}
        label="Groups that can start workflows"
        placeholder="Search groups…"
      />
      <StartersNotice groups={groups} ids={ids} />
    </>
  );
}

const names = (groups: Group[], ids: number[]) =>
  ids
    .map((id) => groups.find((g) => g.id === id)?.name)
    .filter(Boolean)
    .join(", ");

/** A workflow's choice in words. */
function inWords(w: Row, d: HdWorkflowStarters): string {
  if (w.start_by === "groups") return names(d.groups, w.group_ids) || HD_START_BY_LABEL.admins;
  if (w.start_by === "admins") return HD_START_BY_LABEL.admins;
  return `${HD_START_BY_LABEL.desk} (${names(d.groups, d.group_ids) || (d.set ? "desk Admins only" : "no groups yet")})`;
}

/** One workflow's choice: the desk's list, its own groups, or desk Admins only. */
function ChoiceDialog({ w, d, onClose, onSaved }: { w: Row; d: HdWorkflowStarters; onClose: () => void; onSaved: () => void }) {
  const titleId = useId();
  const [by, setBy] = useState<HdStartBy>(w.start_by);
  const [ids, setIds] = useState<number[]>(w.group_ids);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (by === "groups" && !ids.length) {
      setError("Choose at least one group.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await sendJson(`/api/helpdesk/admin/workflows/${w.id}/starters`, "PUT", { start_by: by, group_ids: ids }, "Couldn't save who can start it.");
      toast("ok", "Saved.");
      onSaved();
      onClose();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} labelledBy={titleId} className="max-h-[calc(100vh-2rem)] w-full max-w-md overflow-y-auto rounded-xl border border-slate-200 bg-surface p-5 shadow-modal">
      <form onSubmit={save} noValidate>
        <h2 id={titleId} className="mb-4 text-base font-semibold text-slate-900">
          Who can start {w.title}
        </h2>
        <RadioCards
          label="Who can start it from the desk"
          name="start-by"
          value={by}
          onChange={setBy}
          options={[
            { value: "desk", label: HD_START_BY_LABEL.desk, description: d.group_ids.length ? `${names(d.groups, d.group_ids)}, and desk Admins.` : "The list in Desk settings, Workflows." },
            { value: "groups", label: HD_START_BY_LABEL.groups, description: "Only these, and desk Admins.", extra: <GroupsPicker groups={d.groups} ids={ids} onChange={setIds} /> },
            { value: "admins", label: HD_START_BY_LABEL.admins, description: "Nobody else starts it from the desk." },
          ]}
        />
        <p className="mt-3 text-xs text-slate-500">This counts for a ticket&apos;s own Start a workflow too. Get help is not affected.</p>
        <FormError className="mt-3">{error}</FormError>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" busy={busy}>
            Save
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** The builder's line: "Who can start it from the desk: Same as the desk (Payroll)  Change". */
export function WorkflowStartersLine({ workflowId }: { workflowId: number }) {
  const { data, load } = useStarters();
  const [open, setOpen] = useState(false);
  const w = data?.workflows.find((x) => x.id === workflowId);
  if (!data || !w) return null;
  return (
    <p className="mt-3 text-sm text-slate-600">
      Who can start it from the desk: <span className="font-medium text-slate-800">{inWords(w, data)}</span>{" "}
      {w.can_edit && (
        <button type="button" className="link" onClick={() => setOpen(true)}>
          Change
        </button>
      )}
      {open && <ChoiceDialog w={w} d={data} onClose={() => setOpen(false)} onSaved={() => void load()} />}
    </p>
  );
}

export function WorkflowSettings() {
  const { data, error, load } = useStarters();
  const [ids, setIds] = useState<number[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<Row | null>(null);
  const { dirty, markDirty, markClean, hasUnsavedChanges } = useUnsavedChanges(JSON.stringify(ids));
  useLeaveGuard(dirty, hasUnsavedChanges);
  // The list as saved, until it is changed here.
  useEffect(() => {
    if (data) setIds((cur) => cur ?? data.group_ids);
  }, [data]);

  if (error && !data) return <PageContainer><p className="notice-error rounded-lg border px-3 py-2 text-sm">{error}</p></PageContainer>;
  if (!data || !ids) return <PageContainer><LoadingRow className="py-10" /></PageContainer>;

  async function save(next: number[]) {
    setBusy(true);
    try {
      const r = await sendJson<{ group_ids: number[] }>(URL_, "PUT", { group_ids: next }, "Couldn't save who can start workflows.");
      setIds(r.group_ids);
      markClean(JSON.stringify(r.group_ids));
      toast("ok", "Saved.");
      await load();
    } catch (e) {
      toast("error", (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageContainer>
      <PageHeader icon={<Workflow />} title="Workflows" subtitle="Who can start a workflow from the desk, with or without a ticket." />
      <div className="flex flex-col gap-4">
        <Card
          id="workflow-starters"
          className="scroll-mt-6"
          title="Who can start workflows from the desk"
          description="People in these groups get Start a workflow, whatever their desk role. Desk Admins always can."
        >
          {data.can_edit ? (
            <GroupsPicker
              groups={data.groups}
              ids={ids}
              onChange={(next) => {
                markDirty();
                setIds(next);
              }}
            />
          ) : (
            <p className="text-sm text-slate-700">{names(data.groups, data.group_ids) || "No groups yet."} Only a desk Admin changes this list: it covers every desk department.</p>
          )}
          {data.set && !data.group_ids.length ? (
            <div role="note" className="notice-warn mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border px-3 py-2 text-sm">
              <span className="min-w-0 flex-1">The groups chosen here were deleted, so only desk Admins can start workflows. Choose others, or let desk roles decide again.</span>
              {data.can_edit && (
                <Button variant="secondary" size="sm" busy={busy} onClick={() => void save([])}>
                  Let desk roles decide
                </Button>
              )}
            </div>
          ) : (
            <p className="mt-3 text-sm text-slate-600">
              {data.set
                ? "Starting one from a ticket, New ticket and Claude's suggestions follow this list too. Empty it to let desk roles decide there again."
                : "With no groups, only desk Admins start one without a ticket; on a ticket the desk role decides, as it does now. Once you choose groups, they decide everywhere on the desk."}
            </p>
          )}
        </Card>
        <Card id="workflow-own-starters" className="scroll-mt-6" title="For one workflow" description="A workflow can have its own groups instead, or be for desk Admins only.">
          {data.workflows.length === 0 ? (
            <SectionEmpty action={{ href: "/desk/workflows", label: "Workflows" }}>No workflows yet.</SectionEmpty>
          ) : (
            <ul className="-my-2 divide-y divide-slate-100">
              {data.workflows.map((w) => (
                <li key={w.id} className="flex items-center gap-3 py-2 text-sm">
                  <span className="min-w-0 flex-1">
                    <Link href={`/desk/workflows/${encodeURIComponent(w.slug)}`} className="block truncate font-medium text-slate-900 hover:underline">
                      {w.title}
                    </Link>
                    <span className="block truncate text-xs text-slate-500">
                      {inWords(w, data)}
                      {!w.published && " · not published"}
                    </span>
                  </span>
                  {w.can_edit && (
                    <Button variant="secondary" size="sm" onClick={() => setOpen(w)} aria-label={`Change who can start ${w.title}`}>
                      Change
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      {data.can_edit && <SaveRow dirty={dirty} busy={busy} onSave={() => void save(ids)} />}
      {open && <ChoiceDialog w={open} d={data} onClose={() => setOpen(null)} onSaved={() => void load()} />}
    </PageContainer>
  );
}
