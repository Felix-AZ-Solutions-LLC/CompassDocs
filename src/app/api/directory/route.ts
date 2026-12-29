import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { listPeople, listDepartments, listFields } from "@/lib/directory";
import { peopleForViewer, viewerScope } from "@/lib/directory-viewer";
import { findPeople } from "@/lib/people-search";

export const dynamic = "force-dynamic";

/** The people directory — any signed-in user. Hidden entries are never returned. */
export async function GET(req: Request) {
  const gate = await apiGuard("viewer", "directory.read");
  if (gate instanceof NextResponse) return gate;

  const url = new URL(req.url);
  const q = url.searchParams.get("q")?.trim() ?? "";
  const department = url.searchParams.get("department")?.trim() || undefined;

  const [allPeople, departments, allFields] = await Promise.all([
    listPeople({ department }),
    listDepartments(),
    listFields(),
  ]);
  // Admin-only fields and restricted contact columns never leave the server, and are out before the search: what
  // someone may not see doesn't decide who they find.
  const scope = await viewerScope(gate, allFields);
  return NextResponse.json({ people: findPeople(peopleForViewer(scope, allPeople), scope.fields, q), departments, fields: scope.fields });
}
