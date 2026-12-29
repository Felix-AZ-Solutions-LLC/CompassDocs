"use client";

import { useCallback, useRef, useState, useTransition } from "react";
import { Search, User } from "lucide-react";
import { day, oneOf, useListParam, whole } from "@/lib/use-list-state";
import { useRouter } from "next/navigation";
import { chipClass } from "@/components/Chip";
import { buttonClass } from "@/components/Button";
import { Table, Th, Td, TABLE_HEAD_ROW, TR } from "@/components/Table";
import { busyClass } from "@/components/Spinner";
import { Pager } from "@/components/Pager";
import { controlClass, SectionEmpty, SELECT_EXTRA } from "@/components/form";
import { actionLabel, humanise } from "@/lib/audit-labels";
import { whoParam, wordsParam } from "@/lib/audit-filters";
import { EntityPicker } from "@/components/EntityPicker";
import { useFormatDate } from "./SettingsProvider";

/** Jobs, sign-ins that failed: what the log records with no account. */
const SYSTEM_LABEL = "The system";

interface AuditRow {
  id: string;
  at: string;
  actor_id: number | null;
  actor_name: string;
  actor_role: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  target_label: string | null;
  details: Record<string, unknown> | null;
  ip: string | null;
}

interface Initial {
  rows: AuditRow[];
  total: number;
  categories: string[];
  limit: number;
  /** The page these rows are (from 0). */
  page: number;
  /** Who the rows are filtered to, when it is one account. */
  whoName?: string | null;
}

// Action labels live in lib/audit-labels (shared with the export); the
// category chip is a label, not a state, so every one renders neutral. A
// rainbow of seven hues read as seven alert levels.

/** A detail value as words: arrays join, objects are counted, booleans say
 *  yes/no, and anything with underscores reads as a sentence. */
function detailValue(v: unknown): string {
  if (Array.isArray(v)) return v.map(detailValue).join(", ");
  if (typeof v === "boolean") return v ? "yes" : "no";
  if (typeof v === "object" && v !== null) return `${Object.keys(v).length} field${Object.keys(v).length === 1 ? "" : "s"}`;
  const s = String(v);
  return /^[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/.test(s) ? humanise(s).toLowerCase() : s;
}

function detailText(row: AuditRow): string {
  const d = row.details;
  if (!d) return "";
  if (row.action === "user.role_change" && d.from && d.to) return `${d.from} → ${d.to}`;
  const parts = Object.entries(d)
    .filter(([, v]) => v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && v.length === 0))
    .map(([k, v]) => `${humanise(k)}: ${detailValue(v)}`);
  return parts.join(" · ");
}

