// Helpdesk 1.41.0: how a ticket's number is written and read.
//
// A request has one number, and each of its workflow steps adds its place to
// it: #1003-4 is step 4 of request #1003. hd_tickets.number stays the key
// everywhere (links, the API, webhooks); `step_ref` ("1003-4") is only what
// people see and type. It is written once, when the step's ticket is made
// (lib/helpdesk/engine), so a later change to the workflow never renumbers
// it. A step that is tried again gives its new ticket the same one.
//
// Pure: safe in client components.

export interface RefTicket {
  number: number;
  /**
   * '' or null: not a step's ticket. Required, so the compiler finds every read of a ticket that forgot it: a step
   * would be shown by its old number there.
   */
  step_ref: string | null | undefined;
}

/** "1003-4", or "1003" for a ticket that is no step. Without the #. */
export function ticketRefText(t: RefTicket): string {
  return t.step_ref || String(t.number);
}

/** "#1003-4" or "#1003": the one way a ticket's number is shown. */
export function ticketRef(t: RefTicket): string {
  return `#${ticketRefText(t)}`;
}

/** The ref of step `n` of a request (itself a step, when a step started a workflow of its own: "1003-4-2"). */
export function stepRefOf(parent: RefTicket, n: number): string {
  return `${ticketRefText(parent)}-${n}`;
}

export type TypedRef = { kind: "number"; number: number } | { kind: "step"; ref: string };

const NUMBER_RE = /^#?\s*([1-9]\d{0,9})$/;
// A hyphen, or what a phone or a word processor makes of one.
const STEP_RE = /^#?\s*([1-9]\d{0,9}(?:\s*[-\u2010-\u2015\u2212]\s*[1-9]\d{0,2}){1,4})$/;
const MAX_NUMBER = 2_000_000_000;
/** The longest thing read as a number: five of them, with a hyphen and spaces between. */
const MAX_TYPED = 64;

/** What someone typed: "1003", "#1003", "1003-4", "#1003–4"; null when it is neither. */
export function parseTypedRef(raw: unknown): TypedRef | null {
  const s = typeof raw === "number" ? String(raw) : typeof raw === "string" ? raw.trim() : "";
  if (s.length > MAX_TYPED) return null;
  const n = NUMBER_RE.exec(s);
  if (n) return Number(n[1]) < MAX_NUMBER ? { kind: "number", number: Number(n[1]) } : null;
  const m = STEP_RE.exec(s);
  if (!m) return null;
  const ref = m[1].replace(/\s/g, "").replace(/[\u2010-\u2015\u2212]/g, "-");
  return Number(ref.split("-")[0]) < MAX_NUMBER ? { kind: "step", ref } : null;
}
