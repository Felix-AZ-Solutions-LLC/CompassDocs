"use client";

// Desk settings → Customer portal → AI answers (1.23.0, the Help Center's
// front door, design sheet Direction C): the assistant for people outside
// the organization. Off by default.
//
//   Assistant      the switch ("Answer questions with AI"), a notice-warn
//                  when no AI provider is set (Settings → AI), the monthly
//                  cap in US dollars (its own, within the plan's AI allowance
//                  on a CompassDocs Cloud plan), New request's triage switch
//                  and the disclaimer under every answer.
//   What it can see  a notice-info: public Help Center articles only, never
//                  anything else; questions and answers are not stored.
//   This month     spent of the cap (a plain meter with the words beside it),
//                  answers, and Yes / No.
//
// Saves through /api/helpdesk/admin/portal/ai (settings.manage).

import { useEffect, useState } from "react";
import { Lock } from "lucide-react";
import { Card } from "@/components/Card";
import { Field, TextInput, Textarea, Toggle } from "@/components/form";
import { SaveRow } from "@/components/SaveRow";
import { LoadingRow } from "@/components/Spinner";
import { toast } from "@/components/Toasts";
import { useLeaveGuard, useUnsavedChanges } from "@/lib/use-unsaved";
import { FRONT_LIMITS, PORTAL_AI_CAP_BOUNDS, PORTAL_AI_DEFAULT_DISCLAIMER, type PortalAiSettings } from "@/lib/helpdesk/help-front-shared";
import { ApiError, getJson, sendJson } from "../api";

interface Loaded {
  settings: PortalAiSettings;
  /** capUsd: the cap that applies now (the saved one held within the plan allowance). */
  state: { on: boolean; paused: boolean; spentUsd: number; capUsd: number };
  month: { usd: number; answers: number; yes: number; no: number };
  provider: boolean;
  plan: { allowance_usd: number | null };
}

const API = "/api/helpdesk/admin/portal/ai";
const usd = (n: number) => `$${(Math.round(n * 100) / 100).toFixed(2)}`;

