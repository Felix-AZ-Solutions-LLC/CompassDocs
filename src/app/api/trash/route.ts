import { NextResponse } from "next/server";
import { dropPurgedFiles, listTrashedIds } from "@/lib/db";
import { apiGuard } from "@/lib/api-auth";
import { ipFrom } from "@/lib/audit";
import { text } from "@/lib/list-params";
import { mayRestore, purgeFromTrash, restoreFromTrash, trashSeenBy } from "@/lib/trash";
import type { SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Documents in one request; the page sends more in turns. */
const MAX_IDS = 200;
/** What "Select all" takes at most. */
const MAX_LISTED = 2_000;

// Every trashed document the page's filter matches (1.29.5): what "Select
// all" selects beyond the page on screen. Ids and what the page needs to say
// about them, no titles.
export async function GET(req: Request) {
  const gate = await apiGuard("editor", "document.restore");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;
  const rows = await listTrashedIds({ ...(await trashSeenBy(user)), q: text().read(new URL(req.url).searchParams.get("q") ?? undefined) }, MAX_LISTED);
  const editable = new Map<number, boolean>();
  for (const s of new Set(rows.map((r) => r.space_id))) editable.set(s, await mayRestore(user, s));
  return NextResponse.json({ docs: rows.map((r) => ({ id: r.id, restorable: editable.get(r.space_id) === true, confirmed: r.ack_count > 0 })) });
}

// Restore or permanently delete several (1.29.5). Each document is held to
// the rule for one, and gets its own row in the audit log.
export async function POST(req: Request) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    body = null;
  }
  const purge = body?.action === "purge";
  const gate = purge ? await apiGuard("admin", "document.purge") : await apiGuard("editor", "document.restore");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;
  if (!purge && body?.action !== "restore") return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  const ids: number[] = Array.isArray(body.ids) && body.ids.length <= MAX_IDS ? [...new Set<number>(body.ids)] : [];
  if (ids.length === 0 || !ids.every((n) => Number.isInteger(n) && n > 0)) {
    return NextResponse.json({ error: `Choose between 1 and ${MAX_IDS} documents.` }, { status: 400 });
  }

  let done = 0;
  let skipped = 0;
  for (const id of ids) {
    const r = purge ? await purgeFromTrash(user, id, ipFrom(req), { files: false }) : await restoreFromTrash(user, id, ipFrom(req));
    if (r.ok) done++;
    else skipped++;
  }
  if (purge && done) await dropPurgedFiles();
  return NextResponse.json({ done, skipped });
}
