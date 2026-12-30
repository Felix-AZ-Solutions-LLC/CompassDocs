// Finding a person in the directory (1.29.12): one set of rules for the Directory page, its export, /api/directory
// and Ctrl K, so a name that finds somebody in one finds them in all.
//
//   - words in any order: "Smith John", "Smith, John" and "john tax" (a name and a team);
//   - accents don't matter either way: Jose finds José, Muller finds Müller, strasse finds Straße;
//   - a phone number by its digits, however either side wrote it: 5550142 finds (312) 555-0142.
//
// It only ever reads what it is given. Hand it people already cut to the viewer (lib/directory-viewer): a detail they
// may not see must not decide who is found either, or typing a private number would say whose it is.
//
// Pure: the page runs it in the browser. FOLD_FROM and FOLD_TO are the same letters for SQL's translate()
// (lib/directory searchPeopleTypeahead).

import { availableColumns, cellValue, type FieldLike, type PersonLike } from "./directory-display";

/** What can be typed, and how much of it is read. */
export const MAX_QUERY = 200;
const MAX_WORDS = 8;
const MAX_WORD = 60;
/** Fewer digits than this are a word ("7 Main St"), not a phone number. */
const MIN_DIGITS = 3;

/** Letters that don't come apart into a plain one and an accent. */
const SPECIAL: Record<string, string> = { ß: "ss", æ: "ae", œ: "oe", þ: "th", ø: "o", đ: "d", ð: "d", ł: "l", ħ: "h", ŧ: "t", ı: "i" };
const SPECIALS = new RegExp(`[${Object.keys(SPECIAL).join("")}]`, "g");
/** Dropped, so O'Brien, O’Brien and OBrien are one name. */
const DROPPED = "'’ʼ`";
/** Read as a space, so Mary-Ann and "Smith, John" are two words. */
const SPACED = "-,;()/";

const letters = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(SPECIALS, (c) => SPECIAL[c]);

