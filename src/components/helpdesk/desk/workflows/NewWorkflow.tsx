"use client";

// New workflow (1.42.0, STYLEGUIDE §The workflow outline, "Ready-made
// workflows"): the ready-made ones first, then an empty one. A ready-made
// one asks for a name and one team for each job, guessed from the teams'
// names, and makes a draft with its request form. Nothing runs until the
// draft is published.

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { ArrowLeft, FilePlus2, X } from "lucide-react";
import { Button, iconButtonClass } from "@/components/Button";
import { Modal } from "@/components/Modal";
import { Field, FormError, Select, TextInput } from "@/components/form";
import { LoadingRow } from "@/components/Spinner";
import { toast } from "@/components/Toasts";
import type { HdWorkflowListRow } from "@/lib/helpdesk/workflows";
import { READY_MADE, WORKFLOW_ROLES, buildReadyMade, guessTeam, stepCount, type ReadyMade, type WorkflowRole } from "@/lib/helpdesk/workflow-templates";
import { itemOf, sendJson } from "../api";
import { useTeams } from "../admin-data";
import { TeamIcon } from "../TeamIcon";

const CARD =
  "flex h-full w-full items-start gap-3 rounded-xl border border-slate-200 bg-surface p-4 text-left shadow-xs transition hover:border-compass-300 hover:bg-slate-50";
const TILE = "grid h-8 w-8 shrink-0 place-items-center rounded-full bg-compass-50 text-compass-700";

/** The ready-made workflows as cards, and the empty one after them. */
export function ReadyMadeCards({ onPick, onEmpty }: { onPick: (t: ReadyMade) => void; onEmpty: () => void }) {
  return (
    <ul className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr))]" aria-label="Ready-made workflows">
      {READY_MADE.map((t) => (
        <li key={t.key}>
          <button type="button" onClick={() => onPick(t)} className={CARD}>
            <span className={TILE}>
              <TeamIcon name={t.icon} />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-slate-900">{t.title}</span>
              <span className="mt-0.5 block text-xs text-slate-500">{t.says}</span>
            </span>
          </button>
        </li>
      ))}
      <li>
        <button type="button" onClick={onEmpty} className={`${CARD} border-dashed shadow-none`}>
          <span className={`${TILE} bg-slate-100! text-slate-600!`}>
            <FilePlus2 className="h-4 w-4" aria-hidden />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-slate-900">Start empty</span>
            <span className="mt-0.5 block text-xs text-slate-500">Type the steps yourself, or paste a list</span>
          </span>
        </button>
      </li>
    </ul>
  );
}

export type NewWhat = ReadyMade | "empty" | null;

export function NewWorkflow({
  start,
  deptId,
  onClose,
  onMade,
}: {
  /** Opened from a card of the empty state: straight to its questions. */
  start: NewWhat;
  /** The desk department the list is filtered to, for the new one; undefined = the usual one. */
  deptId?: number | null;
  onClose: () => void;
  onMade: (w: HdWorkflowListRow) => void;
}) {
  const id = useId();
  const [what, setWhat] = useState<NewWhat>(start);
  const [busy, setBusy] = useState(false);
  const title = !what ? "New workflow" : what === "empty" ? "Start empty" : what.title;

  async function send(url: string, body: object, said: (d: unknown) => string, failed: string): Promise<string | null> {
    setBusy(true);
    try {
      const d = await sendJson(url, "POST", { ...body, ...(deptId === undefined ? {} : { desk_department_id: deptId }) }, failed);
      toast("ok", said(d));
      onMade(itemOf<HdWorkflowListRow>(d, "workflow"));
      return null;
    } catch (e) {
      setBusy(false);
      return (e as Error).message;
    }
  }

  return (
    <Modal open onClose={onClose} labelledBy={id} className={`flex max-h-[85vh] w-full flex-col rounded-xl border border-slate-200 bg-surface shadow-modal ${what ? "max-w-lg" : "max-w-2xl"}`}>
      <div className="flex items-start gap-2 px-5 pt-5">
        {what && (
          <button type="button" onClick={() => setWhat(null)} aria-label="Back to the choices" data-tt="Back" className={iconButtonClass("quiet", "sm", "-ml-1.5")}>
            <ArrowLeft aria-hidden />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <h2 id={id} className="text-base font-semibold text-slate-900">
            {title}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {!what ? "Pick the closest one and change it, or start empty. Nothing runs until you publish." : what === "empty" ? "Name it for the request it handles. You add the steps next." : `${what.says}.`}
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" data-tt="Close" className={iconButtonClass("quiet", "sm")}>
          <X aria-hidden />
        </button>
      </div>
      {!what ? (
        <div className="min-h-0 overflow-y-auto px-5 py-5">
          <ReadyMadeCards onPick={setWhat} onEmpty={() => setWhat("empty")} />
        </div>
      ) : what === "empty" ? (
        <EmptyForm busy={busy} onClose={onClose} onSend={(t) => send("/api/helpdesk/admin/workflows", { title: t }, () => "Workflow created.", "Couldn't create the workflow.")} />
      ) : (
        <TeamsForm
          key={what.key}
          t={what}
          busy={busy}
          onClose={onClose}
          onSend={(t, teams) =>
            send(
              "/api/helpdesk/admin/workflows/ready-made",
              { template: what.key, title: t, teams },
              (d) => {
                const form = (d as { form?: { title: string; made: boolean } | null }).form;
                if (!form) return "Ready to edit. Choose the request form that starts it: making one is not part of your desk role.";
                return form.made ? `Ready to edit. Its request form, ${form.title}, is made too and stays hidden until you switch it on.` : `Ready to edit. The ${form.title} form starts it once you publish.`;
              },
              "Couldn't create the workflow."
            )
          }
        />
      )}
    </Modal>
  );
}

const FOOT = "flex justify-end gap-2 border-t border-slate-100 px-5 py-4";
const nameError = (v: string) => (!v.trim() ? "Give it a name." : v.trim().length > 200 ? "Keep it under 200 characters." : "");

function EmptyForm({ busy, onClose, onSend }: { busy: boolean; onClose: () => void; onSend: (title: string) => Promise<string | null> }) {
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  return (
    <form
      className="flex min-h-0 flex-col"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(nameError(title) || ((await onSend(title.trim())) ?? ""));
      }}
    >
      <div className="min-h-0 overflow-y-auto px-5 py-5">
        <Field label="Name" error={error || undefined}>
          <TextInput data-autofocus autoFocus value={title} placeholder="Office move" onChange={(e) => setTitle(e.target.value)} />
        </Field>
      </div>
      <div className={FOOT}>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" busy={busy}>
          Create workflow
        </Button>
      </div>
    </form>
  );
}

