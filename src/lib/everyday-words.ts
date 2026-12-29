// Everyday words (1.29.6): "vacation" finds the time off policy, "wifi" the
// wireless guide. A search word also looks for the words that mean the same,
// from the list below and from the workspace's own (Settings, Workspace,
// Content; lib/search-words). Pure: which words go with which. How a page is
// found and ranked with them is lib/search-rank.
//
// The list is modest on purpose, US English, office and IT. A group holds
// words people use for ONE thing. Leave out a word with a second everyday
// meaning ("leave", "display", "raise"): it would bring up pages about
// something else.

export const EVERYDAY_WORDS: readonly (readonly string[])[] = [
  // Time away and pay
  ["vacation", "time off", "PTO", "paid time off", "annual leave", "holiday"],
  ["sick day", "sick leave", "sick time"],
  ["parental leave", "maternity leave", "paternity leave"],
  ["bereavement leave", "funeral leave"],
  ["paycheck", "payroll", "pay stub", "payslip"],
  ["salary", "wages", "compensation"],
  ["pay raise", "pay increase", "salary increase"],
  ["401k", "401(k)", "retirement plan"],
  ["health insurance", "medical insurance", "medical plan"],
  ["expense", "reimbursement"],
  ["overtime", "extra hours"],
  // People
  ["onboarding", "new hire", "new employee", "new starter"],
  ["offboarding", "employee departure", "termination"],
  ["boss", "manager", "supervisor"],
  ["coworker", "colleague", "teammate"],
  ["performance review", "appraisal"],
  ["remote work", "work from home", "working from home", "WFH", "telework"],
  ["office hours", "business hours", "opening hours"],
  ["dress code", "attire"],
  ["org chart", "organization chart", "organizational chart"],
  // The building
  ["meeting room", "conference room"],
  ["visitor", "guest"],
  ["badge", "access card", "key card", "ID card"],
  ["fire drill", "evacuation"],
  ["injury", "accident"],
  ["PPE", "protective equipment"],
  ["parking", "garage"],
  ["office supplies", "stationery"],
  ["shipping", "courier"],
  // Money and paper
  ["travel", "business trip"],
  ["company card", "corporate card", "company credit card"],
  ["invoice", "bill"],
  ["vendor", "supplier"],
  ["purchase order", "PO"],
  ["customer", "client"],
  ["contract", "agreement"],
  ["NDA", "non-disclosure agreement", "confidentiality agreement"],
  ["SOP", "standard operating procedure", "procedure"],
  ["FAQ", "frequently asked questions"],
  // Computers
  ["wifi", "wi-fi", "wireless", "WLAN"],
  ["password", "passcode", "passphrase"],
  ["forgot password", "password reset", "locked out"],
  ["2FA", "MFA", "two-factor", "two-step", "multi-factor", "authenticator"],
  ["login", "log in", "sign in", "log on", "logon"],
  ["SSO", "single sign-on"],
  ["laptop", "computer", "PC", "workstation"],
  ["external monitor", "second screen", "external display"],
  ["cell phone", "mobile phone", "smartphone"],
  ["phone", "telephone"],
  ["voicemail", "voice mail"],
  ["text message", "SMS"],
  ["printer", "copier"],
  ["email", "e-mail"],
  ["video call", "video meeting", "video conference"],
  ["VPN", "remote access"],
  ["shared drive", "network drive", "file share"],
  ["app", "software"],
  ["hardware", "equipment"],
  ["setup", "set up"],
  ["backup", "back up"],
  ["antivirus", "malware", "virus"],
  ["phishing", "scam email", "suspicious email"],
  ["data breach", "security incident"],
  ["helpdesk", "help desk", "service desk", "IT support", "tech support"],
  // Running things
  ["outage", "downtime"],
  ["deploy", "roll out", "rollout"],
  ["rollback", "roll back", "revert"],
  ["on-call", "after hours"],
  ["runbook", "playbook"],
  ["postmortem", "incident review", "root cause"],
];

/** Limits for the workspace's own words, and for what one question may ask of the database. */
export const WORDS_LIMITS = { lines: 200, perLine: 12, term: 60, text: 20_000 } as const;
const MAX_TOKENS = 40;
const MAX_CONCEPTS = 12;
const MAX_ALSO = 11;
const LONGEST = 4; // words in the longest term looked for

/** PostgreSQL's English stop words: a page's index doesn't hold them, so "time off" is only "time" there. */
const STOP = new Set(
  (
    "i me my myself we our ours ourselves you your yours yourself yourselves he him his himself she her hers herself it its itself they them their theirs themselves " +
    "what which who whom this that these those am is are was were be been being have has had having do does did doing a an the and but if or because as until while of at by " +
    "for with about against between into through during before after above below to from up down in out on off over under again further then once here there when where why how " +
    "all any both each few more most other some such no nor not only own same so than too very s t can will just don should now"
  ).split(" ")
);
export const isStopWord = (w: string): boolean => STOP.has(w.toLowerCase());

