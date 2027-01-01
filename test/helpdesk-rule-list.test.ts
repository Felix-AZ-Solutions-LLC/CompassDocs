// What the rule list says (1.40.0, components/helpdesk/desk/settings/rule-list):
// each rule in a sentence that names who, what and which words, whether it
// ran, where its words are read, and a person who isn't in the team.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/helpdesk-rule-list.test.ts

import { test } from "node:test";
import assert from "node:assert/strict";
import { keywordHelp, notInTeam, placeAmong, ruleRunWords, ruleSentence } from "../src/components/helpdesk/desk/settings/rule-list";

test("a rule is a sentence with its people and its words", () => {
  const s = ruleSentence({ when: "A ticket is created", if: ["the team is IT", 'it mentions "vpn" or "wifi"'], then: ["move it to Network", "assign it to Jon Berg", "notify the team"] });
  assert.equal(`${s.when} ${s.then}`, 'When a ticket is created, if the team is IT and it mentions "vpn" or "wifi", then move it to Network, assign it to Jon Berg and notify the team.');
  const any = ruleSentence({ when: "A ticket is created", if: ["any ticket"], then: ["notify the owner"] });
  assert.equal(`${any.when} ${any.then}`, "When a ticket is created, then notify the owner.");
});

test("whether it ran", () => {
  assert.equal(ruleRunWords({ week: 12, last_at: "2027-01-01T10:00:00Z" }), "Ran 12 times in the last 7 days");
  assert.equal(ruleRunWords({ week: 1, last_at: "2027-01-01T10:00:00Z" }), "Ran once in the last 7 days");
  assert.equal(ruleRunWords({ week: 0, last_at: "2026-11-01T10:00:00Z" }), "Not in the last 7 days");
  assert.equal(ruleRunWords({ week: 0, last_at: null }), "Hasn't run yet");
});

test("the word help matches when the rule runs", () => {
  assert.match(keywordHelp("requester_message"), /the message they just sent/);
  assert.match(keywordHelp("ticket_created"), /opened the ticket\. /);
  assert.match(keywordHelp("sla_breached"), /not in later ones/);
});

test("a person outside the team is said before saving; one who works every team isn't", () => {
  const team = { id: 4, name: "Payroll" };
  assert.match(notInTeam({ name: "Jon Berg", team_ids: [2], all_teams: false }, team)!, /^Jon Berg isn't in Payroll/);
  assert.equal(notInTeam({ name: "Jon Berg", team_ids: [4], all_teams: false }, team), null);
  assert.equal(notInTeam({ name: "Ada", team_ids: [], all_teams: true }, team), null);
  assert.equal(notInTeam({ name: "Jon Berg", team_ids: [2], all_teams: false }, undefined), null, "no move, no team to miss");
});

test("a position among rules of other departments is the next place of one's own", () => {
  const all = [1, 2, 3, 4, 5];
  assert.equal(placeAmong(all, all, 4), 3);
  assert.equal(placeAmong([1, 3, 5], all, 2), 1, "2 is someone else's: the next is 3");
  assert.equal(placeAmong([1, 3], all, 5), 1, "past the last of one's own");
});
