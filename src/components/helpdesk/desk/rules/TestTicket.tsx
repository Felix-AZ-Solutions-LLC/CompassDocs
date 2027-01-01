"use client";

// "Who would get a new ticket?" on the Rules page (agent N's "Test a
// ticket"): runs the rules that give out new tickets against a ticket
// number or a made-up sample, and says which one matched, why each did or
// didn't, and where the ticket would go.

import { useState } from "react";
import { Check, FlaskConical, X } from "lucide-react";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Field, FormError, Select, TextInput } from "@/components/form";
import { Segmented } from "@/components/Segmented";
import { SUB_HEADING_TEXT } from "@/components/Heading";
import { HD_ASSIGN_SOURCES } from "@/lib/helpdesk/assignment/shared";
import { HD_PRIORITIES, HD_PRIORITY_LABEL } from "@/lib/helpdesk/types";
import { HD_DETECTABLE_LANGUAGES, languageOptions } from "@/lib/helpdesk/skills/shared";
import { sendJson } from "../api";
import type { AssignmentChoices } from "../assignment/data";

interface TestResult {
  matched: { id: number; name: string } | null;
  trace: { rule_id: number; name: string; matched: boolean; reason: string }[];
  outcome: string;
  /** 1.19.2: the ticket's language and where it came from. */
  language?: { code: string | null; note: string };
}

export function TestTicket({ choices }: { choices: AssignmentChoices }) {
  const [mode, setMode] = useState<"sample" | "ticket">("sample");
  const [number, setNumber] = useState("");
  const [s, setS] = useState({ subject: "", source: "portal", team_id: "", priority: "normal", automated: false, vip: false, hours: "open" as "open" | "closed", department: "", language: "" });
  const [result, setResult] = useState<TestResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const body =
        mode === "ticket"
          ? { ticket_number: Number(number.replace(/^#/, "")) }
          : { sample: { ...s, team_id: s.team_id ? Number(s.team_id) : null, automated: s.automated || s.source === "alert" || s.source === "api", language: s.language || null } };
      setResult(await sendJson<TestResult>("/api/helpdesk/admin/assignment/rules/test", "POST", body, "Couldn't test the rules."));
    } catch (err) {
      setResult(null);
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card id="test-ticket" className="mt-6 scroll-mt-6" title="Who would get a new ticket?" icon={<FlaskConical />} description="See which rule would give it out and where it would go. Nothing is changed.">
      <form onSubmit={run} noValidate className="space-y-3">
        <Segmented
          size="sm"
          label="What to test"
          value={mode}
          onChange={setMode}
          options={[
            { value: "sample", label: "A made-up ticket" },
            { value: "ticket", label: "A ticket number" },
          ]}
        />
        {mode === "ticket" ? (
          <Field label="Ticket number" size="sm">
            <TextInput inputMode="numeric" value={number} onChange={(e) => setNumber(e.target.value)} placeholder="1047" />
          </Field>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Subject" className="sm:col-span-2 lg:col-span-3">
              <TextInput value={s.subject} onChange={(e) => setS({ ...s, subject: e.target.value })} placeholder="CPU high on web-01" />
            </Field>
            <Field label="Came in through">
              <Select value={s.source} onChange={(e) => setS({ ...s, source: e.target.value })}>
                {HD_ASSIGN_SOURCES.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Team">
              <Select value={s.team_id} onChange={(e) => setS({ ...s, team_id: e.target.value })}>
                <option value="">No team yet</option>
                {choices.teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Priority">
              <Select value={s.priority} onChange={(e) => setS({ ...s, priority: e.target.value })}>
                {HD_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {HD_PRIORITY_LABEL[p]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Ticket language">
              <Select value={s.language} onChange={(e) => setS({ ...s, language: e.target.value })}>
                <option value="">Unknown</option>
                {languageOptions([...new Set([...(choices.languages ?? []).map((l) => l.code), ...HD_DETECTABLE_LANGUAGES])]).map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Requester's department">
              <TextInput value={s.department} onChange={(e) => setS({ ...s, department: e.target.value })} placeholder="Finance" />
            </Field>
            <div className="flex flex-col gap-1.5 pt-1 text-sm text-slate-700">
              <label className="inline-flex items-center gap-1.5">
                <input type="checkbox" checked={s.automated} onChange={(e) => setS({ ...s, automated: e.target.checked })} />
                Sent by a machine
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input type="checkbox" checked={s.vip} onChange={(e) => setS({ ...s, vip: e.target.checked })} />
                Requester is a VIP
              </label>
            </div>
            <div>
              <p className="mb-1 text-sm font-medium text-slate-800">Office hours</p>
              <Segmented
                size="sm"
                label="The team's office hours"
                value={s.hours}
                onChange={(h) => setS({ ...s, hours: h })}
                options={[
                  { value: "open", label: "Open" },
                  { value: "closed", label: "Closed" },
                ]}
              />
            </div>
          </div>
        )}
        <Button type="submit" variant="secondary" icon={<FlaskConical />} busy={busy}>
          Test
        </Button>
        <FormError>{error}</FormError>
      </form>
      {result && (
        <div className="mt-4 border-t border-slate-100 pt-4" aria-live="polite">
          <p className="text-sm font-medium text-slate-900">{result.outcome}</p>
          {result.language && <p className="mt-1 text-xs text-slate-500">{result.language.note}</p>}
          {result.trace.length > 0 && (
            <>
              <h3 className={`${SUB_HEADING_TEXT} mt-3`}>Rule by rule</h3>
              <ol className="mt-1.5 space-y-1">
                {result.trace.map((t, i) => (
                  <li key={t.rule_id} className="flex items-start gap-2 text-sm">
                    <span className="w-5 shrink-0 text-right text-xs tabular-nums text-slate-500">{i + 1}</span>
                    {t.matched ? <Check className="mt-0.5 h-4 w-4 shrink-0 ink-ok" aria-hidden /> : <X className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden />}
                    <span className="min-w-0">
                      <span className={t.matched ? "font-semibold text-slate-900" : "text-slate-700"}>{t.name}</span>
                      <span className="sr-only">{t.matched ? ": matched" : ": no match"}</span>
                      <span className="text-slate-500"> · {t.reason}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </>
          )}
        </div>
      )}
    </Card>
  );
}
