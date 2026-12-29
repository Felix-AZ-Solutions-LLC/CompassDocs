"use client";

// A person: the card on /directory/[id], and the pane beside the Directory's list (1.29.12), drawn by one component
// from one description (lib/directory-profile). In the pane it is one column wide and the name is an h2; what the
// list's own row knows is there at once, and the rest follows.

import { useState } from "react";
import Link from "next/link";
import { Building2, CalendarDays, Mail, MapPin, Pencil, Phone, Smartphone, UserRound, Users } from "lucide-react";
import { CopyButton } from "@/components/CopyButton";
import { FieldChips } from "@/components/TagBadges";
import { buttonClass, iconButtonClass } from "@/components/Button";
import { FavoriteButton, useFavorites } from "@/components/nav/Favorites";
import { initialsOf } from "@/lib/directory-display";
import type { ProfileData } from "@/lib/directory-profile-shared";
import { Corrections } from "./Corrections";
import { PresenceBadge } from "./Presence";
import { ProfileActions } from "./ProfileActions";
import { SuggestCorrection } from "./SuggestCorrection";
import { TeamBlock } from "./TeamBlock";

/** An address or a number that opens its app, with a button that copies it instead. */
function Reach({ icon, href, value, name }: { icon: React.ReactNode; href?: string; value: string; name: string }) {
  return (
    <li className="flex min-w-0 max-w-full items-center gap-1.5 text-slate-600">
      <span className="shrink-0 [&>svg]:h-3.5 [&>svg]:w-3.5" aria-hidden>{icon}</span>
      {href ? (
        <a href={href} className="min-w-0 hover:underline wrap-anywhere">{value}</a>
      ) : (
        <span className="min-w-0 wrap-anywhere">{value}</span>
      )}
      {href && <CopyButton iconOnly text={value} label={`Copy ${name}`} />}
    </li>
  );
}

