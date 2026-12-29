// The tray's two answers to "Claude is waiting for a file" (1.29.1), each for
// the signed-in person's own requests only (anyone else's is a 404):
// POST   /api/file-requests/[id]   multipart/form-data, field "file"
//          → { ok, added, message, undo_attachment? }: checked and placed by
//          lib/file-intake as the app's own upload would be.
// DELETE /api/file-requests/[id]   Dismiss → { ok }. The assistant is told.

import { NextResponse } from "next/server";
import { apiGuard, mfaRequired } from "@/lib/api-auth";
import { ipFrom } from "@/lib/audit";
import { userHolds } from "@/lib/access";
import { getDocument } from "@/lib/db";
import { FileRefused, type Placed } from "@/lib/file-intake";
import { fileFromForm, receiveFile } from "@/lib/file-receive";
import { dismissRequest, requestOf, type FileRequest } from "@/lib/file-requests";
import { publicOrigin } from "@/lib/oauth";
import { connectorFileRateLimited } from "@/lib/rate-limit";
import type { SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const notFound = () => NextResponse.json({ error: "Not found." }, { status: 404 });

/** An agent whose session owes the desk its Duo approval confirms first, as in the desk. */
async function owesDesk(user: SessionUser, r: FileRequest): Promise<boolean> {
  if (r.ticket_id === null) return false;
  const [{ deskDuoBarsTicket }, { getTicketRow }] = await Promise.all([import("@/lib/helpdesk/access"), import("@/lib/helpdesk/tickets")]);
  const t = await getTicketRow(r.ticket_id);
  return !!t && r.ticket_as !== "request" && deskDuoBarsTicket(user, t);
}

export async function POST(req: Request, { params }: Ctx) {
  const gate = await apiGuard();
  if (gate instanceof NextResponse) return gate;
  if (connectorFileRateLimited(String(gate.id))) return NextResponse.json({ error: "Too many requests. Wait a moment and try again." }, { status: 429 });
  const r = await requestOf(gate.id, Number((await params).id));
  if (!r || r.kind !== "ask") return notFound();
  if (await owesDesk(gate, r)) return mfaRequired();
  let placed: Placed;
  try {
    placed = await receiveFile(r, gate, fileFromForm(req), { source: "ask_person", origin: await publicOrigin(req), ip: ipFrom(req) });
  } catch (e) {
    if (e instanceof FileRefused) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
  return NextResponse.json({ ok: true, added: placed.added, message: forThePerson(placed), ...(await undoOffer(gate, placed)) });
}

/** The notice offers Undo to someone who may take the file off the page again (POST /api/attachments/[id]/undo asks again). */
async function undoOffer(user: SessionUser, p: Placed): Promise<{ undo_attachment?: number }> {
  if (typeof p.document_id !== "number" || typeof p.attachment_id !== "number") return {};
  const doc = await getDocument(p.document_id);
  return doc && (await userHolds(user, "attachment.delete", { spaceId: doc.space_id })) ? { undo_attachment: p.attachment_id } : {};
}

/** What the notice says once the file is in; the assistant reads its own, longer words from file_status. */
function forThePerson(p: Placed): string {
  const where =
    p.ticket_as === "internal_note"
      ? `is on ticket ${p.target} as an internal note`
      : p.ticket_as === "draft_reply"
        ? `waits with the reply draft on ticket ${p.target}`
        : p.ticket_as === "my_request"
          ? `is on your request ${p.target}`
          : p.pending_review
            ? `is attached to “${p.target}”. Showing it in the page's text waits for an approver`
            : p.in_text
              ? `is on “${p.target}”`
              : `is in the attachments of “${p.target}”`;
  return `${p.added} ${where}.`;
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const gate = await apiGuard();
  if (gate instanceof NextResponse) return gate;
  const id = Number((await params).id);
  const r = await requestOf(gate.id, id);
  if (!r || r.kind !== "ask") return notFound();
  await dismissRequest(gate.id, id);
  return NextResponse.json({ ok: true });
}
