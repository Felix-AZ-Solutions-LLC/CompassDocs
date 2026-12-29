// What a list keeps in the address (1.29.0, STYLEGUIDE §Lists keep their place): one reader and writer per query
// parameter. Pure, so a server page reads its searchParams with the same rules the client list writes them by.
//
//   read(null)    the default (the parameter is not there)
//   read(raw)     the value, or the default for anything it doesn't know: an old bookmark never breaks a page
//   write(value)  the text for the address, or null for the default (a plain list has a plain address)

export interface ListParam<T> {
  read: (raw: string | null | undefined) => T;
  write: (value: T) => string | null;
  /** Typed by hand: the address follows once the typing pauses. */
  typed?: boolean;
}

/** What someone types in a filter. Never use it for a message, a note or anything else that is content. */
export function text(max = 200): ListParam<string> {
  return {
    typed: true,
    read: (raw) => (raw ?? "").slice(0, max),
    write: (v) => (v.trim() ? v.slice(0, max) : null),
  };
}

/** One of a known set: a tab, a view, a status. */
export function oneOf<const T extends string>(values: readonly T[], fallback: NoInfer<T>): ListParam<T> {
  return {
    read: (raw) => (raw !== null && raw !== undefined && (values as readonly string[]).includes(raw) ? (raw as T) : fallback),
    write: (v) => (v === fallback ? null : v),
  };
}

/** A key the page can't list ahead (a tag, a category, a day), held to a shape. */
export function matching(shape: RegExp, fallback = ""): ListParam<string> {
  return {
    read: (raw) => (raw && raw.length <= 200 && shape.test(raw) ? raw : fallback),
    write: (v) => (v === fallback ? null : v),
  };
}

/** A calendar day from a date box, "2026-12-29"; "" for none. */
export function day(): ListParam<string> {
  return matching(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/);
}

/** A page (from 0), a number of rows, an id: a whole number, never negative. */
export function whole(fallback = 0, max = 1_000_000_000): ListParam<number> {
  return {
    read: (raw) => (raw && /^\d{1,10}$/.test(raw) && Number(raw) <= max ? Number(raw) : fallback),
    write: (v) => (v === fallback ? null : String(v)),
  };
}

/** The one row that is open, or none. */
export function openRow(): ListParam<number | null> {
  return {
    read: (raw) => (raw && /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : null),
    write: (v) => (v === null ? null : String(v)),
  };
}

/** Rows opened or folded by hand, by id: "4.17". Past `max` the oldest are left out, so an address stays short. */
export function ids(max = 100): ListParam<number[]> {
  return {
    read: (raw) => (raw && /^[1-9]\d{0,9}(\.[1-9]\d{0,9})*$/.test(raw) ? raw.split(".").slice(-max).map(Number) : []),
    write: (v) => (v.length ? v.slice(-max).join(".") : null),
  };
}

/** A switch: "Show archived". */
export function flag(fallback = false): ListParam<boolean> {
  return {
    read: (raw) => (raw === "1" ? true : raw === "0" ? false : fallback),
    write: (v) => (v === fallback ? null : v ? "1" : "0"),
  };
}

/** Several of a known set, in the set's order: "a.b". None is "none" when that isn't the default. */
export function someOf<const T extends string>(values: readonly T[], fallback: readonly NoInfer<T>[] = []): ListParam<T[]> {
  const pick = (from: readonly string[]) => values.filter((v) => from.includes(v));
  const same = pick(fallback).join(".");
  return {
    read: (raw) => {
      if (raw === "none") return [];
      const got = raw ? pick(raw.split(".")) : [];
      return got.length ? got : pick(fallback);
    },
    write: (v) => {
      const s = pick(v).join(".");
      return s === same ? null : s || "none";
    },
  };
}

export interface ListSort<K extends string> {
  key: K;
  dir: 1 | -1;
}

/** A column sort: "title", or "-title" for the other way round. */
export function sortBy<const K extends string>(keys: readonly K[], fallback: ListSort<NoInfer<K>>): ListParam<ListSort<K>> {
  return {
    read: (raw) => {
      const down = raw?.startsWith("-") ?? false;
      const key = (down ? raw!.slice(1) : raw) as K;
      return raw && keys.includes(key) ? { key, dir: down ? -1 : 1 } : { ...fallback };
    },
    write: (v) => (v.key === fallback.key && v.dir === fallback.dir ? null : `${v.dir === -1 ? "-" : ""}${v.key}`),
  };
}

/** A page's searchParams value as one string: Next hands over a list when a parameter is there twice. */
export const one = (raw: string | string[] | undefined): string | undefined => (Array.isArray(raw) ? raw[0] : raw);

/** `search` with these parameters set, or taken out where null. The others stay as they are. */
export function withParams(search: string, changes: Record<string, string | null>): string {
  const sp = new URLSearchParams(search);
  for (const [k, v] of Object.entries(changes)) {
    if (v === null) sp.delete(k);
    else sp.set(k, v);
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}
