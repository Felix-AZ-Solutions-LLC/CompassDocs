"use client";

// The people who write announcements (1.29.11): what is live first, what is
// scheduled and what is past behind their own tabs, and the form behind a
// button (components/news/AnnouncementForm). The list and the form that is
// open are in the address.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, CalendarX2, EyeOff, Mail, Megaphone, Pencil, Plus, Send, Siren, Trash2, TriangleAlert } from "lucide-react";
import { buttonClass } from "@/components/Button";
import { Chip } from "@/components/Chip";
import { confirmDialog } from "@/components/Dialog";
import { SectionEmpty } from "@/components/form";
import { MoreMenu, type MoreMenuEntry } from "@/components/MoreMenu";
import { AnnouncementForm, type GroupLite } from "@/components/news/AnnouncementForm";
import { askThenSend } from "@/components/news/ask-emails";
import { NewsTabs } from "@/components/news/NewsTabs";
import { PageHeader } from "@/components/PageHeader";
import { Segmented } from "@/components/Segmented";
import { useFormatDate } from "@/components/SettingsProvider";
import { toast } from "@/components/Toasts";
import { toastUndo } from "@/components/toast-undo";
import { peopleWord, standingOf, type AnnouncementRow, type AnnouncementStanding } from "@/lib/announcements-shared";
import { newsExcerpt } from "@/lib/light-markdown";
import { useAction } from "@/lib/use-action";
import { flag, oneOf, openRow, useListParam } from "@/lib/use-list-state";

const ICON = {
  info: <Megaphone className="text-compass-600" />,
  warning: <TriangleAlert className="text-amber-600 dark:text-amber-400" />,
  critical: <Siren className="text-red-600 dark:text-red-400" />,
};
const EMPTY: Record<AnnouncementStanding, string> = {
  live: "Nothing is on the dashboards now.",
  scheduled: "Nothing is scheduled.",
  past: "Nothing here yet. What leaves the dashboards is kept here.",
};

