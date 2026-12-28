"use client";

// Settings → Attachments: the largest file a ticket takes, one number for
// files people attach and files that arrive by email
// (lib/helpdesk/attachments-shared, HdSettings.attachment_max_mb).

import { useEffect, useState } from "react";
import { Paperclip } from "lucide-react";
import { Card } from "@/components/Card";
import { Field, TextInput } from "@/components/form";
import { PageHeader } from "@/components/PageHeader";
import { PageContainer } from "@/components/PageWidth";
import { SaveRow } from "@/components/SaveRow";
import { LoadingRow } from "@/components/Spinner";
import { toast } from "@/components/Toasts";
import { useLeaveGuard, useUnsavedChanges } from "@/lib/use-unsaved";
import { HD_ATTACHMENT_MB, attachmentMbProblem } from "@/lib/helpdesk/attachments-shared";
import { getJson, sendJson } from "../api";

const URL_ = "/api/helpdesk/admin/settings";
type Answer = { settings: { attachment_max_mb: number } };

export function AttachmentSettings() {
  const [mb, setMb] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { dirty, markDirty, markClean, hasUnsavedChanges } = useUnsavedChanges(JSON.stringify(mb));
  useLeaveGuard(dirty, hasUnsavedChanges);

  useEffect(() => {
    getJson<Answer>(URL_, "Couldn't load the attachment settings.")
      .then((d) => setMb(String(d.settings.attachment_max_mb)))
      .catch((e: Error) => setError(e.message));
  }, []);

  if (error && mb === null) return <PageContainer><p className="notice-error rounded-lg border px-3 py-2 text-sm">{error}</p></PageContainer>;
  if (mb === null) return <PageContainer><LoadingRow className="py-10" /></PageContainer>;

  const problem = attachmentMbProblem(mb.trim() === "" ? null : Number(mb));

  async function save() {
    if (problem) return toast("error", problem);
    setBusy(true);
    try {
      const r = await sendJson<Answer>(URL_, "PATCH", { attachment_max_mb: Number(mb) }, "Couldn't save the attachment settings.");
      const saved = String(r.settings.attachment_max_mb);
      setMb(saved);
      markClean(JSON.stringify(saved));
      toast("ok", `Files up to ${saved} MB can be added to tickets.`);
    } catch (e) {
      toast("error", (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageContainer>
      <PageHeader icon={<Paperclip />} title="Attachments" subtitle="How large a file on a ticket can be." />
      <Card
        id="attachment-size"
        className="scroll-mt-6"
        title="Largest file"
        description="One limit for files people attach to a request or a reply, and files that arrive by email."
      >
        <Field
          label="Largest file, in MB"
          help={`From ${HD_ATTACHMENT_MB.min} to ${HD_ATTACHMENT_MB.max} MB. Your mail system has its own limit for email, often about 25 to 35 MB, and the customer portal takes up to 10 MB a file.`}
          error={problem || undefined}
          size="sm"
        >
          <TextInput
            type="number"
            min={HD_ATTACHMENT_MB.min}
            max={HD_ATTACHMENT_MB.max}
            step={1}
            className="w-28"
            value={mb}
            onChange={(e) => {
              markDirty();
              setMb(e.target.value);
            }}
          />
        </Field>
      </Card>
      <SaveRow dirty={dirty} busy={busy} onSave={save} label="Save attachment settings" />
    </PageContainer>
  );
}
