"use client";

// The request types beside the editor, in the order Get help shows them
// (1.29.14): each one the person manages has the grip (OrderGrip). The list
// changes at once, goes back with the server's reason, and offers Undo.

import { useEffect, useRef, useState } from "react";
import { CARD_CLASS } from "@/components/Card";
import { chipClass } from "@/components/Chip";
import { OrderGrip, placed, useRowOrder, type Beside } from "@/components/OrderGrip";
import { railRowClass } from "@/components/RailLink";
import { toastUndo } from "@/components/toast-undo";
import { toast } from "@/components/Toasts";
import type { HdDeskDepartmentChoices } from "@/lib/helpdesk/desk-departments-shared";
import type { HdRequestType } from "@/lib/helpdesk/types";
import { sendJson } from "../api";
import { TeamIcon } from "../TeamIcon";
import { DeskDepartmentChip } from "./DeskDepartmentField";

type Row = HdRequestType & { can_edit?: boolean };
const URL = "/api/helpdesk/admin/request-types/reorder";

export function RequestTypeList({
  types,
  all,
  chosenId,
  depts,
  onChoose,
  reload,
  className = "",
}: {
  /** What the desk department filter shows, and all of them. */
  types: Row[];
  all: Row[];
  chosenId: number | null;
  depts: HdDeskDepartmentChoices | null;
  onChoose: (id: number) => void;
  reload: () => void;
  className?: string;
}) {
  const [shown, setShown] = useState(types);
  // The order on screen: the server's, until a move has been asked for.
  const ids = types.map((t) => t.id).join();
  const [drawn, setDrawn] = useState({ all, ids });
  if (drawn.all !== all || drawn.ids !== ids) {
    setDrawn({ all, ids });
    setShown(types);
  }
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLElement>(null);
  // The row moves in the page, which drops the focus of the grip that asked for it.
  const refocus = useRef<number | null>(null);
  useEffect(() => {
    if (refocus.current === null) return;
    box.current?.querySelector<HTMLElement>(`[data-grip="${refocus.current}"]`)?.focus();
    refocus.current = null;
  }, [shown]);

  async function move(id: number, to: Beside) {
    if (busy) return;
    const before = shown;
    const title = shown.find((t) => t.id === id)?.title ?? "";
    refocus.current = id;
    setBusy(true);
    setShown(placed(shown, id, to));
    try {
      const d = await sendJson<{ moved: boolean; back?: Beside }>(URL, "POST", { id, ...to }, "Couldn't change the order.");
      reload();
      const { back } = d;
      if (d.moved && back) {
        toastUndo(`Moved ${title}.`, () => fetch(URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, ...back }) }), {
          done: "Moved back.",
          after: () => reload(),
          refresh: false,
        });
      }
    } catch (e) {
      setShown(before);
      toast("error", (e as Error).message);
      reload();
    } finally {
      setBusy(false);
    }
  }

  const movable = shown.filter((t) => t.can_edit !== false).map((t) => t.id);
  const order = useRowOrder(movable, move);

  return (
    <nav ref={box} aria-label="Request types" aria-busy={busy} className={`${CARD_CLASS} overflow-hidden p-1.5 ${className}`}>
      {movable.length > 1 && <p className="px-2 pb-1.5 pt-1 text-xs text-slate-500">In the order Get help shows them.</p>}
      <ul>
        {shown.map((t) => {
          const on = t.id === chosenId;
          return (
            <li key={t.id} {...order.row(t.id)} className={`${order.rowClass(t.id)} flex items-center`}>
              {movable.length > 1 && (movable.includes(t.id) ? <OrderGrip id={t.id} name={t.title} busy={busy} {...order.grip(t.id)} /> : <span className="w-7 shrink-0" />)}
              <button type="button" aria-current={on ? "true" : undefined} onClick={() => onChoose(t.id)} className={`${railRowClass(on, { dense: true })} min-w-0 flex-1 text-left`}>
                <span className={on ? "text-compass-600" : "text-slate-400"}>
                  <TeamIcon name={t.icon} />
                </span>
                <span className="min-w-0 flex-1 truncate">{t.title}</span>
                {!t.active && <span className={chipClass("neutral", "sm")}>Off<span className="sr-only">,</span></span>}
                {t.visibility === "groups" && <span className={chipClass("info", "sm")}>Some groups</span>}
                {depts?.filter && <DeskDepartmentChip id={t.desk_department_id} choices={depts} />}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
