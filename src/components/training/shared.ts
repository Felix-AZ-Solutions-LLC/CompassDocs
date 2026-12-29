"use client";

// What Training's own pages share (1.29.10: one page per job, where one
// component held them all): the shapes the routes answer, the date
// formatters, and the decks, programs and people the pickers offer.

import { useCallback, useEffect, useState } from "react";
import { useFormatDate } from "@/components/SettingsProvider";
import { toast } from "@/components/Toasts";
import type { PickerOption } from "@/components/EntityPicker";

export interface Deck {
  id: number;
  document_id: number;
  title: string;
  space_name: string;
  space_icon: string;
  active: number;
  due_days: number | null;
  assign_new_members: number;
  archived_at: string | null;
  pass_pct: number;
  recert_months: number | null;
  tag: string;
  require_signature: number;
  assigned: number;
  completed: number;
  waived: number;
  overdue: number;
  stall_slide: number | null;
}

export interface Program {
  id: number;
  name: string;
  active: number;
  assign_new_members: number;
  decks: { id: number; title: string }[];
}

export interface PersonRow {
  assignment_id: number;
  user_id: number;
  name: string;
  username: string;
  due_at: string | null;
  completed_at: string | null;
  source: string;
  quiz_score: number | null;
  quiz_total: number | null;
  prior_completions: number;
}

/** Day-only formatter bound to the workspace/user date settings. Returns
 * null for a null input so call sites keep their own "—" fallbacks. */
export function useFmtDay() {
  const fmt = useFormatDate();
  return (iso: string | null) => (iso ? fmt.date(iso) : null);
}
/** A due date: its day in the workspace's zone, the same for everyone (lib/format formatDue). */
export function useFmtDue() {
  const fmt = useFormatDate();
  return (iso: string | null) => (iso ? fmt.due(iso) : null);
}

export const onError = (s: string) => void (s && toast("error", s));
export const onNotice = (s: string) => void (s && toast("ok", s));

export interface TrainingAdmin {
  /** null until the first answer. */
  decks: Deck[] | null;
  programs: Program[];
  archivedCount: number;
  candidates: { id: number; title: string; space_name: string }[];
  userOpts: PickerOption[];
  groupOpts: PickerOption[];
  failed: boolean;
  reload: () => Promise<void>;
}

/** GET /api/training/decks: decks with their numbers, programs, and who and what the pickers offer. */
export function useTrainingAdmin(): TrainingAdmin {
  const [data, setData] = useState<Omit<TrainingAdmin, "failed" | "reload">>({ decks: null, programs: [], archivedCount: 0, candidates: [], userOpts: [], groupOpts: [] });
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    const d = await fetch("/api/training/decks").then((r) => (r.ok ? r.json() : null)).catch(() => null);
    setFailed(!d);
    if (d) {
      setData({
        decks: d.decks,
        programs: d.programs ?? [],
        archivedCount: d.archived_count ?? 0,
        candidates: d.candidates,
        userOpts: d.users,
        groupOpts: d.groups,
      });
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { ...data, failed, reload };
}
