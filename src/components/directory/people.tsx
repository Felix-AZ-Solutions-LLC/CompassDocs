"use client";

// How the Directory draws someone: a row of the list, a card, a group's tile (1.29.12, out of DirectoryClient).
// Each is memoized, so a letter typed in the search redraws the people it changes. A name is a real link to
// /directory/[id]; DirectoryClient opens a plain click beside the list instead.

import { memo, useState } from "react";
import Link from "next/link";
import { Contact, MapPin, MessageSquare, Phone, Pin, Smartphone } from "lucide-react";
import type { DirectoryField, DirectoryPerson } from "@/lib/directory";
import { displayValue, initialsOf } from "@/lib/directory-display";
import { FavoriteButton } from "@/components/nav/Favorites";
import { chipClass } from "@/components/Chip";
import { iconButtonClass } from "@/components/Button";
import { FieldChips } from "@/components/TagBadges";
import { PresenceDot, presenceLabel, type PresenceEntry } from "./Presence";

/** The link that opens someone: the arrow keys walk these, and focus comes back to one when the pane closes. */
const OPENS = { "data-person-link": "" };
/** The one open beside the list. */
const OPEN_RING = "border-compass-400 ring-1 ring-compass-400";

export function Avatar({ p, size = 12, presence }: { p: DirectoryPerson; size?: 9 | 10 | 12; presence?: PresenceEntry }) {
  const cls = size === 12 ? "h-12 w-12" : size === 10 ? "h-10 w-10" : "h-9 w-9 text-xs";
  const face = p.photo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={p.photo} alt="" loading="lazy" className={`${cls} flex-none rounded-full object-cover`} />
  ) : (
    <div className={`${cls} flex flex-none items-center justify-center rounded-full bg-compass-100 font-semibold text-compass-700`} aria-hidden>
      {initialsOf(p.name)}
    </div>
  );
  if (!presence) return face;
  const label = presenceLabel(presence);
  return (
    <span className={`relative block flex-none ${cls}`} data-tt={label} role="img" aria-label={`${p.name}: ${label}`}>
      {face}
      <PresenceDot presence={presence} size={size === 12 ? "md" : "sm"} />
    </span>
  );
}

export function Star({ p }: { p: DirectoryPerson }) {
  return <FavoriteButton kind="person" id={p.id} name={p.name} className={iconButtonClass("quiet", "sm")} />;
}

interface PersonProps {
  p: DirectoryPerson;
  /** Open beside the list. */
  open?: boolean;
  presence?: PresenceEntry;
  /** What this viewer calls them (a renamed favorite). */
  label?: string;
}

export const PersonRow = memo(function PersonRow({ p, open = false, presence, label }: PersonProps) {
  const sub = [label ? p.name : "", p.title, p.department].filter(Boolean).join(" · ");
  return (
    <li className={`flex items-center gap-1 rounded-lg pr-1 ${open ? "bg-compass-50" : "hover:bg-slate-50"}`}>
      <Link
        href={`/directory/${p.id}`}
        prefetch={false}
        {...OPENS}
        aria-current={open || undefined}
        className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2 py-1.5"
      >
        <Avatar p={p} size={9} presence={presence} />
        <span className="min-w-0">
          <span className={`flex items-center gap-1.5 text-sm font-medium ${open ? "text-compass-700" : "text-slate-900"}`}>
            <span className="truncate">{label ?? p.name}</span>
            {p.pin_order != null && <Pin className="h-3 w-3 shrink-0 text-compass-500" aria-label="Pinned by an admin" />}
          </span>
          {sub && <span className="block truncate text-xs text-slate-500">{sub}</span>}
        </span>
      </Link>
      <Star p={p} />
    </li>
  );
});

