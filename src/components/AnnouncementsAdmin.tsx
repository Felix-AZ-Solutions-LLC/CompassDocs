"use client";

// Compose and manage organization announcements. Posting always puts the
// message on every user's dashboard; email (everyone or selected groups) and
// chat webhooks are optional extra deliveries chosen per post.

import { useEffect, useRef, useState } from "react";
import { buttonClass } from "@/components/Button";
import { confirmDialog } from "@/components/Dialog";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Megaphone, TriangleAlert, Siren, Archive, ArchiveRestore, Trash2, Plus } from "lucide-react";
import { useFormatDate } from "./SettingsProvider";
import { PageHeader } from "@/components/PageHeader";
import { controlClass, SectionEmpty, SELECT_EXTRA } from "@/components/form";
import { EntityPicker } from "@/components/EntityPicker";
import { MoreMenu } from "@/components/MoreMenu";
import { toast } from "@/components/Toasts";
import { toastUndo } from "@/components/toast-undo";
import { useAction } from "@/lib/use-action";

interface AnnouncementRow {
  id: number;
  title: string;
  body: string;
  level: "info" | "warning" | "critical";
  author_name: string;
  created_at: string;
  expires_at: string | null;
  archived_at: string | null;
  dismissed_count: number;
}

interface GroupLite {
  id: number;
  name: string;
  member_count: number;
}

const field = controlClass(false);

const LEVELS = [
  { value: "info", label: "Info", icon: <Megaphone className="h-3.5 w-3.5" />, cls: "border-compass-400 bg-compass-50 text-compass-700 dark:text-compass-300" },
  { value: "warning", label: "Warning", icon: <TriangleAlert className="h-3.5 w-3.5" />, cls: "border-amber-400 bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300" },
  { value: "critical", label: "Critical", icon: <Siren className="h-3.5 w-3.5" />, cls: "border-red-400 bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300" },
] as const;

