"use client";

import { buttonClass } from "@/components/Button";
import { chipClass } from "@/components/Chip";
import { confirmDialog } from "@/components/Dialog";
import { Table, Th, Td, TABLE_HEAD_ROW, TR } from "@/components/Table";
import { useAction } from "@/lib/use-action";
import { Search, ShieldCheck, Trash2 } from "lucide-react";
import { TypeBadge } from "./Badges";
import { EmptyState, SectionEmpty } from "./form";
import { ListFilter } from "./ListFilter";
import { Pager } from "./Pager";
import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { text, useListParam, whole } from "@/lib/use-list-state";
import { formatDate, formatDateTime } from "@/lib/format";
import type { AppSettings } from "@/lib/settings";
import type { DocType, DocStatus } from "@/lib/types";

interface TrashedDoc {
  id: number;
  title: string;
  type: DocType;
  status: DocStatus;
  space_name: string;
  space_icon: string;
  deleted_at: string | null;
  /** Confirmations on record (G3, 1.12.0): a row with any is never auto-purged and says so. */
  ack_count: number;
  /** Set when the policy was retired before it was trashed. */
  ack_retired_at: string | null;
}

export function TrashClient({
  docs,
  total,
  page,
  pageSize,
  query,
  isAdmin,
  settings,
  retentionDays,
}: {
  docs: TrashedDoc[];
  /** Rows matching the filter, across all pages. */
  total: number;
  page: number;
  pageSize: number;
  /** The server-side filter (?q=). */
  query: string;
  isAdmin: boolean;
  settings: AppSettings;
  retentionDays: number;
}) {
  const { run, isBusy, busy } = useAction();
  const router = useRouter();
  // The filter and the page live in the URL so the list is paged and
  // searched by the server (the Trash no longer loads every body).
  const go = useCallback((href: string) => router.replace(href, { scroll: false }), [router]);
  const [draft, onFilter] = useListParam("q", text(), { go, clears: ["page"] });
  const [, setPage] = useListParam("page", whole(), { go });

  async function restore(d: TrashedDoc) {
    await run(d.id, () => fetch(`/api/trash/${d.id}`, { method: "POST" }), {
      fallback: "Couldn't restore that document.",
      ok: `Restored "${d.title}".`,
    });
  }

  async function purge(d: TrashedDoc) {
    if (
      !(await confirmDialog({
        title: `Permanently delete "${d.title}"?`,
        body: "This cannot be undone — all versions are removed.",
        confirmLabel: "Delete",
        danger: true,
      }))
    )
      return;
    await run(d.id, () => fetch(`/api/trash/${d.id}`, { method: "DELETE" }), {
      fallback: "Couldn't delete that document.",
      ok: `Deleted "${d.title}" permanently.`,
    });
  }

  function purgeOn(deletedAt: string | null): string {
    if (!deletedAt || retentionDays <= 0) return "";
    const due = new Date(new Date(deletedAt).getTime() + retentionDays * 86_400_000);
    return formatDate(due.toISOString(), settings);
  }

  if (total === 0 && !query) {
    return (
      <EmptyState
        icon={<Trash2 />}
        title="Trash is empty"
        body="Deleted documents will appear here."
        action={{ href: "/search", label: "Search documents", icon: <Search /> }}
      />
    );
  }

  const pager = <Pager page={page} limit={pageSize} total={total} onPage={setPage} busy={busy} />;

  return (
    <div className="space-y-3">
    <ListFilter value={draft} onChange={onFilter} label="Filter the Trash" noun="documents" shown={total} total={total} placeholder="Filter by title or space…" />
    {pager}
    {docs.length === 0 ? (
      <SectionEmpty className="px-4 py-6">No trashed documents match your filter.</SectionEmpty>
    ) : (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-xs">
      <Table scroll aria-busy={busy}>
        <thead className={TABLE_HEAD_ROW}>
          <tr>
            <Th>Document</Th>
            <Th fit>Deleted</Th>
            <Th fit align="right">Actions</Th>
          </tr>
        </thead>
        <tbody>
          {docs.map((d) => (
            <tr key={d.id} className={`${TR} ${isBusy(d.id) ? "opacity-50" : ""}`.trim()}>
              <Td>
                <div className="flex flex-wrap items-center gap-2">
                  <TypeBadge type={d.type} />
                  <span className="font-medium text-slate-800">{d.title}</span>
                  {/* Evidence on record (G3): the retention sweep leaves this
                      row alone; only "Delete forever" removes it. */}
                  {d.ack_count > 0 && (
                    <span className={chipClass("neutral", "sm")}>
                      <ShieldCheck className="h-3 w-3" aria-hidden />
                      {d.ack_retired_at ? "Retired policy" : "Policy"} · {d.ack_count} confirmation
                      {d.ack_count === 1 ? "" : "s"} on record
                    </span>
                  )}
                </div>
                <div className="mt-0.5 text-xs text-slate-500">
                  {d.space_icon} {d.space_name}
                  {d.status === "draft" && " · draft"}
                </div>
              </Td>
              <Td fit className="align-top text-slate-500">
                <div title={formatDateTime(d.deleted_at, settings)}>
                  {d.deleted_at ? formatDate(d.deleted_at, settings) : "—"}
                </div>
                {retentionDays > 0 && d.deleted_at && (
                  <div className="text-xs text-slate-500">
                    {d.ack_count > 0 ? "kept until deleted forever" : `purges ${purgeOn(d.deleted_at)}`}
                  </div>
                )}
              </Td>
              <Td fit>
                <div className="flex justify-end gap-1.5 text-xs">
                  <button
                    onClick={() => restore(d)}
                    disabled={isBusy(d.id)}
                    className={buttonClass("secondary", "sm")}
                  >
                    Restore
                  </button>
                  {isAdmin && (
                    <button
                      onClick={() => purge(d)}
                      disabled={isBusy(d.id)}
                      className={buttonClass("danger", "sm")}
                    >
                      Delete forever
                    </button>
                  )}
                </div>
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
    )}
    {total > pageSize && pager}
    </div>
  );
}
