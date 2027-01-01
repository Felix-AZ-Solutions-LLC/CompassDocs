// A linked document, for the panel beside the one being read (1.37.0,
// components/doc/OpenBeside): what its page shows at the top, and its text.
// The page's own checks: a document in a space they can't see, a draft they
// may not read, one in the Trash and one that was never there all answer 404.
//
// It is not a view. Looking a thing up beside a page isn't reading it, and the
// read time feeds read confirmations; "Open in full" counts one, as any visit
// to the page does.

import { NextResponse } from "next/server";
import { canSeeDrafts, scopeAllows, spaceScopeFor, userHolds } from "@/lib/access";
import { apiGuard } from "@/lib/api-auth";
import { pdfsOnPage } from "@/lib/attached-pdf";
import { withoutQuizzes, type BesideDocument } from "@/lib/beside";
import { getCurrentAck, getDocument, getMyAssignment, isTrainingDeckDoc, listAttachments, listVersions } from "@/lib/db";
import { docFacts } from "@/lib/doc-facts";
import { featureEnabled } from "@/lib/ee";
import { startsAsPdf } from "@/lib/file-preview";
import { readMinutes } from "@/lib/helpdesk/help-front-shared";
import { settingsForUser } from "@/lib/format";
import { getAppSettings } from "@/lib/settings-store";
import type { DocumentWithSpace, SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Whether the page would ask this reader to confirm it (doc/[id]/page showAckCard, without a confirmation that counts). */
async function asksToConfirm(user: SessionUser, doc: DocumentWithSpace): Promise<boolean> {
  if (doc.ack_required !== 1 || doc.status !== "published" || doc.branch_of !== null || doc.ack_retired_at !== null) return false;
  if (!(await featureEnabled("policy_ack"))) return false;
  const [mine, done, may] = await Promise.all([
    getMyAssignment(doc.id, user.id),
    getCurrentAck(doc.id, user.id),
    userHolds(user, "document.ack_submit", { spaceId: doc.space_id, legacyMin: "viewer" }),
  ]);
  return !!mine && !done && may;
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("viewer", "document.read");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;
  const { id } = await params;
  const doc = /^[1-9]\d{0,8}$/.test(id) ? await getDocument(Number(id)) : undefined;
  if (!doc || !scopeAllows(await spaceScopeFor(user), doc.space_id) || (doc.status === "draft" && !(await canSeeDrafts(user, doc.space_id)))) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  const [files, deck, confirm, versions] = await Promise.all([listAttachments(doc.id), isTrainingDeckDoc(doc.id), asksToConfirm(user, doc), listVersions(doc.id)]);
  const content = deck ? withoutQuizzes(doc.content) : doc.content;
  const shown = pdfsOnPage(files, doc.content);
  const real = await Promise.all(shown.map((f) => startsAsPdf(f)));
  const body: BesideDocument = {
    id: doc.id,
    title: doc.title,
    type: doc.type,
    status: doc.status,
    // Who made the newest version, as under the title on its page.
    author: versions[0]?.author || doc.author,
    updated_at: doc.updated_at,
    minutes: readMinutes(content),
    summary: doc.summary,
    content,
    deck,
    replaced: Object.fromEntries(files.flatMap((f) => (f.replaced ? [[f.id, f.replaced]] : []))),
    pdfs: shown.filter((_, i) => real[i]).map((f) => ({ id: f.id, filename: f.filename })),
    facts: await docFacts(doc, settingsForUser(await getAppSettings(), user)),
    confirm,
  };
  return NextResponse.json({ doc: body }, { headers: { "Cache-Control": "private, no-store" } });
}
