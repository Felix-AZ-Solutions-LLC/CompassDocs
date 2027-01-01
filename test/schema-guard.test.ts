// guardAddColumns and guardCreateIndexes (1.10.1): every every-boot `ADD
// COLUMN IF NOT EXISTS` and `CREATE [UNIQUE] INDEX IF NOT EXISTS` in
// SCHEMA_SQL becomes a catalog lookup first, so a later boot takes no lock
// on a table whose columns and indexes already exist. Pure string tests,
// plus one that reads the real SCHEMA_SQL out of src/lib/db.ts and proves
// nothing is left unguarded; the double-boot check in test/ack-boot.test.ts
// runs the rewritten schema against Postgres.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { guardAddColumns, guardCreateIndexes } from "../src/lib/db";
import { HD_ROLES_SCHEMA } from "../src/lib/helpdesk/roles-schema";
import { HD_CALENDARS_SCHEMA } from "../src/lib/helpdesk/calendars-schema";
import { HD_INTAKE_SCHEMA } from "../src/lib/helpdesk/intake-schema";
import { HD_ASSIGNMENT_SCHEMA } from "../src/lib/helpdesk/assignment-schema";
import { EMAIL_PARTS_SCHEMA } from "../src/lib/email-parts-schema";
import { NOTIFY_POLICY_SCHEMA } from "../src/lib/notify-policy-schema";
import { SUPPORT_SCHEMA, WORKSPACE_EXPORT_SCHEMA } from "../src/lib/support-schema";
import { PLAN_SCHEMA } from "../src/lib/plan-schema";
import { HD_ANALYTICS_SCHEMA } from "../src/lib/helpdesk/analytics/schema";
import { HD_MERGE_SCHEMA } from "../src/lib/helpdesk/merge-schema";
import { HD_PRESENCE_SCHEMA } from "../src/lib/helpdesk/presence-schema";
import { HD_SAVED_VIEWS_SCHEMA } from "../src/lib/helpdesk/saved-views-schema";
import { HD_IMPORT_SCHEMA } from "../src/lib/helpdesk/import-schema";
import { HD_PORTAL_SCHEMA } from "../src/lib/helpdesk/portal-schema";
import { HD_DRAFTS_SCHEMA } from "../src/lib/helpdesk/drafts-schema";
import { FILE_REQUESTS_SCHEMA } from "../src/lib/file-requests-schema";
import { ATTACHMENT_FILES_SCHEMA } from "../src/lib/attachment-files-schema";
import { SPACES_SCHEMA } from "../src/lib/spaces-schema";
import { HANDBOOKS_SCHEMA } from "../src/lib/handbooks-schema";
import { NEWS_SCHEMA } from "../src/lib/news-schema";
import { DIRECTORY_FINDING_SCHEMA } from "../src/lib/directory-finding-schema";
import { SETTINGS_HOME_SCHEMA } from "../src/lib/settings-home-schema";
import { HD_SLA_PAUSE_SCHEMA } from "../src/lib/helpdesk/sla-pause-schema";
import { HD_RETENTION_SCHEMA } from "../src/lib/helpdesk/retention-schema";
import { HD_CC_SCHEMA } from "../src/lib/helpdesk/cc-schema";
import { HD_RECURRING_SCHEMA } from "../src/lib/helpdesk/recurring-schema";
import { HD_TIME_SCHEMA } from "../src/lib/helpdesk/time-schema";
import { HD_CANNED_SCHEMA } from "../src/lib/helpdesk/canned-schema";
import { HD_SKILLS_SCHEMA } from "../src/lib/helpdesk/skills-schema";
import { HD_CHECKLISTS_SCHEMA } from "../src/lib/helpdesk/checklists-schema";
import { HD_INCIDENTS_SCHEMA } from "../src/lib/helpdesk/incidents-schema";
import { HD_WHATS_NEW_SCHEMA } from "../src/lib/helpdesk/whats-new-schema";
import { HD_IMPORT_CHECK_SCHEMA } from "../src/lib/helpdesk/import-check-schema";
import { HD_STATUS_TEAMS_SCHEMA } from "../src/lib/helpdesk/status-teams-schema";
import { HD_ASSETS_SCHEMA } from "../src/lib/helpdesk/assets-schema";
import { HD_INTUNE_SCHEMA } from "../src/lib/helpdesk/intune-schema";
import { HD_HELP_CENTRE_SCHEMA } from "../src/lib/helpdesk/help-centre-schema";
import { HD_CHAT_SCHEMA } from "../src/lib/helpdesk/chat-schema";
import { HD_RECYCLE_BIN_SCHEMA } from "../src/lib/helpdesk/recycle-bin-schema";
import { HD_APPEARANCE_SCHEMA } from "../src/lib/helpdesk/appearance-schema";
import { HD_API_SCHEMA } from "../src/lib/helpdesk/api-schema";
import { HD_SHARE_SCHEMA } from "../src/lib/helpdesk/share-schema";
import { HD_CLAUDE_SCHEMA } from "../src/lib/helpdesk/claude-schema";
import { HD_MAILBOXES_SCHEMA } from "../src/lib/helpdesk/mailboxes-schema";
import { HD_M365_MAIL_SCHEMA } from "../src/lib/helpdesk/m365-mail-schema";
import { HD_SOLVE_REQUIREMENTS_SCHEMA } from "../src/lib/helpdesk/solve-requirements-schema";
import { HD_CATEGORIES_SCHEMA } from "../src/lib/helpdesk/categories-schema";
import { HD_DESK_CALENDAR_SCHEMA } from "../src/lib/helpdesk/desk-calendar-schema";
import { HD_CUSTOM_FIELDS_SCHEMA } from "../src/lib/helpdesk/custom-fields-schema";
import { HD_EMAIL_HTML_SCHEMA } from "../src/lib/helpdesk/email-html-schema";
import { HD_LIVE_SCHEMA } from "../src/lib/helpdesk/live-schema";
import { HD_REPLY_LOCK_SCHEMA } from "../src/lib/helpdesk/reply-lock-schema";
import { HD_CONTACT_SCHEMA } from "../src/lib/helpdesk/contact-schema";
import { DIAG_SCHEMA } from "../src/lib/diag/schema";
import { HD_UNDO_SEND_SCHEMA } from "../src/lib/helpdesk/undo-send-schema";
import { HD_DELETED_SETTINGS_SCHEMA } from "../src/lib/helpdesk/deleted-settings-schema";
import { HD_STEPS_SCHEMA } from "../src/lib/helpdesk/steps-schema";
import { HD_STEPS_LIVE_SCHEMA } from "../src/lib/helpdesk/steps-live-schema";
import { HD_WORKFLOW_START_SCHEMA } from "../src/lib/helpdesk/workflow-start-schema";
import { HD_DESK_DEPARTMENTS_SCHEMA } from "../src/lib/helpdesk/desk-departments-schema";
import { HD_AUTOMATION_RUNS_SCHEMA } from "../src/lib/helpdesk/automation-runs-schema";
import { HD_ASKING_SCHEMA } from "../src/lib/helpdesk/asking-schema";
import { HD_AUTOMATION_BODY_SCHEMA } from "../src/lib/helpdesk/automation-body-schema";

