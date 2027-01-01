"use client";

// My steps (/desk/steps, 1.43.0; STYLEGUIDE §Helpdesk: checklists, "My
// steps"): one list of everything that waits for the agent, the steps of
// requests and the items of checklists alike, late first. Ticked from here,
// with the way back in the notice. "My teams" is what nobody has yet.
//
// A step that asks for something when it is done (its hand-off) opens where
// those boxes are. An item or a step on a ticket the agent can't open is
// shown by its words, and ticked all the same.

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Ban, CornerUpLeft, ListTodo, StickyNote } from "lucide-react";
import { Button } from "@/components/Button";
import { CARD_CLASS } from "@/components/Card";
import { Chip } from "@/components/Chip";
import { promptDialog } from "@/components/Dialog";
import { EmptyState } from "@/components/form";
import { SUB_HEADING_TEXT } from "@/components/Heading";
import { MoreMenu } from "@/components/MoreMenu";
import { PageHeader } from "@/components/PageHeader";
import { PageContainer } from "@/components/PageWidth";
import { ScrollPane } from "@/components/ScrollPane";
import { Segmented } from "@/components/Segmented";
import { LoadingRow } from "@/components/Spinner";
import { toastUndo } from "@/components/toast-undo";
import { toast } from "@/components/Toasts";
import { CHECKLIST_LIMITS, type HdItemPatch } from "@/lib/helpdesk/checklists-shared";
import type { HdMyEntry, HdMyWork } from "@/lib/helpdesk/my-work-shared";
import { oneOf, useListParam } from "@/lib/use-list-state";
import { ApiError, getJson, sendJson } from "../api";
import { DueMark } from "../checklists/ChecklistCard";
import { useDeskCounts } from "../counts";
import { useDeskMe } from "../me";

const keyOf = (e: HdMyEntry) => `${e.kind}-${e.id}`;
const dayOf = (iso: string) => new Date(iso).toLocaleDateString("en-CA");
/** The day it is due: an item's own day, else the day its time falls on here. */
const dueDay = (e: HdMyEntry) => e.due_date ?? (e.due_at ? dayOf(e.due_at) : null);

/** Late, today, later and no date, each only when it holds something. */
export function groupsOf(list: readonly HdMyEntry[], today: string): { key: string; title: string; rows: HdMyEntry[] }[] {
  const of = (e: HdMyEntry) => (e.late ? "late" : !dueDay(e) ? "none" : dueDay(e)! <= today ? "today" : "next");
  return [
    { key: "late", title: "Late" },
    { key: "today", title: "Due today" },
    { key: "next", title: "Coming up" },
    { key: "none", title: "No due date" },
  ]
    .map((g) => ({ ...g, rows: list.filter((e) => of(e) === g.key) }))
    .filter((g) => g.rows.length > 0);
}

