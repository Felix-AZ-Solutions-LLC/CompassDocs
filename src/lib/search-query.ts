// Search-query operators: `type:sop tag:release space:engineering
// author:"maya chen" status:draft updated:month deploy checklist` → structured filters plus
// the free-text remainder. Shared by the API (to filter SQL) and the search UI
// (to render active-filter chips). Unknown operators are left in the text.

export interface SearchFilters {
  space?: string; // slug or name, matched case-insensitively
  type?: string;
  tag?: string;
  author?: string;
  status?: "draft" | "published";
  /** Changed since: one of UPDATED_DAYS, or a day (2026-12-29). */
  updated?: string;
}

/** What `updated:` understands besides a day, in days. */
export const UPDATED_DAYS: Record<string, number> = { week: 7, month: 30, quarter: 90, year: 365 };
const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/** The moment an `updated:` value stands for, or null for a value it doesn't know. */
export function updatedSince(value: string, now = Date.now()): string | null {
  if (Object.prototype.hasOwnProperty.call(UPDATED_DAYS, value)) return new Date(now - UPDATED_DAYS[value] * 86_400_000).toISOString();
  if (!DAY.test(value)) return null;
  const t = Date.parse(`${value}T00:00:00Z`);
  // The 31st of a short month parses as the next month, or not at all.
  return Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== value ? null : new Date(t).toISOString();
}

export interface ParsedSearchQuery {
  /** Free-text part with operators removed. */
  text: string;
  filters: SearchFilters;
  /** True when any operator was recognized. */
  hasFilters: boolean;
}

const OPERATORS = new Set(["space", "type", "tag", "author", "status", "updated"]);

/** A query is read up to this many characters (the semantic side embeds at most 1000 too). */
export const SEARCH_QUERY_MAX = 1000;

export function parseSearchQuery(input: string): ParsedSearchQuery {
  const filters: SearchFilters = {};
  // Capped before the operator regex, which rescans a long run of word
  // characters with no colon from every position (quadratic).
  // A NUL from a crafted address is not a character PostgreSQL takes.
  const raw = input.slice(0, SEARCH_QUERY_MAX).replace(/\0/g, " ");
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
        case "updated":
          // Not a date it knows: somebody's own words, "updated:" and all.
          if (!updatedSince(value.toLowerCase())) return m;
          filters.updated = value.toLowerCase();
          break;
      }
      return "";
    })
    .replace(/\s+/g, " ")
    .trim();
  return { text, filters, hasFilters: Object.keys(filters).length > 0 };
}

/** `key:value` as someone would type it, quoted when it has to be. */
function typedFilter(key: keyof SearchFilters, value: string): string {
  const v = value.replace(/"/g, " ").replace(/\s+/g, " ").trim();
  return /^\S+$/.test(v) ? `${key}:${v}` : `${key}:"${v}"`;
}

/**
 * The query with one filter set, changed or (null) taken out: what the Space,
 * Type, Tag, Author and Updated menus do to the box. The words stay as they
 * were typed, so a menu and a typed `type:sop` are the same search.
 */
export function withFilter(raw: string, key: keyof SearchFilters, value: string | null): string {
  const without = raw
    .slice(0, SEARCH_QUERY_MAX)
    .replace(new RegExp(`(?<!\\w)${key}:(?:"[^"]*"|\\S+)`, "gi"), " ")
    .replace(/\s+/g, " ")
    .trim();
  return value ? `${without} ${typedFilter(key, value)}`.trim() : without;
}

/** The filters alone, as typed: a follow-up question looks in the same place as the first. */
export function filtersOf(raw: string): string {
  return Object.entries(parseSearchQuery(raw).filters)
    .map(([k, v]) => typedFilter(k as keyof SearchFilters, v))
    .join(" ");
}

/** The address of a search: the pages that match. `ask` puts it to the AI on arrival, for something the person pressed Ask on. */
export function searchHref(q: string, ask = false): string {
  return `/search?${new URLSearchParams({ q, ...(ask ? { ask: "1" } : {}) })}`;
}

/** Search for everything that carries a tag: `tag:release`, `tag:"on call"`. */
export function tagSearchHref(tag: string): string {
  return searchHref(withFilter("", "tag", tag));
}