function TeamsForm({ t, busy, onClose, onSend }: { t: ReadyMade; busy: boolean; onClose: () => void; onSend: (title: string, teams: Partial<Record<WorkflowRole, number>>) => Promise<string | null> }) {
  const { teams: list, error: loadError } = useTeams();
  const [title, setTitle] = useState<string>(t.title);
  const [picked, setPicked] = useState<Partial<Record<WorkflowRole, number>> | null>(null);
  const [error, setError] = useState("");
  const [tried, setTried] = useState(false);
  useEffect(() => {
    if (list && !picked) setPicked(Object.fromEntries(t.roles.map((r) => [r.role, guessTeam(r.role, list)]).filter(([, id]) => id)));
  }, [list, picked, t]);
  const teams = list ?? [];
  const missing = (r: ReadyMade["roles"][number]) => !!r.needed && !picked?.[r.role];
  const used = [...new Set(Object.values(picked ?? {}))].map((id) => teams.find((x) => x.id === id)).filter((x) => x?.assignment_mode === "manual");
  const names = used.map((x) => x!.name);
  const and = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
  const n = stepCount(buildReadyMade(t, Object.fromEntries(t.roles.map((r) => [r.role, picked?.[r.role] ?? (r.needed ? -1 : 0)])) as Partial<Record<WorkflowRole, number>>));
  return (
    <form
      className="flex min-h-0 flex-col"
      onSubmit={async (e) => {
        e.preventDefault();
        setTried(true);
        if (!picked || nameError(title) || t.roles.some(missing)) return;
        setError((await onSend(title.trim(), picked)) ?? "");
      }}
    >
      <div className="min-h-0 space-y-4 overflow-y-auto px-5 py-5">
        <Field label="Name" error={nameError(title) || undefined}>
          <TextInput data-autofocus autoFocus value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        {!picked && !loadError && <LoadingRow className="py-2" />}
        {picked && teams.length === 0 && (
          <p className="text-sm text-slate-600">
            {loadError || "There are no teams yet."}{" "}
            <Link href="/desk/settings/teams" className="link">
              Make your teams first
            </Link>
            .
          </p>
        )}
        {picked && teams.length > 0 && (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">Which team does each job? We guessed from your teams&apos; names.</p>
            {t.roles.map((r) => (
              <Field key={r.role} label={WORKFLOW_ROLES[r.role].label} help={WORKFLOW_ROLES[r.role].hint} error={tried && missing(r) ? "Choose the team for this." : undefined}>
                <Select
                  value={picked[r.role] ?? ""}
                  onChange={(e) => {
                    const { [r.role]: _was, ...rest } = picked;
                    setPicked(e.target.value ? { ...rest, [r.role]: Number(e.target.value) } : rest);
                  }}
                >
                  <option value="" disabled={r.needed}>
                    {r.needed ? "Choose a team" : "Nobody: leave these steps out"}
                  </option>
                  {teams.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </Select>
              </Field>
            ))}
          </div>
        )}
        {names.length > 0 && (
          <p className="text-xs ink-warn" role="status">
            {and} {names.length > 1 ? "don't share their" : "doesn't share its"} tickets out, so {names.length > 1 ? "their" : "its"} steps wait until someone takes them. Name a person on a step, or{" "}
            <Link href="/desk/settings/assignment" className="link">
              change how {names.length > 1 ? "they share" : "it shares"} tickets
            </Link>
            .
          </p>
        )}
        <FormError>{error}</FormError>
      </div>
      <div className={`${FOOT} items-center`}>
        <span className="mr-auto text-sm text-slate-500">{n} steps</span>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" data-autofocus busy={busy} disabled={!picked || !teams.length}>
          Create workflow
        </Button>
      </div>
    </form>
  );
}
