import JSZip from "jszip";
import matter from "gray-matter";
import {
  exportDocuments,
  listSpaces,
  getSpaceBySlug,
  createSpace,
  getDocument,
  documentIdsBySpaceAndSlug,
  createDocument,
  updateDocument,
  slugify,
} from "./db";
import type { DocType, DocStatus } from "./types";
import { EVERY_SPACE_UNFILTERED } from "./space-scope";
import { auditAckDecision, type AuditActor } from "./audit";
import { CONTENT_ZIP_LIMITS, isZipDebris, leftOutLine, loadZipCapped } from "./zip-limits";

// Content-level import/export: the knowledge base as a zip of Markdown files
// with YAML front-matter, plus a manifest.json describing the spaces. This is a
// portable, human-readable backup of document *content* (not a full DB dump —
// that's a separate feature).

/** A front-matter language that is not YAML: never parsed, whatever the engine. */
function refuseEngine(): never {
  throw new Error("front matter must be YAML");
}

// gray-matter picks the parser from the word after the opening `---`, and
// its default `javascript` engine (aliases `js`, and `coffee`/`cson` where
// registered) passes the block to eval(). Front matter here is YAML and
// nothing else: every other engine name is replaced by one that throws, and
// the YAML engine stays the library's default, js-yaml's safeLoad (the safe
// schema: no tags that construct functions or regular expressions). Passing
// options also keeps the text out of gray-matter's module-level cache.
const FRONT_MATTER_OPTIONS = {
  language: "yaml",
  engines: {
    json: refuseEngine,
    javascript: refuseEngine,
    js: refuseEngine,
    coffee: refuseEngine,
    coffeescript: refuseEngine,
    cson: refuseEngine,
    toml: refuseEngine,
  },
};

/**
 * Parse a Markdown file's front matter as YAML only. A file whose opening
 * line names any other language (`---js`, `---javascript`, `---coffee`,
 * `---json`, ...) throws before a parser sees it: nothing in the block is
 * evaluated, and the importer lists the file as skipped with this message.
 */
export function parseFrontMatter(text: string): { data: Record<string, unknown>; content: string } {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  if (src.startsWith("---") && src[3] !== "-") {
    const nl = src.indexOf("\n");
    const language = src.slice(3, nl === -1 ? src.length : nl).trim();
    if (language && !/^ya?ml$/i.test(language)) {
      throw new Error(`front matter must be YAML ("---${language.slice(0, 20)}" is not imported)`);
    }
  }
  const parsed = matter(src, FRONT_MATTER_OPTIONS);
  const data = parsed.data;
  return {
    data: data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : {},
    content: parsed.content ?? "",
  };
}

const TYPES: DocType[] = ["sop", "technical", "policy", "knowledge"];
const STATUSES: DocStatus[] = ["draft", "published"];

/**
 * A front-matter value as the text it is: a scalar, or nothing. A list or a
 * map is no title or name, and flattening one that YAML aliases built
 * (`a1: &a1 [*a0, *a0]`, thirty times over) would make a string of
 * gigabytes out of a few lines.
 */
function scalarText(v: unknown): string {
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean" || typeof v === "bigint" || v instanceof Date) return String(v);
  return "";
}

function normalizeTags(input: unknown): string[] {
  if (Array.isArray(input)) return input.slice(0, 200).map((t) => scalarText(t).trim()).filter(Boolean);
  if (typeof input === "string")
    return input
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
  return [];
}

/** Build a zip of the whole knowledge base. Returns a Node Buffer. */
export async function buildExportZip(): Promise<Buffer> {
  const [docs, spaces] = await Promise.all([exportDocuments(), listSpaces(EVERY_SPACE_UNFILTERED)]);
  const zip = new JSZip();
  const usedPaths = new Set<string>();
  const index: { path: string; title: string; space: string; status: string }[] = [];

  for (const d of docs) {
    let path = `documents/${d.space_slug}/${d.slug || "untitled"}.md`;
    if (usedPaths.has(path)) path = `documents/${d.space_slug}/${d.slug || "untitled"}-${d.id}.md`;
    usedPaths.add(path);

    // The body goes in as an object: given a string, gray-matter would parse
    // the document's own text for front matter first (a document that opens
    // with `---js` would be evaluated, and one that opens with a rule would
    // lose its first lines into the metadata).
    const body = matter.stringify({ content: d.content || "" }, {
      title: d.title,
      type: d.type,
      status: d.status,
      space: d.space_slug,
      space_name: d.space_name,
      tags: d.tags,
      summary: d.summary,
      ...(d.cover ? { cover: true } : {}),
      author: d.author,
      created_at: d.created_at,
      updated_at: d.updated_at,
    });
    zip.file(path, body);
    index.push({ path, title: d.title, space: d.space_slug, status: d.status });
  }

  const manifest = {
    app: "CompassDocs",
    format: 1,
    exported_at: new Date().toISOString(),
    spaces: spaces.map((s) => ({
      slug: s.slug,
      name: s.name,
      description: s.description,
      icon: s.icon,
      color: s.color,
      front_style: s.front_style,
    })),
    documents: index,
  };
  zip.file("manifest.json", JSON.stringify(manifest, null, 2));

  return zip.generateAsync({ type: "nodebuffer" });
}

