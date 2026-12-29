"use client";

// Settings › Notifications: outgoing webhooks to chat platforms (Webex, Teams,
// Slack, Google Chat since 1.24.0, generic JSON) for approval-workflow
// events. URLs are write-only — they embed the channel secret — so the list
// shows a masked preview. A row's Test leaves its answer under the row
// (components/TestResult) until the next test.

import { useState } from "react";
import { Plus, Power, Trash2 } from "lucide-react";
import { chipClass } from "@/components/Chip";
import { buttonClass } from "@/components/Button";
import { confirmDialog } from "@/components/Dialog";
import { toast } from "@/components/Toasts";
import { toastUndo } from "@/components/toast-undo";
import { MoreMenu } from "@/components/MoreMenu";
import { useAction } from "@/lib/use-action";
import { Field, SectionEmpty, Select, TextInput } from "@/components/form";
import { EntityPicker } from "@/components/EntityPicker";
import { useFormatDate } from "./SettingsProvider";
import { TestResult, type TestOutcome } from "./TestResult";

/** A platform's short name for chips and sentences ("Google Chat", "Teams"). */
function platformName(format: string): string {
  if (format === "google_chat") return "Google Chat";
  if (format === "generic") return "Generic";
  return FORMATS.find((f) => f.value === format)?.label.split(" ")[0] || format;
}

/** What a Test answered, as the row's status line: the delivery's own result ("ok (200)", "failed (HTTP 404)"). */
function testOutcome(format: string, status: string): TestOutcome {
  const ok = status.startsWith("ok");
  return { ok, message: ok ? `${platformName(format)} accepted the test message: ${status}.` : `The test message didn't arrive: ${status}.` };
}

/** Where a platform's incoming webhook comes from, under the URL field. */
const URL_HELP: Record<string, string> = {
  google_chat: "In the Google Chat space: Apps & integrations, then Webhooks, then Add webhook. Copy its URL, which ends in /messages?key=…&token=….",
  slack: "In Slack: create an app with Incoming Webhooks turned on, then Add New Webhook to Workspace.",
  teams: "In Teams: the channel's Workflows, “Post to a channel when a webhook request is received”.",
  webex: "In Webex: the Incoming Webhooks integration, then Connect, and copy the URL.",
  generic: "Any https endpoint: it receives JSON with the event, its title, a link and a text line.",
};

const FORMATS = [
  { value: "webex", label: "Webex (incoming webhook)" },
  { value: "teams", label: "Microsoft Teams (Workflows webhook)" },
  { value: "slack", label: "Slack (incoming webhook)" },
  { value: "google_chat", label: "Google Chat (incoming webhook)" },
  { value: "email", label: "Email (workspace email)" },
  { value: "generic", label: "Generic JSON" },
];

const EVENTS = [
  { value: "change_request.submitted", label: "Change submitted for review" },
  { value: "change_request.approved", label: "Change approved" },
  { value: "change_request.rejected", label: "Change rejected" },
  { value: "document.published", label: "Document published" },
  { value: "suggestion.created", label: "Suggestion left" },
  { value: "announcement.posted", label: "Announcement posted" },
];

// Read-confirmation events (H3, 1.14.0), offered under a "Compliance" heading
// only while policy_ack is licensed (the page passes `licensed`); a hook that
// already carries one still shows its label. Counts and titles only.
const POLICY_EVENTS = [
  { value: "policy.requested", label: "Read confirmation requested" },
  { value: "policy.deadline_approaching", label: "Confirmation deadline approaching" },
  { value: "policy.escalated", label: "Confirmations overdue" },
  { value: "policy.weekly_summary", label: "Compliance summary" },
  { value: "policy.retired", label: "Policy retired" },
];

const ALL_EVENTS = [...EVENTS, ...POLICY_EVENTS];

interface HookView {
  id: number;
  name: string;
  url_preview: string;
  format: string;
  events: string[];
  space_ids: number[];
  enabled: boolean;
  last_sent_at: string | null;
  last_status: string | null;
}

interface SpaceLite {
  id: number;
  name: string;
}

