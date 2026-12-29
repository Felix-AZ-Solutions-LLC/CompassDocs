import "server-only";

// What waits for a reviewer (1.29.13): changes to approve, suggestions to
// answer, documents whose review date has come. One place decides what a
// person's queue holds, so the page, the badge and the dashboard agree, and
// none of them names or counts what the person may not review:
//
//   changes      change_request.read held in the document's own space (being
//                able to read a space is not reviewing for it)
//   suggestions  suggestion.review held there; one about no document, held
//                in any space, as its decision is
//   due          the documents of "Due for review" (lib/work-lists)
//
// Deciding asks more, and the decision routes ask it again.

import { ackSummary, getDocument, pool } from "./db";
import { canEditSpace, canSeeDrafts, draftScopeFor, holdingScopeFor, scopeAllows, spaceScopeFor, userHolds } from "./access";
import { getComplianceSettings } from "./compliance-settings";
import { featureEnabled } from "./ee";
import { LIVE_COLUMNS, reviewSeen, type SeenRow } from "./review-seen";
import { changedPlaces, placesLabel, type ChangeDetail, type DueDetail, type MetaChange, type ReviewDetail, type ReviewKind, type ReviewPart, type ReviewQueue, type ReviewRow, type SuggestionDetail } from "./review-shared";
import { draftFilterSql } from "./space-scope";
import { DOC_TYPE_LABEL, type DocType, type SessionUser } from "./types";
import { reviewsDue } from "./work-lists";

async function q<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await pool().query(sql, params)).rows as T[];
}

const spaceLine = (icon: string | null, name: string | null) => (name ? `${icon ?? ""} ${name}`.trim() : "");
const decide = { legacyMin: "approver" as const };

interface Page {
  /** Part of a title, a name or a space. */
  q?: string;
  limit: number;
  offset?: number;
}

/** Pending changes this person reviews: the FROM and WHERE of the list and of its count. */
async function changesFrom(user: SessionUser, params: unknown[]): Promise<string> {
  const scope = await holdingScopeFor(user, "change_request.read", "approver");
  let where = "cr.status = 'pending' AND d.deleted_at IS NULL";
  if (Array.isArray(scope)) where += ` AND d.space_id = ANY($${params.push([...scope])}::int[])`;
  return `FROM change_requests cr JOIN documents d ON d.id = cr.document_id JOIN spaces s ON s.id = d.space_id JOIN users u ON u.id = cr.created_by WHERE ${where}`;
}

/** Open suggestions this person answers. */
async function suggestionsFrom(user: SessionUser, params: unknown[]): Promise<string> {
  const [scope, drafts, any] = await Promise.all([
    holdingScopeFor(user, "suggestion.review", "approver"),
    draftScopeFor(user),
    userHolds(user, "suggestion.review", decide),
  ]);
  const inScope = Array.isArray(scope) ? ` AND d.space_id = ANY($${params.push([...scope])}::int[])` : "";
  // A document that is a draft again is named only to someone who reads drafts there.
  const about = `(sg.document_id IS NOT NULL AND d.deleted_at IS NULL${inScope}${draftFilterSql(drafts)})`;
  return `FROM suggestions sg LEFT JOIN documents d ON d.id = sg.document_id LEFT JOIN spaces s ON s.id = d.space_id JOIN users u ON u.id = sg.created_by
           WHERE sg.status = 'open' AND (${about}${any ? " OR sg.document_id IS NULL" : ""})`;
}

function matching(find: string | undefined, columns: string[], params: unknown[]): string {
  const needle = (find ?? "").trim().toLowerCase();
  if (!needle) return "";
  const n = `$${params.push(needle)}`;
  return ` AND (${columns.map((c) => `strpos(lower(coalesce(${c}, '')), ${n}) > 0`).join(" OR ")})`;
}

