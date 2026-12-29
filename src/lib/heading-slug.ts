// The id a document's heading gets in the browser (components/DocToc, the
// handbook reader's rail), so a link made on the server lands on it (1.29.9,
// lib/handbook-search). Pure.

export function headingSlug(text: string): string {
  return (
    text
      .toLowerCase()
      .trim()
      .replace(/[^\p{L}\p{N}\s-]/gu, "")
      .replace(/\s+/g, "-")
      .slice(0, 80) || "section"
  );
}

/** Ids for headings in the order they come: the second "Scope" is "scope-2". */
export function headingIds(): (text: string) => string {
  const seen = new Map<string, number>();
  return (text) => {
    const base = headingSlug(text);
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base}-${n}`;
  };
}
