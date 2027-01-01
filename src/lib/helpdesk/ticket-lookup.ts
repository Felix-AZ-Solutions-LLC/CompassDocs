// Helpdesk 1.41.0: from what someone typed to the ticket it means.
// "1003-4" is step 4 of request #1003 (lib/helpdesk/ticket-ref): the step's
// own ticket, or, for a step that is a line in the request (or has not
// started), the request itself with the step named. When two runs of a
// request gave the same number, the newest one answers.
//
// Nothing here checks who may see what: a caller loads the ticket it gets
// through its own access check, as with any number. Server-only.

import "server-only";
import { hq, hqOne } from "./db-core";
import type { HdQueryable } from "./db-core";
import { parseTypedRef } from "./ticket-ref";
import { stepPlaces } from "./workflow-steps-shared";

export type TicketTarget =
  | { kind: "ticket"; number: number }
  /** A step with no ticket of its own: its request's number, and the step. `step_id` null: it has not started. */
  | { kind: "line"; number: number; ref: string; step_key: string; step_id: number | null };

interface RefMatches {
  /** The step tickets with this ref, newest first. */
  tickets: { id: number; number: number; started_at: string }[];
  /** The line steps with it, newest run first. */
  lines: { step_id: number | null; step_key: string; request_id: number; request_number: number; started_at: string | null }[];
}

/** Each ticket's step number ("1003-4", or ''), for lists that hold numbers only. */
export async function refsOf(numbers: readonly number[], client?: HdQueryable): Promise<Map<number, string>> {
  if (!numbers.length) return new Map();
  const rows = await hq<{ number: number; step_ref: string }>("SELECT number, step_ref FROM hd_tickets WHERE number = ANY($1::int[]) AND step_ref <> ''", [numbers], client);
  return new Map(rows.map((r) => [r.number, r.step_ref]));
}

type StepDef = Parameters<typeof stepPlaces>[0];

/** Every step called `ref` ("1003-4"), over all runs of its request. Tickets in the recycle bin left out. */
export async function stepsByRef(ref: string, client?: HdQueryable): Promise<RefMatches> {
  const cut = ref.lastIndexOf("-");
  const parent = ref.slice(0, cut);
  const n = Number(ref.slice(cut + 1));
  const tickets = await hq<{ id: number; number: number; started_at: string }>(
    "SELECT id, number, created_at AS started_at FROM hd_tickets WHERE step_ref = $1 AND step_ref <> '' AND deleted_at IS NULL ORDER BY id DESC",
    [ref],
    client
  );
  const runs = await hq<{ run_id: number; request_id: number; request_number: number; steps: StepDef }>(
    `SELECT r.id AS run_id, p.id AS request_id, p.number AS request_number, r.current #> '{definition,steps}' AS steps
       FROM hd_tickets p JOIN hd_workflow_runs r ON r.ticket_id = p.id
      WHERE p.deleted_at IS NULL AND ${parent.includes("-") ? "p.step_ref = $1 AND p.step_ref <> ''" : "p.number = $1::int"}
      ORDER BY r.id DESC`,
    [parent],
    client
  );
  const lines: RefMatches["lines"] = [];
  for (const [i, r] of runs.entries()) {
    const key = [...stepPlaces(r.steps)].find(([, p]) => p.n === n)?.[0];
    if (!key) continue;
    const s = await hqOne<{ id: number; is_line: boolean; kind: string; started_at: string | null }>(
      "SELECT id, is_line AND task_ticket_id IS NULL AS is_line, kind, started_at FROM hd_workflow_steps WHERE run_id = $1 AND step_key = $2",
      [r.run_id, key],
      client
    );
    // A step with a ticket is in `tickets`; an older run's step that never began was never anyone's.
    if (s && s.kind === "task" && !s.is_line) continue;
    if (!s && i > 0) continue;
    lines.push({ step_id: s?.is_line ? s.id : null, step_key: key, request_id: r.request_id, request_number: r.request_number, started_at: s?.started_at ?? null });
  }
  return { tickets, lines };
}

/** What a typed number means: "1003", "#1003", "1003-4", "#1003–4". Null: not a number, or no such step. A plain number is not looked up. */
export async function ticketTarget(raw: unknown, client?: HdQueryable): Promise<TicketTarget | null> {
  const t = parseTypedRef(raw);
  if (!t) return null;
  if (t.kind === "number") return { kind: "ticket", number: t.number };
  const { tickets, lines } = await stepsByRef(t.ref, client);
  const line = lines[0];
  const ticket = tickets[0];
  if (ticket && !(line?.started_at && Date.parse(line.started_at) > Date.parse(ticket.started_at))) return { kind: "ticket", number: ticket.number };
  return line ? { kind: "line", number: line.request_number, ref: t.ref, step_key: line.step_key, step_id: line.step_id } : null;
}

/**
 * ticketTarget's ticket number alone. A step that is a line has no ticket, so a change meant for it must never land on
 * its request: null, unless the caller only reads (`line: true`), which gets the request it is in.
 */
export async function ticketNumberFor(raw: unknown, opts: { line?: boolean } = {}): Promise<number | null> {
  const t = await ticketTarget(raw);
  return t && (t.kind === "ticket" || opts.line) ? t.number : null;
}

/** A body's list of typed numbers, each step's number ("1003-4") swapped for its ticket's. What names no ticket stays as typed, for the caller's own check to refuse. */
export async function typedNumbers(raw: unknown): Promise<unknown> {
  if (!Array.isArray(raw)) return raw;
  // More than any caller takes: its own limit answers, without a look-up each.
  if (raw.length > 500) return raw;
  return Promise.all(raw.map(async (v) => (parseTypedRef(v)?.kind === "step" ? ((await ticketNumberFor(v)) ?? v) : v)));
}
