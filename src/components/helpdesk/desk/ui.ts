// Display helpers shared by the desk screens: status chip tones, the
// priority dot, SLA ink and the compact due label of the queue. Pure
// functions and constants (safe in client and server components).

import type { ChipTone } from "@/components/Chip";
import {
  HD_IN_WORKFLOW_LABEL,
  HD_WORKFLOW_STOPPED_LABEL,
  HD_PRIORITY_LABEL,
  HD_STATUS_LABEL,
  type HdPriority,
  type HdSlaState,
  type HdStatus,
} from "@/lib/helpdesk/types";

/** Status chip tones (STYLEGUIDE "Helpdesk: the desk"). */
export const STATUS_TONE: Record<HdStatus, ChipTone> = {
  new: "info",
  open: "accent",
  pending: "warn",
  on_hold: "neutral",
  solved: "ok",
  closed: "neutral",
};

/** The queue's narrow column says "Waiting"; everywhere else says it in full. */
export const STATUS_SHORT: Record<HdStatus, string> = {
  ...HD_STATUS_LABEL,
  pending: "Waiting",
};

/** 1.20.34: what a parked ticket's status chip says (lib/helpdesk/desk-calendar-park). */
export const HD_PARKED_LABEL = "Parked";

/**
 * The status chip. The status itself (On hold for a parked ticket too: the ticket header shows the Parked chip beside
 * it); `opts.parked` is for the queue row only, whose one chip then reads Parked.
 */
export function statusChip(
  t: { status: HdStatus; in_workflow?: boolean; workflow_blocked?: boolean; parked_until?: string | null },
  short = false,
  opts: { parked?: boolean } = {}
): { tone: ChipTone; label: string } {
  if (opts.parked && t.parked_until && t.status === "on_hold") return { tone: "neutral", label: HD_PARKED_LABEL };
  if (t.workflow_blocked && t.status !== "solved" && t.status !== "closed") return { tone: "warn", label: HD_WORKFLOW_STOPPED_LABEL };
  if (t.in_workflow && t.status !== "solved" && t.status !== "closed") return { tone: "accent", label: HD_IN_WORKFLOW_LABEL };
  return { tone: STATUS_TONE[t.status], label: (short ? STATUS_SHORT : HD_STATUS_LABEL)[t.status] };
}

/** The 8px priority dot. Decorative; callers add the sr-only label. */
export const PRIORITY_DOT: Record<HdPriority, string> = {
  urgent: "bg-red-600",
  high: "bg-orange-500",
  normal: "bg-compass-600",
  low: "bg-slate-400",
};

export function priorityLabel(p: HdPriority): string {
  return `${HD_PRIORITY_LABEL[p]} priority`;
}

/** Ink for an SLA measurement (a measurement is ink, never a chip). */
export function slaInk(state: HdSlaState | null | undefined): string {
  switch (state) {
    case "breached":
      return "font-semibold text-red-600";
    case "warn":
      return "font-medium ink-warn";
    case "ok":
    case "met":
      return "ink-ok";
    default:
      return "text-slate-500";
  }
}

/**
 * The queue's compact due: "Reply overdue 25m" → "Overdue 25m",
 * "Reply due in 1h 20m" → "1h 20m", "Resolve due tomorrow" → "Tomorrow".
 * The full label stays the row's accessible text.
 */
export function compactDue(label: string): string {
  if (!label) return "";
  let s = label.replace(/^(Reply|Resolve|Resolution)\s+/i, "");
  s = s.replace(/^overdue/i, "Overdue").replace(/^due in\s+/i, "").replace(/^due\s+/i, "");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** The queue card's due, in words (1.28.0): "Overdue 25m", "Due in 9d", "Due tomorrow"; '' when a met clock leaves nothing to say. */
export function dueWords(t: { due_label: string; status: HdStatus }): string {
  const s = t.due_label.replace(/^Reply met · resolve in\s+/i, "due in ").replace(/^(Reply|Resolve|Resolution)\s+/i, "");
  if (s === "Met" && t.status !== "solved" && t.status !== "closed") return "";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** A due time gets a color only when someone has to act (1.28.0). */
export function dueInk(state: HdSlaState | null | undefined): string {
  return state === "breached" ? "font-semibold text-red-600" : state === "warn" ? "font-semibold ink-warn" : "font-medium text-slate-500";
}

/** "38m", "4h 10m", "2d 3h" from minutes; "None yet" for null. */
export function minutesLabel(min: number | null | undefined): string {
  if (min === null || min === undefined || !Number.isFinite(min)) return "None yet";
  const m = Math.round(min);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return m % 60 ? `${h}h ${m % 60}m` : `${h}h`;
  const d = Math.floor(h / 24);
  return h % 24 ? `${d}d ${h % 24}h` : `${d}d`;
}

export function percentLabel(p: number | null | undefined): string {
  return p === null || p === undefined ? "None yet" : `${Math.round(p)}%`;
}

/** First name for "Reply to Daniel". */
export function firstName(name: string): string {
  return (name || "").trim().split(/\s+/)[0] || "";
}

/** Bytes as "142 KB". */
export function bytesLabel(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** Where a ticket lives in the desk. */
export const ticketHref = (n: number, qs = "") => `/desk/tickets/${n}${qs}`;
