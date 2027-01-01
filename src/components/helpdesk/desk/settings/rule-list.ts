// What the rule list says about a rule (1.40.0), apart from the page so it can
// be tested without one. The words come from the server (lib/helpdesk/
// automations automationsInWords): the same ones the draft review shows.

import type { HdAutomationEvent } from "@/lib/helpdesk/types";

export interface RuleWords {
  when: string;
  if: string[];
  then: string[];
}

export interface RuleRuns {
  week: number;
  last_at: string | null;
  last_ticket: number | null;
  couldnt_week: number;
  couldnt: { at: string; ticket: number | null; reason: string } | null;
}

const lower = (t: string) => (/^[A-Z][a-z ]/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t);
const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** "When a ticket is created, if the team is IT and it mentions "vpn"," and "then move it to Payroll and notify the owner." */
export function ruleSentence(w: RuleWords): { when: string; then: string } {
  const any = w.if.length === 1 && w.if[0] === "any ticket";
  return {
    when: `When ${lower(w.when)}${any || !w.if.length ? "" : `, if ${list(w.if)}`},`,
    then: w.then.length ? `then ${list(w.then)}.` : "then nothing.",
  };
}

/** How often it ran lately; where and when it last did is beside it. */
export function ruleRunWords(r: Pick<RuleRuns, "week" | "last_at">): string {
  if (r.week) return `Ran ${r.week === 1 ? "once" : r.week === 2 ? "twice" : `${r.week} times`} in the last 7 days`;
  return r.last_at ? "Not in the last 7 days" : "Hasn't run yet";
}

/** Where the words a rule looks for are read, which depends on when it runs (1.40.0). */
export function keywordHelp(event: HdAutomationEvent): string {
  const where =
    event === "requester_message"
      ? "In the subject or the message they just sent."
      : event === "ticket_created"
        ? "In the subject or the message that opened the ticket."
        : "In the subject or the message that opened the ticket, not in later ones.";
  return `${where} One a line, or with commas between. Whole words, any case.`;
}

/** The rule's person can't be given the team's tickets: said before it is saved. */
export function notInTeam(person: { name: string; team_ids: number[]; all_teams: boolean } | undefined, team: { id: number; name: string } | undefined): string | null {
  if (!person || !team || person.all_teams || person.team_ids.includes(team.id)) return null;
  return `${person.name} isn't in ${team.name}, so the rule would move the ticket and leave ${person.name} out. Pick someone in ${team.name}, or add ${person.name} to it.`;
}

/**
 * Which place among the rules this person manages the list's position `to` (from 1) is. They swap places only among
 * themselves, so a position held by someone else's rule means the next one of theirs.
 */
export function placeAmong(mine: readonly number[], all: readonly number[], to: number): number {
  const slots = mine.map((id) => all.indexOf(id)).sort((a, b) => a - b);
  const at = slots.findIndex((s) => s + 1 >= to);
  return at < 0 ? slots.length - 1 : at;
}