export function MySteps() {
  const me = useDeskMe();
  const router = useRouter();
  const { refresh } = useDeskCounts();
  const [tab, setTab] = useListParam("tab", oneOf(["mine", "team"] as const, "mine"));
  const [work, setWork] = useState<HdMyWork | null>(null);
  const [error, setError] = useState("");
  /** Ticked a moment ago: out of the list until the server's own answer. */
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());

  const load = useCallback(
    () =>
      getJson<HdMyWork>("/api/helpdesk/my-steps", "Couldn't load your steps.")
        .then((w) => {
          setWork(w);
          setGone(new Set());
          setError("");
        })
        .catch((e: Error) => setError(e.message)),
    []
  );
  useEffect(() => {
    void load();
    const t = setInterval(() => document.visibilityState === "visible" && void load(), 60_000);
    return () => clearInterval(t);
  }, [load]);

  /** Send one change, then read the list again. */
  async function send(ask: () => Promise<unknown>, ok?: string, undo?: () => Promise<unknown>): Promise<boolean> {
    try {
      await ask();
      if (ok && undo) toastUndo(ok, () => send(undo), { refresh: false });
      else if (ok) toast("ok", ok);
      return true;
    } catch (e) {
      toast("error", (e as Error).message);
      return false;
    } finally {
      await load();
      refresh();
    }
  }
  const item = (e: HdMyEntry, patch: HdItemPatch) => () => sendJson(`/api/helpdesk/checklist-items/${e.id}`, "PATCH", patch, "Couldn't save that.");

  async function tick(e: HdMyEntry) {
    const list = e.kind === "step" ? e.progress : null;
    setGone((g) => new Set(g).add(keyOf(e)));
    if (e.kind === "item") {
      await send(item(e, { done: true }), `Ticked "${e.title}".`, item(e, { done: false }));
      return;
    }
    try {
      await sendJson(`/api/helpdesk/steps/${e.id}/complete`, "POST", { outcome: "done" }, "Couldn't mark it done.");
    } catch (err) {
      // It hands something over, or its checklist isn't finished: that is done where the step is.
      const asks = err instanceof ApiError && (err.status === 400 || (err.status === 409 && !!list && list.done < list.of));
      setGone(new Set());
      toast("error", (err as Error).message);
      if (asks && e.href) router.push(e.href);
      else void load();
      return;
    }
    await send(async () => {}, `Marked "${e.title}" done.`, () => sendJson(`/api/helpdesk/steps/${e.id}/reopen`, "POST", {}, "Couldn't open it again."));
  }

  const take = (e: HdMyEntry) =>
    send(e.kind === "item" ? item(e, { assignee_id: me.id }) : () => sendJson(`/api/helpdesk/steps/${e.id}`, "PATCH", { assignee_id: me.id }, "Couldn't take it."), `"${e.title}" is yours.`);
  const giveBack = (e: HdMyEntry) =>
    send(e.kind === "item" ? item(e, { assignee_id: null }) : () => sendJson(`/api/helpdesk/steps/${e.id}`, "PATCH", { assignee_id: null }, "Couldn't give it back."), `"${e.title}" is back with ${e.team_name ?? "the team"}.`);
  async function note(e: HdMyEntry) {
    const text = await promptDialog({
      title: "Note",
      body: e.title,
      label: "Note",
      type: "textarea",
      initial: e.note,
      required: false,
      help: "For the people who work the ticket. The requester never sees it.",
      confirmLabel: "Save",
      validate: (v) => (v.trim().length > CHECKLIST_LIMITS.note ? `Keep it under ${CHECKLIST_LIMITS.note} characters.` : undefined),
    });
    if (text !== null && text.trim() !== e.note) await send(item(e, { note: text.trim() }), text.trim() ? "Note saved." : "Note taken off.");
  }
  async function cant(e: HdMyEntry) {
    const why = await promptDialog({
      title: "It can't be done",
      body: e.title,
      label: "Why",
      type: "textarea",
      help: "The ticket's owner is told.",
      confirmLabel: "Save",
      validate: (v) => (!v.trim() ? "Say why, so the next person knows." : v.trim().length > CHECKLIST_LIMITS.why ? `Keep it under ${CHECKLIST_LIMITS.why} characters.` : undefined),
    });
    if (why?.trim()) await send(item(e, { cant: why.trim() }), "Marked as can't be done.", item(e, { cant: null }));
  }

  const count = (l: HdMyEntry[] | undefined) => (l?.length ? ` (${l.length}${work?.more ? "+" : ""})` : "");
  const list = (tab === "mine" ? work?.mine : work?.team)?.filter((e) => !gone.has(keyOf(e))) ?? [];
  const today = new Date().toLocaleDateString("en-CA");
  return (
    <ScrollPane className="min-w-0 flex-1 overflow-y-auto">
      <PageContainer>
        <PageHeader icon={<ListTodo />} title="My steps" subtitle="Everything that waits for you, from workflows and checklists alike. Late first." />
        <Segmented
          label="Show"
          size="sm"
          className="mb-4 flex-wrap"
          value={tab}
          onChange={setTab}
          options={[
            { value: "mine" as const, label: `Mine${count(work?.mine)}` },
            { value: "team" as const, label: `Nobody has it yet${count(work?.team)}` },
          ]}
        />
        {error && (
          <p className="notice-error mb-4 rounded-lg border px-3 py-2 text-sm">
            {error}{" "}
            <button type="button" className="link" onClick={() => void load()}>
              Try again
            </button>
          </p>
        )}
        {!error && !work && <LoadingRow className="py-10" />}
        {work && list.length === 0 && (
          <EmptyState
            icon={<ListTodo />}
            title={tab === "mine" ? "Nothing waits for you" : "Your teams have nothing waiting"}
            body={tab === "mine" ? "A step or a checklist item that is given to you shows here, with its due date." : "Steps and checklist items of your teams that nobody has taken show here."}
          />
        )}
        {groupsOf(list, today).map((g) => (
          <section key={g.key} aria-labelledby={`steps-${g.key}`} className="mb-5">
            <h2 id={`steps-${g.key}`} className={`${SUB_HEADING_TEXT} mb-1.5 flex items-baseline gap-2`}>
              {g.title}
              <span className="text-xs font-normal tabular-nums text-slate-500">{g.rows.length}</span>
            </h2>
            <ul className={`${CARD_CLASS} @container divide-y divide-slate-100`} data-testid={`my-steps-${g.key}`}>
              {g.rows.map((e) => (
                <Row key={keyOf(e)} e={e} mine={tab === "mine"} onTick={() => void tick(e)} onTake={() => void take(e)} onGiveBack={() => void giveBack(e)} onNote={() => void note(e)} onCant={() => void cant(e)} />
              ))}
            </ul>
          </section>
        ))}
      </PageContainer>
    </ScrollPane>
  );
}

