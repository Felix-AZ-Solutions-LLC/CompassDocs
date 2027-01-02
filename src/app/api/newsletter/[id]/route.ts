import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import {
  getNewsletter,
  getNewsletterApproverIds,
  updateNewsletterContent,
  setNewsletterApprovers,
  listNewsletterApproverPool,
  listNewsletterComments,
  listNewsletterFiles,
  deleteNewsletter,
} from "@/lib/db";
import { deleteUpload } from "@/lib/uploads";
import {
  canUseNewsletter,
  canEditContent,
  canSubmit,
  canDecide,
  canSend,
  canComment,
  canDelete,
  canApprove,
  isAuthor,
} from "@/lib/newsletter-access";
import { newsletterFor, readerCopy } from "@/lib/newsletter-load";
import { newsletterDelivery } from "@/lib/newsletter-delivery";
import { listNewsletterFromAddresses } from "@/lib/newsletter";
import { spaceScopeFor, scopeAllows } from "@/lib/access";
import { getSpaceById } from "@/lib/db";
import { audit, actorFrom, ipFrom } from "@/lib/audit";
import type { SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Params) {
  const gate = await apiGuard();
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;

  const { id } = await params;
  const got = await newsletterFor(user, Number(id));
  if (!got) return NextResponse.json({ error: "Newsletter not found." }, { status: 404 });
  const { n, approverIds } = got;

  return NextResponse.json({
    newsletter: canUseNewsletter(user) ? n : readerCopy(n),
    // The editorial thread stays with the editorial crew — a sent newsletter
    // is for the people it went to, but its review history isn't.
    comments: canUseNewsletter(user) ? await listNewsletterComments(n.id) : [],
    files: await listNewsletterFiles(n.id),
    approver_ids: canUseNewsletter(user) ? approverIds : [],
    can: {
      edit: canEditContent(user, n, approverIds),
      submit: canSubmit(user, n),
      decide: canDecide(user, n, approverIds),
      send: canSend(user, n, approverIds),
      comment: canComment(user, n, approverIds),
      delete: canDelete(user, n),
    },
  });
}

