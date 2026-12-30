"use client";

// Writing an announcement, or changing one (1.29.11). What people will see is
// beside the text while it is written. Changing one never emails anyone.

import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarClock, Megaphone, Siren, TriangleAlert } from "lucide-react";
import { Button, buttonClass } from "@/components/Button";
import { DraftKept, DraftNotice, keptLeavePrompt } from "@/components/drafts/DraftNotice";
import { useDraft } from "@/components/drafts/use-draft";
import { EntityPicker } from "@/components/EntityPicker";
import { Field, FormError, Select, TextInput, Textarea, Toggle } from "@/components/form";
import { applyFormat, FormatBar } from "@/components/helpdesk/desk/ticket/FormatBar";
import { useSaveShortcut } from "@/components/SaveRow";
import { Segmented } from "@/components/Segmented";
import { SettingsLink } from "@/components/SettingsLink";
import { useAppSettings, useFormatDate } from "@/components/SettingsProvider";
import { ANNOUNCEMENT_BODY_MAX, ANNOUNCEMENT_LEVELS, ANNOUNCEMENT_TITLE_MAX, SHOW_FOR_DAYS, peopleWord, type AnnouncementLevel, type AnnouncementRow } from "@/lib/announcements-shared";
import { versionMark } from "@/lib/drafts";
import { instantToWall, wallToInstant } from "@/lib/helpdesk/desk-calendar-shared";
import { useLeaveGuard, useUnsavedChanges } from "@/lib/use-unsaved";
import { askThenSend } from "./ask-emails";
import { NoticeCard } from "./NoticeCard";

export interface GroupLite {
  id: number;
  name: string;
  member_count: number;
}

const DAY = 86_400_000;
const LEVELS = [
  { value: "info", label: "Info", icon: Megaphone },
  { value: "warning", label: "Warning", icon: TriangleAlert },
  { value: "critical", label: "Critical", icon: Siren },
] as const;

/** What the form holds, and what the draft keeps. */
interface Written {
  title: string;
  body: string;
  level: AnnouncementLevel;
  audience: "all" | "groups";
  group_ids: number[];
  /** Days on the dashboards; -1: as it is now (a posted one being edited). */
  days: number;
  when: "now" | "later";
  /** Wall-clock time in the person's zone. */
  at: string;
  email: boolean;
  webhooks: boolean;
}

const blank = (): Written => ({ title: "", body: "", level: "info", audience: "all", group_ids: [], days: 0, when: "now", at: "", email: false, webhooks: false });

function fromRow(r: AnnouncementRow, tz: string): Written {
  const waiting = r.state === "scheduled";
  const days = r.expires_at && r.publish_at ? Math.round((Date.parse(r.expires_at) - Date.parse(r.publish_at)) / DAY) : 0;
  return {
    title: r.title,
    body: r.body,
    level: r.level,
    audience: r.audience,
    group_ids: r.groups.map((g) => g.id),
    days: waiting ? days : -1,
    when: waiting ? "later" : "now",
    at: r.publish_at ? instantToWall(r.publish_at, tz) : "",
    email: r.send_email,
    webhooks: r.send_webhooks,
  };
}

function parse(raw: unknown): Written | null {
  const d = raw as Partial<Written> | null;
  if (!d || typeof d.title !== "string" || typeof d.body !== "string") return null;
  return {
    title: d.title,
    body: d.body,
    level: ANNOUNCEMENT_LEVELS.includes(d.level as AnnouncementLevel) ? (d.level as AnnouncementLevel) : "info",
    audience: d.audience === "groups" ? "groups" : "all",
    group_ids: Array.isArray(d.group_ids) ? d.group_ids.filter((n) => Number.isInteger(n)) : [],
    days: Number.isInteger(d.days) ? (d.days as number) : 0,
    when: d.when === "later" ? "later" : "now",
    at: typeof d.at === "string" ? d.at : "",
    email: d.email === true,
    webhooks: d.webhooks === true,
  };
}

