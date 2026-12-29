import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { answer, jsonBody, notFound, pathId } from "@/lib/handbook-api";
import { publishHandbook } from "@/lib/handbooks";
import { tellReaders } from "@/lib/handbook-notice";

export const dynamic = "force-dynamic";

// Publish or unpublish a handbook (1.18.0).
//
//   POST { publish: boolean } → { handbook } (editor's view). Publishing
//        needs at least one published document in it (409 "Add at least
//        one published document before publishing.") and, for a 'groups'
//        audience, at least one group (409); and an editor who could add
//        from every space whose documents it holds (403 otherwise:
//        publishing opens them to its readers). Publishing what is already
//        published (or the reverse) changes nothing. Audited as
//        handbook.published / handbook.unpublished.
//        `notify: true` (1.29.9) also tells the people who can open it, by
//        bell and email as each has chosen, once per publish; the answer's
//        `told` is how many (lib/handbook-notice). Left out: nobody is told.
//   DELETE → the same as { publish: false }.

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: Request, ctx: Ctx) {
  const gate = await apiGuard("admin", "handbook.manage");
  if (gate instanceof NextResponse) return gate;
  const id = pathId((await ctx.params).id);
  if (!id) return notFound();
  const b = await jsonBody(req);
  if ("denied" in b) return b.denied;
  const publish = (b.body as { publish?: unknown } | null)?.publish;
  if (typeof publish !== "boolean") return NextResponse.json({ error: "'publish' must be true or false." }, { status: 400 });
  const tell = (b.body as { notify?: unknown }).notify;
  if (tell !== undefined && typeof tell !== "boolean") return NextResponse.json({ error: "'notify' must be true or false." }, { status: 400 });
  return answer(async () => {
    const handbook = await publishHandbook(gate, id, publish, req);
    // The handbook is live whatever happens to the note.
    const told = publish && tell ? await tellReaders(gate, id, "published", req).catch(() => null) : null;
    return { handbook, ...(publish && tell ? { told: told?.people ?? null } : {}) };
  });
}

export async function DELETE(req: Request, ctx: Ctx) {
  const gate = await apiGuard("admin", "handbook.manage");
  if (gate instanceof NextResponse) return gate;
  const id = pathId((await ctx.params).id);
  if (!id) return notFound();
  return answer(async () => ({ handbook: await publishHandbook(gate, id, false, req) }));
}
