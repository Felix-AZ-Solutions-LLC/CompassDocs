"use client";

// Desk settings → Customer portal → Notices (1.23.0, the Help Center's front
// door, design sheet Direction C): announcements and maintenance notices on
// the Help Center. Separate from the workspace's own announcements (the
// dashboard and email): these are for customers.
//
// One card: New notice (secondary, Plus) opens the form inline; each notice
// is a row with its state chip (Scheduled `info`, Showing `ok`, Ended
// `neutral`, always in words), its kind, title and window, and Edit, End
// now / Show again and Delete (behind a danger confirmDialog). The form: the
// kind (Announcement, Maintenance, Incident), the title and a short text,
// an optional Details link, when it shows (from, until; both optional, in
// this browser's time zone, which the help names), the topics whose pages show it too, and the
// request numbers it is linked to ("Part of …" on Your requests). The
// window's help names the time zone it is read in, and a "Show until"
// already past says so. An open form with changes keeps the page's leave
// guard (as the sibling settings pages).
//
// Saves through /api/helpdesk/admin/portal/notices (settings.manage).

import { useEffect, useState } from "react";
import { Megaphone, Pencil, Plus, Trash2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { chipClass } from "@/components/Chip";
import { confirmDialog } from "@/components/Dialog";
import { Field, FormError, SectionEmpty, TextInput, Textarea } from "@/components/form";
import { Segmented } from "@/components/Segmented";
import { LoadingRow } from "@/components/Spinner";
import { toast } from "@/components/Toasts";
import { useLeaveGuard, useUnsavedChanges } from "@/lib/use-unsaved";
import { FRONT_LIMITS, NOTICE_KIND_LABEL, noticeState, type NoticeKind, type PortalNotice } from "@/lib/helpdesk/help-front-shared";
import { getJson, sendJson } from "../api";

const API = "/api/helpdesk/admin/portal/notices";

interface Draft {
  id: number | null;
  kind: NoticeKind;
  title: string;
  body: string;
  link: string;
  starts: string;
  ends: string;
  topics: string[];
  requests: string;
}

const EMPTY: Draft = { id: null, kind: "info", title: "", body: "", link: "", starts: "", ends: "", topics: [], requests: "" };

/** An ISO time as a datetime-local value in this browser's zone. */
function toLocal(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
const fromLocal = (v: string): string | null => (v ? new Date(v).toISOString() : null);

function when(n: PortalNotice): string {
  const f = (iso: string) => new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
  if (n.ended_at) return `Ended ${f(n.ended_at)}`;
  if (n.starts_at && n.ends_at) return `${f(n.starts_at)} to ${f(n.ends_at)}`;
  if (n.starts_at) return `From ${f(n.starts_at)}`;
  if (n.ends_at) return `Until ${f(n.ends_at)}`;
  return "Until you end it";
}

// As on the Help Center: maintenance is planned news (the megaphone); only an incident warns.
const KIND_ICON: Record<NoticeKind, typeof Megaphone> = { info: Megaphone, maintenance: Megaphone, incident: TriangleAlert };

/** This browser's time zone ("America/Phoenix"), which the window's times are read in. */
function browserZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "your time zone";
  } catch {
    return "your time zone";
  }
}