async function changes(user: SessionUser, page: Page): Promise<ReviewPart> {
  const params: unknown[] = [];
  const from = (await changesFrom(user, params)) + matching(page.q, ["cr.title", "d.title", "u.name", "s.name"], params);
  const [rows, [{ n }], decides] = await Promise.all([
    page.limit > 0
      ? q<{ id: number; title: string; content: string; created_at: string; kind: string; by: string; space_id: number; to_space: number | null; icon: string; space: string; live_title: string; live: string }>(
          `SELECT cr.id, cr.title, cr.content, cr.created_at, cr.kind, u.name AS by, d.space_id, cr.space_id AS to_space, s.icon, s.name AS space, d.title AS live_title, d.content AS live
           ${from} ORDER BY cr.created_at DESC, cr.id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
          [...params, page.limit, page.offset ?? 0]
        )
      : [],
    q<{ n: number }>(`SELECT COUNT(*)::int AS n ${from}`, params),
    holdingScopeFor(user, "change_request.decide", "approver"),
  ]);
  return {
    total: n,
    rows: rows.map((r) => {
      const text = changedPlaces(r.live, r.content);
      const places = (text ?? 0) + (r.title !== r.live_title ? 1 : 0);
      return {
        key: `changes-${r.id}`,
        kind: "changes",
        id: r.id,
        title: r.title,
        by: r.by,
        at: r.created_at,
        space: spaceLine(r.icon, r.space),
        what: text === null ? "A long change" : places > 0 ? placesLabel(places) : r.kind === "publish" ? "To publish" : "Details only",
        can: scopeAllows(decides, r.space_id) && (r.to_space === null || scopeAllows(decides, r.to_space)),
      } satisfies ReviewRow;
    }),
  };
}

async function suggestions(user: SessionUser, page: Page): Promise<ReviewPart> {
  const params: unknown[] = [];
  const from = (await suggestionsFrom(user, params)) + matching(page.q, ["d.title", "sg.proposed_title", "sg.body", "u.name", "s.name"], params);
  const [rows, [{ n }]] = await Promise.all([
    page.limit > 0
      ? q<{ id: number; proposed_title: string; created_at: string; by: string; title: string | null; icon: string | null; space: string | null }>(
          `SELECT sg.id, sg.proposed_title, sg.created_at, u.name AS by, d.title, s.icon, s.name AS space
           ${from} ORDER BY sg.created_at DESC, sg.id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
          [...params, page.limit, page.offset ?? 0]
        )
      : [],
    q<{ n: number }>(`SELECT COUNT(*)::int AS n ${from}`, params),
  ]);
  return {
    total: n,
    rows: rows.map((r) => ({
      key: `suggestions-${r.id}`,
      kind: "suggestions",
      id: r.id,
      title: r.title || r.proposed_title || "A new document",
      by: r.by,
      at: r.created_at,
      space: spaceLine(r.icon, r.space),
      what: "Suggestion",
      can: true,
    })),
  };
}

/** Whether this person may say a document of this space is still correct, and edit it. Asked once a space. */
function keeper(user: SessionUser) {
  const asked = new Map<number, Promise<{ review: boolean; edit: boolean }>>();
  return (spaceId: number) => {
    let a = asked.get(spaceId);
    if (!a) {
      a = Promise.all([canEditSpace(user, spaceId), userHolds(user, "document.review_manage", { spaceId, legacyMin: "editor" })]).then(([edit, manage]) => ({ edit, review: edit && manage }));
      asked.set(spaceId, a);
    }
    return a;
  };
}

async function due(user: SessionUser, page: Page): Promise<ReviewPart> {
  const { rows, total } = await reviewsDue(user, page);
  const may = keeper(user);
  return {
    total,
    rows: await Promise.all(
      rows.map(async (d) => ({
        key: `due-${d.id}` as const,
        kind: "due" as const,
        id: d.id,
        title: d.title,
        by: d.last_reviewed_by ?? "",
        at: d.review_due_at!,
        space: spaceLine(d.space_icon, d.space_name),
        what: "",
        can: (await may(d.space_id)).review,
      }))
    ),
  };
}

/** The whole queue, or a page of one kind of it (`show`). The other kinds then come as their totals alone. */
export async function reviewQueue(user: SessionUser, { show, ...page }: Page & { show?: ReviewKind }): Promise<ReviewQueue> {
  const of = (kind: ReviewKind): Page => (!show || show === kind ? page : { q: page.q, limit: 0 });
  const [c, s, d] = await Promise.all([changes(user, of("changes")), suggestions(user, of("suggestions")), due(user, of("due"))]);
  return { changes: c, suggestions: s, due: d };
}

