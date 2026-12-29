"use client";

// A new request in the customer portal: pick what it is about (only the
// request types the admin exposed), answer that type's questions (B's form
// definitions, no directory prefill: a customer is not in the directory),
// say it in your own words, attach files, send. Inline validation on Send,
// the first invalid control focused; the server's refusal shows above Send.
// With the help centre on (1.19.4, C3), articles that might answer it show
// under the subject (RequestSuggestions), and raising the request tells the
// help centre's stats the tab's journey ended in a request.
//
// 1.23.0 (the front door): the form can start filled in: a type the
// assistant suggested (shown as one row with **Change**, which opens the
// picker: the person can always pick another), a subject and a description
// (from New request's free text, an article's "No, raise a request about
// this article", or "Raise a request with this answer", whose draft waits
// in localStorage for 30 minutes, help/draft, so it survives the sign-in
// link's new tab). A session that ran out on Send keeps the subject and
// description the same way. From triage, the person's own words are the
// first field, and the article suggestions under the subject stay away
// while "This might fix it" shows one.
//
// 1.29.0: everything typed, the answers too, is kept in this browser until
// it is sent (components/drafts) and offered back on return; after signing in
// again (?from=draft) it comes back by itself.

import { useEffect, useMemo, useRef, useState } from "react";
import { Send } from "lucide-react";
import { Button } from "@/components/Button";
import { Field, FormError, Select, TextInput, Textarea } from "@/components/form";
import type { HdFormField } from "@/lib/helpdesk/types";
import { useDraftOwner } from "@/components/drafts/DraftOwner";
import { useDraft } from "@/components/drafts/use-draft";
import { DraftNotice } from "@/components/drafts/DraftNotice";
import { AttachFilesButton, DropVeil, FileChips } from "@/components/files/FileChips";
import { useFileIntake } from "@/components/files/use-file-intake";
import { keepableAnswers } from "@/lib/drafts";
import { portalSend } from "./client";
import { portalFilesHint, usePortalFiles, type PortalFileLimits } from "./portal-files";
import type { Files } from "@/components/files/use-file-list";
import { RequestSuggestions } from "./help/RequestSuggestions";
import { endJourney, journeyId } from "./help/journey";
import { saveRequestDraft, signInAgainHref, takeRequestDraft } from "./help/draft";
import { aboutArticleBody } from "@/lib/helpdesk/help-front-shared";

export interface PortalTypeForForm {
  id: number;
  title: string;
  description: string;
  eta_label: string;
  form: HdFormField[];
}

type Answers = Record<string, string | boolean>;

/** What the draft keeper keeps of a new request, here and on "Tell us what's going on" (PortalTriage). */
export interface PortalRequestDraft {
  type_id: number | null;
  subject: string;
  body: string;
  name: string;
  answers: Answers;
}

/** Both pages write one draft: a new request, wherever in it someone stopped. */
export const PORTAL_REQUEST_THING = "new";

export function parsePortalRequestDraft(raw: unknown): PortalRequestDraft | null {
  const d = raw as PortalRequestDraft | null;
  if (!d || typeof d !== "object" || typeof d.subject !== "string" || typeof d.body !== "string") return null;
  const answers: Answers = {};
  for (const [k, v] of Object.entries(d.answers ?? {})) if (typeof v === "string" || typeof v === "boolean") answers[k] = v;
  return { type_id: typeof d.type_id === "number" ? d.type_id : null, subject: d.subject, body: d.body, name: typeof d.name === "string" ? d.name : "", answers };
}

