"use client";

// A request type as people will see it, drawn from what is being typed
// (1.29.14): its card in Get help and its form, with the same components Get
// help uses. The questions can be answered, to try them; the button checks
// the answers as Get help would and sends nothing.

import { useRef, useState } from "react";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Field, TextInput, Textarea } from "@/components/form";
import type { HdFormAnswers, HdFormField, HdRequestType } from "@/lib/helpdesk/types";
import { FormFields, answerErrors, asksSubject } from "../../help/RequestForm";
import { RequestTypeCard } from "../../help/RequestTypeCard";

/** The questions as they can be drawn while they are still being written: a blank label or option gets a stand-in. */
export function drawable(form: HdFormField[]): HdFormField[] {
  return form.map((f, i) => ({
    ...f,
    label: f.label.trim() || `Question ${i + 1}`,
    ...(f.options ? { options: f.options.map((o, n) => ({ ...o, value: o.value || `option-${n + 1}`, label: o.label.trim() || `Option ${n + 1}` })) } : {}),
  }));
}

export function RequestTypePreview({ type }: { type: HdRequestType }) {
  const [answers, setAnswers] = useState<HdFormAnswers>({});
  const [checked, setChecked] = useState(false);
  const refs = useRef(new Map<string, HTMLElement | null>());
  const form = drawable(type.form);
  const errors = checked ? answerErrors(form, answers) : {};

  function check() {
    setChecked(true);
    const first = Object.keys(answerErrors(form, answers))[0];
    if (first) refs.current.get(first)?.focus();
  }

  return (
    <Card
      title="Preview"
      description={`How people see it in Get help, as you type. Nothing here is sent${type.active ? "" : ", and nobody sees it until it's on"}.`}
      className="@5xl:sticky @5xl:top-4"
    >
      <div className="flex flex-col gap-5" data-testid="rt-preview">
        <RequestTypeCard type={{ ...type, title: type.title.trim() || "Untitled" }} link={false} />
        <div className="flex flex-col gap-5 border-t border-slate-100 pt-5">
          {asksSubject(type) && (
            <>
              <Field label="What do you need?">
                <TextInput placeholder="Laptop won't connect to the VPN" autoComplete="off" />
              </Field>
              <Field label="Tell us more" help="What you tried, what you see, and anything we should know.">
                <Textarea rows={3} />
              </Field>
            </>
          )}
          <FormFields
            fields={form}
            answers={answers}
            errors={errors}
            refs={refs}
            onChange={(key, value) => {
              setAnswers((a) => ({ ...a, [key]: value }));
            }}
          />
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
            {checked && Object.keys(errors).length === 0 && (
              <span role="status" className="mr-auto text-sm text-slate-500">
                This would be sent.
              </span>
            )}
            <Button variant="secondary" onClick={check}>
              Check the answers
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}
