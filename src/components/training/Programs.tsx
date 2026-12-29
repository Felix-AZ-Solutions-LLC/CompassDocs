"use client";

// Training › Programs: sets of decks that go out together, to people, to
// groups, or to everyone who joins.

import { useEffect, useId, useState } from "react";
import { CircleAlert, Layers, Pencil, Plus, Power, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/Button";
import { chipClass } from "@/components/Chip";
import { confirmDialog } from "@/components/Dialog";
import { EntityPicker, type PickerOption } from "@/components/EntityPicker";
import { EmptyState, Field, FormError, TextInput, Toggle } from "@/components/form";
import { Modal } from "@/components/Modal";
import { MoreMenu } from "@/components/MoreMenu";
import { LoadingRow } from "@/components/Spinner";
import { AssignDialog } from "./AssignDialog";
import { onError, onNotice, useTrainingAdmin, type Program } from "./shared";

export function TrainingPrograms() {
  const { programs, decks, userOpts, groupOpts, failed, reload } = useTrainingAdmin();
  const [creating, setCreating] = useState(false);
  const deckOpts: PickerOption[] = (decks ?? []).map((d) => ({ id: d.id, label: d.title, sublabel: d.space_name }));

  async function create(name: string, deckIds: number[], autoNew: boolean): Promise<string | null> {
    const res = await fetch("/api/training/programs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, deck_ids: deckIds }),
    }).catch(() => null);
    const data = (await res?.json().catch(() => ({}))) as { error?: string; id?: number } | undefined;
    if (!res?.ok) return data?.error || "Couldn't create the program.";
    if (!autoNew && data?.id) {
      await fetch(`/api/training/programs/${data.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ assign_new_members: false }),
      }).catch(() => {});
    }
    onNotice(autoNew ? "Program created. New members get every deck in it." : "Program created.");
    setCreating(false);
    await reload();
    return null;
  }

  if (!decks) {
    if (failed) return <EmptyState icon={<CircleAlert />} title="Couldn't load the programs" action={{ onClick: () => void reload(), label: "Try again" }} />;
    return <LoadingRow className="py-10" />;
  }
  return (
    <>
      {programs.length === 0 ? (
        <EmptyState
          icon={<Layers />}
          title="No programs yet"
          body="A program is a set of decks: assign it to people and groups in one go, or give it to everyone who joins."
          action={{ onClick: () => setCreating(true), label: "New program", icon: <Plus /> }}
        />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-500">A set of decks to assign in one go, or to give everyone who joins.</p>
            <Button icon={<Plus />} onClick={() => setCreating(true)}>
              New program
            </Button>
          </div>
          <div className="space-y-3">
            {programs.map((p) => (
              <ProgramRow key={p.id} program={p} deckOpts={deckOpts} userOpts={userOpts} groupOpts={groupOpts} reload={reload} />
            ))}
          </div>
        </>
      )}
      <ProgramDialog open={creating} onClose={() => setCreating(false)} title="New program" action="Create program" deckOpts={deckOpts} onSave={create} />
    </>
  );
}

/** A program's name and its decks in order; a new one also says whether new members get it. */
function ProgramDialog({
  open,
  onClose,
  title,
  action,
  deckOpts,
  initial,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  action: string;
  deckOpts: PickerOption[];
  initial?: { name: string; deckIds: number[] };
  /** Answers what went wrong, or null. */
  onSave: (name: string, deckIds: number[], autoNew: boolean) => Promise<string | null>;
}) {
  const titleId = useId();
  const [name, setName] = useState("");
  const [deckIds, setDeckIds] = useState<number[]>([]);
  const [autoNew, setAutoNew] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Each time it opens it shows the program as it is.
  useEffect(() => {
    if (!open) return;
    setName(initial?.name ?? "");
    setDeckIds(initial?.deckIds ?? []);
    setAutoNew(true);
    setError("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  return (
    <Modal open={open} onClose={onClose} labelledBy={titleId} className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-surface p-5 shadow-modal">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          setError((await onSave(name.trim(), deckIds, autoNew)) ?? "");
          setBusy(false);
        }}
      >
        <h2 id={titleId} className="text-base font-semibold text-slate-900">
          {title}
        </h2>
        <div className="mt-4 space-y-4">
          <Field label="Name">
            <TextInput value={name} maxLength={200} onChange={(e) => setName(e.target.value)} placeholder="New starter onboarding" />
          </Field>
          <EntityPicker options={deckOpts} value={deckIds} onChange={setDeckIds} label="Decks" placeholder="Add decks in order…" emptyText="No decks yet. Create one under Decks." maxVisible={10} />
          {!initial && <Toggle label="Assign to new members" help="Everyone who joins gets every deck in it." checked={autoNew} onChange={setAutoNew} size="full" />}
          <FormError>{error}</FormError>
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" busy={busy} disabled={!name.trim() || !deckIds.length}>
            {action}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function ProgramRow({
  program,
  deckOpts,
  userOpts,
  groupOpts,
  reload,
}: {
  program: Program;
  deckOpts: PickerOption[];
  userOpts: PickerOption[];
  groupOpts: PickerOption[];
  reload: () => Promise<void>;
}) {
  const [assigning, setAssigning] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const on = program.assign_new_members === 1;

  /** The error in plain words, or null. */
  async function call(method: string, body?: unknown, done?: string): Promise<string | null> {
    setBusy(true);
    const res = await fetch(`/api/training/programs/${program.id}`, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }).catch(() => null);
    const data = (await res?.json().catch(() => ({}))) as { error?: string; assigned?: number; people?: number } | undefined;
    setBusy(false);
    if (!res?.ok) return data?.error || "Something went wrong.";
    if (done) onNotice(done);
    else if (data?.people !== undefined) {
      onNotice(
        data.people === 0
          ? "Everyone you picked already has all of it."
          : `Assigned: ${data.assigned} new ${data.assigned === 1 ? "deck" : "decks"} for ${data.people} ${data.people === 1 ? "person" : "people"}.`
      );
    }
    await reload();
    return null;
  }
  const say = async (p: Promise<string | null>) => {
    const error = await p;
    if (error) onError(error);
    return !error;
  };

  return (
    <section aria-label={program.name} className="rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-800">
            <span className="min-w-0 break-words">{program.name}</span>
            {program.active === 0 && <span className={chipClass("neutral", "sm")}>inactive</span>}
          </h2>
          <ol className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
            {program.decks.map((d, i) => (
              <li key={d.id} className="rounded-full bg-slate-100 px-2 py-0.5">
                {i + 1}. {d.title}
              </li>
            ))}
          </ol>
        </div>
        <div className="flex items-center gap-2">
          <Button icon={<Send />} disabled={busy} onClick={() => setAssigning(true)} aria-label={`Assign ${program.name}`}>
            Assign
          </Button>
          <MoreMenu
            name={program.name}
            variant="bordered"
            size="md"
            width="w-72"
            items={[
              { key: "edit", label: "Edit", description: "Its name, its decks and their order.", icon: <Pencil />, onClick: () => setEditing(true) },
              {
                key: "active",
                label: program.active === 0 ? "Activate" : "Deactivate",
                description: program.active === 0 ? "New members can get it again." : "New members stop getting it. What people already have stays.",
                icon: <Power />,
                onClick: () => void say(call("PATCH", { active: program.active === 0 }, program.active === 0 ? "Program activated." : "Program deactivated.")),
              },
              {
                key: "delete",
                label: "Delete…",
                description: "Only the bundle goes. Its decks and everyone's results stay.",
                icon: <Trash2 />,
                danger: true,
                onClick: async () => {
                  if (
                    await confirmDialog({
                      title: `Delete the "${program.name}" program?`,
                      body: "Decks and completions stay; only the bundle goes.",
                      confirmLabel: "Delete program",
                      danger: true,
                    })
                  )
                    void say(call("DELETE", undefined, "Program deleted."));
                },
              },
            ]}
          />
        </div>
      </div>
      <Toggle
        className="mt-3 border-t border-slate-100 pt-3"
        label="Assign to new members"
        help={program.active === 0 ? "Nothing is assigned while the program is inactive." : on ? "Everyone who joins gets every deck in it." : "People get it only when someone assigns it."}
        checked={on}
        disabled={busy}
        onChange={(next) => void say(call("PATCH", { assign_new_members: next }, next ? "New members will now get this program." : "New members will no longer get this program."))}
      />
      <ProgramDialog
        open={editing}
        onClose={() => setEditing(false)}
        title="Edit program"
        action="Save"
        deckOpts={deckOpts}
        initial={{ name: program.name, deckIds: program.decks.map((d) => d.id) }}
        onSave={async (name, deckIds) => {
          const error = await call("PATCH", { name, deck_ids: deckIds }, "Program updated.");
          if (!error) setEditing(false);
          return error;
        }}
      />
      <AssignDialog
        open={assigning}
        onClose={() => setAssigning(false)}
        title={`Assign "${program.name}"`}
        withoutDate="each deck's own number of days"
        userOpts={userOpts}
        groupOpts={groupOpts}
        onAssign={(body) => say(call("POST", body))}
      />
    </section>
  );
}
