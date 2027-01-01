"use client";

// A ticket's checklists (1.19.2, agent W3; mock-up c1). Two views of one
// store, so either refreshes the other:
//
//   TicketChecklists     the main column, above the conversation: one short
//                        card per checklist (1.43.0, ./ChecklistCard): what
//                        is next, who has it and what is late; the rest
//                        opens in place.
//   ChecklistsSideCard   the side column: "Checklists", each one's name and
//                        n/total (a link to its card), and Add a checklist
//                        (a picker of the library's templates). At ten (a
//                        merge may bring more; every one is listed and
//                        counts for solving) Add is disabled inside a
//                        Tooltip saying why, as the asset card's Link is.
//
// revealChecklists(number) scrolls to the first checklist with a required
// item open and focuses that item: the desk calls it when a solve is refused
// for it. Agents only: the requester's side never loads any of this.

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { Plus } from "lucide-react";
import { buttonClass } from "@/components/Button";
import { CARD_CLASS } from "@/components/Card";
import { EYEBROW_TEXT } from "@/components/Heading";
import { SectionEmpty } from "@/components/form";
import { toast } from "@/components/Toasts";
import { Tooltip } from "@/components/Tooltip";
import { CHECKLIST_LIMITS, CHECKLIST_SOURCE_LABEL, itemSettled, type HdTicketChecklists } from "@/lib/helpdesk/checklists-shared";
import { getJson, sendJson } from "../api";
import { useCan } from "../me";
import { PickMenu } from "../PickMenu";
import { ChecklistCard, shortRows } from "./ChecklistCard";

type Templates = { id: number; name: string; items: number; required: number }[];
type View = HdTicketChecklists & { templates: Templates; solve_block?: string | null };

// --- The store (one per ticket number) --------------------------------------------------

interface Entry {
  view: View | null;
  error: string;
  subs: Set<() => void>;
  loading: Promise<void> | null;
  /** Changes sent and answered, so a read from before one never replaces its answer. */
  sent: number;
  /** 1.40.0: tell the ticket something changed (its conversation has a line for it), once the clicking pauses. */
  changed?: () => void;
  later?: ReturnType<typeof setTimeout>;
  /** The item to bring into view: a new object each time it is asked for. */
  reveal?: { list: number; item: number };
}

const stores = new Map<number, Entry>();

function entry(n: number): Entry {
  let e = stores.get(n);
  if (!e) {
    e = { view: null, error: "", subs: new Set(), loading: null, sent: 0 };
    stores.set(n, e);
  }
  return e;
}

function publish(n: number, view: View | null, error = "") {
  const e = entry(n);
  e.view = view;
  e.error = error;
  for (const f of e.subs) f();
}

function reload(n: number): Promise<void> {
  const e = entry(n);
  if (e.loading) return e.loading;
  const sent = e.sent;
  e.loading = getJson<View>(`/api/helpdesk/tickets/${n}/checklists`, "Couldn't load the checklists.")
    // 1.40.0: read before a tick that was sent meanwhile: that tick's own answer is the newer one.
    .then((v) => void (e.sent === sent && publish(n, v)))
    .catch((err: Error) => publish(n, e.view, err.message))
    .finally(() => {
      e.loading = null;
    });
  return e.loading;
}

function useChecklists(n: number, refreshKey?: unknown) {
  const subscribe = useCallback(
    (f: () => void) => {
      const e = entry(n);
      e.subs.add(f);
      return () => e.subs.delete(f);
    },
    [n]
  );
  const view = useSyncExternalStore(subscribe, () => entry(n).view, () => null);
  const error = useSyncExternalStore(subscribe, () => entry(n).error, () => "");
  useEffect(() => {
    void reload(n);
  }, [n, refreshKey]);
  /** Send a change; the answer is the new view. */
  const send = useCallback(
    async (url: string, method: "POST" | "PATCH" | "DELETE", body: unknown, fallback: string): Promise<boolean> => {
      const e = entry(n);
      e.sent++;
      try {
        const v = await sendJson<View>(url, method, body, fallback);
        e.sent++;
        publish(n, v);
        clearTimeout(e.later);
        e.later = setTimeout(() => e.changed?.(), 300);
        return true;
      } catch (e) {
        toast("error", (e as Error).message);
        void reload(n);
        return false;
      }
    },
    [n]
  );
  return { view, error, send };
}

/** 1.43.0: the checklists of a macro whose reply was just sent (its other changes go as a ticket change). */
export async function addMacroChecklists(n: number, macroId: number): Promise<void> {
  try {
    publish(n, await sendJson<View>(`/api/helpdesk/tickets/${n}/checklists`, "POST", { macro_id: macroId }, "Couldn't add the macro's checklist.", { keepalive: true }));
  } catch (e) {
    toast("error", (e as Error).message);
  }
}

/** Scroll to the first checklist with a required item open and focus that item (opening the card when the item isn't one of the few it shows). */
export function revealChecklists(n: number): void {
  void reload(n).then(() => {
    const e = entry(n);
    const c = e.view?.checklists.find((x) => x.required_open > 0);
    const item = c?.items.find((i) => i.required && !itemSettled(i));
    if (!c || !item) return;
    e.reveal = { list: c.id, item: item.id };
    for (const f of e.subs) f();
  });
}

/**
 * Before anything a solve would do first (stop a timer, ask for time): would
 * required checklist items refuse it? Then say so, show them and answer
 * true. False when nothing blocks, or the lookup fails (the server decides).
 */
