"use client";

// The handbook editor's library (1.29.9, "Your documents"; the Add documents
// panel since 1.18.0): the published documents this person may add
// (lib/handbooks handbookCandidates: a space handbook offers only the spaces
// they manage), searched and narrowed by type and space, beside the contents.
//
// Two ways in, for a pointer and for everything else: drag a row into its
// place in the contents (ticked rows go together), or tick and press "Add 2",
// which puts them at the end of the section chosen beside it. "Add here" on a
// section is the same with that section chosen. Nothing is added by a tick
// alone. A document already in the handbook says so and can't be ticked:
// taking it out is the contents' Remove.
//
// From lg it is the left column; below that the same panel opens in a dialog
// (LibraryDialog). What is searched, ticked and chosen lives in the editor
// (useLibrary), so both show the same.

import { useCallback, useEffect, useId, useState, type DragEvent, type Ref } from "react";
import { Check, Plus, Search } from "lucide-react";
import { Button } from "@/components/Button";
import { CARD_CLASS } from "@/components/Card";
import { CardTitle } from "@/components/Heading";
import { TypeBadge } from "@/components/Badges";
import { Modal } from "@/components/Modal";
import { SectionEmpty, Select, TextInput } from "@/components/form";
import { Segmented } from "@/components/Segmented";
import { LoadingRow, busyClass } from "@/components/Spinner";
import type { HandbookCandidate, HandbookCandidateType } from "@/lib/handbooks";
import { searchCandidates } from "./api";
import { FIRST_SECTION_TITLE, ITEMS_MAX, type DraftSection, candidatesEmptyText, hasDoc, itemCount } from "./model";

export interface Library {
  q: string;
  setQ: (q: string) => void;
  type: HandbookCandidateType;
  setType: (t: HandbookCandidateType) => void;
  space: string;
  setSpace: (s: string) => void;
  rows: HandbookCandidate[] | null;
  loading: boolean;
  error: string;
  /** Ticked, in the order they were ticked: the order they go in. */
  picked: HandbookCandidate[];
  tick: (c: HandbookCandidate, on: boolean) => void;
  clear: () => void;
}