export function PortalNotices() {
  const [notices, setNotices] = useState<PortalNotice[] | null>(null);
  const [topics, setTopics] = useState<{ key: string; name: string }[]>([]);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const { dirty, markDirty, markClean, hasUnsavedChanges } = useUnsavedChanges(JSON.stringify(draft));
  useLeaveGuard(dirty, hasUnsavedChanges);
  const zone = browserZone();
  /** A change typed in the form (the leave guard follows it). */
  const change = (p: Partial<Draft>) => {
    if (!draft) return;
    markDirty();
    setDraft({ ...draft, ...p });
  };
  const close = () => {
    markClean();
    setDraft(null);
  };

  async function load() {
    try {
      const d = await getJson<{ notices: PortalNotice[]; topics: { key: string; name: string }[] }>(API, "Couldn't load the notices.");
      setNotices(d.notices);
      setTopics(d.topics);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  function edit(n: PortalNotice) {
    setFormError("");
    markClean();
    setDraft({ id: n.id, kind: n.kind, title: n.title, body: n.body, link: n.link, starts: toLocal(n.starts_at), ends: toLocal(n.ends_at), topics: n.topics, requests: n.requests.join(", ") });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setBusy(true);
    setFormError("");
    try {
      const body = { kind: draft.kind, title: draft.title, body: draft.body, link: draft.link, starts_at: fromLocal(draft.starts), ends_at: fromLocal(draft.ends), topics: draft.topics, requests: draft.requests };
      const r = await sendJson<{ notice: PortalNotice; unknown_requests?: number[] }>(draft.id ? `${API}/${draft.id}` : API, draft.id ? "PATCH" : "POST", body, "Couldn't save the notice.");
      const unknown = r.unknown_requests ?? [];
      toast("ok", unknown.length ? `Notice saved. No request numbered ${unknown.join(", ")}, so it isn't linked.` : "Notice saved.");
      close();
      await load();
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function setEnded(n: PortalNotice, ended: boolean) {
    try {
      await sendJson(`${API}/${n.id}`, "PATCH", { ended }, "Couldn't change that.");
      toast("ok", ended ? "Notice ended. It's no longer showing." : "Notice showing again.");
      await load();
    } catch (e) {
      toast("error", (e as Error).message);
    }
  }

  async function remove(n: PortalNotice) {
    const ok = await confirmDialog({ title: `Delete “${n.title}”?`, body: "It disappears from the Help Center and from the requests it's linked to. This can't be undone.", confirmLabel: "Delete", danger: true });
    if (ok !== true) return;
    try {
      await sendJson(`${API}/${n.id}`, "DELETE", undefined, "Couldn't delete the notice.");
      toast("ok", "Notice deleted.");
      await load();
    } catch (e) {
      toast("error", (e as Error).message);
    }
  }

  if (error && !notices) return <p className="notice-error rounded-lg border px-3 py-2 text-sm">{error}</p>;
  if (!notices) return <LoadingRow className="py-10" />;

  return (
    <div className="flex flex-col gap-4">
      <Card
        title="Notices"
        description="Announcements and maintenance notices for customers, on the Help Center's home and, when you pick topics, on those topics' pages and articles."
        actions={
          !draft && (
            <Button variant="secondary" size="sm" icon={<Plus />} onClick={() => (setFormError(""), markClean(), setDraft({ ...EMPTY }))}>
              New notice
            </Button>
          )
        }
        padding="none"
      >
        {draft && (
          <form onSubmit={save} className="space-y-4 border-b border-slate-100 bg-slate-50 px-4 py-4 sm:px-5" aria-label={draft.id ? "Edit notice" : "New notice"} noValidate>
            <Segmented<NoticeKind>
              label="Kind of notice"
              value={draft.kind}
              onChange={(v) => change({ kind: v })}
              options={(["info", "maintenance", "incident"] as NoticeKind[]).map((k) => ({ value: k, label: NOTICE_KIND_LABEL[k] }))}
              className="flex-wrap"
            />
            <Field label="Title" help="One line, like “Scheduled maintenance · Sat, Dec 6, 1:00–3:00 AM Arizona time”.">
              <TextInput value={draft.title} maxLength={FRONT_LIMITS.noticeTitle} required onChange={(e) => change({ title: e.target.value })} />
            </Field>
            <Field label="Text (optional)" help="A sentence or two under the title.">
              <Textarea rows={2} value={draft.body} maxLength={FRONT_LIMITS.noticeBody} onChange={(e) => change({ body: e.target.value })} />
            </Field>
            <Field label="Details link (optional)" help="An https:// address, or a Help Center page such as /support/articles/12.">
              <TextInput value={draft.link} maxLength={FRONT_LIMITS.url} onChange={(e) => change({ link: e.target.value })} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Show from (optional)" help={`Empty: as soon as it's saved. In ${zone} time.`}>
                <TextInput type="datetime-local" value={draft.starts} onChange={(e) => change({ starts: e.target.value })} />
              </Field>
              <div>
                <Field label="Show until (optional)" help={`Empty: until you end it. In ${zone} time.`}>
                  <TextInput type="datetime-local" value={draft.ends} onChange={(e) => change({ ends: e.target.value })} />
                </Field>
                {draft.ends && new Date(draft.ends).getTime() <= Date.now() && (
                  <p className="notice-warn mt-2 flex items-start gap-2 rounded-lg border px-3 py-2 text-sm" role="status" data-testid="notice-ends-past">
                    <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                    That time has already passed, so the notice won&apos;t show.
                  </p>
                )}
              </div>
            </div>
            {topics.length > 0 && (
              <fieldset>
                <legend className="mb-1.5 text-sm font-medium text-slate-800">Also on these topics (optional)</legend>
                <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                  {topics.map((t) => (
                    <label key={t.key} className="flex items-center gap-1.5 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={draft.topics.includes(t.key)}
                        onChange={(e) => change({ topics: e.target.checked ? [...draft.topics, t.key] : draft.topics.filter((k) => k !== t.key) })}
                      />
                      {t.name}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            <Field label="Linked requests (optional)" help="Request numbers, separated by commas. Their customers see “Part of” this notice on Your requests.">
              <TextInput value={draft.requests} placeholder="1042, 1037" onChange={(e) => change({ requests: e.target.value })} />
            </Field>
            <FormError>{formError}</FormError>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="ghost" onClick={close}>
                Cancel
              </Button>
              <Button type="submit" busy={busy}>
                {draft.id ? "Save notice" : "Add notice"}
              </Button>
            </div>
          </form>
        )}
        {notices.length === 0 ? (
          <SectionEmpty className="px-4 py-6 sm:px-5">No notices yet. Add one for planned maintenance or news customers should see first.</SectionEmpty>
        ) : (
          <ul>
            {notices.map((n) => {
              const st = noticeState(n);
              const Icon = KIND_ICON[n.kind];
              return (
                <li key={n.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-slate-100 px-4 py-3 last:border-b-0 sm:px-5" data-notice-row={n.id}>
                  <Icon className="h-4 w-4 shrink-0 text-compass-600" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900">{n.title}</p>
                    <p className="text-xs text-slate-500">
                      {NOTICE_KIND_LABEL[n.kind]} · {when(n)}
                      {n.topics.length > 0 && ` · ${n.topics.length === 1 ? "1 topic" : `${n.topics.length} topics`}`}
                      {n.requests.length > 0 && ` · ${n.requests.length === 1 ? "1 request" : `${n.requests.length} requests`}`}
                    </p>
                  </div>
                  <span className={chipClass(st === "live" ? "ok" : st === "scheduled" ? "info" : "neutral", "sm")}>{st === "live" ? "Showing" : st === "scheduled" ? "Scheduled" : "Ended"}</span>
                  <div className="flex items-center gap-1.5">
                    <Button variant="ghost" size="sm" icon={<Pencil />} onClick={() => edit(n)}>
                      Edit<span className="sr-only"> {n.title}</span>
                    </Button>
                    {st === "ended" ? (
                      n.ended_at && (
                        <Button variant="ghost" size="sm" onClick={() => setEnded(n, false)}>
                          Show again
                        </Button>
                      )
                    ) : (
                      <Button variant="secondary" size="sm" onClick={() => setEnded(n, true)}>
                        End now
                      </Button>
                    )}
                    <Button variant="ghost" size="sm" icon={<Trash2 />} onClick={() => remove(n)}>
                      Delete<span className="sr-only"> {n.title}</span>
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
