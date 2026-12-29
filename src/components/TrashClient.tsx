"use client";

// The Trash (1.29.5): look before you restore. A row's title opens a preview,
// each row says who deleted it and when, and checked rows are restored or
// permanently deleted together. The checkboxes keep across pages, and "Select
// all" takes everything the filter matches; more than one request can hold
// goes in turns. Rights are the server's (lib/trash): a row carries what this
// person may do with it.

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, ShieldCheck, Trash2, Undo2 } from "lucide-react";
import { BulkBar, BulkButton } from "@/components/BulkBar";
import { Button } from "@/components/Button";
import { chipClass } from "@/components/Chip";
import { confirmDialog } from "@/components/Dialog";
import { Table, Th, Td, TABLE_HEAD_ROW, TR } from "@/components/Table";
import { toast } from "@/components/Toasts";
import { useAction } from "@/lib/use-action";
import { text, useListParam, whole } from "@/lib/use-list-state";
import { formatDate, formatDateTime } from "@/lib/format";
import type { AppSettings } from "@/lib/settings";
import type { DocType, DocStatus } from "@/lib/types";
import { StatusBadge, TypeBadge } from "./Badges";
import { EmptyState, SectionEmpty } from "./form";
import { ListFilter } from "./ListFilter";
import { pagesChanged } from "./nav/nav-place";
import { Pager } from "./Pager";
import { TrashPreview } from "./TrashPreview";

export interface TrashedDoc {
  id: number;
  title: string;
  type: DocType;
  status: DocStatus;
  space_name: string;
  space_icon: string;
  deleted_at: string | null;
  /** Who moved it to the Trash; "" when that wasn't noted (before 1.29.5). */
  deleted_by: string;
  /** Confirmations on record (G3, 1.12.0): a row with any is never auto-purged and says so. */
  ack_count: number;
  /** Set when the policy was retired before it was trashed. */
  ack_retired_at: string | null;
  can_preview: boolean;
  can_restore: boolean;
}

/** What the bar has to know about a checked row that may be on another page. */
interface Picked {
  restorable: boolean;
  confirmed: boolean;
}

/** Documents in one request (the server's own limit). */
const CHUNK = 200;
const documents = (n: number) => `${n.toLocaleString("en-US")} document${n === 1 ? "" : "s"}`;
const KEPT = "The confirmations on record, and the wording people confirmed, are kept.";

