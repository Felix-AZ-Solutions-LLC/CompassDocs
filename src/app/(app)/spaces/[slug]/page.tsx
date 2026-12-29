import Link from "next/link";
import { buttonClass, iconButtonClass } from "@/components/Button";
import { SpacePageCommands } from "@/components/nav/DocPageCommands";
import { FavoriteButton } from "@/components/nav/Favorites";
import { notFound } from "next/navigation";
import { FileText, Plus } from "lucide-react";
import {
  getSpaceBySlug,
  listDocumentsBySpace,
  listSpaceCategories,
  getSubscriptionState,
  listSpaces,
} from "@/lib/db";
import { SubscribeButton } from "@/components/SubscribeButton";
import { SpaceSearch } from "@/components/SpaceSearch";
import { SpaceViews } from "@/components/SpaceViews";
import { EmptyState } from "@/components/form";
import { PageContainer } from "@/components/PageWidth";
import { getCurrentUser, requireUser } from "@/lib/auth";
import { spaceFront } from "@/lib/space-front";
import { SpaceFrontMenu } from "@/components/space/SpaceFrontMenu";
import { canPublishDirectly, canSeeDrafts, spaceScopeFor, scopeAllows, canEditSpace, userHolds } from "@/lib/access";
import { getAppSettings } from "@/lib/settings-store";
import { getApprovalMode } from "@/lib/db";
import { findScopeFor, findScopeAllows, handbookOnlyMarks } from "@/lib/handbook-visibility";
import type { HandbookOnlyMark } from "@/lib/handbook-visibility";
import { SpaceHandbookNotice } from "@/components/handbooks/SpaceHandbookNotice";
import type { DocumentWithSpace } from "@/lib/types";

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

export default async function SpacePage({ params }: { params: Promise<{ slug: string }> }) {
  const user = await requireUser();
  const { slug } = await params;
  const space = await cachedSpace(slug);
  if (!space) notFound();
  if (!scopeAllows(await spaceScopeFor(user), space.id)) notFound();

  const isEditor = await canSeeDrafts(user, space.id);
  // Handbooks 1.18.0 (H6): readers don't come across handbook-only documents
  // here; the people who look after the space still do, marked.
  const find = await findScopeFor(user);
  const [docs, categories, sub, canAuthor] = await Promise.all([
    listDocumentsBySpace(space.id, isEditor, find),
    listSpaceCategories(space.id),
    getSubscriptionState(space.id, user.id),
    canEditSpace(user, space.id),
  ]);
  const marks: Map<number, HandbookOnlyMark> = findScopeAllows(find, space.id)
    ? await handbookOnlyMarks(docs.map((d) => d.id))
    : new Map();
  const handbookOnly: Record<number, string[]> = {};
  const noticeHandbooks = new Map<number, { id: number; title: string }>();
  for (const m of marks.values()) {
    handbookOnly[m.docId] = m.handbooks.map((h) => h.title);
    for (const h of m.handbooks) noticeHandbooks.set(h.id, h);
  }

  const nestedOn = (await getAppSettings()).nested_pages_enabled;

  // Move targets for bulk actions: spaces this user can see (the API enforces
  // edit rights on the chosen target).
  const moveTargets = canAuthor
    ? (await listSpaces(await spaceScopeFor(user))).map((s) => ({ id: s.id, name: s.name }))
    : [];

  // Ship the metadata each view needs, but never the full markdown bodies —
  // they'd bloat the page payload for no reason.
  const lite = docs.map(({ content, ...rest }) => rest) as DocumentWithSpace[];
  // 1.29.5: where to start, what changed, who to ask; made from the same list.
  const front = await spaceFront(user, space.id, docs);

  return (
    <PageContainer>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <div
            className="grid h-12 w-12 place-items-center rounded-xl text-2xl"
            style={{ backgroundColor: `${space.color}1a` }}
          >
            {space.icon}
          </div>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-slate-900">{space.name}</h1>
            <p className="text-slate-500">{space.description}</p>
          </div>
        </div>
        {/* No shrink-0: on a phone this group wraps below the title instead of
            sliding the "New in …" button off the right edge. */}
        <div className="flex flex-wrap items-center gap-2">
          <SpacePageCommands id={space.id} slug={space.slug} name={space.name} canCreate={isEditor && canAuthor} />
          <FavoriteButton kind="space" id={space.id} className={iconButtonClass("bordered", "md")} />
          <SubscribeButton
            spaceId={space.id}
            initialState={sub.state}
            initialViaGroup={sub.viaGroup}
          />
          {isEditor && canAuthor && (
            <Link
              href={`/doc/new?space=${space.slug}`}
              className={buttonClass("primary")}
            >
              <Plus className="h-4 w-4" aria-hidden /> New in {space.name}
            </Link>
          )}
          {front.canManage && (
            <SpaceFrontMenu
              spaceId={space.id}
              name={space.name}
              front={front}
              docs={docs.map((d) => ({ id: d.id, title: d.title, type: d.type, status: d.status }))}
            />
          )}
        </div>
      </div>

      <SpaceHandbookNotice
        count={marks.size}
        handbooks={[...noticeHandbooks.values()].sort((a, b) => a.title.localeCompare(b.title))}
      />

      <SpaceSearch spaceId={space.id} spaceName={space.name}>
        {docs.length === 0 ? (
          <EmptyState
            icon={<FileText />}
            title="No documents in this space yet"
            body={
              isEditor && canAuthor
                ? `Everything published to ${space.name} will be listed here.`
                : `Everything published to ${space.name} will be listed here. Ask an editor to add the first document.`
            }
            action={
              isEditor && canAuthor
                ? {
                    href: `/doc/new?space=${space.slug}`,
                    label: "Create the first one",
                    icon: <Plus />,
                  }
                : undefined
            }
          />
        ) : (
          <SpaceViews
            docs={lite}
            categories={categories.map((c) => ({ id: c.id, name: c.name }))}
            spaceId={space.id}
            defaultView={space.default_view ?? "cards"}
            nestedPages={nestedOn}
            bulk={isEditor && canAuthor}
            canMove={nestedOn && isEditor && canAuthor && (await userHolds(user, "document.move", { spaceId: space.id, legacyMin: "editor" }))}
            canPublish={await canPublishDirectly(user, space.id)}
            moveTargets={moveTargets}
            handbookOnly={handbookOnly}
            me={[user.name, user.username].filter(Boolean)}
            front={front}
          />
        )}
      </SpaceSearch>
    </PageContainer>
  );
}