export function WebhooksPanel({
  initial,
  spaces = [],
  licensed = false,
}: {
  initial: HookView[];
  spaces?: SpaceLite[];
  /** policy_ack licensed: the five compliance events are offered. */
  licensed?: boolean;
}) {
  const fmt = useFormatDate();
  const [hooks, setHooks] = useState(initial);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [format, setFormat] = useState("webex");
  const [events, setEvents] = useState<string[]>(["change_request.submitted"]);
  const [spaceIds, setSpaceIds] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const { run, isBusy } = useAction();
  const [testResult, setTestResult] = useState<Record<number, TestOutcome | "sending">>({});

  async function reload() {
    const res = await fetch("/api/admin/webhooks");
    if (res.ok) setHooks((await res.json()).webhooks);
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await fetch("/api/admin/webhooks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, url, format, events, space_ids: spaceIds }),
    });
    setBusy(false);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast("error", data?.error || "Could not add the webhook.");
      return;
    }
    setHooks(data.webhooks);
    setName("");
    setUrl("");
    setAdding(false);
    toast("ok", "Webhook added.");
  }

  async function test(h: HookView) {
    setTestResult((r) => ({ ...r, [h.id]: "sending" }));
    const res = await fetch(`/api/admin/webhooks/${h.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "test" }),
    });
    const data = await res.json().catch(() => ({}));
    setTestResult((r) => ({ ...r, [h.id]: testOutcome(h.format, String(data?.status || (res.ok ? "unknown" : `failed (HTTP ${res.status})`))) }));
    reload();
  }

  async function toggle(h: HookView) {
    const send = (enabled: boolean) =>
      fetch(`/api/admin/webhooks/${h.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
    const name = h.name || "The webhook";
    const ok = await run(h.id, () => send(!h.enabled), {
      fallback: h.enabled ? "Couldn't disable the webhook." : "Couldn't enable the webhook.",
      refresh: false,
    });
    if (!ok) return;
    if (h.enabled) {
      toastUndo(`${name} is off. It gets no messages until you enable it.`, () => send(true), {
        done: `${name} is on again.`,
        fallback: "Couldn't enable the webhook.",
        refresh: false,
        after: reload,
      });
    } else toast("ok", `${name} is on.`);
    await reload();
  }

  async function remove(h: HookView) {
    if (!(await confirmDialog({ title: h.name ? `Delete the webhook "${h.name}"?` : "Delete this webhook?", confirmLabel: "Delete", danger: true }))) return;
    const ok = await run(h.id, () => fetch(`/api/admin/webhooks/${h.id}`, { method: "DELETE" }), {
      fallback: "Couldn't delete the webhook.",
      ok: "Webhook deleted.",
      refresh: false,
    });
    if (ok) await reload();
  }

  const eventCheck = (ev: { value: string; label: string }) => (
    <label key={ev.value} className="flex items-center gap-2">
      <input
        type="checkbox"
        checked={events.includes(ev.value)}
        onChange={(e) => setEvents(e.target.checked ? [...events, ev.value] : events.filter((x) => x !== ev.value))}
      />
      {ev.label}
    </label>
  );

  return (
    <div id="webhooks" className="max-w-3xl scroll-mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-slate-900">Webhooks</h2>
        {!adding && (
          <button type="button" onClick={() => setAdding(true)} className={buttonClass("primary")}>
            <Plus className="h-4 w-4" aria-hidden /> Add a webhook
          </button>
        )}
      </div>
      <p className="mb-4 text-sm text-slate-500">
        Send approval-workflow events to your chat tools or by email. Create an incoming webhook
        in Webex, Teams (via Workflows), Slack or Google Chat — or set up email under the Email tab
        and add an email channel.
      </p>

      {adding && (
      <form onSubmit={add} aria-label="Add a webhook" className="rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name">
            <TextInput value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder="#doc-reviews channel" maxLength={80} />
          </Field>
          <Field label="Platform">
            <Select value={format} onChange={(e) => setFormat(e.target.value)}>
              {FORMATS.map((f) => (
                <option key={f.value} value={f.value}>{f.label}</option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="mt-3">
          <Field
            label={
              format === "email" ? (
                <>Recipients <span className="text-slate-500">(comma-separated addresses)</span></>
              ) : (
                <>Webhook URL <span className="text-slate-500">(stored write-only — shown masked afterwards)</span></>
              )
            }
          >
            <TextInput
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder={format === "email" ? "approvers@acme.com, docs-team@acme.com" : format === "google_chat" ? "https://chat.googleapis.com/v1/spaces/…/messages?key=…&token=…" : "https://…"}
              spellCheck={false}
            />
          </Field>
          {URL_HELP[format] && <p className="mt-1 text-xs text-slate-500" data-testid="webhook-url-help">{URL_HELP[format]}</p>}
        </div>
        <div className="mt-3 flex flex-wrap gap-4 text-sm text-slate-600">
          {EVENTS.map(eventCheck)}
        </div>
        {licensed && (
          <div className="mt-3">
            <span className="mb-1 block text-xs font-medium text-slate-500">Compliance</span>
            <div className="flex flex-wrap gap-4 text-sm text-slate-600">{POLICY_EVENTS.map(eventCheck)}</div>
            <span className="mt-1 block text-xs text-slate-500">
              Counts and policy titles only, never the names of people. Scope the hook to a space to keep private
              policies out of a shared channel.
            </span>
          </div>
        )}
        {spaces.length > 0 && (
          // The Field recipe without its <label>: a picker holds several
          // controls, so the caption is a span and the picker names itself.
          <div className="mt-3 max-w-xl">
            <span className="mb-1 block text-xs font-medium text-slate-500">Only for these spaces</span>
            <EntityPicker
              label="Spaces"
              options={spaces.map((sp) => ({ id: sp.id, label: sp.name }))}
              value={spaceIds}
              onChange={setSpaceIds}
              placeholder="All spaces — type to limit…"
            />
            <span className="mt-1 block text-xs text-slate-500">Leave empty for all spaces.</span>
          </div>
        )}
        <div className="mt-4 flex items-center gap-3">
          <button type="submit" disabled={busy || !url} className={buttonClass("primary")}>
            {busy ? "Adding…" : "Add webhook"}
          </button>
          <button type="button" onClick={() => setAdding(false)} disabled={busy} className={buttonClass("ghost")}>
            Cancel
          </button>
        </div>
      </form>
      )}

      <ul className="mt-4 space-y-2">
        {hooks.length === 0 && (
          <li>
            <SectionEmpty action={adding ? undefined : { label: "Add your first webhook", onClick: () => setAdding(true) }}>No webhooks yet.</SectionEmpty>
          </li>
        )}
        {hooks.map((h) => (
          <li key={h.id} className="rounded-xl border border-slate-200 bg-surface p-3 shadow-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-slate-800">{h.name || "Unnamed"}</span>
              <span className={chipClass("neutral")}>{platformName(h.format)}</span>
              {!h.enabled && (
                <span className={chipClass("warn")}>off</span>
              )}
              <span className="min-w-0 flex-1 truncate text-xs text-slate-500">{h.url_preview}</span>
              <button onClick={() => test(h)} disabled={testResult[h.id] === "sending"} className={buttonClass("secondary", "sm")}>
                {testResult[h.id] === "sending" ? "Sending…" : "Test"}
              </button>
              <MoreMenu
                name={h.name || "this webhook"}
                disabled={isBusy(h.id)}
                items={[
                  { key: "enabled", label: h.enabled ? "Disable" : "Enable", icon: <Power />, onClick: () => toggle(h) },
                  { key: "delete", label: "Delete…", icon: <Trash2 />, danger: true, onClick: () => remove(h) },
                ]}
              />
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {h.events.map((ev) => ALL_EVENTS.find((x) => x.value === ev)?.label || ev).join(" · ")}
              {h.space_ids.length > 0 && (
                <>
                  {" — spaces: "}
                  {h.space_ids.map((id) => spaces.find((sp) => sp.id === id)?.name || `#${id}`).join(", ")}
                </>
              )}
              {h.last_sent_at && (
                <>
                  {" — last delivery "}
                  {fmt.dateTime(h.last_sent_at)}:{" "}
                  <span className={h.last_status?.startsWith("ok") ? "text-emerald-600" : "text-red-500"}>
                    {h.last_status}
                  </span>
                </>
              )}
            </div>
            {testResult[h.id] && testResult[h.id] !== "sending" && <TestResult result={testResult[h.id] as TestOutcome} className="mt-2" />}
          </li>
        ))}
      </ul>
    </div>
  );
}
