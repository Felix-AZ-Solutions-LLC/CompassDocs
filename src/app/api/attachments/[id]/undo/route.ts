// POST /api/attachments/[id]/undo   take back a file Claude added to a page
//   (1.29.1): the file and exactly the text it put in the page. Offered for a
//   day beside "Added by Claude for …" in the Attachments panel; the same
//   rights as deleting the attachment. → { ok, text_removed }

import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { ipFrom } from "@/lib/audit";
import { FileRefused, undoClaudeFile } from "@/lib/file-intake";
import { publicOrigin } from "@/lib/oauth";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("editor", "attachment.delete");
  if (gate instanceof NextResponse) return gate;
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Not found." }, { status: 404 });
  try {
    const r = await undoClaudeFile(gate, id, { origin: await publicOrigin(req), ip: ipFrom(req) });
    return NextResponse.json({ ok: true, text_removed: r.text_removed });
  } catch (e) {
    if (e instanceof FileRefused) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
