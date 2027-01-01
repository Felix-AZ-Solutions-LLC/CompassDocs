// What the public site shows of one document, and where a link to another one
// goes from a page anybody can read (1.39.0): the public document page and a
// share link. Server-only.

import "server-only";
import { headers } from "next/headers";
import { docFacts, type DocFactsData } from "./doc-facts";
import { getDocumentBySpaceAndSlug, getSpaceBySlug, pool } from "./db";
import { helpCentreOwnHosts, linkedDocIds } from "./helpdesk/help-centre";
import type { UrlRewrite } from "./md-url-rewrite";
import { getPublicSiteConfig } from "./public-site";
import type { Document, DocumentWithSpace, Space } from "./types";

/** The one rule for a live (not trashed) document: published, in a public space. The site's own switch is asked apart. */
export function isPublicDocument(doc: Pick<DocumentWithSpace, "status" | "space_visibility">): boolean {
  return doc.space_visibility === "public" && doc.status === "published";
}

export const publicDocHref = (spaceSlug: string, slug: string) => `/public/${spaceSlug}/${slug}`;

/** The document at /public/{space}/{doc}; null for anything else, which the page answers with the same "isn't here". */
export async function publicDocument(spaceSlug: string, slug: string): Promise<{ space: Space; doc: DocumentWithSpace } | null> {
  const space = await getSpaceBySlug(spaceSlug);
  const doc = space && (await getDocumentBySpaceAndSlug(space.id, slug));
  return space && doc && isPublicDocument(doc) ? { space, doc } : null;
}

/** A policy's or a procedure's facts box for somebody who isn't signed in: nobody is named. */
export async function publicFacts(doc: Document, settings: Parameters<typeof docFacts>[1]): Promise<Omit<DocFactsData, "owner"> | null> {
  const facts = await docFacts(doc, settings);
  return facts && { appliesTo: facts.appliesTo, lastReviewed: facts.lastReviewed, points: facts.points };
}

/** The public addresses of those of these documents that have one now; none while the public site is off. */
async function publicHrefs(ids: number[]): Promise<Map<number, string>> {
  if (!ids.length || !(await getPublicSiteConfig()).enabled) return new Map();
  const { rows } = await pool().query<{ id: number; slug: string; status: DocumentWithSpace["status"]; space_slug: string; space_visibility: DocumentWithSpace["space_visibility"] }>(
    `SELECT d.id, d.slug, d.status, s.slug AS space_slug, s.visibility AS space_visibility
       FROM documents d JOIN spaces s ON s.id = d.space_id WHERE d.id = ANY($1::int[]) AND d.deleted_at IS NULL`,
    [ids]
  );
  return new Map(rows.filter(isPublicDocument).map((d) => [d.id, publicDocHref(d.space_slug, d.slug)]));
}

/** The pages of this workspace a visitor without an account may open. */
const OPEN_TO_ALL = /^\/(?:public|share|upload|support|api\/attachments)(?:\/|$)/;
/** A stand-in to resolve a relative address against; never a real host. */
const HERE = "http://here.invalid/";

/**
 * Pure: one address in a text anybody can read (MarkdownView `rewriteUrl`).
 * A link to a document goes to its public address when it has one. Any other
 * link into the app is dropped, and its words stay as plain text: it would
 * lead to the sign-in page, and its number says that the document exists.
 * Addresses on other sites, mail and phone links, and #parts stay.
 */
export function publicUrl(raw: string, attribute: string, ctx: { hrefs: ReadonlyMap<number, string>; ownHosts: ReadonlySet<string> }): string | null {
  const url = raw.trim();
  if (url.startsWith("#")) return url;
  let u: URL;
  try {
    u = new URL(url, HERE);
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return raw;
  if (u.origin !== new URL(HERE).origin && !ctx.ownHosts.has(u.host) && !ctx.ownHosts.has(u.hostname)) return raw;
  const doc = /^\/doc\/(\d{1,10})\/?$/.exec(u.pathname);
  if (doc) {
    const href = ctx.hrefs.get(Number(doc[1]));
    return href ? `${href}${u.hash}` : null;
  }
  // A picture's own address, or a video's, is the file's to answer for.
  return attribute !== "href" || OPEN_TO_ALL.test(u.pathname) ? raw : null;
}

/** publicUrl for this text, with what is public at this moment. */
export async function publicLinks(content: string): Promise<UrlRewrite> {
  const h = await headers();
  const [hrefs, ownHosts] = await Promise.all([
    publicHrefs(linkedDocIds(content)),
    helpCentreOwnHosts(`${h.get("x-forwarded-host") ?? ""},${h.get("host") ?? ""}`),
  ]);
  return (url, at) => publicUrl(url, at.attribute, { hrefs, ownHosts });
}
