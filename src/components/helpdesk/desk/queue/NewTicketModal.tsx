"use client";

// "New ticket" (the queue's + button): an agent raises a ticket on
// someone's behalf (a phone call, a hallway question). POST
// /api/helpdesk/tickets; the new ticket opens in the pane.
//
// 1.20.21: with desk capability workflows.start (1.41.0: or a group listed to
// start workflows, lib/helpdesk/workflow-starters), an optional Request type
// (the types the chosen requester could pick in Get help themselves, GET
// /api/helpdesk/tickets/request-types). Choosing one shows that type's own
// questions (Get help's FormFields, so they read and validate the same), the
// subject may be left empty (it is derived as Get help derives it), the team
// and priority default to the type's, and its workflow starts as the ticket
// is created (lib/helpdesk/workflow-start newTicketWorkflowCheck).
//
// 1.29.0: closing the window throws nothing away. It opens again as it was
// left, with Start over; the text is also kept in this browser
// (components/drafts) for a reload. Files can be picked, pasted or dropped.
//
// 1.29.8: a call from someone without an account: their name, and an email address and phone number if they gave them.

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { Modal } from "@/components/Modal";
import { Button, iconButtonClass } from "@/components/Button";
import { EntityPicker } from "@/components/EntityPicker";
import { Field, FormError, Select, TextInput, Textarea } from "@/components/form";
import { HD_PRIORITIES, HD_PRIORITY_LABEL, type HdFormAnswers, type HdPriority, type HdTicket } from "@/lib/helpdesk/types";
import type { HdStartableType } from "@/lib/helpdesk/workflow-start-shared";
import { answerErrors, deriveSubject, FormFields } from "@/components/helpdesk/help/RequestForm";
import { getJson, itemOf, listOf, sendJson } from "../api";
import { useDeskCounts } from "../counts";
import { useCan, useDeskMe } from "../me";
import { personOption, usePeople } from "../people";
import { useDraft } from "@/components/drafts/use-draft";
import { DraftNotice } from "@/components/drafts/DraftNotice";
import { AttachFilesButton, DropVeil, FileChips } from "@/components/files/FileChips";
import { useFileIntake } from "@/components/files/use-file-intake";
import { useHelpdeskFiles } from "@/components/helpdesk/help/attachments";
import { keepableAnswers } from "@/lib/drafts";

/** 1.29.8: someone without an account; the ticket carries what they gave. */
interface Caller {
  name: string;
  email: string;
  phone: string;
}
const NO_ONE: Caller = { name: "", email: "", phone: "" };
const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

/** What the draft keeper keeps of an unfinished ticket. */
interface TicketDraft {
  requester: number | null;
  caller: Caller | null;
  subject: string;
  body: string;
  team: string;
  /** Null: not chosen. */
  priority: HdPriority | null;
  type_id: number | null;
  answers: HdFormAnswers;
}

function parseTicketDraft(raw: unknown): TicketDraft | null {
  const d = raw as TicketDraft | null;
  if (!d || typeof d !== "object" || typeof d.subject !== "string" || typeof d.body !== "string") return null;
  return {
    requester: typeof d.requester === "number" ? d.requester : null,
    caller: d.caller && typeof d.caller === "object" ? { name: text(d.caller.name, 200), email: text(d.caller.email, 254), phone: text(d.caller.phone, 40) } : null,
    subject: d.subject,
    body: d.body,
    team: typeof d.team === "string" ? d.team : "",
    priority: d.priority && (HD_PRIORITIES as readonly string[]).includes(d.priority) ? d.priority : null,
    type_id: typeof d.type_id === "number" ? d.type_id : null,
    answers: d.answers && typeof d.answers === "object" ? d.answers : {},
  };
}

