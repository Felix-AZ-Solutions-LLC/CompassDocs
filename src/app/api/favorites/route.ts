// The viewer's own favorites (1.29.2, lib/favorites):
//
//   GET                                    → { favorites }: only what they may open now
//   POST   { kind, id, position?, label? } → 201; 404 when it isn't there for them, 409
//                                            when they keep as many as they may
//   POST   { people: [ids] }               → 201: what one browser had pinned in the
//                                            Directory before 1.29.12, once
//   PATCH  { kind: "person", id, label }   → what they call that person; "" is the
//                                            person's own name again
//   DELETE ?kind=&id=                      → { position, label? }: as it was, for Undo
//
// kind is "space", "doc" or (1.29.12) "person". Any signed-in person who may
// read spaces, or the directory for a person; every right is checked per
// space, per draft and per hidden person in lib/favorites. Personal, so
// nothing here is audited.

import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { addFavorite, addPeople, listFavorites, removeFavorite, renameFavoritePerson, type FavoriteKind } from "@/lib/favorites";
import { FAVORITE_PEOPLE_FULL, FAVORITES_FULL } from "@/lib/favorites-shared";

export const dynamic = "force-dynamic";

const bad = () => NextResponse.json({ error: "Invalid request." }, { status: 400 });

/** A whole number a Postgres integer can hold. */
const whole = (v: unknown, min: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min && v <= 2_147_483_647;

function target(kind: unknown, id: unknown): { kind: FavoriteKind; id: number } | null {
  return (kind === "space" || kind === "doc" || kind === "person") && whole(id, 1) ? { kind, id } : null;
}

const guard = (kind?: FavoriteKind) => apiGuard("viewer", kind === "person" ? "directory.read" : "space.read");
/** The most pins one browser hands over. */
const MAX_HANDED_OVER = 500;

export async function GET() {
  const gate = await apiGuard("viewer", "space.read");
  if (gate instanceof NextResponse) return gate;
  return NextResponse.json({ favorites: await listFavorites(gate) }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { kind?: unknown; id?: unknown; position?: unknown; label?: unknown; people?: unknown } | null;
  if (body?.people !== undefined) {
    const gate = await guard("person");
    if (gate instanceof NextResponse) return gate;
    if (!Array.isArray(body.people) || !body.people.length || body.people.length > MAX_HANDED_OVER || !body.people.every((v) => whole(v, 1))) return bad();
    await addPeople(gate, body.people as number[]);
    return NextResponse.json({ ok: true }, { status: 201 });
  }
  const what = target(body?.kind, body?.id);
  const gate = await guard(what?.kind);
  if (gate instanceof NextResponse) return gate;
  if (!what || (body?.position !== undefined && !whole(body.position, 0)) || (body?.label !== undefined && typeof body.label !== "string")) return bad();
  const done = await addFavorite(gate, what.kind, what.id, body?.position as number | undefined, body?.label as string | undefined);
  if (done === "gone") {
    return NextResponse.json({ error: `That ${what.kind === "doc" ? "document" : what.kind} isn't available.` }, { status: 404 });
  }
  if (done === "full") return NextResponse.json({ error: what.kind === "person" ? FAVORITE_PEOPLE_FULL : FAVORITES_FULL }, { status: 409 });
  return NextResponse.json({ ok: true }, { status: 201 });
}

export async function PATCH(req: Request) {
  const gate = await guard("person");
  if (gate instanceof NextResponse) return gate;
  const body = (await req.json().catch(() => null)) as { kind?: unknown; id?: unknown; label?: unknown } | null;
  const what = target(body?.kind, body?.id);
  if (what?.kind !== "person" || typeof body?.label !== "string") return bad();
  if (!(await renameFavoritePerson(gate.id, what.id, body.label))) return NextResponse.json({ error: "It isn't one of your favorites." }, { status: 404 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const sp = new URL(req.url).searchParams;
  const what = target(sp.get("kind"), /^\d{1,10}$/.test(sp.get("id") ?? "") ? Number(sp.get("id")) : null);
  const gate = await guard(what?.kind);
  if (gate instanceof NextResponse) return gate;
  if (!what) return bad();
  const was = await removeFavorite(gate.id, what.kind, what.id);
  if (!was) return NextResponse.json({ error: "It isn't one of your favorites." }, { status: 404 });
  return NextResponse.json(was);
}