/** The schema blocks db.ts interpolates into SCHEMA_SQL (1.19.0). */
const INTERPOLATED: Record<string, string> = {
  HD_ROLES_SCHEMA,
  HD_CALENDARS_SCHEMA,
  HD_INTAKE_SCHEMA,
  HD_ASSIGNMENT_SCHEMA,
  HD_ANALYTICS_SCHEMA,
  EMAIL_PARTS_SCHEMA,
  NOTIFY_POLICY_SCHEMA,
  SUPPORT_SCHEMA,
  WORKSPACE_EXPORT_SCHEMA,
  PLAN_SCHEMA,
  HD_MERGE_SCHEMA,
  HD_PRESENCE_SCHEMA,
  HD_SAVED_VIEWS_SCHEMA,
  HD_IMPORT_SCHEMA,
  HD_PORTAL_SCHEMA,
  HD_DRAFTS_SCHEMA,
  FILE_REQUESTS_SCHEMA,
  ATTACHMENT_FILES_SCHEMA,
  SPACES_SCHEMA,
  HANDBOOKS_SCHEMA,
  NEWS_SCHEMA,
  DIRECTORY_FINDING_SCHEMA,
  SETTINGS_HOME_SCHEMA,
  HD_SLA_PAUSE_SCHEMA,
  HD_RETENTION_SCHEMA,
  HD_CC_SCHEMA,
  HD_RECURRING_SCHEMA,
  HD_TIME_SCHEMA,
  HD_CANNED_SCHEMA,
  HD_SKILLS_SCHEMA,
  HD_CHECKLISTS_SCHEMA,
  HD_INCIDENTS_SCHEMA,
  HD_WHATS_NEW_SCHEMA,
  HD_IMPORT_CHECK_SCHEMA,
  HD_STATUS_TEAMS_SCHEMA,
  HD_ASSETS_SCHEMA,
  HD_INTUNE_SCHEMA,
  HD_HELP_CENTRE_SCHEMA,
  HD_CHAT_SCHEMA,
  HD_RECYCLE_BIN_SCHEMA,
  HD_APPEARANCE_SCHEMA,
  HD_API_SCHEMA,
  HD_SHARE_SCHEMA,
  HD_CLAUDE_SCHEMA,
  HD_MAILBOXES_SCHEMA,
  HD_M365_MAIL_SCHEMA,
  HD_SOLVE_REQUIREMENTS_SCHEMA,
  HD_CATEGORIES_SCHEMA,
  HD_DESK_CALENDAR_SCHEMA,
  HD_CUSTOM_FIELDS_SCHEMA,
  HD_EMAIL_HTML_SCHEMA,
  HD_LIVE_SCHEMA,
  HD_REPLY_LOCK_SCHEMA,
  HD_UNDO_SEND_SCHEMA,
  HD_CONTACT_SCHEMA,
  DIAG_SCHEMA,
  HD_WORKFLOW_START_SCHEMA,
  HD_STEPS_SCHEMA,
  HD_STEPS_LIVE_SCHEMA,
  HD_DELETED_SETTINGS_SCHEMA,
  HD_DESK_DEPARTMENTS_SCHEMA,
  HD_AUTOMATION_BODY_SCHEMA,
  HD_ASKING_SCHEMA,
  HD_AUTOMATION_RUNS_SCHEMA,
};

