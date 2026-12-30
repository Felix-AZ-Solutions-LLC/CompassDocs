import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import {
  listNotificationsFor,
  unreadNotificationCount,
  markNotificationRead,
  markNotificationUnread,
  markAllNotificationsRead,
} from "@/lib/db";
import { waitingFilesFor } from "@/lib/file-requests";

export const dynamic = "force-dynamic";

/** The signed-in user's notification inbox: recent items + unread count.
 *  Paging is opt-in: ?before=<id> returns rows older than that id and
 *  ?limit= (1–100, default 30) sizes the page; `more` says whether another
 *  page exists; ?unread=1 lists only what isn't read (1.29.13). The default call keeps its shape for the bell.
 *  1.29.1: `file_requests`, the files the Claude connector is waiting for from
 *  this person (lib/file-requests), so the tray needs no poll of its own. */
export async function GET(req: Request) {
  const gate = await apiGuard();
  if (gate instanceof NextResponse) return gate;
  const url = new URL(req.url);
  const before = Number(url.searchParams.get("before"));
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit")) || 30));
  const [items, unread, fileRequests] = await Promise.all([
    listNotificationsFor(gate.id, limit + 1, Number.isInteger(before) && before > 0 ? before : undefined, url.searchParams.get("unread") === "1"),
    unreadNotificationCount(gate.id),
    // Never the bell's problem: without the list the tray still asks when the tab comes back into view.
    waitingFilesFor(gate.id).catch(() => []),
  ]);
  const more = items.length > limit;
  return NextResponse.json({ items: more ? items.slice(0, limit) : items, unread, more, file_requests: fileRequests });
}

/** Mark one ({action:"read", id}) or all ({action:"read_all"}) as read, or keep one as unread ({action:"unread", id}). */
export async function POST(req: Request) {
  const gate = await apiGuard();
  if (gate instanceof NextResponse) return gate;
  let body: { action?: unknown; id?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (body.action === "read_all") {
    await markAllNotificationsRead(gate.id);
  } else if ((body.action === "read" || body.action === "unread") && Number.isInteger(Number(body.id))) {
    await (body.action === "read" ? markNotificationRead : markNotificationUnread)(gate.id, Number(body.id));
  } else {
    return NextResponse.json({ error: "action must be 'read', 'unread' or 'read_all'." }, { status: 400 });
  }
  return NextResponse.json({ unread: await unreadNotificationCount(gate.id) });
}
