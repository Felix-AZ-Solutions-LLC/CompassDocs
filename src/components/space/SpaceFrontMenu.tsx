"use client";

// The space header's More menu, for whoever looks after its front page
// (1.29.5): pin a document, and choose who to ask. The same two in Ctrl K.

import { useEffect, useId, useState } from "react";
import { Pin, UserRound, X } from "lucide-react";
import { Button, iconButtonClass } from "@/components/Button";
import { PersonAvatar } from "@/components/dashboard/PersonAvatar";
import { EntityPicker } from "@/components/EntityPicker";
import { SectionEmpty, TextInput } from "@/components/form";
import { Modal } from "@/components/Modal";
import { MoreMenu } from "@/components/MoreMenu";
import { usePageCommands } from "@/components/palette/palette-store";
import { Segmented } from "@/components/Segmented";
import { MAX_CONTACTS, MAX_PINS, type AskPerson, type ContactsMode, type SpaceFrontData } from "@/lib/space-front-shared";
import { TYPE_LABEL } from "@/lib/ui";
import type { DocType } from "@/lib/types";
import { useSpaceFront } from "./use-space-front";

const CARD = "w-full max-w-md rounded-xl border border-slate-200 bg-surface p-5 shadow-modal";

export function SpaceFrontMenu({
  spaceId,
  name,
  front,
  docs,
}: {
  spaceId: number;
  name: string;
  front: SpaceFrontData;
  docs: { id: number; title: string; type: DocType; status: string }[];
}) {
  const [open, setOpen] = useState<null | "pin" | "ask">(null);
  const canPin = docs.length > 0;
  usePageCommands(`space-front:${spaceId}`, [
    ...(canPin ? [{ id: "pin-here", label: `Pin a document in ${name}…`, icon: Pin, keywords: "start here front page", run: () => setOpen("pin") }] : []),
    { id: "who-to-ask", label: `Choose who to ask in ${name}…`, icon: UserRound, keywords: "contact owner people front page", run: () => setOpen("ask") },
  ]);
  return (
    <>
      <MoreMenu
        name={name}
        variant="bordered"
        size="md"
        items={[
          canPin && { key: "pin", label: "Pin a document…", icon: <Pin />, onClick: () => setOpen("pin") },
          { key: "ask", label: "Who to ask…", icon: <UserRound />, onClick: () => setOpen("ask") },
        ]}
      />
      {open === "pin" && <PinDialog spaceId={spaceId} front={front} docs={docs} onClose={() => setOpen(null)} />}
      {open === "ask" && <AskDialog spaceId={spaceId} name={name} front={front} onClose={() => setOpen(null)} />}
    </>
  );
}

function PinDialog({ spaceId, front, docs, onClose }: { spaceId: number; front: SpaceFrontData; docs: { id: number; title: string; type: DocType; status: string }[]; onClose: () => void }) {
  const { pin } = useSpaceFront(spaceId);
  const title = useId();
  const pinned = new Set(front.pins);
  const full = front.pins.length >= MAX_PINS;
  return (
    <Modal open onClose={onClose} labelledBy={title} className={CARD}>
      <h2 id={title} className="text-base font-semibold text-slate-900">
        Pin a document
      </h2>
      <p className="mb-3 mt-1 text-sm text-slate-600">
        {full ? `This space has ${MAX_PINS} pinned documents, as many as fit. Unpin one first.` : "Pinned documents are the first thing people see here, under Start here."}
      </p>
      {!full && (
        <EntityPicker
          label="Document"
          placeholder="Search by title…"
          emptyText="No document matches."
          options={docs
            .filter((d) => !pinned.has(d.id))
            .map((d) => ({ id: d.id, label: d.title, sublabel: d.status === "draft" ? `${TYPE_LABEL[d.type]}, draft: readers don't see it` : TYPE_LABEL[d.type] }))}
          onPick={(id) => {
            const d = docs.find((x) => x.id === id);
            onClose();
            if (d) void pin(d.id, d.title);
          }}
        />
      )}
      <div className="mt-5 flex justify-end">
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      </div>
    </Modal>
  );
}

const MODES: { value: ContactsMode; label: string }[] = [
  { value: "auto", label: "Automatic" },
  { value: "chosen", label: "Choose people" },
  { value: "none", label: "Don't show" },
];
const same = (a: AskPerson, b: AskPerson) => a.kind === b.kind && a.id === b.id;

