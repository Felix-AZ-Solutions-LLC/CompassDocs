// The queue's reply preview (1.28.0): what the person wrote, without the
// signature under it. A guess made from the text alone, so it only ever cuts
// from a line that looks like the start of one, and never the whole message.

const SENT_FROM = /^(?:sent from my |sent from (?:outlook|yahoo|mail for)|get outlook for )/i;
const CLOSING = /^(?:(?:many |kind |best |warm |kindest |warmest )?(?:regards|wishes)|(?:many )?thanks(?: again| so much| in advance)?|thank you(?: again| so much| in advance)?|best|cheers|sincerely|respectfully|yours (?:truly|sincerely|faithfully))\s*[,.!]*$/i;

const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);

/** "Dana Q. Whitfield" is the name line of Dana Whitfield: their first and last names, and little else. */
function isNameLine(line: string, name: string): boolean {
  const n = words(name);
  const l = words(line);
  if (n.length < 2 || l.length < 2 || l.length > n.length + 2 || line.length > 80) return false;
  return l[0] === n[0] && l.includes(n[n.length - 1]);
}

/** After "Thanks,": a name, a job title or nothing. A sentence means the message goes on. */
function signsOff(after: string | undefined): boolean {
  return after === undefined || words(after).length <= 2 || (words(after).length <= 6 && !/[.?!:]$/.test(after));
}

/** `text` up to the signature of `name`, or all of it when nothing would be left. */
export function withoutSignature(text: string, name = ""): string {
  const lines = text.split("\n");
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const starts = /^(?:--|__+|\u2014)$/.test(line) || SENT_FROM.test(line) || (CLOSING.test(line) && signsOff(lines.slice(i + 1).map((l) => l.trim()).find(Boolean))) || isNameLine(line, name);
    if (!starts) continue;
    const kept = lines.slice(0, i).join("\n").trim();
    if (kept) return kept;
  }
  return text;
}
