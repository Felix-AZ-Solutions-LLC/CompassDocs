// What's new: the format of whats-new.json, in one place. The app
// (lib/whats-new) and the release gate (scripts/check-whats-new.mjs, plain
// Node with no dependencies, which is why this is .mjs) both read these
// rules, so a file the gate passes is a file the app shows.
//
// The file is also the contract with the website, which publishes the copy
// each release uploads (RELEASING.md): the same address every install reads.
// Never change its shape without a new `schema` number.
//
//   { schema: 1, releases: [                          newest first
//     { version, date, title, items: [
//       { for: "everyone" | "agents" | "admins",
//         needs?: "helpdesk",                         hidden without the license
//         title, text,                                plain text, never markup
//         picture?: "request" | "queue" | "size",     a drawing the app has
//         link?: { label, href },                     a page of the app
//         site?: "/path" } ] },                       a page of the website
//     { version, date, nothing: "why" } ] }           nothing a person would notice

export const WHATS_NEW_SCHEMA = 1;
export const AUDIENCES = ["everyone", "agents", "admins"];
export const NEEDS = ["helpdesk"];
export const PICTURES = ["request", "queue", "size"];

/** Longest text of each field, in characters, and the most of each list. */
export const LIMITS = {
  releases: 200,
  items: 12,
  releaseTitle: 80,
  itemTitle: 80,
  text: 300,
  label: 40,
  path: 200,
  nothing: 200,
};