export interface ImportResult {
  created: number;
  updated: number;
  spacesCreated: number;
  skipped: number;
  errors: string[];
  /**
   * Published documents that require read confirmation and were left
   * unchanged because overwriting them was not allowed (H2, 1.11.0). Each is
   * also counted in `skipped` and named in `errors` with the reason.
   */
  policies_skipped: number;
  /** Policies the import overwrote with a changed text, whose readers will be asked to re-confirm (H2, 1.11.0). */
  reconfirm_requested: number;
}

/** Who ran the import: the ledger's actor on every decision it takes (H2). */
export interface Importer {
  id: number | null;
  name: string;
}

export interface ImportOptions {
  /**
   * Overwrite documents that require read confirmation (the admin checkbox
   * "Also overwrite documents that require read confirmation"; off by
   * default): a published policy, and a paused one (unpublished with the
   * requirement on, G2) that the zip would publish again. An import cannot
   * ask whether a change is editorial, so every such document is skipped
   * unless the importer said so; when allowed, the document's edit default
   * decides (ackPolicy 'auto', source 'import') and readers are told as
   * after any other text change. A zip that keeps a paused policy a draft
   * still updates the draft: the decision waits for the publish, as it does
   * for every draft edit.
   */
  overwritePolicies?: boolean;
  /** The request's origin, carried on the notice a reset queues (absolute links without custom_domain). */
  origin?: string;
  /**
   * Who ran the import and from where, for the audit echo of every decision
   * an overwrite takes (ack.confirmations_kept / ack.confirmations_reset,
   * C1), as every other write path records it. Absent from a caller with
   * no request (the ledger row still names the importer).
   */
  audit?: { actor: AuditActor; ip: string | null };
}

/** The reason an untouched policy is listed under, so the admin knows which box to tick. */
export const IMPORT_POLICY_SKIPPED =
  'requires read confirmation and was left unchanged. Tick "Also overwrite documents that require read confirmation" to replace it.';

/**
 * Import documents from an export zip (or any zip of front-matter Markdown).
 * Documents are matched to existing ones by (space, title-slug) and updated in
 * place, or created. Missing spaces are created (using manifest metadata when
 * present). Returns a summary.
 */
