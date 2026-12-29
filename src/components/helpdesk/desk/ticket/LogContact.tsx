"use client";

// The reply box's third tab (1.30.0, lib/helpdesk/contact-log): how the
// agent reached the requester outside the ticket, and when. What was said is
// the box's own text; the buttons below it log the entry.

import { readContactKept, writeContactKept } from "../popout/reply-popout";
import { useFormatDate } from "@/components/SettingsProvider";
import { Segmented } from "@/components/Segmented";
import { Field, Select, TextInput } from "@/components/form";
import { CONTACT_LIMITS, HD_CONTACT_LABEL, HD_CONTACT_WAYS, isContactWay, type HdContactWay } from "@/lib/helpdesk/contact-shared";

/** `ago`: minutes before it is logged; `at`: a chosen moment, as the browser's date and time field holds it. */
export interface ContactDraft {
  how: HdContactWay;
  ago: number | null;
  at: string;
}

export const NEW_CONTACT: ContactDraft = { how: "call", ago: 0, at: "" };

const AGO: [number, string][] = [
  [0, "Just now"],
  [15, "15 minutes ago"],
  [30, "30 minutes ago"],
  [60, "1 hour ago"],
  [120, "2 hours ago"],
];

function toLocal(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** What was chosen on this ticket and not logged yet. `open`: taken back while another page was on screen, so its tab opens. */
export function keptContact(uid: number, number: number): { draft: ContactDraft; open: boolean } {
  const k = readContactKept(uid, number) as Partial<ContactDraft & { open: boolean }> | null;
  if (!k || !isContactWay(k.how)) return { draft: NEW_CONTACT, open: false };
  const at = typeof k.at === "string" ? k.at : "";
  return { draft: { how: k.how, ago: typeof k.ago === "number" ? k.ago : at ? null : 0, at }, open: k.open === true };
}

export function keepContact(uid: number, number: number, c: ContactDraft, open = false): void {
  writeContactKept(uid, number, c.how === NEW_CONTACT.how && c.ago === 0 && !open ? null : { ...c, open });
}

/** As the route takes it; "just now" is left to the server's clock. */
export function contactBody(c: ContactDraft, now = Date.now()): { how: HdContactWay; at?: string } {
  if (c.ago === 0) return { how: c.how };
  const ms = c.ago === null ? Date.parse(c.at) : now - c.ago * 60_000;
  return Number.isFinite(ms) ? { how: c.how, at: new Date(ms).toISOString() } : { how: c.how };
}

/** An entry that was taken back, in the form again. */
export function contactDraft(c: { how: HdContactWay; at: string }, now = Date.now()): ContactDraft {
  const ms = Date.parse(c.at);
  return !Number.isFinite(ms) || now - ms < 2 * 60_000 ? { ...NEW_CONTACT, how: c.how } : { how: c.how, ago: null, at: toLocal(ms) };
}

export function LogContactForm({ value, onChange, name, disabled }: { value: ContactDraft; onChange: (c: ContactDraft) => void; name: string; disabled: boolean }) {
  const now = Date.now();
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-3 px-3 pt-3" data-testid="log-contact">
      <legend className="sr-only">Log contact</legend>
      <div>
        <p className="mb-1.5 text-sm font-semibold text-slate-800">How did you reach {name}?</p>
        <Segmented
          size="sm"
          className="flex-wrap"
          label={`How did you reach ${name}?`}
          value={value.how}
          onChange={(how) => onChange({ ...value, how })}
          options={HD_CONTACT_WAYS.map((w) => ({ value: w, label: HD_CONTACT_LABEL[w] }))}
        />
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="When" className="w-44">
          <Select
            value={value.ago === null ? "at" : String(value.ago)}
            onChange={(e) => onChange(e.target.value === "at" ? { ...value, ago: null, at: value.at || toLocal(now - (value.ago ?? 0) * 60_000) } : { ...value, ago: Number(e.target.value) })}
          >
            {AGO.map(([m, label]) => (
              <option key={m} value={m}>
                {label}
              </option>
            ))}
            <option value="at">Another time…</option>
          </Select>
        </Field>
        {value.ago === null && (
          <Field label="Date and time" className="min-w-0">
            <TextInput type="datetime-local" min={toLocal(now - CONTACT_LIMITS.daysBack * 86_400_000)} max={toLocal(now)} value={value.at} onChange={(e) => onChange({ ...value, at: e.target.value })} />
          </Field>
        )}
      </div>
    </fieldset>
  );
}

/** What became of a voicemail, under its line in the conversation. */
export function VoicemailLine({ until, lapsed }: { until: string | null; lapsed: string | null }) {
  const fmt = useFormatDate();
  if (lapsed) return <p className="mt-1 pl-9 text-xs text-slate-600">No answer by {fmt.dateTime(lapsed)}, so the ticket came back.</p>;
  if (!until) return null;
  return <p className="mt-1 pl-9 text-xs text-slate-600">Comes back on {fmt.dateTime(until)} if they haven&apos;t answered.</p>;
}
