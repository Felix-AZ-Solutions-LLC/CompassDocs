// Search snippets come from Postgres `ts_headline`, which copies document text
// VERBATIM (no HTML escaping) and wraps matches in literal <mark>…</mark>.
// Rendering it raw is stored XSS — a doc author could plant <img onerror=…>.
// Escape everything, then restore only our own <mark> highlight tokens, before
// it reaches any dangerouslySetInnerHTML sink.
export function safeSnippet(s: string): string {
  return plainSnippet(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/&lt;mark&gt;/g, "<mark>")
    .replace(/&lt;\/mark&gt;/g, "</mark>");
}

/**
 * The text of a snippet without the Markdown around it (1.29.6): a match in a
 * table or a list read "**2. Pick *Time off* | --- | Vacation | 25". What is
 * inside code stays code; a cell's edge becomes a middle dot. For reading
 * only, so it may be wrong about a lone star and nothing depends on it.
 */
export function plainSnippet(s: string): string {
  // 22 words at most, normally. Far more is not text, and could take these patterns long.
  if (s.length > 2000) return s;
  return s
    // A box's opening line, with its title when it has one: ":::warning[Customer data at risk?]".
    .replace(/(^|\s):::\s?\w*(?:\[([^[\]]{0,200})\])?/g, "$1$2")
    .replace(/(^|\s)::(?:<mark>)?page-break(?:<\/mark>)?(?:\[([^[\]]{0,200})\])?/gi, "$1$2")
    .replace(/(^|\s)#{1,6}\s/g, "$1")
    // A quote's edge and "[!NOTE]", then a list item, ticked or not: a middle dot, as a cell's edge.
    .replace(/(^|\n)[ \t]{0,8}(?:>[ \t]?){1,4}(?:\[!\w{1,20}\])?/g, "$1")
    .replace(/(^|\n)[ \t]{0,20}[-*+][ \t]+(?:\[[ xX]\][ \t]+)?/g, "$1 | ")
    .replace(/\|?(?:\s*:?-{3,}:?\s*\|)+(?:\s*:?-{3,}:?)?/g, " | ")
    .replace(/!?\[([^[\]]{0,200})\]\([^()\s]{0,500}\)/g, "$1")
    // The ends of a snippet can cut a link in two: "Rollback Procedure](/doc/11)." and "[Runbook](/doc/2".
    .replace(/^([^[\]]{0,300})\](?:\([^()\s]{0,500}\))?/, "$1")
    .replace(/!?\[([^[\]]{0,300})(?:\](?:\([^()\s]{0,500})?)?$/, "$1")
    .replace(/(?<!\\)(?:\*{1,3}|~~|`{1,3})/g, "")
    .replace(/(?:\s*(?<!\\)\|)+\s*/g, " · ")
    .replace(/\\([\\`*_{}[\]()#+\-.!|>~])/g, "$1")
    .replace(/\s+/g, " ")
    .replace(/^[\s·]+|[\s·]+$/g, "");
}
