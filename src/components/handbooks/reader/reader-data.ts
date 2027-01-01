// What the handbook reader shows (1.18.0), worked out on the server for the
// two reader routes (/handbooks/{id} and /handbooks/{id}/{docId}). The
// handbook and the policy come from lib/handbooks (which decides who may
// read them); this module adds the reader's own standing and the policy
// page's facts, reading the same rows and helpers the document page reads,
// so the reader and /doc/{id} can never disagree about a confirmation.
//
// "Handbook access opens its policies": the policy's content is rendered
// here, from the document getHandbookPolicy returned, so /doc/{id} keeps
// its own space check unchanged. Links that lead out of the handbook (the
// compare view, a related document outside it) are offered only to a
// reader who may open them. Server-only.

import "server-only";
import { cache } from "react";
import { canManage, getHandbook, getHandbookPolicy, handbookSignatureRequired, mayConfirmPolicy } from "@/lib/handbooks";
import type { Handbook, HandbookItem, HandbookPolicy } from "@/lib/handbooks";
import { continueAt, handbookPlace } from "@/lib/handbook-place";
import { requireUser } from "@/lib/auth";
import type { SessionUser } from "@/lib/types";
import type { AppSettings } from "@/lib/settings";
import type { AckSeed } from "@/components/AckState";
import type { Byline } from "@/components/doc/DocTitle";
import { ackView, confirmationAsked, type AckView } from "@/lib/ack-view";
import { pdfsOnPage } from "@/lib/attached-pdf";
import { resolveAuthorPerson } from "@/lib/directory";
import { readMinutes } from "@/lib/helpdesk/help-front-shared";
import type { ContentsSection } from "./HandbookContents";
import {
  listAttachments,
  listMyPolicies,
  listVersions,
} from "@/lib/db";
import type { MyPolicyState } from "@/lib/db";
import { EVERY_SPACE_UNFILTERED, scopeAllows, spaceScopeFor } from "@/lib/access";
import { featureEnabled } from "@/lib/ee";
import { relationsFor } from "@/lib/relations";
import { findScopeFor } from "@/lib/handbook-visibility";
import { formatDate, formatDue } from "@/lib/format";
import { handbookItemsLabel, handbookKind, handbookPositionLabel, handbookTypeCounts, itemKind } from "@/lib/handbook-shared";
import type { HandbookNounKind, HandbookTypeCounts } from "@/lib/handbook-shared";

export const handbookHref = (id: number) => `/handbooks/${id}`;
export const policyHref = (id: number, docId: number) => `/handbooks/${id}/${docId}`;

/**
 * The handbook as the signed-in person may read it, once per request
 * (generateMetadata and the page share the answer, as lib/page-data does
 * for documents); undefined when it is missing or not theirs to read.
 * Readers get published items only; editors of a draft see it too.
 */
export const readerHandbook = cache(async (id: number): Promise<Handbook | undefined> => {
  if (!Number.isInteger(id) || id <= 0) return undefined;
  const user = await requireUser();
  return getHandbook(user, id);
});

/** A policy through its handbook, once per request; undefined when the handbook doesn't grant it. */
export const readerPolicy = cache(async (id: number, docId: number): Promise<HandbookPolicy | undefined> => {
  if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(docId) || docId <= 0) return undefined;
  const user = await requireUser();
  return getHandbookPolicy(user, id, docId);
});

/** May the signed-in person edit this handbook (the Edit button). */
export const readerCanEdit = cache(async (id: number): Promise<boolean> => canManage(await requireUser(), id));

export interface ReaderBase {
  handbook: Handbook;
  items: HandbookItem[];
  /** Read confirmation is licensed (policy_ack). */
  ackLicensed: boolean;
  /** The reader's open assignments among this handbook's policies, by document. */
  states: Map<number, MyPolicyState>;
  contents: ContentsSection[];
  progress: { confirmed: number; total: number } | null;
  /** "8 policies in 3 sections · updated Nov 2, 2026 · owned by People Ops" ("3 policies and 2 SOPs in …" for a mix). */
  subtitle: string;
  /** The same, in its parts: the quiet line under the handbook's title. */
  about: string[];
  /** What the reader's view holds, by kind (1.18.2): the counts and "Policy k of N" name it. */
  mix: HandbookTypeCounts;
  /** "Confirm handbook" is offered: licensed and the handbook asks for it. */
  confirmWhole: boolean;
}

