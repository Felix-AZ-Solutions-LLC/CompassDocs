// GET /api/documents/[id]/markdown   the document as a .md file (1.29.3): its
//   title and its text, for whoever can read it. A training deck's text
//   carries its questions with the answers, which the page leaves out, so
//   that one is for the people who can edit it.

import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { canEditSpace, canSeeDrafts, scopeAllows, spaceScopeFor } from "@/lib/access";
import { getDocument, isTrainingDeckDoc } from "@/lib/db";
import { sameTitle } from "@/lib/drop-title";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("viewer", "document.read");
  if (gate instanceof NextResponse) return gate;
  const id = Number((await params).id);
  const doc = Number.isInteger(id) && id > 0 && id <= 2_147_483_647 ? await getDocument(id) : undefined;
  if (!doc || !scopeAllows(await spaceScopeFor(gate), doc.space_id) || (doc.status === "draft" && !(await canSeeDrafts(gate, doc.space_id)))) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  if ((await isTrainingDeckDoc(doc.id)) && !(await canEditSpace(gate, doc.space_id))) {
    return NextResponse.json({ error: "This is a training deck, so only people who can edit it can download its text." }, { status: 403 });
  }
  const opening = /^\s*#[ \t]+([^\n]+?)[ \t#]*(?:\n|$)/.exec(doc.content);
  const text = opening && sameTitle(opening[1], doc.title) ? doc.content : `# ${doc.title}\n\n${doc.content}`;
  const name = `${doc.title.replace(/[\u0000-\u001f\u007f"<>|*?:\\/]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) || "document"}.md`;
  return new Response(text.endsWith("\n") ? text : `${text}\n`, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
