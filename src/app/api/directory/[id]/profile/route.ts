// A person's profile for the pane beside the Directory's list (1.29.12):
//
//   GET → { profile, documents } as lib/directory-profile makes them for this
//         viewer. A hidden person answers like one who isn't there.
//
// Whoever may read the directory, as /api/directory.

import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { getPersonById } from "@/lib/directory";
import { documentsBy, profileFor } from "@/lib/directory-profile";
import type { ProfileDocuments } from "@/lib/directory-profile-shared";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("viewer", "directory.read");
  if (gate instanceof NextResponse) return gate;
  const { id } = await params;
  const profile = /^\d{1,9}$/.test(id) ? await profileFor(gate, await getPersonById(Number(id))) : null;
  if (!profile) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const docs = await documentsBy(gate, profile);
  const documents: ProfileDocuments = { total: docs.length, first: docs.slice(0, 5).map((d) => ({ id: d.id, title: d.title })) };
  return NextResponse.json({ profile, documents }, { headers: { "Cache-Control": "private, no-store" } });
}
