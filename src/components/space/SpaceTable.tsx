"use client";

// A space as a sortable table, where documents are changed together: the
// checked rows get a bar with the actions, and each change but a publish has
// an Undo. What a filter or a sort hides is never changed: the bar acts on
// the checked rows that are on screen.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { AlarmClock, CalendarClock, FileType, FolderInput, Shapes, Tag, Tags, Trash2 } from "lucide-react";
import { StatusBadge, TypeBadge } from "@/components/Badges";
import { BulkBar, BulkButton } from "@/components/BulkBar";
import { chooseSpace } from "@/components/doc/use-move-document";
import { promptDialog } from "@/components/Dialog";
import { HandbookOnlyChip } from "@/components/handbooks/HandbookOnlyChip";
import { pagesChanged } from "@/components/nav/nav-place";
import { RelativeTime } from "@/components/RelativeTime";
import { INTERVAL_LABEL } from "@/components/ReviewSchedule";
import { Table, TABLE_HEAD_ROW, Td, Th, TR } from "@/components/Table";
import { toast } from "@/components/Toasts";
import { toastUndo } from "@/components/toast-undo";
import { undoDocuments } from "@/components/undo-documents";
import { reviewOverdue, TYPES } from "@/lib/space-filter";
import type { SortKey, SpaceDoc } from "@/lib/space-list-shared";
import { TYPE_LABEL } from "@/lib/ui";
import type { ListSort } from "@/lib/use-list-state";
import { HandbookOnlyContext } from "./doc-row";

/** The server's limit for one request. */
const CAP = 200;
const documents = (n: number) => `${n} document${n === 1 ? "" : "s"}`;

