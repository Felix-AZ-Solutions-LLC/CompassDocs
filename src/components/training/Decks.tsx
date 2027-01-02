"use client";

// Training › Decks: the list first, a deck opened in place, and New deck
// behind its button (1.29.10).

import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, CircleAlert, Layers, Plus, Search, X } from "lucide-react";
import { Button } from "@/components/Button";
import { chipClass } from "@/components/Chip";
import { EntityPicker } from "@/components/EntityPicker";
import { EmptyState, Field, FormError, SectionEmpty, Select, TextInput, Toggle } from "@/components/form";
import { Modal } from "@/components/Modal";
import { LoadingRow } from "@/components/Spinner";
import { matching, oneOf, openRow, text, useListParam } from "@/lib/use-list-state";
import { DeckCard } from "./DeckCard";
import { onNotice, useTrainingAdmin, type Deck } from "./shared";


const DECK_SORTS = ["created", "title", "progress", "overdue"] as const;
type DeckSort = (typeof DECK_SORTS)[number];

export function TrainingDecks() {
  const { decks, archivedCount, candidates, userOpts, groupOpts, failed, reload } = useTrainingAdmin();
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useListParam("q", text());
  const [pickedTag, setTagFilter] = useListParam("tag", matching(/\S/));
  const [sort, setSort] = useListParam("sort", oneOf(DECK_SORTS, "created"));
  const [openDeck, setOpenDeck] = useListParam("deck", openRow(), { clears: ["show", "person"] });
  // The Overdue tile's list: only decks somebody is late on.
  const [only, setOnly] = useListParam("only", oneOf(["all", "overdue"], "all"));

  const tags = useMemo(
    () => [...new Set((decks ?? []).map((d) => d.tag).filter(Boolean))].sort(),
    [decks]
  );
  // A tag from an old link that no deck has any more filters nothing.
  const tagFilter = tags.includes(pickedTag) ? pickedTag : "";
  const visible = useMemo(() => {
    let list = decks ?? [];
    const needle = query.trim().toLowerCase();
    if (needle) list = list.filter((d) => `${d.title} ${d.space_name} ${d.tag}`.toLowerCase().includes(needle));
    if (tagFilter) list = list.filter((d) => d.tag === tagFilter);
    if (only === "overdue") list = list.filter((d) => d.overdue > 0);
    const prog = (d: Deck) => (d.assigned ? (d.completed + d.waived) / d.assigned : 1);
    if (sort === "title") list = [...list].sort((a, b) => a.title.localeCompare(b.title));
    else if (sort === "progress") list = [...list].sort((a, b) => prog(a) - prog(b));
    else if (sort === "overdue") list = [...list].sort((a, b) => b.overdue - a.overdue);
    return list;
  }, [decks, query, tagFilter, sort, only]);

  const listed = decks ?? [];

  return (
    <div className="space-y-5">
      {/* Deck table */}
      {!decks ? (
        failed ? (
          <EmptyState icon={<CircleAlert />} title="Couldn't load the decks" action={{ onClick: () => void reload(), label: "Try again" }} />
        ) : (
          <LoadingRow className="py-10" />
        )
      ) : listed.length === 0 ? (
        <EmptyState
          icon={<Layers />}
          title="No training decks yet"
          body="Turn a published document into a deck, then assign it to people."
          action={{ onClick: () => setCreating(true), label: "New deck", icon: <Plus /> }}
        />
      ) : (
        <section className="rounded-xl border border-slate-200 bg-surface shadow-xs">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3">
            <div className="relative min-w-56 flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-slate-400" />
              <TextInput
                dense
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter decks…"
                aria-label="Filter decks"
                className="pl-8 pr-3"
              />
            </div>
            <button
              onClick={() => setOnly(only === "overdue" ? "all" : "overdue")}
              aria-pressed={only === "overdue"}
              className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                only === "overdue" ? "bg-compass-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              With overdue
            </button>
            {tags.map((t) => (
              <button
                key={t}
                onClick={() => setTagFilter(tagFilter === t ? "" : t)}
                aria-pressed={tagFilter === t}
                className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                  tagFilter === t ? "bg-compass-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {t}
              </button>
            ))}
            <Select
              dense
              value={sort}
              onChange={(e) => setSort(e.target.value as DeckSort)}
              aria-label="Sort decks"
              className="ml-auto w-auto px-2"
            >
              <option value="created">Newest first</option>
              <option value="title">Title A–Z</option>
              <option value="progress">Lowest completion</option>
              <option value="overdue">Most overdue</option>
            </Select>
            <Button icon={<Plus />} onClick={() => setCreating(true)}>
              New deck
            </Button>
          </div>
          <ul className="divide-y divide-slate-100">
            {visible.map((d) => {
              const done = d.completed + d.waived;
              const p = d.assigned ? Math.round((done / d.assigned) * 100) : 0;
              const open = openDeck === d.id;
              return (
                <li key={d.id}>
                  <button
                    onClick={() => setOpenDeck(open ? null : d.id)}
                    aria-expanded={open}
                    className="flex w-full flex-wrap items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-slate-50/60"
                  >
                    {open ? (
                      <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                    ) : (
                      <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                    )}
                    {/* On a phone the name has the first line to itself, the numbers the second. */}
                    <span className="min-w-0 flex-1 truncate font-medium text-slate-800 max-sm:basis-[calc(100%-2rem)]">
                      {d.title}
                      {d.active === 0 && (
                        <span className={chipClass("neutral", "sm", "ml-2")}>
                          inactive
                        </span>
                      )}
                    </span>
                    {d.tag && (
                      <span className={chipClass("accent", "sm")}>
                        {d.tag}
                      </span>
                    )}
                    <span className="hidden w-28 sm:block">
                      <span className="block h-1.5 overflow-hidden rounded-full bg-slate-100">
                        <span className="block h-full rounded-full bg-compass-500" style={{ width: `${p}%` }} />
                      </span>
                    </span>
                    <span className="shrink-0 text-xs text-slate-500 max-sm:pl-7 sm:w-28 sm:text-right">
                      {done}/{d.assigned} done
                    </span>
                    <span className={`shrink-0 text-right text-xs font-medium max-sm:ml-auto sm:w-20 ${d.overdue ? "text-red-600" : "text-slate-500"}`}>
                      {d.overdue ? `${d.overdue} overdue` : "—"}
                    </span>
                  </button>
                  {open && (
                    <div className="border-t border-slate-100 bg-slate-50/40 px-4 py-4">
                      <DeckCard
                        deck={d}
                        userOpts={userOpts}
                        groupOpts={groupOpts}
                        reload={reload}
                      />
                    </div>
                  )}
                </li>
              );
            })}
            {visible.length === 0 && (
              <li>
                <SectionEmpty className="px-4 py-6 text-center">No decks match.</SectionEmpty>
              </li>
            )}
          </ul>
        </section>
      )}

      {archivedCount > 0 && (
        <p className="text-right text-sm">
          <Link href="/training/archived" className="font-medium text-compass-600 hover:underline">
            Archived decks ({archivedCount}) →
          </Link>
        </p>
      )}

      <NewDeck
        open={creating}
        candidates={candidates}
        onClose={() => setCreating(false)}
        onCreated={async (id) => {
          setCreating(false);
          await reload();
          setQuery("");
          setTagFilter("");
          setOnly("all");
          setOpenDeck(id);
        }}
      />
    </div>
  );
}

