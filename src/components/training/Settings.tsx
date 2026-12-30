"use client";

// Training › Settings: who gets the monthly report by email, and who leads
// which group. The leads block is components/TeamLeadsBlock, shared with the
// Compliance pages (one list of leads for both).

import { useEffect, useState } from "react";
import { Mail } from "lucide-react";
import { EntityPicker, type PickerOption } from "@/components/EntityPicker";
import { TeamLeadsBlock } from "@/components/TeamLeadsBlock";
import { onError, onNotice, useTrainingAdmin } from "./shared";

const TEAM_LEADS_TRAINING_COPY =
  "Leads see where their own group stands under My to-dos (no manager access needed), can remind their people, and get a weekly email summary.";

export function TrainingSettings() {
  const { userOpts } = useTrainingAdmin();
  return (
    <div className="space-y-5">
      <ReportSettings userOpts={userOpts} />
      <TeamLeadsBlock copy={TEAM_LEADS_TRAINING_COPY} userOpts={userOpts} />
    </div>
  );
}

function ReportSettings({ userOpts }: { userOpts: PickerOption[] }) {
  const [enabled, setEnabled] = useState(false);
  const [userIds, setUserIds] = useState<number[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    void fetch("/api/training/report")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setEnabled(d.enabled === true);
          setUserIds(Array.isArray(d.user_ids) ? d.user_ids : []);
        }
        setLoaded(true);
      })
      .catch(() => setLoaded(true));
  }, []);

  async function save(next: { enabled: boolean; user_ids: number[] }) {
    const res = await fetch("/api/training/report", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(next),
    });
    if (!res.ok) {
      const d = (await res.json().catch(() => ({}))) as { error?: string };
      onError(d.error || "Could not save the report settings.");
    } else onNotice("Report settings saved.");
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
      <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
        <Mail className="h-4 w-4 text-compass-600" /> Monthly report email
      </h2>
      <p className="mt-0.5 text-xs text-slate-500">
        Sent with each monthly snapshot: completion, overdue counts, and the decks that need
        attention.
      </p>
      {loaded && (
        <div className="mt-3 space-y-2">
          <label className="flex items-center gap-1.5 text-sm text-slate-600">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => {
                setEnabled(e.target.checked);
                void save({ enabled: e.target.checked, user_ids: userIds });
              }}
            />
            Send the monthly training report
          </label>
          {enabled && (
            <div className="max-w-lg">
              <EntityPicker
                options={userOpts}
                value={userIds}
                onChange={(ids) => {
                  setUserIds(ids);
                  void save({ enabled, user_ids: ids });
                }}
                placeholder="Add recipients…"
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
}

