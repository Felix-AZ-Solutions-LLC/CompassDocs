import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { getDocComment, getMentionTargets, softDeleteDocComment, updateDocComment } from "@/lib/db";
import { commentableDocument, notifyMentions, readComment } from "@/lib/comments";
import { getAppSettings } from "@/lib/settings-store";
import { mailOrigin } from "@/lib/workspace-origin";
import { spaceScopeFor, scopeAllows } from "@/lib/access";
import { audit, actorFrom, ipFrom } from "@/lib/audit";

export const dynamic = "force-dynamic";

// Edit your own comment (1.29.3): { body, mention_ids }, held to the same
// bounds as a new one. Nobody edits somebody else's words, admins included:
// they can only remove them. People newly mentioned are told, once; the rest
// of the thread is not told again.
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard();
  if (gate instanceof NextResponse) return gate;

  const id = Number((await ctx.params).id);
  const existing = Number.isInteger(id) && id > 0 && id <= 2_147_483_647 ? await getDocComment(id) : undefined;
  const doc = existing ? await commentableDocument(gate, existing.document_id) : null;
  if (!existing || !doc || existing.deleted_at) return NextResponse.json({ error: "Comment not found." }, { status: 404 });
  const settings = await getAppSettings();
  if (!settings.comments_enabled) return NextResponse.json({ error: "Comments are turned off." }, { status: 403 });
  if (existing.user_id !== gate.id) return NextResponse.json({ error: "You can only edit your own comments." }, { status: 403 });

  const payload = await req.json().catch(() => null);
  if (!payload || typeof payload !== "object") return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const said = readComment(payload, settings.comments_blocked_words);
  if (!said.ok) return NextResponse.json({ error: said.error }, { status: 400 });

  const saved = await updateDocComment(id, gate.id, said.body, said.mentionIds);
  if (!saved) return NextResponse.json({ error: "Comment not found." }, { status: 404 });
  const { comment, added } = saved;
  await audit({
    actor: actorFrom(gate),
    action: "comment.update",
    targetType: "document",
    targetId: doc.id,
    targetLabel: doc.title,
    details: { comment_id: id, ...(added.length ? { mentions: comment.mentions.filter((m) => added.includes(m.id)).map((m) => m.name) } : {}) },
    ip: ipFrom(req),
  });
  if (added.length) {
    void notifyMentions({
      targets: await getMentionTargets(added),
      comment,
      authorId: gate.id,
      authorName: gate.name || gate.username,
      docId: doc.id,
      docTitle: doc.title,
      orgName: settings.company_name,
      origin: await mailOrigin(),
    });
  }
  return NextResponse.json({ comment });
}

// Delete (soft) a comment: admins can remove ANY comment (moderation);
// authors can remove their own. The row stays so the thread keeps its shape,
// but the body never leaves the server again. Recorded in the audit log.

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard();
  if (gate instanceof NextResponse) return gate;

  const { id } = await ctx.params;
  const comment = await getDocComment(Number(id));
  if (!comment) return NextResponse.json({ error: "Comment not found." }, { status: 404 });
  if (!scopeAllows(await spaceScopeFor(gate), comment.space_id)) {
    return NextResponse.json({ error: "Comment not found." }, { status: 404 });
  }

  const isAdmin = gate.role === "admin";
  const isAuthor = comment.user_id === gate.id;
  if (!isAdmin && !isAuthor) {
    return NextResponse.json({ error: "You can only delete your own comments." }, { status: 403 });
  }

  const label = isAdmin && !isAuthor ? "an admin" : gate.name || gate.username;
  const changed = await softDeleteDocComment(comment.id, label);
  if (changed) {
    await audit({
      actor: actorFrom(gate),
      action: "comment.delete",
      targetType: "document",
      targetId: comment.document_id,
      targetLabel: `comment by ${comment.author_name}`,
      details: { moderation: isAdmin && !isAuthor },
      ip: ipFrom(req),
    });
  }
  return NextResponse.json({ ok: true });
}
