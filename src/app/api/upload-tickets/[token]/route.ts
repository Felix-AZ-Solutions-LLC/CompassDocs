import { NextResponse } from "next/server";
import { getUploadTicket, ticketState, validateImage, storeImage, imageAltText } from "@/lib/image-intake";
import { claimRequest, completeRequest, releaseRequest, type FileRequest } from "@/lib/file-requests";
import { FileRefused, notePlacedMarkdown, targetOfRequest, type Placer } from "@/lib/file-intake";
import { fileFromForm, receiveFile, requesterOf } from "@/lib/file-receive";
import { readFormCapped } from "@/lib/body-reader";
import { getDocument, getUserById } from "@/lib/db";
import { getAppSettings } from "@/lib/settings-store";
import { canEditSpace, scopeAllows, spaceScopeFor, userHolds } from "@/lib/access";
import { placeImage, type PlacedImage } from "@/lib/image-place";
import { mailOrigin } from "@/lib/workspace-origin";
import { audit, ipFrom } from "@/lib/audit";
import { uploadTicketRateLimited } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

// The receiving end of a drop link. Deliberately unauthenticated: the whole
// point is that the person holding the picture may not be signed in on the
// device that has it — they are looking at a screenshot on their phone while
// the assistant runs on their laptop.
//
// What makes that safe is how narrow the ticket is. It was minted by someone
// who already had edit rights on that one document; it carries 24 random bytes;
// it survives an hour; it works exactly once (the claim is an atomic UPDATE);
// and the only thing it can do is add one image to that one document. The
// upload is attributed to the user who minted it, and audited as such — this
// link is that person's hands, not a new principal.
//
// 1.29.1: the link is a file request (lib/file-requests: the token is stored
// hashed). One made without a filename takes a picture, below; one for a named
// file, or for a ticket, takes any kind and goes through lib/file-receive like
// every other file the connector adds. Both reach what their maker reaches now.
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  if (uploadTicketRateLimited(ipFrom(req) || "anon")) {
    return NextResponse.json({ error: "Too many attempts. Wait a minute and try again." }, { status: 429 });
  }

  const ticket = await getUploadTicket(token);
  const state = ticketState(ticket);
  if (state !== "ok" || !ticket) {
    return NextResponse.json({ error: LINK_MESSAGE[state] }, { status: state === "unknown" ? 404 : 410 });
  }

  if (ticket.accept === "any") return anyFile(req, ticket);

  const doc = await getDocument(ticket.document_id!);
  if (!doc) return NextResponse.json({ error: "That document no longer exists." }, { status: 410 });

  // The link is its maker's hands, so it reaches what they can reach NOW
  // (tokens review F2): an account since disabled, or one that lost its
  // place in the space or its authoring rights, has a link that no longer
  // works. Checked before anything is stored.
  const owner = await getUserById(ticket.user_id);
  const stillAllowed =
    !!owner &&
    owner.status === "active" &&
    scopeAllows(await spaceScopeFor(owner), doc.space_id) &&
    (await userHolds(owner, "document.update", { spaceId: doc.space_id })) &&
    (await canEditSpace(owner, doc.space_id));
  if (!owner || !stillAllowed) {
    return NextResponse.json({ error: LINK_MESSAGE.revoked }, { status: 410 });
  }

  const { max_attachment_mb } = await getAppSettings();
  const form = await readFormCapped(req, max_attachment_mb * 1024 * 1024);
  if (form === "too-large") return NextResponse.json({ error: `That file is over the ${max_attachment_mb} MB limit for files here.` }, { status: 413 });
  if (!form) return NextResponse.json({ error: "Expected a file upload." }, { status: 400 });
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "No file was attached." }, { status: 400 });
  }

  // Same validator as every other intake — the bytes decide the type, so a
  // renamed .png that is really a PDF is refused here rather than rendering as
  // a broken image in the document.
  const intake = await validateImage(Buffer.from(await file.arrayBuffer()));
  if (!intake.ok) return NextResponse.json({ error: intake.error }, { status: 400 });

  // Claim before storing: if two drops race, only one wins the UPDATE, and
  // the loser leaves nothing behind.
  if (!(await claimRequest(ticket.id))) {
    return NextResponse.json({ error: LINK_MESSAGE.used }, { status: 410 });
  }

  let att: Awaited<ReturnType<typeof storeImage>>;
  try {
    att = await storeImage({
      documentId: doc.id,
      userId: owner.id,
      buf: intake.buf,
      kind: intake.kind,
      filename: file.name,
    });
  } catch (e) {
    await releaseRequest(ticket.id, "The upload didn't finish.");
    throw e;
  }

  // The person who minted the link (`owner`, re-checked above) is the actor
  // for everything that follows: the edit that places the image, its
  // confirmation decision and the audit.

  // The alt is the ticket's, else the dropped file's own name (chosen by the
  // unauthenticated dropper): one line of plain words, so the kept change
  // below is exactly one image line and never carries markdown of its own
  // (imageAltText).
  const alt = imageAltText(ticket.alt.trim() || att.filename);
  const markdown = `![${alt}](/api/attachments/${att.id})`;
  // On a published document, a person whose edits go to review gets the
  // placement queued for an approver (lib/image-place, tokens review F2).
  const placing: PlacedImage =
    ticket.body_mode === "none"
      ? { placed: false, changeRequestId: null }
      : await placeImage({
          documentId: doc.id,
          actor: { id: owner.id, name: owner.name || owner.username, role: owner.role },
          markdown,
          insert: ticket.position,
          source: "ticket",
          note: "Added file",
          via: "upload-link",
          origin: await mailOrigin(),
          ip: ipFrom(req),
        });
  const placed = placing.placed;
  if (placed || placing.changeRequestId) await notePlacedMarkdown(att.id, markdown, placing.changeRequestId);
  await completeRequest(ticket.id, {
    added: att.filename,
    size: intake.buf.length,
    target: doc.title,
    document_id: doc.id,
    attachment_id: att.id,
    in_text: placed,
    ...(placing.changeRequestId ? { pending_review: true, change_request_id: placing.changeRequestId } : {}),
    message:
      `${att.filename} is in the attachments of "${doc.title}"` +
      (placed ? " and in the page's text." : placing.changeRequestId ? ". Showing it in the page's text waits for an approver." : "."),
  });

  await audit({
    actor: { id: owner.id, name: owner.name || owner.username, role: owner.role },
    action: "attachment.upload",
    targetType: "document",
    targetId: doc.id,
    targetLabel: doc.title,
    details: {
      via: "upload-link",
      filename: att.filename,
      size: intake.buf.length,
      mime: intake.kind.mime,
      inserted: placed,
      ...(placing.changeRequestId ? { change_request_id: placing.changeRequestId } : {}),
    },
    ip: ipFrom(req),
  });

  return NextResponse.json({
    ok: true,
    inserted: placed,
    // The picture is attached; an approver decides whether it goes into the published text.
    ...(placing.changeRequestId ? { pending_review: true } : {}),
    document: { id: doc.id, title: doc.title },
    url: `/api/attachments/${att.id}`,
  });
}

/** A link made for a named file, or for a ticket: any kind the target takes. */
async function anyFile(req: Request, ticket: FileRequest) {
  // The same rule as above, for every target; whoever holds the link learns only that it no longer works.
  let owner: Placer;
  try {
    owner = await requesterOf(ticket);
    await targetOfRequest(owner, ticket);
  } catch (e) {
    if (e instanceof FileRefused) return NextResponse.json({ error: LINK_MESSAGE.revoked }, { status: 410 });
    throw e;
  }
  try {
    const placed = await receiveFile(ticket, owner, fileFromForm(req), { source: "link", origin: await mailOrigin(), ip: ipFrom(req) });
    return NextResponse.json({ ok: true, inserted: placed.in_text === true, ...(placed.pending_review ? { pending_review: true } : {}), added: placed.added });
  } catch (e) {
    if (e instanceof FileRefused) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}

const LINK_MESSAGE: Record<"ok" | "unknown" | "expired" | "used" | "revoked", string> = {
  revoked: "That link no longer works. Ask for a new one.",
  ok: "",
  unknown: "That link isn't valid. Ask for a new one.",
  expired: "That link has expired. Ask for a new one — they last an hour.",
  used: "That link has already been used. Ask for a new one.",
};
