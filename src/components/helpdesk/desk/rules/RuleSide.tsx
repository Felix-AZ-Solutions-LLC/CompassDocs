"use client";

// Beside a rule (1.44.0): try it before it runs, on your recent tickets or
// on one by its number, and what it did lately. Trying changes and sends
// nothing. An answer is about the rule as it was asked: changing the rule
// takes it away.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, CircleAlert, FlaskConical, History, X } from "lucide-react";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Field, FormError, SectionEmpty, TextInput } from "@/components/form";
import { RelativeTime } from "@/components/RelativeTime";
import { Skeleton } from "@/components/Skeleton";
import { parseTypedRef, ticketRef } from "@/lib/helpdesk/ticket-ref";
import type { RuleRunsAnswer, RuleTryAnswer } from "@/lib/helpdesk/rules-page-shared";
import { getJson, sendJson } from "../api";
import { ruleRunWords } from "../settings/rule-list";

/** What to ask about: the address for its kind of rule, and the rule as the page shows it. */
export interface Ask {
  url: string;
  body: Record<string, unknown>;
  /** The same rule whatever its desk department, which a new rule only knows once the departments have loaded. */
  about: string;
}

export const askOf = (ask: Ask, more: Record<string, unknown> = {}) => sendJson<RuleTryAnswer>(ask.url, "POST", { ...ask.body, ...more }, "Couldn't try the rule.");

export function tryLine(r: Pick<RuleTryAnswer, "checked" | "matched">): string {
  if (r.checked === 0) return "There are no tickets of yours to try it on yet.";
  const of = r.checked === 1 ? "the last ticket" : `your last ${r.checked} tickets`;
  return r.matched === 0 ? `Would have matched none of ${of}.` : `Would have matched ${r.matched} of ${of}.`;
}