function AskDialog({ spaceId, name, front, onClose }: { spaceId: number; name: string; front: SpaceFrontData; onClose: () => void }) {
  const { setContacts } = useSpaceFront(spaceId);
  const title = useId();
  const [mode, setMode] = useState(front.contacts);
  // Choosing starts from the people it shows now.
  const [people, setPeople] = useState<AskPerson[]>(front.people);
  const [text, setText] = useState("");
  const [found, setFound] = useState<AskPerson[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const words = text.trim();

  useEffect(() => {
    setFound(null);
    setFailed(false);
    if (!words) return;
    const stop = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/spaces/${spaceId}/front?people=${encodeURIComponent(words)}`, { signal: stop.signal });
        if (!res.ok) throw new Error();
        setFound(((await res.json()) as { people: AskPerson[] }).people);
      } catch {
        if (!stop.signal.aborted) setFailed(true);
      }
    }, 250);
    return () => {
      clearTimeout(t);
      stop.abort();
    };
  }, [words, spaceId]);

  const full = people.length >= MAX_CONTACTS;
  const offered = (found ?? []).filter((p) => !people.some((x) => same(x, p)));

  async function save() {
    setBusy(true);
    const refs = (list: AskPerson[]) => list.map(({ kind, id }) => ({ kind, id }));
    const ok = await setContacts(mode, mode === "chosen" ? refs(people) : [], { mode: front.contacts, people: refs(front.people) });
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <Modal open onClose={onClose} labelledBy={title} className={`${CARD} max-h-[85vh] overflow-y-auto`}>
      <h2 id={title} className="text-base font-semibold text-slate-900">
        Who to ask in {name}
      </h2>
      <Segmented label="Who to ask" options={MODES} value={mode} onChange={setMode} size="sm" className="mt-3" />
      {mode === "auto" && (
        <p className="mt-3 text-sm text-slate-600">
          The space&rsquo;s policy owner and the people given a writing role here. Without either, the people who publish here most.
        </p>
      )}
      {mode === "none" && <p className="mt-3 text-sm text-slate-600">The space&rsquo;s page doesn&rsquo;t name anyone.</p>}
      {mode === "chosen" && (
        <div className="mt-3 space-y-3">
          {people.length > 0 && (
            <ul className="rounded-lg border border-slate-200">
              {people.map((p) => (
                <li key={`${p.kind}${p.id}`} className="flex items-center gap-3 border-t border-slate-100 px-3 py-2 first:border-t-0">
                  <PersonAvatar person={p} />
                  <PersonWords p={p} />
                  <button type="button" onClick={() => setPeople((l) => l.filter((x) => !same(x, p)))} aria-label={`Remove ${p.name}`} data-tt="Remove" className={iconButtonClass("quiet", "sm")}>
                    <X aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {full ? (
            <p className="text-sm text-slate-500">{MAX_CONTACTS} people at most.</p>
          ) : (
            <>
              <TextInput value={text} onChange={(e) => setText(e.target.value)} placeholder="Search people…" aria-label="Search people" autoComplete="off" spellCheck={false} />
              {failed && (
                <p role="alert" className="text-sm text-red-600">
                  Couldn&rsquo;t search. Try again.
                </p>
              )}
              {found && offered.length === 0 && <SectionEmpty>Nobody else matches.</SectionEmpty>}
              {offered.length > 0 && (
                <ul aria-label="People found" className="rounded-lg border border-slate-200">
                  {offered.map((p) => (
                    <li key={`${p.kind}${p.id}`} className="border-t border-slate-100 first:border-t-0">
                      <button
                        type="button"
                        onClick={() => {
                          setPeople((l) => [...l, p]);
                          setText("");
                        }}
                        className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-slate-50"
                      >
                        <PersonAvatar person={p} />
                        <PersonWords p={p} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={() => void save()} busy={busy} disabled={mode === "chosen" && people.length === 0}>
          Save
        </Button>
      </div>
    </Modal>
  );
}

function PersonWords({ p }: { p: AskPerson }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate text-sm font-medium text-slate-800">{p.name}</span>
      {p.title && <span className="block truncate text-xs text-slate-500">{p.title}</span>}
    </span>
  );
}
