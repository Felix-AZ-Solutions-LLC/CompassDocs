"use client";

// "Suggest a correction" on a profile (1.29.12, lib/directory-corrections): what is wrong, what it should say, and a
// note. It goes to the people who edit the directory; nothing on the profile changes until one of them answers. A
// detail that comes from Microsoft 365 or Google Workspace says so: it is corrected there.

import { useId, useState } from "react";
import { MessageSquareWarning } from "lucide-react";
import { Button, buttonClass } from "@/components/Button";
import { Field, FormError, Select, TextInput, Textarea } from "@/components/form";
import { Modal } from "@/components/Modal";
import { toast } from "@/components/Toasts";
import { MAX_NOTE, MAX_SUGGESTED, suggestionProblem, type CorrectableField } from "@/lib/directory-corrections-shared";

/** Something the profile shows but no field holds. */
const ELSE = "Something else";

export function SuggestCorrection({
  person,
  fields,
  waiting,
  onSent,
}: {
  person: { id: number; name: string };
  fields: CorrectableField[];
  /** Keys this person has already sent and hasn't heard back on. */
  waiting: string[];
  onSent: (key: string) => void;
}) {
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState("");
  const [value, setValue] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (!fields.length) return null;
  const first = person.name.split(" ")[0];
  const field = fields.find((f) => f.key === key);
  const known = field?.options?.some((o) => o.value === field.raw);

  function begin() {
    setKey(fields.find((f) => f.key !== "name" && f.value)?.key ?? fields[0].key);
    setValue("");
    setNote("");
    setError("");
    setOpen(true);
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const problem = suggestionProblem(field, value, note);
    if (problem) return setError(problem);
    setBusy(true);
    setError("");
    const res = await fetch(`/api/directory/${person.id}/corrections`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ field: key, suggested: value, note }),
    }).catch(() => null);
    setBusy(false);
    if (!res?.ok) {
      const said = (await res?.json().catch(() => null)) as { error?: string } | null;
      return setError(said?.error || "Couldn't send it. Check your connection and try again.");
    }
    setOpen(false);
    onSent(key);
    toast("ok", "Sent. You'll hear back when someone has looked at it.");
  }

  const labels = waiting.map((k) => fields.find((f) => f.key === k)?.label ?? ELSE);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <button type="button" onClick={begin} className={buttonClass("ghost", "sm")}>
        <MessageSquareWarning className="h-3.5 w-3.5" aria-hidden /> Suggest a correction
      </button>
      {labels.length > 0 && <p className="text-xs text-slate-500">You suggested a correction to {[...new Set(labels)].join(", ")}. It is waiting for an answer.</p>}
      <Modal open={open} onClose={() => setOpen(false)} labelledBy={titleId} className="w-full max-w-md rounded-xl border border-slate-200 bg-surface p-5 shadow-modal">
        <form onSubmit={send} noValidate>
          <h2 id={titleId} className="text-base font-semibold text-slate-900">
            What is wrong about {first}?
          </h2>
          <p className="mt-1 text-sm text-slate-600">It goes to the people who keep the directory. Nothing changes until one of them has looked at it.</p>
          <div className="mt-4 space-y-3">
            <Field
              label="What is wrong"
              help={
                field?.from
                  ? `This comes from ${field.from}, so it is corrected there. The people who can do that are told.`
                  : field
                    ? field.value
                      ? `It says ${field.value}.`
                      : "It is empty now."
                    : undefined
              }
            >
              <Select data-autofocus value={key} onChange={(e) => { setKey(e.target.value); setValue(""); setError(""); }} className="w-full">
                {fields.map((f) => (
                  <option key={f.key} value={f.key}>{f.label}</option>
                ))}
                <option value="">{ELSE}</option>
              </Select>
            </Field>
            {field && (
              <Field label="It should say">
                {field.options && (known || !field.raw) ? (
                  <Select value={value} onChange={(e) => setValue(e.target.value)} className="w-full">
                    <option value="">Choose…</option>
                    {field.options.filter((o) => o.value !== field.raw).map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </Select>
                ) : (
                  <TextInput type={field.type} value={value} maxLength={MAX_SUGGESTED} onChange={(e) => setValue(e.target.value)} autoComplete="off" />
                )}
              </Field>
            )}
            <Field label={field ? "Note (optional)" : "What is wrong"}>
              <Textarea rows={3} value={note} maxLength={MAX_NOTE} onChange={(e) => setNote(e.target.value)} />
            </Field>
            <FormError>{error}</FormError>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? "Sending…" : "Send"}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
