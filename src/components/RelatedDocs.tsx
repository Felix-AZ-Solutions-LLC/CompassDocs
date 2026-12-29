"use client";

import { useEffect, useRef, useState } from "react";
import { buttonClass } from "@/components/Button";
import { controlClass, SectionEmpty, SELECT_EXTRA } from "@/components/form";
import Link from "next/link";
import { ChevronDown, ChevronRight, Link2, Plus, X } from "lucide-react";
import { usePanelCollapse } from "@/lib/use-panel-collapse";
import { useAction } from "@/lib/use-action";
import { toastUndo } from "@/components/toast-undo";

// Related documents section of the doc side panel. Groups links by their
// direction-aware label ("Procedures", "Procedure for", "Supersedes", …).
// Editors add links with a kind picker + async document search; removing is
// one click. Everything round-trips through /api/documents/[id]/relations.

interface RelatedDoc {
  relation_id: number;
  kind: string;
  label: string;
  direction: "out" | "in";
  id: number;
  title: string;
  type: string;
  status: string;
  space_name: string;
  space_icon: string;
}

interface SearchHit {
  id: number;
  title: string;
  space_name: string;
  space_icon: string;
}

// Mirrors RELATION_KINDS in lib/relations.ts (client copy — labels only).
const KIND_OPTIONS: { value: string; label: string }[] = [
  { value: "related", label: "is related to" },
  { value: "procedure_for:out", label: "is a procedure for" },
  { value: "procedure_for:in", label: "has procedure" },
  { value: "supersedes:out", label: "supersedes" },
  { value: "supersedes:in", label: "is superseded by" },
];

