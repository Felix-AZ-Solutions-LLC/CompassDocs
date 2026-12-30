"use client";

// Publishing a handbook (1.29.9): how many people it reaches, and whether to
// tell them. The note is offered on for a first edition, and off when its
// readers were told before (publishing again after a small correction). The
// count is asked when the dialog opens, after the page's changes were saved,
// so it is the audience that will be told.

import { useEffect, useId, useState } from "react";
import { Send } from "lucide-react";
import { Button } from "@/components/Button";
import { FormError, Toggle } from "@/components/form";
import { Modal } from "@/components/Modal";
import { useFormatDate } from "@/components/SettingsProvider";
import { LoadingRow } from "@/components/Spinner";
import { peopleLabel } from "@/lib/handbook-shared";
import * as api from "./api";

export function PublishDialog({
  handbook,
  busy,
  onPublish,
  onClose,
}: {
  /** null while closed. */
  handbook: { id: number; title: string } | null;
  busy: boolean;
  onPublish: (tell: boolean) => void;
  onClose: () => void;
}) {
  const fmt = useFormatDate();
  const titleId = useId();
  const bodyId = useId();
  const [reach, setReach] = useState<{ people: number; told_at: string | null } | null>(null);
  const [error, setError] = useState("");
  const [tell, setTell] = useState(false);
  const id = handbook?.id ?? null;

  useEffect(() => {
    if (id === null) return;
    let gone = false;
    setReach(null);
    setError("");
    setTell(false);
    void api.readersToTell(id).then((r) => {
      if (gone) return;
      if (!r.ok) return setError(r.error);
      setReach(r.value);
      setTell(r.value.people > 0 && r.value.told_at === null);
    });
    return () => {
      gone = true;
    };
  }, [id]);

  return (
    <Modal
      open={handbook !== null}
      onClose={() => !busy && onClose()}
      labelledBy={titleId}
      describedBy={bodyId}
      className="w-full max-w-md rounded-xl border border-slate-200 bg-surface p-5 shadow-modal"
    >
      <h2 id={titleId} className="text-lg font-semibold text-slate-900">
        Publish this handbook?
      </h2>
      <div id={bodyId} className="mt-1 text-sm text-slate-600">
        {reach === null && !error ? (
          <LoadingRow>Counting its readers…</LoadingRow>
        ) : reach === null ? (
          <p>The people it is for can open it from then on.</p>
        ) : reach.people === 0 ? (
          <p>Nobody but you can open it yet. Check who reads it in Details.</p>
        ) : (
          <p>{peopleLabel(reach.people)} besides you can open it from then on.</p>
        )}
      </div>
      <FormError className="mt-3">{error && `${error} You can still publish it.`}</FormError>
      {reach !== null && reach.people > 0 && (
        <Toggle
          className="mt-4"
          label={`Tell ${reach.people === 1 ? "that person" : `these ${peopleLabel(reach.people)}`}`}
          help={
            reach.told_at
              ? `By bell and email, as each person has chosen. They were last told about it on ${fmt.date(reach.told_at)}.`
              : "By bell and email, as each person has chosen. Once."
          }
          checked={tell}
          disabled={busy}
          onChange={setTell}
        />
      )}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="secondary" disabled={busy} onClick={onClose}>
          Cancel
        </Button>
        <Button data-autofocus="" icon={<Send />} busy={busy} disabled={reach === null && !error} onClick={() => onPublish(tell)}>
          Publish
        </Button>
      </div>
    </Modal>
  );
}
