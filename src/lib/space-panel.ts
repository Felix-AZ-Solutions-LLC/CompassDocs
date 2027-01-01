import "server-only";

// What the side panel needs to draw a space's pages in the first paint
// (1.37.0): which space and document the address is about, the levels of the
// tree down to that document, and the document's own sections. Asked once,
// when a page is loaded; after that the panel reads a level at a time
// (GET /api/spaces/[id]/tree) and the page says where it is (nav/NavPlace).
//
// The same checks as the page: a space or a document this person can't open
// answers nothing, and the panel lists every space as on any other page.

import { canSeeDrafts, scopeAllows } from "./access";
import { headingsIn, topSections, type DocHeading } from "./doc-headings";
import { pagesUnder, trailOf } from "./doc-tree";
import { findScopeFor } from "./handbook-visibility";
import { cachedDocument, cachedSpace } from "./page-data";
import type { SpaceScope } from "./space-scope";
import type { PageLevel, Place } from "./nav-tree";
import type { SessionUser } from "./types";

export interface PanelStart {
  spaceId: number;
  place: Place | null;
  /** By the page they are under; "" is the top (lib/nav-tree levelKey). */
  levels: Record<string, PageLevel>;
  sections: DocHeading[];
}

export async function panelStart(user: SessionUser, scope: SpaceScope, path: string, nested: boolean): Promise<PanelStart | null> {
  const [, root, name] = path.split(/[?#]/)[0].split("/");
  const wanted = decode(name ?? "");
  const doc = root === "doc" && /^[1-9]\d{0,8}$/.test(wanted) ? await cachedDocument(Number(wanted)) : undefined;
  const spaceId = doc?.space_id ?? (root === "spaces" && wanted ? (await cachedSpace(wanted))?.id : undefined);
  if (spaceId === undefined || !scopeAllows(scope, spaceId)) return null;
  const [includeDrafts, find] = await Promise.all([canSeeDrafts(user, spaceId), findScopeFor(user)]);
  if (doc?.status === "draft" && !includeDrafts) return null;

  const trail = doc && nested && doc.branch_of === null && doc.parent_id !== null ? await trailOf(doc.id, spaceId, { includeDrafts, find }) : [];
  const chain = doc ? [...trail, doc.id] : [];
  const parents = [null, ...chain.slice(0, nested ? undefined : 0)];
  const read = await Promise.all(parents.map((parent, i) => pagesUnder(spaceId, parent, { includeDrafts, find, nested, also: chain[i] ?? null })));
  return {
    spaceId,
    place: doc ? { spaceId, docId: doc.id, title: doc.title, status: doc.status, trail } : null,
    levels: Object.fromEntries(parents.map((parent, i) => [parent ?? "", read[i]])),
    sections: doc ? topSections(headingsIn(doc.content, doc.title)) : [],
  };
}

function decode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return "";
  }
}
