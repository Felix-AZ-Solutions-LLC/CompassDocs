import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { mailOrigin } from "@/lib/workspace-origin";
import {
  listDocComments,
  createDocComment,
  getMentionTargets,
  listCommenterIds,
} from "@/lib/db";
import { notify } from "@/lib/notifications";
import { getAppSettings } from "@/lib/settings-store";
import { authorsToTell, commentableDocument, notifyMentions, readComment } from "@/lib/comments";
import { audit, actorFrom, ipFrom } from "@/lib/audit";

export const dynamic = "force-dynamic";

// Comments live under the same access rules as the document: you must be able
// to see the doc to read or write its comments. The workspace-wide enable
// switch and the restricted-word list are enforced server-side here — the UI
// checks are cosmetic.

async function loadDocFor(userGate: Awaited<ReturnType<typeof apiGuard>>, idRaw: string) {
  if (userGate instanceof NextResponse) return userGate;
  return (await commentableDocument(userGate, Number(idRaw))) ?? NextResponse.json({ error: "Document not found." }, { status: 404 });
}

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard();
  if (gate instanceof NextResponse) return gate;
  const { id } = await ctx.params;
  const doc = await loadDocFor(gate, id);
  if (doc instanceof NextResponse) return doc;

  const settings = await getAppSettings();
  if (!settings.comments_enabled) {
    return NextResponse.json({ enabled: false, comments: [] });
  }
  return NextResponse.json({ enabled: true, comments: await listDocComments(doc.id) });
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard();
  if (gate instanceof NextResponse) return gate;
  const { id } = await ctx.params;
  const doc = await loadDocFor(gate, id);
  if (doc instanceof NextResponse) return doc;

  const settings = await getAppSettings();
  if (!settings.comments_enabled) {
    return NextResponse.json({ error: "Comments are turned off." }, { status: 403 });
  }

  let payload: { body?: unknown; mention_ids?: unknown };
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const said = readComment(payload, settings.comments_blocked_words);
  if (!said.ok) return NextResponse.json({ error: said.error }, { status: 400 });
  const { body, mentionIds } = said;

  const comment = await createDocComment({
    document_id: doc.id,
    user_id: gate.id,
    author_name: gate.name || gate.username,
    body,
    mention_user_ids: mentionIds,
  });

  await audit({
    actor: actorFrom(gate),
    action: "comment.create",
    targetType: "document",
    targetId: doc.id,
    targetLabel: doc.title,
    details: comment.mentions.length ? { mentions: comment.mentions.map((m) => m.name) } : undefined,
    ip: ipFrom(req),
  });

  const origin = await mailOrigin();
  if (comment.mentions.length > 0) {
    const targets = await getMentionTargets(comment.mentions.map((m) => m.id));
    void notifyMentions({
      targets,
      comment,
      authorId: gate.id,
      authorName: gate.name || gate.username,
      docId: doc.id,
      docTitle: doc.title,
      orgName: settings.company_name,
      origin,
    });
  }

  // Everyone else in the thread and the document's authors hear about the new
  // comment, each of them once (mentioned users already got the more specific
  // mention notification above).
  const mentioned = new Set(comment.mentions.map((m) => m.id));
  const [thread, authors] = await Promise.all([listCommenterIds(doc.id, gate.id), authorsToTell(doc, gate.id)]);
  const excerpt = body.length > 200 ? body.slice(0, 200) + "…" : body;
  void notify([...new Set([...thread, ...authors])].filter((uid) => !mentioned.has(uid)), {
    kind: "comment",
    title: `${gate.name || gate.username} commented on "${doc.title}"`,
    body: excerpt,
    link: `/doc/${doc.id}#comments`,
    actorName: gate.name || gate.username,
    origin,
  });

  return NextResponse.json({ comment }, { status: 201 });
}
