"use client";

// Sending a newsletter, now or at a time (1.29.11): the number of people is
// the server's, counted when this opens, and it is said back with the send.
// When it moved since, nothing is sent and the new number is asked about.

import { useEffect, useId, useState } from "react";
import { CalendarClock, Send } from "lucide-react";
import { Button } from "@/components/Button";
import { Field, FormError, TextInput } from "@/components/form";
import { Modal } from "@/components/Modal";
import { Segmented } from "@/components/Segmented";
import { useAppSettings, useFormatDate } from "@/components/SettingsProvider";
import { peopleWord } from "@/lib/announcements-shared";
import { instantToWall, wallToInstant } from "@/lib/helpdesk/desk-calendar-shared";

export function NewsletterSendDialog({
  id,
  subject,
  baseUpdatedAt,
  scheduledAt,
  start,
  mailVia,
  onClose,
  onSent,
  onScheduled,
  onMoved,
}: {
  id: number;
  subject: string;
  /** The version this person has in front of them. */
  baseUpdatedAt: string;
  scheduledAt: string | null;
  /** What is chosen when it opens. */
  start: "now" | "later";
  mailVia: "smtp" | "m365" | "acs";
  onClose: () => void;
  onSent: (data: any) => void;
  onScheduled: (at: string) => void;
  /** It can't be sent as it stands here any more: read it again. */
  onMoved: (why: string) => void;
}) {
  const titleId = useId();
  const tz = useAppSettings().timezone;
  const fmt = useFormatDate();
  const [when, setWhen] = useState(start);
  const [at, setAt] = useState(scheduledAt ? instantToWall(scheduledAt, tz) : "");
  const [people, setPeople] = useState<number | null>(null);
  const [moved, setMoved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    void (async () => {
      const res = await fetch(`/api/newsletter/${id}/send`).catch(() => null);
      const data = await res?.json().catch(() => ({}));
      if (!live) return;
      if (res?.ok) setPeople(data.people);
      else setError(data?.error || "Couldn't count who would get it. Close this and try again.");
    })();
    return () => {
      live = false;
    };
  }, [id]);

  const instant = when === "later" ? wallToInstant(at, tz) : null;
  const post = (path: string, body: unknown) => fetch(`/api/newsletter/${id}/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);

  async function go() {
    if (busy) return;
    setBusy(true);
    setError("");
    const iso = instant ? new Date(instant).toISOString() : "";
    const res = when === "now" ? await post("send", { people, base_updated_at: baseUpdatedAt }) : await post("schedule", { at: iso });
    const data = await res?.json().catch(() => ({}));
    setBusy(false);
    if (res?.ok) return when === "now" ? onSent(data) : onScheduled(iso);
    if (res?.status === 409 && typeof data?.people === "number") {
      setPeople(data.people);
      setMoved(true);
      return;
    }
    if (res?.status === 409) return onMoved(data?.error || "It changed meanwhile. Nothing was sent.");
    setError(data?.error || "No answer came from the server. Reload the page to see whether it went out.");
  }

  return (
    <Modal open onClose={() => !busy && onClose()} labelledBy={titleId} className="w-full max-w-md rounded-xl border border-slate-200 bg-surface p-5 shadow-modal">
      <h2 id={titleId} className="text-base font-semibold text-slate-900 [overflow-wrap:anywhere]">
        Send “{subject}”
      </h2>
      <div className="mt-4 space-y-4">
        <Segmented
          label="When"
          value={when}
          onChange={setWhen}
          options={[
            { value: "now", label: "Now", icon: Send },
            { value: "later", label: "At a time", icon: CalendarClock },
          ]}
        />
        {when === "later" && (
          <Field label={`Date and time (your time, ${fmt.zone(instant ? new Date(instant).toISOString() : null)})`} size="sm">
            <TextInput type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />
          </Field>
        )}
        <div aria-live="polite">
          <p className="text-sm font-semibold text-slate-900" data-testid="newsletter-people">
            {people === null ? (error ? "" : "Counting…") : people === 0 ? "Nobody would get this by email." : `This emails ${peopleWord(people)}${moved ? " now" : ""}.`}
          </p>
          {people !== null && (
            <p className="mt-1 text-sm text-slate-600">
              {moved && when === "now" ? "The number changed since you were asked, and nothing was sent yet. " : ""}
              {people === 0
                ? "The people it is for have no address, or their notification settings turn newsletters off."
                : when === "later"
                  ? "They are counted again when it goes. You can change the time or cancel until then."
                  : `Each of them gets it once. It can't be taken back.${mailVia === "smtp" ? "" : " It goes out in the background, about 25 a minute."}`}
            </p>
          )}
        </div>
        <FormError>{error}</FormError>
      </div>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button variant="ghost" disabled={busy} onClick={onClose}>
          Cancel
        </Button>
        <Button busy={busy} disabled={!people || (when === "later" && instant === null)} onClick={() => void go()}>
          {when === "later" ? "Schedule" : people ? `Send to ${peopleWord(people)}` : "Send"}
        </Button>
      </div>
    </Modal>
  );
}