export function ProfileView({
  profile: p,
  pane = false,
  partial = false,
  onChanged,
}: {
  profile: ProfileData;
  /** Beside the list: one column, no card around it. */
  pane?: boolean;
  /** Only what the list knew, while the rest is on its way. */
  partial?: boolean;
  /** An editor answered a suggestion: read it again. */
  onChanged: () => void;
}) {
  const Name = pane ? "h2" : "h1";
  const [sent, setSent] = useState<string[]>([]);
  const waiting = [...new Set([...p.waiting, ...sent])];
  const favorites = useFavorites();
  const mine = favorites.list.find((f) => f.kind === "person" && f.id === p.id);
  const round = pane ? "h-20 w-20 text-2xl" : p.photo && !p.photoLarge ? "h-20 w-20 text-3xl" : "h-28 w-28 text-3xl";
  const facts = `mt-4 grid gap-x-8 gap-y-1 text-sm ${pane ? "" : "sm:grid-cols-2"}`;

  return (
    <div className={pane ? "" : "rounded-xl border border-slate-200 bg-surface p-4 shadow-xs sm:p-6"}>
      <div className="flex flex-wrap items-start gap-x-5 gap-y-3">
        {p.photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={p.photo} alt="" className={`${round} shrink-0 rounded-full object-cover ring-2 ring-slate-100`} />
        ) : (
          <div className={`${round} grid shrink-0 place-items-center rounded-full bg-compass-100 font-semibold text-compass-700`} aria-hidden>
            {initialsOf(p.name)}
          </div>
        )}
        <div className="min-w-0 flex-1 basis-56">
          <Name className={`flex flex-wrap items-center gap-2 font-bold text-slate-900 wrap-anywhere ${pane ? "text-xl" : "text-2xl"}`}>
            {p.name}
            {p.presence && <PresenceBadge personId={p.id} enabled name={p.name} />}
          </Name>
          {(p.title || p.department) && <p className="text-slate-500">{[p.title, p.department].filter(Boolean).join(" · ")}</p>}
          {mine && (
            <p className="mt-0.5 text-xs text-slate-500">
              {mine.name ? <>In your favorites as {mine.label}</> : "In your favorites"} ·{" "}
              <button type="button" onClick={() => void favorites.rename(mine)} className="font-medium text-compass-600 hover:underline">
                Rename
              </button>
            </p>
          )}
          {!partial && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <FavoriteButton kind="person" id={p.id} name={p.name} className={iconButtonClass("bordered", "md")} />
              <ProfileActions personId={p.id} name={p.name} email={p.email} microsoft={p.microsoft} qr={p.qr} />
              {p.editHref && (
                <Link href={p.editHref} className={buttonClass("secondary", "md", "print:hidden")}>
                  <Pencil className="h-4 w-4" aria-hidden /> Edit
                </Link>
              )}
            </div>
          )}
        </div>
      </div>

      <ul className={`mt-4 flex text-sm ${pane ? "flex-col gap-y-1" : "flex-wrap gap-x-5 gap-y-1"}`}>
        {p.email && <Reach icon={<Mail />} href={`mailto:${p.email}`} value={p.email} name="email" />}
        {p.phone && <Reach icon={<Phone />} href={`tel:${p.phone}`} value={p.phone} name="phone" />}
        {p.mobile && <Reach icon={<Smartphone />} href={`tel:${p.mobile}`} value={p.mobile} name="mobile" />}
        {p.office && <Reach icon={<MapPin />} value={p.office} name="office" />}
        {p.tenure && (
          <li className="flex items-center gap-1.5 text-slate-500" data-tt={`Started ${p.tenure.date}`}>
            <CalendarDays className="h-3.5 w-3.5" aria-hidden /> {p.tenure.label}
          </li>
        )}
      </ul>

      {p.people.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
          {p.people.map((l) => (
            <span key={`${l.inverse ? "in" : "out"}-${l.key}`} className="inline-flex flex-wrap items-center gap-1.5 text-slate-600">
              {l.inverse ? <Users className="h-3.5 w-3.5" aria-hidden /> : <UserRound className="h-3.5 w-3.5" aria-hidden />} {l.label}:{" "}
              {l.refs.map((r, i) => (
                <span key={r.id}>
                  <Link href={`/directory/${r.id}`} className="font-medium text-compass-700 hover:underline">{r.name}</Link>
                  {i < l.refs.length - 1 ? "," : ""}
                </span>
              ))}
            </span>
          ))}
        </div>
      )}

      {p.details.length > 0 && (
        <dl className={facts}>
          {p.details.map(({ field, value, shown }) => (
            <div key={field.key} className="flex items-center gap-2">
              <dt className="shrink-0 text-slate-500">{field.label}:</dt>
              <dd className="flex min-w-0 items-center gap-1 text-slate-700 wrap-anywhere">
                {field.display === "tag" ? (
                  <FieldChips field={field} value={value} size="md" />
                ) : field.display === "phone" ? (
                  <>
                    <a href={`tel:${value}`} className="hover:underline">{shown}</a>
                    <CopyButton iconOnly text={value} label={`Copy ${field.label}`} />
                  </>
                ) : (
                  shown
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {p.team && <TeamBlock person={p} chain={p.team.chain} reports={p.team.reports} teamSize={p.team.size} peers={p.team.peers} labels={p.team.labels} />}

      {p.officeBlock && (
        <div className="mt-5 rounded-lg border border-slate-100 bg-slate-50 p-4">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
            <Building2 className="h-3.5 w-3.5 text-compass-600" aria-hidden /> {p.officeBlock.name} office
          </p>
          <dl className={`grid gap-x-8 gap-y-1 text-sm ${pane ? "" : "sm:grid-cols-2"}`}>
            {p.officeBlock.rows.map((r) => (
              <div key={r.label} className={`flex gap-2 ${r.multiline && !pane ? "sm:col-span-2" : ""}`}>
                <dt className="shrink-0 text-slate-500">{r.label}:</dt>
                <dd className="whitespace-pre-line text-slate-700 wrap-anywhere">{r.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {!!p.corrections?.length && (
        <div className="mt-5 print:hidden">
          <Corrections list={p.corrections} editHref={() => p.editHref} onAnswered={onChanged} />
        </div>
      )}
      {!partial && p.correctable.length > 0 && (
        <div className="mt-4 border-t border-slate-100 pt-3 print:hidden">
          <SuggestCorrection person={p} fields={p.correctable} waiting={waiting} onSent={(k) => setSent((s) => [...s, k])} />
        </div>
      )}
    </div>
  );
}