/** A published document becomes a deck: which one, how long people have, and whether new members get it. */
function NewDeck({
  open,
  candidates,
  onClose,
  onCreated,
}: {
  open: boolean;
  candidates: { id: number; title: string; space_name: string }[];
  onClose: () => void;
  onCreated: (id: number) => Promise<void>;
}) {
  const titleId = useId();
  const [candidate, setCandidate] = useState<number | null>(null);
  const [dueDays, setDueDays] = useState("14");
  const [autoNew, setAutoNew] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const chosen = candidates.find((c) => c.id === candidate);

  async function create() {
    if (!candidate || busy) return;
    setBusy(true);
    setError("");
    const res = await fetch("/api/training/decks", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ document_id: candidate, due_days: dueDays ? Number(dueDays) : null, assign_new_members: autoNew }),
    }).catch(() => null);
    const data = (await res?.json().catch(() => ({}))) as { error?: string; id?: number } | undefined;
    setBusy(false);
    if (!res?.ok || !data?.id) return setError(data?.error || "Couldn't create the deck.");
    onNotice("Deck created. Assign it when you're ready.");
    setCandidate(null);
    await onCreated(data.id);
  }

  return (
    <Modal open={open} onClose={onClose} labelledBy={titleId} className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-surface p-5 shadow-modal">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <h2 id={titleId} className="text-base font-semibold text-slate-900">
          New training deck
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Slides split on <code>---</code> lines. An optional <code>:::quiz</code> adds graded questions, and a <code>:::compliance</code> block at the end sets the wording people confirm.
        </p>
        <div className="mt-4 space-y-4">
          {chosen ? (
            <span className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-compass-200 bg-compass-50 px-3 py-1.5 text-sm font-medium text-compass-ink-strong">
              <span className="min-w-0 truncate">{chosen.title}</span>
              <span className="text-xs font-normal text-compass-600">{chosen.space_name}</span>
              <button type="button" onClick={() => setCandidate(null)} aria-label="Clear document choice" className="opacity-60 hover:opacity-100">
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          ) : (
            <EntityPicker
              options={candidates.map((c) => ({ id: c.id, label: c.title, sublabel: c.space_name }))}
              onPick={(id) => setCandidate(id)}
              label="Document"
              placeholder="Find a published document…"
              emptyText="No published documents match."
              maxVisible={10}
            />
          )}
          <Field label="Days to finish" size="xs" help="From the day someone is assigned. Empty for no due date.">
            <TextInput type="number" min={1} max={365} value={dueDays} onChange={(e) => setDueDays(e.target.value)} />
          </Field>
          <Toggle label="Assign to new members" help="Everyone who joins gets this deck." checked={autoNew} onChange={setAutoNew} size="full" />
          <FormError>{error}</FormError>
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" icon={<Plus />} busy={busy} disabled={!candidate}>
            Create deck
          </Button>
        </div>
      </form>
    </Modal>
  );
}