export function PortalNewRequest({
  types,
  askName,
  initialType,
  helpCentre = false,
  initialSubject = "",
  initialBody = "",
  suggested = false,
  fromAnswer = false,
  bodyFirst = false,
  suggestions = true,
  aboutArticle = null,
  initialDraft = null,
  limits,
  files: given,
}: {
  types: PortalTypeForForm[];
  askName: boolean;
  initialType: number | null;
  /** The help centre is on: suggest articles from the subject. */
  helpCentre?: boolean;
  /** 1.23.0: a subject and a description to start from. */
  initialSubject?: string;
  initialBody?: string;
  /** 1.23.0: the assistant chose the type: one row with Change, and "Suggested" by the subject. */
  suggested?: boolean;
  /** 1.23.0: start from a waiting draft ("Raise a request with this answer", or a session that ran out). */
  fromAnswer?: boolean;
  /** 1.23.0: the person's own words lead the form (from triage). */
  bodyFirst?: boolean;
  /** 1.23.0: suggest articles under the subject (off while triage shows "This might fix it"). */
  suggestions?: boolean;
  /** 1.23.0: "No" on "Was this helpful?": the description starts with this public article's title and address. */
  aboutArticle?: { title: string; href: string } | null;
  /** 1.29.0: a kept draft restored on "Tell us what's going on". */
  initialDraft?: PortalRequestDraft | null;
  limits: PortalFileLimits;
  /** 1.29.7: the files added on "Tell us what's going on", which go on with the text. */
  files?: Files<File>;
}) {
  const { owner } = useDraftOwner();
  const startType = initialDraft?.type_id ?? initialType;
  const [typeId, setTypeId] = useState<number | null>(startType && types.some((t) => t.id === startType) ? startType : types.length === 1 ? types[0].id : null);
  const type = useMemo(() => types.find((t) => t.id === typeId) ?? null, [types, typeId]);
  const [answers, setAnswers] = useState<Answers>(initialDraft?.answers ?? {});
  const [subject, setSubject] = useState(initialDraft?.subject ?? initialSubject);
  const [body, setBody] = useState(initialDraft?.body ?? initialBody);
  // The type as one row while it is the one suggested (or preselected) and nobody asked to change it.
  const [picking, setPicking] = useState(!(suggested && typeId !== null));
  const [subjectSuggested, setSubjectSuggested] = useState(suggested && !!initialSubject);

  // The article it is about, with the address this page is on.
  const [aboutBody, setAboutBody] = useState("");
  useEffect(() => {
    if (!aboutArticle) return;
    const text = aboutArticleBody(aboutArticle.title, `${window.location.origin}${aboutArticle.href}`);
    setAboutBody(text);
    setBody((cur) => cur || text);
  }, [aboutArticle]);
  // A draft was waiting (the answer, or what was typed before signing in): say so while the type is still to choose.
  const [drafted, setDrafted] = useState(false);
  const handedOver = useRef(false);
  useEffect(() => {
    if (!fromAnswer) return;
    const d = takeRequestDraft({ owner: owner ?? undefined });
    if (!d) return;
    handedOver.current = true;
    if (d.subject) setSubject((cur) => cur || d.subject);
    if (d.body) setBody((cur) => cur || d.body);
    setDrafted(!!(d.subject || d.body));
  }, [fromAnswer, owner]);
  const [name, setName] = useState(initialDraft?.name ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const needsBody = !!type && !type.form.some((f) => f.type === "textarea");
  const own = usePortalFiles(limits);
  const files = given ?? own;
  const intake = useFileIntake({ onFiles: files.add, onFolders: files.addFolders, disabled: busy });

  const written: PortalRequestDraft = { type_id: typeId, subject, body, name, answers: keepableAnswers(type?.form ?? [], answers) };
  // Choosing a type is not writing yet, nor is the article's own title and address.
  const wrote = !!(body.trim() && body !== aboutBody) || !!name.trim() || (!!subject.trim() && subject !== initialSubject) || Object.values(written.answers).some((v) => v !== "" && v !== false);
  const draft = useDraft<PortalRequestDraft>({
    thing: PORTAL_REQUEST_THING,
    value: written,
    dirty: wrote,
    files: files.done.length,
    separate: true,
    // Back from signing in: by itself, unless another page handed its text over (help/draft).
    auto: () => fromAnswer && !handedOver.current,
    parse: parsePortalRequestDraft,
    onRestore: (d) => {
      setTypeId(types.some((t) => t.id === d.type_id) ? d.type_id : types.length === 1 ? types[0].id : null);
      setPicking(true);
      setAnswers(d.answers);
      setSubject(d.subject);
      setSubjectSuggested(false);
      setBody(d.body);
      setName(d.name);
      setErrors({});
    },
  });

  function startOver() {
    draft.clear();
    setAnswers({});
    setSubject("");
    setBody("");
    setName("");
    setErrors({});
  }

  function pick(id: number) {
    setTypeId(id);
    setAnswers({});
    setErrors({});
    setFormError("");
  }

  function validate(): Record<string, string> {
    const out: Record<string, string> = {};
    if (!type) return { type: "Choose what your request is about." };
    for (const f of type.form) {
      const v = answers[f.key];
      const empty = v === undefined || v === "" || v === false;
      if (f.required && empty) out[f.key] = `${f.label} is required.`;
    }
    if (needsBody && !body.trim()) out.body = "Describe what you need.";
    return out;
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");
    const v = validate();
    setErrors(v);
    if (Object.keys(v).length) {
      const first = Object.keys(v)[0];
      formRef.current?.querySelector<HTMLElement>(`[data-field="${first}"] input, [data-field="${first}"] textarea, [data-field="${first}"] select`)?.focus();
      return;
    }
    if (!type) return;
    setBusy(true);
    const form = new FormData();
    form.append("request_type_id", String(type.id));
    form.append("subject", subject);
    form.append("body", body);
    if (askName) form.append("name", name);
    const clean: Record<string, string | boolean | number> = {};
    for (const f of type.form) {
      const a = answers[f.key];
      if (a === undefined || a === "") continue;
      clean[f.key] = f.type === "number" && typeof a === "string" ? Number(a) : a;
    }
    form.append("answers", JSON.stringify(clean));
    // The help centre journey this request ends (the server records it).
    if (helpCentre && journeyId()) form.append("j", journeyId());
    const r = await portalSend<{ number: number }>("/support/api/requests", form, files.done, "Couldn't send your request. Try again.", files.progress);
    files.progress(null);
    if (r.ok) {
      draft.clear();
      if (helpCentre) endJourney();
      window.location.assign(`/support/requests/${r.data.number}`);
      return;
    }
    setBusy(false);
    if (r.status === 401) {
      // Signed out meanwhile: what was written, the answers too, waits for the form after signing in again.
      if (!draft.flush()) saveRequestDraft({ subject, body }, { owner: owner ?? undefined });
      window.location.assign(signInAgainHref());
      return;
    }
    setFormError(r.error);
  }

  const set = (k: string, v: string | boolean) => setAnswers((a) => ({ ...a, [k]: v }));
  const bodyField = (
    <div data-field="body">
      <Field label={bodyFirst ? "What's going on" : needsBody ? "Describe what you need" : "Anything else? (optional)"} error={errors.body}>
        <Textarea rows={5} value={body} maxLength={20000} onChange={(e) => setBody(e.target.value)} className="text-base sm:text-sm" />
      </Field>
    </div>
  );

  return (
    <form ref={formRef} onSubmit={send} noValidate className="space-y-5">
      <DraftNotice draft={draft} onStartOver={startOver} />
      {!picking && type ? (
        <div data-field="type" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-surface px-3.5 py-3 text-sm" data-testid="request-type-row">
          <span className="min-w-0">
            <span className="block text-xs font-medium text-slate-500">Request type{suggested ? " (suggested)" : ""}</span>
            <span className="block font-semibold text-slate-900">{type.title}</span>
            {type.eta_label && <span className="block text-xs text-slate-500">Usually {type.eta_label}</span>}
          </span>
          <button type="button" className="font-medium text-compass-700 hover:underline" onClick={() => setPicking(true)}>
            Change<span className="sr-only"> the request type</span>
          </button>
        </div>
      ) : (
      <fieldset data-field="type">
        <legend className="mb-2 text-sm font-semibold text-slate-800">What is it about?</legend>
        {drafted && !type && (
          <p className="-mt-1 mb-2 text-sm text-slate-500" role="status" data-testid="draft-kept">
            Choose what it&apos;s about. We kept what you wrote.
          </p>
        )}
        <div className="grid gap-2 sm:grid-cols-2">
          {types.map((t) => {
            const on = t.id === typeId;
            return (
              <label
                key={t.id}
                className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-sm transition ${
                  on ? "border-compass-300 dark:border-compass-500 bg-compass-50/60" : "border-slate-200 bg-surface hover:bg-slate-50"
                }`}
              >
                <input type="radio" name="request_type" className="mt-0.5" checked={on} onChange={() => pick(t.id)} />
                <span className="min-w-0">
                  <span className="block font-semibold text-slate-900">{t.title}</span>
                  {t.description && <span className="mt-0.5 block text-slate-500">{t.description}</span>}
                  {t.eta_label && <span className="mt-0.5 block text-xs text-slate-500">Usually {t.eta_label}</span>}
                </span>
              </label>
            );
          })}
        </div>
        {errors.type && (
          <p role="alert" className="mt-1 text-xs text-red-600">
            {errors.type}
          </p>
        )}
      </fieldset>
      )}

      {type && (
        <div className="relative space-y-4 rounded-xl border border-slate-200 bg-surface p-4 shadow-xs sm:p-5" {...intake.zone}>
          <DropVeil over={intake.over} />
          {askName && (
            <Field label="Your name (optional)" size="md">
              <TextInput autoComplete="name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
            </Field>
          )}
          {bodyFirst && bodyField}
          <Field label="Subject (optional)" help={subjectSuggested ? "Suggested from what you wrote. Change it if you like." : undefined}>
            <TextInput
              value={subject}
              maxLength={300}
              placeholder={type.title}
              onChange={(e) => {
                setSubject(e.target.value);
                setSubjectSuggested(false);
              }}
            />
          </Field>
          {helpCentre && suggestions && <RequestSuggestions text={subject} />}
          {type.form.map((f) => (
            <div key={f.key} data-field={f.key}>
              <FormFieldInput field={f} value={answers[f.key]} error={errors[f.key]} onChange={(v) => set(f.key, v)} />
            </div>
          ))}
          {!bodyFirst && bodyField}
          <FileChips files={files} label="Files to send" locked={busy} />
          <FormError>{formError}</FormError>
          <div className="flex items-center gap-2 border-t border-slate-100 pt-3">
            <AttachFilesButton onFiles={files.add} disabled={files.full || busy} />
            <span className="hidden text-xs text-slate-500 sm:inline">{portalFilesHint(limits)}</span>
            <Button href="/support/requests" variant="ghost" className="ml-auto">
              Cancel
            </Button>
            <Button type="submit" busy={busy} icon={<Send />}>
              Send request
            </Button>
          </div>
        </div>
      )}
    </form>
  );
}

function FormFieldInput({ field: f, value, error, onChange }: { field: HdFormField; value: string | boolean | undefined; error?: string; onChange: (v: string | boolean) => void }) {
  const label = f.required ? f.label : `${f.label} (optional)`;
  if (f.type === "checkbox") {
    return (
      <div>
        <label className="flex items-start gap-2 text-sm text-slate-800">
          <input type="checkbox" className="mt-0.5" checked={value === true} onChange={(e) => onChange(e.target.checked)} />
          <span>{label}</span>
        </label>
        {f.help && <p className="mt-1 pl-6 text-xs text-slate-500">{f.help}</p>}
        {error && <p role="alert" className="mt-1 pl-6 text-xs text-red-600">{error}</p>}
      </div>
    );
  }
  if (f.type === "choice") {
    return (
      <fieldset>
        <legend className="mb-1 text-xs font-medium text-slate-500">{label}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {(f.options ?? []).map((o) => (
            <label key={o.value} className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${value === o.value ? "border-compass-300 dark:border-compass-500 bg-compass-50/60" : "border-slate-200"}`}>
              <input type="radio" name={`f-${f.key}`} className="mt-0.5" checked={value === o.value} onChange={() => onChange(o.value)} />
              <span>
                {o.label}
                {o.hint && <span className="block text-xs text-slate-500">{o.hint}</span>}
              </span>
            </label>
          ))}
        </div>
        {f.help && <p className="mt-1 text-xs text-slate-500">{f.help}</p>}
        {error && <p role="alert" className="mt-1 text-xs text-red-600">{error}</p>}
      </fieldset>
    );
  }
  const v = typeof value === "string" ? value : "";
  return (
    <Field label={label} help={f.help} error={error} size={f.type === "textarea" ? "full" : "lg"}>
      {f.type === "textarea" ? (
        <Textarea rows={4} value={v} maxLength={10000} onChange={(e) => onChange(e.target.value)} className="text-base sm:text-sm" />
      ) : f.type === "select" ? (
        <Select value={v} onChange={(e) => onChange(e.target.value)}>
          <option value="">Choose…</option>
          {(f.options ?? []).map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      ) : (
        <TextInput
          type={f.type === "date" ? "date" : f.type === "datetime" ? "datetime-local" : f.type === "number" ? "number" : "text"}
          value={v}
          maxLength={f.type === "text" ? 500 : undefined}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Field>
  );
}
