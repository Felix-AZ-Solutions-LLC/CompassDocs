import { notFound, redirect } from "next/navigation";
import {
  getDocument,
  listSpaces,
  getApprovalMode,
  listAllSpaceCategories,
  isTrainingDeckDoc,
  ackSummary,
  sentBackChange,
} from "@/lib/db";
import { getCurrentUser, requireUser } from "@/lib/auth";
import { canPublishDirectly, spaceScopeFor, scopeAllows, canEditSpace, editableScopeFor, userHolds } from "@/lib/access";
import { getAppSettings } from "@/lib/settings-store";
import { featureEnabled } from "@/lib/ee";
import { docFacts } from "@/lib/doc-facts";
import { settingsForUser } from "@/lib/format";
import { DocEditor } from "@/components/DocEditor";

import type { Metadata } from "next";
import { cachedDocument, documentTabTitle } from "@/lib/page-data";
import { NavPlace } from "@/components/nav/NavPlace";
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  // The plain page name unless the reader may open the document, as on the document itself.
  const title = await documentTabTitle(Number(id), await getCurrentUser().catch(() => null));
  return { title: title ? `Edit · ${title}` : "Edit document" };
}

export default async function EditDocPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams?: Promise<{ change?: string | string[] }> }) {
  const user = await requireUser();
  const { id } = await params;
  const doc = await cachedDocument(Number(id));
  if (!doc) notFound();
  const scope = await spaceScopeFor(user);
  if (!scopeAllows(scope, doc.space_id)) notFound();
  // Someone who can't edit it is taken to the document, not to the Dashboard (1.34.0).
  if (!(await canEditSpace(user, doc.space_id)) || !(await userHolds(user, "document.update", { spaceId: doc.space_id }))) redirect(`/doc/${doc.id}`);
  // The move-to-space dropdown only offers spaces the user can author in.
  const spaces = await listSpaces(await editableScopeFor(user));
  const spaceIds = new Set(spaces.map((s) => s.id));
  const categories = (await listAllSpaceCategories()).filter(
    (c) => spaceIds.has(c.space_id) || c.space_id === doc.space_id
  );
  const canPublish = await canPublishDirectly(user, doc.space_id);
  const settings = await getAppSettings();
  // Read confirmation (A3): a confirmed document tells the editor so a save
  // that changes its text can ask how readers should see the change. The
  // counts come from the one summary statement (never names); the confirmed
  // baseline text is fetched by the editor only when a save needs it.
  const ackActive =
    doc.ack_required === 1 && doc.branch_of === null && (await featureEnabled("policy_ack"));
  const ack = ackActive ? await ackSummary(doc.id, {}) : null;
  // The rest of the facts box, as the page has it (1.38.0). Whatever its type is now: it can become a policy here.
  const facts = (await docFacts({ ...doc, type: "policy" }, settingsForUser(settings, user))) ?? undefined;

  // ?change=12 (1.44.6): the text they sent for review, which was sent back, to go on from. Their own only.
  const change = Number((await searchParams)?.change);
  const sentBack = Number.isInteger(change) && change > 0 ? await sentBackChange(doc.id, user.id, change) : null;

  return (
    <>
    <NavPlace user={user} doc={doc} />
    <DocEditor
      key={sentBack ? `change-${sentBack.id}` : "saved"}
      mode="edit"
      sentBack={
        sentBack && {
          title: sentBack.title,
          content: sentBack.content,
          summary: sentBack.summary,
          tags: sentBack.tags.split(",").filter(Boolean),
          type: sentBack.type,
          space_id: sentBack.space_id,
          by: sentBack.reviewer_name,
          at: sentBack.reviewed_at,
          note: sentBack.review_note,
          changedSince: sentBack.changed_since,
        }
      }
      canPublish={canPublish}
      spaces={spaces}
      categories={categories}
      nestedEnabled={settings.nested_pages_enabled && doc.branch_of === null}
      docLinks={settings.backlinks_enabled}
      maxMb={settings.max_attachment_mb}
      trainingDeck={await isTrainingDeckDoc(doc.id)}
      initial={{
        id: doc.id,
        space_id: doc.space_id,
        category_id: doc.category_id,
        parent_id: doc.parent_id,
        title: doc.title,
        type: doc.type,
        status: doc.status,
        summary: doc.summary,
        tags: doc.tags,
        content: doc.content,
        author: doc.author,
        publish_at: doc.publish_at ?? null,
        archive_at: doc.archive_at ?? null,
        updated_at: doc.updated_at,
        // Handbooks 1.18.0 (H6): the policy page's facts. Not on a draft
        // branch: a merge carries the text, not these, so they are edited on
        // the document itself.
        ...(doc.branch_of === null
          ? { summary_points: doc.summary_points ?? [], applies_to: doc.applies_to ?? "", cover: doc.cover === true, facts }
          : {}),
        ack: ack
          ? {
              required: ack.required,
              editDefault: ack.edit_default,
              summary: {
                eligible: ack.eligible,
                current: ack.current,
                pending: ack.pending,
                version_id: ack.version_id,
                rev: ack.rev,
                latest_version_id: ack.latest_version_id,
                latest_rev: ack.latest_rev,
              },
            }
          : undefined,
      }}
    />
    </>
  );
}
