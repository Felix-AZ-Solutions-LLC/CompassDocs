"use client";

// The front page of Settings (1.29.14, /admin; STYLEGUIDE §Settings pages,
// "The front page"): a search over every setting, what needs attention with
// one button each, the pages this person uses most, and the latest changes.
// The page is drawn from what the server says this person may see
// (lib/settings-home); while something is typed the results take its place.

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpCircle, CircleAlert, Cog, DatabaseBackup, KeyRound, Mail, Plug, Search, Settings, Sparkles, UsersRound, X, type LucideIcon } from "lucide-react";
import { buttonClass, iconButtonClass } from "@/components/Button";
import { CARD_CLASS } from "@/components/Card";
import { controlClass, SectionEmpty } from "@/components/form";
import { SectionHeading } from "@/components/Heading";
import { PageHeader } from "@/components/PageHeader";
import { RelativeTime } from "@/components/RelativeTime";
import { HitTrail, useSettingsFind } from "@/components/SettingsRail";
import { railHits } from "@/components/settings-hits";
import { toast } from "@/components/Toasts";
import { toastUndo } from "@/components/toast-undo";
import { usualPlaces, type SettingsReach } from "@/lib/settings-find";
import type { AttentionItem, RecentChange } from "@/lib/settings-home-shared";

const ICONS: Record<AttentionItem["icon"], LucideIcon> = {
  mail: Mail,
  ai: Sparkles,
  key: KeyRound,
  plug: Plug,
  people: UsersRound,
  backup: DatabaseBackup,
  job: Cog,
  update: ArrowUpCircle,
};

const hide = (item: string, hidden: boolean) =>
  fetch("/api/settings/attention", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ item, hidden }) });