export function TryAnswer({ result }: { result: RuleTryAnswer }) {
  const [all, setAll] = useState(false);
  const one = result.one;
  if (one)
    return (
      <div data-testid="rule-try">
        <p role="status" className="text-sm font-semibold text-slate-900">
          <TicketLink ticket={one} /> {one.matches ? "meets this rule." : "doesn't meet this rule."}
        </p>
        {one.conditions.length > 0 && (
          <ul className="mt-2 space-y-1 text-sm">
            {one.conditions.map((c, i) => (
              <li key={i} className="flex items-start gap-2 text-slate-700">
                {c.holds ? <Check className="mt-0.5 h-4 w-4 shrink-0 ink-ok" aria-hidden /> : <X className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden />}
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  <span className="sr-only">{c.holds ? "Yes: " : "No: "}</span>
                  {c.text}
                </span>
              </li>
            ))}
          </ul>
        )}
        {one.matches && <p className="mt-2 text-sm text-slate-700">{one.would.length ? `It would change: ${one.would.join(", ")}.` : "Nothing on it would change."}</p>}
      </div>
    );
  const shown = all ? result.tickets : result.tickets.slice(0, 5);
  return (
    <div data-testid="rule-try">
      <p role="status" className="text-sm font-semibold text-slate-900">
        {tryLine(result)}
      </p>
      {shown.length > 0 && (
        <ul className="mt-2 space-y-2 text-sm">
          {shown.map((t) => (
            <li key={t.number} className="flex items-start gap-2">
              <Check className="mt-0.5 h-4 w-4 shrink-0 ink-ok" aria-hidden />
              <span className="min-w-0 [overflow-wrap:anywhere]">
                <TicketLink ticket={t} />
                {!!t.would?.length && <span className="block text-xs text-slate-600">{t.would.join(", ")}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {!all && result.tickets.length > shown.length && (
        <button type="button" className="link mt-2 text-xs" onClick={() => setAll(true)}>
          Show {result.tickets.length} of them
        </button>
      )}
      {all && result.matched > result.tickets.length && <p className="mt-2 text-xs text-slate-500">The newest {result.tickets.length} are listed.</p>}
      <p className="mt-2 text-xs text-slate-500">Read as they are now. Nothing was changed or sent.</p>
    </div>
  );
}

function TicketLink({ ticket }: { ticket: { number: number; step_ref: string; subject: string } }) {
  return (
    <Link href={`/desk/tickets/${ticket.number}`} target="_blank" className="font-medium text-compass-700 hover:underline">
      {ticketRef(ticket)} <span className="text-slate-900">{ticket.subject}</span>
      <span className="sr-only"> (opens in a new tab)</span>
    </Link>
  );
}

/** "Try it on recent tickets". `blocked`: what to finish in the rule first. */
export function TryCard({ ask, blocked }: { ask: Ask; blocked?: string }) {
  const key = JSON.stringify(ask.body);
  const [got, setGot] = useState<{ key: string; result: RuleTryAnswer } | null>(null);
  const [number, setNumber] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"many" | "one" | null>(null);
  /** The question last asked: a later one makes an earlier answer old news. */
  const asked = useRef<{ about: string; one: string | null } | null>(null);

  async function run(one: string | null) {
    const mine = { about: ask.about, one };
    asked.current = mine;
    setBusy(one === null ? "many" : "one");
    setError("");
    try {
      const result = await askOf(ask, one === null ? {} : { ticket_number: one });
      if (asked.current === mine) setGot({ key, result });
    } catch (e) {
      if (asked.current !== mine) return;
      setGot(null);
      setError((e as Error).message);
    } finally {
      if (asked.current === mine) setBusy(null);
    }
  }

  // Another desk department is the same question about other tickets: ask it again.
  const askAgain = useRef(run);
  useEffect(() => {
    askAgain.current = run;
  });
  const was = useRef(key);
  useEffect(() => {
    if (was.current === key) return;
    was.current = key;
    if (asked.current?.about === ask.about) void askAgain.current(asked.current.one);
    else {
      asked.current = null;
      setBusy(null);
      setError("");
    }
  }, [key, ask.about]);

  return (
    <Card as="section" padding="p-4" title="Try it on recent tickets" icon={<FlaskConical />}>
      {blocked ? (
        <p className="text-sm text-slate-500">{blocked}</p>
      ) : (
        <div className="space-y-3">
          <Button variant="secondary" size="sm" icon={<FlaskConical />} busy={busy === "many"} onClick={() => run(null)}>
            Try it
          </Button>
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (parseTypedRef(number)) void run(number.trim());
              else setError("Write a ticket's number, like 1047 or 1047-2.");
            }}
            className="flex items-end gap-2"
          >
            <Field label="Or on one ticket" className="min-w-0 flex-1">
              <TextInput dense value={number} onChange={(e) => setNumber(e.target.value)} placeholder="1047" />
            </Field>
            <Button type="submit" variant="secondary" size="sm" busy={busy === "one"}>
              Check<span className="sr-only"> this ticket</span>
            </Button>
          </form>
          <FormError>{error}</FormError>
          {got?.key === key && <TryAnswer result={got.result} />}
        </div>
      )}
    </Card>
  );
}

/** What the rule did lately: how often, each time with its ticket and what held, and what it couldn't do. */
export function HistoryCard({ ruleKey }: { ruleKey: string }) {
  const [data, setData] = useState<RuleRunsAnswer | null>(null);
  const [error, setError] = useState("");
  const [all, setAll] = useState(false);
  useEffect(() => {
    let on = true;
    getJson<RuleRunsAnswer>(`/api/helpdesk/admin/rules/${ruleKey}/runs`, "Couldn't load what it did.")
      .then((d) => on && setData(d))
      .catch((e: Error) => on && setError(e.message));
    return () => {
      on = false;
    };
  }, [ruleKey]);
  if (error) return <Card as="section" padding="p-4" title="What it did" icon={<History />}><FormError>{error}</FormError></Card>;
  if (!data) return <Card as="section" padding="p-4" title="What it did" icon={<History />}><Skeleton className="h-12 w-full" /></Card>;
  const shown = all ? data.runs : data.runs.slice(0, 4);
  return (
    <Card as="section" padding="p-4" title={ruleRunWords(data)} icon={<History />}>
      <div data-testid="rule-history">
        {data.runs.length === 0 && data.hidden === 0 && (
          <SectionEmpty>{data.last_at ? <>It last ran <RelativeTime value={data.last_at} />. Each run is kept for 30 days.</> : "Each time it runs is listed here for 30 days."}</SectionEmpty>
        )}
        <ul className="space-y-2.5 text-sm">
          {shown.map((r, i) => (
            <li key={i} className="flex items-start gap-2">
              {r.reason ? <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" aria-hidden /> : <Check className="mt-0.5 h-4 w-4 shrink-0 ink-ok" aria-hidden />}
              <span className="min-w-0 [overflow-wrap:anywhere]">
                <RelativeTime value={r.at} /> on{" "}
                <Link href={`/desk/tickets/${r.ticket.number}`} className="font-medium text-compass-700 hover:underline" data-tt={r.ticket.subject}>
                  {ticketRef(r.ticket)}
                </Link>
                {r.reason && <span className="block text-xs text-red-700 dark:text-red-300">It {r.acted ? "couldn't do all of it" : "matched but did nothing"}: {r.reason}.</span>}
                {r.why && (r.why.if.length > 0 || r.why.then.length > 0) && (
                  <span className="block text-xs text-slate-500">
                    {r.why.if.length > 0 && `Because ${r.why.if.join(" and ")}`}
                    {r.why.if.length > 0 && r.acted && r.why.then.length > 0 && ": "}
                    {r.acted && r.why.then.join(", ")}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
        {!all && data.runs.length > shown.length && (
          <button type="button" className="link mt-2 text-xs" onClick={() => setAll(true)}>
            Show the last {data.runs.length}
          </button>
        )}
        {data.hidden > 0 && <p className="mt-2 text-xs text-slate-500">{data.hidden === 1 ? "One more was on a ticket" : `${data.hidden} more were on tickets`} you can&apos;t open.</p>}
      </div>
    </Card>
  );
}
