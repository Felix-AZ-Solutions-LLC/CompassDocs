// The audit log's filters as they stand in the address (1.29.14): one reader
// for the page, its API and the export, so a download always holds what the
// page shows. Pure.

import { day, matching, one, text } from "./list-params";

/** An account's id, "system" for what no account did, or "" for everyone. */
export const whoParam = () => matching(/^([1-9]\d{0,9}|system)$/);
export const wordsParam = () => text(200);

export interface AuditFilters {
  category: string;
  from: string;
  to: string;
  who: string;
  q: string;
}

type Params = URLSearchParams | Record<string, string | string[] | undefined>;
const get = (p: Params, key: string) => (p instanceof URLSearchParams ? p.get(key) : (one(p[key]) ?? null));

export function readAuditFilters(p: Params): AuditFilters {
  const category = get(p, "category") ?? "";
  return {
    category: /^[a-z][a-z0-9_-]{0,60}$/.test(category) ? category : "",
    from: day().read(get(p, "from")),
    to: day().read(get(p, "to")),
    who: whoParam().read(get(p, "who")),
    q: wordsParam().read(get(p, "q")).trim(),
  };
}

/** The filters as lib/audit asks for them. Days are UTC days, "to" through its end. */
export function auditQueryOf(f: AuditFilters) {
  const id = Number(f.who);
  return {
    ...(f.category ? { category: f.category } : {}),
    ...(f.from ? { from: `${f.from}T00:00:00Z` } : {}),
    ...(f.to ? { to: `${f.to}T23:59:59.999Z` } : {}),
    ...(f.who === "system" ? { system: true } : id > 0 && id <= 2_147_483_647 ? { actorId: id } : {}),
    ...(f.q ? { q: f.q } : {}),
  };
}
