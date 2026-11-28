"use client";

// Desk settings → Customer portal → Contact & status (1.23.0, the Help
// Center's front door, design sheet Direction C). Two cards and one SaveRow:
//
//   Talk to us    an email address (shown on "Raise a request"), a phone
//                 number with its hours, a business calendar (Desk settings →
//                 Office hours) that says "Open now" or "Closed now" beside it,
//                 an urgent line ("Sites down: 24/7") and the reply time.
//                 Empty fields leave their card out of the portal.
//   Status line   Off, Manual (a link to the status page and the state you
//                 set) or Automatic (a public Atlassian Statuspage-style
//                 /api/v2/status.json, read by the server at most once a
//                 minute, within 3 seconds; when it can't be read the manual
//                 state shows). A preview shows the line as the portal would.
//
// Saves through /api/helpdesk/admin/portal/front (settings.manage). A field
// the server can't keep (an email, phone or address that doesn't parse) comes
// back as a 400 naming it, shown under that box; nothing is saved or erased.

import { useEffect, useState } from "react";
import { CircleCheck, CircleX, TriangleAlert, Wrench } from "lucide-react";
import { Card } from "@/components/Card";
import { Field, Select, TextInput } from "@/components/form";
import { SaveRow } from "@/components/SaveRow";
import { Segmented } from "@/components/Segmented";
import { LoadingRow } from "@/components/Spinner";
import { toast } from "@/components/Toasts";
import { useLeaveGuard, useUnsavedChanges } from "@/lib/use-unsaved";
import { FRONT_LIMITS, STATUS_STATES, STATUS_TEXT, type FrontDoorField, type FrontDoorSettings, type StatusLine, type StatusMode, type StatusState } from "@/lib/helpdesk/help-front-shared";
import { ApiError, getJson, sendJson } from "../api";

interface Loaded {
  settings: FrontDoorSettings;
  calendars: { id: number; name: string; timezone: string }[];
  status: StatusLine | null;
}

const API = "/api/helpdesk/admin/portal/front";
const STATE_ICON: Record<StatusState, typeof CircleCheck> = { operational: CircleCheck, degraded: TriangleAlert, outage: CircleX, maintenance: Wrench };
const STATE_LABEL: Record<StatusState, string> = { operational: "Operational", degraded: "Degraded", outage: "Outage", maintenance: "Maintenance" };