export function TrashClient({
  docs,
  total,
  page,
  pageSize,
  query,
  canPurge,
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
  /** May delete for good (document.purge). */
  canPurge: boolean;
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

  const [picked, setPicked] = useState<Map<number, Picked>>(new Map());
  const clear = () => setPicked(new Map());
  // Another filter is another list: nothing stays checked out of sight.
  useEffect(() => setPicked(new Map()), [query]);
  const [preview, setPreview] = useState<TrashedDoc | null>(null);

  const asPicked = (d: TrashedDoc): Picked => ({ restorable: d.can_restore, confirmed: d.ack_count > 0 });
  const onPage = docs.filter((d) => picked.has(d.id)).length;
  const pageAll = docs.length > 0 && onPage === docs.length;
  const head = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (head.current) head.current.indeterminate = onPage > 0 && !pageAll;
  });
  const change = (rows: TrashedDoc[], on: boolean) =>
    setPicked((m) => {
      const next = new Map(m);
      for (const d of rows) {
        if (on) next.set(d.id, asPicked(d));
        else next.delete(d.id);
      }
      return next;
    });

  async function selectAll() {
    await run(
      "all",
      async () => {
        const res = await fetch(`/api/trash?${new URLSearchParams(query ? { q: query } : {})}`);
        if (!res.ok) return res;
        const data = (await res.json()) as { docs: ({ id: number } & Picked)[] };
        setPicked(new Map(data.docs.map(({ id, restorable, confirmed }) => [id, { restorable, confirmed }])));
      },
      { fallback: "Couldn't select them all.", refresh: false }
    );
  }

  /** In turns of CHUNK, one after the other. Says what happened, a stop half way included. */
  async function runBulk(action: "restore" | "purge", ids: number[]) {
    await run(
      action,
      async () => {
        let done = 0;
        let failed: Response | null = null;
        for (let i = 0; i < ids.length && !failed; i += CHUNK) {
          const res = await fetch("/api/trash", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action, ids: ids.slice(i, i + CHUNK) }),
          }).catch(() => Response.json({ error: "The connection was lost." }, { status: 503 }));
          if (res.ok) done += ((await res.json()) as { done: number }).done;
          else failed = res;
        }
        if (failed && done === 0) return failed;
        const left = ids.length - done;
        const said = action === "restore" ? `Restored ${documents(done)}.` : `Deleted ${documents(done)} permanently.`;
        toast(left ? "error" : "ok", left ? `${said} ${left.toLocaleString("en-US")} stayed in the Trash.` : said);
        clear();
        if (action === "restore") pagesChanged();
      },
      { fallback: action === "restore" ? "Couldn't restore them." : "Couldn't delete them." }
    );
  }

  async function restore(d: TrashedDoc) {
    const ok = await run(d.id, () => fetch(`/api/trash/${d.id}`, { method: "POST" }), {
      fallback: "Couldn't restore that document.",
      ok: `Restored "${d.title}".`,
    });
    if (!ok) return;
    change([d], false);
    setPreview(null);
    pagesChanged();
  }

  async function purge(d: TrashedDoc) {
    if (
      !(await confirmDialog({
        title: `Permanently delete "${d.title}"?`,
        body: `Its versions, comments and files go too.${d.ack_count > 0 ? ` ${KEPT}` : ""} This cannot be undone.`,
        confirmLabel: "Delete permanently",
        danger: true,
      }))
    )
      return;
    const ok = await run(d.id, () => fetch(`/api/trash/${d.id}`, { method: "DELETE" }), {
      fallback: "Couldn't delete that document.",
      ok: `Deleted "${d.title}" permanently.`,
    });
    if (ok) change([d], false);
  }

  async function purgePicked() {
    const ids = [...picked.keys()];
    const confirmed = [...picked.values()].filter((p) => p.confirmed).length;
    const ok = await confirmDialog({
      title: `Permanently delete ${documents(ids.length)}?`,
      body: `Their versions, comments and files go too.${
        confirmed ? ` ${confirmed.toLocaleString("en-US")} of them ${confirmed === 1 ? "has" : "have"} read confirmations. ${KEPT}` : ""
      } This cannot be undone.`,
      confirmLabel: "Delete permanently",
      danger: true,
      typeToConfirm: "DELETE",
    });
    if (ok === true) await runBulk("purge", ids);
  }

  function purgeOn(deletedAt: string): string {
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
  const restorable = [...picked].filter(([, p]) => p.restorable).map(([id]) => id);

  return (
    <div className="space-y-3">
      <ListFilter value={draft} onChange={onFilter} label="Filter the Trash" noun="documents" shown={total} total={total} placeholder="Filter by title or space…" />
      {pager}
      {picked.size > 0 && (
        <BulkBar
          label="Selected documents"
          count={picked.size}
          busy={busy}
          onClear={clear}
          note={
            pageAll && total > docs.length && picked.size < total ? (
              <Button variant="ghost" size="sm" busy={isBusy("all")} disabled={busy} onClick={() => void selectAll()}>
                Select all {total > 2000 ? "2,000 newest" : total.toLocaleString("en-US")}
              </Button>
            ) : undefined
          }
        >
          <BulkButton
            icon={<Undo2 />}
            busy={isBusy("restore")}
            disabled={busy}
            over={restorable.length === 0 ? "You can't restore documents to these spaces." : undefined}
            onClick={() => void runBulk("restore", restorable)}
          >
            {restorable.length > 0 && restorable.length < picked.size ? `Restore ${restorable.length.toLocaleString("en-US")}` : "Restore"}
          </BulkButton>
          {canPurge && (
            <BulkButton danger busy={isBusy("purge")} disabled={busy} onClick={() => void purgePicked()}>
              Delete permanently…
            </BulkButton>
          )}
        </BulkBar>
      )}
      {docs.length === 0 ? (
        <SectionEmpty className="px-4 py-6">No trashed documents match your filter.</SectionEmpty>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-xs">
          <Table scroll aria-busy={busy}>
            <thead className={TABLE_HEAD_ROW}>
              <tr>
                <Th fit>
                  <input
                    ref={head}
                    type="checkbox"
                    aria-label={pageAll ? "Clear this page" : "Select all documents on this page"}
                    checked={pageAll}
                    onChange={() => change(docs, !pageAll)}
                  />
                </Th>
                <Th>Document</Th>
                <Th fit>Deleted</Th>
                <Th fit align="right">
                  Actions
                </Th>
              </tr>
            </thead>
            <tbody>
              {docs.map((d) => (
                <tr key={d.id} className={`${TR} ${isBusy(d.id) ? "opacity-50" : ""} ${picked.has(d.id) ? "bg-compass-50/60" : ""}`.trim()}>
                  <Td fit className="align-top">
                    <input type="checkbox" aria-label={`Select ${d.title}`} checked={picked.has(d.id)} onChange={(e) => change([d], e.target.checked)} />
                  </Td>
                  <Td>
                    <div className="flex flex-wrap items-center gap-2">
                      <TypeBadge type={d.type} />
                      {d.can_preview ? (
                        <button
                          type="button"
                          aria-haspopup="dialog"
                          onClick={() => setPreview(d)}
                          className="text-left font-medium text-slate-800 hover:text-compass-700 hover:underline"
                        >
                          {d.title}
                        </button>
                      ) : (
                        <span className="font-medium text-slate-800">{d.title}</span>
                      )}
                      {d.status === "draft" && <StatusBadge status="draft" />}
                      {/* Evidence on record (G3): the retention sweep leaves this
                          row alone; only "Delete permanently" removes it. */}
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
                    </div>
                  </Td>
                  <Td fit className="align-top text-slate-500">
                    <div>{d.deleted_at ? formatDateTime(d.deleted_at, settings) : "—"}</div>
                    {d.deleted_by && <div className="text-xs">by {d.deleted_by}</div>}
                    {retentionDays > 0 && d.deleted_at && (
                      <div className="text-xs">{d.ack_count > 0 ? "kept until deleted permanently" : `removed permanently on ${purgeOn(d.deleted_at)}`}</div>
                    )}
                  </Td>
                  <Td fit>
                    <div className="flex justify-end gap-1.5">
                      {d.can_restore && (
                        <Button variant="secondary" size="sm" onClick={() => void restore(d)} disabled={busy}>
                          Restore
                        </Button>
                      )}
                      {canPurge && (
                        <Button variant="danger" size="sm" onClick={() => void purge(d)} disabled={busy}>
                          Delete permanently
                        </Button>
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
      {preview && <TrashPreview doc={preview} busy={busy} onRestore={preview.can_restore ? () => void restore(preview) : undefined} onClose={() => setPreview(null)} />}
    </div>
  );
}