export function SpaceTable({
  docs,
  inOrder = false,
  sort,
  onSort,
  categories,
  bulk = false,
  canPublish = false,
  spaceId,
  moveTargets = [],
}: {
  docs: SpaceDoc[];
  /** `docs` are sorted already: the first pages of a longer list, in the order the server gave them. */
  inOrder?: boolean;
  sort: ListSort<SortKey>;
  onSort: (sort: ListSort<SortKey>) => void;
  categories: { id: number; name: string }[];
  bulk?: boolean;
  canPublish?: boolean;
  spaceId?: number;
  moveTargets?: { id: number; name: string }[];
}) {
  const router = useRouter();
  const handbookOnly = useContext(HandbookOnlyContext);

  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const toggleOne = (id: number) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const chosen = docs.filter((d) => selected.has(d.id)).map((d) => d.id);

  async function runBulk(payload: Record<string, unknown>) {
    setBusy(true);
    setNotice("");
    try {
      const res = await fetch("/api/documents/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: chosen, ...payload }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice(data?.error || "Couldn't change these documents.");
      } else {
        const skipped: { title: string; reason: string }[] = data.skipped ?? [];
        const text =
          (payload.action === "trash" ? `Moved ${documents(data.updated)} to the Trash.` : `Updated ${documents(data.updated)}.`) +
          (skipped.length
            ? ` Skipped ${skipped.length}: ${skipped
                .slice(0, 3)
                .map((s) => `${s.title} (${s.reason})`)
                .join(", ")}${skipped.length > 3 ? ", …" : ""}`
            : "");
        // No token after a publish: its notices have gone out.
        const token: string | undefined = data.undo;
        if (token) toastUndo(text, () => undoDocuments(token));
        else if (data.updated > 0) toast("ok", text);
        else setNotice(text);
        setSelected(new Set());
        router.refresh();
        pagesChanged();
      }
    } catch {
      setNotice("Couldn't change these documents.");
    }
    setBusy(false);
  }

  const catName = useMemo(() => {
    const m = new Map<number, string>(categories.map((c) => [c.id, c.name]));
    return (d: SpaceDoc) => (d.category_id !== null && m.get(d.category_id)) || "General";
  }, [categories]);

  const sorted = useMemo(() => {
    if (inOrder) return docs;
    const copy = [...docs];
    copy.sort((a, b) => {
      const va = sort.key === "updated_at" ? a.updated_at : String(a[sort.key] ?? "");
      const vb = sort.key === "updated_at" ? b.updated_at : String(b[sort.key] ?? "");
      return va < vb ? -sort.dir : va > vb ? sort.dir : 0;
    });
    return copy;
  }, [docs, sort, inOrder]);

  // The kit's <Th sort> wants "asc" | "desc"; the component keeps its 1 | -1.
  const thSort = (key: SortKey) => ({
    key,
    by: sort.key,
    dir: sort.dir === 1 ? ("asc" as const) : ("desc" as const),
    onSort: () => onSort(sort.key === key ? { key, dir: sort.dir === 1 ? -1 : 1 } : { key, dir: key === "updated_at" ? -1 : 1 }),
  });

  const allSelected = chosen.length > 0 && chosen.length === sorted.length;
  const head = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (head.current) head.current.indeterminate = chosen.length > 0 && !allSelected;
  });

  return (
    <div>
      {bulk && chosen.length > 0 && (
        <SpaceBulkBar
          count={chosen.length}
          busy={busy}
          canPublish={canPublish}
          targets={moveTargets.filter((t) => t.id !== spaceId)}
          categories={categories}
          onRun={(p) => void runBulk(p)}
          onClear={() => setSelected(new Set())}
        />
      )}
      {notice && (
        <div role="alert" className="notice-error mb-2 rounded-lg border px-3 py-2 text-sm">
          {notice}
        </div>
      )}
      <div className="rounded-xl border border-slate-200 bg-surface">
        <Table scroll minWidth="40rem">
          <thead className={TABLE_HEAD_ROW}>
            <tr>
              {bulk && (
                <Th fit>
                  <input
                    ref={head}
                    type="checkbox"
                    aria-label={allSelected ? "Deselect all" : "Select all"}
                    checked={allSelected}
                    onChange={() => setSelected(allSelected ? new Set() : new Set(sorted.map((d) => d.id)))}
                  />
                </Th>
              )}
              <Th sort={thSort("title")}>Title</Th>
              <Th sort={thSort("type")}>Type</Th>
              <Th sort={thSort("status")}>Status</Th>
              <Th>Category</Th>
              <Th fit sort={thSort("author")}>
                Author
              </Th>
              <Th fit sort={thSort("updated_at")}>
                Updated
              </Th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((d) => (
              <tr key={d.id} className={TR}>
                {bulk && (
                  <Td fit>
                    <input type="checkbox" aria-label={`Select ${d.title}`} checked={selected.has(d.id)} onChange={() => toggleOne(d.id)} />
                  </Td>
                )}
                <Td>
                  <Link href={`/doc/${d.id}`} className="font-medium text-slate-700 hover:text-compass-700">
                    {d.title}
                  </Link>
                  {handbookOnly[d.id] && <HandbookOnlyChip handbooks={handbookOnly[d.id]} className="ml-2 align-middle" />}
                  {reviewOverdue(d) && (
                    <span data-tt="Review overdue" className="ml-2 inline-flex align-middle text-amber-500">
                      <AlarmClock className="h-3.5 w-3.5" aria-label="Review overdue" />
                    </span>
                  )}
                </Td>
                <Td>
                  <TypeBadge type={d.type} />
                </Td>
                <Td>{d.status === "draft" ? <StatusBadge status="draft" /> : <span className="text-slate-500">Published</span>}</Td>
                <Td className="text-slate-500">{catName(d)}</Td>
                <Td fit className="text-slate-500">
                  {d.author}
                </Td>
                <Td fit className="text-slate-500">
                  <RelativeTime value={d.updated_at} />
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </div>
    </div>
  );
}

/** The actions for the checked rows. Each that needs a value asks for it in a dialog, so the bar is a row of buttons. */
function SpaceBulkBar({
  count,
  busy,
  canPublish,
  targets,
  categories,
  onRun,
  onClear,
}: {
  count: number;
  busy: boolean;
  /** Publish/Unpublish need publish rights; hidden when the user lacks them. */
  canPublish: boolean;
  targets: { id: number; name: string }[];
  categories: { id: number; name: string }[];
  onRun: (payload: Record<string, unknown>) => void;
  onClear: () => void;
}) {
  const what = documents(count);
  const over = count > CAP ? `Up to ${CAP} documents at a time.` : undefined;
  const same = { disabled: busy, over };
  const choose = (title: string, label: string, options: { value: string; label: string }[], body?: string) =>
    promptDialog({ title, body, label, options, validate: (v) => (v ? undefined : "Choose one."), confirmLabel: "Change" });

  async function move() {
    const to = await chooseSpace({
      title: `Move ${what} to another space`,
      body: "People who can open that space will be able to read them there. Links to them keep working.",
      confirmLabel: "Move",
      spaces: targets,
    });
    if (to) onRun({ action: "move", space_id: to.id });
  }
  async function category() {
    const v = await choose(`Change the category of ${what}`, "Category", [...categories.map((c) => ({ value: String(c.id), label: c.name })), { value: "none", label: "General" }]);
    if (v) onRun({ action: "category", category_id: v === "none" ? null : Number(v) });
  }
  async function type() {
    const v = await choose(`Change the type of ${what}`, "Type", TYPES.map((t) => ({ value: t, label: TYPE_LABEL[t] })));
    if (v) onRun({ action: "type", type: v });
  }
  async function tag(action: "add_tag" | "remove_tag") {
    const v = await promptDialog({
      title: action === "add_tag" ? `Add a tag to ${what}` : `Remove a tag from ${what}`,
      label: "Tag",
      confirmLabel: action === "add_tag" ? "Add tag" : "Remove tag",
      validate: (t) => (!t.trim() ? "Type a tag." : t.includes(",") ? "One tag, without a comma." : t.trim().length > 40 ? "40 characters at most." : undefined),
    });
    if (v) onRun({ action, tag: v.trim() });
  }
  async function review() {
    const v = await choose(
      `Review schedule for ${what}`,
      "Review",
      [...Object.entries(INTERVAL_LABEL).map(([days, label]) => ({ value: days, label })), { value: "none", label: "No reviews" }],
      "The first review is one full interval from today."
    );
    if (v) onRun({ action: "review", interval_days: v === "none" ? null : Number(v) });
  }
  return (
    <BulkBar label="Selected documents" count={count} busy={busy} onClear={onClear}>
      {canPublish && (
        <>
          <BulkButton {...same} onClick={() => onRun({ action: "status", status: "published" })}>
            Publish
          </BulkButton>
          <BulkButton {...same} onClick={() => onRun({ action: "status", status: "draft" })}>
            Unpublish
          </BulkButton>
        </>
      )}
      {targets.length > 0 && (
        <BulkButton {...same} icon={<FolderInput />} onClick={() => void move()}>
          Move to…
        </BulkButton>
      )}
      {categories.length > 0 && (
        <BulkButton {...same} icon={<Shapes />} onClick={() => void category()}>
          Category…
        </BulkButton>
      )}
      <BulkButton {...same} icon={<FileType />} onClick={() => void type()}>
        Type…
      </BulkButton>
      <BulkButton {...same} icon={<Tag />} onClick={() => void tag("add_tag")}>
        Add tag…
      </BulkButton>
      <BulkButton {...same} icon={<Tags />} onClick={() => void tag("remove_tag")}>
        Remove tag…
      </BulkButton>
      <BulkButton {...same} icon={<CalendarClock />} onClick={() => void review()}>
        Review…
      </BulkButton>
      <BulkButton {...same} danger icon={<Trash2 />} onClick={() => onRun({ action: "trash" })}>
        Move to Trash
      </BulkButton>
    </BulkBar>
  );
}