export const PersonCard = memo(function PersonCard({ p, open = false, presence, label, fields }: PersonProps & { fields: DirectoryField[] }) {
  const officeField = fields.find((f) => f.key === "office");
  const office = officeField ? displayValue(officeField, p.office) : p.office;
  const cardFields = fields.filter((f) => f.show_in_card && !f.builtin && f.kind !== "people");
  const peopleFields = fields.filter((f) => f.kind === "people");
  const phoneExtras = cardFields.filter((f) => f.display === "phone" && p.custom?.[f.key]);
  return (
    <div className={`relative flex min-w-0 gap-3 rounded-xl border bg-surface p-4 shadow-xs ${open ? OPEN_RING : "border-slate-200"}`}>
      <div className="absolute right-2 top-2 flex items-center gap-0.5">
        {p.source === "graph" && p.email && (
          <a
            href={`https://teams.microsoft.com/l/chat/0/0?users=${encodeURIComponent(p.email)}`}
            target="_blank"
            rel="noreferrer"
            className={iconButtonClass("quiet", "sm", "text-slate-300 hover:text-compass-600")}
            data-tt="Chat in Teams"
            aria-label={`Chat with ${p.name} in Teams`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
          </a>
        )}
        <a href={`/api/directory/${p.id}/vcard`} className={iconButtonClass("quiet", "sm", "text-slate-300 hover:text-compass-600")} data-tt="Save contact" aria-label={`Save ${p.name} as a contact`}>
          <Contact className="h-3.5 w-3.5" />
        </a>
        {p.pin_order != null && <Pin className="h-3.5 w-3.5 text-compass-500" aria-label="Pinned by an admin" />}
        <Star p={p} />
      </div>
      <Avatar p={p} presence={presence} />
      <div className="min-w-0 pr-16">
        <Link href={`/directory/${p.id}`} prefetch={false} {...OPENS} aria-current={open || undefined} className="block truncate font-semibold text-slate-900 hover:text-compass-700">
          {label ?? p.name}
        </Link>
        {(label || p.title || p.department) && <p className="truncate text-sm text-slate-500">{[label ? p.name : "", p.title, p.department].filter(Boolean).join(" · ")}</p>}
        <div className="mt-1 space-y-0.5 text-sm">
          {p.email && <a href={`mailto:${p.email}`} className="block truncate text-compass-600 hover:underline">{p.email}</a>}
          {(p.phone || phoneExtras.length > 0) && (
            <p className="flex flex-wrap items-center gap-x-2 text-slate-600">
              {p.phone && (
                <a href={`tel:${p.phone}`} className="inline-flex items-center gap-1.5 hover:underline">
                  <Phone className="h-3.5 w-3.5 text-slate-400" /> {p.phone}
                </a>
              )}
              {phoneExtras.map((f) => (
                <span key={f.key} className="text-slate-500">
                  {f.label} <a href={`tel:${p.custom[f.key]}`} className="text-slate-600 hover:underline">{p.custom[f.key]}</a>
                </span>
              ))}
            </p>
          )}
          {p.mobile && (
            <a href={`tel:${p.mobile}`} className="flex items-center gap-1.5 text-slate-600 hover:underline">
              <Smartphone className="h-3.5 w-3.5 text-slate-400" /> {p.mobile}
            </a>
          )}
          {office && (
            <p className="flex items-center gap-1.5 text-slate-500">
              <MapPin className="h-3.5 w-3.5" /> {office}
            </p>
          )}
          {peopleFields.map((f) => {
            const out = p.links[f.key] ?? [];
            const inn = p.linked_by[f.key] ?? [];
            return (
              <div key={f.key} className="text-slate-500">
                {out.length > 0 && <p>{f.label}: {out.map((r) => r.name).join(", ")}</p>}
                {inn.length > 0 && (
                  <p>
                    {f.inverse_label || `${f.label} to`}:{" "}
                    {inn.length > 3 ? `${inn.slice(0, 3).map((r) => r.name).join(", ")} and ${inn.length - 3} more` : inn.map((r) => r.name).join(", ")}
                  </p>
                )}
              </div>
            );
          })}
          {cardFields
            .filter((f) => f.display !== "phone" && p.custom?.[f.key])
            .map((f) =>
              f.display === "tag" ? (
                <div key={f.key} className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-xs text-slate-500">{f.label}</span>
                  <FieldChips field={f} value={p.custom[f.key]} />
                </div>
              ) : (
                <p key={f.key} className="text-slate-500">{f.label}: {displayValue(f, p.custom[f.key])}</p>
              )
            )}
        </div>
      </div>
    </div>
  );
});

export const GroupTile = memo(function GroupTile({ p, open = false, presence, label, head = false, assistantLabel }: PersonProps & { head?: boolean; assistantLabel: string }) {
  const assistants = p.links.assistant ?? [];
  return (
    <Link
      href={`/directory/${p.id}`}
      prefetch={false}
      {...OPENS}
      aria-current={open || undefined}
      className={`flex min-w-0 items-center gap-3 rounded-lg border bg-surface px-3 py-2 hover:border-compass-300 ${open ? OPEN_RING : "border-slate-200"}`}
    >
      <Avatar p={p} size={10} presence={presence} />
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 text-sm font-medium text-slate-900">
          <span className="truncate">{label ?? p.name}</span>
          {head && <span className={`${chipClass("info", "sm")} shrink-0`}>Head</span>}
        </p>
        <p className="truncate text-xs text-slate-500">{[label ? p.name : "", p.title, p.phone || p.mobile].filter(Boolean).join(" · ")}</p>
        {assistants.length > 0 && <p className="truncate text-xs text-slate-500">{assistantLabel}: {assistants.map((a) => a.name).join(", ")}</p>}
      </div>
    </Link>
  );
});

export function SectionHeader({ label, count, meta, icon, fixHref }: { label: string; count: number; meta?: string; icon?: React.ReactNode; fixHref?: string }) {
  return (
    <h2 className="mb-2 flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
      {icon}
      {label}
      <span className="text-xs font-normal text-slate-500">({count})</span>
      {meta && <span className="text-xs font-normal normal-case tracking-normal text-slate-500">· {meta}</span>}
      {fixHref && (
        <Link href={fixHref} className="ml-1 text-xs font-medium normal-case tracking-normal text-compass-600 hover:underline">
          Fill these in
        </Link>
      )}
    </h2>
  );
}

/** One of the month's strips: a heading and the people, five at a time. */
export function MilestoneCard({ icon, title, items }: { icon: React.ReactNode; title: string; items: { id: number; name: string; detail: string }[] }) {
  const [all, setAll] = useState(false);
  if (!items.length) return null;
  const shown = all ? items : items.slice(0, 5);
  return (
    <div className="rounded-xl border border-slate-200 bg-surface p-3 shadow-xs">
      <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
        {icon} {title} <span className="font-normal text-slate-500">({items.length})</span>
      </p>
      <ul className="space-y-0.5 text-sm">
        {shown.map((it) => (
          <li key={it.id} className="flex items-baseline justify-between gap-2">
            <Link href={`/directory/${it.id}`} prefetch={false} className="truncate font-medium text-slate-800 hover:text-compass-700">{it.name}</Link>
            <span className="shrink-0 text-xs text-slate-500">{it.detail}</span>
          </li>
        ))}
      </ul>
      {items.length > 5 && (
        <button type="button" onClick={() => setAll((a) => !a)} className="mt-1 text-xs font-medium text-compass-600 hover:underline">
          {all ? "Show fewer" : `Show all ${items.length}`}
        </button>
      )}
    </div>
  );
}