/** One opening of the form is one announcement, however often Post is pressed. */
const newKey = () => Array.from(globalThis.crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");

export function AnnouncementForm({
  row,
  groups,
  mailReady,
  webhookCount,
  onDone,
  onCancel,
}: {
  /** The one being changed; left out for a new one. */
  row?: AnnouncementRow;
  groups: GroupLite[];
  mailReady: boolean;
  webhookCount: number;
  /** It is saved: the sentence to say. */
  onDone: (said: string) => void;
  onCancel: () => void;
}) {
  const tz = useAppSettings().timezone;
  const fmt = useFormatDate();
  const [base, setBase] = useState(row);
  const start = useMemo(() => (base ? fromRow(base, tz) : blank()), [base, tz]);
  const [v, setV] = useState<Written>(start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [theirs, setTheirs] = useState<AnnouncementRow | null>(null);
  const [reach, setReach] = useState<{ people: number; emails: number } | null>(null);
  const key = useRef("");
  const titleRef = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const waiting = base?.state === "scheduled";
  const posted = !!base && !waiting;

  const { dirty, markDirty, markClean, hasUnsavedChanges } = useUnsavedChanges(JSON.stringify(v));
  const set = (change: Partial<Written>) => {
    markDirty();
    setV((cur) => ({ ...cur, ...change }));
  };
  const draft = useDraft<Written>({
    thing: base ? `announcement:${base.id}` : "announcement:new",
    value: v,
    dirty,
    base: base ? versionMark({ title: base.title, body: base.body }) : null,
    parse,
    onRestore: (d) => {
      markDirty();
      setV({ ...d, group_ids: d.group_ids.filter((id) => groups.some((g) => g.id === id)), days: posted ? d.days : Math.max(0, d.days) });
    },
  });
  useLeaveGuard(dirty && !busy, hasUnsavedChanges, { message: keptLeavePrompt(draft) });
  useEffect(() => titleRef.current?.focus(), []);

  const groupKey = v.audience === "groups" ? v.group_ids.join(",") : "all";
  const countPath = `/api/admin/announcements/reach?audience=${v.audience}${v.audience === "groups" ? `&groups=${groupKey}` : ""}`;
  useEffect(() => {
    setReach(null);
    if (groupKey === "") return;
    let live = true;
    const t = setTimeout(async () => {
      const res = await fetch(countPath).catch(() => null);
      const data = res?.ok ? await res.json().catch(() => null) : null;
      if (live && data) setReach(data);
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [countPath, groupKey]);

  const at = v.when === "later" ? wallToInstant(v.at, tz) : null;
  const ready = !!v.title.trim() && !!v.body.trim() && (v.audience === "all" || v.group_ids.length > 0) && (v.when === "now" || at !== null);

  const post = (path: string, method: string, body: unknown) => fetch(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  function saved(said: string) {
    markClean();
    draft.clear();
    onDone(said);
  }

  async function submitNew() {
    if (!key.current) key.current = newKey();
    const send = (people?: number) =>
      post("/api/admin/announcements", "POST", {
        title: v.title,
        body: v.body,
        level: v.level,
        audience: v.audience,
        group_ids: v.audience === "groups" ? v.group_ids : [],
        expires_days: v.days || undefined,
        publish_at: at ? new Date(at).toISOString() : undefined,
        email: v.email,
        email_people: people,
        notify_webhooks: v.webhooks,
        key: key.current,
      });
    if (v.email && !at) {
      const res = await fetch(countPath).catch(() => null);
      const count = res?.ok ? (await res.json()).emails : null;
      if (typeof count !== "number") return setError("Couldn't count who would get the email. Nothing was sent: try again.");
      const r = await askThenSend({
        count,
        about: `"${v.title.trim()}" goes to each of them once, and to the dashboards. An email can't be taken back.`,
        confirmLabel: "Post and email",
        send,
      });
      if (r.ok) return saved(r.data.already ? "It was posted already. Nobody was emailed again." : `Posted, and emailed to ${peopleWord(r.data.emailed)}.`);
      if (!r.canceled) setError(r.error);
      return;
    }
    const res = await send().catch(() => null);
    const data = await res?.json().catch(() => ({}));
    if (!res?.ok) return setError(data?.error || "Couldn't post it. Your text is still here: try again.");
    saved(data.already ? "It was saved already." : at ? `Scheduled for ${fmt.dateTimeZone(new Date(at).toISOString())}.` : "Posted to the dashboards.");
  }

  async function submitEdit(version: number) {
    const body: Record<string, unknown> = { title: v.title, body: v.body, level: v.level, base_version: version };
    if (v.audience !== start.audience || (v.audience === "groups" && v.group_ids.join() !== start.group_ids.join())) {
      body.audience = v.audience;
      body.group_ids = v.group_ids;
    }
    if (waiting && at) {
      body.publish_at = new Date(at).toISOString();
      body.expires_at = v.days > 0 ? new Date(at + v.days * DAY).toISOString() : null;
      body.email = v.email;
      body.notify_webhooks = v.webhooks;
    } else if (v.days >= 0) body.expires_at = v.days > 0 ? new Date(Date.now() + v.days * DAY).toISOString() : null;
    const res = await post(`/api/admin/announcements/${base!.id}`, "PATCH", body).catch(() => null);
    const data = await res?.json().catch(() => ({}));
    if (res?.ok) return saved(waiting ? `Saved. It goes out ${fmt.dateTimeZone(new Date(at!).toISOString())}.` : "Saved. Nobody was emailed.");
    setTheirs(data?.conflict ? (data.announcement ?? null) : null);
    setError(data?.error || "Couldn't save. Your text is still here: try again.");
  }

  async function submit(version = base?.version ?? 0) {
    if (busy || !ready) return;
    setBusy(true);
    setError("");
    setTheirs(null);
    try {
      await (base ? submitEdit(version) : submitNew());
    } finally {
      setBusy(false);
    }
  }
  useSaveShortcut(!!base, () => void (dirty && submit()));

  function takeTheirs(r: AnnouncementRow) {
    if (!draft.setAside()) return setError("This browser couldn't keep a copy of your text. Copy it somewhere first, then reload the page.");
    markClean(JSON.stringify(fromRow(r, tz)));
    setBase(r);
    setV(fromRow(r, tz));
    setTheirs(null);
    setError("");
  }

  const choices = posted ? [{ days: -1, label: base.expires_at ? `As it is: until ${fmt.dateTime(base.expires_at)}` : "As it is: until someone takes it off" }, ...SHOW_FOR_DAYS.map((d) => ({ days: d.days, label: d.days ? `${d.label} from now` : d.label }))] : SHOW_FOR_DAYS;
  if (!choices.some((c) => c.days === v.days)) choices.push({ days: v.days, label: `${v.days} days` });
  const emailing = v.email && !posted;

  return (
    <section className="rounded-xl border border-slate-200 bg-surface p-4 shadow-xs" aria-labelledby="announcement-form" data-testid="announcement-form">
      <h2 id="announcement-form" className="mb-3 font-semibold text-slate-900">
        {base ? "Edit announcement" : "New announcement"}
      </h2>
      <DraftNotice draft={draft} focusRef={titleRef} className="mb-3" />
      <div className="grid gap-x-6 gap-y-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-3">
          <Field label="Title">
            <TextInput ref={titleRef} value={v.title} onChange={(e) => set({ title: e.target.value })} placeholder="Scheduled maintenance this Saturday" maxLength={ANNOUNCEMENT_TITLE_MAX} />
          </Field>
          <div>
            <label htmlFor="announcement-body" className="mb-1 block text-xs font-medium text-slate-500">
              Message
            </label>
            <div className="rounded-lg border border-control-edge focus-within:border-compass-500">
              <FormatBar area={area} change={(body) => set({ body })} disabled={busy} />
              <Textarea
                id="announcement-body"
                ref={area}
                value={v.body}
                onChange={(e) => set({ body: e.target.value })}
                onKeyDown={(e) => {
                  if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || (e.key !== "b" && e.key !== "i")) return;
                  e.preventDefault();
                  applyFormat(area.current, e.key === "b" ? "bold" : "italic", (body) => set({ body }));
                }}
                placeholder="What do people need to know?"
                maxLength={ANNOUNCEMENT_BODY_MAX}
                className="block min-h-32 resize-y rounded-none border-0 bg-transparent shadow-none"
              />
            </div>
          </div>
          <div>
            <span className="mb-1 block text-xs font-medium text-slate-500">Kind</span>
            <Segmented label="Kind" options={[...LEVELS]} value={v.level} onChange={(level) => set({ level })} className="flex-wrap" />
          </div>
          <div>
            <span className="mb-1 block text-xs font-medium text-slate-500">For</span>
            {groups.length === 0 ? (
              <p className="text-sm text-slate-700">Everyone</p>
            ) : (
              <Segmented
                label="For"
                options={[
                  { value: "all", label: "Everyone" },
                  { value: "groups", label: "Chosen groups" },
                ]}
                value={v.audience}
                onChange={(audience) => set({ audience })}
              />
            )}
            {v.audience === "groups" && (
              <div className="mt-2">
                <EntityPicker
                  label="Groups"
                  options={groups.map((g) => ({ id: g.id, label: g.name, sublabel: peopleWord(g.member_count) }))}
                  value={v.group_ids}
                  onChange={(group_ids) => set({ group_ids })}
                  placeholder="Search groups…"
                />
              </div>
            )}
          </div>
          <Field label="On the dashboards" size="sm">
            <Select value={v.days} onChange={(e) => set({ days: Number(e.target.value) })}>
              {choices.map((c) => (
                <option key={c.days} value={c.days}>
                  {c.label}
                </option>
              ))}
            </Select>
          </Field>
          {!posted && (
            <>
              <div>
                <span className="mb-1 block text-xs font-medium text-slate-500">When</span>
                {!base && (
                  <Segmented
                    label="When"
                    options={[
                      { value: "now", label: "Now" },
                      { value: "later", label: "At a time", icon: CalendarClock },
                    ]}
                    value={v.when}
                    onChange={(when) => set({ when })}
                  />
                )}
                {v.when === "later" && (
                  <Field label={`Date and time (your time, ${fmt.zone(at ? new Date(at).toISOString() : null)})`} size="sm" className={base ? "" : "mt-2"}>
                    <TextInput type="datetime-local" value={v.at} onChange={(e) => set({ at: e.target.value })} />
                  </Field>
                )}
              </div>
              <Toggle
                label="Email them too"
                help={mailReady ? "Each person gets it once, unless their notification settings turn announcements off." : "Email isn't set up yet."}
                checked={v.email}
                disabled={!mailReady && !v.email}
                onChange={(email) => set({ email })}
                size="full"
              />
              {!mailReady && (
                <p className="text-xs text-slate-500">
                  An admin sets it up in <SettingsLink href="/admin/notifications/email" />.
                </p>
              )}
              {(webhookCount > 0 || v.webhooks) && (
                <Toggle
                  label="Post it to chat too"
                  help={`${webhookCount} ${webhookCount === 1 ? "channel gets" : "channels get"} announcements.${v.audience === "groups" ? " Everyone in the channel sees it, not only the chosen groups." : ""}`}
                  checked={v.webhooks}
                  onChange={(webhooks) => set({ webhooks })}
                  size="full"
                />
              )}
            </>
          )}
        </div>
        <div className="min-w-0">
          <h3 className="mb-1 text-xs font-medium text-slate-500">What people see{emailing ? ", and get by email" : ""}</h3>
          {v.title.trim() || v.body.trim() ? (
            <NoticeCard title={v.title.trim() || "Title"} body={v.body} level={v.level} author={base?.author_name ?? "You"} at={base ? (base.publish_at ?? base.posted_at) : null} />
          ) : (
            <p className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500">It shows here as you write it.</p>
          )}
        </div>
      </div>
      <FormError className="mt-4">{error}</FormError>
      {theirs && (
        <div className="mt-3 rounded-lg border border-slate-200 p-3">
          <p className="mb-2 text-sm font-medium text-slate-900">What it says now</p>
          <NoticeCard title={theirs.title} body={theirs.body} level={theirs.level} author={theirs.author_name} at={theirs.posted_at} edited={theirs.edited_at} />
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => takeTheirs(theirs)}>
              Use this one, keep mine as a draft
            </Button>
            {theirs.state === base?.state && (
              <Button variant="secondary" size="sm" onClick={() => void submit(theirs.version)}>
                Save mine over it
              </Button>
            )}
          </div>
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
        <Button busy={busy} disabled={!ready || (!!base && !dirty)} onClick={() => void submit()}>
          {base ? "Save changes" : v.when === "later" ? "Schedule" : "Post announcement"}
        </Button>
        <button type="button" onClick={onCancel} disabled={busy} className={buttonClass("ghost")}>
          Cancel
        </button>
        <p className="min-w-0 text-sm text-slate-500" aria-live="polite" data-testid="announcement-reach">
          {posted
            ? "Nobody is emailed about a change."
            : reach
              ? `Shows to ${peopleWord(reach.people)}${v.email ? ` and emails ${peopleWord(reach.emails)}` : ""}${v.when === "later" ? ", counted again when it goes" : ""}.`
              : ""}
        </p>
        {dirty && <DraftKept draft={draft} className="ml-auto" />}
      </div>
    </section>
  );
}
