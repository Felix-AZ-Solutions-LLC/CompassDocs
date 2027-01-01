"use client";

// A space's page (STYLEGUIDE §A space's page): its front page, or its list in
// the layout picked in the View menu. What they share lives here: the layout,
// the filters, the search, and the actions, which are the same everywhere.

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { FileText, Plus } from "lucide-react";
import { buttonClass, iconButtonClass } from "@/components/Button";
import { EmptyState } from "@/components/form";
import { SectionHeading } from "@/components/Heading";
import { SpacePageCommands } from "@/components/nav/DocPageCommands";
import { FavoriteButton } from "@/components/nav/Favorites";
import { PageContainer } from "@/components/PageWidth";
import { SpaceFound, SpaceSearchBox, useSpaceSearch } from "@/components/SpaceSearch";
import { SpaceViews } from "@/components/SpaceViews";
import { SubscribeButton } from "@/components/SubscribeButton";
import { keeps, SHOW, TYPES, type Show, type TypeFilter } from "@/lib/space-filter";
import { comparePages } from "@/lib/page-order";
import { SMALL_SPACE, type FrontStyle, type SpaceFrontData } from "@/lib/space-front-shared";
import { censusOf, countOf, listQuery, type CensusRow, type IndexDoc, type SpaceDoc } from "@/lib/space-list-shared";
import type { SpaceView } from "@/lib/types";
import { oneOf, useListParam } from "@/lib/use-list-state";
import { HandbookOnlyContext } from "./doc-row";
import type { Category } from "./layouts";
import { NoMatch } from "./NoMatch";
import { DocTiles, FrontFrame, FrontRest, StartRow, useStart } from "./SpaceFront";
import { SpaceFilters } from "./SpaceFilters";
import { SpaceFrontMenu, type FrontDialog } from "./SpaceFrontMenu";
import { SpaceIndex } from "./SpaceIndex";
import { Body, type ListRights } from "./SpaceList";
import { SpaceViewMenu, useSpaceView } from "./SpaceViewMenu";
import { useSpaceList, type FirstPages } from "./use-space-list";

export interface SpaceScreenProps {
  space: { id: number; slug: string; name: string; description: string; icon: string; color: string };
  /** Every document of a small space; of a large one, those its front page names. */
  docs: SpaceDoc[];
  /** More documents than one page of them: counted, and the first rows of what the server drew. */
  large?: { census: CensusRow[]; first: FirstPages };
  categories: Category[];
  /** What to open with: what this browser chose here last, else the space's own. */
  defaultView: SpaceView;
  nestedPages: boolean;
  rights: ListRights;
  /** Handbook-only documents (id → handbook titles), marked in every layout. */
  handbookOnly?: Record<number, string[]>;
  /** The names the viewer's own documents carry, for "Mine". */
  me?: string[];
  front: SpaceFrontData;
  style: FrontStyle;
  /** May start a document here. */
  canCreate?: boolean;
  sub?: { state: "subscribed" | "muted" | null; viaGroup: boolean };
  /** Said over the documents, to who looks after the space. */
  notice?: ReactNode;
}

const NO_MARKS: Record<number, string[]> = {};
const NOBODY: string[] = [];

