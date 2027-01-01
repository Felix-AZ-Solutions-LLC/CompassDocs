"use client";

// "Add an event" on the Calendar (1.29.8): an event belongs to a ticket, so
// the first step finds the ticket or starts a new one, and the second is the
// ticket's own Event dialog, opened on the day (and time) that was clicked.
// The routes check the rest, as they do from the ticket.

import { useId, useState } from "react";
import { CalendarPlus } from "lucide-react";
import { Button } from "@/components/Button";
import { FormError } from "@/components/form";
import { Modal } from "@/components/Modal";
import { dayLabel, timeLabel, type HdTicketEventView } from "@/lib/helpdesk/desk-calendar-shared";
import { getJson } from "../api";
import { NewTicketModal } from "../queue/NewTicketModal";
import { TicketFinder } from "../TicketFinder";
import { spotStart, type CalSpot } from "./calendar-model";
import { EventDialog } from "./EventDialog";
import { refOf } from "@/lib/helpdesk/ref-memory";

export function AddEvent({ spot, tz, h12, onClose, onSaved }: { spot: CalSpot; tz: string; h12: boolean; onClose: () => void; onSaved: () => void }) {
  const titleId = useId();
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [ticket, setTicket] = useState<{ number: number; subject: string; view: HdTicketEventView } | null>(null);

  async function pick(number: number, subject: string) {
    setCreating(false);
    setBusy(true);
    setError("");
    try {
      const view = await getJson<HdTicketEventView>(`/api/helpdesk/tickets/${number}/event`, "Couldn't open that ticket.");
      if (view.can_edit) setTicket({ number, subject, view });
      else setError(`${refOf(number)} is closed or merged, so its event can't be changed.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (ticket) {
    return <EventDialog number={ticket.number} subject={ticket.subject} event={ticket.view.event} defaultSetup={ticket.view.default_setup_minutes} at={spot} onClose={onClose} onSaved={onSaved} />;
  }
  if (creating) return <NewTicketModal open onClose={() => setCreating(false)} onCreated={(n) => void pick(n, "")} />;
  return (
    <Modal open onClose={onClose} labelledBy={titleId} className="max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-surface p-5 shadow-modal sm:p-6">
      <div data-testid="add-event">
        <h2 id={titleId} className="flex items-center gap-2 text-lg font-semibold text-slate-900">
          <CalendarPlus className="h-5 w-5 shrink-0 text-slate-700" aria-hidden />
          Add an event
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          {dayLabel(spot.day, { long: true })}
          {spot.minutes !== null && `, ${timeLabel(spotStart(spot, tz, 0), tz, h12)}`}. An event belongs to a ticket: pick the ticket, or start a new one.
        </p>
        <TicketFinder
          label="Ticket"
          help="Tickets in your queues that aren't closed."
          empty="No open ticket matches that."
          accept={(t) => t.status !== "closed"}
          picked={null}
          onPick={(t) => t && void pick(t.number, t.subject)}
        />
        <FormError className="mt-4">{error}</FormError>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="secondary" busy={busy} onClick={() => setCreating(true)}>
            New ticket
          </Button>
        </div>
      </div>
    </Modal>
  );
}
