"use client";

// One checklist on a ticket: the short card (1.43.0, STYLEGUIDE §Helpdesk:
// checklists). Its name, "12 of 40 · 1 late", the bar, the next few open
// items (late ones first) and "Show all 40"; a finished list is one line.
// Opened, every item in its section, the finished ones folded away.
//
// An item: the box, its words, Required while it is open, who has it, when
// it is due, and ⋯ for the rest (who, when and a note; it can't be done and
// why). A note and a "can't be done" show under the words.

import { useEffect, useId, useRef, useState } from "react";
import { Ban, ChevronRight, CircleCheck, ListChecks, Pencil, Plus, StickyNote, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/Button";
import { CARD_CLASS } from "@/components/Card";
import { Chip, chipClass } from "@/components/Chip";
import { confirmDialog, promptDialog } from "@/components/Dialog";
import { Field, Select, TextInput, Textarea } from "@/components/form";
import { Modal } from "@/components/Modal";
import { MoreMenu } from "@/components/MoreMenu";
import { toastUndo } from "@/components/toast-undo";
import { toast } from "@/components/Toasts";
import { UserAvatar } from "@/components/UserAvatar";
import {
  bySection,
  CHECKLIST_LIMITS,
  CHECKLIST_SOURCE_LABEL,
  dueText,
  itemSettled,
  lateText,
  nextItems,
  type HdItemPatch,
  type HdTicketChecklist,
  type HdTicketChecklistItem,
} from "@/lib/helpdesk/checklists-shared";
import { useDeskCounts } from "../counts";
import { useCan, useDeskMe } from "../me";
import { useTeamAgents } from "../steps/useSteps";

export type SendChange = (url: string, method: "POST" | "PATCH" | "DELETE", body: unknown, fallback: string) => Promise<boolean>;

/** How many items each card shows while it is short: four alone; with others on the ticket, three on the first unfinished one and none on the rest. */
export function shortRows(lists: readonly Pick<HdTicketChecklist, "id" | "done" | "cant" | "total">[]): Map<number, number> {
  const first = lists.find((c) => c.done + c.cant < c.total);
  return new Map(lists.map((c) => [c.id, c !== first ? 0 : lists.length === 1 ? 4 : 3]));
}

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** When an item or a step is due: "due Jan 15", or how late it is in red. */
export function DueMark({ due_date, late }: { due_date: string | null | undefined; late: boolean }) {
  if (late) return <Chip tone="error">{lateText(due_date ?? null, today())}</Chip>;
  return due_date ? <span className="whitespace-nowrap text-sm text-slate-600">{dueText(due_date)}</span> : null;
}

export function ChecklistCard({
  c,
  base,
  teamId,
  short,
  canEdit,
  canRemove,
  reveal,
  send,
}: {
  c: HdTicketChecklist;
  /** /api/helpdesk/tickets/[n]/checklists */
  base: string;
  teamId: number | null;
  /** Items shown while it isn't opened. */
  short: number;
  canEdit: boolean;
  canRemove: boolean;
  /** Bring this item into view (a new object each time it is asked for). */
  reveal: { item: number } | null;
  send: SendChange;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<HdTicketChecklistItem | null>(null);
  const card = useRef<HTMLElement>(null);
  const settled = c.done + c.cant;
  const finished = settled === c.total;
  const next = open ? [] : nextItems(c.items, short);
  // A short list that is all there needs no way to open it.
  const more = c.total > next.length || c.items.some((i) => i.section || i.note);
  const pct = c.total ? Math.round((settled / c.total) * 100) : 0;

  const shown = useRef(next);
  shown.current = next;
  useEffect(() => {
    if (!reveal) return;
    if (!shown.current.some((i) => i.id === reveal.item)) setOpen(true);
    card.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(`checklist-item-${reveal.item}`)?.focus({ preventScroll: true })));
  }, [reveal]);

  const url = (it: HdTicketChecklistItem) => `${base}/items/${it.id}`;
  async function change(it: HdTicketChecklistItem, patch: HdItemPatch, ok?: string): Promise<boolean> {
    const done = await send(url(it), "PATCH", patch, "Couldn't save that.");
    if (done && ok) toast("ok", ok);
    return done;
  }
  async function tick(it: HdTicketChecklistItem, done: boolean): Promise<void> {
    if (!(await send(url(it), "PATCH", { done }, "Couldn't save that."))) return;
    if (open || !done) return;
    // The row is gone from the short card: say so, with the way back, and keep the keyboard where it was.
    toastUndo(`Ticked "${it.title}".`, () => send(url(it), "PATCH", { done: false }, "Couldn't save that."), { refresh: false });
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) card.current?.querySelector<HTMLElement>("input[type=checkbox], [data-show]")?.focus({ preventScroll: true });
    });
  }
  async function cant(it: HdTicketChecklistItem) {
    const why = await promptDialog({
      title: "It can't be done",
      body: it.title,
      label: "Why",
      type: "textarea",
      help: it.required ? "It no longer holds up solving the ticket. The ticket's owner is told." : "The ticket's owner is told.",
      confirmLabel: "Save",
      validate: (v) => (!v.trim() ? "Say why, so the next person knows." : v.trim().length > CHECKLIST_LIMITS.why ? `Keep it under ${CHECKLIST_LIMITS.why} characters.` : undefined),
    });
    if (why?.trim()) await change(it, { cant: why.trim() }, "Marked as can't be done.");
  }
  async function addItem() {
    const title = await promptDialog({
      title: `Add an item to ${c.name}`,
      label: "Item",
      help: "Just for this ticket. It isn't required.",
      confirmLabel: "Add item",
      validate: (v) => (v.trim().length > CHECKLIST_LIMITS.itemTitle ? `Keep it under ${CHECKLIST_LIMITS.itemTitle} characters.` : undefined),
    });
    if (title?.trim() && (await send(`${base}/${c.id}/items`, "POST", { title: title.trim() }, "Couldn't add the item."))) toast("ok", "Item added.");
  }
  async function remove() {
    const ok = await confirmDialog({
      title: `Remove ${c.name}?`,
      body:
        c.required_open > 0
          ? `It has ${c.required_open} required ${c.required_open === 1 ? "item" : "items"} not done yet. The timeline keeps a note that it was removed.`
          : "The timeline keeps a note that it was removed.",
      confirmLabel: "Remove checklist",
      danger: true,
    });
    if (ok === true && (await send(`${base}/${c.id}`, "DELETE", undefined, "Couldn't remove the checklist."))) toast("ok", "Checklist removed.");
  }

  const row = (it: HdTicketChecklistItem) => <ItemRow key={it.id} it={it} full={open} canEdit={canEdit} onTick={tick} onEdit={() => setEditing(it)} onCant={() => void cant(it)} onCan={() => void change(it, { cant: null }, "Back on the list.")} />;
  const sections = bySection(c.items);
  return (
    <section ref={card} id={`checklist-${c.id}`} aria-labelledby={`${id}-h`} data-testid="checklist-card" data-open={open || undefined} className={`${CARD_CLASS} @container scroll-mt-4 overflow-clip`}>
      <div className="flex items-center gap-2 px-4 pt-3">
        {finished ? <CircleCheck className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden /> : <ListChecks className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />}
        <h3 id={`${id}-h`} data-tt={`${CHECKLIST_SOURCE_LABEL[c.source]}${c.source === "manual" && c.added_by_name ? `, ${c.added_by_name}` : ""}`} data-tt-align="start" className="min-w-0 truncate text-sm font-semibold text-slate-900">
          {c.name}
        </h3>
        <span className="ml-auto shrink-0 text-sm tabular-nums text-slate-600">
          {settled} of {c.total}
          <span className="sr-only"> done</span>
          {c.late > 0 && <span className="font-medium text-red-600"> · {c.late} late</span>}
        </span>
        {(canEdit || canRemove) && (
          <span className="-mr-1.5 shrink-0 print:hidden">
            <MoreMenu
              name={c.name}
              items={[
                canEdit && { key: "add", label: "Add an item", icon: <Plus />, onClick: addItem },
                canRemove && { key: "remove", label: "Remove checklist", icon: <Trash2 />, danger: true, onClick: remove },
              ]}
            />
          </span>
        )}
      </div>
      <div
        role="progressbar"
        aria-label={`${c.name} progress`}
        aria-valuemin={0}
        aria-valuemax={c.total}
        aria-valuenow={settled}
        aria-valuetext={`${settled} of ${c.total} done`}
        className="mx-4 mb-3 mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100"
      >
        <div className={`h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none ${finished ? "bg-emerald-600" : "bg-compass-600"}`} style={{ width: `${pct}%` }} />
      </div>
      <div id={`${id}-items`} className="print:hidden">
        {open ? (
          sections.map((g) => <Section key={g.section} name={g.section} items={g.items} list={c.name} startDone={finished} row={row} />)
        ) : next.length > 0 ? (
          <ul aria-label={`${c.name} items`}>{next.map(row)}</ul>
        ) : null}
        {(open || more) && (
        <button
          type="button"
          data-show
          aria-expanded={open}
          aria-controls={`${id}-items`}
          aria-label={open ? `Show less of ${c.name}` : `Show all ${c.total} items of ${c.name}`}
          onClick={() => setOpen((o) => !o)}
          className="flex w-full items-center justify-between gap-3 border-t border-slate-200 px-4 py-2.5 text-left text-sm text-slate-700 transition hover:bg-slate-50"
        >
          {open ? "Show less" : `Show all ${c.total}`}
          <ChevronRight className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${open ? "-rotate-90" : ""}`} aria-hidden />
        </button>
        )}
      </div>
      {/* On paper: the whole list, plainly. */}
      <ul className="hidden px-4 pb-3 text-sm print:block" aria-hidden>
        {c.items.map((it) => (
          <li key={it.id}>
            {it.done ? "☑" : "☐"} {it.title}
            {it.cant ? ` (can't be done: ${it.cant.why})` : ""}
          </li>
        ))}
      </ul>
      {editing && <ItemDialog it={editing} teamId={teamId} onClose={() => setEditing(null)} onSave={(p) => change(editing, p, "Saved.")} />}
    </section>
  );
}

