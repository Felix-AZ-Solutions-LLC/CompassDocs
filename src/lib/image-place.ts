import "server-only";

// Placing an image in a document's text, for the doors that cannot ask
// anyone: the connector's add_image (insert: "append" | "top"), a drop link
// (lib/image-intake's upload ticket) and, since 1.29.1, every file add_file
// puts in a page's text: a picture, a link to the file or a code block
// (lib/file-intake).
//
// Tokens review F2: both wrote the image line straight into the document,
// published or not. A person whose edits to a published document go to
// review (no document.publish in its space, and the workspace is not in
// open mode) could so change the live text of any document they may edit,
// through the connector or through a link they minted. Placing now follows
// the rule every other write follows: on a published document such a
// person's placement is queued as a change request (the image is attached
// either way, as an attachment uploaded in the app is), and the live text
// changes when an approver says so. A draft with a publish date counts as
// published, as it does in update_doc and the app (1.29.0): its text goes
// live by itself.

import { canPublishDirectly } from "./access";
import { audit, auditAckDecision } from "./audit";
import { createChangeRequest, getDocument, updateDocument } from "./db";
import { withImagePlaced, type InsertMode } from "./image-intake";
import { notifyCrSubmitted } from "./notifications";
import { notifyWebhooks } from "./webhooks";
import type { Role } from "./types";

export interface PlacedImage {
  /** The image line is in the document's text now. */
  placed: boolean;
  /** The change request that holds the placement, when it went to review. */
  changeRequestId: number | null;
}

/** Does this person's change to the document's text wait for an approver? Asked in the space the document is in. */
export async function textNeedsReview(actor: { id: number; role: Role }, doc: { status: string; publish_at?: string | null; space_id: number }): Promise<boolean> {
  return (doc.status === "published" || doc.publish_at != null) && !(await canPublishDirectly(actor, doc.space_id));
}

export async function placeImage(opts: {
  documentId: number;
  /** Whose edit it is: the connector's user, or the person who minted the drop link. */
  actor: { id: number; name: string; role: Role };
  markdown: string;
  insert: Exclude<InsertMode, "none">;
  /** The confirmation ledger's source and the version note. */
  source: "image" | "ticket" | "mcp";
  note: string;
  via: "mcp" | "upload-link";
  origin: string;
  ip: string | null;
}): Promise<PlacedImage> {
  const fresh = await getDocument(opts.documentId);
  if (!fresh) return { placed: false, changeRequestId: null };
  const content = withImagePlaced(fresh.content, opts.markdown, opts.insert);

  if (await textNeedsReview(opts.actor, fresh)) {
    const crId = await createChangeRequest({
      document_id: fresh.id,
      kind: "edit",
      title: fresh.title,
      content,
      summary: fresh.summary,
      tags: fresh.tags,
      type: fresh.type,
      target_status: fresh.status,
      note: opts.note,
      created_by: opts.actor.id,
    });
    await audit({
      actor: opts.actor,
      action: "change_request.submit",
      targetType: "document",
      targetId: fresh.id,
      targetLabel: fresh.title,
      details: { kind: "edit", via: opts.via },
      ip: opts.ip,
    });
    void notifyCrSubmitted({ spaceId: fresh.space_id, title: fresh.title, actorId: opts.actor.id, actorName: opts.actor.name, origin: opts.origin });
    void notifyWebhooks("change_request.submitted", {
      title: fresh.title,
      kind: "edit",
      actor: opts.actor.name,
      url: `${opts.origin}/review`,
      spaceId: fresh.space_id,
      spaceName: fresh.space_name,
    });
    return { placed: false, changeRequestId: crId };
  }

  const placedDoc = await updateDocument(fresh.id, {
    content,
    versionNote: opts.note,
    // A placed image is a text change nobody can be asked about, so it keeps
    // confirmations (G2, 1.11.0) and is recorded from its source ('image' or
    // 'ticket'): a 'kept' row on the History tab, counted by the portal's
    // drift chip, so a diagram that was the policy is seen and re-asked by
    // hand. The fixed reason stands in for the editor's note, whatever
    // Program settings asks of a person.
    ackPolicy: "keep",
    ackReason: opts.note,
    ackKeepReasonRequired: false,
    ackSource: opts.source,
    ackActor: { id: opts.actor.id, name: opts.actor.name },
    ackOrigin: opts.origin,
  });
  // An image placed into a confirmed, published document is a text change;
  // its confirmation decision is echoed like a PUT's (C1).
  await auditAckDecision(fresh, placedDoc, { actor: opts.actor, ip: opts.ip });
  return { placed: true, changeRequestId: null };
}