/** Lower case, without accents, apostrophes or punctuation between words. */
export function fold(s: string): string {
  // eslint-disable-next-line no-control-regex
  const plain = /^[\x00-\x7f]*$/.test(s) ? s.toLowerCase() : letters(s);
  // eslint-disable-next-line no-control-regex
  return plain.replace(/['’ʼ`]+/g, "").replace(/[\s\x00-\x1f\-,;()/]+/g, " ").trim();
}

export const digitsOf = (s: string) => s.replace(/\D+/g, "");

// --- the same letters for SQL ------------------------------------------------

/** One letter for one letter, as translate(x, FOLD_FROM, FOLD_TO); FOLD_LONG has the ones that become two. */
export const { FOLD_FROM, FOLD_TO } = (() => {
  let from = "";
  let to = "";
  const ranges = [[0xc0, 0x24f], [0x386, 0x4ff], [0x1e00, 0x1eff]];
  for (const [a, b] of ranges)
    for (let c = a; c <= b; c++) {
      const ch = String.fromCodePoint(c);
      if (!/\p{L}/u.test(ch)) continue;
      const f = letters(ch);
      if (f === ch || [...f].length !== 1) continue;
      from += ch;
      to += f;
    }
  // Past the end of `to`: taken out. An accent kept apart from its letter.
  for (let c = 0x300; c <= 0x36f; c++) from += String.fromCodePoint(c);
  return { FOLD_FROM: from, FOLD_TO: to };
})();
export const FOLD_LONG: [string, string][] = [["ß", "ss"], ["ẞ", "ss"], ["æ", "ae"], ["Æ", "ae"], ["œ", "oe"], ["Œ", "oe"], ["þ", "th"], ["Þ", "th"]];
/** translate(x, PUNCT_FROM, PUNCT_TO): the spaced ones, then the dropped ones. */
export const PUNCT_FROM = SPACED + DROPPED;
export const PUNCT_TO = " ".repeat(SPACED.length);

// --- what was typed ----------------------------------------------------------

export interface PeopleQuery {
  /** Folded, each of which must be found. */
  words: string[];
  /** The ways one phone number may be stored, when the whole query is a phone number. */
  phone: string[];
}

/** A number as someone would dial or paste it, an extension included. Each character can be read one way only ("ext."
 *  is "ext" and a "."): with two, a long ".ext.ext…" takes forever. */
const PHONE_SHAPE = /^(?:[+\d\s().\-/#]|ext|x)+$/i;

export function readPeopleQuery(q: string): PeopleQuery {
  const typed = q.slice(0, MAX_QUERY);
  const words = fold(typed)
    .split(" ")
    // "J." is an initial, "Acme." the end of a sentence.
    .map((w) => w.replace(/^\.+|\.+$/g, "").slice(0, MAX_WORD))
    .filter(Boolean)
    .slice(0, MAX_WORDS);
  const digits = PHONE_SHAPE.test(typed.trim()) ? digitsOf(typed) : "";
  // A country code or a leading 0 on one side only: the last nine digits say which number it is.
  const phone = digits.length < MIN_DIGITS ? [] : digits.length > 9 ? [digits, digits.slice(-9)] : [digits];
  return { words, phone };
}

export const isEmptyQuery = (q: PeopleQuery) => q.words.length === 0 && q.phone.length === 0;

/** A word's digits, when they may be part of a phone number ("john 555"). */
export const wordDigits = (w: string) => (/^[+\d.x#]+$/.test(w) && digitsOf(w).length >= MIN_DIGITS ? digitsOf(w) : "");

// --- who it finds -------------------------------------------------------------

/** One person, ready to be searched as often as someone types. */
export interface PersonIndex {
  name: string;
  /** Everything of their own the viewer sees, the name included. */
  own: string;
  /** The people they are linked to: "Smith" also finds who reports to a Smith, after the Smiths. */
  linked: string;
  /** Each number's digits, apart, so no match runs from one into the next. */
  phones: string;
}

export function indexPeople(people: readonly PersonLike[], fields: FieldLike[]): PersonIndex[] {
  const columns = availableColumns(fields).map((c) => c.key);
  const people_ = new Set(fields.filter((f) => f.kind === "people").map((f) => f.key));
  const isLink = (k: string) => k === "assists" || k.endsWith(":in") || people_.has(k);
  const shown = columns.filter((k) => k !== "name" && !isLink(k));
  const phoneFields = fields.filter((f) => f.display === "phone").map((f) => f.key);
  return people.map((p) => ({
    name: fold(p.name),
    // As shown ("Phoenix") and as stored ("PHX1"): people know a team by either.
    own: fold([p.name, ...shown.map((k) => cellValue(p, k, fields)), p.title, p.department, p.office, ...Object.values(p.custom ?? {})].join(" ")),
    linked: fold([...Object.values(p.links ?? {}), ...Object.values(p.linked_by ?? {})].flat().map((l) => l.name).join(" ")),
    phones: [p.phone, p.mobile, ...phoneFields.map((k) => p.custom?.[k] ?? "")].map(digitsOf).filter(Boolean).join(" "),
  }));
}

/**
 * How well a person answers: 0 is a name that starts that way, then a name with it inside, their number, their other
 * details, and somebody they are linked to. null: not found.
 */
export function rankPerson(p: PersonIndex, q: PeopleQuery): number | null {
  if (q.phone.length && q.phone.some((d) => p.phones.includes(d))) return 2;
  if (!q.words.length) return isEmptyQuery(q) ? 0 : null;
  const name = ` ${p.name}`;
  if (q.words.every((w) => name.includes(` ${w}`))) return 0;
  if (q.words.every((w) => name.includes(w))) return 1;
  const own = (w: string) => p.own.includes(w) || (wordDigits(w) !== "" && p.phones.includes(wordDigits(w)));
  if (q.words.every(own)) return 3;
  return q.words.every((w) => own(w) || p.linked.includes(w)) ? 4 : null;
}

/** The people `q` finds. `best`: the closest first, else in the order given. */
export function findPeople<P extends PersonLike>(people: P[], fields: FieldLike[], q: string, best = false): P[] {
  const query = readPeopleQuery(q);
  if (isEmptyQuery(query)) return q.trim() ? [] : people;
  const index = indexPeople(people, fields);
  const found = people.map((p, i) => ({ p, rank: rankPerson(index[i], query) })).filter((x) => x.rank !== null);
  if (best) found.sort((a, b) => a.rank! - b.rank!);
  return found.map((x) => x.p);
}
