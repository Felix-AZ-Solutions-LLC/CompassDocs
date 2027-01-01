import "server-only";

// A copy of a document, as a draft (1.29.3). It is a document of its own: its
// files are copied with it, so nothing in it goes when the original does, and
// people who can open the copy but not the original still see its pictures.
//
// What comes along is what it says: the text, summary, type, tags, category
// and parent (in the same space), "In short", "Applies to", files and links
// to records elsewhere. What doesn't is what was decided about it: read
// confirmation, review dates, a publish date, share links, comments,
// favorites, handbooks and its history.

import { createDocument, getDocument, listAttachments, createAttachment, pool } from "./db";
import { getPolicyFacts, setPolicyFacts } from "./policy-facts";
import { getAppSettings } from "./settings-store";
import { setParent } from "./doc-tree";
import { copyUpload } from "./uploads";
import type { DocumentWithSpace } from "./types";

const TITLE_MAX = 300;

/** Point the text at the copies: every /api/attachments/<id> of a copied file, and no other. */
export function withCopiedFiles(content: string, copies: ReadonlyMap<number, number>): string {
  return content.replace(/\/api\/attachments\/(\d+)/g, (whole, id: string) => {
    const copy = copies.get(Number(id));
    return copy === undefined ? whole : `/api/attachments/${copy}`;
  });
}

/** The rights (reading the original, writing where the copy goes, attaching files there) are the caller's to check. */
export async function duplicateDocument(
  source: DocumentWithSpace,
  opts: { spaceId: number; actor: { id: number; name: string }; files: boolean }
): Promise<{ doc: DocumentWithSpace; files: number; missing: string[] }> {
  const sameSpace = opts.spaceId === source.space_id;
  const copy = await createDocument({
    space_id: opts.spaceId,
    title: `Copy of ${source.title}`.slice(0, Math.max(TITLE_MAX, source.title.length)),
    type: source.type,
    status: "draft",
    content: source.content,
    summary: source.summary,
    tags: source.tags,
    author: opts.actor.name,
    category_id: sameSpace ? source.category_id : null,
    cover: source.cover === true,
  });

  const facts = await getPolicyFacts(source.id);
  if (facts.summary_points.length || facts.applies_to) await setPolicyFacts(copy.id, facts);
  await pool().query(
    `INSERT INTO doc_dms_links (document_id, system, title, url, added_by)
     SELECT $2, system, title, url, $3 FROM doc_dms_links WHERE document_id = $1 ORDER BY id`,
    [source.id, copy.id, opts.actor.name]
  );
  // Beside the original. Refused (it would nest too deep) means at the top.
  if (sameSpace && source.parent_id !== null && (await getAppSettings()).nested_pages_enabled) await setParent(copy.id, source.parent_id);

  const copies = new Map<number, number>();
  const missing: string[] = [];
  // Oldest first, so the copy lists them in the same order.
  for (const a of opts.files ? (await listAttachments(source.id)).reverse() : []) {
    const stored = await copyUpload(a.stored_name).catch(() => null);
    if (!stored) {
      missing.push(a.filename);
      continue;
    }
    const made = await createAttachment({ document_id: copy.id, filename: a.filename, stored_name: stored, mime_type: a.mime_type, size: a.size, created_by: opts.actor.id, on_page: a.on_page });
    copies.set(a.id, made.id);
  }
  const content = withCopiedFiles(source.content, copies);
  if (content !== source.content) {
    // Its first version says the same as the page, as on any new document.
    await pool().query("UPDATE documents SET content = $2 WHERE id = $1", [copy.id, content]);
    await pool().query("UPDATE doc_versions SET content = $2 WHERE document_id = $1", [copy.id, content]);
  }
  return { doc: (await getDocument(copy.id))!, files: copies.size, missing };
}