export function SpaceScreen({ space, docs, large, categories, defaultView, nestedPages, rights, handbookOnly = NO_MARKS, me = NOBODY, front, style, canCreate = false, sub = { state: null, viaGroup: false }, notice }: SpaceScreenProps) {
  const [view, pick] = useSpaceView(space.id, defaultView, nestedPages);
  const [show, setShow] = useListParam("show", oneOf(SHOW, ""), { clears: ["rows"] });
  const [type, setType] = useListParam("type", oneOf(["", ...TYPES], ""), { clears: ["rows"] });
  const [dialog, setDialog] = useState<FrontDialog | null>(null);
  const search = useSpaceSearch(space.id);
  const start = useStart(space.id, front, docs);
  const census = useMemo(() => large?.census ?? censusOf(docs, me), [large, docs, me]);
  const empty = countOf(census) === 0;
  const filters = { census, show, type, onShow: setShow, onType: setType };

  const actions = (
    // On a phone this wraps below the name instead of sliding New off the right edge: the small ones first, View and New under them.
    <div className="space-actions flex flex-wrap items-center gap-2 print:hidden">
      <SpacePageCommands id={space.id} slug={space.slug} name={space.name} canCreate={canCreate} />
      <FavoriteButton kind="space" id={space.id} className={iconButtonClass("bordered", "md")} />
      <SubscribeButton spaceId={space.id} initialState={sub.state} initialViaGroup={sub.viaGroup} />
      {!empty && (
        <div className="max-sm:order-1">
          <SpaceViewMenu view={view} onPick={pick} nested={nestedPages} />
        </div>
      )}
      <div className="flex gap-2 max-sm:contents">
        {canCreate && (
          <Link href={`/doc/new?space=${space.slug}`} aria-label={`New in ${space.name}`} className={buttonClass("primary", "md", view === "front" && style === "blue" ? "nav-new max-sm:order-1" : "max-sm:order-1")}>
            <Plus className="h-4 w-4" aria-hidden /> New
          </Link>
        )}
        {front.canManage && (
          <SpaceFrontMenu
            spaceId={space.id}
            name={space.name}
            front={front}
            style={style}
            docs={large ? undefined : docs}
            open={dialog}
            onOpen={setDialog}
          />
        )}
      </div>
    </div>
  );
  const nothing = (
    <EmptyState
      icon={<FileText />}
      title="No documents in this space yet"
      body={`Everything published to ${space.name} will be listed here.${canCreate ? "" : " Ask an editor to add the first document."}`}
      action={canCreate ? { href: `/doc/new?space=${space.slug}`, label: "Create the first one", icon: <Plus /> } : undefined}
    />
  );

  if (view === "front") {
    return (
      <HandbookOnlyContext.Provider value={handbookOnly}>
        <FrontFrame style={style} space={space} start={start} actions={actions} search={<SpaceSearchBox search={search} spaceName={space.name} placeholder="What do you need help with?" large />} lifted={start.docs.length > 0 && !empty && !notice && !search.found && !search.failed}>
            {notice}
            <SpaceFound search={search} spaceName={space.name}>
              {empty ? (
                <div className="mt-4">{nothing}</div>
              ) : (
                <div role="region" aria-label="Front page">
                  {(style !== "halves" || start.docs.length === 0) && <StartRow start={start} canPin={front.canManage} onPin={() => setDialog("pin")} />}
                  <FrontRest front={front} docs={docs}>
                    <section aria-label="Everything in this space" className="@container min-w-0">
                      <SectionHeading>Everything in this space</SectionHeading>
                      <SpaceFilters {...filters} />
                      {countOf(census, show, type) === 0 ? (
                        <NoMatch onClear={() => (setShow(""), setType(""))} />
                      ) : large ? (
                        <LargeIndex spaceId={space.id} first={large.first} show={show} type={type} categories={categories} nested={nestedPages} />
                      ) : (
                        <SmallIndex docs={docs} show={show} type={type} me={me} categories={categories} nested={nestedPages} />
                      )}
                    </section>
                  </FrontRest>
                </div>
              )}
            </SpaceFound>
        </FrontFrame>
      </HandbookOnlyContext.Provider>
    );
  }

  return (
    <PageContainer>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl text-2xl" style={{ backgroundColor: `${space.color}1a` }}>
            {space.icon}
          </div>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-slate-900">{space.name}</h1>
            <p className="text-slate-500">{space.description}</p>
          </div>
        </div>
        {actions}
      </div>
      {notice}
      <SpaceSearchBox search={search} spaceName={space.name} className="mb-6" />
      <SpaceFound search={search} spaceName={space.name}>
        {empty ? nothing : <SpaceViews {...filters} {...{ view, docs, large, categories, nestedPages, rights, me }} spaceId={space.id} handbookOnly={handbookOnly} />}
      </SpaceFound>
    </PageContainer>
  );
}

function SmallIndex({ docs, show, type, me, categories, nested }: { docs: SpaceDoc[]; show: Show; type: TypeFilter; me: string[]; categories: Category[]; nested: boolean }) {
  const shown = useMemo(() => docs.filter((d) => keeps(d, show, type, me)).sort(comparePages), [docs, show, type, me]);
  // A handful of titles in two columns looks unfinished; what they are about fits as well.
  return docs.length <= SMALL_SPACE ? <DocTiles docs={shown} /> : <SpaceIndex docs={shown} categories={categories} nested={nested} />;
}

function LargeIndex({ spaceId, first, show, type, categories, nested }: { spaceId: number; first: FirstPages; show: Show; type: TypeFilter; categories: Category[]; nested: boolean }) {
  const list = useSpaceList<IndexDoc>(spaceId, listQuery({ list: "index", show, type }), first);
  return <Body list={list}>{(page) => <SpaceIndex docs={page.docs} categories={categories} nested={nested} />}</Body>;
}
