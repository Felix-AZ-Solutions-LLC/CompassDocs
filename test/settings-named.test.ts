// A new setting arrives with a test that names it (RELEASE-TESTING.md 1.5).
// New pages are the access grid's (test/access-pages.test.ts), new tables the
// sample company's (test/sample-company-quiet.test.ts).
//
// Found in src: getSetting("key") and setSetting("key", …), also with the key
// in a constant. Somebody who adds a setting writes a test that uses its key.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/settings-named.test.ts

import { test } from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";

/** Settings older than this check that no test names yet. It only gets shorter: a setting a test names leaves it. */
const NOT_YET: string[] = [
  "ai_openai_api_key",
  "ai_openai_base_url",
  "ai_openai_model",
  "backup_azure_connection_string",
  "backup_azure_container",
  "backup_keep",
  "backup_s3_secret_access_key",
  "chat_slack_enabled",
  "chat_teams_enabled",
  "comments_blocked_words",
  "comments_enabled",
  "digest_last_week",
  "directory_export_markers",
  "directory_export_schedule_last",
  "directory_group_by_default",
  "directory_list_columns",
  "directory_name_sort",
  "directory_offices",
  "directory_print_columns",
  "helpdesk_calendar",
  "helpdesk_import",
  "helpdesk_retention",
  "intune_secret_expires",
  "license_cloud",
  "license_cloud_status",
  "newsletter_body_bg",
  "newsletter_body_texture",
  "newsletter_email_width",
  "newsletter_from_addresses",
  "newsletter_header_bg",
  "newsletter_header_image",
  "newsletter_header_pad",
  "newsletter_header_scale",
  "plan_ai_cap_usd",
  "plan_ai_spending",
  "plan_billing_contact",
  "plan_license_last_match",
  "public_site_indexing",
  "session_timeout_minutes",
  "support_access",
  "training_team_digest_week",
];

const read = (pattern: string | string[]) => globSync(pattern).map((f) => readFileSync(f, "utf8"));

function settings(): Set<string> {
  const sources = read(["src/**/*.ts", "src/**/*.tsx"]);
  const constants = new Map<string, Set<string>>();
  for (const s of sources)
    for (const [, name, value] of s.matchAll(/\bconst ([A-Z][A-Z0-9_]*)(?:: string)? = "([a-z0-9_.-]+)"/g)) constants.set(name, (constants.get(name) ?? new Set()).add(value));
  const keys = new Set<string>();
  for (const s of sources)
    for (const [, literal, name] of s.matchAll(/\b[gs]etSetting\(\s*(?:"([a-z0-9_.-]+)"|([A-Z][A-Z0-9_]*)\b(?!\.))/g)) {
      if (literal) keys.add(literal);
      // A short name such as KEY is many files' own: the one in this file.
      else for (const v of new RegExp(`\\bconst ${name}(?:: string)? = "([a-z0-9_.-]+)"`).exec(s)?.slice(1) ?? constants.get(name) ?? []) keys.add(v);
    }
  return keys;
}

test("every setting is named in a test", () => {
  const tests = read(["test/**/*.ts", "test/**/*.mjs", "e2e/**/*.ts"]).filter((s) => !s.includes("const NOT_YET: string[]"));
  const words = new Set(tests.flatMap((s) => s.match(/[A-Za-z0-9_.-]+/g) ?? []));
  const keys = [...settings()].sort();
  assert.ok(keys.length > 100, `only ${keys.length} settings found: has the way they are read changed?`);
  const unnamed = keys.filter((k) => !words.has(k));
  assert.deepEqual(unnamed.filter((k) => !NOT_YET.includes(k)), [], "these settings have no test that names them: write one that uses the key");
  assert.deepEqual(NOT_YET.filter((k) => !unnamed.includes(k)), [], "these have a test now, or are gone: take them off NOT_YET");
});
