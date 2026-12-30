"use client";

// One deck, opened in the list: Assign, its settings, the quiz's numbers and
// its people. What is done now and then is in More.

import { useEffect, useState } from "react";
import { Archive, BarChart3, CircleSlash, Download, Eye, PenLine, Power, RotateCcw, Send, Users } from "lucide-react";
import { Button } from "@/components/Button";
import { confirmDialog } from "@/components/Dialog";
import type { PickerOption } from "@/components/EntityPicker";
import { TextInput, Toggle } from "@/components/form";
import { MoreMenu } from "@/components/MoreMenu";
import { toastUndo } from "@/components/toast-undo";
import { AssignDialog } from "./AssignDialog";
import { DeckPeople } from "./DeckPeople";
import { onError, onNotice, type Deck, type PersonRow } from "./shared";

const personOrPeople = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;

export function DeckCard({
  deck,
  userOpts,
  groupOpts,
  reload,
}: {
  deck: Deck;
  userOpts: PickerOption[];
  groupOpts: PickerOption[];
  reload: () => Promise<void>;
}) {
  const [assigning, setAssigning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [people, setPeople] = useState<PersonRow[] | null>(null);
  const [passPct, setPassPct] = useState(String(deck.pass_pct));
  const [recert, setRecert] = useState(deck.recert_months ? String(deck.recert_months) : "");
  const [due, setDue] = useState(deck.due_days ? String(deck.due_days) : "");
  const [tag, setTag] = useState(deck.tag);
  const [stats, setStats] = useState<{ question: string; attempts: number; correct: number; pct: number }[]>([]);

  async function loadPeople() {
    const res = await fetch(`/api/training/decks/${deck.id}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (res) {
      setPeople(res.rows);
      setStats(res.question_stats ?? []);
    }
  }
  useEffect(() => {
    void loadPeople();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deck.id]);

  async function post(body: Record<string, unknown>, done: string): Promise<boolean> {
    setBusy(true);
    const res = await fetch(`/api/training/decks/${deck.id}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, number | string | boolean>;
    if (!res.ok) onError(String(data.error || "Something went wrong."));
    else onNotice(done.replace("{n} people", personOrPeople(Number(data.assigned ?? data.waived ?? data.reminded ?? data.reopened ?? 0))).replace("{n}", String(data.assigned ?? data.waived ?? data.removed ?? data.extended ?? data.reminded ?? data.reopened ?? "")));
    setBusy(false);
    await reload();
    await loadPeople();
    return res.ok;
  }

  const send = (body: unknown) =>
    fetch(`/api/training/decks/${deck.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  async function patch(body: unknown, done = "Saved.") {
    setBusy(true);
    const res = await send(body);
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      onError(data.error || "Could not save the deck settings.");
    } else if ((body as { archived?: boolean }).archived) {
      toastUndo(done, () => send({ archived: false }), {
        done: "Deck restored.",
        fallback: "Couldn't restore the deck. Look in Archived decks.",
        refresh: false,
        after: reload,
      });
    } else onNotice(done);
    setBusy(false);
    await reload();
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-slate-500">
          {deck.space_icon} {deck.space_name} ·{" "}
          <a href={`/doc/${deck.document_id}`} className="text-compass-600 hover:underline">
            open document
          </a>
          {deck.stall_slide !== null && ` · most in-progress stop at slide ${deck.stall_slide}`}
        </div>
        <div className="flex items-center gap-2">
          <Button icon={<Send />} disabled={busy} onClick={() => setAssigning(true)}>
            Assign
          </Button>
          <MoreMenu
            name={deck.title}
            variant="bordered"
            size="md"
            width="w-72"
            items={[
              { key: "preview", label: "Preview", description: "The deck as people see it. Nothing is recorded.", icon: <Eye />, href: `/training/preview/${deck.id}` },
              { key: "csv", label: "Download the results", description: "Everyone on this deck, as a CSV.", icon: <Download />, onClick: () => window.location.assign(`/api/training/decks/${deck.id}?format=csv`) },
              {
                key: "reopen",
                label: "Ask everyone to retake it…",
                description: "After the material changed. Earlier completions stay in the history.",
                icon: <RotateCcw />,
                separated: true,
                onClick: async () => {
                  if (
                    await confirmDialog({
                      title: `Reopen "${deck.title}" for everyone who completed it?`,
                      body: "Use this after a material update. Prior completions stay in the history, and everyone is asked to retake it.",
                      confirmLabel: "Reopen",
                    })
                  )
                    void post({ reopen_completed: true }, "Reopened for {n} people. Prior completions are kept in the history.");
                },
              },
              {
                key: "waive",
                label: "Waive for everyone…",
                description: "For staff who took it before CompassDocs. Recorded as waived; nobody is told.",
                icon: <CircleSlash />,
                onClick: async () => {
                  if (
                    await confirmDialog({
                      title: `Waive "${deck.title}" for every current member?`,
                      body: "Use this when staff already did this training before CompassDocs. It is recorded as waived, not completed, and nobody is notified.",
                      confirmLabel: "Waive",
                    })
                  )
                    void post({ everyone: true, waive: true }, "Waived for {n} people. Recorded as waived, not completed.");
                },
              },
              {
                key: "active",
                label: deck.active === 0 ? "Activate" : "Deactivate",
                description: deck.active === 0 ? "People can take it again." : "Takes it off everyone's list until you activate it.",
                icon: <Power />,
                separated: true,
                onClick: () => patch({ active: deck.active === 0 }, deck.active === 0 ? "Deck activated." : "Deck deactivated."),
              },
              {
                key: "archive",
                label: "Archive…",
                description: "Takes it off every list and keeps the history. You can restore it.",
                icon: <Archive />,
                onClick: async () => {
                  if (
                    await confirmDialog({
                      title: `Archive "${deck.title}"?`,
                      body: "It disappears from everyone's to-dos (history kept). Restore it any time from Archived decks.",
                      confirmLabel: "Archive",
                    })
                  )
                    void patch({ archived: true }, "Deck archived.");
                },
              },
            ]}
          />
        </div>
      </div>

      <div className="mt-3 flex items-center gap-3">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-compass-500"
            style={{ width: `${deck.assigned ? Math.round(((deck.completed + deck.waived) / deck.assigned) * 100) : 0}%` }}
          />
        </div>
        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
          <Users className="h-3.5 w-3.5" /> {deck.completed} done
          {deck.waived ? ` · ${deck.waived} waived` : ""} / {deck.assigned}
        </span>
      </div>

      {/* Settings: everything editable after creation. */}
      <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-slate-600">
        <label className="flex items-center gap-1.5">
          Due within
          <TextInput
            dense
            type="number"
            min={1}
            max={365}
            value={due}
            placeholder="—"
            onChange={(e) => setDue(e.target.value)}
            onBlur={() => {
              const v = due.trim() === "" ? null : Math.min(365, Math.max(1, Number(due) || 0)) || null;
              if (v !== deck.due_days) void patch({ due_days: v });
            }}
            className="w-16 px-2 py-1"
          />
          days
        </label>
        <label className="flex items-center gap-1.5">
          Quiz pass
          <TextInput
            dense
            type="number"
            min={1}
            max={100}
            value={passPct}
            onChange={(e) => setPassPct(e.target.value)}
            onBlur={() => {
              const v = Math.min(100, Math.max(1, Number(passPct) || deck.pass_pct));
              if (v !== deck.pass_pct) void patch({ pass_pct: v });
            }}
            className="w-16 px-2 py-1"
          />
          %
        </label>
        <label className="flex items-center gap-1.5">
          Recertify every
          <TextInput
            dense
            type="number"
            min={1}
            max={60}
            value={recert}
            placeholder="—"
            onChange={(e) => setRecert(e.target.value)}
            onBlur={() => {
              const v = recert.trim() === "" ? null : Math.min(60, Math.max(1, Number(recert) || 0)) || null;
              if (v !== deck.recert_months) void patch({ recert_months: v });
            }}
            className="w-16 px-2 py-1"
          />
          months
        </label>
        <label className="flex items-center gap-1.5">
          Tag
          <TextInput
            dense
            value={tag}
            placeholder="e.g. Safety"
            onChange={(e) => setTag(e.target.value)}
            onBlur={() => {
              if (tag.trim() !== deck.tag) void patch({ tag: tag.trim() });
            }}
            className="w-28 px-2 py-1"
          />
        </label>
        <label
          className="flex items-center gap-1.5"
          data-tt="Trainees type their full name (and local accounts re-enter their password) to confirm — recorded on the completion."
          data-tt-wrap=""
        >
          <input
            type="checkbox"
            checked={deck.require_signature === 1}
            onChange={(e) =>
              void patch(
                { require_signature: e.target.checked },
                e.target.checked
                  ? "E-signature required — trainees sign by typed name to confirm."
                  : "E-signature no longer required."
              )
            }
          />
          <PenLine className="h-3.5 w-3.5 text-slate-400" /> Require e-signature
        </label>
      </div>

      <Toggle
        className="mt-4"
        label="Assign to new members"
        help="Everyone who joins gets this deck."
        checked={deck.assign_new_members === 1}
        disabled={busy}
        onChange={(on) => void patch({ assign_new_members: on }, on ? "New members will now get this deck." : "New members will no longer get this deck.")}
      />

      {stats.length > 0 && (
        <div className="mt-3 rounded-lg border border-slate-100 p-3">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
            <BarChart3 className="h-3.5 w-3.5 text-compass-600" /> Quiz insights
            <span className="font-normal normal-case text-slate-500">
              — % answered correctly ({stats[0].attempts} {stats[0].attempts === 1 ? "attempt" : "attempts"})
            </span>
          </h3>
          <ul className="mt-2 space-y-1.5">
            {stats.map((s, i) => (
              <li key={i} className="flex items-center gap-3 text-sm">
                <span className="min-w-0 flex-1 truncate text-slate-600" title={s.question}>
                  {i + 1}. {s.question}
                </span>
                <div className="h-1.5 w-32 shrink-0 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full ${s.pct < 60 ? "bg-red-400" : s.pct < 85 ? "bg-amber-400" : "bg-emerald-500"}`}
                    style={{ width: `${s.pct}%` }}
                  />
                </div>
                <span
                  className={`w-12 shrink-0 text-right text-xs font-medium ${
                    s.pct < 60 ? "text-red-600" : s.pct < 85 ? "ink-warn" : "ink-ok"
                  }`}
                >
                  {s.attempts ? `${s.pct}%` : "—"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <DeckPeople people={people} busy={busy} post={post} />

      <AssignDialog
        open={assigning}
        onClose={() => setAssigning(false)}
        title={`Assign "${deck.title}"`}
        withoutDate={deck.due_days ? `due ${deck.due_days} ${deck.due_days === 1 ? "day" : "days"} from today, this deck's own number` : "without a due date"}
        userOpts={userOpts}
        groupOpts={groupOpts}
        onAssign={(body) => post({ ...body }, "Assigned to {n} people.")}
      />
    </div>
  );
}
