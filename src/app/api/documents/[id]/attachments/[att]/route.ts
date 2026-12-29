// PUT  /api/documents/[id]/attachments/[att]   another file behind the same
//   address (1.29.3): a form with `file`, held to an upload's limits. The
//   rights to attach and to delete here, and on a live page to publish;
//   refused where people confirm the page (lib/attachment-files).
//   → { attachment, was, undo? }
// POST /api/documents/[id]/attachments/[att]   { undo: token }: the file that
//   was there before, under the same rights. → { ok, filename }
//
// Under the document's own attachments and not /api/attachments/[id]: the
// proxy leaves this path's bodies alone (src/proxy.ts), and a file is one.

import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { readIncomingFile, refusalResponse, replaceAttachment, undoReplace, editableAttachment, replaceRefusal } from "@/lib/attachment-files";
import { actorFrom, audit, ipFrom } from "@/lib/audit";
import { UNDO_EXPIRED } from "@/lib/undo-token";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; att: string }> };

export async function PUT(req: Request, { params }: Ctx) {
  const gate = await apiGuard("editor", "attachment.upload");
  if (gate instanceof NextResponse) return gate;
  const p = await params;
  const id = Number(p.att);
  try {
    // Refused before the file is read: nobody waits for an upload that can't land.
    const { att, doc: page } = await editableAttachment(gate, id);
    if (String(page.id) !== p.id) return NextResponse.json({ error: "Not found." }, { status: 404 });
    const refused = await replaceRefusal(gate, page, att.id);
    if (refused) return NextResponse.json({ error: refused.error }, { status: refused.status });

    const { was, now, doc, undo } = await replaceAttachment(gate, id, await readIncomingFile(req));
    await audit({
      actor: actorFrom(gate),
      action: "attachment.replace",
      targetType: "document",
      targetId: doc.id,
      targetLabel: doc.title,
      details: { attachment_id: now.id, from: was.filename, from_size: was.size, to: now.filename, size: now.size, mime: now.mime_type },
      ip: ipFrom(req),
    });
    return NextResponse.json({
      attachment: { id: now.id, filename: now.filename, size: now.size, mime_type: now.mime_type, url: `/api/attachments/${now.id}` },
      was: was.filename,
      ...(undo ? { undo } : {}),
    });
  } catch (e) {
    return refusalResponse(e);
  }
}

export async function POST(req: Request, { params }: Ctx) {
  const gate = await apiGuard("editor", "attachment.upload");
  if (gate instanceof NextResponse) return gate;
  const p = await params;
  const body = (await req.json().catch(() => null)) as { undo?: unknown } | null;
  try {
    const { doc: page } = await editableAttachment(gate, Number(p.att));
    if (String(page.id) !== p.id) return NextResponse.json({ error: "Not found." }, { status: 404 });
    const back = await undoReplace(gate, Number(p.att), body?.undo);
    if (!back) return NextResponse.json({ error: UNDO_EXPIRED }, { status: 409 });
    await audit({
      actor: actorFrom(gate),
      action: "attachment.replace_undone",
      targetType: "document",
      targetId: back.doc.id,
      targetLabel: back.doc.title,
      details: { attachment_id: back.now.id, filename: back.now.filename },
      ip: ipFrom(req),
    });
    return NextResponse.json({ ok: true, filename: back.now.filename });
  } catch (e) {
    return refusalResponse(e);
  }
}
