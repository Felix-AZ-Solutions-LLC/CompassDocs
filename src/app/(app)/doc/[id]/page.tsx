import { Breadcrumbs } from "@/components/Breadcrumbs";
import { notFound } from "next/navigation";
import {
  getDocument,
  listVersions,
  listBranches,
  listPendingForDocument,
  sentBackChange,
  listAttachments,
  listDmsLinks,
  listSpaces,
  getApprovalMode,
  isTrainingDeckDoc,
} from "@/lib/db";
import { BranchBanner } from "@/components/BranchBanner";
import { ViewTracker } from "@/components/ViewTracker";
import { getCurrentUser, requireUser } from "@/lib/auth";
import { userHolds, canPublishDirectly, canSeeDrafts, draftScopeFor, spaceScopeFor, scopeAllows, canEditSpace, editableScopeFor } from "@/lib/access";
import { resolveAuthorPerson } from "@/lib/directory";
import { findScopeFor } from "@/lib/handbook-visibility";
import { featureEnabled } from "@/lib/ee";
import { docFacts } from "@/lib/doc-facts";
import {
  ackSummary,
  lastAckDecision,
} from "@/lib/db";
import { getComplianceSettings } from "@/lib/compliance-settings";
import { ackView, confirmationAsked } from "@/lib/ack-view";
import { askedClause } from "./acknowledgements/ack-sentence";
import { recertStatusLine } from "@/lib/ack-recert";
import { DocNotices } from "@/components/DocNotices";
import { StickyDocBar, StickyDocBarFrom } from "@/components/StickyDocBar";
import { AckProvider } from "@/components/AckState";
import { AckCard } from "@/components/AckCard";
import { AckStickyControl } from "@/components/AckStickyControl";
import { getAppSettings } from "@/lib/settings-store";
import { formatDate, formatDay, formatDue, settingsForUser } from "@/lib/format";
import { MarkdownView } from "@/components/MarkdownView";
import { StatusBadge } from "@/components/Badges";
import { DocFacts } from "@/components/doc/DocFacts";
import { DocAbout, DocTitle, type Byline } from "@/components/doc/DocTitle";
import { DocEnd, LinkedFrom, PreviousNext } from "@/components/doc/DocEnd";
import { ReadingBar } from "@/components/doc/ReadingBar";
import { ReadingColumn, ReadingDesk } from "@/components/doc/ReadingDesk";
import { ReadingProgress } from "@/components/doc/ReadingProgress";
import { Sheet } from "@/components/doc/Sheet";
import { DocActions } from "@/components/DocActions";
import { canManageFront, isPinned } from "@/lib/space-front";
import { DocPageCommands } from "@/components/nav/DocPageCommands";
import { NavPlace } from "@/components/nav/NavPlace";
import { OpenBeside } from "@/components/doc/OpenBeside";
import { SuggestBox } from "@/components/SuggestBox";
import { DocComments } from "@/components/DocComments";
import { DocFeedback } from "@/components/DocFeedback";
import { helpTrigger } from "@/components/helpdesk/help/trigger-server";
import { ReportPageProblem } from "@/components/helpdesk/help/triggers";
import { Attachments } from "@/components/Attachments";
import { AttachedPdf } from "@/components/files/AttachedPdf";
import { isPdf, pdfsOnPage } from "@/lib/attached-pdf";
import { RelatedDocs } from "@/components/RelatedDocs";
import { relationsFor } from "@/lib/relations";
import { SubPages } from "@/components/SubPages";
import { ancestorsOf, childrenOf, depthOf, MAX_DEPTH } from "@/lib/doc-tree";
import { backlinksFor } from "@/lib/backlinks";
import { replacedFiles, replacedIn } from "@/lib/beside";
import { changedSinceRead } from "@/lib/since-read";
import { readMinutes } from "@/lib/helpdesk/help-front-shared";
import { readingNeighbors } from "@/lib/reading-order";
import { replaceRefusal } from "@/lib/attachment-files";
import { ReviewSchedule } from "@/components/ReviewSchedule";
import { REVIEW_INTERVALS } from "@/lib/reviews";
import { ShareCard } from "@/components/ShareCard";
import { shareLinksEnabled, getActiveShare } from "@/lib/shares";
import { claudeAddedOn, type ClaudeAdded } from "@/lib/file-intake";