/** "1 policy" / "8 policies". */
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export async function loadReaderBase(user: SessionUser, handbook: Handbook, fmt: AppSettings): Promise<ReaderBase> {
  const items = handbook.sections.flatMap((s) => s.items);
  const ackLicensed = await featureEnabled("policy_ack");
  // The reader's own assignments, every space: a handbook can open a policy
  // whose space the reader cannot browse, and these rows are the reader's
  // own (nothing about anyone else). Narrowed to this handbook's documents.
  const ids = new Set(items.map((i) => i.doc_id));
  const states = new Map<number, MyPolicyState>();
  if (ackLicensed && ids.size > 0) {
    for (const row of await listMyPolicies(user.id, EVERY_SPACE_UNFILTERED)) {
      if (ids.has(row.id)) states.set(row.id, row.state);
    }
  }
  const contents: ContentsSection[] = handbook.sections
    .filter((s) => s.items.length > 0)
    .map((s) => ({
      id: s.id,
      number: s.number,
      title: s.title,
      items: s.items.map((i) => ({
        docId: i.doc_id,
        number: i.number,
        title: i.title,
        href: policyHref(handbook.id, i.doc_id),
        type: i.type,
        confirmed: states.get(i.doc_id) === "confirmed",
      })),
    }));
  const asked = [...states.values()];
  const progress =
    ackLicensed && asked.length > 0
      ? { confirmed: asked.filter((s) => s === "confirmed").length, total: asked.length }
      : null;
  const sectionCount = contents.length;
  const mix = handbookTypeCounts(items);
  const owner = handbook.space_id === null ? "for the whole workspace" : `owned by ${handbook.owner_label}`;
  const about = [
    `${handbookItemsLabel(mix)} in ${count(sectionCount, "section", "sections")}`,
    `updated ${formatDate(handbook.updated_at, fmt)}`,
    owner,
  ];
  return {
    handbook,
    items,
    ackLicensed,
    states,
    contents,
    progress,
    subtitle: about.join(" · "),
    about,
    mix,
    confirmWhole: ackLicensed && handbook.confirm_whole,
  };
}

/**
 * Where "Continue" takes this reader (1.29.9, lib/handbook-place): the place
 * they stopped, whether or not anything here asks for a confirmation; null at
 * the beginning. Their place in a document this handbook no longer shows them
 * is dropped.
 */
export async function readerResume(user: SessionUser, base: ReaderBase): Promise<{ docId: number; heading: string; href: string; title: string } | null> {
  const at = continueAt(base.items, base.states, await handbookPlace(user.id, base.handbook.id));
  const item = at && base.items.find((i) => i.doc_id === at.doc_id);
  if (!at || !item) return null;
  return {
    docId: item.doc_id,
    heading: at.heading,
    href: `${policyHref(base.handbook.id, item.doc_id)}${at.heading ? `#${encodeURIComponent(at.heading)}` : ""}`,
    title: item.title,
  };
}

/** A document of this handbook, at its page in the reader. */
export interface ReaderLink {
  id: number;
  title: string;
  href: string;
}