/** One part of an opened list: its name and count, the open items, then the finished ones behind a fold. */
function Section({ name, items, list, startDone, row }: { name: string; items: HdTicketChecklistItem[]; list: string; startDone: boolean; row: (it: HdTicketChecklistItem) => React.ReactNode }) {
  const [done, setDone] = useState(startDone);
  const open = items.filter((i) => !itemSettled(i));
  const over = items.filter(itemSettled);
  return (
    <div role="group" aria-label={name || `${list} items`}>
      {name && (
        <h4 className="flex items-baseline gap-2 border-t border-slate-200 bg-slate-50 px-4 py-1.5 text-sm font-medium text-slate-800">
          <span className="min-w-0 truncate">{name}</span>
          <span className="text-xs font-normal tabular-nums text-slate-500">
            {over.length} of {items.length}
          </span>
        </h4>
      )}
      {open.length > 0 && <ul aria-label={`${name || list} items`}>{open.map(row)}</ul>}
      {over.length > 0 && (
        <>
          <button
            type="button"
            aria-expanded={done}
            aria-label={`${done ? "Hide" : "Show"} ${over.length} finished${name ? ` in ${name}` : ""}`}
            onClick={() => setDone((d) => !d)}
            className="flex w-full items-center gap-2 border-t border-slate-100 px-4 py-2 text-left text-sm text-slate-500 transition hover:bg-slate-50"
          >
            <ChevronRight className={`h-3.5 w-3.5 shrink-0 transition-transform ${done ? "rotate-90" : ""}`} aria-hidden />
            {over.length} finished
          </button>
          {done && <ul aria-label={`Finished${name ? ` in ${name}` : ""}`}>{over.map(row)}</ul>}
        </>
      )}
    </div>
  );
}

