"use client";

// A space's front page (1.29.5, four looks since 1.37.0; STYLEGUIDE §A
// space's page): its top, which is all the looks differ in (FrontTop), where
// to start, then everything in the space, what changed and who to ask
// (FrontRest). It keeps itself: with nothing pinned it says what people read
// most, and a part with nothing in it isn't there (lib/space-front decides
// what). Whoever looks after it gets a pin on what is read most, and a menu on
// what is pinned.

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, BookOpen, ChevronRight, ListChecks, Pin, PinOff, ScrollText, Wrench, type LucideIcon } from "lucide-react";
import { StatusBadge } from "@/components/Badges";
import { Button, iconButtonClass } from "@/components/Button";
import { PersonAvatar } from "@/components/dashboard/PersonAvatar";
import { EYEBROW_TEXT, SectionHeading } from "@/components/Heading";
import { MoreMenu } from "@/components/MoreMenu";
import { PageContainer } from "@/components/PageWidth";
import { RelativeTime } from "@/components/RelativeTime";
import type { AskPerson, FrontStyle, SpaceFrontData } from "@/lib/space-front-shared";
import type { SpaceDoc } from "@/lib/space-list-shared";
import type { DocType } from "@/lib/types";
import { useSpaceFront } from "./use-space-front";

const TYPE_ICON: Record<DocType, LucideIcon> = { sop: ListChecks, technical: Wrench, policy: ScrollText, knowledge: BookOpen };
function TypeIcon({ type, className }: { type: DocType; className: string }) {
  const Icon = TYPE_ICON[type] ?? BookOpen;
  return <Icon className={className} aria-hidden />;
}

/** The documents the page starts with: the pinned ones, else what is read most. */
export interface Start {
  docs: SpaceDoc[];
  pinned: boolean;
  /** A document's own control, for who looks after the page. */
  control: (d: SpaceDoc) => ReactNode;
}

export function useStart(spaceId: number, front: SpaceFrontData, docs: SpaceDoc[]): Start {
  const byId = new Map(docs.map((d) => [d.id, d]));
  const some = (ids: number[]) => ids.flatMap((id) => byId.get(id) ?? []);
  const pins = some(front.pins);
  const pinned = pins.length > 0;
  const shown = pinned ? pins : some(front.popular);
  const actions = useSpaceFront(spaceId);
  const [busy, setBusy] = useState(false);
  const act = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    await fn();
    setBusy(false);
  };
  const control = (d: SpaceDoc) => {
    if (!front.canManage) return null;
    if (!pinned) {
      return (
        <button type="button" disabled={busy} onClick={() => void act(() => actions.pin(d.id, d.title))} aria-label={`Pin ${d.title}`} data-tt="Pin it here" className={iconButtonClass("quiet", "sm")}>
          <Pin aria-hidden />
        </button>
      );
    }
    const i = shown.indexOf(d);
    return (
      <MoreMenu
        name={d.title}
        disabled={busy}
        items={[
          { key: "earlier", label: "Move earlier", icon: <ArrowLeft />, disabled: i === 0, onClick: () => void act(() => actions.move(d.id, -1)) },
          { key: "later", label: "Move later", icon: <ArrowRight />, disabled: i === shown.length - 1, onClick: () => void act(() => actions.move(d.id, 1)) },
          { key: "unpin", label: "Unpin", icon: <PinOff />, separated: true, onClick: () => void act(() => actions.unpin(d.id, d.title)) },
        ]}
      />
    );
  };
  return { docs: shown, pinned, control };
}

const startName = (start: Start) => (start.pinned ? "Start here" : "Most read");