export interface PolicyView {
  docId: number;
  title: string;
  type: HandbookItem["type"];
  content: string;
  /** The attached PDFs the page shows, as the document's own page does. */
  pdfs: Awaited<ReturnType<typeof listAttachments>>;
  /** "Policy 2 of 5"; "SOP 2 of 5" in a handbook of SOPs, "Document 2 of 5" in a mixed one. */
  position: string;
  /** This document's own noun (policy, SOP, else document): "This SOP doesn't ask you to confirm it." */
  noun: HandbookNounKind;
  /** What the handbook holds (handbookKind of the reader's mix): "Next policy / SOP / document". */
  handbookNoun: HandbookNounKind;
  handbookOnly: boolean;
  /** The handbook it is read in, and the one a confirmation is made in (POST /ack's handbook_id). */
  handbookId: number;
  handbookTitle: string;
  /** The quiet line's: when and by whom it was updated, how long it takes, the day it was last reviewed. */
  updatedAt: string;
  by: Byline;
  minutes: number;
  lastReviewed: string | null;
  facts: { label: string; value: string }[];
  summaryPoints: string[];
  /** The document is shown with a cover: its summary, or "". */
  cover?: string;
  whatChanged: {
    rev: number | null;
    confirmedRev: number | null;
    notes: string[];
    updatedLabel: string | null;
    compareHref: string | null;
  } | null;
  /** Seeds AckProvider; null when there is nothing to confirm. */
  ackSeed: AckSeed | null;
  /** The confirmation card, the notice's deadline and the slim bar's (lib/ack-view); null and nothing when it doesn't ask them. */
  card: AckView["card"];
  dueBy: string | null;
  dueSticky: AckView["dueSticky"];
  /** Read confirmation is licensed but this policy does not ask this reader. */
  forInformation: boolean;
  /** They may open the document's own page, and its version history. */
  canOpenDocument: boolean;
  prev: ReaderLink | null;
  next: ReaderLink | null;
  /** On the last policy of a handbook confirmed as a whole: where that is done. */
  finish: string | null;
  related: { href: string; title: string }[];
}