export function PortalFrontDoor() {
  const [data, setData] = useState<Loaded | null>(null);
  const [s, setS] = useState<FrontDoorSettings | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // The server's sentence per field it refused (shown beside the box until that box changes).
  const [fieldErr, setFieldErr] = useState<Partial<Record<FrontDoorField, string>>>({});
  const { dirty, markDirty, markClean, hasUnsavedChanges } = useUnsavedChanges(JSON.stringify(s));
  useLeaveGuard(dirty, hasUnsavedChanges);

  useEffect(() => {
    getJson<Loaded>(API, "Couldn't load the contact and status settings.")
      .then((d) => {
        setData(d);
        setS(d.settings);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  if (error && !s) return <p className="notice-error rounded-lg border px-3 py-2 text-sm">{error}</p>;
  if (!s || !data) return <LoadingRow className="py-10" />;

  const clearErr = (keys: string[]) => {
    if (keys.some((k) => k in fieldErr)) setFieldErr((cur) => Object.fromEntries(Object.entries(cur).filter(([k]) => !keys.includes(k))));
  };
  const contact = (p: Partial<FrontDoorSettings["contact"]>) => {
    markDirty();
    clearErr(Object.keys(p));
    setS({ ...s, contact: { ...s.contact, ...p } });
  };
  const status = (p: Partial<FrontDoorSettings["status"]>) => {
    markDirty();
    clearErr(Object.keys(p).concat(p.mode ? ["api_url"] : []));
    setS({ ...s, status: { ...s.status, ...p } });
  };

  async function save() {
    if (!s) return;
    setBusy(true);
    try {
      const d = await sendJson<Loaded>(API, "PUT", s, "Couldn't save the contact and status settings.");
      setData(d);
      setS(d.settings);
      markClean(JSON.stringify(d.settings));
      setFieldErr({});
      toast("ok", "Contact and status saved.");
    } catch (e) {
      if (e instanceof ApiError && e.fields && Object.keys(e.fields).length) {
        setFieldErr(e.fields as Partial<Record<FrontDoorField, string>>);
        toast("error", "Some fields need a fix before saving.");
      } else toast("error", (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const preview = data.status;
  const PreviewIcon = preview ? STATE_ICON[preview.state] : CircleCheck;

  return (
    <>
      <div className="flex flex-col gap-4">
        <Card id="portal-contact" className="scroll-mt-6" title="Talk to us" description="The ways to reach you on the Help Center's home and beside every article. Leave a field empty to leave it out.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Email address" help="Shown under Raise a request." error={fieldErr.email}>
              <TextInput type="email" value={s.contact.email} maxLength={FRONT_LIMITS.email} placeholder="support@example.com" onChange={(e) => contact({ email: e.target.value })} />
            </Field>
            <Field label="Reply time" help="Under Raise a request, like “First reply within 1 business day”.">
              <TextInput value={s.contact.reply_time} maxLength={FRONT_LIMITS.line} onChange={(e) => contact({ reply_time: e.target.value })} />
            </Field>
            <Field label="Phone number" help="Adds a Call us card." error={fieldErr.phone}>
              <TextInput type="tel" value={s.contact.phone} maxLength={FRONT_LIMITS.phone} placeholder="(602) 555-0148" onChange={(e) => contact({ phone: e.target.value })} />
            </Field>
            <Field label="Phone hours" help="Beside the number, like “Mon–Fri, 8 AM–5 PM Arizona time”.">
              <TextInput value={s.contact.hours} maxLength={FRONT_LIMITS.line} onChange={(e) => contact({ hours: e.target.value })} />
            </Field>
            <Field label="Open now from" help="A business calendar says Open now or Closed now beside the number.">
              <Select value={s.contact.calendar_id ?? ""} onChange={(e) => contact({ calendar_id: e.target.value ? Number(e.target.value) : null })}>
                <option value="">Don&apos;t show</option>
                {data.calendars.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.timezone})
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Urgent line" help="A line after the hours, like “Sites down: 24/7”.">
              <TextInput value={s.contact.urgent} maxLength={FRONT_LIMITS.line} onChange={(e) => contact({ urgent: e.target.value })} />
            </Field>
          </div>
        </Card>

        <Card id="portal-status" className="scroll-mt-6" title="Status line" description="One line under the Help Center's search: how your services are doing, in words.">
          <Segmented<StatusMode>
            label="Status line"
            value={s.status.mode}
            onChange={(v) => status({ mode: v })}
            options={[
              { value: "off", label: "Off" },
              { value: "manual", label: "Manual" },
              { value: "auto", label: "From a status page" },
            ]}
            className="flex-wrap"
          />
          {s.status.mode !== "off" && (
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="Status page" help="Where the line links. Optional." error={fieldErr.page_url}>
                <TextInput type="url" value={s.status.page_url} maxLength={FRONT_LIMITS.url} placeholder="https://status.example.com" onChange={(e) => status({ page_url: e.target.value })} />
              </Field>
              <Field label={s.status.mode === "auto" ? "When the page can't be read" : "State"} help={s.status.mode === "auto" ? "The state shown if the status page doesn't answer in time." : undefined}>
                <Select value={s.status.state} onChange={(e) => status({ state: e.target.value as StatusState })}>
                  {STATUS_STATES.map((st) => (
                    <option key={st} value={st}>
                      {STATE_LABEL[st]}: {STATUS_TEXT[st]}
                    </option>
                  ))}
                </Select>
              </Field>
              {s.status.mode === "auto" && (
                <Field
                  label="Status JSON address"
                  help="A public Atlassian Statuspage address ending in /api/v2/status.json. Read by the server, never by visitors' browsers."
                  error={fieldErr.api_url}
                  className="sm:col-span-2"
                >
                  <TextInput type="url" value={s.status.api_url} maxLength={FRONT_LIMITS.url} placeholder="https://status.example.com/api/v2/status.json" onChange={(e) => status({ api_url: e.target.value })} />
                </Field>
              )}
            </div>
          )}
          {preview && !dirty && (
            <p className="mt-4 flex flex-wrap items-center gap-2 text-sm text-slate-600" data-testid="status-preview">
              <span className="text-slate-500">Showing now:</span>
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-900">
                <PreviewIcon className="h-4 w-4 text-compass-600" aria-hidden />
                {preview.text}
              </span>
              {preview.fallback && <span className="text-slate-500">(the status page couldn&apos;t be read, so this is your manual state)</span>}
            </p>
          )}
        </Card>
      </div>
      <SaveRow dirty={dirty} busy={busy} onSave={save} label="Save contact and status" />
    </>
  );
}
