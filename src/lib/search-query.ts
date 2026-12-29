// Search-query operators: `type:sop tag:release space:engineering
// author:"maya chen" status:draft deploy checklist` → structured filters plus
// the free-text remainder. Shared by the API (to filter SQL) and the search UI
// (to render active-filter chips). Unknown operators are left in the text.

export interface SearchFilters {
  space?: string; // slug or name, matched case-insensitively
  type?: string;
  tag?: string;
  author?: string;
  status?: "draft" | "published";
}

export interface ParsedSearchQuery {
  /** Free-text part with operators removed. */
  text: string;
  filters: SearchFilters;
  /** True when any operator was recognized. */
  hasFilters: boolean;
}

const OPERATORS = new Set(["space", "type", "tag", "author", "status"]);

/** A query is read up to this many characters (the semantic side embeds at most 1000 too). */
export const SEARCH_QUERY_MAX = 1000;

export function parseSearchQuery(input: string): ParsedSearchQuery {
  const filters: SearchFilters = {};
  // Capped before the operator regex, which rescans a long run of word
  // characters with no colon from every position (quadratic).
  const raw = input.length > SEARCH_QUERY_MAX ? input.slice(0, SEARCH_QUERY_MAX) : input;
  // key:"quoted value" | key:bare-value
  const re = /(\w+):(?:"([^"]*)"|(\S+))/g;
  const text = raw
    .replace(re, (m, key: string, quoted: string | undefined, bare: string | undefined) => {
      const k = key.toLowerCase();
      if (!OPERATORS.has(k)) return m; // not ours — keep in the text
      const value = (quoted ?? bare ?? "").trim();
      if (!value) return "";
      switch (k) {
        case "space":
          filters.space = value;
          break;
        case "type":
          filters.type = value.toLowerCase();
          break;
        case "tag":
          filters.tag = value.toLowerCase();
          break;
        case "author":
          filters.author = value;
          break;
        case "status":
          if (value === "draft" || value === "published") filters.status = value;
          break;
      }
      return "";
    })
    .replace(/\s+/g, " ")
    .trim();
  return { text, filters, hasFilters: Object.keys(filters).length > 0 };
}

/** Search for everything that carries a tag, without putting a question to the AI: `tag:release`, `tag:"on call"`. */
export function tagSearchHref(tag: string): string {
  const value = tag.replace(/"/g, " ").trim();
  return `/search?${new URLSearchParams({ q: /^[^\s"]+$/.test(value) ? `tag:${value}` : `tag:"${value}"`, only: "search" })}`;
}