function Row({
  e,
  mine,
  onTick,
  onTake,
  onGiveBack,
  onNote,
  onCant,
}: {
  e: HdMyEntry;
  mine: boolean;
  onTick: () => void;
  onTake: () => void;
  onGiveBack: () => void;
  onNote: () => void;
  onCant: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const where = [`#${e.ref}`, e.subject, e.list].filter(Boolean).join(" · ");
  const words = <span className="break-words text-sm font-medium text-slate-900">{e.title}</span>;
  return (
    <li data-testid="my-step" data-kind={e.kind} className="grid grid-cols-[1.25rem_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 px-4 py-2.5 @2xl:grid-cols-[1.25rem_minmax(0,1fr)_minmax(0,9rem)_6.5rem_auto]">
      <input
        type="checkbox"
        aria-label={`${e.kind === "step" ? "Mark done" : "Tick"}: ${e.title}`}
        checked={busy}
        onChange={() => {
          setBusy(true);
          onTick();
        }}
        className="mt-1 h-4.5 w-4.5 cursor-pointer accent-compass-600"
      />
      <div className="col-start-2 row-start-1 min-w-0 py-0.5">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          {e.href ? (
            <Link href={e.href} className="min-w-0 rounded hover:underline">
              {words}
            </Link>
          ) : (
            words
          )}
          {e.required && (
            <Chip tone="warn" size="sm">
              Required
            </Chip>
          )}
          {e.progress && (
            <Chip tone="neutral" size="sm">
              {e.progress.done} of {e.progress.of} ticked
            </Chip>
          )}
        </span>
        <p className="mt-0.5 break-words text-xs text-slate-500">{where}</p>
        {e.note && (
          <p className="mt-0.5 flex items-start gap-1.5 whitespace-pre-line break-words text-xs text-slate-600">
            <StickyNote className="mt-0.5 h-3 w-3 shrink-0 text-slate-400" aria-hidden />
            <span className="min-w-0">
              <span className="sr-only">Note: </span>
              {e.note}
            </span>
          </p>
        )}
      </div>
      <span className="col-start-2 row-start-2 min-w-0 truncate text-sm text-slate-500 empty:hidden @2xl:col-start-3 @2xl:row-start-1 @2xl:leading-7">{e.team_name}</span>
      <span className={`${e.team_name ? "col-start-3 justify-self-end" : "col-start-2"} row-start-2 flex min-h-6 items-center empty:hidden @2xl:col-start-4 @2xl:row-start-1 @2xl:min-h-7 @2xl:justify-self-start`}>{e.late || e.due_at ? <DueMark due_date={dueDay(e)} late={e.late} /> : null}</span>
      <span className="col-start-3 row-start-1 flex items-center gap-1 justify-self-end @2xl:col-start-5">
        {!mine && (
          <Button variant="secondary" size="sm" onClick={onTake}>
            Take it
          </Button>
        )}
        {(e.kind === "item" || mine) && (
          <span className="-mr-1.5">
            <MoreMenu
              name={e.title}
              items={[
                e.kind === "item" && { key: "note", label: e.note ? "Change the note…" : "Add a note…", icon: <StickyNote />, onClick: onNote },
                e.kind === "item" && { key: "cant", label: "Can't be done…", icon: <Ban />, onClick: onCant },
                mine && { key: "back", label: e.team_name ? `Give it back to ${e.team_name}` : "Give it back", icon: <CornerUpLeft />, onClick: onGiveBack },
              ]}
            />
          </span>
        )}
      </span>
    </li>
  );
}
