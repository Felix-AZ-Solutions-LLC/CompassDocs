"use client";

// The window behind the desk's Start a workflow (1.41.0, ./DeskStart opens it;
// lib/helpdesk/workflow-desk-start). Loaded the first time it is opened, and
// kept from then on.
//
// Pick the workflow (search, by desk department, one line each), then who it
// is for (starts as you), then its own questions, or a title and a note when
// it has none. Closing keeps it, like New ticket (components/drafts).
//
// One client_start_id until a start goes through: a double press or a retry
// sends the same key and the server starts nothing twice.

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search, Workflow, X } from "lucide-react";
import { Modal } from "@/components/Modal";
import { Button, iconButtonClass } from "@/components/Button";
import { EntityPicker } from "@/components/EntityPicker";
import { controlClass, Field, FormError, SectionEmpty, TextInput, Textarea } from "@/components/form";
import { RAIL_GROUP_TEXT } from "@/components/RailLink";
import { LoadingRow } from "@/components/Spinner";
import { toast } from "@/components/Toasts";
import { useDraft } from "@/components/drafts/use-draft";
import { DraftNotice } from "@/components/drafts/DraftNotice";
import { AttachFilesButton, DropVeil, FileChips } from "@/components/files/FileChips";
import { useFileIntake } from "@/components/files/use-file-intake";
import { useHelpdeskFiles } from "@/components/helpdesk/help/attachments";
import { answerErrors, deriveSubject, FormFields } from "@/components/helpdesk/help/RequestForm";
import { keepableAnswers } from "@/lib/drafts";
import type { HdFormAnswers } from "@/lib/helpdesk/types";
import { ALL_DESK_DEPARTMENTS_LABEL } from "@/lib/helpdesk/desk-departments-shared";
import { WORKFLOW_START_CODES, type HdDeskStartable, type HdDeskStartOptions, type HdDeskStartResult } from "@/lib/helpdesk/workflow-start-shared";
import { ApiError, getJson, sendJson } from "../api";
import { useCan, useDeskMe } from "../me";
import { personOption, usePeople } from "../people";
import { TeamIcon } from "../TeamIcon";
import { newStartId } from "./start-id";

const URL_ = "/api/helpdesk/workflow-starts";

/** What the draft keeper keeps of an unfinished start. */
interface StartDraft {
  key: string | null;
  requester: number;
  subject: string;
  body: string;
  answers: HdFormAnswers;
}

function parseStartDraft(raw: unknown): StartDraft | null {
  const d = raw as StartDraft | null;
  if (!d || typeof d !== "object" || typeof d.subject !== "string" || typeof d.body !== "string" || typeof d.requester !== "number") return null;
  return { key: typeof d.key === "string" ? d.key : null, requester: d.requester, subject: d.subject, body: d.body, answers: d.answers && typeof d.answers === "object" ? d.answers : {} };
}

const stepCount = (n: number) => `${n} ${n === 1 ? "step" : "steps"}`;

