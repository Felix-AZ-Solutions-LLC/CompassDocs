"use client";

// "Why?" on a line a rule wrote in a ticket's conversation (1.44.0,
// STYLEGUIDE §Helpdesk: the desk, "Activity lines"): which rule it was, when
// it runs, what held on this ticket and what it did, in that day's words.
// The rule's name is a link for someone who may open it on the Rules page.
// Asked for when it is opened, once per ticket.

import { useState } from "react";
import { ruleHref, type TicketWhy } from "@/lib/helpdesk/rules-page-shared";
import { DeskLink } from "../DeskLink";
import { getJson } from "../api";

const asked = new Map<number, { at: number; runs: Promise<TicketWhy[]> }>();

/** The ticket's runs; asked again after a minute, since rules go on running. */
function runsOf(number: number): Promise<TicketWhy[]> {
  const had = asked.get(number);
  if (had && Date.now() - had.at < 60_000) return had.runs;
  const runs = getJson<{ runs: TicketWhy[] }>(`/api/helpdesk/tickets/${number}/why`, "Couldn't find out why.").then((d) => d.runs);
  asked.set(number, { at: Date.now(), runs });
  runs.catch(() => asked.delete(number));
  return runs;
}

/** The run this line is from: that rule's, nearest in time. */
export function runOfLine(runs: TicketWhy[], rule: string, at: string): TicketWhy | null {
  const t = new Date(at).getTime();
  const near = (r: TicketWhy) => Math.abs(new Date(r.at).getTime() - t);
  const mine = runs.filter((r) => r.rule === rule || r.now === rule).sort((a, b) => near(a) - near(b));
  // (A rule runs in seconds: a run an hour away is another one, and this line's own is no longer kept.)
  return mine[0] && near(mine[0]) < 3_600_000 ? mine[0] : null;
}

const lower = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

export function WhyLine({ number, rule, at }: { number: number; rule: string; at: string }) {
  const [open, setOpen] = useState(false);
  const [got, setGot] = useState<{ run: TicketWhy | null } | { error: string } | null>(null);

  function toggle() {
    setOpen((o) => !o);
    if (open || (got && "run" in got)) return;
    runsOf(number)
      .then((runs) => setGot({ run: runOfLine(runs, rule, at) }))
      .catch((e: Error) => setGot({ error: e.message }));
  }

  const run = got && "run" in got ? got.run : null;
  return (
    <>
      {" "}
      <button type="button" aria-expanded={open} onClick={toggle} className="link text-xs print:hidden" data-testid="why">
        Why?<span className="sr-only"> What made {rule} do this</span>
      </button>
      {open && (
        <span className="mt-1 block rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-700 print:hidden" role="status" data-testid="why-answer">
          {!got ? (
            "Looking…"
          ) : "error" in got ? (
            got.error
          ) : !run ? (
            <>The rule “{rule}” did this. What it found isn&apos;t kept: that is for 30 days, and goes when the rule is deleted.</>
          ) : (
            <>
              The rule{" "}
              {run.key ? (
                <DeskLink href={ruleHref(run.key)} className="font-medium text-compass-700 hover:underline">
                  {run.now}
                </DeskLink>
              ) : (
                <span className="font-medium">{run.now}</span>
              )}{" "}
              ran{run.when ? ` when ${lower(run.when)}` : ""}.
              {run.if.length > 0 && <span className="block">It matched because {run.if.join(" and ")}.</span>}
              {run.if.length === 0 && run.when && <span className="block">It looks for nothing else, so it runs on every such ticket.</span>}
              {run.then.length > 0 && <span className="block">It did this: {run.then.join(", ")}.</span>}
              {run.reason && <span className="block">It couldn&apos;t do all of it: {run.reason}.</span>}
              {run.rule !== run.now && <span className="block text-slate-500">It was called “{run.rule}” then.</span>}
            </>
          )}
        </span>
      )}
    </>
  );
}
