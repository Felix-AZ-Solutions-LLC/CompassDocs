import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { spaceScopeFor, scopeAllows, canEditSpace } from "@/lib/access";
import { getDocument, createAttachment } from "@/lib/db";
import { saveUpload } from "@/lib/uploads";
import { readIncomingFile, refusalResponse, type IncomingFile } from "@/lib/attachment-files";
import type { SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";

// Upload an attachment to a document (editors and up).
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("editor", "attachment.upload");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;

  const { id } = await params;
  const doc = await getDocument(Number(id));
  if (!doc) return NextResponse.json({ error: "Document not found." }, { status: 404 });
  if (!scopeAllows(await spaceScopeFor(user), doc.space_id)) {
    return NextResponse.json({ error: "Document not found." }, { status: 404 });
  }
  if (!(await canEditSpace(user, doc.space_id))) {
    return NextResponse.json(
      { error: "You don't have edit access to this space." },
      { status: 403 }
    );
  }

  // The same checks a replacement goes through (lib/attachment-files).
  let file: IncomingFile;
  let stored: string;
  try {
    file = await readIncomingFile(req);
    stored = await saveUpload(file.buf, file.ext);
  } catch (e) {
    return refusalResponse(e);
  }
  const att = await createAttachment({
    document_id: doc.id,
    filename: file.filename,
    stored_name: stored,
    mime_type: file.mime,
    size: file.buf.length,
    created_by: user.id,
  });

  return NextResponse.json({
    attachment: {
      id: att.id,
      filename: att.filename,
      size: att.size,
      mime_type: att.mime_type,
      url: `/api/attachments/${att.id}`,
    },
  });
}
