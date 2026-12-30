// The diagnostics report (1.31.0): one JSON file with the checks, the
// server, the database, the errors, and what the workspace holds and does in
// numbers. Made once, kept (the last ten), then downloaded or sent exactly
// as it was shown. `format` and `schema` say how to read it; a reader that
// knows schema 1 can ignore fields it doesn't know.
//
// It holds no document, ticket or message text, no names, no passwords and
// no keys. scrubDeep goes over the whole of it at the end, whatever put
// something in. Server-only.

import "server-only";
import { randomInt } from "node:crypto";
import { isCloud } from "../cloud";
import { pool } from "../db";
import { eePresent } from "../ee";
import type { SessionUser } from "../types";
import { currentVersion } from "../version";
import { runFullCheck } from "./checks";
import { recentEvents } from "./journal";
import { databaseFacts, serverFacts, timings } from "./runtime";
import { scrub, scrubDeep } from "./scrub";
import { REPORT_FORMAT, REPORT_SCHEMA, summarize, summaryLine, type BrowserFacts, type CheckSummary, type FullCheck, type FullStatus, type ReportListItem } from "./shared";
import { workspaceUse, type WorkspaceUse } from "./usage";

export interface DiagnosticsReport {
  format: typeof REPORT_FORMAT;
  schema: typeof REPORT_SCHEMA;
  id: string;
  created_at: string;
  took_ms: number;
  install: { address: string; version: string; edition: "community" | "enterprise"; hosting: "cloud" | "self-hosted"; workspace_id: string | null; license: { id: string; plan: string; status: string; features: string[]; seats: number; agents: number | null; expires: string } | null };
  summary: CheckSummary;
  checks: FullCheck[];
  server: unknown;
  database: unknown;
  timings_ms: unknown;
  jobs: { name: string; last_ok_at: string | null; last_failed_at: string | null; last_ms: number }[];
  starts: { at: string; version: string }[];
  errors: unknown[];
  workspace: WorkspaceUse | { error: string };
  browser: BrowserFacts | null;
}

const iso = (d: Date | string | null) => (d === null ? null : new Date(d).toISOString());
/** Letters and digits that can't be taken for one another, said over the phone. */
const ID_CHARS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const newId = () => `CD-${Array.from({ length: 8 }, () => ID_CHARS[randomInt(ID_CHARS.length)]).join("")}`;
export const isReportId = (s: string) => /^CD-[2-9A-Z]{8}$/.test(s);

/** A part of the report that fails says so, and the rest still comes. */
const part = async <T>(run: () => Promise<T>): Promise<T | { error: string }> => {
  try {
    return await run();
  } catch (e) {
    return { error: scrub(e instanceof Error ? e.message : String(e), 300) };
  }
};

async function license(): Promise<DiagnosticsReport["install"]["license"]> {
  try {
    const { licenseState } = await import("../license");
    const s = await licenseState();
    if (!("license" in s) || !s.license) return null;
    const l = s.license;
    return { id: l.id, plan: l.plan, status: s.status, features: l.features, seats: l.seats, agents: l.agents ?? null, expires: l.expires };
  } catch {
    return null;
  }
}

/** What a browser sent, held to its shape and size. */
export function readBrowser(raw: unknown): BrowserFacts | null {
  if (!raw || typeof raw !== "object") return null;
  const { checks, facts } = raw as { checks?: unknown; facts?: unknown };
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
  const STATUS: FullStatus[] = ["pass", "warn", "fail", "off"];
  return {
    checks: (Array.isArray(checks) ? checks : [])
      .slice(0, 20)
      .filter((c) => c && typeof c === "object" && STATUS.includes(c.status))
      .map((c) => ({ key: text(c.key, 40), label: text(c.label, 60), status: c.status as FullStatus, detail: text(c.detail, 300) }))
      .filter((c) => /^[a-z_]+$/.test(c.key) && c.label),
    facts: Object.fromEntries(
      Object.entries(facts && typeof facts === "object" ? facts : {})
        .filter(([k, v]) => /^[a-z_]{1,40}$/.test(k) && (v === null || ["string", "number", "boolean"].includes(typeof v)))
        .slice(0, 40)
        .map(([k, v]) => [k, typeof v === "string" ? v.slice(0, 200) : v])
    ),
  };
}

