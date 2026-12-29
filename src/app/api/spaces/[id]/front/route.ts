// Looking after a space's front page (1.29.5, lib/space-front):
//
//   GET  ?people=ana                         → { people }: who could be chosen
//   POST { action: "pin", document_id, position? }
//        { action: "unpin", document_id }    → { position }: where it was, for Undo
//        { action: "move", document_id, dir: -1 | 1 }
//        { action: "contacts", mode: "auto" | "chosen" | "none", people: [{ kind, id }] }
//
// For whoever may publish in the space, or manage spaces (canManageFront);
// a space they can't see is not found. A document has to be one of the
// space's own that they can see. Everything that changes is in the audit log.

import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { actorFrom, audit, ipFrom } from "@/lib/audit";
import { scopeAllows, spaceScopeFor } from "@/lib/access";
import { getDocument, getSpaceById } from "@/lib/db";
import { docListedFor } from "@/lib/doc-visible";
import { directoryRateLimited } from "@/lib/rate-limit";
import { canManageFront, findContacts, movePin, pinDocument, setContacts, unpinDocument } from "@/lib/space-front";
import { MAX_CONTACTS, MAX_PINS, type ContactRef } from "@/lib/space-front-shared";
import type { DocumentWithSpace, SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };
const say = (error: string, status: number) => NextResponse.json({ error }, { status });
const whole = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 2_147_483_647;

async function guard({ params }: Ctx) {
  const user = await apiGuard("viewer", "space.read");
  if (user instanceof NextResponse) return { refused: user };
  const id = Number((await params).id);
  const space = whole(id) ? await getSpaceById(id) : undefined;
  if (!space || !scopeAllows(await spaceScopeFor(user), space.id)) return { refused: say("Not found.", 404) };
  if (!(await canManageFront(user, space.id))) return { refused: say("Only people who publish in this space or manage it can change its front page.", 403) };
  return { user, space };
}

export async function GET(req: Request, ctx: Ctx) {
  const g = await guard(ctx);
  if ("refused" in g) return g.refused;
  if (directoryRateLimited(String(g.user.id))) return say("Too many requests. Wait a moment.", 429);
  return NextResponse.json({ people: await findContacts(g.user, new URL(req.url).searchParams.get("people") ?? "") });
}

/** The document, when it is one of this space's that this person can see. */
async function docHere(user: SessionUser, spaceId: number, id: unknown): Promise<DocumentWithSpace | undefined> {
  const doc = whole(id) ? await getDocument(id) : undefined;
  return doc && doc.space_id === spaceId && doc.branch_of === null && (await docListedFor(user, doc)) ? doc : undefined;
}

function contactRefs(v: unknown): ContactRef[] | null {
  if (!Array.isArray(v) || v.length > MAX_CONTACTS) return null;
  const refs = v.map((p) => ({ kind: p?.kind, id: p?.id }));
  if (!refs.every((p) => (p.kind === "person" || p.kind === "user") && whole(p.id))) return null;
  return new Set(refs.map((p) => `${p.kind}${p.id}`)).size === refs.length ? refs : null;
}

export async function POST(req: Request, ctx: Ctx) {
  const g = await guard(ctx);
  if ("refused" in g) return g.refused;
  const { user, space } = g;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const log = (action: string, details?: Record<string, unknown>) =>
    audit({ actor: actorFrom(user), action, targetType: "space", targetId: space.id, targetLabel: space.name, details, ip: ipFrom(req) });

  if (body?.action === "contacts") {
    const mode = body.mode;
    const people = contactRefs(body.people ?? []);
    if ((mode !== "auto" && mode !== "chosen" && mode !== "none") || !people || (mode === "chosen" && people.length === 0)) return say("Invalid request.", 400);
    if ((await setContacts(space.id, mode, people)) === "gone") return say("One of those people isn't available any more.", 409);
    await log("space.contacts", { mode, ...(mode === "chosen" ? { people } : {}) });
    return NextResponse.json({ ok: true });
  }

  const doc = await docHere(user, space.id, body?.document_id);
  if (!doc) return say("That document isn't in this space any more.", 404);
  const what = { document_id: doc.id, title: doc.title };
  if (body?.action === "pin") {
    if (body.position !== undefined && !whole(body.position)) return say("Invalid request.", 400);
    const done = await pinDocument(space.id, doc.id, user.id, body.position as number | undefined);
    if (done === "full") return say(`A space can have ${MAX_PINS} pinned documents. Unpin one first.`, 409);
    if (done === "ok") await log("space.pin", what);
    return NextResponse.json({ ok: true });
  }
  if (body?.action === "unpin") {
    const position = await unpinDocument(space.id, doc.id);
    if (position === null) return say("It isn't pinned any more.", 409);
    await log("space.unpin", what);
    return NextResponse.json({ ok: true, position });
  }
  if (body?.action === "move" && (body.dir === -1 || body.dir === 1)) {
    const moved = await movePin(space.id, doc.id, body.dir, async (ids) => {
      const seen = new Set<number>();
      for (const id of ids) if (id === doc.id || (await docHere(user, space.id, id))) seen.add(id);
      return seen;
    });
    if (moved) await log("space.pin_move", what);
    return NextResponse.json({ ok: true, moved });
  }
  return say("Invalid request.", 400);
}