// Content edits (author until approved; in-scope approvers/admins until sent)
// and the approver override list (author while drafting, admins any time).
// base_updated_at (1.29.0): the updated_at the page loaded. When someone else
// saved since, nothing is written and the answer is 409 { conflict, error,
// newsletter } with what is saved now, as a document's PUT does: an author and
// an approver can both have the piece open. Without it, the last save wins.
export async function PATCH(req: Request, { params }: Params) {
  const gate = await apiGuard();
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;

  const { id } = await params;
  // The answer carries the whole newsletter, so only those who work on it get one.
  const got = await newsletterFor(user, Number(id));
  if (!got) return NextResponse.json({ error: "Newsletter not found." }, { status: 404 });
  const { n, approverIds } = got;
  if (!canUseNewsletter(user) && !isAuthor(user, n)) {
    return NextResponse.json({ error: "You can't edit this newsletter." }, { status: 403 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  let base: string | null = null;
  if (typeof body?.base_updated_at === "string" && body.base_updated_at) {
    const at = new Date(body.base_updated_at);
    if (Number.isNaN(at.getTime())) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    base = at.toISOString();
  }

  // The approver list, checked before anything is written. The page sends the
  // whole form, so a list that didn't change is no request to change it: the
  // author may edit the text of a piece in review, not who reviews it.
  let nextApprovers: number[] | null = null;
  if (Array.isArray(body?.approver_ids)) {
    const pool = new Set((await listNewsletterApproverPool()).map((u) => u.id));
    const ids: number[] = [...new Set<number>(body.approver_ids.map(Number).filter((x: number) => Number.isInteger(x) && x > 0))];
    const wanted = ids.filter((x) => pool.has(x) || approverIds.includes(x));
    if (wanted.length !== approverIds.length || wanted.some((x) => !approverIds.includes(x))) {
      const mayAssign =
        user.role === "admin" ||
        (isAuthor(user, n) && (n.status === "draft" || n.status === "changes_requested")) ||
        canApprove(user, approverIds);
      if (!mayAssign || n.status === "sent") {
        return NextResponse.json({ error: "You can't change the approver list." }, { status: 403 });
      }
      nextApprovers = wanted.filter((x) => pool.has(x));
    }
  }

  let updated = n;
  const wantsContent =
    typeof body?.subject === "string" ||
    typeof body?.body === "string" ||
    typeof body?.mode === "string" ||
    typeof body?.from_address === "string" ||
    body?.archive_space_id !== undefined ||
    Array.isArray(body?.group_ids);
  if (wantsContent) {
    if (!canEditContent(user, n, approverIds)) {
      return NextResponse.json({ error: "You can't edit this newsletter." }, { status: 403 });
    }
    // What is going out is what was read and approved; its page mustn't say something else.
    if (n.status === "approved" && (await newsletterDelivery(n.id))) {
      return NextResponse.json({ error: "This newsletter is being sent, so it can't be changed any more." }, { status: 409 });
    }
    const groupIds: number[] = Array.isArray(body?.group_ids)
      ? body.group_ids.map(Number).filter((x: number) => Number.isInteger(x) && x > 0)
      : (n.group_ids || "").split(",").map(Number).filter(Boolean);
    // The sender must come from the admin-curated list (or '' = SMTP default).
    let fromAddress = n.from_address;
    if (typeof body?.from_address === "string") {
      const wanted = body.from_address.trim();
      if (wanted === "" || (await listNewsletterFromAddresses()).includes(wanted)) {
        fromAddress = wanted;
      } else {
        return NextResponse.json(
          { error: "Pick a From address from the list an admin has configured." },
          { status: 400 }
        );
      }
    }
    // Archive space: any space the editor can see (or null to disable).
    let archiveSpaceId = n.archive_space_id;
    if (body?.archive_space_id !== undefined) {
      if (body.archive_space_id === null) {
        archiveSpaceId = null;
      } else {
        const sid = Number(body.archive_space_id);
        const space = Number.isInteger(sid) && sid > 0 ? await getSpaceById(sid) : undefined;
        if (!space || !scopeAllows(await spaceScopeFor(user), sid)) {
          return NextResponse.json({ error: "Pick a space you have access to." }, { status: 400 });
        }
        archiveSpaceId = sid;
      }
    }
    const saved = await updateNewsletterContent(
      n.id,
      {
        subject: typeof body?.subject === "string" ? body.subject : n.subject,
        body: typeof body?.body === "string" ? body.body : n.body,
        mode: typeof body?.mode === "string" ? body.mode : n.mode,
        group_ids: groupIds.join(","),
        from_address: fromAddress,
        archive_space_id: archiveSpaceId,
      },
      base
    );
    // Checked in the UPDATE itself, so two saves at the same moment can't both go through.
    if (!saved && base) return conflict(n.id);
    updated = saved ?? n;
  }

  if (nextApprovers) await setNewsletterApprovers(n.id, nextApprovers);

  return NextResponse.json({
    newsletter: updated,
    approver_ids: await getNewsletterApproverIds(n.id),
  });
}

async function conflict(id: number) {
  const now = await getNewsletter(id);
  if (!now) return NextResponse.json({ error: "Newsletter not found." }, { status: 404 });
  return NextResponse.json(
    { conflict: true, error: "Someone else saved this newsletter after you opened it. Nothing was overwritten, and your text is still here.", newsletter: now },
    { status: 409 }
  );
}

export async function DELETE(req: Request, { params }: Params) {
  const gate = await apiGuard();
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;

  const { id } = await params;
  const n = await getNewsletter(Number(id));
  if (!n) return NextResponse.json({ error: "Newsletter not found." }, { status: 404 });
  if (!canDelete(user, n)) {
    return NextResponse.json({ error: "You can't delete this newsletter." }, { status: 403 });
  }
  // Attachment blobs first — the DB rows cascade with the newsletter.
  for (const f of await listNewsletterFiles(n.id)) {
    await deleteUpload(f.stored_name);
  }
  await deleteNewsletter(n.id);
  await audit({
    actor: actorFrom(user),
    action: "newsletter.deleted",
    targetType: "newsletter",
    targetId: n.id,
    targetLabel: n.subject || "(untitled)",
    ip: ipFrom(req),
  });
  return NextResponse.json({ ok: true });
}