/** The documents due alone, for /due-for-review. */
export async function dueQueue(user: SessionUser, page: Page): Promise<ReviewQueue> {
  const none: ReviewPart = { rows: [], total: 0 };
  return { changes: none, suggestions: none, due: await due(user, page) };
}

/**
 * How much of other people's work waits for this person: changes and
 * suggestions, never what they may not review. Documents due are the
 * library's own calendar, nobody waits for them, so they are not in it.
 * With a limit, the newest few of each too.
 */
export async function reviewWaiting(user: SessionUser, limit = 0): Promise<Pick<ReviewQueue, "changes" | "suggestions">> {
  const [c, s] = await Promise.all([changes(user, { limit }), suggestions(user, { limit })]);
  return { changes: c, suggestions: s };
}

// --- One thing, with everything a decision needs -----------------------------

const words = (v: string) => v.trim() || "None";

async function changeDetail(user: SessionUser, id: number): Promise<ChangeDetail | string | null> {
  const [cr] = await q<
    SeenRow & {
      id: number;
      status: string;
      target_status: string;
      kind: string;
      document_id: number;
      note: string;
      ack_policy: ChangeDetail["ack_policy"];
      ack_reason: string;
      created_by: number;
      created_at: string;
      author_name: string;
      reviewer: string | null;
    }
  >(
    `SELECT cr.*, u.name AS author_name, r.name AS reviewer FROM change_requests cr JOIN users u ON u.id = cr.created_by LEFT JOIN users r ON r.id = cr.reviewed_by WHERE cr.id = $1`,
    [id]
  );
  if (!cr) return null;
  const [live] = await q<SeenRow & { status: string; space_id: number; ack_required: number }>(`SELECT ${LIVE_COLUMNS}, ack_required FROM documents WHERE id = $1 AND deleted_at IS NULL`, [cr.document_id]);
  if (!live || !scopeAllows(await holdingScopeFor(user, "change_request.read", "approver"), live.space_id)) return null;
  if (cr.status !== "pending") return `${cr.reviewer || "Someone"} ${cr.status === "approved" ? "approved this" : "sent this back"} already.`;

  const target = cr.space_id !== null && cr.space_id !== live.space_id ? cr.space_id : null;
  const [spaces, decides, ackOn, edits] = await Promise.all([
    q<{ id: number; name: string; icon: string; visibility: string }>("SELECT id, name, icon, visibility FROM spaces WHERE id = ANY($1::int[])", [[live.space_id, target ?? live.space_id]]),
    holdingScopeFor(user, "change_request.decide", "approver"),
    featureEnabled("policy_ack"),
    q<{ author: string; created_at: string }>("SELECT author, created_at FROM doc_versions WHERE document_id = $1 AND created_at > $2 ORDER BY id DESC LIMIT 1", [cr.document_id, cr.created_at]),
  ]);
  const space = spaces.find((s) => s.id === live.space_id);
  const to = target === null ? undefined : spaces.find((s) => s.id === target);
  const toVisible = target === null || (to !== undefined && scopeAllows(await spaceScopeFor(user), target));
  const can = scopeAllows(decides, live.space_id) && (target === null || (toVisible && scopeAllows(decides, target)));

  let ack: ChangeDetail["ack"] = null;
  if (ackOn && live.ack_required === 1) {
    const s = await ackSummary(cr.document_id, { baseline: true }).catch(() => null);
    if (s) {
      ack = {
        current: s.current,
        eligible: s.eligible,
        rev: s.baseline?.rev ?? s.rev,
        baseline: s.baseline ? { title: s.baseline.title, content: s.baseline.content } : null,
      };
    }
  }
  const meta: MetaChange[] = [];
  if (cr.summary !== live.summary) meta.push({ label: "Summary", from: words(live.summary), to: words(cr.summary) });
  const tags = (raw: string) => raw.split(",").map((t) => t.trim()).filter(Boolean).join(", ");
  if (tags(cr.tags) !== tags(live.tags)) meta.push({ label: "Tags", from: words(tags(live.tags)), to: words(tags(cr.tags)) });
  if (cr.type !== live.type) meta.push({ label: "Type", from: DOC_TYPE_LABEL[live.type as DocType] ?? live.type, to: DOC_TYPE_LABEL[cr.type as DocType] ?? cr.type });

  return {
    kind: "changes",
    id: cr.id,
    document_id: cr.document_id,
    document_title: live.title,
    title: cr.title,
    content: cr.content,
    author_name: cr.author_name,
    own: cr.created_by === user.id,
    created_at: cr.created_at,
    note: cr.note,
    publish: cr.kind === "publish",
    target_status: cr.target_status,
    ack_policy: cr.ack_policy,
    ack_reason: cr.ack_reason,
    space: spaceLine(space?.icon ?? "", space?.name ?? ""),
    // A space this person can't open is not named to them; they can't decide it either.
    moves_to: target === null ? null : toVisible ? to!.name : "another space",
    goes_public: cr.target_status === "published" && toVisible && (to ?? space)?.visibility === "public",
    live: { title: live.title, content: live.content, status: live.status },
    meta,
    edited_since: edits[0] ? { by: edits[0].author, at: edits[0].created_at } : null,
    ack,
    keep_reason_required: ackOn ? (await getComplianceSettings()).ack_defaults.keep_reason_required : true,
    can,
    why_not: can ? "" : target !== null && scopeAllows(decides, live.space_id) ? "It also moves the document to a space you don't review, so someone who reviews both has to decide." : "You can read this queue, but not decide in this space.",
    seen: reviewSeen(cr, live),
  };
}

