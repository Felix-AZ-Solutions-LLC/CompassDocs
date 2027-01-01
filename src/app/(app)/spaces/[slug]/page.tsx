import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { listSpaceCategories, getSubscriptionState, listSpaces } from "@/lib/db";
import { SpaceScreen } from "@/components/space/SpaceScreen";
import { getCurrentUser, requireUser } from "@/lib/auth";
import { spaceFront } from "@/lib/space-front";
import { frontStyle } from "@/lib/space-front-shared";
import { canPublishDirectly, spaceScopeFor, scopeAllows, canEditSpace, userHolds } from "@/lib/access";
import { findScopeAllows, handbookOnlyMarks } from "@/lib/handbook-visibility";
import type { HandbookOnlyMark } from "@/lib/handbook-visibility";
import { SpaceHandbookNotice } from "@/components/handbooks/SpaceHandbookNotice";
import { spaceCensus, spaceDocs, spaceDocsById, spaceIndex, spaceList } from "@/lib/space-list";
import { listFor } from "@/lib/space-list-for";
import { BOARD_PAGE, listKey, MOST, PAGE, SORT, type ListQuery } from "@/lib/space-list-shared";
import { listsOf } from "@/lib/space-layouts";
import { SHOW, TYPES } from "@/lib/space-filter";
import { one, oneOf, whole } from "@/lib/list-params";
import { readSpaceView, VIEW_COOKIE } from "@/lib/space-view-pref";
import { SPACE_VIEWS } from "@/lib/types";

import type { Metadata } from "next";
import { cachedSpace } from "@/lib/page-data";
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const space = await cachedSpace(slug).catch(() => undefined);
  // A space the reader cannot see is titled exactly like an address with no
  // space behind it: the tab must not name a private space the page itself
  // answers "not found" for (1.19.0, alongside Request access).
  const user = space ? await getCurrentUser() : null;
  const visible = !!space && !!user && scopeAllows(await spaceScopeFor(user), space.id);
  return { title: visible ? space!.name : "Space" };
}

export default async function SpacePage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const { slug } = await params;
  const space = await cachedSpace(slug);
  if (!space) notFound();
  if (!scopeAllows(await spaceScopeFor(user), space.id)) notFound();

  // What this person is listed here: drafts, and (Handbooks 1.18.0, H6) the
  // handbook-only documents, are for the people who look after the space.
  const mine = await listFor(user, space.id);
  const { drafts: isEditor, find, nested: nestedOn } = mine;
  const [index, census, categories, sub, canAuthor, sp, jar] = await Promise.all([
    spaceIndex(mine),
    spaceCensus(mine),
    listSpaceCategories(space.id),
    getSubscriptionState(space.id, user.id),
    canEditSpace(user, space.id),
    searchParams,
    cookies(),
  ]);
  const marks: Map<number, HandbookOnlyMark> = findScopeAllows(find!, space.id)
    ? await handbookOnlyMarks(index.map((d) => d.id))
    : new Map();
  const handbookOnly: Record<number, string[]> = {};
  const noticeHandbooks = new Map<number, { id: number; title: string }>();
  for (const m of marks.values()) {
    handbookOnly[m.docId] = m.handbooks.map((h) => h.title);
    for (const h of m.handbooks) noticeHandbooks.set(h.id, h);
  }

  // Move targets for bulk actions: spaces this user can see (the API enforces
  // edit rights on the chosen target).
  const moveTargets = canAuthor
    ? (await listSpaces(await spaceScopeFor(user))).map((s) => ({ id: s.id, name: s.name }))
    : [];

  // 1.29.5: where to start, what changed, who to ask; made from the same list.
  const front = await spaceFront(user, space.id, index);
  // The layout this browser last chose here, else the space's own. Of a large
  // space only its first rows are read (1.37.0); a small one is sent whole.
  const usual = readSpaceView(jar.get(VIEW_COOKIE)?.value, space.id) ?? space.default_view ?? "front";
  const isLarge = index.length > PAGE;
  const docs = isLarge ? await spaceDocsById(mine, [...new Set([...front.pins, ...front.popular, ...front.changed])]) : await spaceDocs(mine);
  const first = isLarge ? await firstPages() : {};

  async function firstPages() {
    const view = oneOf(SPACE_VIEWS, usual).read(one(sp.view));
    const queries = listsOf(view === "tree" && !nestedOn ? "cards" : view, {
      show: oneOf(SHOW, "").read(one(sp.show)),
      type: oneOf(["", ...TYPES], "").read(one(sp.type)),
      sort: SORT.read(one(sp.sort)),
      by: oneOf(["status", "type"], "status").read(one(sp.by)),
    });
    // Back to a longer list: all that was on screen.
    const rows = Math.min(MOST, Math.max(PAGE, whole(PAGE).read(one(sp.rows))));
    const read = async (q: ListQuery) => [listKey(q), await spaceList(mine, q, { offset: 0, limit: q.group ? BOARD_PAGE : rows })] as const;
    return Object.fromEntries(await Promise.all(queries.map(read)));
  }

  return (
    <SpaceScreen
      space={{ id: space.id, slug: space.slug, name: space.name, description: space.description, icon: space.icon, color: space.color }}
      docs={docs}
      large={isLarge ? { census, first } : undefined}
      categories={categories.map((c) => ({ id: c.id, name: c.name }))}
      defaultView={usual}
      nestedPages={nestedOn}
      rights={{
        bulk: isEditor && canAuthor,
        canMove: nestedOn && isEditor && canAuthor && (await userHolds(user, "document.move", { spaceId: space.id, legacyMin: "editor" })),
        canPublish: await canPublishDirectly(user, space.id),
        moveTargets,
      }}
      handbookOnly={handbookOnly}
      me={mine.me}
      front={front}
      style={frontStyle(space.front_style)}
      canCreate={isEditor && canAuthor}
      sub={{ state: sub.state, viaGroup: sub.viaGroup }}
      notice={marks.size > 0 && <SpaceHandbookNotice count={marks.size} handbooks={[...noticeHandbooks.values()].sort((a, b) => a.title.localeCompare(b.title))} />}
    />
  );
}
