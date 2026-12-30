// What the Diagnostics page and the server share (1.31.0). No secrets, no
// server code: safe in the browser.

import type { DiagnosticCheck } from "../diagnostics";

export const REPORT_FORMAT = "compassdocs-diagnostics";
/** Raised when a reader of the file would have to change. Adding a field does not raise it. */
export const REPORT_SCHEMA = 1;

export const CHECK_GROUPS = ["Server", "Database", "Files and backups", "Email", "Sign-in and address", "Background work", "Search and AI", "Helpdesk", "Integrations", "License and updates", "This browser"] as const;
export type CheckGroup = (typeof CHECK_GROUPS)[number];

/** pass, warn and fail as ever; "off" is not set up, which is nobody's fault. */
export type FullStatus = "pass" | "warn" | "fail" | "off";

export interface FullCheck extends Omit<DiagnosticCheck, "status" | "off"> {
  status: FullStatus;
  group: CheckGroup;
  ms: number;
}

export interface CheckSummary {
  fail: number;
  warn: number;
  pass: number;
  off: number;
}

export function summarize(checks: readonly { status: FullStatus }[]): CheckSummary {
  const s: CheckSummary = { fail: 0, warn: 0, pass: 0, off: 0 };
  for (const c of checks) s[c.status]++;
  return s;
}

/** "2 failing, 1 needs attention, 24 OK, 3 not set up" */
export function summaryLine(s: CheckSummary): string {
  return [s.fail && `${s.fail} failing`, s.warn && `${s.warn} ${s.warn === 1 ? "needs" : "need"} attention`, `${s.pass} OK`, s.off && `${s.off} not set up`].filter(Boolean).join(", ");
}

/** What the page finds out about the browser it runs in (components/diagnostics/browser-checks). */
export interface BrowserFacts {
  checks: { key: string; label: string; status: FullStatus; detail: string }[];
  facts: Record<string, string | number | boolean | null>;
}

export interface ReportListItem {
  id: string;
  created_at: string;
  by: string;
  summary: CheckSummary;
  sent_to: string | null;
  sent_at: string | null;
}