import type { Metadata } from "next";
import { cachedDocument, documentTabTitle } from "@/lib/page-data";
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  // A document the reader cannot open is titled like an id with no document
  // behind it (1.19.0): the tab never names a draft or a private document.
  const title = await documentTabTitle(Number(id), await getCurrentUser().catch(() => null));
  return { title: title ?? "Not found" };
}

export default async function DocPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const doc = await cachedDocument(Number(id));
  if (!doc) notFound();
  const scope = await spaceScopeFor(user);
  if (!scopeAllows(scope, doc.space_id)) notFound();

  // Two scopes of the same question: drafts of THIS document's space, and
  // the spaces where drafts may be read at all — relations and backlinks
  // reach into other spaces, and a grant on this space says nothing about
  // those (each related draft shows only where its own space grants it).
  const [isStaff, seeDraftsAnywhere] = await Promise.all([
    canSeeDrafts(user, doc.space_id),
    draftScopeFor(user),
  ]);
  if (doc.status === "draft" && !isStaff) notFound();

  const versions = await listVersions(doc.id);
  // Handbooks 1.18.0 (H6): related documents, sub-pages and "Linked from"
  // leave handbook-only documents out for a reader, as the space page does.
  const find = await findScopeFor(user);
  const relations =
    doc.branch_of === null ? await relationsFor(doc.id, scope, seeDraftsAnywhere, find) : [];
  const pending = (await userHolds(user, "change_request.read", {
    spaceId: doc.space_id,
    legacyMin: "approver",
  }))
    ? await listPendingForDocument(doc.id)
    : [];
  const [settings, attachments, dmsLinks, ackEnabled, hasEditRights] =
    await Promise.all([
      getAppSettings(),
      listAttachments(doc.id),
      listDmsLinks(doc.id),
      featureEnabled("policy_ack"),
      canEditSpace(user, doc.space_id),
    ]);
  const fmtSettings = settingsForUser(settings, user);
  // 1.44.6: their own text, when a reviewer sent it back, for as long as they may write here.
  const sentBack = hasEditRights && (await userHolds(user, "document.update", { spaceId: doc.space_id })) ? await sentBackChange(doc.id, user.id) : null;
  // Who is named under the title: whoever made the newest version. Who wrote
  // it first is after the text, when that is somebody else.
  const byline = async (name: string): Promise<Byline> => {
    const person = await resolveAuthorPerson(name);
    return { name, href: person ? `/directory/${person.id}` : null, about: person ? [person.title, person.department].filter(Boolean).join(" · ") : undefined };
  };
  const updatedBy = versions[0]?.author || doc.author;
  const [by, writtenBy] = await Promise.all([byline(updatedBy), doc.author && doc.author !== updatedBy ? byline(doc.author) : null]);
  // 1.29.1: which files the Claude connector added, for whom, and whether Undo still shows.
  const claudeAdded: Record<number, ClaudeAdded> = attachments.some((a) => a.added_via === "claude") ? await claudeAddedOn(doc.id) : {};
  // "Report a problem with this page" (Helpdesk 1.19.0): the request type it
  // starts, or null when the helpdesk is off or the person may not use it.
  const helpdeskDoc = await helpTrigger(user, "doc");
  // Content review state. The date of the last review is on the quiet line for
  // every reader (1.37.0); who did it, when it is due and "overdue" stay with staff.
  const reviewDueAt = doc.review_due_at ?? null;
  const reviewOverdue =
    reviewDueAt !== null && new Date(reviewDueAt).getTime() <= Date.now() && doc.status === "published";
  // A review date is a day the workspace's schedule set: read in its zone (formatDue).
  const reviewDueLabel = reviewDueAt ? formatDue(reviewDueAt, fmtSettings) : "";
  const lastReviewedLabel = doc.last_reviewed_at
    ? `Last reviewed ${formatDate(doc.last_reviewed_at, fmtSettings)}${doc.last_reviewed_by ? ` by ${doc.last_reviewed_by}` : ""}.`
    : "";

  // Public share links (admin-gated; staff with edit rights manage them).
  // (1.34.0: only to who holds the share right here, as the route asks; editing one space doesn't bring it.)
  const sharesOn =
    isStaff && hasEditRights && doc.branch_of === null && (await userHolds(user, "document.share_read", { spaceId: doc.space_id })) && (await shareLinksEnabled());
  const activeShare = sharesOn ? await getActiveShare(doc.id) : undefined;

  // Nested pages + backlinks (both admin-gated, and never on draft branches).
  const nestedOn = settings.nested_pages_enabled && doc.branch_of === null;
  const [ancestors, depth, children, backlinks, around] = await Promise.all([
    // As far up as this reader can see: a draft parent's title isn't theirs to read.
    nestedOn ? ancestorsOf(doc.id, { includeDrafts: isStaff, find }) : Promise.resolve([]),
    nestedOn && hasEditRights ? depthOf(doc.id) : Promise.resolve(MAX_DEPTH),
    nestedOn ? childrenOf(doc.id, { includeDrafts: isStaff, find }) : Promise.resolve([]),
    settings.backlinks_enabled && doc.branch_of === null
      ? backlinksFor(doc.id, scope, seeDraftsAnywhere, find)
      : Promise.resolve([]),
    // The way on, in the order of the side panel's tree. A draft branch has no place in it.
    doc.branch_of === null
      ? readingNeighbors(doc, { includeDrafts: isStaff, find, nested: settings.nested_pages_enabled })
      : Promise.resolve({ previous: null, next: null }),
  ]);
  // Draft-branch context: the source doc for the banner, live branches for the note.
  const branchSource = doc.branch_of !== null ? await getDocument(doc.branch_of) : undefined;
  const branchCount = isStaff && doc.branch_of === null ? (await listBranches(doc.id)).length : 0;
  // A retired policy (G3, 1.12.0): the notices strip shows one neutral row
  // for everyone, with the replacement as a link when this reader may open
  // it (its space scope, and the draft rule); the card and the sticky chip
  // are gone on their own, since the requirement is off.
  const replacement =
    ackEnabled && doc.ack_retired_at && doc.ack_superseded_by ? await getDocument(doc.ack_superseded_by) : undefined;
  const retired =
    ackEnabled && doc.ack_retired_at
      ? {
          at: doc.ack_retired_at,
          replacedBy:
            replacement &&
            scopeAllows(scope, replacement.space_id) &&
            (replacement.status === "published" || (await canSeeDrafts(user, replacement.space_id)))
              ? { id: replacement.id, title: replacement.title }
              : null,
        }
      : null;
  const mergeNeedsReview =
    branchSource?.status === "published" && !(await canPublishDirectly(user, doc.space_id));
  // The toolbar's two main decisions, resolved here rather than in the client
  // component that renders them. canEditSpace already answers "may they author
  // in this space" from permissions, so edit rights ARE the answer; deleting
  // asks the same pair of permissions the DELETE route enforces, so the button
  // and the request agree.
  const canEdit = hasEditRights;
  const canDelete =
    hasEditRights &&
    (await userHolds(
      user,
      doc.status === "published" ? "document.delete_published" : "document.delete_draft",
      { spaceId: doc.space_id, legacyMin: doc.status === "published" ? "approver" : "editor" }
    ));
  // Four separate rights that were one rung before 1.0: seeing who has read a
  // policy, deciding that one must be read, recording that you have read it,
  // and minting a template. The reader check mirrors the POST /ack guard, so
  // a role without it sees an explanation instead of a 403.
  const [canReadAckRoster, canRequireAck, canSubmitAck, canSaveAsTemplate, canManageProgram] = await Promise.all([
    userHolds(user, "document.ack_roster_read", { spaceId: doc.space_id, legacyMin: "approver" }),
    userHolds(user, "document.ack_require", { spaceId: doc.space_id, legacyMin: "approver" }),
    userHolds(user, "document.ack_submit", { spaceId: doc.space_id, legacyMin: "viewer" }),
    userHolds(user, "template.manage", { legacyMin: "admin" }),
    // The Settings tab's own gate (with document.ack_require): the popover's
    // "All settings" link (D1, 1.13.0) shows on the same condition.
    userHolds(user, "compliance.program_manage", { legacyMin: "admin" }),
  ]);
  // Read confirmation (lib/ack-view): when this document asks for it, where
  // this reader stands and what the card after the text shows. The card, the
  // sticky control and the notice row appear only for a person it asks.
  const ackActive = confirmationAsked(ackEnabled, doc);
  const ack = ackActive ? await ackView({ user, doc, versions, canSubmit: canSubmitAck, signature: doc.ack_signature === 1, fmt: fmtSettings }) : null;
  const showAckCard = Boolean(ack?.card);
  const prior = ack?.seed.prior ?? null;
  // The workspace's edit default, which the shield popover marks "(workspace default)" (E4).
  const complianceSettings = ackEnabled ? await getComplianceSettings() : null;
  // The shield popover (A5) for holders of document.ack_require: the counts
  // (never names) for its question and status line, the per-document edit
  // default, and the one sentence "42 of 50 confirmed · v12 · asked 3 Mar
  // 2026 by Jordan" (the roster's own clause, minus the reason). The approver
  // progress row left the notice strip for this popover (B1).
  const showAckSettings = ackEnabled && canRequireAck && doc.branch_of === null;
  // scope 'all' (D4, 1.13.0): a per-person re-ask writes a 'reset' row of
  // scope 'users'; the popover's "asked {date} by {name}" is the document's
  // last ask, never one person's.
  const [ackSum, lastReset] = showAckSettings
    ? await Promise.all([ackSummary(doc.id), ackActive ? lastAckDecision(doc.id, { outcome: "reset", scope: "all" }) : null])
    : [null, null];
  // While nobody has been told, which is the state a quiet switch-on leaves
  // (no reset decision, no reminder stamp), the line says so: askedClause
  // would otherwise date the ask from ack_revision_at, the last text change,
  // naming a day on which nobody was asked.
  const nobodyAskedYet = !lastReset && !doc.ack_last_reminded_at;
  const ackStatusLine =
    ackSum && ackActive
      ? `${ackSum.current} of ${ackSum.eligible} confirmed · ${ackSum.rev ? `v${ackSum.rev}` : "current version"} · ${
          nobodyAskedYet
            ? "no notice sent yet"
            : askedClause({
                asked: lastReset ? { ...lastReset, reason: "" } : null,
                author: ack?.version.author ?? "",
                resetAt: doc.ack_revision_at,
                formatDate: (iso) => formatDate(iso, fmtSettings),
              })
        }`
      : null;
  const ackSettings =
    ackSum && complianceSettings
      ? {
          title: doc.title,
          required: doc.ack_required === 1,
          editDefault: ackSum.edit_default,
          workspaceDefault: complianceSettings.ack_defaults.edit_default,
          summary: { eligible: ackSum.eligible, current: ackSum.current, rev: ackSum.rev },
          statusLine: ackStatusLine,
          // The cycle (G1): "Re-confirm yearly · next 1 Jan 2027", or nothing.
          // The next date is the day the manager chose (midnight UTC), so
          // the day formatter, never the zone-shifting instant one.
          recertLine: recertStatusLine(ackSum, (iso) => formatDay(iso, fmtSettings)),
          canViewRecord: canReadAckRoster,
          viewerName: user.name || user.username,
          // A retired policy (G3): the popover points at the Settings tab
          // instead of offering a switch PATCH /ack would refuse with 409.
          // Whoever sees the popover holds document.ack_require on the
          // space, which is the tab's own gate.
          retired: doc.ack_retired_at ? { at: doc.ack_retired_at, canOpenSettings: canRequireAck } : null,
          // "All settings" (D1, 1.13.0): the tab's gate, document.ack_require
          // on the space or compliance.program_manage.
          canOpenSettings: canRequireAck || canManageProgram,
        }
      : undefined;
  // Ctrl K's "Move to another space…": where they may edit, when a move of this document takes effect at once
  // (the rule of the bulk move it runs: live content needs publish rights).
  const movable = canEdit && doc.branch_of === null && ((doc.status !== "published" && !doc.publish_at) || (await canPublishDirectly(user, doc.space_id)));
  const moveTargets = movable ? (await listSpaces(await editableScopeFor(user))).filter((s) => s.id !== doc.space_id) : [];

  // Duplicate: beside the original for whoever writes here, else into a space they do write in.
  const mayCreateHere = canEdit && (await userHolds(user, "document.create", { spaceId: doc.space_id }));
  const copyTo =
    doc.branch_of !== null
      ? null
      : mayCreateHere
        ? ("here" as const)
        : (await userHolds(user, "document.create"))
          ? (await listSpaces(await editableScopeFor(user))).map((s) => ({ id: s.id, name: s.name }))
          : null;
  // Why a file here can't be swapped for another behind its link, said when they try.
  const noReplace = hasEditRights && attachments.length > 0 ? ((await replaceRefusal(user, doc))?.error ?? null) : null;
  const isDeck = await isTrainingDeckDoc(doc.id);
  const shownPdfs = pdfsOnPage(attachments, doc.content);
  // A deck's text carries its answers: only the people who edit it copy or download that.
  const duplicate = isDeck && !canEdit ? null : Array.isArray(copyTo) && copyTo.length === 0 ? null : copyTo;
  // "2 versions since you last read it". Not where the read-confirmation card already shows what changed.
  const since = showAckCard && prior?.changed ? null : await changedSinceRead(user, doc, versions);
  const actions = {
    id: doc.id,
    title: doc.title,
    spaceSlug: doc.space_slug,
    canEdit,
    canDelete,
    canSaveAsTemplate,
    canDownload: canEdit || !isDeck,
    duplicate,
    subPage: nestedOn && isStaff && canEdit && depth < MAX_DEPTH,
    moveTargets: moveTargets.map((s) => ({ id: s.id, name: s.name })),
    pin:
      doc.branch_of === null && (await canManageFront(user, doc.space_id)) ? { spaceId: doc.space_id, pinned: await isPinned(doc.space_id, doc.id) } : null,
    isPublished: doc.status === "published",
    isBranch: doc.branch_of !== null,
  };

  // A document related by hand is already a card of its own: "Linked from" has the others.
  const linkedFrom = backlinks.filter((b) => !relations.some((r) => r.id === b.id));

  const lastReviewed = doc.last_reviewed_at ? formatDate(doc.last_reviewed_at, fmtSettings) : null;
  // A policy's and a procedure's facts box (1.38.0) says when it was last reviewed; on any other page the quiet line does.
  const facts = await docFacts(doc, fmtSettings);
  const titleBlock = (
    <DocTitle
      title={doc.title}
      type={doc.type}
      status={doc.status}
      updatedAt={doc.updated_at}
      by={by}
      minutes={readMinutes(doc.content)}
      lastReviewed={facts ? null : lastReviewed}
      cover={doc.cover ? doc.summary.trim() : undefined}
    />
  );
  const between = (
    <>
      {doc.branch_of !== null && branchSource ? (
        <BranchBanner
          branchId={doc.id}
          sourceId={branchSource.id}
          sourceTitle={branchSource.title}
          sourceUpdatedAt={branchSource.updated_at}
          sourceAckRequired={ackEnabled && branchSource.ack_required === 1}
          branchTitle={doc.title}
          branchContent={doc.content}
          canEdit={isStaff && hasEditRights}
          needsReview={Boolean(mergeNeedsReview)}
        />
      ) : (
        <DocNotices
          key={doc.id}
          docId={doc.id}
          ack={ack?.assigned ? { canSubmit: canSubmitAck, dueBy: ack.dueBy } : undefined}
          isDraft={doc.status === "draft" && isStaff}
          branchCount={branchCount}
          pendingCount={pending.length}
          sentBack={sentBack && { id: sentBack.id, by: sentBack.reviewer_name, at: sentBack.reviewed_at, note: sentBack.review_note }}
          retired={retired}
          reviewOverdue={reviewOverdue && isStaff ? { dueDateLabel: reviewDueLabel, canEdit: hasEditRights } : undefined}
          since={since}
        />
      )}
      {facts && <DocFacts {...facts} owner={facts.owner ? await byline(facts.owner) : null} />}
    </>
  );
  const afterText = (
    <>
      <AttachedPdf files={shownPdfs} />

      <DocAbout id={doc.id} tags={doc.tags} versions={versions.length} writtenBy={writtenBy} />

      <DocEnd>
        <Attachments
          documentId={doc.id}
          attachments={attachments.map((a) => ({
            id: a.id,
            filename: a.filename,
            mime_type: a.mime_type,
            size: a.size,
            replaced: a.replaced ?? null,
            onPage: isPdf(a) ? shownPdfs.includes(a) : undefined,
            claude: claudeAdded[a.id] && {
              name: claudeAdded[a.id].user_id === user.id ? "" : claudeAdded[a.id].name,
              at: claudeAdded[a.id].at,
              undo: claudeAdded[a.id].undo,
            },
          }))}
          dmsLinks={dmsLinks.map((l) => ({
            id: l.id,
            system: l.system,
            title: l.title,
            url: l.url,
          }))}
          canEdit={isStaff && hasEditRights}
          noReplace={noReplace}
          maxMb={settings.max_attachment_mb}
        />
        {doc.branch_of === null && <RelatedDocs docId={doc.id} initial={relations} canEdit={isStaff && hasEditRights} />}
        <LinkedFrom docs={linkedFrom} />
        {nestedOn && (
          <SubPages
            parentId={doc.id}
            spaceSlug={doc.space_slug}
            initial={children.map((c) => ({ id: c.id, title: c.title, status: c.status }))}
            canEdit={isStaff && hasEditRights}
            canAddChild={depth < MAX_DEPTH}
          />
        )}
      </DocEnd>

      {/* The reading comes first: the confirmation card sits after the
          text and before the feedback row (B1). */}
      {ack?.card && <AckCard docId={doc.id} {...ack.card} />}
      {/* The way on comes after what this page asks for, as in a handbook. */}
      <div className="mt-10 empty:hidden print:hidden">
        <PreviousNext {...around} />
      </div>

      <DocFeedback docId={doc.id} />
      <div className="mt-4 flex flex-wrap items-start gap-2 print:hidden">
        <SuggestBox documentId={doc.id} />
        {/* Helpdesk 1.19.0: only when the person may raise a request. */}
        {helpdeskDoc && <ReportPageProblem docId={doc.id} title={doc.title} type={helpdeskDoc.type} />}
      </div>

      {settings.comments_enabled && (
        <DocComments docId={doc.id} currentUserId={user.id} isAdmin={user.role === "admin"} />
      )}
    </>
  );

  return (
    <ReadingDesk>
      <ViewTracker docId={doc.id} />
      <NavPlace user={user} doc={doc} />
      <OpenBeside key={`beside-${doc.id}`} docId={doc.id} />
      <DocPageCommands
        id={doc.id}
        title={doc.title}
        spaceId={doc.space_id}
        canEdit={canEdit}
        canFavorite={doc.branch_of === null}
        moveTargets={actions.moveTargets}
        pinned={actions.pin?.pinned ?? null}
      />
      <ReadingProgress />

      {/* Read-confirmation state shared by the quiet line, the notice strip,
          the slim bar and the card after the text. */}
      <AckProvider seed={ack?.seed ?? null}>
      <StickyDocBar>
        {/* The confirmation control comes first so it survives truncation;
            under sm the bar is the control, the title and the menu. */}
        {showAckCard && <AckStickyControl due={ack?.dueSticky} />}
        {doc.status !== "published" && <StatusBadge status={doc.status} />}
        <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800">{doc.title}</span>
        <DocActions {...actions} compact />
      </StickyDocBar>

      <ReadingColumn>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 print:hidden">
          <Breadcrumbs
            className="min-w-0"
            items={[
              { href: `/spaces/${doc.space_slug}`, label: `${doc.space_icon} ${doc.space_name}` },
              // Ancestor pages, outermost first (nested pages).
              ...[...ancestors].reverse().map((a) => ({ href: `/doc/${a.id}`, label: a.title, title: a.title })),
            ]}
          />
          <DocActions
            {...actions}
            ack={ackSettings}
            sharePanel={
              sharesOn ? (
                <ShareCard
                  docId={doc.id}
                  initial={
                    activeShare
                      ? {
                          token: activeShare.token,
                          url: `/share/${activeShare.token}`,
                          expires_at: activeShare.expires_at,
                          view_count: activeShare.view_count,
                        }
                      : null
                  }
                  isPublished={doc.status === "published"}
                />
              ) : undefined
            }
            reviewPanel={
              isStaff && hasEditRights && doc.branch_of === null ? (
                <ReviewSchedule
                  docId={doc.id}
                  intervals={REVIEW_INTERVALS}
                  interval={doc.review_interval_days ?? null}
                  overdue={reviewOverdue}
                  dueDateLabel={reviewDueLabel}
                  lastReviewedLabel={lastReviewedLabel}
                  isPublished={doc.status === "published"}
                />
              ) : undefined
            }
            reviewOverdue={reviewOverdue}
          />
        </div>
        <StickyDocBarFrom />

        {/* One sheet, or one for each part a page break makes (1.38.0): the
            title is on the first and what comes after the text on the last. */}
        <MarkdownView
          content={doc.content}
          docKey={`doc-${doc.id}`}
          dropTitle={doc.title}
          // Training decks use --- as slide breaks: invisible when the doc
          // is read as a page, meaningful only in the deck player.
          slideBreaks={isDeck ? "hidden" : undefined}
          rewriteUrl={replacedFiles(replacedIn(attachments))}
          reading
          sheet={({ index, last, text }) => (
            <Sheet
              above={index === 0 && doc.cover ? titleBlock : undefined}
              title={index === 0 && !doc.cover ? titleBlock : undefined}
              between={index === 0 ? between : undefined}
            >
              {/* doc-read scopes the reading measure and the text size to the
                  document's own text. */}
              <article className="doc-read">{text}</article>
              {last && afterText}
            </Sheet>
          )}
        />
      </ReadingColumn>
      <ReadingBar title={doc.title} />
      </AckProvider>
    </ReadingDesk>
  );
}