const COLUMN_PREDICATE = (table: string, column: string) =>
  `SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass('${table}') AND attname = '${column}' AND attnum > 0 AND NOT attisdropped`;

/** The schema template literal as the running code sees it, read from the source. */
function realSchemaSql(): string {
  const src = readFileSync(path.join(process.cwd(), "src", "lib", "db.ts"), "utf8");
  const start = src.indexOf("const SCHEMA_SQL = `");
  assert.ok(start >= 0, "SCHEMA_SQL is declared in src/lib/db.ts");
  const open = src.indexOf("`", start) + 1;
  const close = src.indexOf("\n`;", open);
  assert.ok(close > open, "the template literal closes");
  // Substitute the interpolated blocks, as the template literal does at run time.
  return src.slice(open, close).replace(/\$\{(\w+)\}/g, (m, name: string) => {
    assert.ok(name in INTERPOLATED, `the test knows the interpolated block ${m}`);
    return INTERPOLATED[name];
  });
}

/** Lines of SQL that are not `--` comments. */
function codeLines(sql: string): string[] {
  return sql.split("\n").filter((l) => !l.trim().startsWith("--"));
}

/** The schema's top-level statements: split on `;` outside dollar quotes ($$ and $fn$ alike). */
function topLevelStatements(sql: string): string[] {
  const out: string[] = [];
  let cur = "";
  let tag: string | null = null;
  for (let i = 0; i < sql.length; i++) {
    const m = /^\$\w*\$/.exec(sql.slice(i, i + 40));
    if (m && (tag === null || m[0] === tag)) {
      tag = tag === null ? m[0] : null;
      cur += m[0];
      i += m[0].length - 1;
      continue;
    }
    const c = sql[i];
    if (c === ";" && tag === null) {
      if (cur.trim()) out.push(cur.trim());
      cur = "";
      continue;
    }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

test("rewrites a one-line add into a guarded block with the same definition", () => {
  const out = guardAddColumns(`  ALTER TABLE users ADD COLUMN IF NOT EXISTS theme text NOT NULL DEFAULT 'system';\n`);
  assert.equal(
    out.trim(),
    `DO $$ BEGIN IF NOT EXISTS (${COLUMN_PREDICATE("users", "theme")}) THEN ALTER TABLE users ADD COLUMN theme text NOT NULL DEFAULT 'system'; END IF; END $$;`
  );
});

test("handles a definition that wraps onto the next line and keeps references and casts", () => {
  const out = guardAddColumns(
    `ALTER TABLE api_tokens ADD COLUMN IF NOT EXISTS\n    scopes jsonb NOT NULL DEFAULT '["read","write"]'::jsonb;\n` +
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS\n    directory_person_id integer REFERENCES directory_people(id) ON DELETE SET NULL;`
  );
  assert.match(out, /attname = 'scopes' AND attnum > 0 AND NOT attisdropped\) THEN ALTER TABLE api_tokens ADD COLUMN scopes jsonb NOT NULL DEFAULT '\["read","write"\]'::jsonb; END IF;/);
  assert.match(out, /attname = 'directory_person_id' AND attnum > 0 AND NOT attisdropped\) THEN ALTER TABLE users ADD COLUMN directory_person_id integer REFERENCES directory_people\(id\) ON DELETE SET NULL; END IF;/);
  assert.equal((out.match(/ADD COLUMN IF NOT EXISTS/g) ?? []).length, 0);
});

test("handles a line break between the table name and ADD (the directory_people pair)", () => {
  const out = guardAddColumns(
    `  ALTER TABLE directory_people\n    ADD COLUMN IF NOT EXISTS assistant_id integer REFERENCES directory_people(id) ON DELETE SET NULL;\n` +
      `  ALTER TABLE directory_people\n    ADD COLUMN IF NOT EXISTS custom jsonb NOT NULL DEFAULT '{}'::jsonb;\n`
  );
  assert.equal((out.match(/ADD COLUMN IF NOT EXISTS/g) ?? []).length, 0, "both are rewritten");
  assert.match(out, /to_regclass\('directory_people'\) AND attname = 'assistant_id'[^;]*\) THEN ALTER TABLE directory_people ADD COLUMN assistant_id integer REFERENCES directory_people\(id\) ON DELETE SET NULL; END IF;/);
  assert.match(out, /to_regclass\('directory_people'\) AND attname = 'custom'[^;]*\) THEN ALTER TABLE directory_people ADD COLUMN custom jsonb NOT NULL DEFAULT '\{\}'::jsonb; END IF;/);
});

test("leaves everything else alone", () => {
  const sql = `CREATE TABLE IF NOT EXISTS t (id int);\nDO $$ BEGIN IF NOT EXISTS (SELECT 1) THEN ALTER TABLE t ADD COLUMN c int; END IF; END $$;\nDO $$ BEGIN IF to_regclass('i') IS NULL THEN CREATE INDEX i ON t(id); END IF; END $$;`;
  assert.equal(guardAddColumns(sql), sql);
  assert.equal(guardCreateIndexes(sql), sql);
});

test("rewrites a one-line CREATE INDEX IF NOT EXISTS into a to_regclass block", () => {
  const out = guardCreateIndexes(`  CREATE INDEX IF NOT EXISTS idx_documents_space ON documents(space_id);\n`);
  assert.equal(
    out.trim(),
    "DO $$ BEGIN IF to_regclass('idx_documents_space') IS NULL THEN CREATE INDEX idx_documents_space ON documents(space_id); END IF; END $$;"
  );
});

test("keeps UNIQUE, a definition that spans lines, USING gin(...) and a WHERE predicate", () => {
  const out = guardCreateIndexes(
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_ra_user_space\n    ON role_assignments (user_id, role_id, space_id) WHERE user_id IS NOT NULL AND scope_type = 'space';\n` +
      `CREATE INDEX IF NOT EXISTS idx_documents_search ON documents USING gin(search);\n` +
      `CREATE INDEX IF NOT EXISTS idx_directory_name_lower\n    ON directory_people(lower(name) text_pattern_ops);\n` +
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_training_snapshots_monthly\n    ON training_snapshots(period) WHERE kind = 'monthly';`
  );
  assert.equal((out.match(/INDEX IF NOT EXISTS/g) ?? []).length, 0);
  assert.match(
    out,
    /IF to_regclass\('idx_ra_user_space'\) IS NULL THEN CREATE UNIQUE INDEX idx_ra_user_space ON role_assignments \(user_id, role_id, space_id\) WHERE user_id IS NOT NULL AND scope_type = 'space'; END IF;/
  );
  assert.match(out, /IF to_regclass\('idx_documents_search'\) IS NULL THEN CREATE INDEX idx_documents_search ON documents USING gin\(search\); END IF;/);
  assert.match(out, /THEN CREATE INDEX idx_directory_name_lower ON directory_people\(lower\(name\) text_pattern_ops\); END IF;/);
  assert.match(out, /THEN CREATE UNIQUE INDEX idx_training_snapshots_monthly ON training_snapshots\(period\) WHERE kind = 'monthly'; END IF;/);
  assert.equal((out.match(/DO \$\$ BEGIN/g) ?? []).length, 4, "one block per statement");
});

test("the real schema: no ADD COLUMN IF NOT EXISTS or CREATE INDEX IF NOT EXISTS survives outside a comment", () => {
  const schema = realSchemaSql();
  const before = codeLines(schema).join("\n");
  const adds = (before.match(/ADD COLUMN IF NOT EXISTS/g) ?? []).length;
  const indexes = (before.match(/INDEX IF NOT EXISTS/g) ?? []).length;
  assert.ok(adds > 90, `the schema carries the ADD COLUMN statements the guard exists for (${adds})`);
  assert.ok(indexes > 40, `and the CREATE INDEX statements (${indexes})`);

  const after = codeLines(guardCreateIndexes(guardAddColumns(schema))).join("\n");
  assert.equal((after.match(/ADD COLUMN IF NOT EXISTS/g) ?? []).length, 0, "every ADD COLUMN is guarded");
  assert.equal((after.match(/INDEX IF NOT EXISTS/g) ?? []).length, 0, "every CREATE INDEX is guarded");
  assert.equal((after.match(/THEN ALTER TABLE \w+ ADD COLUMN /g) ?? []).length, adds, "one block per ADD COLUMN");
  assert.equal((after.match(/THEN CREATE (UNIQUE )?INDEX \w+ ON /g) ?? []).length, indexes, "one block per CREATE INDEX");
  // No guarded block swallowed a comment or a neighbour: every generated
  // block is one line that ends where it should.
  for (const line of after.split("\n")) {
    if (!line.includes("END IF; END $$;")) continue;
    if (!/^DO \$\$ BEGIN IF /.test(line.trim())) continue;
    assert.ok(!line.includes("--"), `no comment inside a generated block: ${line.slice(0, 120)}`);
    assert.equal((line.match(/DO \$\$ BEGIN/g) ?? []).length, 1, `one block per line: ${line.slice(0, 120)}`);
  }
  // The statements the old guard missed (a line break before ADD) are gone.
  assert.doesNotMatch(after, /ALTER TABLE directory_people\s+ADD COLUMN IF NOT EXISTS/);
});

test("the real schema: every top-level statement is one that takes no lock on an up-to-date table", () => {
  // What a boot against an up-to-date database may run at the top level:
  // CREATE TABLE IF NOT EXISTS (a notice, no lock, when the table exists),
  // a DO block whose DDL is behind a catalog lookup (ADD COLUMN, CREATE
  // INDEX, the trigger, the FK swap, SET DEFAULT), CREATE OR REPLACE
  // FUNCTION (locks the function, not a table), DROP INDEX IF EXISTS on an
  // index that was dropped long ago (a notice, no lock), and DML (a row
  // lock, never a table lock). An ALTER TABLE, DROP TRIGGER, CREATE TRIGGER
  // or CREATE INDEX at the top level is a lock on every boot, and fails here.
  const statements = topLevelStatements(codeLines(guardCreateIndexes(guardAddColumns(realSchemaSql()))).join("\n"));
  assert.ok(statements.length > 200, `the schema has its statements (${statements.length})`);
  const ALLOWED = [
    /^CREATE TABLE IF NOT EXISTS \w+ \(/,
    /^DO \$\$ BEGIN[\s\S]*END \$\$$/,
    /^CREATE OR REPLACE FUNCTION \w+\(\)/,
    /^DROP INDEX IF EXISTS \w+$/,
    /^CREATE SEQUENCE IF NOT EXISTS \w+/,
    /^UPDATE \w+/,
  ];
  const offending = statements.filter((s) => !ALLOWED.some((re) => re.test(s)));
  assert.deepEqual(
    offending.map((s) => s.slice(0, 100)),
    [],
    "no top-level ALTER TABLE, CREATE INDEX, DROP TRIGGER or CREATE TRIGGER survives"
  );
  // And the every-boot statements closed in 1.10.1 are inside guarded blocks.
  const blocks = statements.filter((s) => /^DO \$\$/.test(s));
  const guarded = (needle: RegExp) => blocks.some((b) => needle.test(b));
  assert.ok(guarded(/pg_trigger[\s\S]*CREATE TRIGGER compass_users_ladder_sync/), "the users trigger is guarded on pg_trigger");
  assert.ok(guarded(/pg_attrdef[\s\S]*ALTER TABLE spaces ALTER COLUMN visibility SET DEFAULT/), "the spaces default is guarded on column_default");
  assert.ok(
    guarded(/attnotnull[\s\S]*ALTER TABLE training_completion_history ALTER COLUMN user_id DROP NOT NULL/),
    "the history DROP NOT NULL is guarded on the column"
  );
  assert.ok(
    guarded(/confdeltype = 'n'[\s\S]*ADD CONSTRAINT training_completion_history_user_id_fkey/),
    "the history FK swap is guarded on the constraint's ON DELETE"
  );
  assert.ok(guarded(/attname = 'ack_revision_at'[\s\S]*ADD COLUMN ack_revision_at/), "the marker block looks the column up in pg_attribute");
  assert.ok(guarded(/attname = 'published_by'[\s\S]*ADD COLUMN published_by/), "the provenance block does too");
  assert.ok(!blocks.some((b) => /information_schema\.columns/.test(b)), "no block looks a column up without a schema");
});

test("interpolated schema blocks: one ADD COLUMN per ALTER, so the guard checks each column", () => {
  // guardAddColumns looks up only the first column of a statement: in
  // `ALTER TABLE t ADD COLUMN IF NOT EXISTS a …, ADD COLUMN IF NOT EXISTS b …;`
  // a database that already has `a` would never get `b`.
  for (const stmt of topLevelStatements(codeLines(realSchemaSql()).join("\n"))) {
    if (!/^ALTER TABLE/i.test(stmt)) continue;
    const adds = (stmt.match(/ADD COLUMN/gi) ?? []).length;
    assert.ok(adds <= 1, `split into one ALTER per column: ${stmt.slice(0, 120)}`);
  }
});
