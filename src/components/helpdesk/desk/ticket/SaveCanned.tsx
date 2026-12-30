"use client";

// "Save as a canned response" (1.29.8): the text in the reply box, kept for
// next time without leaving the ticket. Who may share it with whom is the
// library's own answer (GET /api/helpdesk/admin/canned share_options, by desk
// role), and the library's route checks it again. The customer's name in the
// greeting becomes the placeholder that fills in the next customer's.

import { useEffect, useId, useState } from "react";
import { Button } from "@/components/Button";
import { Field, FormError, Select, TextInput, Textarea } from "@/components/form";
import { Modal } from "@/components/Modal";
import { toast } from "@/components/Toasts";
import { CANNED_LIMITS, withNamePlaceholder } from "@/lib/helpdesk/canned-shared";
import { getJson, sendJson } from "../api";

export function SaveCanned({ body: from, requesterName, onClose, onSaved }: { body: string; requesterName: string; onClose: () => void; onSaved: () => void }) {
  const titleId = useId();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState(() => withNamePlaceholder(from, requesterName));
  const [share, setShare] = useState("");
  const [shares, setShares] = useState<{ value: string; label: string }[] | null>(null);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    getJson<{ share_options?: { value: string; label: string }[] }>("/api/helpdesk/admin/canned", "Couldn't load who you can share it with.").then(
      (d) => {
        const list = Array.isArray(d.share_options) ? d.share_options : [];
        setShares(list);
        setShare(list[0]?.value ?? "");
      },
      (e: Error) => setError(e.message)
    );
  }, []);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    // The reply box's own form, if any, hears nothing of it.
    e.stopPropagation();
    setTried(true);
    if (!title.trim() || !body.trim() || !share) return;
    setBusy(true);
    setError("");
    try {
      await sendJson("/api/helpdesk/admin/canned", "POST", { title: title.trim(), body, share }, "Couldn't save the canned response.");
      toast("ok", `Saved “${title.trim()}”. Type ; and its name to use it.`);
      onSaved();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }
  return (
    <Modal open onClose={onClose} labelledBy={titleId} className="max-h-[calc(100vh-2rem)] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-surface p-5 shadow-modal">
      <form onSubmit={save} noValidate>
        <h2 id={titleId} className="text-base font-semibold text-slate-900">
          Save as a canned response
        </h2>
        <div className="mt-4 space-y-3">
          <Field label="Name" error={tried && !title.trim() ? "Give it a name." : undefined}>
            <TextInput data-autofocus value={title} onChange={(e) => setTitle(e.target.value)} maxLength={CANNED_LIMITS.title} />
          </Field>
          <Field
            label="Text"
            error={tried && !body.trim() ? "Write the text to insert." : undefined}
            help={body.includes("{{requester.first_name}}") ? "{{requester.first_name}} becomes the first name of whoever you're writing to." : "Take out what belongs to this customer only."}
          >
            <Textarea value={body} onChange={(e) => setBody(e.target.value)} className="h-40" maxLength={CANNED_LIMITS.body} />
          </Field>
          <Field label="Shared with">
            <Select value={share} onChange={(e) => setShare(e.target.value)} disabled={!shares?.length}>
              {shares === null && <option value="">Loading…</option>}
              {shares?.length === 0 && <option value="">Your desk role can&apos;t save canned responses</option>}
              {shares?.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </Select>
          </Field>
          <FormError>{error}</FormError>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" busy={busy} disabled={!shares?.length}>
            Save
          </Button>
        </div>
      </form>
    </Modal>
  );
}
