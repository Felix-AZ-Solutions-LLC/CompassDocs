import "server-only";

// Find inside one handbook (1.29.9): its documents by their words, and where
// in them. Reading the handbook is the right: the list searched is exactly
// what getHandbook gives this person's reader view, so a handbook-only
// document is found here like any other of its documents, a draft or a
// trashed one never, and an editor who isn't among the readers finds only
// what their own spaces hold. The ranking is the search page's (everyday
// words included, lib/search-rank), over that list alone.

import { handbookDocumentRows, searchDocuments } from "./db";
import { EVERY_SPACE_UNFILTERED } from "./space-scope";
import { getHandbook, HandbookError, HANDBOOK_NOT_FOUND, type HandbookUser } from "./handbooks";
import { conceptsIn } from "./everyday-words";
import { ownWords } from "./search-words";
import { FIND_MAX, placesIn, type FoundDocument } from "./handbook-find";

const MAX_DOCS = 20;

export async function findInHandbook(user: HandbookUser, handbookId: number, raw: string): Promise<FoundDocument[]> {
  const handbook = await getHandbook(user, handbookId);
  if (!handbook) throw new HandbookError(HANDBOOK_NOT_FOUND, 404);
  const q = raw.replace(/\0/g, " ").slice(0, FIND_MAX).trim();
  if (!q) return [];
  const items = new Map(handbook.sections.flatMap((s) => s.items.map((i) => [i.doc_id, { item: i, section: s.title }] as const)));
  const ids = [...items.keys()];
  if (!ids.length) return [];
  const own = await ownWords();
  // Every space: the ids above are the reader's right, and the only ones asked for.
  const hits = await searchDocuments(q, MAX_DOCS, false, EVERY_SPACE_UNFILTERED, undefined, undefined, undefined, own, ids);
  if (!hits.length) return [];
  const content = new Map((await handbookDocumentRows(hits.map((h) => h.id), true)).map((d) => [d.id, d.content ?? ""]));
  const concepts = conceptsIn(q, own);
  return hits.flatMap((h) => {
    const at = items.get(h.id);
    if (!at) return [];
    return [
      {
        doc_id: h.id,
        number: at.item.number,
        title: at.item.title,
        section: at.section,
        also: h.also?.found ?? null,
        places: placesIn(content.get(h.id) ?? "", at.item.title, concepts),
      },
    ];
  });
}
