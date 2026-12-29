import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { myTodos } from "@/lib/todo";
import { nextUp, type TodoKind } from "@/lib/todo-shared";
import type { SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";

// What to do next (1.29.10): after someone confirms a policy or finishes a
// training, how many of their own to-dos are left and the one to offer.
// GET ?kind=policy|training&id=N names the one just finished. Only ever the
// signed-in person's own list (lib/todo).
export async function GET(req: Request) {
  const gate = await apiGuard("viewer");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;
  const url = new URL(req.url);
  const kind = url.searchParams.get("kind");
  const id = Number(url.searchParams.get("id"));
  if ((kind !== "policy" && kind !== "training" && kind !== "approval") || !Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Say which one was finished: kind and id." }, { status: 400 });
  }
  const { open } = await myTodos(user, { done: false });
  return NextResponse.json(nextUp(open, { kind: kind as TodoKind, key: `${kind}:${id}` }), { headers: { "Cache-Control": "no-store" } });
}