export function NewTicketModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (number: number, href?: string | null) => void }) {
  const titleId = useId();
  const people = usePeople(open);
  const me = useDeskMe();
  const can = useCan();
  const { counts } = useDeskCounts();
  const [requester, setRequester] = useState<number | null>(null);
  const [caller, setCaller] = useState<Caller | null>(null);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [team, setTeam] = useState<string>("");
  const [priority, setPriority] = useState<HdPriority>("normal");
  const [priorityTouched, setPriorityTouched] = useState(false);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // 1.20.21: the request type and its answers.
  const mayStart = can("workflows.start") || !!me.start_workflows?.ticket;
  const [types, setTypes] = useState<HdStartableType[] | null>(null);
  const [typeId, setTypeId] = useState<number | null>(null);
  const [answers, setAnswers] = useState<HdFormAnswers>({});
  const refs = useRef(new Map<string, HTMLElement | null>());

  const files = useHelpdeskFiles();
  const intake = useFileIntake({ onFiles: files.add, onFolders: files.addFolders, disabled: busy });

  // The types this requester could use themselves. Another requester starts from no type: the chosen type's
  // answers (prefilled from the previous person's directory entry) never carry over. `typesFor` is the
  // requester the chosen type belongs to: opening the window again, or putting a draft back, keeps it.
  const typesFor = useRef<number | null>(null);
  useEffect(() => {
    if (typesFor.current !== requester) {
      typesFor.current = requester;
      setTypeId(null);
      setAnswers({});
    }
    if (!open || !mayStart || !requester) {
      setTypes(null);
      return;
    }
    let live = true;
    const got = (list: HdStartableType[]) => {
      if (!live) return;
      setTypes(list);
      // A type kept from before that this person can't use any more.
      setTypeId((cur) => (cur !== null && !list.some((x) => x.id === cur) ? null : cur));
    };
    getJson(`/api/helpdesk/tickets/request-types?requester_id=${requester}`, "Couldn't load the request types.")
      .then((r) => got(listOf<HdStartableType>(r, "request_types")))
      .catch(() => got([]));
    return () => {
      live = false;
    };
  }, [open, mayStart, requester]);

  const type = types?.find((x) => x.id === typeId) ?? null;
  const who = people?.find((p) => p.id === requester);

  // While the types load again, the last form still says which answers may not be kept (a password).
  const lastForm = useRef<HdStartableType["form"]>([]);
  if (type) lastForm.current = type.form;
  const written: TicketDraft = {
    requester,
    caller,
    subject,
    body,
    team,
    priority: priorityTouched ? priority : null,
    type_id: typeId,
    answers: keepableAnswers(lastForm.current, answers),
  };
  const wrote = !!subject.trim() || !!body.trim() || requester !== null || !!(caller && (caller.name || caller.email || caller.phone).trim());
  const draft = useDraft<TicketDraft>({
    thing: open ? "desk:new-ticket" : null,
    value: written,
    dirty: wrote,
    files: files.done.length,
    auto: true,
    separate: true,
    parse: parseTicketDraft,
    onRestore: (d) => {
      typesFor.current = d.requester;
      setRequester(d.requester);
      setCaller(d.caller);
      setSubject(d.subject);
      setBody(d.body);
      setTeam(d.team);
      setPriority(d.priority ?? "normal");
      setPriorityTouched(d.priority !== null);
      setTypeId(d.type_id);
      setAnswers(d.answers);
    },
  });

  function startOver() {
    draft.clear();
    setRequester(null);
    setCaller(null);
    setSubject("");
    setBody("");
    setTeam("");
    setPriority("normal");
    setPriorityTouched(false);
    setTried(false);
    setError("");
    setTypeId(null);
    setAnswers({});
    files.clear();
  }

  // Opened again with something in it: say so, with a way to an empty one.
  const [again, setAgain] = useState(false);
  const hasText = useRef(false);
  hasText.current = wrote || files.items.length > 0;
  useEffect(() => {
    if (!open) return;
    setAgain(hasText.current);
    setTried(false);
    setError("");
  }, [open]);
  const formErrors = useMemo(() => (tried && type ? answerErrors(type.form, answers) : {}), [tried, type, answers]);
  const errs = {
    requester: caller ? (!caller.name.trim() ? "Give the caller's name." : undefined) : !requester ? "Choose who the ticket is for." : undefined,
    // A request type's form names the ticket when the subject is left empty, as Get help does.
    subject: !subject.trim() && !type ? "Give the ticket a subject." : undefined,
  };

  function pickType(id: number | null) {
    setTypeId(id);
    const t = types?.find((x) => x.id === id);
    setAnswers(t ? { ...t.defaults } : {});
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    if (errs.requester || errs.subject) return;
    if (type) {
      const bad = Object.keys(answerErrors(type.form, answers));
      if (bad.length) {
        refs.current.get(bad[0])?.focus();
        return;
      }
    }
    if (files.busy) {
      setError("Wait for the attachments to finish uploading.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const d = await sendJson(
        "/api/helpdesk/tickets",
        "POST",
        {
          ...(caller ? { caller: { name: caller.name.trim(), email: caller.email.trim(), phone: caller.phone.trim() } } : { requester_id: requester }),
          subject: subject.trim() || (type ? deriveSubject(type, answers) : ""),
          body: body.trim(),
          ...(files.done.length ? { attachments: files.done.map((f) => f.id) } : {}),
          // With a request type, "" leaves the team and the priority to the type.
          ...(team ? { team_id: Number(team) } : type ? {} : { team_id: null }),
          ...(type && !priorityTouched ? {} : { priority }),
          ...(type ? { request_type_id: type.id, answers } : {}),
        },
        "Couldn't create the ticket."
      );
      const t = itemOf<HdTicket>(d, "ticket");
      startOver();
      onCreated(t.number, (d as { href?: string | null }).href);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const typeHelp = type
    ? type.workflow
      ? `Starts ${type.workflow.title} (version ${type.workflow.version}) when the ticket is created.`
      : `No workflow: it's filed as a ${type.title} request.`
    : types && types.length === 0
      ? `No request type is available to ${who?.name || who?.username || "this person"}.`
      : undefined;

  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      className="max-h-[calc(100vh-2rem)] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-200 bg-surface p-5 shadow-modal"
    >
      <form onSubmit={submit} noValidate className="relative" {...intake.zone}>
        <DropVeil over={intake.over} />
        <div className="flex items-start justify-between gap-3">
          <h2 id={titleId} className="text-base font-semibold text-slate-900">
            New ticket
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" data-tt="Close" className={iconButtonClass("quiet", "sm", "-mr-1 -mt-1")}>
            <X aria-hidden />
          </button>
        </div>
        <p className="mt-1 text-sm text-slate-600">Raise a ticket for someone who called or stopped by. {caller && !caller.email.trim() ? "" : " They get the usual confirmation email."}</p>
        <DraftNotice draft={draft} onStartOver={startOver} className="mt-2" />
        {again && !draft.offer && !draft.restored && (
          <p role="status" className="mt-2 flex flex-wrap items-center gap-x-3 text-sm text-slate-500" data-testid="new-ticket-again">
            <span className="py-1">This is the ticket you hadn&apos;t finished.</span>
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
        <div className="mt-4 space-y-3">
          <div>
            <p className="mb-1 flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
              Requester
              {!who && (
                <button
                  type="button"
                  className="link"
                  onClick={() => {
                    setCaller(caller ? null : NO_ONE);
                    setRequester(null);
                  }}
                >
                  {caller ? "Choose someone with an account" : "They don't have an account"}
                </button>
              )}
            </p>
            {caller ? (
              <div className="rounded-lg border border-slate-200 p-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Their name" className="sm:col-span-2" error={tried ? errs.requester : undefined}>
                    <TextInput autoFocus value={caller.name} onChange={(e) => setCaller({ ...caller, name: e.target.value })} maxLength={200} autoComplete="off" />
                  </Field>
                  <Field label="Email (optional)">
                    <TextInput type="email" value={caller.email} onChange={(e) => setCaller({ ...caller, email: e.target.value })} maxLength={254} autoComplete="off" />
                  </Field>
                  <Field label="Phone (optional)">
                    <TextInput type="tel" value={caller.phone} onChange={(e) => setCaller({ ...caller, phone: e.target.value })} maxLength={40} autoComplete="off" />
                  </Field>
                </div>
                <p className="mt-2 text-xs text-slate-500">
                  {caller.email.trim() ? "They get your replies by email." : "Without an email address nothing is sent to them, so you call them back."} Only agents see the phone number.
                </p>
              </div>
            ) : who ? (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm">
                <span className="truncate font-medium text-slate-800">{who.name || who.username}</span>
                <button type="button" className="link text-xs" onClick={() => setRequester(null)}>
                  Change
                </button>
              </div>
            ) : (
              <EntityPicker
                options={(people ?? []).map(personOption)}
                onPick={(id) => setRequester(id)}
                label="Requester"
                placeholder="Search people…"
              />
            )}
            {tried && !caller && errs.requester && (
              <p role="alert" className="mt-1 text-xs text-red-600">
                {errs.requester}
              </p>
            )}
          </div>
          {mayStart && requester && (
            <Field label="Request type (optional)" help={typeHelp}>
              <Select value={typeId ?? ""} onChange={(e) => pickType(e.target.value ? Number(e.target.value) : null)} disabled={types === null}>
                <option value="">{types === null ? "Loading…" : "None"}</option>
                {(types ?? []).map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.title}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {type && type.form.length > 0 && (
            <div className="flex flex-col gap-4 rounded-lg border border-slate-200 p-3">
              <FormFields
                fields={type.form}
                answers={answers}
                onChange={(key, value) => setAnswers((a) => ({ ...a, [key]: value }))}
                errors={formErrors}
                refs={refs}
                defaults={type.defaults}
                prefilledHelp={`From ${who?.name || who?.username || "the requester"}'s directory entry`}
              />
            </div>
          )}
          <Field
            label={type ? "Subject (optional)" : "Subject"}
            error={tried ? errs.subject : undefined}
            help={type && !subject.trim() ? `Left empty: "${deriveSubject(type, answers)}".` : undefined}
          >
            <TextInput value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} />
          </Field>
          <Field label="What they need (optional)">
            <Textarea value={body} onChange={(e) => setBody(e.target.value)} className="h-28" maxLength={20000} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Team">
              <Select value={team} onChange={(e) => setTeam(e.target.value)}>
                <option value="">{type ? `The request type's${type.team_name ? ` (${type.team_name})` : ""}` : "Decide by the rules"}</option>
                {counts?.teams.map((t) => (
                  <option key={t.team_id} value={t.team_id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Priority">
              <Select
                value={type && !priorityTouched ? "" : priority}
                onChange={(e) => {
                  if (!e.target.value) {
                    setPriorityTouched(false);
                    return;
                  }
                  setPriority(e.target.value as HdPriority);
                  setPriorityTouched(true);
                }}
              >
                {type && <option value="">The request type&apos;s</option>}
                {HD_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {HD_PRIORITY_LABEL[p]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <FileChips files={files} />
          <FormError>{error}</FormError>
        </div>
        <div className="mt-5 flex items-center justify-end gap-2">
          <span className="mr-auto">
            <AttachFilesButton onFiles={files.add} disabled={files.full || busy} />
          </span>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" busy={busy}>
            {type?.workflow ? "Create and start" : "Create ticket"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
