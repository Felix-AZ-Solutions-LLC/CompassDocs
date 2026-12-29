"use client";

import { useState } from "react";
import { Check, Circle, History, Trash2 } from "lucide-react";
import { chipClass } from "@/components/Chip";
import { buttonClass } from "@/components/Button";
import { MoreMenu } from "@/components/MoreMenu";
import { useRouter } from "next/navigation";
import { toast } from "@/components/Toasts";
import { confirmDialog } from "@/components/Dialog";
import { SaveRow } from "@/components/SaveRow";
import { useLeaveGuard, useUnsavedChanges } from "@/lib/use-unsaved";
import { Field, SectionEmpty, Select, TextInput, rangeError } from "@/components/form";
import { formatDateTime } from "@/lib/format";
import type { AppSettings, BackupFrequency } from "@/lib/settings";
import { BACKUP_KEEP_MIN, BACKUP_KEEP_MAX } from "@/lib/settings";

interface BackupInfo {
  name: string;
  size: number;
  created_at: string;
  /** The uploads half of the set (1.20.27); null for a database-only backup. */
  files?: { name: string; size: number } | null;
}
interface Dest {
  key: string;
  label: string;
  configured: boolean;
}

function bytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function BackupsClient({
  backups,
  destinations,
  settings,
}: {
  backups: BackupInfo[];
  destinations: Dest[];
  settings: AppSettings;
}) {
  const router = useRouter();
  const [freq, setFreq] = useState<BackupFrequency>(settings.backup_frequency);
  const [keep, setKeep] = useState(settings.backup_keep);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const { dirty, markDirty, markClean, hasUnsavedChanges } = useUnsavedChanges(JSON.stringify([freq, keep]));
  useLeaveGuard(dirty, hasUnsavedChanges);
  const keepError = rangeError(keep, BACKUP_KEEP_MIN, BACKUP_KEEP_MAX);

  async function saveSchedule() {
    if (keepError) return;
    setSavingSchedule(true);
    await fetch("/api/admin/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ backup_frequency: freq, backup_keep: keep }),
    });
    setSavingSchedule(false);
    markClean();
    toast("ok", "Backup schedule saved.");
    router.refresh();
  }

  async function backupNow() {
    setBusy("__create__");
    const res = await fetch("/api/backups", { method: "POST" });
    const data = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) {
      toast("error", data?.error || "Backup failed.");
      return;
    }
    const up = data.backup?.uploaded?.length ? ` · uploaded to ${data.backup.uploaded.join(", ")}` : "";
    const total = (data.backup?.size ?? 0) + (data.backup?.files?.size ?? 0);
    toast("ok", `Backup created (${bytes(total)}, with attachments)${up}.`);
    router.refresh();
  }

  async function remove(b: BackupInfo) {
    if (
      !(await confirmDialog({
        title: `Delete backup ${b.name}?`,
        body: "This removes the copy on this server. Off-site copies are kept: remove those with your storage's own retention rules.",
        confirmLabel: "Delete backup",
        danger: true,
      }))
    )
      return;
    setBusy(b.name);
    const res = await fetch(`/api/backups/${b.name}`, { method: "DELETE" });
    setBusy(null);
    if (res.ok) {
      toast("ok", `Backup ${b.name} deleted.`);
      router.refresh();
    } else {
      toast("error", (await res.json().catch(() => ({})))?.error || "Delete failed.");
    }
  }

  async function restore(b: BackupInfo) {
    if (
      !(await confirmDialog({
        title: `Restore from ${b.name}?`,
        body: b.files
          ? "This overwrites the entire database: every current user, document and setting is replaced with the contents of this backup, and its attachments are put back. Files added since are kept, and so is the audit log's record of everything since the backup. It cannot be undone, and everyone will need to sign in again."
          : "This overwrites the entire database: every current user, document and setting is replaced with the contents of this backup. This backup was made before attachments were included, so files are left as they are. The audit log's record of everything since the backup is kept. It cannot be undone, and everyone will need to sign in again.",
        confirmLabel: "Restore database",
        danger: true,
        typeToConfirm: "RESTORE",
      }))
    )
      return;
    setBusy(b.name);
    const res = await fetch(`/api/backups/${b.name}/restore`, { method: "POST" });
    setBusy(null);
    if (res.ok) {
      const r = await res.json().catch(() => ({}));
      toast("ok", typeof r?.files === "number" ? `Restored, with ${r.files} attachment file${r.files === 1 ? "" : "s"}. You may need to sign in again.` : "Database restored. You may need to sign in again.");
      router.refresh();
    } else {
      toast("error", (await res.json().catch(() => ({})))?.error || "Restore failed.");
    }
  }

  return (
    <div className="space-y-6">
      {/* Schedule + destinations */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div id="schedule" className="scroll-mt-6 rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
          <h3 className="mb-1 font-semibold text-slate-900">Automatic backups</h3>
          <p className="mb-3 text-sm text-slate-500">
            Back up the database and its attachments on a schedule, keeping the newest few.
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Frequency">
              <Select value={freq} onChange={(e) => {
                  markDirty();
                  setFreq(e.target.value as BackupFrequency);
                }}>
                <option value="off">Off</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
              </Select>
            </Field>
            <Field label={<>Keep ({BACKUP_KEEP_MIN}–{BACKUP_KEEP_MAX})</>} error={keepError}>
              <TextInput
                type="number"
                min={BACKUP_KEEP_MIN}
                max={BACKUP_KEEP_MAX}
                value={keep}
                onChange={(e) => {
                  markDirty();
                  setKeep(Number(e.target.value));
                }}
                className="max-w-24"
              />
            </Field>
            <SaveRow dirty={dirty} busy={savingSchedule} onSave={saveSchedule} disabled={Boolean(keepError)} label="Save" sticky={false} flush />
          </div>
        </div>

        <div id="destinations" className="scroll-mt-6 rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
          <h3 className="mb-1 font-semibold text-slate-900">Destinations</h3>
          <p className="mb-3 text-sm text-slate-500">
            Backups are written locally and mirrored to any off-site destination configured below. Deleting a backup here never removes its
            off-site copy.
          </p>
          <div className="flex flex-wrap gap-2">
            {destinations.map((d) => (
              <span
                key={d.key}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${
                  d.configured
                    ? "bg-emerald-100 text-emerald-700"
                    : "bg-slate-100 text-slate-500"
                }`}
              >
                {d.configured ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Circle className="h-3.5 w-3.5" aria-hidden />} {d.label}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Backups list */}
      <div id="backups" className="scroll-mt-6 rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-semibold text-slate-900">Backups ({backups.length})</h3>
          <button
            onClick={backupNow}
            disabled={busy === "__create__"}
            className={buttonClass("primary")}
          >
            {busy === "__create__" ? "Backing up…" : "Back up now"}
          </button>
        </div>

        {backups.length === 0 ? (
          <SectionEmpty className="py-6 text-center">
            No backups yet. Click <strong>Back up now</strong> or set a schedule.
          </SectionEmpty>
        ) : (
          <div className="divide-y divide-slate-100">
            {backups.map((b) => (
              <div key={b.name} className={`flex items-center justify-between py-2.5 ${busy === b.name ? "opacity-50" : ""}`}>
                <div className="min-w-0">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-mono text-xs text-slate-700">{b.name}</span>
                    {b.files ? (
                      <span className={chipClass("ok", "sm")}>With attachments</span>
                    ) : (
                      <span className={chipClass("neutral", "sm")}>Database only</span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500">
                    {formatDateTime(b.created_at, settings)} · {bytes(b.size + (b.files?.size ?? 0))}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5 text-xs">
                  <a
                    href={`/api/backups/${b.name}`}
                    className={buttonClass("secondary", "sm")}
                    data-tt="Download the database"
                  >
                    Download
                  </a>
                  {b.files && (
                    <a
                      href={`/api/backups/${b.files.name}`}
                      className={buttonClass("secondary", "sm")}
                      data-tt="Download the attachments"
                    >
                      Attachments
                    </a>
                  )}
                  {/* Both downloads stay in view: a copy of a backup is both files. */}
                  <MoreMenu
                    name={b.name}
                    disabled={busy === b.name}
                    items={[
                      { key: "restore", label: "Restore…", icon: <History />, danger: true, onClick: () => restore(b) },
                      { key: "delete", label: "Delete…", icon: <Trash2 />, danger: true, onClick: () => remove(b) },
                    ]}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
