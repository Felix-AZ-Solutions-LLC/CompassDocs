"use client";

// A space's front page (1.29.5, STYLEGUIDE §A space's page): where to start,
// what changed, who to ask, above the space's own list. It keeps itself: with
// nothing pinned it says what people read most, and a part with nothing in it
// isn't there (lib/space-front decides what). Whoever looks after it gets a
// pin on what is read most, and a menu on what is pinned.

import Link from "next/link";
import { ArrowLeft, ArrowRight, BookOpen, ListChecks, Pin, PinOff, ScrollText, Wrench, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { StatusBadge } from "@/components/Badges";
import { iconButtonClass } from "@/components/Button";
import { PersonAvatar } from "@/components/dashboard/PersonAvatar";
import { EYEBROW_TEXT } from "@/components/Heading";
import { MoreMenu } from "@/components/MoreMenu";
import { RelativeTime } from "@/components/RelativeTime";
import type { AskPerson, SpaceFrontData } from "@/lib/space-front-shared";
import type { DocType, DocumentWithSpace } from "@/lib/types";
import { useSpaceFront } from "./use-space-front";

const TYPE_ICON: Record<DocType, LucideIcon> = { sop: ListChecks, technical: Wrench, policy: ScrollText, knowledge: BookOpen };

export function frontIsEmpty(front: SpaceFrontData): boolean {
  return front.pins.length + front.popular.length + front.changed.length + front.people.length === 0;
}

export function SpaceFront({ spaceId, front, docs }: { spaceId: number; front: SpaceFrontData; docs: DocumentWithSpace[] }) {
  const byId = new Map(docs.map((d) => [d.id, d]));
  const some = (ids: number[]) => ids.flatMap((id) => byId.get(id) ?? []);
  const pins = some(front.pins);
  const popular = some(front.popular);
  const changed = some(front.changed);
  const start = pins.length ? pins : popular;
  const actions = useSpaceFront(spaceId);
  const [busy, setBusy] = useState(false);
  const act = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    await fn();
    setBusy(false);
  };

  return (
    <section aria-label="Front page" className="@container mb-8 space-y-6">
      {start.length > 0 && (
        <div>
          <h2 className={`${EYEBROW_TEXT} mb-2`}>{pins.length ? "Start here" : "Most read"}</h2>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,13rem),1fr))] gap-3">
            {start.map((d, i) => {
              const Icon = TYPE_ICON[d.type] ?? BookOpen;
              return (
                <li
                  key={d.id}
                  className="group relative flex items-start gap-3 rounded-xl border border-slate-200 bg-surface p-3.5 shadow-xs transition hover:border-compass-300"
                >
                  <Icon className="mt-0.5 h-5 w-5 shrink-0 text-compass-600" aria-hidden />
                  <span className="min-w-0 flex-1">
                    {/* Stretched over the tile; the menu sits above it. */}
                    <Link href={`/doc/${d.id}`} className="line-clamp-2 text-sm font-semibold text-slate-900 after:absolute after:inset-0 after:rounded-xl group-hover:text-compass-700">
                      {d.title}
                    </Link>
                    {d.status === "draft" && (
                      <span className="mt-1 block">
                        <StatusBadge status="draft" />
                      </span>
                    )}
                  </span>
                  {front.canManage && (
                    <span className="relative z-10 -mr-1.5 -mt-1.5 print:hidden">
                      {pins.length ? (
                        <MoreMenu
                          name={d.title}
                          disabled={busy}
                          items={[
                            { key: "earlier", label: "Move earlier", icon: <ArrowLeft />, disabled: i === 0, onClick: () => void act(() => actions.move(d.id, -1)) },
                            { key: "later", label: "Move later", icon: <ArrowRight />, disabled: i === start.length - 1, onClick: () => void act(() => actions.move(d.id, 1)) },
                            { key: "unpin", label: "Unpin", icon: <PinOff />, separated: true, onClick: () => void act(() => actions.unpin(d.id, d.title)) },
                          ]}
                        />
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void act(() => actions.pin(d.id, d.title))}
                          aria-label={`Pin ${d.title}`}
                          data-tt="Pin it here"
                          className={iconButtonClass("quiet", "sm")}
                        >
                          <Pin aria-hidden />
                        </button>
                      )}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {(changed.length > 0 || front.people.length > 0) && (
        <div className={changed.length > 0 && front.people.length > 0 ? "grid gap-6 @3xl:grid-cols-[minmax(0,1fr)_20rem]" : ""}>
          {changed.length > 0 && (
            <div className="min-w-0">
              <h2 className={`${EYEBROW_TEXT} mb-2`}>Changed this month</h2>
              <ul className="overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-xs">
                {changed.map((d) => (
                  <li key={d.id} className="relative flex items-center gap-3 border-t border-slate-100 px-4 py-2.5 transition-colors first:border-t-0 hover:bg-slate-50/70">
                    <Link href={`/doc/${d.id}`} className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800 after:absolute after:inset-0">
                      {d.title}
                    </Link>
                    <RelativeTime value={d.updated_at} className="relative z-10 shrink-0 text-xs text-slate-500" />
                  </li>
                ))}
              </ul>
            </div>
          )}
          {front.people.length > 0 && (
            <div className="min-w-0">
              <h2 className={`${EYEBROW_TEXT} mb-2`}>Who to ask</h2>
              <ul className="overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-xs">
                {front.people.map((p) => (
                  <PersonLine key={`${p.kind}${p.id}`} person={p} />
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function PersonLine({ person }: { person: AskPerson }) {
  return (
    <li className={`relative flex items-center gap-3 border-t border-slate-100 px-4 py-2.5 first:border-t-0 ${person.href ? "transition-colors hover:bg-slate-50/70" : ""}`.trim()}>
      <PersonAvatar person={person} />
      <span className="min-w-0 flex-1">
        {person.href ? (
          <Link href={person.href} className="block truncate text-sm font-medium text-slate-800 after:absolute after:inset-0">
            {person.name}
          </Link>
        ) : (
          <span className="block truncate text-sm font-medium text-slate-800">{person.name}</span>
        )}
        {person.title && <span className="block truncate text-xs text-slate-500">{person.title}</span>}
      </span>
    </li>
  );
}