/** A term as the index splits it: "Wi-Fi" is two words there. */
export const spaced = (term: string): string => term.replace(/[-/_()]+/g, " ").replace(/\s+/g, " ").trim();

/** Whether the index alone can't tell the term is there ("time off", "log in", "IT support"). */
export const needsReading = (term: string): boolean => spaced(term).split(" ").some(isStopWord);

const singular = (w: string): string => (w.length > 3 ? w.replace(/ies$/, "y").replace(/([^s])s$/, "$1") : w);
/** The same term in another coat: capitals, dashes, a plural. */
const fold = (term: string): string => spaced(term.toLowerCase()).split(" ").map(singular).join(" ");

/** One thing the question asks about: what was typed, and what else means the same. */
export interface Concept {
  typed: string;
  also: string[];
}

type Groups = readonly (readonly string[])[];

/** The workspace's own list as an admin types it: a line a group, its words separated by commas. Pure, also for the form's preview. */
export function parseOwnWords(raw: string): string[][] {
  return raw
    .slice(0, WORDS_LIMITS.text)
    .split(/\r?\n/)
    .map((line) => {
      const seen = new Set<string>();
      return line
        .split(/[,;=]/)
        .map((t) => t.replace(/["“”*]/g, "").replace(/\s+/g, " ").trim().slice(0, WORDS_LIMITS.term))
        .filter((t) => t && fold(t) && !seen.has(fold(t)) && seen.add(fold(t)))
        .slice(0, WORDS_LIMITS.perLine);
    })
    .filter((g) => g.length > 1)
    .slice(0, WORDS_LIMITS.lines);
}

/** Lines that hold one word only, so they join nothing to anything: the form says which. */
export function lonelyLines(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !parseOwnWords(l).length);
}

function index(groups: Groups): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const g of groups) {
    for (const t of g) {
      const k = fold(t);
      if (!k || k.split(" ").length > LONGEST) continue;
      const also = out.get(k) ?? new Set<string>();
      for (const o of g) if (fold(o) !== k) also.add(o);
      out.set(k, also);
    }
  }
  return out;
}

const BUILT_IN = index(EVERYDAY_WORDS);

/** The words of a question, as they were typed. */
function tokens(text: string): string[] {
  return (text.normalize("NFC").match(/[\p{L}\p{N}]+(?:[-'’()][\p{L}\p{N}]+)*\)?/gu) ?? []).slice(0, MAX_TOKENS);
}

/**
 * What a question asks about, when at least one of its words has others that
 * mean the same; null otherwise (search then does exactly what it always
 * did). So does a query that says it wants its own words: "in quotes", or
 * -without one.
 *
 * Every word is a concept of its own, and a phrase the list knows ("time
 * off") is one more, so a page with both words side by side is told from one
 * that has them pages apart.
 */
export function conceptsOf(text: string, own: Groups = []): Concept[] | null {
  if (/"|(^|\s)-\w/.test(text)) return null;
  const c = conceptsIn(text, own);
  return c.some((x) => x.also.length) ? c : null;
}

/** The same, whether or not any word has another: for file names. */
export function conceptsIn(text: string, own: Groups = []): Concept[] {
  const words = tokens(text);
  const mine = own.length ? index(own) : null;
  const known = (k: string): string[] => [...new Set([...(mine?.get(k) ?? []), ...(BUILT_IN.get(k) ?? [])])];

  const out: Concept[] = [];
  const have = new Set<string>();
  const add = (typed: string, also: string[]) => {
    const k = fold(typed);
    if (have.has(k)) return;
    have.add(k);
    const seen = new Set([k]);
    out.push({ typed, also: also.filter((t) => !seen.has(fold(t)) && seen.add(fold(t))).slice(0, MAX_ALSO) });
  };
  for (let i = 0; i < words.length; ) {
    let took = 1;
    for (let n = Math.min(LONGEST, words.length - i); n > 1; n--) {
      const typed = words.slice(i, i + n).join(" ");
      const also = known(fold(typed));
      if (!also.length) continue;
      add(typed, also);
      took = n;
      break;
    }
    for (const w of words.slice(i, i + took)) {
      if (w.split(/[-'’()]/).every((p) => !p || isStopWord(p))) continue;
      // Inside a phrase the list knows, a word is only itself: "account" in "service account" is not a login.
      const also = took > 1 ? [] : known(fold(w));
      add(w, also);
    }
    i += took;
  }
  // The ones with other words first when there are too many: they are why this ran.
  return out.length <= MAX_CONCEPTS ? out : [...out].sort((a, b) => Number(b.also.length > 0) - Number(a.also.length > 0)).slice(0, MAX_CONCEPTS);
}

/** The workspace's own words in a question, for the AI, which can't know them: “bat phone” also means “on-call line”. */
export function ownMeanings(text: string, own: Groups): { word: string; also: string[] }[] {
  if (!own.length) return [];
  const mine = index(own);
  return (conceptsOf(text.replace(/"/g, " "), own) ?? [])
    .map((c) => ({ word: c.typed, also: [...(mine.get(fold(c.typed)) ?? [])] }))
    .filter((m) => m.also.length)
    .slice(0, 5);
}