function ItemRow({
  it,
  full,
  canEdit,
  onTick,
  onEdit,
  onCant,
  onCan,
}: {
  it: HdTicketChecklistItem;
  /** The list is open: notes are shown whole. */
  full: boolean;
  canEdit: boolean;
  onTick: (item: HdTicketChecklistItem, done: boolean) => Promise<void>;
  onEdit: () => void;
  onCant: () => void;
  onCan: () => void;
}) {
  // Optimistic: the box shows the new state at once; a refusal puts it back.
  const [pending, setPending] = useState<boolean | null>(null);
  const over = itemSettled(it);
  const id = `checklist-item-${it.id}`;
  const who = it.done ? it.done_by_name : it.cant ? it.cant.by_name : (it.assignee_name ?? "");
  return (
    <li data-testid="checklist-item" className="grid grid-cols-[1.25rem_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 border-t border-slate-100 px-4 py-2 @xl:grid-cols-[1.25rem_minmax(0,1fr)_minmax(0,10rem)_6rem_1.75rem]">
      <input
        id={id}
        type="checkbox"
        checked={pending ?? it.done}
        disabled={!canEdit}
        aria-busy={pending !== null || undefined}
        onChange={async (e) => {
          if (pending !== null) return;
          setPending(e.target.checked);
          await onTick(it, e.target.checked);
          setPending(null);
        }}
        className="mt-1 h-4.5 w-4.5 cursor-pointer accent-compass-600 disabled:cursor-default"
      />
      <div className="col-start-2 row-start-1 min-w-0 py-0.5">
        <label htmlFor={id} className={`break-words text-sm ${over ? "text-slate-500" : "font-medium text-slate-900"} ${it.done ? "line-through" : ""} ${canEdit ? "cursor-pointer" : ""}`}>
          {it.title}
          {it.done && <span className="sr-only"> (done)</span>}
        </label>
        {it.required && !over && <span className={chipClass("warn", "sm", "ml-2 align-middle")}>Required</span>}
        {it.cant && <span className={chipClass("neutral", "sm", "ml-2 align-middle")}>Can&apos;t be done</span>}
        {it.cant && <p className="mt-0.5 break-words text-xs text-slate-600">{it.cant.why}</p>}
        {it.note && (
          <p className={`mt-0.5 flex items-start gap-1.5 text-xs text-slate-600 ${full ? "whitespace-pre-line break-words" : ""}`}>
            <StickyNote className="mt-0.5 h-3 w-3 shrink-0 text-slate-400" aria-hidden />
            <span className={full ? "min-w-0" : "min-w-0 truncate"}>
              <span className="sr-only">Note: </span>
              {it.note}
              {full && it.note_by_name && <span className="text-slate-500"> ({it.note_by_name})</span>}
            </span>
          </p>
        )}
      </div>
      <span className="col-start-2 row-start-2 flex min-h-6 min-w-0 items-center gap-2 text-sm text-slate-700 empty:hidden @xl:col-start-3 @xl:row-start-1 @xl:min-h-7">
        {who ? (
          <>
            <UserAvatar name={who} size="2xs" />
            <span className="min-w-0 truncate">
              <span className="sr-only">{it.done ? "Ticked by " : it.cant ? "Said by " : "With "}</span>
              {who}
            </span>
          </>
        ) : it.team_name && !over ? (
          <span className="min-w-0 truncate text-slate-500">{it.team_name}</span>
        ) : null}
      </span>
      <span className="col-start-3 row-start-2 flex min-h-6 items-center justify-self-end empty:hidden @xl:col-start-4 @xl:row-start-1 @xl:min-h-7 @xl:justify-self-start">{!over && (it.late || it.due_date) ? <DueMark due_date={it.due_date} late={it.late} /> : null}</span>
      <span className="col-start-3 row-start-1 -mr-1.5 justify-self-end @xl:col-start-5">
        {canEdit && (
          <MoreMenu
            name={it.title}
            items={[
              !over && { key: "edit", label: "Who, when and a note…", icon: <Pencil />, onClick: onEdit },
              over && { key: "note", label: "Note…", icon: <Pencil />, onClick: onEdit },
              !over && { key: "cant", label: "Can't be done…", icon: <Ban />, onClick: onCant },
              it.cant && { key: "can", label: "It can be done", icon: <Undo2 />, onClick: onCan },
            ]}
          />
        )}
      </span>
    </li>
  );
}