export function useLibrary(handbookId: number | null): Library {
  const [q, setQ] = useState("");
  const [type, setType] = useState<HandbookCandidateType>("policy");
  const [space, setSpace] = useState("");
  const [rows, setRows] = useState<HandbookCandidate[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [picked, setPicked] = useState<HandbookCandidate[]>([]);

  // Debounced, and the previous request is abandoned, so a fast typist
  // never sees an older answer land after a newer one.
  useEffect(() => {
    if (handbookId === null) return;
    const ctrl = new AbortController();
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await searchCandidates(handbookId, { q, type, spaceId: space ? Number(space) : null }, ctrl.signal);
        if (res.ok) {
          setRows(res.value);
          setError("");
        } else setError(res.error);
        setLoading(false);
      } catch {
        /* aborted: a newer search owns the panel */
      }
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [handbookId, q, type, space]);

  const tick = useCallback((c: HandbookCandidate, on: boolean) => setPicked((p) => (on ? [...p.filter((x) => x.id !== c.id), c] : p.filter((x) => x.id !== c.id))), []);
  const clear = useCallback(() => setPicked([]), []);
  return { q, setQ, type, setType, space, setSpace, rows, loading, error, picked, tick, clear };
}

interface PanelProps {
  library: Library;
  sections: DraftSection[];
  /** The spaces the filter offers. */
  spaces: { id: number; name: string; icon: string }[];
  /** A space handbook draws only on the spaces its owner manages. */
  spaceHandbook: boolean;
  disabled: boolean;
  /** The section the ticked ones go to; "" is the last one. */
  target: string;
  onTarget: (key: string) => void;
  onAdd: () => void;
  /** Dragging out of the list: null once it ends. Absent in the dialog, which covers the contents. */
  onDrag?: (items: HandbookCandidate[] | null) => void;
  searchRef?: Ref<HTMLInputElement>;
  titleId?: string;
}

function PanelBody({ library: lib, sections, spaces, spaceHandbook, disabled, target, onTarget, onAdd, onDrag, searchRef, titleId }: PanelProps) {
  const countId = useId();
  const total = itemCount(sections);
  // Ticked and meanwhile dragged in: no longer waiting.
  const waiting = lib.picked.filter((c) => !hasDoc(sections, c.id));
  const full = total + waiting.length >= ITEMS_MAX;
  const last = sections[sections.length - 1];

  return (
    <>
      <div className="px-4 pt-4 pb-3">
        <CardTitle id={titleId}>Your documents</CardTitle>
        <p className="mt-0.5 text-xs text-slate-500">
          {spaceHandbook ? "From the spaces you manage." : "From every space you can see."} Only published documents.
        </p>
        <div className="relative mt-3">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <TextInput
            ref={searchRef}
            type="search"
            value={lib.q}
            onChange={(e) => lib.setQ(e.target.value)}
            placeholder="Search documents…"
            aria-label="Search documents"
            aria-describedby={countId}
            className="pl-9"
          />
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <Segmented<HandbookCandidateType>
            size="sm"
            label="Document type"
            value={lib.type}
            onChange={lib.setType}
            options={[
              { value: "policy", label: "Policies" },
              { value: "sop", label: "SOPs" },
              { value: "all", label: "All types" },
            ]}
          />
          {spaces.length > 1 && (
            <Select dense aria-label="Space" value={lib.space} onChange={(e) => lib.setSpace(e.target.value)} className="w-auto max-w-full text-xs">
              <option value="">All spaces</option>
              {spaces.map((s) => (
                <option key={s.id} value={String(s.id)}>
                  {s.icon ? `${s.icon} ${s.name}` : s.name}
                </option>
              ))}
            </Select>
          )}
        </div>
      </div>

      <div className={`min-h-0 flex-1 overflow-y-auto border-t border-slate-100 ${busyClass(lib.loading && lib.rows !== null)}`} aria-busy={lib.loading}>
        {lib.rows === null ? (
          lib.error ? (
            <p role="alert" className="px-4 py-6 text-sm text-red-600">
              {lib.error}
            </p>
          ) : (
            <LoadingRow>Searching…</LoadingRow>
          )
        ) : lib.rows.length === 0 ? (
          <SectionEmpty className="px-4 py-6">{candidatesEmptyText(lib.type, lib.q.trim() !== "")}</SectionEmpty>
        ) : (
          <ul aria-label="Search results">
            {lib.rows.map((c) => (
              <LibraryRow
                key={c.id}
                c={c}
                inside={hasDoc(sections, c.id)}
                ticked={waiting.some((x) => x.id === c.id)}
                disabled={disabled}
                full={full}
                onTick={(on) => lib.tick(c, on)}
                drag={
                  onDrag && !disabled
                    ? {
                        start: (e) => {
                          const group = waiting.some((x) => x.id === c.id) ? waiting : [c];
                          e.dataTransfer.effectAllowed = "copy";
                          e.dataTransfer.setData("text/plain", group.map((x) => x.title).join("\n"));
                          onDrag(group);
                        },
                        end: () => onDrag(null),
                      }
                    : undefined
                }
              />
            ))}
          </ul>
        )}
        {lib.error && lib.rows !== null && (
          <p role="alert" className="px-4 py-2 text-xs text-red-600">
            {lib.error}
          </p>
        )}
      </div>

      <div className="space-y-2 border-t border-slate-100 px-4 py-3">
        <p id={countId} className="text-xs text-slate-500" aria-live="polite">
          {full ? `A handbook holds up to ${ITEMS_MAX} documents.` : waiting.length ? `${waiting.length} ticked` : onDrag ? "Drag a document into its place, or tick it." : "Tick what to add."}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {sections.length > 1 && (
            <Select dense aria-label="Add to section" value={target || last?.key} disabled={disabled} onChange={(e) => onTarget(e.target.value)} className="min-w-0 flex-1 text-xs">
              {sections.map((s, i) => (
                <option key={s.key} value={s.key}>
                  {i + 1} · {s.title}
                </option>
              ))}
            </Select>
          )}
          <Button size="sm" icon={<Plus />} disabled={disabled || waiting.length === 0} onClick={onAdd} className={sections.length > 1 ? "" : "w-full"}>
            {waiting.length ? `Add ${waiting.length}` : "Add"}
            <span className="sr-only"> to {(sections.find((s) => s.key === target) ?? last)?.title ?? FIRST_SECTION_TITLE}</span>
          </Button>
        </div>
      </div>
    </>
  );
}

function LibraryRow({
  c,
  inside,
  ticked,
  disabled,
  full,
  onTick,
  drag,
}: {
  c: HandbookCandidate;
  inside: boolean;
  ticked: boolean;
  disabled: boolean;
  full: boolean;
  onTick: (on: boolean) => void;
  drag?: { start: (e: DragEvent<HTMLElement>) => void; end: () => void };
}) {
  const off = disabled || inside || (full && !ticked);
  return (
    <li
      className="border-b border-slate-100 last:border-b-0"
      draggable={Boolean(drag) && !inside && (!full || ticked)}
      onDragStart={drag?.start}
      onDragEnd={drag?.end}
    >
      <label className={`flex items-center gap-3 px-4 py-2.5 ${off ? "cursor-not-allowed" : drag ? "cursor-grab hover:bg-slate-50 active:cursor-grabbing" : "cursor-pointer hover:bg-slate-50"}`}>
        {inside ? (
          <Check className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
        ) : (
          <input type="checkbox" className="h-4 w-4 shrink-0" checked={ticked} disabled={off} onChange={(e) => onTick(e.target.checked)} />
        )}
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-sm font-medium ${inside ? "text-slate-500" : "text-slate-800"}`}>{c.title}</span>
          <span className="block truncate text-xs text-slate-500">
            {inside ? (
              "In the handbook"
            ) : (
              <>
                {c.space_icon && <span aria-hidden>{c.space_icon} </span>}
                {c.space_name}
              </>
            )}
          </span>
        </span>
        <TypeBadge type={c.type} />
      </label>
    </li>
  );
}

/** The left column, from lg: it stays beside the contents and scrolls by itself. */
export function LibraryPanel({ className = "", ...props }: PanelProps & { className?: string }) {
  return (
    <aside aria-label="Your documents" className={`${CARD_CLASS} overflow-hidden lg:sticky lg:top-6 lg:max-h-[calc(var(--pane-h,100vh)-3rem)] lg:flex-col ${className}`}>
      <PanelBody {...props} />
    </aside>
  );
}

/** The same panel on a tablet or a phone, over the page. */
export function LibraryDialog({ open, onClose, ...props }: Omit<PanelProps, "onDrag"> & { open: boolean; onClose: () => void }) {
  const titleId = useId();
  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      className="flex h-[calc(100dvh-2rem)] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-modal"
    >
      <PanelBody {...props} titleId={titleId} />
      <div className="border-t border-slate-100 px-4 py-2.5">
        <Button variant="secondary" size="sm" onClick={onClose} className="w-full">
          Close
        </Button>
      </div>
    </Modal>
  );
}