export async function importFromZip(
  buffer: Buffer,
  importer: Importer,
  opts: ImportOptions = {}
): Promise<ImportResult> {
  // Too many entries, or more inflated bytes than an import reads, is refused here (lib/zip-limits).
  const zip = await loadZipCapped(buffer, CONTENT_ZIP_LIMITS);
  const res: ImportResult = {
    created: 0,
    updated: 0,
    spacesCreated: 0,
    skipped: 0,
    errors: [],
    policies_skipped: 0,
    reconfirm_requested: 0,
  };

  // Optional manifest → nice space names/icons/colours.
  const manifestSpaces: Record<string, any> = {};
  const mf = zip.file("manifest.json");
  if (mf) {
    try {
      const m = JSON.parse(await mf.async("string"));
      for (const s of m?.spaces ?? []) if (s?.slug) manifestSpaces[s.slug] = s;
    } catch {
      // Ignore a malformed manifest; front-matter still carries what we need.
    }
  }

  const spaceCache = new Map<string, number>();
  async function resolveSpace(rawSlug: string, nameHint?: string): Promise<number> {
    const slug = slugify(rawSlug) || "imported";
    const cached = spaceCache.get(slug);
    if (cached) return cached;
    let sp = await getSpaceBySlug(slug);
    if (!sp) {
      const meta = manifestSpaces[slug] || manifestSpaces[rawSlug] || {};
      sp = await createSpace({
        slug,
        name: meta.name || nameHint || rawSlug || slug,
        description: meta.description,
        icon: meta.icon,
        color: meta.color,
        front_style: meta.front_style,
      });
      res.spacesCreated++;
    }
    spaceCache.set(slug, sp.id);
    return sp.id;
  }

  const files = Object.values(zip.files).filter((f) => !f.dir && !isZipDebris(f.name));
  const mdFiles = files.filter((f) => f.name.toLowerCase().endsWith(".md"));
  // Only Markdown is brought in; what else is in the zip is said, not passed over.
  const others = files.filter((f) => !mdFiles.includes(f) && f.name !== "manifest.json").map((f) => f.name);
  /** The documents this zip has written: a second file with the same title is another document, not a newer text of the first. */
  const written = new Set<number>();

  for (const f of mdFiles) {
    try {
      const parsed = parseFrontMatter(await f.async("string"));
      const data: any = parsed.data;
      const title = scalarText(data.title).trim();
      if (!title) {
        res.skipped++;
        res.errors.push(`${f.name}: missing title`);
        continue;
      }

      // Space: front-matter `space`, else the folder under documents/.
      let spaceSlug = scalarText(data.space).trim();
      if (!spaceSlug) {
        const m = f.name.match(/documents\/([^/]+)\//);
        spaceSlug = m ? m[1] : "imported";
      }
      const spaceId = await resolveSpace(spaceSlug, scalarText(data.space_name) || undefined);

      const type: DocType = TYPES.includes(data.type) ? data.type : "knowledge";
      const status: DocStatus = STATUSES.includes(data.status) ? data.status : "draft";
      const tags = normalizeTags(data.tags);
      const content = parsed.content ?? "";
      const summary = scalarText(data.summary).trim();
      // Only a file that says so: an older export has nothing to say about it.
      const cover = typeof data.cover === "boolean" ? data.cover : undefined;
      const author = scalarText(data.author).trim() || importer.name;

      // Match how createDocument slugs, so re-importing updates in place.
      const docSlug = slugify(title) || "untitled";
      const match = (await documentIdsBySpaceAndSlug(spaceId, docSlug)).find((id) => !written.has(id));
      const existing = match ? await getDocument(match) : undefined;
      if (existing) written.add(existing.id);

      if (existing) {
        // A policy is never overwritten by accident: nobody is there to say
        // whether the zip's text is an editorial fix, and a reset tells
        // everyone who confirmed it (H2, 1.11.0). The guard covers the
        // policy that is live now and the paused one the zip would publish
        // again (the publish of a drifted draft is decided everywhere, G2);
        // a zip that keeps a paused policy a draft edits the draft as any
        // draft edit does, and the decision waits for the publish.
        if (
          existing.ack_required === 1 &&
          (existing.status === "published" || status === "published") &&
          !opts.overwritePolicies
        ) {
          res.skipped++;
          res.policies_skipped++;
          res.errors.push(`${f.name}: "${existing.title}" ${IMPORT_POLICY_SKIPPED}`);
          continue;
        }
        const updated = await updateDocument(existing.id, {
          title,
          type,
          status,
          content,
          summary,
          tags,
          cover,
          author,
          versionNote: "Imported",
          // 'auto': the document's edit default decides, as for every writer
          // that cannot ask; the ledger row names the importer and the source.
          ackPolicy: "auto",
          ackSource: "import",
          ackActor: importer,
          ackOrigin: opts.origin ?? "",
        });
        if (updated?.ack_outcome?.reset) res.reconfirm_requested++;
        // The decision an overwrite took on a confirmed, published policy is
        // echoed to the audit log like a PUT's (C1), with the importer and
        // their address when the caller had a request.
        await auditAckDecision(existing, updated, opts.audit ?? {});
        res.updated++;
      } else {
        const made = await createDocument({
          space_id: spaceId,
          title,
          type,
          status,
          content,
          summary,
          tags,
          cover,
          author,
        });
        written.add(made.id);
        res.created++;
      }
    } catch (e: any) {
      res.skipped++;
      res.errors.push(`${f.name}: ${e?.message || "parse error"}`);
    }
  }

  const left = leftOutLine(others);
  if (left) {
    res.skipped += others.length;
    res.errors.push(left);
  }
  return res;
}