export function PortalAi() {
  const [data, setData] = useState<Loaded | null>(null);
  const [s, setS] = useState<PortalAiSettings | null>(null);
  const [cap, setCap] = useState("");
  // A cleared or refused cap: said beside the box; the saved cap stays until a valid one is saved.
  const [capErr, setCapErr] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { dirty, markDirty, markClean, hasUnsavedChanges } = useUnsavedChanges(JSON.stringify(s) + cap);
  useLeaveGuard(dirty, hasUnsavedChanges);

  function take(d: Loaded) {
    setData(d);
    setS(d.settings);
    setCap(String(d.settings.cap_usd));
  }

  useEffect(() => {
    getJson<Loaded>(API, "Couldn't load the assistant's settings.")
      .then(take)
      .catch((e: Error) => setError(e.message));
  }, []);

  if (error && !s) return <p className="notice-error rounded-lg border px-3 py-2 text-sm">{error}</p>;
  if (!s || !data) return <LoadingRow className="py-10" />;

  const set = (p: Partial<PortalAiSettings>) => {
    markDirty();
    setS({ ...s, ...p });
  };

  async function save() {
    if (!s || !data) return;
    const n = cap.trim() === "" ? NaN : Number(cap);
    if (!Number.isFinite(n) || n < 0) {
      setCapErr(`Enter a monthly cap in US dollars. Until you do, the saved cap (${usd(data.settings.cap_usd)}) stays.`);
      return;
    }
    setBusy(true);
    try {
      const d = await sendJson<Loaded>(API, "PUT", { ...s, cap_usd: n }, "Couldn't save the assistant's settings.");
      setCapErr("");
      take(d);
      markClean(JSON.stringify(d.settings) + String(d.settings.cap_usd));
      toast("ok", d.settings.enabled ? "Saved. The Help Center answers questions with AI." : "Saved. The Help Center's assistant is off.");
    } catch (e) {
      const msg = (e as Error).message;
      if (e instanceof ApiError && (e.fields?.cap_usd || /cap/i.test(msg))) setCapErr(e.fields?.cap_usd ?? msg);
      else toast("error", msg);
    } finally {
      setBusy(false);
    }
  }

  const spent = data.month.usd;
  // The cap that applies now: the saved one, held within the plan's allowance as it is today.
  const capNow = data.state.on ? data.state.capUsd : data.settings.cap_usd;
  const held = data.state.on && data.state.capUsd < data.settings.cap_usd;
  const pct = capNow > 0 ? Math.min(100, Math.round((spent / capNow) * 100)) : 0;
  const votes = data.month.yes + data.month.no;

  return (
    <>
      <div className="flex flex-col gap-4">
        <Card id="portal-ai" className="scroll-mt-6" title="Assistant" description="Answers customers' questions on the Help Center from your public articles, with a link to each source.">
          <Toggle
            label="Answer questions with AI"
            help="Off: the Help Center's search works as before. On: an answer appears above the results, and Ask the assistant joins Talk to us."
            checked={s.enabled}
            onChange={(v) => set({ enabled: v })}
            size="full"
          />
          {s.enabled && !data.provider && (
            <p className="notice-warn mt-3 rounded-lg border px-3 py-2 text-sm">No AI provider is set up, so nothing is answered yet. An admin can add one in Settings → AI.</p>
          )}
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field
              label="Monthly cap (US dollars)"
              help={
                data.plan.allowance_usd !== null
                  ? `When the month's answers reach it, the Help Center goes back to plain search until the 1st. It counts toward your plan's ${usd(data.plan.allowance_usd)} AI allowance and can't be more.`
                  : "When the month's answers reach it, the Help Center goes back to plain search until the 1st."
              }
              error={capErr || undefined}
            >
              <TextInput
                type="number"
                inputMode="decimal"
                min={PORTAL_AI_CAP_BOUNDS.min}
                max={data.plan.allowance_usd ?? PORTAL_AI_CAP_BOUNDS.max}
                step="0.5"
                value={cap}
                required
                onChange={(e) => {
                  markDirty();
                  setCapErr("");
                  setCap(e.target.value);
                }}
              />
            </Field>
          </div>
          <Toggle
            className="mt-4"
            label="Sort new requests from a description"
            help="New request starts with “Tell us what's going on”. The assistant suggests the request type, a subject and an article that might fix it; customers can always change the type."
            checked={s.triage}
            onChange={(v) => set({ triage: v })}
            size="full"
          />
          <Field label="Disclaimer" help="Under every answer. Leave it empty for the default." className="mt-4">
            <Textarea rows={2} value={s.disclaimer} maxLength={FRONT_LIMITS.disclaimer} placeholder={PORTAL_AI_DEFAULT_DISCLAIMER} onChange={(e) => set({ disclaimer: e.target.value })} />
          </Field>
        </Card>

        <p className="notice-info flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          The assistant reads only the articles the Help Center makes public, the same ones anyone can open, and cites each one. Never drafts, private spaces, tickets or your directory. Questions and answers aren&apos;t stored; Yes and No are counted.
        </p>

        <Card title="This month">
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
            <span className="text-slate-500">Spent of the cap</span>
            <span className="font-semibold text-slate-900" data-testid="portal-ai-spent">
              {usd(spent)} of {usd(capNow)}
              {held && <span className="font-normal text-slate-500"> (your plan&apos;s allowance, below the saved {usd(data.settings.cap_usd)})</span>}
              {data.state.paused && data.state.on && <span className="font-normal text-slate-500"> · paused until the 1st</span>}
            </span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100" role="meter" aria-label="Spent of the monthly cap" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
            <div className={`h-full rounded-full ${pct >= 100 ? "bg-amber-500" : "bg-compass-500"}`} style={{ width: `${pct}%` }} />
          </div>
          <dl className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <dt className="text-sm text-slate-500">Answers</dt>
              <dd className="mt-0.5 text-xl font-bold text-slate-900">{data.month.answers.toLocaleString("en")}</dd>
            </div>
            <div>
              <dt className="text-sm text-slate-500">Did it answer it?</dt>
              <dd className={votes ? "mt-0.5 text-xl font-bold text-slate-900" : "mt-0.5 text-sm text-slate-500"}>{votes ? `${Math.round((data.month.yes / votes) * 100)}% yes` : "Not enough yet"}</dd>
            </div>
          </dl>
        </Card>
      </div>
      <SaveRow dirty={dirty} busy={busy} onSave={save} label="Save assistant" />
    </>
  );
}