/** A document as a tile: its type's icon, its title and what it is about. On a phone the icon is beside them. */
export function DocTiles({ docs, control }: { docs: SpaceDoc[]; control?: (d: SpaceDoc) => ReactNode }) {
  return (
    // Up to four share the row; more keep the size four have. Four are four, two and two, or one under the other, never three and one.
    <ul className={`grid gap-3 ${docs.length > 4 ? "grid-cols-[repeat(auto-fill,minmax(min(100%,13.5rem),1fr))]" : docs.length === 4 ? "@md:grid-cols-2 @4xl:grid-cols-4" : "grid-cols-[repeat(auto-fit,minmax(min(100%,13.5rem),1fr))]"}`}>
      {docs.map((d) => (
        <li key={d.id} className="group relative flex min-w-0 gap-3 rounded-xl border border-slate-200 bg-surface p-4 shadow-xs transition hover:border-compass-300 sm:block">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-compass-50 sm:mb-3">
            <TypeIcon type={d.type} className="h-5 w-5 text-compass-600" />
          </span>
          <span className="block min-w-0 flex-1">
            {/* Stretched over the tile; the menu sits above it. */}
            <Link href={`/doc/${d.id}`} className="line-clamp-2 font-semibold text-slate-900 after:absolute after:inset-0 after:rounded-xl group-hover:text-compass-700">
              {d.title}
            </Link>
            {d.summary && <span className="mt-1 line-clamp-2 text-sm text-slate-500">{d.summary}</span>}
            {d.status === "draft" && (
              <span className="mt-1.5 block">
                <StatusBadge status="draft" />
              </span>
            )}
          </span>
          {control?.(d) && <span className="relative z-10 -mr-1.5 -mt-1.5 self-start print:hidden sm:absolute sm:right-3.5 sm:top-3.5 sm:m-0">{control(d)}</span>}
        </li>
      ))}
    </ul>
  );
}

/** The row under the top, and how it is chosen when it is empty. */
export function StartRow({ start, canPin, onPin }: { start: Start; canPin: boolean; onPin: () => void }) {
  if (start.docs.length > 0) {
    return (
      <section aria-label={startName(start)} className="@container">
        <h2 className="sr-only">{startName(start)}</h2>
        <DocTiles docs={start.docs} control={start.control} />
      </section>
    );
  }
  return canPin ? <ChooseStart onPin={onPin} /> : null;
}

/** Where the starting places would be, for who can choose them. */
function ChooseStart({ onPin }: { onPin: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-slate-300 px-4 py-3 text-sm text-slate-600 print:hidden">
      Pick the documents people should start with. They show here, first thing.
      <Button variant="secondary" size="sm" icon={<Pin />} onClick={onPin}>
        Choose them
      </Button>
    </div>
  );
}

/** The starting places inside the "Two halves" top. */
function StartList({ start }: { start: Start }) {
  return (
    <section aria-label={startName(start)} className="min-w-0 bg-compass-50 px-2 py-4 sm:px-5 sm:py-6">
      <h2 className={`${EYEBROW_TEXT} mb-1 px-3`}>{startName(start)}</h2>
      <ul>
        {start.docs.map((d) => (
          <li key={d.id} className="group relative flex items-center gap-3.5 rounded-lg px-3 py-2.5 transition hover:bg-surface">
            <TypeIcon type={d.type} className="h-5 w-5 shrink-0 text-compass-600" />
            <span className="min-w-0 flex-1">
              <Link href={`/doc/${d.id}`} className="line-clamp-2 font-semibold text-slate-900 after:absolute after:inset-0 after:rounded-lg group-hover:text-compass-700">
                {d.title}
              </Link>
              {d.summary && <span className={`text-sm text-slate-500 ${start.docs.length > 4 ? "line-clamp-1" : "line-clamp-2"}`}>{d.summary}</span>}
            </span>
            {d.status === "draft" && <StatusBadge status="draft" />}
            {start.control(d) ? <span className="relative z-10 print:hidden">{start.control(d)}</span> : <ChevronRight className="h-4 w-4 shrink-0 text-compass-600" aria-hidden />}
          </li>
        ))}
      </ul>
    </section>
  );
}

export interface FrontSpace {
  name: string;
  description: string;
  icon: string;
  color: string;
}

function Emblem({ space, className }: { space: FrontSpace; className: string }) {
  return (
    <span aria-hidden className={`grid h-13 w-13 shrink-0 place-items-center rounded-xl text-2xl ${className}`} style={className.includes("bg-") ? undefined : { backgroundColor: `${space.color}1a` }}>
      {space.icon}
    </span>
  );
}

/**
 * The top in the space's own style, and the page under it. Each look only
 * places the same things: the name, what the space is for, the actions, the
 * search. `start` goes into the top in "Two halves" and under it in the rest.
 */