export function DeskStartDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const titleId = useId();
  const me = useDeskMe();
  const can = useCan();
  const router = useRouter();
  const people = usePeople();
  const [opts, setOpts] = useState<HdDeskStartOptions | null>(null);
  const [loadError, setLoadError] = useState("");
  const [key, setKey] = useState<string | null>(null);
  const [requester, setRequester] = useState(me.id);
  const [picking, setPicking] = useState(false);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [answers, setAnswers] = useState<HdFormAnswers>({});
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const startId = useRef("");
  const refs = useRef(new Map<string, HTMLElement | null>());
  const files = useHelpdeskFiles();
  const intake = useFileIntake({ onFiles: files.add, onFolders: files.addFolders, disabled: busy });

  const chosen = opts?.workflows.find((w) => w.key === key) ?? null;
  const who = people?.find((p) => p.id === requester);
  const name = who ? who.name || who.username : requester === me.id ? me.name : (opts?.requester.name ?? "them");

  // What the last list prefilled, so another requester's details replace it and nothing typed is lost.
  const prefilled = useRef<HdFormAnswers>({});
  const keyRef = useRef(key);
  keyRef.current = key;
  const load = useCallback(async (requesterId: number, signal?: AbortSignal) => {
    setLoadError("");
    try {
      const o = await getJson<HdDeskStartOptions>(`${URL_}?requester_id=${requesterId}`, "Couldn't load the workflows.", signal);
      if (signal?.aborted) return;
      setOpts(o);
      const w = o.workflows.find((x) => x.key === keyRef.current);
      if (!w) {
        setKey(null);
        return;
      }
      const old = prefilled.current;
      prefilled.current = w.defaults;
      setAnswers((a) => {
        const next: HdFormAnswers = { ...w.defaults };
        for (const [k, v] of Object.entries(a)) if (JSON.stringify(v) !== JSON.stringify(old[k])) next[k] = v;
        return next;
      });
    } catch (e) {
      if (!signal?.aborted) setLoadError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    if (!open) return;
    const ac = new AbortController();
    void load(requester, ac.signal);
    return () => ac.abort();
  }, [open, requester, load]);

  // While the list loads again, the last form still says which answers may not be kept (a password).
  const lastForm = useRef<HdDeskStartable["form"]>([]);
  if (chosen) lastForm.current = chosen.form;
  const wrote = key !== null || !!subject.trim() || !!body.trim();
  const draft = useDraft<StartDraft>({
    thing: open ? "desk:start-workflow" : null,
    value: { key, requester, subject, body, answers: keepableAnswers(lastForm.current, answers) },
    dirty: wrote,
    files: files.done.length,
    auto: true,
    separate: true,
    parse: parseStartDraft,
    onRestore: (d) => {
      setKey(d.key);
      setRequester(d.requester);
      setSubject(d.subject);
      setBody(d.body);
      prefilled.current = {};
      setAnswers(d.answers);
    },
  });

  function startOver() {
    draft.clear();
    startId.current = "";
    setKey(null);
    setRequester(me.id);
    setPicking(false);
    setSubject("");
    setBody("");
    setAnswers({});
    prefilled.current = {};
    setTried(false);
    setError("");
    files.clear();
  }

  const [again, setAgain] = useState(false);
  const hasText = useRef(false);
  hasText.current = wrote || files.items.length > 0;
  useEffect(() => {
    if (!open) return;
    setAgain(hasText.current);
    setTried(false);
    setError("");
  }, [open]);

  function pick(w: HdDeskStartable | null) {
    setKey(w?.key ?? null);
    prefilled.current = w?.defaults ?? {};
    setAnswers(w ? { ...w.defaults } : {});
    setTried(false);
    setError("");
  }

  // Choosing a workflow takes its list away, so focus goes to the first question; choosing who it is for, to that search.
  const fields = useRef<HTMLDivElement>(null);
  const [moved, setMoved] = useState(0);
  useEffect(() => {
    if (moved) fields.current?.querySelector<HTMLElement>("input:not([type=hidden]), textarea, select")?.focus();
  }, [moved]);
  const whoBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (picking) whoBox.current?.querySelector("input")?.focus();
  }, [picking]);

  const asks = !!chosen && chosen.form.length > 0;
  const errors = useMemo(() => (tried && chosen ? answerErrors(chosen.form, answers) : {}), [tried, chosen, answers]);
  const noTitle = !!chosen && !asks && !subject.trim() ? "Give it a title." : undefined;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !chosen) return;
    setTried(true);
    setError("");
    const bad = Object.keys(answerErrors(chosen.form, answers))[0] ?? (noTitle ? "__title" : null);
    if (bad) {
      refs.current.get(bad)?.focus();
      return;
    }
    if (files.busy) {
      setError("Wait for the attachments to finish uploading.");
      return;
    }
    setBusy(true);
    startId.current ||= newStartId();
    try {
      const r = await sendJson<HdDeskStartResult>(
        URL_,
        "POST",
        {
          workflow_id: chosen.workflow_id,
          request_type_id: chosen.request_type_id,
          requester_id: requester,
          subject: asks ? deriveSubject(chosen, answers) : subject.trim(),
          ...(asks ? { answers } : { body: body.trim() }),
          ...(files.done.length ? { attachments: files.done.map((f) => f.id) } : {}),
          client_start_id: startId.current,
        },
        "Couldn't start the workflow."
      );
      const n = r.request.number;
      if (r.started) toast("ok", `${r.workflow?.title ?? "The workflow"} started on #${n}.`);
      else toast("error", `Request #${n} was opened, but its workflow didn't start.`);
      startOver();
      onClose();
      if (r.href) router.push(r.href);
    } catch (err) {
      if (err instanceof ApiError && err.code === WORKFLOW_START_CODES.typeUnavailable) await load(requester);
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      className="max-h-[calc(100vh-2rem)] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-200 bg-surface p-5 shadow-modal"
    >
      <form onSubmit={submit} noValidate className="relative" data-testid="desk-start-dialog" {...intake.zone}>
        <DropVeil over={intake.over} />
        <div className="flex items-start justify-between gap-3">
          <h2 id={titleId} className="text-base font-semibold text-slate-900">
            Start a workflow
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" data-tt="Close" className={iconButtonClass("quiet", "sm", "-mr-1 -mt-1")}>
            <X aria-hidden />
          </button>
        </div>
        {opts && !opts.list_set && opts.can_choose && (
          <p className="mt-1 text-sm text-slate-600">
            Only desk Admins can start one here so far.{" "}
            <Link href="/desk/settings/workflows#workflow-starters" onClick={onClose} className="link font-medium">
              Choose groups
            </Link>
          </p>
        )}
        <DraftNotice draft={draft} onStartOver={startOver} className="mt-2" />
        {again && !draft.offer && !draft.restored && (
          <p role="status" className="mt-2 flex flex-wrap items-center gap-x-3 text-sm text-slate-500">
            <span className="py-1">This is the one you hadn&apos;t started.</span>
            <button
              type="button"
              className="link py-1 font-medium"
              onClick={() => {
                setAgain(false);
                startOver();
              }}
            >
              Start over
            </button>
          </p>
        )}

        {!opts && !loadError && <LoadingRow className="py-10" />}
        {/* One refusal at a time: the start's own, by the button, over the list's. */}
        <FormError className="mt-4">{error ? "" : loadError}</FormError>

        {opts && !chosen && (
          <>
            {opts.workflows.length ? (
              <WorkflowPicker
                workflows={opts.workflows}
                onPick={(w) => {
                  pick(w);
                  setMoved((n) => n + 1);
                }}
              />
            ) : (
              <SectionEmpty className="mt-4" action={can("workflows.manage") || can("departments.manage") ? { href: "/desk/workflows", label: "Workflows" } : undefined}>
                Nothing to start yet. A workflow shows here once it is published and has a step.
              </SectionEmpty>
            )}
            {opts.recent.length > 0 && (
              <section aria-label="Started by you" className="mt-4 border-t border-slate-100 pt-3">
                <h3 className={`${RAIL_GROUP_TEXT} px-2 pb-1`}>Started by you</h3>
                <ul>
                  {opts.recent.map((r) => (
                    <li key={r.number}>
                      <Link href={r.href} onClick={onClose} className="flex items-baseline gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-slate-50">
                        <span className="shrink-0 tabular-nums text-slate-500">#{r.number}</span>
                        <span className="min-w-0 flex-1 truncate text-slate-800">{r.subject}</span>
                        <span className="hidden max-w-40 shrink-0 truncate text-xs text-slate-500 sm:block">{r.workflow}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}

        {opts && chosen && (
          <div className="mt-4 space-y-3">
            <div className="flex items-start gap-3 rounded-lg border border-slate-200 px-3 py-2 text-sm">
              <span className="mt-0.5 shrink-0 text-slate-500">{chosen.icon ? <TeamIcon name={chosen.icon} /> : <Workflow className="h-4 w-4" aria-hidden />}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-slate-800">{chosen.title}</span>
                {chosen.description && <span className="line-clamp-2 text-slate-600">{chosen.description}</span>}
                <span className="block text-xs text-slate-500">
                  {stepCount(chosen.steps)}
                  {chosen.team_name ? ` · goes to ${chosen.team_name}` : ""}
                </span>
              </span>
              <button type="button" className="link text-xs" onClick={() => pick(null)} aria-label="Change workflow" disabled={busy}>
                Change
              </button>
            </div>
            <div ref={whoBox}>
              <p className="mb-1 text-xs font-medium text-slate-500">Who it&apos;s for</p>
              {picking ? (
                <EntityPicker
                  options={(people ?? []).map(personOption)}
                  onPick={(id) => {
                    setRequester(id);
                    setPicking(false);
                  }}
                  label="Who it's for"
                  placeholder="Search people…"
                />
              ) : (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm">
                  <span className="truncate font-medium text-slate-800">
                    {name}
                    {requester === me.id && <span className="font-normal text-slate-500"> (you)</span>}
                  </span>
                  <button type="button" className="link text-xs" onClick={() => setPicking(true)} aria-label="Change who it's for" disabled={busy}>
                    Change
                  </button>
                </div>
              )}
            </div>
            <div ref={fields} className="space-y-3">
            {asks ? (
              <FormFields
                fields={chosen.form}
                answers={answers}
                onChange={(k, value) => setAnswers((a) => ({ ...a, [k]: value }))}
                errors={errors}
                refs={refs}
                defaults={chosen.defaults}
                prefilledHelp={`From ${name}'s directory entry`}
              />
            ) : (
              <>
                <Field label="Title" error={tried ? noTitle : undefined}>
                  <TextInput
                    ref={(el) => {
                      refs.current.set("__title", el);
                    }}
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    maxLength={200}
                  />
                </Field>
                <Field label="Note (optional)" help={requester === me.id ? undefined : `${name} sees this too.`}>
                  <Textarea value={body} onChange={(e) => setBody(e.target.value)} className="h-24" maxLength={20000} />
                </Field>
              </>
            )}
            </div>
            <FileChips files={files} />
            <FormError>{error}</FormError>
          </div>
        )}

        <div className="mt-5 flex items-center justify-end gap-2">
          {chosen && (
            <span className="mr-auto">
              <AttachFilesButton onFiles={files.add} disabled={files.full || busy} />
            </span>
          )}
          <Button variant="secondary" onClick={onClose}>
            {chosen ? "Cancel" : "Close"}
          </Button>
          {chosen && (
            <Button type="submit" busy={busy}>
              Start
            </Button>
          )}
        </div>
      </form>
    </Modal>
  );
}

/** The list of workflows under a search box: focus stays in the box, arrows walk it, Enter picks. */
function WorkflowPicker({ workflows, onPick }: { workflows: HdDeskStartable[]; onPick: (w: HdDeskStartable) => void }) {
  const id = useId();
  const [q, setQ] = useState("");
  const [cursor, setCursor] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLInputElement>(null);
  // The window opens before its list has loaded.
  useEffect(() => box.current?.focus(), []);

  const groups = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const found = workflows.filter((w) => words.every((x) => `${w.title} ${w.description} ${w.department}`.toLowerCase().includes(x)));
    const by = new Map<string, HdDeskStartable[]>();
    for (const w of found) by.set(w.department, [...(by.get(w.department) ?? []), w]);
    // Shared by every department: last.
    return [...by].sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b)));
  }, [workflows, q]);
  const flat = groups.flatMap(([, ws]) => ws);
  const at = Math.min(cursor, flat.length - 1);

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [at]);

  return (
    <div className="mt-4">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
        <input
          ref={box}
          type="search"
          role="combobox"
          aria-label="Search workflows"
          aria-expanded
          aria-controls={id}
          aria-autocomplete="list"
          aria-activedescendant={flat[at] ? `${id}-${at}` : undefined}
          placeholder="Search workflows…"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setCursor(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              if (flat.length) setCursor((at + (e.key === "ArrowDown" ? 1 : -1) + flat.length) % flat.length);
            } else if (e.key === "Enter") {
              e.preventDefault();
              if (flat[at]) onPick(flat[at]);
            }
          }}
          className={controlClass(false, "w-full pl-9", false)}
        />
      </div>
      <div ref={list} id={id} role="listbox" aria-label="Workflows" className="mt-2 max-h-72 overflow-y-auto">
        {flat.length === 0 && <SectionEmpty className="px-2 py-3">No workflow matches &ldquo;{q.trim()}&rdquo;.</SectionEmpty>}
        {groups.map(([department, ws]) => (
          <div key={department} role="group" aria-label={department || ALL_DESK_DEPARTMENTS_LABEL}>
            {groups.length > 1 && <p className={`${RAIL_GROUP_TEXT} px-2 pb-1 pt-2`}>{department || ALL_DESK_DEPARTMENTS_LABEL}</p>}
            {ws.map((w) => {
              const i = flat.indexOf(w);
              return (
                <div
                  key={w.key}
                  id={`${id}-${i}`}
                  role="option"
                  aria-selected={i === at}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setCursor(i)}
                  onClick={() => onPick(w)}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-md px-2 py-2 text-sm ${i === at ? "bg-compass-50" : ""}`}
                >
                  <span className="mt-0.5 shrink-0 text-slate-500">{w.icon ? <TeamIcon name={w.icon} /> : <Workflow className="h-4 w-4" aria-hidden />}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-slate-900">{w.title}</span>
                    <span className="block truncate text-xs text-slate-500">{w.description || stepCount(w.steps)}</span>
                  </span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