export function SettingsHome({
  reach,
  attention: given,
  used,
  recent,
  askUpdate = false,
}: {
  reach: SettingsReach;
  attention: AttentionItem[];
  /** The addresses of the pages used most, best first. */
  used: string[];
  recent: RecentChange[];
  /** No update check has been made since the start: make it now, as System does. */
  askUpdate?: boolean;
}) {
  const [gone, setGone] = useState<string[]>([]);
  const [update, setUpdate] = useState<AttentionItem | null>(null);
  const find = useSettingsFind((q) => railHits(reach, q, "workspace", () => false));
  const usual = usualPlaces(reach, used);
  const attention = [...given, ...(update ? [update] : [])].filter((a) => !gone.includes(a.key));

  useEffect(() => {
    if (!askUpdate) return;
    let on = true;
    void fetch("/api/settings/attention?check=update")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (on && d?.item) setUpdate(d.item);
      })
      .catch(() => {});
    return () => {
      on = false;
    };
  }, [askUpdate]);

  async function hideItem(a: AttentionItem) {
    setGone((g) => [...g, a.key]);
    const back = () => setGone((g) => g.filter((k) => k !== a.key));
    const res = await hide(a.key, true).catch(() => null);
    if (!res?.ok) {
      back();
      toast("error", "Couldn't hide that. Try again.");
      return;
    }
    toastUndo("Hidden. It stays that way for you only.", () => hide(a.key, false), { done: "Shown again.", after: (ok) => (ok ? back() : undefined), refresh: false });
  }

  return (
    <div>
      <PageHeader icon={<Settings />} title="Settings" />
      <label className="relative mb-6 block">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
        <input
          ref={find.boxRef}
          value={find.query}
          onChange={(e) => find.setQuery(e.target.value)}
          onKeyDown={find.onBoxKeyDown}
          placeholder="What do you want to change?"
          aria-label="What do you want to change?"
          aria-describedby={find.countId}
          aria-controls={find.matches ? find.listId : undefined}
          autoComplete="off"
          spellCheck={false}
          className={controlClass(false, "py-2.5 pl-9 pr-3")}
        />
      </label>
      <span id={find.countId} aria-live="polite" className="sr-only">
        {find.matches ? `${find.matches.length} ${find.matches.length === 1 ? "match" : "matches"}` : ""}
      </span>

      {find.matches ? (
        <div ref={find.listRef} onKeyDown={find.onListKeyDown}>
          <ul id={find.listId} role="list" aria-label="Settings found" className={`${CARD_CLASS} divide-y divide-slate-100 overflow-hidden`}>
            {find.matches.map((m) => (
              <li key={m.key}>
                <Link href={m.href} onClick={() => find.opened(m.href)} className="block px-4 py-2.5 hover:bg-slate-50">
                  <span className="block text-sm font-medium text-slate-900">{m.label}</span>
                  <HitTrail trail={m.trail ?? ["page"]} />
                </Link>
              </li>
            ))}
            {find.matches.length === 0 && (
              <li>
                <SectionEmpty className="px-4 py-3">No settings match &ldquo;{find.query.trim()}&rdquo;.</SectionEmpty>
              </li>
            )}
          </ul>
        </div>
      ) : (
        <div className="space-y-8">
          <section aria-labelledby="attention">
            <SectionHeading id="attention">Needs attention</SectionHeading>
            {attention.length === 0 ? (
              <SectionEmpty>Nothing needs you right now.</SectionEmpty>
            ) : (
              <ul role="list" className={`${CARD_CLASS} divide-y divide-slate-100`}>
                {attention.map((a, i) => {
                  const Icon = a.serious ? CircleAlert : ICONS[a.icon];
                  return (
                    <li key={a.key} data-attention={a.key} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                      <Icon className={`h-5 w-5 shrink-0 ${a.serious ? "text-red-600" : "text-amber-600"}`} aria-hidden />
                      <div className="min-w-0 flex-1 basis-56">
                        <p className="text-sm font-semibold text-slate-900">
                          {a.serious && <span className="sr-only">Not working: </span>}
                          {a.title}
                        </p>
                        {a.detail && <p className="mt-0.5 text-sm text-slate-500 [overflow-wrap:anywhere]">{a.detail}</p>}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {/* One page has one primary button: the first thing to do. */}
                        <Link href={a.href} className={buttonClass(i === 0 ? "primary" : "secondary", "sm")}>
                          {a.action}
                          <span className="sr-only">: {a.title}</span>
                        </Link>
                        {a.optional && (
                          <button type="button" onClick={() => hideItem(a)} aria-label={`Don't show this again: ${a.title}`} data-tt="Don't show this again" className={iconButtonClass("quiet", "sm")}>
                            <X aria-hidden />
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {usual.places.length > 0 && (
            <section aria-labelledby="usual">
              <SectionHeading id="usual">{usual.used >= Math.min(3, usual.places.length) ? "You use these most" : "Good places to start"}</SectionHeading>
              <ul role="list" className="card-grid gap-3" style={{ "--card-min": "7.5rem" } as React.CSSProperties}>
                {usual.places.map((p) => (
                  <li key={p.href}>
                    <Link href={p.href} className={`${CARD_CLASS} flex h-full flex-col items-center justify-center gap-1.5 px-3 py-4 text-center transition hover:border-compass-300 hover:bg-slate-50`}>
                      <p.icon className="h-5 w-5 text-compass-600" aria-hidden />
                      <span className="text-sm font-medium text-slate-800">{p.label}</span>
                      {p.of && <span className="text-2xs text-slate-500">{p.of}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {recent.length > 0 && (
            <section aria-labelledby="recent">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <SectionHeading id="recent">Recent changes</SectionHeading>
                <Link href="/admin/audit" className="link text-sm">
                  All in the audit log
                </Link>
              </div>
              <ul role="list" className={`${CARD_CLASS} divide-y divide-slate-100`}>
                {recent.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-baseline gap-x-2 px-4 py-2 text-sm">
                    <span className="min-w-0 flex-1 basis-56 text-slate-700">
                      <span className="font-medium text-slate-900">{r.who}</span>:{" "}
                      <Link href={r.href} className="link">
                        {r.what.charAt(0).toLowerCase() + r.what.slice(1)}
                      </Link>
                      {r.target && <span className="text-slate-500"> {r.target}</span>}
                    </span>
                    <RelativeTime value={r.at} className="shrink-0 text-xs text-slate-500" />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