export function RelatedDocs({
  docId,
  initial,
  canEdit,
}: {
  docId: number;
  initial: RelatedDoc[];
  canEdit: boolean;
}) {
  const [relations, setRelations] = useState<RelatedDoc[]>(initial);
  const [open, toggleOpen] = usePanelCollapse("related", initial.length > 0);
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState(KIND_OPTIONS[0].value);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [error, setError] = useState("");
  const searchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const { run, isBusy } = useAction();

  // Async doc search for the picker.
  useEffect(() => {
    if (!adding) return;
    if (searchTimer.current) clearTimeout(searchTimer.current);
    if (!query.trim()) {
      setHits([]);
      return;
    }
    searchTimer.current = setTimeout(async () => {
      const res = await fetch(`/api/search?q=${encodeURIComponent(query)}&limit=8`);
      if (res.ok) {
        const data = await res.json();
        setHits(
          (data.hits ?? [])
            .filter((h: any) => h.id !== docId)
            .map((h: any) => ({ id: h.id, title: h.title, space_name: h.space_name, space_icon: h.space_icon }))
        );
      }
    }, 250);
    return () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    };
  }, [query, adding, docId]);

  async function link(target: SearchHit) {
    setError("");
    const [k, dir] = kind.includes(":") ? kind.split(":") : [kind, "out"];
    const res = await fetch(`/api/documents/${docId}/relations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ target_id: target.id, kind: k, direction: dir }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error || "Could not link.");
      return;
    }
    setRelations(data.relations);
    setQuery("");
    setHits([]);
    setAdding(false);
  }

  async function unlink(d: RelatedDoc) {
    const rid = d.relation_id;
    // The server answers with the remaining relations; the list is local
    // state, so it is updated from that rather than a route refresh.
    let next = null as RelatedDoc[] | null;
    const ok = await run(
      rid,
      async () => {
        const res = await fetch(`/api/documents/${docId}/relations?rid=${rid}`, { method: "DELETE" });
        if (res.ok) next = (await res.json().catch(() => ({}))).relations ?? null;
        return res;
      },
      { fallback: "Couldn't remove the link.", refresh: false }
    );
    if (ok && next) setRelations(next);
    if (!ok) return;
    toastUndo(
      `Link to “${d.title}” removed.`,
      async () => {
        const res = await fetch(`/api/documents/${docId}/relations`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ target_id: d.id, kind: d.kind, direction: d.direction }),
        });
        if (res.ok) setRelations((await res.clone().json()).relations);
        return res;
      },
      { done: "Linked again.", fallback: "Couldn't link it again.", refresh: false }
    );
  }

  // Group by label, preserving first-seen order.
  const groups: { label: string; docs: RelatedDoc[] }[] = [];
  for (const r of relations) {
    const g = groups.find((x) => x.label === r.label);
    if (g) g.docs.push(r);
    else groups.push({ label: r.label, docs: [r] });
  }

  if (relations.length === 0 && !canEdit) return null;

  return (
    <section>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2>
          <button
            onClick={toggleOpen}
            aria-expanded={open}
            className="flex items-center gap-1.5 text-left text-xs font-semibold uppercase tracking-wider text-slate-500 hover:text-slate-700"
          >
            {open ? (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" aria-hidden />
            )}
            <Link2 className="h-3.5 w-3.5" aria-hidden /> Related documents
            {relations.length > 0 && ` (${relations.length})`}
          </button>
        </h2>
        {canEdit && !adding && (
          <button
            onClick={() => {
              setAdding(true);
              if (!open) toggleOpen();
            }}
            data-tt="Link another document" aria-label="Link another document"
            className={buttonClass("secondary", "sm")}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden /> Add link
          </button>
        )}
      </div>

      {!open ? null : (
        <>
      {groups.map((g) => (
        <div key={g.label} className="mb-3">
          <div className="mb-1 text-xs font-medium text-slate-500">{g.label}</div>
          <ul className="space-y-1">
            {g.docs.map((d) => (
              <li key={d.relation_id} className="group flex items-start gap-1.5">
                <Link
                  href={`/doc/${d.id}`}
                  className="min-w-0 flex-1 rounded-md px-2 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 hover:text-compass-700"
                >
                  <span className="block truncate">{d.title}</span>
                  <span className="block truncate text-xs font-normal text-slate-500">
                    {d.space_icon} {d.space_name}
                    {d.status === "draft" ? " · draft" : ""}
                  </span>
                </Link>
                {/* Only hidden where hover exists, and revealed on focus — see StatusBoard. */}
                {canEdit && (
                  <button
                    onClick={() => unlink(d)}
                    disabled={isBusy(d.relation_id)}
                    data-tt="Remove link"
                    aria-label={`Remove link to ${d.title}`}
                    className="mt-1.5 rounded-sm p-1 text-slate-300 transition hover-danger focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:opacity-0"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}

      {relations.length === 0 && (
        <SectionEmpty className="mb-2">No linked documents yet.</SectionEmpty>
      )}

      {canEdit && adding && (
        <div className="rounded-lg border border-slate-200 p-2">
          <div className="mb-1.5 flex items-center gap-1 text-xs text-slate-500">
            <span>This document</span>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value)}
              aria-label="Relationship type"
              className={`${controlClass(false, "w-auto rounded-md px-1.5 py-1 text-xs")} ${SELECT_EXTRA}`}
            >
              {KIND_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search documents…"
            autoFocus
            className={controlClass(false, "rounded-md px-2", true)}
          />
          {hits.length > 0 && (
            <ul className="mt-1 max-h-48 overflow-y-auto">
              {hits.map((h) => (
                <li key={h.id}>
                  <button
                    onClick={() => link(h)}
                    className="w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-compass-50"
                  >
                    <span className="block truncate font-medium text-slate-700">{h.title}</span>
                    <span className="block truncate text-xs text-slate-500">
                      {h.space_icon} {h.space_name}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
          <button
            onClick={() => {
              setAdding(false);
              setQuery("");
              setError("");
            }}
            className="mt-1.5 text-xs font-medium text-slate-500 hover:text-slate-600"
          >
            Cancel
          </button>
        </div>
      )}
        </>
      )}
    </section>
  );
}
