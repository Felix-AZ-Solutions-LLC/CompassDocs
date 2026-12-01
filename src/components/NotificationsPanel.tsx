"use client";

// Account → Notifications: the personal master switch for subscription
// emails, plus every space the user follows (directly or via a group).

import { useState } from "react";
import { chipClass } from "@/components/Chip";
import { buttonClass } from "@/components/Button";
import { Field, TextInput } from "@/components/form";
import { Button } from "@/components/Button";
import Link from "next/link";
import { BellOff, BellRing, Send, UsersRound } from "lucide-react";
import { toast } from "./Toasts";
import { TestResult, type TestOutcome } from "./TestResult";
import { webhookService } from "@/lib/personal-webhook";

type Sub = {
  space_id: number;
  name: string;
  slug: string;
  icon: string;
  state: "subscribed" | "muted" | null;
  via_group: boolean;
};

export function NotificationsPanel({
  initialEnabled,
  initialDigest = false,
  email,
  initialSubs,
  initialWebhook = "",
  emailSwitches = true,
}: {
  initialEnabled: boolean;
  initialDigest?: boolean;
  email: string;
  initialSubs: Sub[];
  initialWebhook?: string;
  /** The subscription-email and weekly-digest switches (1.19.0: rows of the preferences matrix instead). */
  emailSwitches?: boolean;
}) {
  const [enabled, setEnabled] = useState(initialEnabled);
  const [digest, setDigest] = useState(initialDigest);
  const [subs, setSubs] = useState<Sub[]>(initialSubs);
  const [busy, setBusy] = useState(false);

  async function toggleMaster(on: boolean) {
    setBusy(true);
    const res = await fetch("/api/account/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email_notifications: on }),
    });
    setBusy(false);
    if (res.ok) setEnabled(on);
    // The checkbox springs back on failure — say why, or it looks like the
    // click simply didn't register.
    else
      toast(
        "error",
        (await res.json().catch(() => ({})))?.error || "Couldn't change your email setting."
      );
  }

  async function toggleDigest(on: boolean) {
    setBusy(true);
    const res = await fetch("/api/account/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ weekly_digest: on }),
    });
    setBusy(false);
    if (res.ok) setDigest(on);
    else
      toast(
        "error",
        (await res.json().catch(() => ({})))?.error || "Couldn't change the weekly digest setting."
      );
  }

  async function setSub(s: Sub, action: "subscribe" | "mute" | "clear") {
    const res = await fetch(`/api/spaces/${s.space_id}/subscription`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    if (!res.ok) {
      toast(
        "error",
        (await res.json().catch(() => ({})))?.error || "Couldn't update that subscription."
      );
      return;
    }
    const next = (await res.json()).state as Sub["state"];
    setSubs((prev) =>
      prev
        .map((x) => (x.space_id === s.space_id ? { ...x, state: next } : x))
        // Direct-only subscriptions vanish from the list once cleared.
        .filter((x) => x.state !== null || x.via_group)
    );
  }

  return (
    <div className="space-y-4">
      {emailSwitches && (
      <div className="rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            checked={enabled}
            disabled={busy}
            onChange={(e) => toggleMaster(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-compass-600"
          />
          <span>
            <span className="font-medium text-slate-900">Email me about my subscriptions</span>
            <span className="block text-sm text-slate-500">
              {email
                ? `Sent to ${email} when a document in a subscribed space is published or updated.`
                : "Your account has no email address — ask an admin to add one."}
            </span>
          </span>
        </label>
        <label className="mt-3 flex cursor-pointer items-start gap-3 border-t border-slate-100 pt-3">
          <input
            type="checkbox"
            checked={digest}
            disabled={busy || !enabled}
            onChange={(e) => toggleDigest(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-compass-600"
          />
          <span>
            <span className="font-medium text-slate-900">Weekly digest</span>
            <span className="block text-sm text-slate-500">
              A Monday-morning summary: what changed in your subscribed spaces, reviews to
              handle, and the week&apos;s most-read documents. Only sent when there&apos;s
              something to report.
            </span>
          </span>
        </label>
      </div>
      )}

      <ChatWebhookCard initial={initialWebhook} />

      <div className="rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
        <h3 className="mb-2 text-sm font-semibold text-slate-900">Subscribed spaces</h3>
        {subs.length === 0 ? (
          <p className="text-sm text-slate-500">
            You aren&apos;t subscribed to any spaces yet — open a space and click{" "}
            <strong>Subscribe</strong>.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {subs.map((s) => {
              const effective = s.state === "subscribed" || (s.via_group && s.state !== "muted");
              return (
                <li key={s.space_id} className="flex items-center gap-2.5 py-2">
                  <span className="text-lg">{s.icon}</span>
                  <Link
                    href={`/spaces/${s.slug}`}
                    className="font-medium text-slate-800 hover:text-compass-700"
                  >
                    {s.name}
                  </Link>
                  {s.via_group && (
                    <span
                      className={chipClass("info")}
                      data-tt="An admin subscribed one of your groups to this space."
                    >
                      <UsersRound className="h-3 w-3" /> via group
                    </span>
                  )}
                  <span className="ml-auto">
                    {effective ? (
                      <button
                        onClick={() => setSub(s, s.via_group ? "mute" : "clear")}
                        className={buttonClass("secondary", "sm")}
                      >
                        <BellOff className="h-3 w-3" /> {s.via_group ? "Mute" : "Unsubscribe"}
                      </button>
                    ) : (
                      <button
                        onClick={() => setSub(s, "subscribe")}
                        className="inline-flex items-center gap-1 rounded-md border border-compass-200 bg-compass-50 px-2 py-1 text-xs font-medium text-compass-700 hover:bg-compass-100"
                      >
                        <BellRing className="h-3 w-3" /> Resubscribe
                      </button>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

/**
 * Your own chat webhook (1.24.0: Google Chat beside Slack and Teams, and a
 * Send test that tries the URL on screen before it is saved). Save toasts;
 * the test's answer stays as one status line under the field.
 */
function ChatWebhookCard({ initial }: { initial: string }) {
  const [url, setUrl] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState<"" | "save" | "test">("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<TestOutcome | null>(null);
  const dirty = url.trim() !== saved.trim();

  async function save() {
    setBusy("save");
    setError("");
    const res = await fetch("/api/account/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notify_webhook_url: url.trim() }),
    });
    setBusy("");
    if (!res.ok) {
      setError((await res.json().catch(() => null))?.error || "Couldn't save the webhook.");
      return;
    }
    setSaved(url.trim());
    toast("ok", url.trim() ? `Your notifications now go to ${webhookService(url.trim())} too.` : "Chat webhook turned off.");
  }

  async function test() {
    setBusy("test");
    setError("");
    setResult(null);
    const res = await fetch("/api/account/notifications/webhook-test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: url.trim() }),
    });
    setBusy("");
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data?.error || "Couldn't send the test.");
      return;
    }
    setResult({ ok: Boolean(data.ok), message: String(data.message ?? "") });
  }

  return (
    <div id="chat-webhook" className="scroll-mt-6 rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
      <h3 className="mb-1 text-sm font-semibold text-slate-900">Chat webhook</h3>
      <p className="mb-3 text-sm text-slate-500">
        Paste a Google Chat, Slack or Teams incoming-webhook URL and your notifications are also posted there, handy for a space of your own.
        Leave it empty to turn this off.
      </p>
      <Field
        label="Webhook URL"
        error={error || undefined}
        help="Google Chat: in a space, open Apps & integrations, then Webhooks, and add one. Its URL starts with https://chat.googleapis.com/v1/spaces/."
      >
        <TextInput
          type="url"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            setResult(null);
            setError("");
          }}
          placeholder="https://chat.googleapis.com/v1/spaces/…"
          spellCheck={false}
          autoComplete="off"
          data-testid="chat-webhook-url"
        />
      </Field>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button onClick={() => void save()} busy={busy === "save"} disabled={!!busy || !dirty}>
          Save
        </Button>
        <Button variant="secondary" icon={<Send />} onClick={() => void test()} busy={busy === "test"} disabled={!!busy || !url.trim()}>
          Send test
        </Button>
        {dirty && <span className="text-xs ink-warn">Unsaved changes</span>}
      </div>
      <TestResult result={result} className="mt-3" />
    </div>
  );
}