const OWNER = "owner";

/** Who does an item, by when, and a note on it. Only what changed is sent. */
function ItemDialog({ it, teamId, onClose, onSave }: { it: HdTicketChecklistItem; teamId: number | null; onClose: () => void; onSave: (p: HdItemPatch) => Promise<boolean> }) {
  const id = useId();
  const { counts } = useDeskCounts();
  const over = itemSettled(it);
  const was = it.with_owner ? OWNER : it.assignee_id ? String(it.assignee_id) : "";
  const [team, setTeam] = useState(it.team_id ? String(it.team_id) : "");
  const [who, setWho] = useState(was);
  const [due, setDue] = useState(it.due_date ?? "");
  const [note, setNote] = useState(it.note);
  const [busy, setBusy] = useState(false);
  // As on a ticket: a role that can't give work out offers taking it only (the server decides).
  const me = useDeskMe();
  const can = useCan();
  const give = can("tickets.assign_any") || can("tickets.assign_team");
  const people = useTeamAgents(team ? Number(team) : teamId, true).filter((p) => give || (p.user_id === me.id && can("tickets.assign_self")));
  const teams = (counts?.teams ?? []).map((t) => ({ id: t.team_id, name: t.name }));
  if (it.team_id && !teams.some((t) => t.id === it.team_id)) teams.unshift({ id: it.team_id, name: it.team_name ?? "Team" });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const p: HdItemPatch = {};
    if (team !== (it.team_id ? String(it.team_id) : "")) p.team_id = team ? Number(team) : null;
    if (who !== was) p.assignee_id = who === OWNER ? OWNER : who ? Number(who) : null;
    if (due !== (it.due_date ?? "")) p.due = due || null;
    if (note.trim() !== it.note) p.note = note.trim();
    if (!Object.keys(p).length) return onClose();
    setBusy(true);
    const ok = await onSave(p);
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <Modal open onClose={onClose} labelledBy={`${id}-t`} className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-xl border border-slate-200 bg-surface shadow-modal">
      <form onSubmit={save} className="p-5">
        <h2 id={`${id}-t`} className="break-words text-base font-semibold text-slate-900">
          {it.title}
        </h2>
        <div className="mt-4 space-y-4">
          {!over && (
            <>
              <Field label="Team" help={!give ? "Your desk role doesn't move items to another team." : team ? "Its people can tick this item, without seeing the rest of the ticket." : "Another team can tick it without seeing the rest of the ticket."}>
                <Select
                  value={team}
                  disabled={!give}
                  onChange={(e) => {
                    setTeam(e.target.value);
                    if (who !== OWNER) setWho("");
                  }}
                >
                  <option value="">The ticket&apos;s own team</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Who does it">
                <Select value={who} onChange={(e) => setWho(e.target.value)}>
                  {(give || !was || was === String(me.id)) && <option value="">Anyone</option>}
                  {(give || was === OWNER) && <option value={OWNER}>Whoever owns the ticket</option>}
                  {people.map((p) => (
                    <option key={p.user_id} value={p.user_id}>
                      {p.name}
                    </option>
                  ))}
                  {was && was !== OWNER && !people.some((p) => String(p.user_id) === was) && <option value={was}>{it.assignee_name}</option>}
                </Select>
              </Field>
              <Field label="Due" size="md" help="They are reminded the working day before, and when it is late.">
                <TextInput type="date" value={due} onChange={(e) => setDue(e.target.value)} />
              </Field>
            </>
          )}
          <Field label="Note" help="For the people who work the ticket. The requester never sees it.">
            <Textarea value={note} maxLength={CHECKLIST_LIMITS.note} className="h-20" onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" busy={busy}>
            Save
          </Button>
        </div>
      </form>
    </Modal>
  );
}