export function AnnouncementsAdmin({
  initial,
  groups,
  mailReady,
  webhookCount,
  newsletters,
}: {
  initial: AnnouncementRow[];
  groups: GroupLite[];
  mailReady: boolean;
  webhookCount: number;
  /** Shows the Newsletters tab. */
  newsletters: boolean;
}) {
  const router = useRouter();
  const [rows, setRows] = useState(initial);
  const [writing, setWriting] = useListParam("new", flag(), { clears: ["edit"] });
  const [editing, setEditing] = useListParam("edit", openRow(), { clears: ["new"] });
  const [show, setShow] = useListParam("show", oneOf(["live", "scheduled", "past"], "live"));
  const { run, isBusy } = useAction();

  async function reload() {
    const res = await fetch("/api/admin/announcements").catch(() => null);
    if (res?.ok) setRows((await res.json()).announcements);
    router.refresh();
  }
  const open = editing === null ? undefined : rows.find((r) => r.id === editing);
  const close = () => {
    setWriting(false);
    setEditing(null);
  };
  const edit = (id: number) => {
    setWriting(false);
    setEditing(id);
  };
  const compose = () => {
    setEditing(null);
    setWriting(true);
  };

  const patch = (r: AnnouncementRow, body: unknown) => fetch(`/api/admin/announcements/${r.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const send = (r: AnnouncementRow, body: unknown) => fetch(`/api/admin/announcements/${r.id}/send`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  /** A change with Undo. reload() refreshes the route itself, so refresh: false. */
  async function change(r: AnnouncementRow, to: unknown, back: unknown, said: string, undone: string) {
    if (!(await run(r.id, () => patch(r, to), { fallback: "Couldn't change the announcement.", refresh: false }))) return void reload();
    toastUndo(said, () => patch(r, back), { done: undone, fallback: "Couldn't undo that.", refresh: false, after: reload });
    await reload();
  }

  async function postNow(r: AnnouncementRow) {
    if (!r.send_email) {
      await run(r.id, () => send(r, { action: "post" }), { fallback: "Couldn't post it.", ok: "Posted to the dashboards.", refresh: false });
      return void reload();
    }
    const res = await fetch(`/api/admin/announcements/reach?audience=${r.audience}${r.audience === "groups" ? `&groups=${r.groups.map((g) => g.id).join(",")}` : ""}`).catch(() => null);
    if (!res?.ok) return toast("error", "Couldn't count who would get the email. Nothing was sent: try again.");
    const done = await askThenSend({
      count: (await res.json()).emails,
      about: `"${r.title}" goes to each of them once, and to the dashboards, now instead of when it was scheduled.`,
      confirmLabel: "Post and email",
      send: (people) => send(r, { action: "post", email_people: people }),
    });
    if (done.ok) toast("ok", `Posted, and emailed to ${peopleWord(done.data.emailed)}.`);
    else if (!done.canceled) toast("error", done.error);
    await reload();
  }

  async function remove(r: AnnouncementRow) {
    const ok = await confirmDialog({
      title: `Delete "${r.title}"?`,
      body: r.state === "scheduled" ? "It won't be posted. This can't be undone." : "It goes from every dashboard and from News, and can't be brought back. Take it down instead to keep it here.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    if (await run(r.id, () => fetch(`/api/admin/announcements/${r.id}`, { method: "DELETE" }), { fallback: "Couldn't delete the announcement.", refresh: false })) {
      if (editing === r.id) close();
      await reload();
    }
  }

  function actions(r: AnnouncementRow): MoreMenuEntry[] {
    const where = standingOf(r);
    const down = { archived: true };
    const up = { archived: false };
    return [
      where === "scheduled" && { key: "now", label: r.send_email ? "Post now…" : "Post now", icon: <Send />, onClick: () => postNow(r) },
      where === "live" && {
        key: "end",
        label: "Take off the dashboards",
        icon: <EyeOff />,
        tt: "It stays in News",
        onClick: () => change(r, { ended: true }, { expires_at: r.expires_at }, `"${r.title}" is off the dashboards. It stays in News.`, "Back on the dashboards."),
      },
      where === "past" && !r.archived_at && {
        key: "again",
        label: "Show on the dashboards again",
        icon: <Megaphone />,
        onClick: () => change(r, { expires_at: null }, { expires_at: r.expires_at }, `"${r.title}" is on the dashboards again. Nobody was emailed.`, "Off the dashboards."),
      },
      r.mail.failed > 0 && {
        key: "retry",
        label: `Email the ${r.mail.failed} it couldn't reach`,
        icon: <Mail />,
        onClick: async () => {
          await run(r.id, () => send(r, { action: "retry" }), { fallback: "Couldn't send them.", ok: "Trying those emails again.", refresh: false });
          await reload();
        },
      },
      r.state === "scheduled" && !r.archived_at && { key: "cancel", label: "Cancel it", icon: <CalendarX2 />, onClick: () => change(r, down, up, `"${r.title}" won't be posted.`, "Scheduled again.") },
      r.state === "posted" && !r.archived_at && {
        key: "down",
        label: "Take down",
        icon: <Archive />,
        tt: "Off the dashboards and out of News",
        onClick: () => change(r, down, up, `"${r.title}" is off the dashboards and out of News.`, "Put back."),
      },
      r.state === "posted" && !!r.archived_at && { key: "up", label: "Put back", icon: <ArchiveRestore />, onClick: () => change(r, up, down, `"${r.title}" is back.`, "Taken down again.") },
      { key: "delete", label: "Delete…", icon: <Trash2 />, danger: true, onClick: () => remove(r) },
    ];
  }

  const of = (s: AnnouncementStanding) => rows.filter((r) => standingOf(r) === s);
  const live = of("live");
  const scheduled = of("scheduled").sort((a, b) => Date.parse(a.publish_at ?? "") - Date.parse(b.publish_at ?? ""));
  const past = of("past");
  const list = show === "scheduled" ? scheduled : show === "past" ? past : live;

  return (
    <div>
      <PageHeader
        icon={<Megaphone />}
        title="Announcements"
        subtitle="A message on the dashboards of everyone, or of the groups you choose. It can go by email too."
        className="mb-5"
        actions={
          !writing && (
            <button type="button" onClick={compose} className={buttonClass("primary")}>
              <Plus className="h-4 w-4" aria-hidden /> New announcement
            </button>
          )
        }
      />
      <NewsTabs announcements newsletters={newsletters} />
      <div className="space-y-6">
        {(writing || open) && (
          <AnnouncementForm
            key={open ? open.id : "new"}
            row={open}
            groups={groups}
            mailReady={mailReady}
            webhookCount={webhookCount}
            onCancel={close}
            onDone={(said) => {
              close();
              toast("ok", said);
              void reload();
            }}
          />
        )}
        <div className="space-y-3">
          <Segmented
            label="Show"
            value={show}
            onChange={setShow}
            options={[
              { value: "live", label: `Live (${live.length})` },
              { value: "scheduled", label: `Scheduled (${scheduled.length})` },
              { value: "past", label: `Past (${past.length})` },
            ]}
          />
          <div className="rounded-xl border border-slate-200 bg-surface px-4 py-1 shadow-xs">
            {list.length === 0 ? (
              <SectionEmpty className="py-3" action={rows.length === 0 && !writing ? { label: "Write your first announcement", onClick: compose } : undefined}>
                {EMPTY[show]}
              </SectionEmpty>
            ) : (
              <ul className="divide-y divide-slate-100" data-testid="announcement-list">
                {list.map((r) => (
                  <li key={r.id} className="flex items-start gap-3 py-3 text-sm">
                    <span className="mt-0.5 shrink-0 [&>svg]:h-4 [&>svg]:w-4" aria-hidden>
                      {ICON[r.level]}
                    </span>
                    <Row r={r} />
                    <button type="button" onClick={() => edit(r.id)} disabled={isBusy(r.id)} aria-label={`Edit ${r.title}`} className={buttonClass("secondary", "sm")}>
                      <Pencil className="h-3.5 w-3.5" aria-hidden />
                      <span className="max-sm:hidden">Edit</span>
                    </button>
                    <MoreMenu name={r.title} disabled={isBusy(r.id)} width="w-64" items={actions(r)} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Row({ r }: { r: AnnouncementRow }) {
  const fmt = useFormatDate();
  const where = standingOf(r);
  const m = r.mail;
  const facts = [
    r.audience === "all" ? "Everyone" : r.groups.map((g) => g.name).join(", ") || "Nobody: its groups were deleted",
    r.author_name,
    r.state === "scheduled" ? null : fmt.dateTime(r.posted_at),
    where === "live" && r.expires_at && `until ${fmt.dateTime(r.expires_at)}`,
    r.edited_at && "edited",
    r.state === "scheduled" && r.send_email && "with email",
    m.sent > 0 && `emailed to ${peopleWord(m.sent)}`,
    m.waiting > 0 && `${m.waiting} ${m.waiting === 1 ? "email" : "emails"} on the way`,
    m.unsure > 0 && `${m.unsure} may not have gone out`,
    r.dismissed_count > 0 && `dismissed by ${r.dismissed_count}`,
  ].filter(Boolean);
  return (
    <div className="min-w-0 flex-1">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium text-slate-800">
        <span className="min-w-0 [overflow-wrap:anywhere]">{r.title}</span>
        {where === "scheduled" && <Chip tone="accent">{fmt.dateTimeZone(r.publish_at)}</Chip>}
        {where === "past" && <Chip tone="neutral">{r.state === "scheduled" ? "Canceled" : r.archived_at ? "Taken down" : "Off the dashboards"}</Chip>}
      </p>
      <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{newsExcerpt(r.body, 240)}</p>
      <p className="mt-1 text-xs text-slate-500">{facts.join(" · ")}</p>
      {m.failed > 0 && (
        <p className="ink-warn mt-1 text-xs">
          {m.failed === 1 ? "1 email" : `${m.failed} emails`} couldn&apos;t be sent: {m.error}
        </p>
      )}
    </div>
  );
}
