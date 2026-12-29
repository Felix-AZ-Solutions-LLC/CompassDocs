// The viewer's own favorites (1.29.2, lib/favorites):
//
//   GET                            → { favorites }: only what they may open now
//   POST   { kind, id, position? } → 201; 404 when it isn't there for them, 409
//                                    when they keep as many as they may
//   DELETE ?kind=&id=              → { position }: where it was, for Undo
//
// kind is "space" or "doc". Any signed-in person; every right is checked per
// space and per draft in lib/favorites. Personal, so nothing here is audited.

import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { addFavorite, listFavorites, removeFavorite, type FavoriteKind } from "@/lib/favorites";
import { FAVORITES_FULL } from "@/lib/favorites-shared";

export const dynamic = "force-dynamic";

const bad = () => NextResponse.json({ error: "Invalid request." }, { status: 400 });

/** A whole number a Postgres integer can hold. */
const whole = (v: unknown, min: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min && v <= 2_147_483_647;

function target(kind: unknown, id: unknown): { kind: FavoriteKind; id: number } | null {
  return (kind === "space" || kind === "doc") && whole(id, 1) ? { kind, id } : null;
}

export async function GET() {
  const gate = await apiGuard("viewer", "space.read");
  if (gate instanceof NextResponse) return gate;
  return NextResponse.json({ favorites: await listFavorites(gate) }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(req: Request) {
  const gate = await apiGuard("viewer", "space.read");
  if (gate instanceof NextResponse) return gate;
  const body = (await req.json().catch(() => null)) as { kind?: unknown; id?: unknown; position?: unknown } | null;
  const what = target(body?.kind, body?.id);
  if (!what || (body?.position !== undefined && !whole(body.position, 0))) return bad();
  const done = await addFavorite(gate, what.kind, what.id, body?.position as number | undefined);
  if (done === "gone") {
    return NextResponse.json({ error: `That ${what.kind === "space" ? "space" : "document"} isn't available.` }, { status: 404 });
  }
  if (done === "full") return NextResponse.json({ error: FAVORITES_FULL }, { status: 409 });
  return NextResponse.json({ ok: true }, { status: 201 });
}

export async function DELETE(req: Request) {
  const gate = await apiGuard("viewer", "space.read");
  if (gate instanceof NextResponse) return gate;
  const sp = new URL(req.url).searchParams;
  const what = target(sp.get("kind"), /^\d{1,10}$/.test(sp.get("id") ?? "") ? Number(sp.get("id")) : null);
  if (!what) return bad();
  const position = await removeFavorite(gate.id, what.kind, what.id);
  if (position === null) return NextResponse.json({ error: "It isn't one of your favorites." }, { status: 404 });
  return NextResponse.json({ position });
}
