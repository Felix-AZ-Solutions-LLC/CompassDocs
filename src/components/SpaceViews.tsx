"use client";

// A space's list (STYLEGUIDE §A space's page): the filter chips, then its
// documents in the layout picked in the View menu. A filter (1.29.5) goes for
// every layout.

import type { Show, TypeFilter } from "@/lib/space-filter";
import { countOf, type CensusRow, type SpaceDoc } from "@/lib/space-list-shared";
import type { SpaceView } from "@/lib/types";
import { HandbookOnlyContext } from "./space/doc-row";
import type { Category } from "./space/layouts";
import { NoMatch } from "./space/NoMatch";
import { SpaceFilters } from "./space/SpaceFilters";
import { SpaceList, type ListRights } from "./space/SpaceList";
import type { FirstPages } from "./space/use-space-list";

export function SpaceViews({
  view,
  census,
  show,
  type,
  onShow,
  onType,
  docs,
  large,
  handbookOnly,
  ...list
}: {
  view: SpaceView;
  census: CensusRow[];
  show: Show;
  type: TypeFilter;
  onShow: (v: Show) => void;
  onType: (v: TypeFilter) => void;
  docs: SpaceDoc[];
  large?: { first: FirstPages };
  categories: Category[];
  spaceId: number;
  nestedPages: boolean;
  rights: ListRights;
  handbookOnly: Record<number, string[]>;
  me: string[];
}) {
  return (
    <HandbookOnlyContext.Provider value={handbookOnly}>
      <SpaceFilters {...{ census, show, type, onShow, onType }} />
      <section aria-label="Documents">
        {countOf(census, show, type) === 0 ? (
          <NoMatch onClear={() => (onShow(""), onType(""))} />
        ) : (
          <SpaceList {...list} {...{ view, show, type, census }} docs={large ? null : docs} first={large?.first} />
        )}
      </section>
    </HandbookOnlyContext.Provider>
  );
}
