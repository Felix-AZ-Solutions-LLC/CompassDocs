// Finding and ranking with everyday words (1.29.6). SQL only: which words go
// together is lib/everyday-words, who may see what is the filter the caller
// appends, exactly the one a plain search has (lib/db documentFilterSql).
//
// Each thing the question asks about (a concept) counts once per page: whole
// when the page has the typed word, about a third when it only has a word
// that means the same. What few of the matching pages have counts for more:
// in "vacation policy" the rare "vacation" outweighs "policy", which every
// policy says. The full-text rank decides between pages that are level. So a
// page with the typed word is always above one with only its synonym:
//   the least with the word        1       (times 1, an old page)
//   the most with the synonym      0.35 + 0.3, times 1.3 for a fresh page = 0.85

import { needsReading, spaced, type Concept } from "./everyday-words";

type Bind = (v: unknown) => string;

/** A page (`d`) has this term. The index decides; a term with a stop word in it ("time off") is also looked for in the text. */
function hasTerm(term: string, p: Bind): string {
  const words = spaced(term);
  const inIndex = `d.search @@ phraseto_tsquery('english', ${p(words)})`;
  if (!needsReading(term)) return inIndex;
  // Whole words, whatever stands between them: a space, a dash, the end of a line; never "time office".
  const re = p(`\\m${words.split(" ").map((w) => w.replace(/[^\p{L}\p{N}]/gu, "\\$&")).join("\\W+")}\\M`);
  return `(${inIndex} AND (d.title ~* ${re} OR d.summary ~* ${re} OR d.tags ~* ${re} OR d.content ~* ${re}))`;
}

export interface RankedSql {
  /** Rows { id, a0…: which synonym of concept i was found (from 1) where the typed word was not }, best first. */
  sql: string;
  /** Every synonym as one tsquery, for the snippet's marks. */
  alsoQuery: string;
}

/**
 * @param typedQuery the plain search's own tsquery expression, over a parameter
 * @param filter     " AND …" on d (documents) and s (spaces): the caller's rights and filters
 */
export function rankedSql(concepts: Concept[], o: { typedQuery: string; title: string; filter: string; limit: string }, p: Bind): RankedSql {
  const alsoQuery = concepts
    .flatMap((c) => c.also)
    .map((t) => `phraseto_tsquery('english', ${p(spaced(t))})`)
    .join(" || ");
  const flags = concepts.map((c, i) => {
    const typed = `${hasTerm(c.typed, p)} AS t${i}`;
    const also = c.also.length ? `CASE ${c.also.map((t, n) => `WHEN ${hasTerm(t, p)} THEN ${n + 1}`).join(" ")} END` : "NULL::int";
    return `${typed}, ${also} AS a${i}`;
  });
  const any = concepts.map((_, i) => `(m.t${i} OR m.a${i} IS NOT NULL)`);
  const counts = any.map((c, i) => `count(*) FILTER (WHERE ${c}) OVER () AS n${i}`);
  const points = concepts.map((_, i) => `(1 + ln((n + 1.0) / (n${i} + 1.0))) * CASE WHEN t${i} THEN 1 WHEN a${i} IS NOT NULL THEN 0.35 ELSE 0 END`);
  return {
    alsoQuery,
    sql: `SELECT id, ${concepts.map((_, i) => `CASE WHEN t${i} THEN NULL ELSE a${i} END AS a${i}`).join(", ")}
     FROM (
       SELECT m.*, count(*) OVER () AS n, ${counts.join(", ")},
              ts_rank(m.search, m.typed, 32) AS rt, ts_rank(m.search, m.also, 32) AS ra, m.title ILIKE '%' || ${o.title} || '%' AS named
       FROM (
         SELECT d.*,
                ${flags.join(",\n                ")}
         FROM (
           -- The index entry is unpacked here, once: every line above reads it again.
           SELECT d.id, d.title, d.summary, d.tags, d.content, d.updated_at, d.search || ''::tsvector AS search, tq.typed, tq.also
           FROM documents d
           JOIN spaces s ON s.id = d.space_id
           CROSS JOIN LATERAL (SELECT ${o.typedQuery} AS typed, ${alsoQuery} AS also) tq
           WHERE d.search @@ (tq.typed || tq.also) AND d.deleted_at IS NULL AND d.branch_of IS NULL${o.filter}
           OFFSET 0
         ) d
         OFFSET 0
       ) m
       WHERE m.search @@ m.typed OR ${any.join(" OR ")}
     ) r
     ORDER BY
       (${points.join("\n        + ")}
        + rt + 0.3 * ra + CASE WHEN named THEN 0.2 ELSE 0 END)
       * (1 + 0.3 * exp(-GREATEST(extract(epoch FROM now() - updated_at), 0) / (86400.0 * 180))) DESC,
       id
     LIMIT ${o.limit}`,
  };
}

// --- Files by name ------------------------------------------------------------

/** Endings people type as a kind of file ("budget xlsx"): they sort, they don't find on their own when there are other words. */
const ENDINGS = new Set("pdf doc docx xls xlsx csv ppt pptx txt md png jpg jpeg gif svg webp zip mp4 mov vsdx msg eml json xml log".split(" "));

/** File names as words: " holiday calendar 2027 pdf ". */
export const FILE_WORDS_SQL = `(' ' || regexp_replace(lower(a.filename), '[^[:alnum:]]+', ' ', 'g') || ' ')`;

/** LIKE patterns for a term in FILE_WORDS_SQL: at the start of a word, or anywhere for a longer one ("HolidayCalendar.pdf"). */
export function filePatterns(term: string): string[] {
  const w = spaced(term.toLowerCase()).replace(/['’.]/g, " ").replace(/\s+/g, " ").trim().replace(/[\\%_]/g, "\\$&");
  if (!w) return [];
  return w.length >= 4 && !w.includes(" ") ? [`% ${w}%`, `%${w}%`] : [`% ${w}%`];
}

/** What to look for in file names, and which of it is only an ending. Null when there is nothing to look for. */
export function fileTerms(concepts: Concept[]): { typed: string[]; also: string[]; ending: boolean }[] | null {
  const terms = concepts
    .map((c) => ({ typed: filePatterns(c.typed), also: c.also.flatMap(filePatterns), ending: ENDINGS.has(c.typed.toLowerCase()) }))
    .filter((t) => t.typed.length > 0);
  if (terms.length && terms.every((t) => t.ending)) return terms.map((t) => ({ ...t, ending: false }));
  return terms.length ? terms : null;
}