const VERSION = /^(?:0|[1-9]\d{0,4})\.(?:0|[1-9]\d{0,4})\.(?:0|[1-9]\d{0,4})$/;
// Control characters, line and paragraph separators, and the marks that turn text around.
const UNSAFE_TEXT = /[\p{Cc}\u2028\u2029\u200e\u200f\u202a-\u202e\u2066-\u2069]/u;
// One leading slash, then only what a path of ours is made of: no host, no backslash, no encoding.
const PATH = /^\/(?:[A-Za-z0-9_~-][A-Za-z0-9._~-]*(?:\/[A-Za-z0-9_~-][A-Za-z0-9._~-]*)*)?(?:\?[A-Za-z0-9._~=&-]*)?(?:#[A-Za-z0-9._~-]*)?$/;

/** "1.27.0" (a release, never a pre-release). */
export function isVersion(v) {
  return typeof v === "string" && VERSION.test(v);
}

/** <0, 0 or >0, for two valid versions. */
export function compareReleases(a, b) {
  const x = a.split(".").map(Number);
  const y = b.split(".").map(Number);
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

function isDate(v) {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === v;
}

function isObject(v) {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

function textProblem(value, max) {
  if (typeof value !== "string" || !value) return "is missing";
  if (value !== value.trim()) return "starts or ends with a space";
  if (UNSAFE_TEXT.test(value)) return "has a line break or a control character";
  const n = [...value].length;
  return n > max ? `is ${n} characters, more than ${max}` : null;
}

function pathProblem(value) {
  if (typeof value !== "string" || !value) return "is missing";
  if (value.length > LIMITS.path) return `is longer than ${LIMITS.path} characters`;
  return PATH.test(value) ? null : 'must be a path that starts with one "/"';
}

function itemProblems(item, at) {
  if (!isObject(item)) return [`${at} is not an object`];
  const out = [];
  const say = (field, problem) => problem && out.push(`${at}: ${field} ${problem}`);
  if (!AUDIENCES.includes(item.for)) say('"for"', `must be one of ${AUDIENCES.join(", ")}`);
  if (item.needs !== undefined && !NEEDS.includes(item.needs)) say('"needs"', `can only be ${NEEDS.join(", ")}`);
  if (item.picture !== undefined && !PICTURES.includes(item.picture)) say('"picture"', `must be one of ${PICTURES.join(", ")}`);
  say('"title"', textProblem(item.title, LIMITS.itemTitle));
  say('"text"', textProblem(item.text, LIMITS.text));
  if (item.link !== undefined) {
    if (!isObject(item.link)) say('"link"', "must have a label and an href");
    else {
      say('"link.label"', textProblem(item.link.label, LIMITS.label));
      say('"link.href"', pathProblem(item.link.href));
    }
  }
  if (item.site !== undefined) say('"site"', pathProblem(item.site));
  return out;
}

/** What is wrong with one release, as sentences; [] when it can be shown. */
export function releaseProblems(release) {
  if (!isObject(release)) return ["a release is not an object"];
  const at = isVersion(release.version) ? release.version : "a release";
  const out = [];
  if (!isVersion(release.version)) out.push(`${at}: "version" must look like 1.27.0`);
  if (!isDate(release.date)) out.push(`${at}: "date" must be a real date, like 2026-12-28`);
  if (release.nothing !== undefined) {
    const p = textProblem(release.nothing, LIMITS.nothing);
    if (p) out.push(`${at}: "nothing" ${p}`);
    if (release.items !== undefined || release.title !== undefined) out.push(`${at}: has both "nothing" and something new; keep one`);
    return out;
  }
  const t = textProblem(release.title, LIMITS.releaseTitle);
  if (t) out.push(`${at}: "title" ${t}`);
  if (!Array.isArray(release.items) || !release.items.length) out.push(`${at}: needs "items", or "nothing" with the reason`);
  else if (release.items.length > LIMITS.items) out.push(`${at}: has ${release.items.length} items, more than ${LIMITS.items}`);
  else release.items.forEach((item, i) => out.push(...itemProblems(item, `${at}, item ${i + 1}`)));
  return out;
}

/** What is wrong with the file around its releases; [] when each release can be read on its own. */
export function envelopeProblems(doc) {
  if (!isObject(doc)) return ["the file is not a JSON object"];
  if (doc.schema !== WHATS_NEW_SCHEMA) return [`"schema" must be ${WHATS_NEW_SCHEMA}`];
  if (!Array.isArray(doc.releases) || !doc.releases.length) return ['"releases" must be a list with at least one release'];
  if (doc.releases.length > LIMITS.releases) return [`"releases" has more than ${LIMITS.releases} entries`];
  return [];
}

/** Everything wrong with the whole file: each release, then the order, the dates and duplicates. */
export function documentProblems(doc) {
  const out = envelopeProblems(doc);
  if (out.length) return out;
  for (const r of doc.releases) out.push(...releaseProblems(r));
  const seen = new Set();
  let newer = null;
  for (const r of doc.releases) {
    if (!isObject(r) || !isVersion(r.version)) continue;
    if (seen.has(r.version)) out.push(`${r.version} is listed twice`);
    else if (newer && compareReleases(r.version, newer.version) > 0) out.push(`${r.version} is below ${newer.version}; newest goes first`);
    else if (newer && isDate(r.date) && isDate(newer.date) && r.date > newer.date) out.push(`${r.version} is dated after ${newer.version}, which is newer`);
    seen.add(r.version);
    newer = r;
  }
  return out;
}

/** One valid release with the known fields only, so nothing else in a fetched file travels further. */
export function cleanRelease(r) {
  if (r.nothing !== undefined) return { version: r.version, date: r.date, nothing: r.nothing };
  return {
    version: r.version,
    date: r.date,
    title: r.title,
    items: r.items.map((i) => ({
      for: i.for,
      ...(i.needs ? { needs: i.needs } : {}),
      title: i.title,
      text: i.text,
      ...(i.picture ? { picture: i.picture } : {}),
      ...(i.link ? { link: { label: i.link.label, href: i.link.href } } : {}),
      ...(i.site ? { site: i.site } : {}),
    })),
  };
}

/** The file with only the releases up to and including `max`. */
export function upTo(doc, max) {
  return { ...doc, releases: doc.releases.filter((r) => compareReleases(r.version, max) <= 0) };
}