async function suggestionDetail(user: SessionUser, id: number): Promise<SuggestionDetail | string | null> {
  const [sg] = await q<{ id: number; body: string; proposed_title: string; status: string; document_id: number | null; created_by: number; created_at: string; author_name: string; active: boolean; reviewer: string | null }>(
    `SELECT sg.*, u.name AS author_name, u.status = 'active' AS active, r.name AS reviewer FROM suggestions sg JOIN users u ON u.id = sg.created_by LEFT JOIN users r ON r.id = sg.resolved_by WHERE sg.id = $1`,
    [id]
  );
  if (!sg) return null;
  const doc = sg.document_id === null ? null : await getDocument(sg.document_id);
  if (sg.document_id === null) {
    if (!(await userHolds(user, "suggestion.review", decide))) return null;
  } else {
    if (!doc || !scopeAllows(await holdingScopeFor(user, "suggestion.review", "approver"), doc.space_id)) return null;
    if (doc.status === "draft" && !(await canSeeDrafts(user, doc.space_id))) return null;
  }
  if (sg.status !== "open") return `${sg.reviewer || "Someone"} answered this already.`;
  return {
    kind: "suggestions",
    id: sg.id,
    body: sg.body,
    proposed_title: sg.proposed_title,
    author_name: sg.author_name,
    own: sg.created_by === user.id,
    tells: sg.active && sg.created_by !== user.id,
    created_at: sg.created_at,
    document: doc ? { id: doc.id, title: doc.title, space: spaceLine(doc.space_icon, doc.space_name), can_edit: await canEditSpace(user, doc.space_id) } : null,
  };
}

async function dueDetail(user: SessionUser, id: number): Promise<DueDetail | string | null> {
  const doc = await getDocument(id);
  if (!doc || doc.branch_of !== null || doc.status !== "published") return null;
  if (!scopeAllows(await spaceScopeFor(user), doc.space_id) || !(await canSeeDrafts(user, doc.space_id))) return null;
  if (!doc.review_due_at || !doc.review_interval_days || new Date(doc.review_due_at).getTime() > Date.now()) return "This document isn't due any more: someone checked or edited it.";
  const may = await keeper(user)(doc.space_id);
  return {
    kind: "due",
    id: doc.id,
    title: doc.title,
    content: doc.content,
    space: spaceLine(doc.space_icon, doc.space_name),
    due_at: doc.review_due_at,
    interval_days: doc.review_interval_days,
    last_reviewed_at: doc.last_reviewed_at ?? null,
    last_reviewed_by: doc.last_reviewed_by ?? "",
    updated_at: doc.updated_at,
    can: may.review,
    can_edit: may.edit,
  };
}

/** One thing in this person's queue; a sentence when it was dealt with meanwhile; null when it isn't theirs to see. */
export function reviewDetail(user: SessionUser, kind: ReviewKind, id: number): Promise<ReviewDetail | string | null> {
  return kind === "changes" ? changeDetail(user, id) : kind === "suggestions" ? suggestionDetail(user, id) : dueDetail(user, id);
}
