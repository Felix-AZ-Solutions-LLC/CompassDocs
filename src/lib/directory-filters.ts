// The Directory's filters (1.29.12): several at once, each a field and the values it may have. Two values of one
// field widen it (Phoenix or Chicago), two fields narrow it (Tax, in Chicago). The page, its export and its
// "Copy emails" all work from the people these leave. Pure module.
//
// In the address as `f`: "office.CHI*department.Tax", a star in a value written twice. Old links said ?by=office&is=CHI
// for the one filter there was; `oldFilter` reads those.

import type { ListParam } from "./list-params";
import { displayValue, groupPeople, rawValue, resolveValues, type FieldLike, type PersonLike } from "./directory-display";

/** Field key → the values wanted, in the order they were picked. No empty lists. */
export type DirectoryFilters = Record<string, string[]>;

const MAX_LENGTH = 1500;
const MAX_VALUES = 40;
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export function filterParam(): ListParam<DirectoryFilters> {
  return {
    read: (raw) => {
      const out: DirectoryFilters = {};
      if (!raw || raw.length > MAX_LENGTH) return out;
      for (const pair of (raw.match(/(?:[^*]|\*\*)+/g) ?? []).slice(0, MAX_VALUES)) {
        const m = /^([A-Za-z0-9_]{1,60})\.([\s\S]+)$/.exec(pair.replace(/\*\*/g, "*"));
        if (m && m[1] !== "__proto__" && !out[m[1]]?.some((v) => same(v, m[2]))) (out[m[1]] ??= []).push(m[2]);
      }
      return out;
    },
    write: (f) => {
      const s = Object.entries(f)
        .flatMap(([k, vs]) => vs.map((v) => `${k}.${v}`.replace(/\*/g, "**")))
        .slice(0, MAX_VALUES)
        .join("*");
      return s && s.length <= MAX_LENGTH ? s : null;
    },
  };
}

/** ?by=office&is=CHI, from before there could be several. */
export const oldFilter = (field: string | undefined, value: string): DirectoryFilters => (field && value ? { [field]: [value] } : {});

export const filterCount = (f: DirectoryFilters) => Object.values(f).reduce((n, v) => n + v.length, 0);

export function withFilter(f: DirectoryFilters, key: string, value: string, on: boolean): DirectoryFilters {
  const rest = (f[key] ?? []).filter((v) => !same(v, value));
  const next = { ...f, [key]: on ? [...rest, value] : rest };
  if (!next[key].length) delete next[key];
  return next;
}

/** The fields somebody can filter by: the ones with sections of their own, and the ones with a list of values. */
export function filterFields<F extends FieldLike>(fields: F[]): F[] {
  return fields.filter((f) => f.kind !== "people" && f.kind !== "date" && (f.group_by || f.options.length > 0));
}

function has(p: PersonLike, field: FieldLike, values: string[]): boolean {
  const theirs = resolveValues(field, rawValue(p, field.key));
  return theirs.some((r) => !r.hidden && values.some((v) => same(v, r.value)));
}

/** Without the values nobody has (an old link, a team that is gone): they filter nothing, and have no chip. */
export function knownFilters(f: DirectoryFilters, people: PersonLike[], fields: FieldLike[]): DirectoryFilters {
  const out: DirectoryFilters = {};
  for (const field of filterFields(fields)) {
    const values = (f[field.key] ?? []).filter((v) => people.some((p) => has(p, field, [v])));
    if (values.length) out[field.key] = values;
  }
  return out;
}

export function applyFilters<P extends PersonLike>(people: P[], f: DirectoryFilters, fields: FieldLike[]): P[] {
  const active = filterFields(fields).filter((x) => f[x.key]?.length);
  return active.length ? people.filter((p) => active.every((x) => has(p, x, f[x.key]))) : people;
}

export interface FilterChoice {
  value: string;
  label: string;
  /** How many this one value would show, with the search and the other fields' filters as they are. */
  count: number;
  on: boolean;
}

/** Each field's values, in the admin's order, with the people each would leave. `found` is what the search leaves. */
export function filterChoices<P extends PersonLike>(found: P[], f: DirectoryFilters, fields: FieldLike[]): { field: FieldLike; choices: FilterChoice[] }[] {
  return filterFields(fields).flatMap((field) => {
    const others = { ...f };
    delete others[field.key];
    const picked = f[field.key] ?? [];
    const choices = groupPeople(applyFilters(found, others, fields), field)
      .filter((g) => g.key !== "")
      .map((g) => ({ value: g.key, label: g.label, count: g.members.length, on: picked.some((v) => same(v, g.key)) }));
    // One that is on stays in the list when nothing is left of it, so it can be taken off here too.
    for (const v of picked) if (!choices.some((c) => same(c.value, v))) choices.push({ value: v, label: displayValue({ ...field, multi: 0 }, v), count: 0, on: true });
    return choices.length ? [{ field, choices }] : [];
  });
}

/** The addresses "Copy emails" copies: each once, in the list's order. People without one are left out, and counted. */
export function emailsOf(people: { email: string }[]): { emails: string[]; without: number } {
  const seen = new Set<string>();
  const emails: string[] = [];
  let without = 0;
  for (const p of people) {
    const e = p.email.trim();
    if (!e) without++;
    else if (!seen.has(e.toLowerCase())) {
      seen.add(e.toLowerCase());
      emails.push(e);
    }
  }
  return { emails, without };
}
