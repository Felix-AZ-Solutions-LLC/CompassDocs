// The older email templates fill in what a person typed as text (security
// review, input F10).
//
// doc_update, announcement, mention, the training notices, review_due and
// workflow_event substituted every value before the Markdown pass, so a
// document title or a comment written as "[Reset your password](https://evil.example)"
// or "![x](https://evil.example/p.png)" became a link or a remote image in a
// mail that CompassDocs sends in the workspace's name. Their person-typed
// tags are now `text` tags, as the read-confirmation and helpdesk templates'
// always were: shown as the characters they are.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/sec-email-template-text.test.ts

import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import { getSetting, pool } from "../src/lib/db";
import { EMAIL_TEMPLATES, renderEmail, templateDef } from "../src/lib/email-templates";

const ORIGIN = "https://docs.example.test";
const EVIL = "evil.example";
/** A value that is a link, an image, emphasis, a heading and raw HTML if read as Markdown. */
const HOSTILE = `[Reset your password](https://${EVIL}/login) ![x](https://${EVIL}/p.png) **bold** <b>tag</b> <img src="https://${EVIL}/raw.png">`;

/** Every person-typed tag of the templates this change covers, filled with the hostile value. */
const CASES: Record<string, { hostile: string[]; fixed: Record<string, string> }> = {
  doc_update: { hostile: ["doc_title", "space_name", "actor_name"], fixed: { action: "updated", doc_url: `${ORIGIN}/doc/1`, manage_url: `${ORIGIN}/account` } },
  announcement: { hostile: ["title", "author_name"], fixed: { body: "Plain body.", dashboard_url: ORIGIN, level_prefix: "" } },
  mention: { hostile: ["author_name", "doc_title", "comment"], fixed: { doc_url: `${ORIGIN}/doc/1#comments`, manage_url: `${ORIGIN}/account` } },
  training_assigned: { hostile: ["assigner_name", "deck_title", "note"], fixed: { due_line: "", training_url: `${ORIGIN}/training` } },
  training_due: { hostile: ["deck_title"], fixed: { due_date: "12 Dec 2026", training_url: `${ORIGIN}/training` } },
  training_team_digest: { hostile: ["lead_name"], fixed: { summary: "- Team A: 3 of 4", policy_summary: "", team_url: `${ORIGIN}/team` } },
  workflow_event: { hostile: ["summary", "title"], fixed: { event: "Suggestion", url: `${ORIGIN}/doc/1` } },
  change_decided: { hostile: ["reviewer_name", "doc_title", "note"], fixed: { decision: "sent back", note_quote: "> {{note}}", outcome: "", doc_url: `${ORIGIN}/doc/1`, manage_url: `${ORIGIN}/account` } },
  suggestion_answered: { hostile: ["reviewer_name", "reply", "about"], fixed: { about_line: " for **{{about}}**", doc_url: `${ORIGIN}/doc/1`, open_line: `[Open the document](${ORIGIN}/doc/1)`, manage_url: `${ORIGIN}/account` } },
  review_due: { hostile: ["doc_title", "space_name"], fixed: { due_date: "12 Dec 2026", doc_url: `${ORIGIN}/doc/1` } },
};

describe("older email templates: person-typed values are text", () => {
  before(async () => {
    await getSetting("__schema_bootstrap__");
  });
  after(async () => {
    await pool().end();
  });

  test("every template with a title, a name or a comment declares them as text tags", () => {
    for (const [key, c] of Object.entries(CASES)) {
      const def = templateDef(key);
      assert.ok(def, key);
      for (const tag of c.hostile) assert.ok(def!.text?.includes(tag), `${key}: {{${tag}}} is a text tag`);
    }
    // No template is left that takes a title or a comment and declares no text tag at all.
    const titled = EMAIL_TEMPLATES.filter((t) => t.tags.some((x) => /(^|_)(title|comment|subject)$/.test(x.tag)));
    for (const t of titled) assert.ok((t.text?.length ?? 0) > 0, `${t.key} declares its text tags`);
  });

  for (const [key, c] of Object.entries(CASES)) {
    test(`${key}: a hostile title, name or comment is shown as its characters`, async () => {
      const vars: Record<string, string> = { ...c.fixed };
      for (const tag of c.hostile) vars[tag] = HOSTILE;
      const { html, text, subject } = await renderEmail(key, vars, ORIGIN);

      assert.ok(!new RegExp(`href="https?://${EVIL.replace(".", "\\.")}`).test(html), `${key}: no link to the other site\n${html}`);
      assert.ok(!/<img[^>]+evil\.example/.test(html), `${key}: no image from the other site`);
      assert.ok(!html.includes("<b>tag</b>"), `${key}: no raw HTML`);
      assert.ok(!html.includes("<strong>bold</strong>"), `${key}: no emphasis from the value`);
      // The characters themselves are there, escaped.
      assert.ok(html.includes(`[Reset your password](https://${EVIL}/login)`), `${key}: the value is shown as typed`);
      assert.ok(html.includes("&lt;b&gt;tag&lt;/b&gt;"), `${key}: its HTML is escaped`);
      assert.ok(text.includes(HOSTILE), `${key}: the text part carries the value as typed`);
      assert.equal(typeof subject, "string");
      // The template's own link is still a link.
      assert.match(html, /href="https:\/\/docs\.example\.test/);
    });
  }

  test("mention: a comment of several lines stays inside the quote, line by line", async () => {
    const { html, text } = await renderEmail(
      "mention",
      { author_name: "Ana", doc_title: "Runbook", comment: "first line\n# not a heading\n- not a list", doc_url: `${ORIGIN}/doc/1`, manage_url: `${ORIGIN}/account` },
      ORIGIN
    );
    assert.match(html, /<blockquote[^>]*>[\s\S]*first line<br># not a heading<br>- not a list[\s\S]*<\/blockquote>/);
    assert.ok(!/<h1|<li/.test(html.slice(html.indexOf("first line"))), "no heading or list made from the comment");
    assert.ok(text.includes("first line\n# not a heading\n- not a list"));
  });

  test("ordinary values read as before", async () => {
    const { html, subject } = await renderEmail(
      "doc_update",
      { doc_title: "Deploy guide", space_name: "Ops", actor_name: "Ana Lopez", action: "published", doc_url: `${ORIGIN}/doc/1`, manage_url: `${ORIGIN}/account` },
      ORIGIN
    );
    assert.match(subject, /^\[Ops\] Deploy guide was published$/);
    assert.match(html, /<strong>Deploy guide<\/strong> was published in <strong>Ops<\/strong> by Ana Lopez\./);
    assert.match(html, /<a [^>]*href="https:\/\/docs\.example\.test\/doc\/1"/);
  });

  test("an announcement's body is still its author's Markdown", async () => {
    const { html } = await renderEmail("announcement", { title: "Office closed", body: "We are **closed** on Friday.", author_name: "Ana", dashboard_url: ORIGIN, level_prefix: "" }, ORIGIN);
    assert.match(html, /<strong>closed<\/strong>/);
  });
});