export function AuditLog({
  initial,
  exportEnabled = false,
}: {
  initial: Initial;
  exportEnabled?: boolean;
}) {
  const fmt = useFormatDate();
  const { rows, total, limit, page } = initial;
  const router = useRouter();
  const [loading, startTransition] = useTransition();
  const go = useCallback((href: string) => startTransition(() => router.replace(href, { scroll: false })), [router]);
  // 1.29.0: the server reads these same names from the address and draws the rows.
  const clears = ["page"];
  const [category, setCategory] = useListParam("category", oneOf(["", ...initial.categories], ""), { go, clears });
  const [from, setFrom] = useListParam("from", day(), { go, clears });
  const [to, setTo] = useListParam("to", day(), { go, clears });
  // 1.29.14: by person (a name in the list filters too), and by word.
  const [who, setWho] = useListParam("who", whoParam(), { go, clears });
  const [q, setQ] = useListParam("q", wordsParam(), { go, clears });
  const [people, setPeople] = useState<{ id: number; name: string }[]>([]);
  const asked = useRef(0);
  const findPeople = useCallback(async (typed: string) => {
    const n = ++asked.current;
    const res = await fetch(`/api/admin/audit/people?q=${encodeURIComponent(typed)}`).catch(() => null);
    const found = res?.ok ? ((await res.json()) as { people: { id: number; name: string }[] }).people : [];
    if (n === asked.current) setPeople(found);
  }, []);
  const whoLabel =
    who === "system" ? SYSTEM_LABEL : initial.whoName || people.find((p) => String(p.id) === who)?.name || rows.find((r) => String(r.actor_id) === who)?.actor_name || `#${who}`;
  const filtered = !!(q.trim() || who || category || from || to);
  function clearAll() {
    setQ("");
    setWho("");
    setCategory("");
    setFrom("");
    setTo("");
  }
  const [, setPage] = useListParam("page", whole(), { go });

  function filterParams(f: string, t: string, cat: string): URLSearchParams {
    const params = new URLSearchParams();
    if (cat) params.set("category", cat);
    if (f) params.set("from", f);
    if (t) params.set("to", t);
    if (who) params.set("who", who);
    if (q.trim()) params.set("q", q.trim());
    return params;
  }

  function exportHref(format: "csv" | "json"): string {
    const params = filterParams(from, to, category);
    params.set("format", format);
    return `/api/admin/audit/export?${params}`;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="mt-1 text-sm text-slate-500">
            A record of security- and content-significant actions.{" "}
            <span aria-live="polite">
              {total.toLocaleString("en-US")} event{total === 1 ? "" : "s"}
              {filtered ? " match" : ""}
              {filtered && total === 1 ? "es" : ""}.
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-slate-500">
            From
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className={controlClass(false, "w-auto px-2", true)}
            />
          </label>
          <label className="flex items-center gap-1.5 text-xs text-slate-500">
            To
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className={controlClass(false, "w-auto px-2", true)}
            />
          </label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className={`${controlClass(false, "w-auto")} ${SELECT_EXTRA}`}
          >
            <option value="">All categories</option>
            {initial.categories.map((c) => (
              <option key={c} value={c}>
                {humanise(c)}
              </option>
            ))}
          </select>
          <button
            onClick={() => startTransition(() => router.refresh())}
            disabled={loading}
            className={buttonClass("secondary")}
          >
            {loading ? "…" : "Refresh"}
          </button>
          {exportEnabled ? (
            <div className="flex overflow-hidden rounded-lg border border-slate-200">
              <a
                href={exportHref("csv")}
                download
                className="px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                Export CSV
              </a>
              <a
                href={exportHref("json")}
                download
                className="border-l border-slate-200 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                JSON
              </a>
            </div>
          ) : (
            <span
              data-tt="Audit-log export is an enterprise feature."
              className="cursor-not-allowed rounded-lg border border-dashed border-slate-200 px-3 py-2 text-sm font-medium text-slate-300"
            >
              Export · Enterprise
            </span>
          )}
        </div>
      </div>

      <div className="grid items-start gap-3 sm:grid-cols-2">
        <label className="relative block">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" aria-hidden />
          <input
            type="search"
            value={q}
            maxLength={200}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && q) {
                e.preventDefault();
                setQ("");
              }
            }}
            aria-label="Search the audit log"
            placeholder="Search words: a name, a document, “deleted”…"
            autoComplete="off"
            spellCheck={false}
            className={controlClass(false, "pl-8 pr-3")}
          />
        </label>
        {who ? (
          <div className="flex min-h-9 items-center gap-2 text-sm text-slate-600">
            <User className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
            <span className="min-w-0 truncate">
              Only <span className="font-medium text-slate-800">{whoLabel}</span>
            </span>
            <button type="button" onClick={() => setWho("")} className={buttonClass("ghost", "sm")}>
              Show everyone
            </button>
          </div>
        ) : (
          <EntityPicker
            label="Filter by person"
            placeholder="Filter by person…"
            emptyText="Nobody in the log has that name."
            options={[...people.map((p) => ({ id: p.id, label: p.name })), { id: 0, label: SYSTEM_LABEL, sublabel: "no account" }]}
            onQuery={findPeople}
            onPick={(id) => setWho(id === 0 ? "system" : String(id))}
          />
        )}
      </div>

      <Pager page={page} limit={limit} total={total} onPage={setPage} busy={loading} className="mb-3" />
      <div className={`rounded-xl border border-slate-200 bg-surface shadow-xs ${busyClass(loading)}`} aria-busy={loading}>
        <Table sticky>
          <thead className={TABLE_HEAD_ROW}>
            <tr>
              <Th fit>When</Th>
              <Th>Who</Th>
              <Th>Action</Th>
              <Th>Target</Th>
              <Th fit>IP</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const detail = detailText(row);
              return (
                <tr key={row.id} className={`${TR} align-top`}>
                  <Td fit className="text-slate-500">
                    {fmt.dateTime(row.at)}
                  </Td>
                  <Td>
                    {who ? (
                      <span className="font-medium text-slate-800">{row.actor_name}</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setWho(row.actor_id === null ? "system" : String(row.actor_id))}
                        data-tt={row.actor_id === null ? "Show only what no account did" : `Show only ${row.actor_name}`}
                        className="text-left font-medium text-slate-800 hover:underline"
                      >
                        {row.actor_name}
                      </button>
                    )}
                    {row.actor_role && (
                      <span className="ml-1 text-xs text-slate-500">({row.actor_role})</span>
                    )}
                  </Td>
                  <Td>
                    <span
                      className={chipClass("neutral")}
                    >
                      {actionLabel(row.action)}
                    </span>
                    {detail && <div className="mt-1 text-xs text-slate-500">{detail}</div>}
                  </Td>
                  <Td className="min-w-40 text-slate-600 [overflow-wrap:anywhere]">
                    {row.target_label || (row.target_id ? `#${row.target_id}` : "—")}
                    {row.target_type && (
                      <span className="ml-1 text-xs text-slate-500">{humanise(row.target_type).toLowerCase()}</span>
                    )}
                  </Td>
                  <Td fit className="font-mono text-xs text-slate-500">
                    {row.ip || "—"}
                  </Td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center">
                  {filtered ? (
                    <>
                      <SectionEmpty>No events match these filters.</SectionEmpty>
                      <button type="button" onClick={clearAll} className={buttonClass("ghost", "sm", "mt-2")}>
                        Clear the filters
                      </button>
                    </>
                  ) : (
                    <SectionEmpty>No audit events yet.</SectionEmpty>
                  )}
                </td>
              </tr>
            )}
          </tbody>
        </Table>
      </div>

      <Pager page={page} limit={limit} total={total} onPage={setPage} busy={loading} />
    </div>
  );
}