export async function checklistsHoldSolve(n: number): Promise<boolean> {
  try {
    const v = await getJson<View>(`/api/helpdesk/tickets/${n}/checklists`);
    publish(n, v);
    if (!v.solve_block) return false;
    toast("error", v.solve_block);
    revealChecklists(n);
    return true;
  } catch {
    return false;
  }
}

// --- Main column ----------------------------------------------------------------------

export function TicketChecklists({ number, refreshKey, onChanged }: { number: number; refreshKey?: unknown; /** 1.40.0: something was ticked, added or removed, a moment ago: the conversation has a line for it. */ onChanged?: () => void }) {
  const { view, send } = useChecklists(number, refreshKey);
  const reveal = useSyncExternalStore(
    useCallback((f) => (entry(number).subs.add(f), () => entry(number).subs.delete(f)), [number]),
    () => entry(number).reveal ?? null,
    () => null
  );
  useEffect(() => {
    const e = entry(number);
    e.changed = onChanged;
    return () => {
      if (e.changed === onChanged) e.changed = undefined;
    };
  }, [number, onChanged]);
  const can$ = useCan();
  if (!view || view.checklists.length === 0) return null;
  const rows = shortRows(view.checklists);
  return (
    <div className="flex flex-col gap-3" data-testid="ticket-checklists">
      {view.checklists.map((c) => (
        <ChecklistCard
          key={c.id}
          c={c}
          base={`/api/helpdesk/tickets/${number}/checklists`}
          teamId={view.team_id}
          short={rows.get(c.id) ?? 0}
          canEdit={view.can_edit}
          canRemove={view.can_remove && can$("tickets.change_status")}
          reveal={reveal?.list === c.id ? reveal : null}
          send={send}
        />
      ))}
    </div>
  );
}

// --- Side column ----------------------------------------------------------------------

export function ChecklistsSideCard({ number, canWork }: { number: number; canWork: boolean }) {
  const { view, error, send } = useChecklists(number);
  const can$ = useCan();
  if (!canWork || !view) return null;
  if (!view.can_edit && view.checklists.length === 0) return null;
  const onTicket = new Set(view.checklists.map((c) => c.name));
  const options = view.templates.map((t) => ({
    value: t.id,
    label: t.name,
    hint: `${t.items} ${t.items === 1 ? "item" : "items"}${t.required ? ` · ${t.required} required` : ""}${onTicket.has(t.name) ? " · on this ticket" : ""}`,
  }));
  // 1.20.23: "Manage a desk department" manages its departments' checklists too.
  const mayManage = can$("settings.manage") || can$("request_types.manage") || can$("workflows.manage") || can$("departments.manage");
  return (
    <section aria-labelledby={`checklists-side-${number}`} className={`${CARD_CLASS} px-4 py-3.5`} data-testid="checklists-side">
      <h3 id={`checklists-side-${number}`} className={EYEBROW_TEXT}>
        Checklists
      </h3>
      {error && !view && <p className="mt-2 text-sm ink-warn">{error}</p>}
      {view.checklists.length > 0 && (
        <ul className="mt-1.5">
          {view.checklists.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 border-b border-slate-100 py-2 last:border-b-0">
              <a href={`#checklist-${c.id}`} data-tt={CHECKLIST_SOURCE_LABEL[c.source]} data-tt-align="start" className="min-w-0 truncate text-sm text-slate-800 hover:underline">
                {c.name}
              </a>
              <span className={`shrink-0 text-sm font-bold tabular-nums ${c.late ? "text-red-600" : c.required_open ? "ink-warn" : "text-slate-900"}`}>
                {c.done + c.cant}/{c.total}
                {c.late > 0 && <span className="sr-only"> ({c.late} late)</span>}
                {c.required_open > 0 && <span className="sr-only"> ({c.required_open} required to do)</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {view.can_edit &&
        (view.checklists.length >= CHECKLIST_LIMITS.perTicket ? (
          // The limit is for adding; a merge can leave more, and all of them stay here.
          <Tooltip label={`A ticket holds up to ${CHECKLIST_LIMITS.perTicket} checklists.`} className="mt-2.5 w-full">
            <button type="button" disabled className={buttonClass("secondary", "md", "w-full cursor-not-allowed justify-center [&>svg]:h-4 [&>svg]:w-4")}>
              <Plus aria-hidden />
              Add a checklist
            </button>
          </Tooltip>
        ) : view.templates.length === 0 ? (
          <SectionEmpty className="mt-2" action={mayManage ? { href: "/desk/settings/checklists", label: "Set one up" } : undefined}>
            No checklists in the library yet.
          </SectionEmpty>
        ) : (
          <PickMenu
            label="Add a checklist"
            value={null}
            options={options}
            align="end"
            width="w-72"
            onPick={async (id) => {
              if (await send(`/api/helpdesk/tickets/${number}/checklists`, "POST", { template_id: id }, "Couldn't add the checklist.")) {
                toast("ok", "Checklist added.");
                setTimeout(() => {
                  const v = entry(number).view;
                  const last = v?.checklists[v.checklists.length - 1];
                  if (last) document.getElementById(`checklist-${last.id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
                }, 50);
              }
            }}
            trigger={(p) => (
              <button {...p} type="button" className={buttonClass("secondary", "md", "mt-2.5 w-full justify-center [&>svg]:h-4 [&>svg]:w-4")}>
                <Plus aria-hidden />
                Add a checklist
              </button>
            )}
          />
        ))}
    </section>
  );
}