export async function makeReport(req: Request, user: SessionUser, browser: BrowserFacts | null): Promise<DiagnosticsReport> {
  const started = Date.now();
  const { publicOrigin } = await import("../oauth");
  // The checks first and by themselves: counting a large workspace must not make the database look slow.
  const checks = await runFullCheck({ req, user });
  const [timed, server, database] = [await part(timings), await part(serverFacts), await part(databaseFacts)];
  const workspace = await part(workspaceUse);
  const [errors, jobs, starts, lic, address] = await Promise.all([
    recentEvents(100, 30),
    pool().query<{ name: string; last_ok_at: Date | null; last_failed_at: Date | null; last_ms: number }>("SELECT name, last_ok_at, last_failed_at, last_ms FROM diag_jobs ORDER BY name"),
    pool().query<{ at: Date; version: string }>("SELECT at, version FROM diag_starts ORDER BY at DESC LIMIT 50"),
    license(),
    publicOrigin(req),
  ]);
  const all: FullCheck[] = [...checks, ...(browser?.checks ?? []).map((c) => ({ ...c, group: "This browser" as const, ms: 0 }))];
  const report = scrubDeep<DiagnosticsReport>({
    format: REPORT_FORMAT,
    schema: REPORT_SCHEMA,
    id: newId(),
    created_at: new Date().toISOString(),
    took_ms: Date.now() - started,
    install: { address, version: currentVersion(), edition: eePresent() ? "enterprise" : "community", hosting: isCloud() ? "cloud" : "self-hosted", workspace_id: process.env.COMPASSDOCS_WORKSPACE_ID?.trim() || null, license: lic },
    summary: summarize(all),
    checks: all,
    server,
    database,
    timings_ms: timed,
    jobs: jobs.rows.map((j) => ({ name: j.name, last_ok_at: iso(j.last_ok_at), last_failed_at: iso(j.last_failed_at), last_ms: j.last_ms })),
    starts: starts.rows.map((s) => ({ at: iso(s.at)!, version: s.version })),
    // Their key repeats the message.
    errors: errors.map(({ fingerprint: _, ...e }) => e),
    workspace,
    browser,
  });
  await pool().query("INSERT INTO diag_reports (id, created_by, report) VALUES ($1, $2, $3)", [report.id, user.id, JSON.stringify(report)]);
  await pool().query("DELETE FROM diag_reports WHERE id IN (SELECT id FROM diag_reports ORDER BY created_at DESC OFFSET 10)");
  return report;
}

export async function getReport(id: string): Promise<DiagnosticsReport | null> {
  if (!isReportId(id)) return null;
  return (await pool().query<{ report: DiagnosticsReport }>("SELECT report FROM diag_reports WHERE id = $1", [id])).rows[0]?.report ?? null;
}

export async function listReports(): Promise<ReportListItem[]> {
  const { rows } = await pool().query<{ id: string; created_at: Date; by: string | null; summary: CheckSummary; sent_to: string | null; sent_at: Date | null }>(
    `SELECT r.id, r.created_at, coalesce(nullif(u.name, ''), u.username) AS by, r.report->'summary' AS summary, r.sent_to, r.sent_at
       FROM diag_reports r LEFT JOIN users u ON u.id = r.created_by ORDER BY r.created_at DESC LIMIT 10`
  );
  return rows.map((r) => ({ id: r.id, created_at: iso(r.created_at)!, by: r.by ?? "", summary: r.summary, sent_to: r.sent_to, sent_at: iso(r.sent_at) }));
}

export const reportFilename = (r: Pick<DiagnosticsReport, "id" | "created_at">) => `compassdocs-diagnostics-${r.created_at.slice(0, 10)}-${r.id}.json`;

/** The report in an email someone can act on without opening the file. */
export function reportEmail(r: DiagnosticsReport, note: string, from: { name: string; email: string }): { subject: string; text: string } {
  const wrong = r.checks.filter((c) => c.status === "fail" || c.status === "warn").sort((a, b) => Number(b.status === "fail") - Number(a.status === "fail"));
  const used = "features" in r.workspace ? r.workspace.features.filter((f) => f.state === "used this month").map((f) => f.label) : [];
  return {
    subject: `Diagnostics ${r.id}: ${r.install.address.replace(/^https?:\/\//, "")}, ${summaryLine(r.summary)}`,
    text: [
      note.trim() || "No description was given.",
      "",
      `From: ${from.name} <${from.email}>`,
      `CompassDocs ${r.install.version}, ${r.install.edition}, ${r.install.hosting}${r.install.license ? `, license ${r.install.license.id}` : ""}`,
      `Report ${r.id}, made ${r.created_at.slice(0, 16).replace("T", " ")} UTC: ${summaryLine(r.summary)}`,
      "",
      ...(wrong.length ? wrong.map((c) => `${c.status === "fail" ? "FAILING" : "ATTENTION"}  ${c.group}, ${c.label}: ${c.detail}`) : ["No check found a problem."]),
      "",
      ...(used.length ? [`Used this month: ${used.join(", ")}.`, ""] : []),
      "The whole report is attached. It holds counts, settings and errors: no document or ticket text, no names, no passwords.",
    ].join("\n"),
  };
}