export async function loadPolicyView(
  user: SessionUser,
  base: ReaderBase,
  policy: HandbookPolicy,
  fmt: AppSettings
): Promise<PolicyView> {
  const { document: doc, item, handbook } = policy;
  const [scope, versions, attachments] = await Promise.all([spaceScopeFor(user), listVersions(doc.id), listAttachments(doc.id)]);
  const canOpenDoc = scopeAllows(scope, doc.space_id);

  // Read confirmation, decided exactly as the document page decides it: a
  // published, required, live policy under the licence, for a reader the
  // policy asks (an open assignment) who may submit — document.ack_submit
  // on the space, or, for a reader who reaches the policy through this
  // handbook, held anywhere with the handbook standing in for the space
  // (lib/handbooks mayConfirmPolicy, the rule POST /ack applies).
  // The typed signature is asked exactly when POST /ack will demand it: the
  // policy's own, or this handbook's "Require a typed signature" (the card
  // sends handbook_id), or — for a reader who has the policy ONLY through
  // handbooks (no space access: documentReadVia 'handbook') — any published
  // handbook of theirs that holds it with the switch on
  // (handbookSignatureRequired), whichever handbook it is read in.
  const canSubmit = confirmationAsked(base.ackLicensed, doc) && (await mayConfirmPolicy(user, doc, handbook.id));
  const ack = canSubmit
    ? await ackView({
        user,
        doc,
        versions,
        canSubmit,
        signature: doc.ack_signature === 1 || handbook.require_signature || (!canOpenDoc && (await handbookSignatureRequired(user, doc.id))),
        fmt,
      })
    : null;
  const asked = Boolean(ack?.card);
  const seed = asked ? ack!.seed : null;

  // The version the reader confirmed, when it is older than the text on
  // screen: a lapsed confirmation (the text changed and everyone was
  // asked again) or one that still counts after a kept edit.
  const baseVersion = !seed
    ? null
    : seed.ackedAt !== null
      ? seed.ackedVersionId !== null && seed.versionId !== null && seed.ackedVersionId !== seed.versionId
        ? { id: seed.ackedVersionId, rev: seed.ackedRev }
        : null
      : seed.prior && seed.prior.versionId !== null
        ? { id: seed.prior.versionId, rev: seed.prior.rev }
        : null;
  const since = baseVersion ? versions.filter((v) => v.id > baseVersion.id) : [];
  const whatChanged =
    baseVersion && since.length > 0
      ? {
          rev: seed?.rev ?? null,
          confirmedRev: baseVersion.rev,
          notes: [...since].reverse().map((v) => v.note),
          updatedLabel: formatDate(since[0].created_at, fmt),
          compareHref: canOpenDoc ? `/doc/${doc.id}/history?from=${baseVersion.id}&to=current` : null,
        }
      : null;
  // The facts row: Owner, Approved by, Version and Effective are the
  // item's (lib/handbooks, one rule with the printed copy, so the two can
  // never disagree); the next review is the review schedule's.
  const facts: { label: string; value: string }[] = [
    { label: "Owner", value: item.owner_name },
    { label: "Approved by", value: item.approver_name },
    { label: "Version", value: item.version !== null ? String(item.version) : "" },
    { label: "Effective", value: item.effective_at ? formatDate(item.effective_at, fmt) : "" },
    { label: "Next review", value: doc.review_due_at ? formatDue(doc.review_due_at, fmt) : "" },
    { label: "Applies to", value: item.applies_to || "" },
  ];

  const author = versions[0]?.author || doc.author;
  const person = await resolveAuthorPerson(author);

  // Related documents (the document's own typed relations), published
  // only: one inside this handbook opens here, whatever its space; one
  // outside it is listed only when the reader may open its own page.
  const inHandbook = new Set(base.items.map((i) => i.doc_id));
  const [allRelated, visibleRelated] = await Promise.all([
    relationsFor(doc.id, EVERY_SPACE_UNFILTERED, false),
    // Outside the handbook, the reader's own listing rule (H6): a
    // handbook-only document they do not look after is not offered.
    relationsFor(doc.id, scope, false, await findScopeFor(user)),
  ]);
  const visible = new Set(visibleRelated.map((r) => r.id));
  const related: { href: string; title: string }[] = [];
  for (const r of allRelated) {
    if (r.id === doc.id || related.some((x) => x.title === r.title && x.href.endsWith(`/${r.id}`))) continue;
    if (inHandbook.has(r.id)) related.push({ href: policyHref(handbook.id, r.id), title: r.title });
    else if (visible.has(r.id)) related.push({ href: `/doc/${r.id}`, title: r.title });
  }

  const toLink = (i: HandbookItem | null): ReaderLink | null =>
    i ? { id: i.doc_id, title: i.title, href: policyHref(handbook.id, i.doc_id) } : null;

  return {
    docId: doc.id,
    title: doc.title,
    type: doc.type,
    content: doc.content,
    pdfs: pdfsOnPage(attachments, doc.content),
    position: base.items.length > 1 ? handbookPositionLabel(base.mix, item.number, base.items.length) : "",
    noun: itemKind(doc.type),
    handbookNoun: handbookKind(base.mix),
    handbookOnly: item.effective_find_mode === "handbook_only",
    handbookId: handbook.id,
    handbookTitle: handbook.title,
    updatedAt: doc.updated_at,
    by: { name: author, href: person ? `/directory/${person.id}` : null, about: person ? [person.title, person.department].filter(Boolean).join(" · ") : undefined },
    minutes: readMinutes(doc.content),
    lastReviewed: doc.last_reviewed_at ? formatDate(doc.last_reviewed_at, fmt) : null,
    facts,
    summaryPoints: item.summary_points ?? [],
    cover: doc.cover ? doc.summary.trim() : undefined,
    whatChanged,
    ackSeed: seed,
    card: ack?.card ?? null,
    dueBy: asked ? ack!.dueBy : null,
    dueSticky: asked ? ack!.dueSticky : null,
    forInformation: base.ackLicensed && !asked,
    canOpenDocument: canOpenDoc,
    prev: toLink(policy.prev),
    next: toLink(policy.next),
    finish: !policy.next && base.confirmWhole ? `${handbookHref(handbook.id)}/confirm` : null,
    related,
  };
}
