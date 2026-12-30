"use client";

// Assigning a deck or a program (1.29.10): who, by when, and a few words
// for them. Without a date each deck keeps its own number of days.

import { useId, useState } from "react";
import { Send } from "lucide-react";
import { Button } from "@/components/Button";
import { EntityPicker, type PickerOption } from "@/components/EntityPicker";
import { Field, Textarea, TextInput, Toggle } from "@/components/form";
import { Modal } from "@/components/Modal";
import { useAppSettings } from "@/components/SettingsProvider";
import { zonedDay } from "@/lib/zone";
import { TRAINING_NOTE_MAX } from "@/lib/training-shared";

export interface AssignBody {
  user_ids?: number[];
  group_ids?: number[];
  everyone?: boolean;
  due_date?: string;
  note?: string;
}

export function AssignDialog({
  open,
  onClose,
  title,
  /** What happens without a date: "due 14 days after today". */
  withoutDate,
  userOpts,
  groupOpts,
  onAssign,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  withoutDate: string;
  userOpts: PickerOption[];
  groupOpts: PickerOption[];
  /** True when it went through: the dialog closes and starts over. */
  onAssign: (body: AssignBody) => Promise<boolean>;
}) {
  const titleId = useId();
  const settings = useAppSettings();
  const [userIds, setUserIds] = useState<number[]>([]);
  const [groupIds, setGroupIds] = useState<number[]>([]);
  const [everyone, setEveryone] = useState(false);
  const [due, setDue] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const ready = everyone || userIds.length > 0 || groupIds.length > 0;

  async function assign() {
    if (!ready || busy) return;
    setBusy(true);
    const ok = await onAssign({
      ...(everyone ? { everyone: true } : { user_ids: userIds, group_ids: groupIds }),
      ...(due ? { due_date: due } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
    });
    setBusy(false);
    if (!ok) return;
    setUserIds([]);
    setGroupIds([]);
    setEveryone(false);
    setDue("");
    setNote("");
    onClose();
  }

  return (
    <Modal open={open} onClose={onClose} labelledBy={titleId} className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-surface p-5 shadow-modal">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void assign();
        }}
      >
        <h2 id={titleId} className="text-base font-semibold text-slate-900">
          {title}
        </h2>
        <p className="mt-1 text-sm text-slate-600">Whoever already has it keeps what they have.</p>
        <div className="mt-4 space-y-4">
          {!everyone && (
            <>
              <EntityPicker options={userOpts} value={userIds} onChange={setUserIds} label="People" placeholder="Add people…" />
              <EntityPicker options={groupOpts} value={groupIds} onChange={setGroupIds} label="Groups" placeholder="Add groups…" />
            </>
          )}
          <Toggle label="Everyone" help="Every active member of the workspace." checked={everyone} onChange={setEveryone} size="full" />
          <Field label="Due date (optional)" size="sm" help={due ? undefined : `Without one it is ${withoutDate}.`}>
            <TextInput type="date" min={zonedDay(new Date(), settings.workspace_timezone ?? settings.timezone)} value={due} onChange={(e) => setDue(e.target.value)} />
          </Field>
          <Field label="Note (optional)" help={`They see it in the notification, the email and their list. ${note.length} of ${TRAINING_NOTE_MAX}.`}>
            <Textarea rows={3} maxLength={TRAINING_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Please finish this before the audit on Friday." />
          </Field>
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" icon={<Send />} busy={busy} disabled={!ready}>
            {everyone ? "Assign to everyone" : "Assign"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
