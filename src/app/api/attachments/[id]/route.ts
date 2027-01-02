import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { getCurrentUser } from "@/lib/auth";
import { canSeeDrafts, spaceScopeFor, scopeAllows, canEditSpace } from "@/lib/access";
import { getAttachment, getDocument, getTrashedDocument, deleteAttachmentRow } from "@/lib/db";
import { mayPreview } from "@/lib/trash";
import { recordDownload } from "@/lib/analytics";
import { isPublicDocument } from "@/lib/public-doc";
import { getPublicSiteConfig } from "@/lib/public-site";
import { documentReadVia } from "@/lib/handbooks";
import { deleteUpload, isInlineImage, isInlineVideo, uploadExists } from "@/lib/uploads";
import { earlierStoredNames, fileAsOf, refusalResponse, renameAttachment, serveFile, showOnPage, type ServedFile } from "@/lib/attachment-files";
import { previewAsked, servePreview } from "@/lib/file-preview";
import { actorFrom, audit, ipFrom } from "@/lib/audit";
import type { SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Files found missing since the server started: each is one line in the log, however often its page is opened. */
const saidMissing = new Set<string>();

/** An attachment whose bytes are gone from the server's storage (a lost disk, a restore without its files). */
function fileMissing(attachmentId: number, file: ServedFile, documentId: number): NextResponse {
  if (!saidMissing.has(file.stored_name)) {
    saidMissing.add(file.stored_name);
    console.warn(`[uploads] the file of attachment ${attachmentId} (document ${documentId}) is missing from the server's storage: ${file.stored_name}`);
  }
  return NextResponse.json({ error: "This file is missing from the server's storage. An administrator can put it back from a backup." }, { status: 404 });
}

// Serve an attachment. Signed-in users follow their space scope (drafts are
// editors+ only). Anonymous requests are allowed exactly when the public site
// is enabled AND the attachment hangs off a document that site shows —
// the same rule as the public doc pages that link here. A signed-in reader
// who reaches the attachment's (published) document only through a handbook
// (lib/handbooks documentReadVia) loads it too: the handbook reader renders
// the policy's body, images included. Only the document the attachment
// belongs to counts, never one that merely embeds its link.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();

  const { id } = await params;
  const att = await getAttachment(Number(id));
  if (!att) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const doc = await getDocument(att.document_id); // undefined if trashed
  if (!doc) {
    // The preview in the Trash shows the pictures of what it previews (1.29.5), to whoever may see that preview.
    const trashed = user && (await getTrashedDocument(att.document_id));
    const may = trashed && (await mayPreview(user, trashed.space_id));
    if (may && !(await uploadExists(att.stored_name))) return fileMissing(att.id, att, att.document_id);
    const shown = may ? serveFile(req, att) : null;
    return shown?.res ?? NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  if (user) {
    if (!(await documentReadVia(user, doc))) {
      return NextResponse.json({ error: "Not found." }, { status: 404 });
    }
    if (doc.status === "draft" && !(await canSeeDrafts(user, doc.space_id))) {
      return NextResponse.json({ error: "Not found." }, { status: 404 });
    }
  } else {
    // Anonymous: allowed via the public site, or via a share-link token that
    // covers exactly this attachment's document.
    const publiclyVisible =
      (await isPublicDocument(doc.id)) &&
      (await getPublicSiteConfig()).enabled;
    let sharedVisible = false;
    if (!publiclyVisible) {
      const token = new URL(req.url).searchParams.get("share");
      if (token) {
        const { resolveShare } = await import("@/lib/shares");
        const resolved = await resolveShare(token);
        sharedVisible = resolved?.doc.id === doc.id;
      }
    }
    if (!publiclyVisible && !sharedVisible) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
  }

  // ?at=<version>: the file this attachment had when that version of the page
  // was saved (1.29.3, Version history). For whoever may read the history:
  // somebody signed in, reading the page in its space.
  let file: ServedFile = att;
  const at = new URL(req.url).searchParams.get("at");
  if (at && user && /^[1-9]\d{0,9}$/.test(at) && Number(at) <= 2_147_483_647 && scopeAllows(await spaceScopeFor(user), doc.space_id)) {
    file = (await fileAsOf(att.id, Number(at))) ?? att;
  }
  if (!(await uploadExists(file.stored_name))) return fileMissing(att.id, file, doc.id);
  // 1.29.8: ?preview=1 shows the file in a tab (lib/file-preview), for whoever may download it. A page that shows
  // what a click used to download counts as that download did; what the page itself loads doesn't count again.
  const ask = previewAsked(req);
  if (ask) {
    const preview = await servePreview(req, file, ask);
    if (preview.opened) void recordDownload(att.id, doc.id, user?.id ?? null, file.filename).catch(() => {});
    if (preview.res) return preview.res;
  }
  const served = serveFile(req, file);
  if (!served) return NextResponse.json({ error: "Not found." }, { status: 404 });

  // Analytics: real file downloads only — inline images load on every page
  // view (and videos re-request constantly while seeking) and would swamp
  // the download counts.
  if (served.whole && !isInlineImage(file.mime_type) && !isInlineVideo(file.mime_type)) {
    void recordDownload(att.id, doc.id, user?.id ?? null, file.filename).catch(() => {});
  }
  return served.res;
}

// Rename an attachment (1.29.3): { filename }. Its address stays, and so does its ending.
// Or show its PDF on the page, or not (1.36.0): { on_page }. The rights to attach a file here.
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("editor", "attachment.upload");
  if (gate instanceof NextResponse) return gate;
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  try {
    if (body?.on_page !== undefined) {
      const { now, doc } = await showOnPage(gate, Number((await params).id), body.on_page);
      await audit({
        actor: actorFrom(gate),
        action: "attachment.on_page",
        targetType: "document",
        targetId: doc.id,
        targetLabel: doc.title,
        details: { attachment_id: now.id, filename: now.filename, shown: now.on_page },
        ip: ipFrom(req),
      });
      return NextResponse.json({ attachment: { id: now.id, on_page: now.on_page } });
    }
    const { was, now, doc } = await renameAttachment(gate, Number((await params).id), body?.filename);
    if (was !== now.filename) {
      await audit({
        actor: actorFrom(gate),
        action: "attachment.rename",
        targetType: "document",
        targetId: doc.id,
        targetLabel: doc.title,
        details: { attachment_id: now.id, from: was, to: now.filename },
        ip: ipFrom(req),
      });
    }
    return NextResponse.json({ attachment: { id: now.id, filename: now.filename }, was });
  } catch (e) {
    return refusalResponse(e);
  }
}

// Delete an attachment (editors and up, with edit rights on the doc's space).
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("editor", "attachment.delete");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;

  const { id } = await params;
  const att = await getAttachment(Number(id));
  if (!att) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const doc = await getDocument(att.document_id);
  if (!doc || !scopeAllows(await spaceScopeFor(user), doc.space_id)) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  if (!(await canEditSpace(user, doc.space_id))) {
    return NextResponse.json(
      { error: "You don't have edit access to this space." },
      { status: 403 }
    );
  }

  // The files it had before a replacement go with it.
  const earlier = await earlierStoredNames(att.id);
  const row = await deleteAttachmentRow(att.id);
  if (!row) return NextResponse.json({ error: "Not found." }, { status: 404 });
  for (const name of [row.stored_name, ...earlier]) await deleteUpload(name);
  return NextResponse.json({ ok: true });
}