export function FrontFrame({ style, space, actions, search, start, lifted, children }: { style: FrontStyle; space: FrontSpace; actions: ReactNode; search: ReactNode; start: Start; /** The starting places come first under it: the band goes on behind them. */ lifted: boolean; children: ReactNode }) {
  const about = space.description.trim();
  if (style === "open") {
    return (
      <PageContainer>
        <div className="flex justify-end">{actions}</div>
        <div className="flex flex-col items-center pb-8 pt-4 text-center">
          <Emblem space={space} className="" />
          <h1 className="mt-3 max-w-full break-words text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">{space.name}</h1>
          {about && <p className="mt-1.5 max-w-2xl text-lg text-slate-500">{about}</p>}
          <div className="mt-5 w-full max-w-160 text-left">{search}</div>
        </div>
        {children}
      </PageContainer>
    );
  }
  if (style === "soft") {
    return (
      <>
        {/* Its color goes to the page's edges, never to the blue strip: `.front-band` (globals.css) keeps an edge where there is no panel between them. */}
        <div className="front-band bg-compass-100 dark:bg-compass-50">
          <PageContainer className={lifted ? "pb-16! sm:pb-20!" : ""}>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex min-w-0 items-center gap-4">
                <Emblem space={space} className="bg-surface" />
                <div className="min-w-0">
                  <h1 className="break-words text-3xl font-bold tracking-tight text-slate-900">{space.name}</h1>
                  {about && <p className="text-slate-700">{about}</p>}
                </div>
              </div>
              {actions}
            </div>
            <div className="mt-5 max-w-150">{search}</div>
          </PageContainer>
        </div>
        <PageContainer className={lifted ? "relative -mt-11 pt-0! sm:-mt-12" : "pt-6!"}>{children}</PageContainer>
      </>
    );
  }
  if (style === "halves") {
    return (
      <PageContainer>
        <div className="@container mb-8">
          <div className={`overflow-hidden rounded-2xl border border-slate-200 bg-surface shadow-xs ${start.docs.length > 0 ? "grid @3xl:grid-cols-[minmax(0,5fr)_minmax(0,4fr)]" : ""}`}>
            <div className="self-center p-5 sm:p-8">
              <Emblem space={space} className="" />
              <h1 className="mt-3 break-words text-3xl font-bold tracking-tight text-slate-900">{space.name}</h1>
              {about && <p className="mt-1 text-slate-500">{about}</p>}
              <div className="mt-5 max-w-160">{search}</div>
              <div className="mt-4">{actions}</div>
            </div>
            {start.docs.length > 0 && <StartList start={start} />}
          </div>
        </div>
        {children}
      </PageContainer>
    );
  }
  return (
    <PageContainer>
      <div className="mb-4 rounded-2xl bg-compass-800 p-5 text-white sm:p-7 print:bg-transparent print:p-0 print:text-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="break-words text-3xl font-bold tracking-tight">{space.name}</h1>
            {about && <p className="mt-1 text-white/85 print:text-slate-600">{about}</p>}
          </div>
          <div className="on-accent">{actions}</div>
        </div>
        <div className="mt-5 max-w-150">{search}</div>
      </div>
      {children}
    </PageContainer>
  );
}

/** What changed and who to ask, beside everything in the space. */
export function FrontRest({ front, docs, children }: { front: SpaceFrontData; docs: SpaceDoc[]; children: ReactNode }) {
  const byId = new Map(docs.map((d) => [d.id, d]));
  const changed = front.changed.flatMap((id) => byId.get(id) ?? []);
  const beside = changed.length > 0 || front.people.length > 0;
  return (
    <div className="@container mt-8">
      <div className={beside ? "grid gap-x-10 gap-y-8 @3xl:grid-cols-[minmax(0,1fr)_19rem]" : ""}>
        {children}
        {beside && (
          <div className="min-w-0 space-y-8">
            {changed.length > 0 && (
              <section aria-label="Changed this month">
                <SectionHeading>Changed this month</SectionHeading>
                <ul className="overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-xs">
                  {changed.map((d) => (
                    <li key={d.id} className="relative flex items-baseline gap-3 border-t border-slate-100 px-4 py-2.5 transition-colors first:border-t-0 hover:bg-slate-50/70">
                      <Link href={`/doc/${d.id}`} className="line-clamp-2 min-w-0 flex-1 text-sm font-medium text-slate-800 after:absolute after:inset-0">
                        {d.title}
                      </Link>
                      <RelativeTime value={d.updated_at} className="relative z-10 shrink-0 text-xs text-slate-500" />
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {front.people.length > 0 && (
              <section aria-label="Who to ask">
                <SectionHeading>Who to ask</SectionHeading>
                <ul className="overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-xs">
                  {front.people.map((p) => (
                    <PersonLine key={`${p.kind}${p.id}`} person={p} />
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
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
