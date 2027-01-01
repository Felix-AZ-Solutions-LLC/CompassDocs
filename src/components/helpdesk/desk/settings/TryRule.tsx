"use client";

// "Try it": what a rule would have matched among the newest tickets
// (1.29.14, POST …/automations/try). In the rule's dialog it reads the
// conditions as they stand; changing one takes the answer away, since it is
// no longer about them. From a rule's More menu it is a dialog of its own.

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { FlaskConical, X } from "lucide-react";
import { Button, iconButtonClass } from "@/components/Button";
import { FormError } from "@/components/form";
import { Modal } from "@/components/Modal";
import { RelativeTime } from "@/components/RelativeTime";
import { LoadingRow } from "@/components/Spinner";
import { HD_STATUS_LABEL, type HdAutomation } from "@/lib/helpdesk/types";
import type { RuleTry } from "@/lib/helpdesk/automation-try-shared";
import { sendJson } from "../api";
import { ticketRef } from "@/lib/helpdesk/ticket-ref";

type Tried = Pick<HdAutomation, "event" | "conditions"> & { desk_department_id?: number | null };

const ask = (rule: Tried) => sendJson<RuleTry>("/api/helpdesk/admin/automations/try", "POST", rule, "Couldn't try the rule.");

export function tryLine(r: RuleTry): string {
  if (r.checked === 0) return "There are no tickets of yours to try it on yet.";
  const of = r.checked === 1 ? "the last ticket" : `your last ${r.checked} tickets`;
  return r.matched === 0 ? `Would have matched none of ${of}.` : `Would have matched ${r.matched} of ${of}.`;
}

function Answer({ result }: { result: RuleTry }) {
  return (
    <div data-testid="rule-try">
      <p role="status" className="text-sm font-semibold text-slate-900">
        {tryLine(result)}
      </p>
      <p className="mt-0.5 text-xs text-slate-500">Tickets are read as they are now, so one that has changed since may have read differently. Nothing was changed or sent.</p>
      {result.tickets.length > 0 && (
        <ul className="mt-2 max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 bg-surface">
          {result.tickets.map((t) => (
            <li key={t.number}>
              <Link href={`/desk/tickets/${t.number}`} target="_blank" className="block px-3 py-2 text-sm hover:bg-slate-50">
                <span className="block truncate font-medium text-slate-900">
                  {ticketRef(t)} {t.subject}
                  <span className="sr-only"> (opens in a new tab)</span>
                </span>
                <span className="block truncate text-xs text-slate-500">
                  {t.requester} · {HD_STATUS_LABEL[t.status]} · <RelativeTime value={t.created_at} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {result.matched > result.tickets.length && <p className="mt-1 text-xs text-slate-500">The newest {result.tickets.length} are listed.</p>}
    </div>
  );
}

/** In the rule's dialog. `rule` is what the form says now. */
export function TryRule({ rule }: { rule: Tried }) {
  const key = JSON.stringify(rule);
  const [got, setGot] = useState<{ key: string; result: RuleTry } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  /** The question last asked: a later one makes an earlier answer old news. */
  const asked = useRef<{ about: string } | null>(null);
  const about = JSON.stringify([rule.event, rule.conditions]);

  async function run() {
    const mine = { about };
    asked.current = mine;
    setBusy(true);
    setError("");
    try {
      const result = await ask(rule);
      if (asked.current === mine) setGot({ key, result });
    } catch (e) {
      if (asked.current !== mine) return;
      setGot(null);
      setError((e as Error).message);
    } finally {
      if (asked.current === mine) setBusy(false);
    }
  }

  // Another desk department (the one a new rule starts in is only known once
  // the departments have loaded) is the same question about other tickets: ask it again.
  const dept = rule.desk_department_id ?? null;
  const askAgain = useRef(run);
  useEffect(() => {
    askAgain.current = run;
  });
  const deptWas = useRef(dept);
  useEffect(() => {
    if (deptWas.current === dept) return;
    deptWas.current = dept;
    if (asked.current?.about === about) void askAgain.current();
  }, [dept, about]);

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-[12rem] flex-1 text-sm text-slate-700">See which recent tickets these conditions match, before the rule runs.</p>
        <Button variant="secondary" size="sm" icon={<FlaskConical />} busy={busy} onClick={run}>
          Try it
        </Button>
      </div>
      <FormError>{error}</FormError>
      {got?.key === key && (
        <div className="mt-3">
          <Answer result={got.result} />
        </div>
      )}
    </div>
  );
}

/** From a rule's More menu: the rule as it runs. */
export function TryRuleDialog({ rule, onClose }: { rule: (Tried & { name: string }) | null; onClose: () => void }) {
  const titleId = useId();
  const [state, setState] = useState<{ result?: RuleTry; error?: string }>({});
  useEffect(() => {
    if (!rule) return;
    let gone = false;
    setState({});
    ask({ event: rule.event, conditions: rule.conditions, desk_department_id: rule.desk_department_id ?? null })
      .then((result) => !gone && setState({ result }))
      .catch((e: Error) => !gone && setState({ error: e.message }));
    return () => {
      gone = true;
    };
  }, [rule]);
  return (
    <Modal open={!!rule} onClose={onClose} labelledBy={titleId} className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-surface p-5 shadow-modal">
      <div className="mb-3 flex items-start justify-between gap-3">
        <h2 id={titleId} className="text-base font-semibold text-slate-900">
          Try {rule?.name}
        </h2>
        <button type="button" onClick={onClose} aria-label="Close" data-tt="Close" className={iconButtonClass("quiet", "sm", "-mr-1 -mt-1")}>
          <X aria-hidden />
        </button>
      </div>
      {state.error ? <FormError>{state.error}</FormError> : state.result ? <Answer result={state.result} /> : <LoadingRow>Reading your recent tickets…</LoadingRow>}
    </Modal>
  );
}