export function AnnouncementsAdmin({
  initial,
  groups,
  smtpReady,
  webhookCount,
}: {
  initial: AnnouncementRow[];
  groups: GroupLite[];
  smtpReady: boolean;
  webhookCount: number;
}) {
  const router = useRouter();
  const fmt = useFormatDate();
  const [rows, setRows] = useState(initial);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [level, setLevel] = useState<"info" | "warning" | "critical">("info");
  const [expiresDays, setExpiresDays] = useState(0);
  const [emailMode, setEmailMode] = useState<"none" | "all" | "groups">("none");
  const [groupIds, setGroupIds] = useState<number[]>([]);
  const [toWebhooks, setToWebhooks] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [composing, setComposing] = useState(false);
  const titleField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (composing) titleField.current?.focus();
  }, [composing]);
  const { run, isBusy } = useAction();

  async function reload() {
    const res = await fetch("/api/admin/announcements");
    if (res.ok) setRows((await res.json()).announcements);
    router.refresh();
  }

  async function post() {
    setBusy(true);
    setError("");
    const res = await fetch("/api/admin/announcements", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title,
        body: message,
        level,
        expires_days: expiresDays || undefined,
        email_mode: emailMode,
        email_group_ids: emailMode === "groups" ? groupIds : [],
        notify_webhooks: toWebhooks,
      }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setError(data?.error || "Could not post the announcement.");
      return;
    }
    setTitle("");
    setMessage("");
    setLevel("info");
    setExpiresDays(0);
    setEmailMode("none");
    setGroupIds([]);
    setToWebhooks(false);
    setComposing(false);
    toast(
      "ok",
      `Posted to every dashboard${data.emailed ? ` and emailed to ${data.emailed} ${data.emailed === 1 ? "person" : "people"}` : ""}.`
    );
    await reload();
  }

  // reload() refreshes the route itself, so these pass refresh: false.
  async function setArchived(row: AnnouncementRow, archived: boolean) {
    const send = (to: boolean) =>
      fetch(`/api/admin/announcements/${row.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ archived: to }),
      });
    const ok = await run(
      row.id,
      () => send(archived),
      {
        fallback: archived ? "Couldn't archive the announcement." : "Couldn't restore the announcement.",
        refresh: false,
      }
    );
    if (!ok) return;
    if (archived) {
      toastUndo(`"${row.title}" is off every dashboard.`, () => send(false), {
        done: "Back on the dashboards.",
        fallback: "Couldn't restore the announcement.",
        refresh: false,
        after: reload,
      });
    } else toast("ok", `"${row.title}" is back on the dashboards.`);
    await reload();
  }

  async function remove(row: AnnouncementRow) {
    if (
      !(await confirmDialog({
        title: `Delete "${row.title}"?`,
        body: "It disappears from all dashboards.",
        confirmLabel: "Delete",
        danger: true,
      }))
    )
      return;
    const ok = await run(
      row.id,
      () => fetch(`/api/admin/announcements/${row.id}`, { method: "DELETE" }),
      { fallback: "Couldn't delete the announcement.", refresh: false }
    );
    if (ok) await reload();
  }

  const now = Date.now();
  const status = (r: AnnouncementRow) =>
    r.archived_at
      ? { label: "Archived", cls: "bg-slate-100 text-slate-500" }
      : r.expires_at && new Date(r.expires_at).getTime() < now
        ? { label: "Expired", cls: "bg-slate-100 text-slate-500" }
        : { label: "Live", cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300" };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<Megaphone />}
        title="Announcements"
        subtitle="Post a message to every user's dashboard. Optionally, also send it by email (to everyone or to selected groups) and to your chat webhooks — the dashboard message always shows for all users either way."
        className=""
        actions={
          !composing && (
            <button type="button" onClick={() => setComposing(true)} className={buttonClass("primary")}>
              <Plus className="h-4 w-4" aria-hidden /> New announcement
            </button>
          )
        }
      />

      {/* Compose: behind the button, the list comes first */}
      {composing && (
      <div className="rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
        <h2 className="mb-3 font-semibold text-slate-900">New announcement</h2>
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-500">Title</span>
            <input ref={titleField} value={title} onChange={(e) => setTitle(e.target.value)} className={field} placeholder="Scheduled maintenance this Saturday" maxLength={150} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-500">Message</span>
            <textarea value={message} onChange={(e) => setMessage(e.target.value)} className={`${field} min-h-28`} placeholder="What does everyone need to know?" maxLength={4000} />
          </label>

          <div className="flex flex-wrap items-end gap-6">
            <div>
              <span className="mb-1 block text-xs font-medium text-slate-500">Severity</span>
              <div className="flex gap-2">
                {LEVELS.map((l) => (
                  <button
                    key={l.value}
                    type="button"
                    onClick={() => setLevel(l.value)}
                    className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium ${
                      level === l.value ? l.cls : "border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {l.icon}
                    {l.label}
                  </button>
                ))}
              </div>
            </div>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-500">Auto-hide after</span>
              <select value={expiresDays} onChange={(e) => setExpiresDays(Number(e.target.value))} className={`${field} ${SELECT_EXTRA}`}>
                <option value={0}>Never (until archived)</option>
                <option value={1}>1 day</option>
                <option value={3}>3 days</option>
                <option value={7}>1 week</option>
                <option value={14}>2 weeks</option>
                <option value={30}>30 days</option>
              </select>
            </label>
          </div>

          {/* Delivery */}
          <fieldset className="rounded-lg border border-slate-100 bg-slate-50/60 p-3">
            <legend className="px-1 text-xs font-medium text-slate-500">
              Also deliver (optional)
            </legend>
            <div className="space-y-1.5 text-sm">
              <label className="flex cursor-pointer items-center gap-2">
                <input type="radio" name="email_mode" checked={emailMode === "none"} onChange={() => setEmailMode("none")} className="accent-compass-600" />
                No email — dashboard only
              </label>
              <label className={`flex items-center gap-2 ${smtpReady ? "cursor-pointer" : "opacity-50"}`}>
                <input type="radio" name="email_mode" disabled={!smtpReady} checked={emailMode === "all"} onChange={() => setEmailMode("all")} className="accent-compass-600" />
                Email everyone (all active accounts)
              </label>
              <label className={`flex items-center gap-2 ${smtpReady && groups.length > 0 ? "cursor-pointer" : "opacity-50"}`}>
                <input type="radio" name="email_mode" disabled={!smtpReady || groups.length === 0} checked={emailMode === "groups"} onChange={() => setEmailMode("groups")} className="accent-compass-600" />
                Email selected groups only
              </label>
              {emailMode === "groups" && (
                <div className="ml-6 max-w-xl pt-1">
                  <EntityPicker
                    label="Groups"
                    options={groups.map((g) => ({
                      id: g.id,
                      label: g.name,
                      sublabel: `${g.member_count} member${g.member_count === 1 ? "" : "s"}`,
                    }))}
                    value={groupIds}
                    onChange={setGroupIds}
                    placeholder="Search groups…"
                  />
                </div>
              )}
              {!smtpReady && (
                <p className="notice-warn rounded-lg border px-3 py-2 text-xs">
                  Email isn't set up yet — the two email deliveries above stay disabled until it is.{" "}
                  <Link href="/admin/notifications/email" className="font-medium underline">Set up email</Link>
                </p>
              )}
              <label className={`flex items-center gap-2 pt-1 ${webhookCount > 0 ? "cursor-pointer" : "opacity-50"}`}>
                <input type="checkbox" disabled={webhookCount === 0} checked={toWebhooks} onChange={(e) => setToWebhooks(e.target.checked)} className="accent-compass-600" />
                Send to chat webhooks
                <span className="text-xs text-slate-500">
                  {webhookCount > 0
                    ? `${webhookCount} channel${webhookCount === 1 ? "" : "s"} subscribed to announcements`
                    : "no channels subscribe to the announcement event yet"}
                </span>
              </label>
            </div>
          </fieldset>

          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex gap-2">
            <button
              onClick={post}
              disabled={busy || !title.trim() || !message.trim()}
              className={buttonClass("primary")}
            >
              {busy ? "Posting…" : "Post announcement"}
            </button>
            <button
              type="button"
              onClick={() => {
                setComposing(false);
                setError("");
              }}
              disabled={busy}
              className={buttonClass("ghost")}
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
      )}

      {/* History */}
      <div className="rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
        <h2 className="mb-3 font-semibold text-slate-900">Posted</h2>
        {rows.length === 0 ? (
          <SectionEmpty action={composing ? undefined : { label: "Write your first announcement", onClick: () => setComposing(true) }}>Nothing posted yet.</SectionEmpty>
        ) : (
          <ul className="divide-y divide-slate-100">
            {rows.map((r) => {
              const s = status(r);
              return (
                <li key={r.id} className="flex items-start gap-3 py-3 text-sm">
                  <span className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${s.cls}`}>
                    {s.label}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-slate-800">{r.title}</p>
                    <p className="mt-0.5 line-clamp-2 whitespace-pre-line text-xs text-slate-500">{r.body}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {r.level} · {r.author_name} · {fmt.dateTime(r.created_at)}
                      {r.expires_at && ` · hides ${fmt.date(r.expires_at)}`}
                      {r.dismissed_count > 0 && ` · dismissed by ${r.dismissed_count}`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setArchived(r, !r.archived_at)}
                    disabled={isBusy(r.id)}
                    aria-label={`${r.archived_at ? "Restore" : "Archive"} ${r.title}`}
                    data-tt={r.archived_at ? "Put it back on every dashboard" : "Take it off every dashboard"}
                    className={buttonClass("secondary", "sm")}
                  >
                    {r.archived_at ? <ArchiveRestore className="h-3.5 w-3.5" aria-hidden /> : <Archive className="h-3.5 w-3.5" aria-hidden />}
                    {r.archived_at ? "Restore" : "Archive"}
                  </button>
                  <MoreMenu
                    name={r.title}
                    disabled={isBusy(r.id)}
                    items={[{ key: "delete", label: "Delete…", icon: <Trash2 />, danger: true, onClick: () => remove(r) }]}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
