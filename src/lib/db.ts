import { Pool, types } from "pg";
import { RetryingPool } from "./db-retry";
import { HD_ROLES_SCHEMA } from "./helpdesk/roles-schema";
import { HD_CALENDARS_SCHEMA } from "./helpdesk/calendars-schema";
import { EMAIL_PARTS_SCHEMA } from "./email-parts-schema";
import { NOTIFY_POLICY_SCHEMA } from "./notify-policy-schema";
import { SUPPORT_SCHEMA, WORKSPACE_EXPORT_SCHEMA } from "./support-schema";
import { PLAN_SCHEMA } from "./plan-schema";
import { HD_INTAKE_SCHEMA } from "./helpdesk/intake-schema";
import { HD_ANALYTICS_SCHEMA } from "./helpdesk/analytics/schema";
import { HD_ASSIGNMENT_SCHEMA } from "./helpdesk/assignment-schema";
import { HD_CC_SCHEMA } from "./helpdesk/cc-schema";
import { HD_DRAFTS_SCHEMA } from "./helpdesk/drafts-schema";
import { FILE_REQUESTS_SCHEMA } from "./file-requests-schema";
import { ATTACHMENT_FILES_SCHEMA } from "./attachment-files-schema";
import { frontStyle, isFrontStyle } from "./space-front-shared";
import { SPACES_SCHEMA } from "./spaces-schema";
import { SPACE_VIEWS } from "./types";
import { HANDBOOKS_SCHEMA } from "./handbooks-schema";
import { NEWS_SCHEMA } from "./news-schema";
import { DIRECTORY_FINDING_SCHEMA } from "./directory-finding-schema";
import { SETTINGS_HOME_SCHEMA } from "./settings-home-schema";
import { HD_MERGE_SCHEMA } from "./helpdesk/merge-schema";
import { HD_PRESENCE_SCHEMA } from "./helpdesk/presence-schema";
import { HD_SAVED_VIEWS_SCHEMA } from "./helpdesk/saved-views-schema";
import { HD_RECURRING_SCHEMA } from "./helpdesk/recurring-schema";
import { HD_TIME_SCHEMA } from "./helpdesk/time-schema";
import { HD_IMPORT_SCHEMA } from "./helpdesk/import-schema";
import { HD_PORTAL_SCHEMA } from "./helpdesk/portal-schema";
import { HD_ASKING_SCHEMA } from "./helpdesk/asking-schema";
import { HD_SLA_PAUSE_SCHEMA } from "./helpdesk/sla-pause-schema";
import { HD_RETENTION_SCHEMA } from "./helpdesk/retention-schema";
import { HD_SKILLS_SCHEMA } from "./helpdesk/skills-schema";
import { HD_CANNED_SCHEMA } from "./helpdesk/canned-schema";
import { HD_CHECKLISTS_SCHEMA } from "./helpdesk/checklists-schema";
import { HD_INCIDENTS_SCHEMA } from "./helpdesk/incidents-schema";
import { HD_WHATS_NEW_SCHEMA } from "./helpdesk/whats-new-schema";
import { recordRunningVersion } from "./whats-new/state";
import { statusProblems, type StatusProblem } from "./status-problems";
import { HD_IMPORT_CHECK_SCHEMA } from "./helpdesk/import-check-schema";
import { HD_STATUS_TEAMS_SCHEMA } from "./helpdesk/status-teams-schema";
import { HD_ASSETS_SCHEMA } from "./helpdesk/assets-schema";
import { HD_INTUNE_SCHEMA } from "./helpdesk/intune-schema";
import { HD_RECYCLE_BIN_SCHEMA } from "./helpdesk/recycle-bin-schema";
import { HD_HELP_CENTRE_SCHEMA } from "./helpdesk/help-centre-schema";
import { HD_API_SCHEMA } from "./helpdesk/api-schema";
import { HD_CHAT_SCHEMA } from "./helpdesk/chat-schema";
import { HD_APPEARANCE_SCHEMA } from "./helpdesk/appearance-schema";
import { HD_SHARE_SCHEMA } from "./helpdesk/share-schema";
// 1.20.28: earlier field-change lines get their activity-line marker, once (lib/helpdesk/change-lines).
import { migrateChangeLinesInBackground } from "./helpdesk/change-lines";
// 1.39.1: first reply times stored wrong since 1.30.0 are put right (lib/helpdesk/first-reply).
import { repairFirstReplies } from "./helpdesk/first-reply";
import { HD_CLAUDE_SCHEMA } from "./helpdesk/claude-schema";
import { HD_MAILBOXES_SCHEMA } from "./helpdesk/mailboxes-schema";
import { HD_M365_MAIL_SCHEMA } from "./helpdesk/m365-mail-schema";
import { HD_SOLVE_REQUIREMENTS_SCHEMA } from "./helpdesk/solve-requirements-schema";
import { HD_CATEGORIES_SCHEMA } from "./helpdesk/categories-schema";
import { HD_DESK_CALENDAR_SCHEMA } from "./helpdesk/desk-calendar-schema";
import { HD_CUSTOM_FIELDS_SCHEMA } from "./helpdesk/custom-fields-schema";
import { HD_EMAIL_HTML_SCHEMA } from "./helpdesk/email-html-schema";
import { HD_AUTOMATION_BODY_SCHEMA } from "./helpdesk/automation-body-schema";
import { HD_LIVE_SCHEMA } from "./helpdesk/live-schema";
import { HD_REPLY_LOCK_SCHEMA } from "./helpdesk/reply-lock-schema";
import { HD_UNDO_SEND_SCHEMA } from "./helpdesk/undo-send-schema";
import { HD_CONTACT_SCHEMA } from "./helpdesk/contact-schema";
import { DIAG_SCHEMA } from "./diag/schema";
import { HD_DELETED_SETTINGS_SCHEMA } from "./helpdesk/deleted-settings-schema";
import { HD_AUTOMATION_RUNS_SCHEMA } from "./helpdesk/automation-runs-schema";
import { HD_STEPS_LIVE_SCHEMA } from "./helpdesk/steps-live-schema";
import { HD_STEPS_SCHEMA } from "./helpdesk/steps-schema";
import { HD_WORKFLOW_START_SCHEMA, HD_WORKFLOW_STARTERS_SCHEMA } from "./helpdesk/workflow-start-schema";
import { HD_DESK_DEPARTMENTS_SCHEMA } from "./helpdesk/desk-departments-schema";
import { createHash, randomBytes } from "node:crypto";
import { SEED_SPACES, SEED_DOCS } from "./seed-data";
import { hashPassword } from "./password";
import { sealSecret, openSecret, isSealed, getMasterKey, MasterKeyError, noteSealedData } from "./secretbox";
import { separateDatabasePassword, withDatabasePassword } from "./db-url";
import { databaseAuth, entraClientConfig } from "./db-auth";
import { asScope, draftCondSql, draftFilterSql, seesDrafts } from "./space-scope";
import type { DraftScope, SpaceScope } from "./space-scope";
// Handbooks 1.18.0 (H6): the listing filter for handbook-only documents.
import { FIND_PUBLIC_SITE, handbookFilterSql } from "./handbook-visibility";
import type { FindScope } from "./handbook-visibility";
// Handbooks 1.18.0 (H1): the same no-orphans predicate for the handbook queries.
import { effectiveHandbookOnlySql } from "./handbook-visibility";
import type {
  Document,
  DocumentWithSpace,
  DocVersion,
  Space,
  SearchHit,
  DocType,
  DocStatus,
  Role,
  User,
  SessionUser,
  ApprovalMode,
  ChangeRequest,
  Attachment,
  AckPolicy,
  AckSource,
  AckOutcome,
  AckDecision,
  AckOutcomeInfo,
  AckNotice,
  AckNoticeMode,
  AckNoticeKind,
  AckNoticeChannel,
  AckOutboxRow,
} from "./types";
import { conceptsIn, conceptsOf, spaced, type Concept } from "./everyday-words";
import { fileTerms, FILE_WORDS_SQL, rankedSql } from "./search-rank";
import { updatedSince } from "./search-query";
import { changeSummary, suggestReconfirm, RESET_MIN_PCT } from "./diff";
import { LIVE_COLUMNS, ReviewChangedError, reviewSeen, type SeenRow } from "./review-seen";
import type { ChangeSummary } from "./diff";
import type { EditDefault } from "./compliance-settings";
import { storedReadSeconds } from "./read-evidence";
import { rewriteSnapshotText } from "./evidence";
import { RECERT_LEDGER_REASON, recertNoticeSentence, nextRecertDate } from "./ack-recert";
import type { RecertFields, RecertPatch } from "./ack-recert";
import { BUILT_IN, DUE_HISTORY_MAX, endOfDayIn, sanitizeLayer } from "./ack-due";
import type { DueHistoryEntry } from "./ack-due";
export type { DueHistoryEntry };
import type { DueRule, PolicyDefaultsLayer } from "./ack-due";
import {
  PA_OPEN,
  audienceAdmitsSql,
  audienceJoinerSourceSql,
  audienceRemovedReasonSql,
  audienceRulesFromJson,
  audienceRulesFromTable,
  audienceSourceSql,
} from "./audience";
import type { AudienceSqlAliases, AudienceNarrowing } from "./audience";
import type { AudienceMode, AudienceRule, PolicySettings } from "./types";
import type { PolicyAttentionReason, PolicyAttentionRow } from "./types";
export type { PolicyAttentionReason, PolicyAttentionRow } from "./types";
import type { PolicySetAssignResult, PolicySetInput, PolicySetPatch, PolicySetRow, PolicySetTarget } from "./types";
import { SET_DEACTIVATED, SET_DOCS_INVALID, SET_NAME_TAKEN, SET_NOT_FOUND, SET_TARGET_EMPTY } from "./policy-sets";

export type { AckPolicy, AckSource, AckOutcome, AckDecision, AckOutcomeInfo } from "./types";
export type { AckNotice, AckNoticeMode, AckNoticeKind, AckNoticeChannel, AckOutboxRow } from "./types";

// Return timestamps as normalized ISO-8601 UTC strings (the app treats them as
// strings, not Date objects). Covers timestamptz (1184) and timestamp (1114).
function toIso(raw: string | null): string | null {
  if (raw == null) return null;
  // e.g. "2026-07-12 18:29:00.123456+00" -> pad a bare "+00" offset to "+00:00"
  const normalized = raw.replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00");
  const d = new Date(/[Z+-]\d|\dZ$/.test(normalized) ? normalized : normalized + "Z");
  return Number.isNaN(d.getTime()) ? raw : d.toISOString();
}
types.setTypeParser(1184, (v) => toIso(v));
types.setTypeParser(1114, (v) => toIso(v));
// A plain `date` (1082) stays the 'YYYY-MM-DD' text Postgres sends: pg would
// otherwise hand back a local-midnight Date object. First used by
// documents.ack_effective_at (1.12.0); nothing else in the schema is a date.
types.setTypeParser(1082, (v) => v);

// --- Connection (singleton across hot reloads) -------------------------------

declare global {
  // eslint-disable-next-line no-var
  var __compassPool: Pool | undefined;
  // eslint-disable-next-line no-var
  var __compassPoolClosed: boolean | undefined;
  // eslint-disable-next-line no-var
  var __compassInitFailure: { error: string; at: number; attempts: number } | undefined;
  // eslint-disable-next-line no-var
  var __compassInit: Promise<void> | undefined;
  // eslint-disable-next-line no-var
  var __compassInitDone: boolean | undefined;
}

function makePool(): Pool {
  const rawUrl = process.env.DATABASE_URL;
  if (!rawUrl) {
    throw new Error("DATABASE_URL is not set. Point it at a Postgres database.");
  }
  const common = {
    max: Number(process.env.DATABASE_POOL_MAX) || 5,
    // A request waiting for a connection gives up instead of hanging forever
    // (a leaked or deadlocked client would otherwise stall every request).
    connectionTimeoutMillis: Number(process.env.DATABASE_POOL_WAIT_MS) || 30_000,
    // Always speak UTC so timestamp strings are unambiguous.
    options: "-c timezone=UTC",
  };
  // 1.21.3: DATABASE_AUTH=entra (lib/db-auth): no password anywhere; every new
  // connection signs in with the managed identity's Entra token, over SSL
  // that verifies the server.
  if (databaseAuth() === "entra") {
    const entra = entraClientConfig(rawUrl);
    return new RetryingPool({ ...entra, ...common, options: [entra.options, common.options].filter(Boolean).join(" ") });
  }
  // 1.21.0: DATABASE_PASSWORD, when set, is the URL's password (lib/db-url).
  const connectionString = withDatabasePassword(rawUrl);
  const password = separateDatabasePassword(rawUrl);
  // Enable SSL for remote hosts (managed Postgres); skip it for local dev.
  // Detect the host from the URL so it works whether or not a user is present
  // (e.g. both postgres://localhost/db and postgres://user@localhost/db).
  let host = "";
  try {
    host = new URL(connectionString).hostname;
  } catch {
    // Non-URL DSN (key=value form) — fall through treating host as unknown.
  }
  const isLocal =
    host === "" || host === "localhost" || host === "127.0.0.1" || host === "::1";
  const sslDisabled =
    process.env.DATABASE_SSL === "disable" || /sslmode=disable/.test(connectionString);
  // DATABASE_SSL=require forces SSL even when the host looks local.
  const useSsl =
    process.env.DATABASE_SSL === "require" || (!isLocal && !sslDisabled);
  // 1.21.2: waits through a database restart or failover (lib/db-retry says
  // exactly what is retried: getting a connection, never a statement sent).
  return new RetryingPool({
    connectionString,
    ...(password ? { password } : {}),
    ...common,
    ssl: useSsl ? { rejectUnauthorized: false } : undefined,
  });
}

export function pool(): Pool {
  // 1.21.0 (review of #334): after closePool, no quiet new pool (and so no
  // new connection) while the process is stopping.
  if (global.__compassPoolClosed) throw new Error("The database pool is closed: the server is shutting down.");
  if (!global.__compassPool) global.__compassPool = makePool();
  return global.__compassPool;
}

/**
 * 1.21.0 (lib/shutdown): close the pool at the end of a graceful shutdown,
 * waiting for checked-out clients to be released. Idempotent. From then on
 * pool() throws (reopenPoolForTests undoes it).
 */
export async function closePool(): Promise<void> {
  const p = global.__compassPool;
  global.__compassPool = undefined;
  global.__compassPoolClosed = true;
  if (p) await p.end();
}

/** Tests: let pool() make a pool again after closePool. */
export function reopenPoolForTests(): void {
  global.__compassPoolClosed = false;
}

/** 1.21.0: the schema and its migrations are applied in this process (/readyz). */
export function schemaReady(): boolean {
  return global.__compassInitDone === true;
}

/**
 * A restore put another database in place of this one (lib/backup): one from
 * an older release lacks the tables and columns added since, so the schema
 * steps run again, now and not at the next restart. Queries wait for them.
 */
export function schemaReplaced(): Promise<void> {
  global.__compassInit = undefined;
  global.__compassInitDone = undefined;
  return ready();
}

/**
 * 1.21.0 (review of #334): the last boot failed and none is running now,
 * so /readyz reports that failure instead of starting the whole boot again
 * on every probe: until `retryAt` (5 s after the first failure, doubling to
 * a minute). Null when a boot may start (or one is running, or it is done).
 */
export function schemaBootFailure(now = Date.now()): { error: string; retryAt: number } | null {
  const f = global.__compassInitFailure;
  if (!f || global.__compassInit || global.__compassInitDone) return null;
  const retryAt = f.at + Math.min(60_000, 5_000 * 2 ** (f.attempts - 1));
  return now < retryAt ? { error: f.error, retryAt } : null;
}

async function q<T = any>(text: string, params: any[] = []): Promise<T[]> {
  await ready();
  const res = await pool().query(text, params);
  return res.rows as T[];
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

// --- Schema, migration, and seeding (idempotent) -----------------------------

/**
 * Ensure the schema and seed data exist. Guarded by a Postgres advisory lock so
 * that concurrent cold starts (e.g. serverless) can't race the DDL/seed. Cached
 * as a module-level promise so it runs at most once per instance.
 *
 * Only a boot that succeeded is kept. One that failed (the database briefly
 * unreachable, a statement chosen as a deadlock victim against another
 * instance's traffic) is forgotten once its callers have its error, so the
 * next query boots again. (The rejected promise used to be kept, and every
 * query of that instance failed with it until a restart.) Every boot step is
 * idempotent, so a second run is safe.
 */
function ready(): Promise<void> {
  if (!global.__compassInit) {
    const boot = initialize();
    global.__compassInit = boot;
    boot.then(
      () => {
        if (global.__compassInit === boot) global.__compassInitDone = true;
        global.__compassInitFailure = undefined;
      },
      (e: unknown) => {
        if (global.__compassInit === boot) global.__compassInit = undefined;
        const attempts = (global.__compassInitFailure?.attempts ?? 0) + 1;
        global.__compassInitFailure = { error: e instanceof Error ? e.message : String(e), at: Date.now(), attempts };
      }
    );
  }
  return global.__compassInit;
}

/**
 * The schema-ready promise for modules that keep their SQL outside this file
 * (lib/helpdesk/db-core, 1.19.0): awaited before their first pool() query so
 * a cold start never queries a table the boot has not created yet.
 */
export function dbReady(): Promise<void> {
  return ready();
}

async function initialize(): Promise<void> {
  // Probe the master key up front so an unreadable key file (e.g. a missed
  // volume chown after the 0.59 non-root upgrade) is one loud, actionable log
  // line at boot — not a scatter of decrypt failures later. Non-fatal: the
  // app still serves everything that doesn't need sealed credentials.
  //
  // 1.21.0 (review of #334): first, whether the settings already hold sealed
  // values. If they do, a missing key file is not replaced by a new one
  // (lib/secretbox), which would open none of them.
  const client = await pool().connect();
  try {
    const sealed = await client.query("SELECT 1 FROM settings WHERE value LIKE '%enc:v1:%' LIMIT 1");
    noteSealedData((sealed.rowCount ?? 0) > 0);
  } catch {
    /* a fresh database: no settings table yet, nothing sealed */
  }
  try {
    getMasterKey();
  } catch (e) {
    if (e instanceof MasterKeyError) console.error(`[secretbox] ${e.message}`);
    else {
      client.release();
      throw e;
    }
  }
  try {
    await client.query("SELECT pg_advisory_lock(id) FROM (SELECT 728341 AS id) t");
    await client.query(guardCreateIndexes(guardAddColumns(SCHEMA_SQL)));
    await syncPresetRoles(client);
    await migrateLadderToAssignments(client);
    await migrateDelegationToAssignments(client);
    // After syncPresetRoles, which is what creates space-member/space-author.
    await migrateSpaceGrantsToAssignments(client);
    await dropLegacySpaceGrantTables(client);
    await migrateVisibilityTiers(client);
    await migrateAckRevisions(client);
    await migrateAckRetention(client);
    await migrateVersionProvenance(client);
    await migrateSecuritySealing(client);
    await migrateWeightedSearch(client);
    await migrateDirectoryRegistry(client);
    await migratePolicyAssignments(client);
    await migrateMailRoutes(client);
    await recordRunningVersion(client);
    await migrateNewsletterAssets(client);
    await seedIfEmpty(client);
    await migrateBreakGlassSeed(client);
    await migrateTempPasswordExpiry(client);
    await migratePageOrder(client);
    await migrateFrontPage(client);
    await repairFirstReplies(client);
    await repairApprovedAuthors(client);
    await bootstrapAuth(client);
  } finally {
    await client.query("SELECT pg_advisory_unlock(728341)").catch(() => {});
    client.release();
  }
  // 1.20.28: after boot and outside its lock, in batches; a failure only logs (lib/helpdesk/change-lines).
  migrateChangeLinesInBackground(pool());
}

/**
 * The catalog predicate the boot guards share: does table `t` (resolved
 * through search_path, exactly as the ALTER it guards resolves it) carry a
 * live column `c`? to_regclass() is NULL for a table that does not exist
 * yet, so the predicate is simply false until CREATE TABLE has run.
 * information_schema.columns was the earlier form; it spans every schema the
 * role can see, so a same-named table in another schema of a shared
 * database made the guard skip the app's own ALTER.
 */
function columnExistsSql(table: string, column: string): string {
  return `SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass('${table}') AND attname = '${column}' AND attnum > 0 AND NOT attisdropped`;
}

/**
 * Rewrites every `ALTER TABLE t ADD COLUMN IF NOT EXISTS c …;` in the schema
 * into a block that looks the column up first. Postgres takes the table's
 * ACCESS EXCLUSIVE lock before it checks IF NOT EXISTS, so each of those
 * statements locked users, documents and the rest on every boot; a boot that
 * raced a save (two instances, or the integration suite's parallel
 * processes) could deadlock against it (1.10.0 integration logs, and a
 * rolling upgrade with traffic on the old instance). With the lookup first,
 * a later boot touches no table whose columns are already there, and the
 * first boot runs the identical ALTER. The table name and ADD may be
 * separated by a line break (the directory_people pair is written that
 * way). Exported for its unit test.
 */
export function guardAddColumns(sql: string): string {
  return sql.replace(
    /ALTER TABLE (\w+)\s+ADD COLUMN IF NOT EXISTS\s+(\w+)\s+([^;]+);/g,
    (_m, table: string, column: string, definition: string) =>
      `DO $$ BEGIN IF NOT EXISTS (${columnExistsSql(table, column)}) THEN ALTER TABLE ${table} ADD COLUMN ${column} ${definition.replace(/\s+/g, " ").trim()}; END IF; END $$;`
  );
}

/**
 * The sibling for indexes (1.10.1): every `CREATE [UNIQUE] INDEX IF NOT
 * EXISTS name ON …;` becomes the to_regclass block the ack_notices indexes
 * were written with by hand. CREATE INDEX takes a SHARE lock on its table
 * before it checks IF NOT EXISTS, and SHARE conflicts with every INSERT,
 * UPDATE and DELETE for as long as the schema transaction runs, so until
 * now a boot blocked every save on documents, doc_versions, sessions,
 * notifications, audit_log and the rest. The definition may span lines and
 * carry `USING gin(...)` or a `WHERE …` predicate; nothing inside it
 * contains a semicolon. A CREATE INDEX without IF NOT EXISTS (the ones
 * already inside a hand-written block) is left alone. Exported for its unit
 * test; applied after guardAddColumns in initialize().
 */
export function guardCreateIndexes(sql: string): string {
  return sql.replace(
    /CREATE (UNIQUE )?INDEX IF NOT EXISTS (\w+)\s+ON\s+([^;]+);/g,
    (_m, unique: string | undefined, name: string, definition: string) =>
      `DO $$ BEGIN IF to_regclass('${name}') IS NULL THEN CREATE ${unique ?? ""}INDEX ${name} ON ${definition.replace(/\s+/g, " ").trim()}; END IF; END $$;`
  );
}

const SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS spaces (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    slug text UNIQUE NOT NULL,
    name text NOT NULL,
    description text NOT NULL DEFAULT '',
    icon text NOT NULL DEFAULT '📁',
    color text NOT NULL DEFAULT '#3366f2',
    created_at timestamptz NOT NULL DEFAULT now()
  );

  -- Space security tiers: 'public' (anyone on the internet, no sign-in),
  -- 'internal' (any signed-in user — the default), 'private' (granted groups).
  ALTER TABLE spaces ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'internal';
  -- Which layout a space opens with ('front' | 'cards' | 'table' | 'tree' | 'board' | 'timeline' | 'tags');
  -- visitors can switch views and their choice is remembered per browser.
  ALTER TABLE spaces ADD COLUMN IF NOT EXISTS default_view text NOT NULL DEFAULT 'front';
  -- 1.37.0: how the top of its front page looks (lib/space-front-shared FRONT_STYLES).
  ALTER TABLE spaces ADD COLUMN IF NOT EXISTS front_style text NOT NULL DEFAULT 'blue';
  -- Installs from before the 0.14 tiers carry the old default; SET DEFAULT
  -- takes an exclusive lock on spaces whether or not it changes anything,
  -- so it runs only while the stored default is something else.
  DO $$ BEGIN
    IF NOT EXISTS (
      SELECT 1 FROM pg_attrdef d JOIN pg_attribute a ON a.attrelid = d.adrelid AND a.attnum = d.adnum
      WHERE d.adrelid = to_regclass('spaces') AND a.attname = 'visibility'
        AND pg_get_expr(d.adbin, d.adrelid) = '''internal''::text'
    ) THEN
      ALTER TABLE spaces ALTER COLUMN visibility SET DEFAULT 'internal';
    END IF;
  END $$;

  CREATE TABLE IF NOT EXISTS documents (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    space_id integer NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
    title text NOT NULL,
    slug text NOT NULL,
    type text NOT NULL DEFAULT 'knowledge',
    status text NOT NULL DEFAULT 'draft',
    content text NOT NULL DEFAULT '',
    summary text NOT NULL DEFAULT '',
    tags text NOT NULL DEFAULT '',
    author text NOT NULL DEFAULT 'Unknown',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    -- Weighted: title (A) outranks summary/tags (B) outranks body (C), so a
    -- doc TITLED "deploy" beats one that merely mentions it. Existing installs
    -- are rewritten by migrateWeightedSearch().
    search tsvector GENERATED ALWAYS AS (
      setweight(to_tsvector('english', coalesce(title,'')), 'A') ||
      setweight(to_tsvector('english', coalesce(summary,'')), 'B') ||
      setweight(to_tsvector('english', coalesce(replace(tags, ',', ' '), '')), 'B') ||
      setweight(to_tsvector('english', coalesce(content,'')), 'C')
    ) STORED
  );
  CREATE INDEX IF NOT EXISTS idx_documents_space ON documents(space_id);
  -- Doc pages resolve by (space, slug) — give that lookup its exact index so
  -- it stays O(log n) in spaces with thousands of documents.
  CREATE INDEX IF NOT EXISTS idx_documents_space_slug ON documents(space_id, slug);
  CREATE INDEX IF NOT EXISTS idx_documents_search ON documents USING gin(search);

  -- Soft delete: non-null deleted_at means the doc is in the Trash.
  ALTER TABLE documents ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
  CREATE INDEX IF NOT EXISTS idx_documents_deleted ON documents(deleted_at);

  -- Draft branches: a working copy linked to its source document. Branches are
  -- always drafts, are hidden from listings/search, and go away on merge.
  ALTER TABLE documents ADD COLUMN IF NOT EXISTS branch_of integer REFERENCES documents(id) ON DELETE CASCADE;
  CREATE INDEX IF NOT EXISTS idx_documents_branch ON documents(branch_of);

  -- Document templates: reusable starting points for new documents. Built-ins
  -- are seeded by key (editable, hideable, resettable); customs have no key.
  CREATE TABLE IF NOT EXISTS doc_templates (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    builtin_key text UNIQUE,
    name text NOT NULL,
    description text NOT NULL DEFAULT '',
    doc_type text NOT NULL DEFAULT 'knowledge',
    title_pattern text NOT NULL DEFAULT '',
    summary text NOT NULL DEFAULT '',
    tags text NOT NULL DEFAULT '',
    body text NOT NULL DEFAULT '',
    hidden integer NOT NULL DEFAULT 0,
    created_by integer,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  );
  -- A space can suggest a template for new documents created in it.
  ALTER TABLE spaces ADD COLUMN IF NOT EXISTS default_template_id integer REFERENCES doc_templates(id) ON DELETE SET NULL;

  -- Nested pages: an optional parent within the same space (3-level cap
  -- enforced in code) and a manual sibling order. Off by default; admins
  -- enable it under Settings → Workspace.
  ALTER TABLE documents ADD COLUMN IF NOT EXISTS parent_id integer REFERENCES documents(id) ON DELETE SET NULL;
  ALTER TABLE documents ADD COLUMN IF NOT EXISTS position integer NOT NULL DEFAULT 0;
  CREATE INDEX IF NOT EXISTS idx_documents_parent ON documents(parent_id);

  -- Content review reminders: an optional re-review cadence per document.
  -- interval null = off; due/reminded/last-reviewed drive the nudges.
  ALTER TABLE documents ADD COLUMN IF NOT EXISTS review_interval_days integer;
  ALTER TABLE documents ADD COLUMN IF NOT EXISTS review_due_at timestamptz;
  ALTER TABLE documents ADD COLUMN IF NOT EXISTS review_reminded_at timestamptz;
  ALTER TABLE documents ADD COLUMN IF NOT EXISTS last_reviewed_at timestamptz;
  ALTER TABLE documents ADD COLUMN IF NOT EXISTS last_reviewed_by text;

  -- Scheduled publish / auto-unpublish: one-shot timestamps cleared when the
  -- minute tick fires them (claims are atomic UPDATEs, multi-instance safe).
  ALTER TABLE documents ADD COLUMN IF NOT EXISTS publish_at timestamptz;
  ALTER TABLE documents ADD COLUMN IF NOT EXISTS archive_at timestamptz;

  -- Public share links: a tokenized read-only link to one published doc.
  -- Revoked rows are kept for the audit trail; at most one active per doc.
  CREATE TABLE IF NOT EXISTS doc_shares (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    document_id integer NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    token text NOT NULL UNIQUE,
    created_by integer,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz,
    revoked_at timestamptz,
    view_count integer NOT NULL DEFAULT 0,
    last_viewed_at timestamptz
  );
  CREATE INDEX IF NOT EXISTS idx_doc_shares_doc ON doc_shares(document_id);

  -- Automatic backlinks: one row per internal /doc/N link found in a
  -- document's content, refreshed on every save.
  CREATE TABLE IF NOT EXISTS doc_links (
    from_id integer NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    to_id integer NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    PRIMARY KEY (from_id, to_id)
  );
  CREATE INDEX IF NOT EXISTS idx_doc_links_to ON doc_links(to_id);

  -- Typed links between documents (policy ↔ procedures, supersession, etc.).
  -- One row per link; symmetric/reverse display is resolved at query time.
  CREATE TABLE IF NOT EXISTS doc_relations (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    doc_id integer NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    target_id integer NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    kind text NOT NULL DEFAULT 'related',
    created_by integer,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (doc_id, target_id, kind),
    CHECK (doc_id <> target_id)
  );
  CREATE INDEX IF NOT EXISTS idx_relations_doc ON doc_relations(doc_id);
  CREATE INDEX IF NOT EXISTS idx_relations_target ON doc_relations(target_id);

  CREATE TABLE IF NOT EXISTS doc_versions (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    document_id integer NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    title text NOT NULL,
    content text NOT NULL,
    author text NOT NULL DEFAULT 'Unknown',
    note text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS idx_versions_doc ON doc_versions(document_id);
  -- Provenance for restores: which older version this snapshot was copied from.
  ALTER TABLE doc_versions ADD COLUMN IF NOT EXISTS restored_from integer;

  CREATE TABLE IF NOT EXISTS users (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    username text UNIQUE NOT NULL,
    email text NOT NULL DEFAULT '',
    name text NOT NULL DEFAULT '',
    password_hash text,
    password_salt text,
    role text NOT NULL DEFAULT 'viewer',
    status text NOT NULL DEFAULT 'active',
    auth_provider text NOT NULL DEFAULT 'local',
    external_id text,
    must_change_password integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    last_login_at timestamptz
  );

  -- User groups: hand-made, or linked to a Microsoft Entra group and synced.
  -- (After users: group_members references it.)
  CREATE TABLE IF NOT EXISTS groups (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL,
    source text NOT NULL DEFAULT 'manual',
    external_id text,
    created_at timestamptz NOT NULL DEFAULT now(),
    last_synced_at timestamptz
  );
  -- Group external ids are unique per SOURCE, not globally (0.96). The old
  -- index made "the same team, synced from two directories" unrepresentable —
  -- an Entra GUID and a Google numeric id will not collide in practice, but the
  -- constraint said they must not, which is a different claim. Safe to swap:
  -- every non-null row today is source='entra'.
  DROP INDEX IF EXISTS idx_groups_external;
  CREATE UNIQUE INDEX IF NOT EXISTS idx_groups_source_external
    ON groups(source, external_id) WHERE external_id IS NOT NULL;
  CREATE TABLE IF NOT EXISTS group_members (
    group_id integer NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (group_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token text PRIMARY KEY,
    user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
  -- For the hourly expired-session sweep (see runDbMaintenance).
  CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

  -- Single-use guard for SAML responses (replay defense, enterprise SSO). Keyed
  -- on a hash of the response; rows expire with the assertion window.
  CREATE TABLE IF NOT EXISTS saml_seen_responses (
    digest text PRIMARY KEY,
    expires_at timestamptz NOT NULL
  );

  -- Device metadata for the "active sessions" account page.
  ALTER TABLE sessions ADD COLUMN IF NOT EXISTS ip text;
  ALTER TABLE sessions ADD COLUMN IF NOT EXISTS user_agent text;

  -- The Duo sign-in check (1.20.5, lib/duo-policy): when this session last
  -- passed the step and how ('duo', or 'duo_unreachable' when Duo was down and
  -- the workspace lets people through), and when a bypass-list account's
  -- session was first seen (so the bypass is audited once, not per request).
  ALTER TABLE sessions ADD COLUMN IF NOT EXISTS mfa_at timestamptz;
  ALTER TABLE sessions ADD COLUMN IF NOT EXISTS mfa_method text;
  ALTER TABLE sessions ADD COLUMN IF NOT EXISTS mfa_bypass_at timestamptz;
  -- How the session was opened (1.20.27): 'password', 'password_totp',
  -- 'setup'; NULL for single sign-on and every session opened before 1.20.27.
  -- "Require two-step sign-in" applies to the password ones only.
  ALTER TABLE sessions ADD COLUMN IF NOT EXISTS auth_method text;
  -- One in-flight Duo step (1.20.5): the state and nonce sent to Duo, bound to
  -- the session that started it. Keyed on a hash of the state; a row is deleted
  -- when its callback arrives (single use) and goes with its session.
  CREATE TABLE IF NOT EXISTS duo_states (
    state_hash text PRIMARY KEY,
    session_token text NOT NULL REFERENCES sessions(token) ON DELETE CASCADE,
    nonce text NOT NULL,
    username text NOT NULL,
    purpose text NOT NULL DEFAULT 'signin',
    return_to text NOT NULL DEFAULT '/',
    redirect_uri text NOT NULL,
    config_rev text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_duo_states_session ON duo_states(session_token);

  -- TOTP two-factor auth: secret + hashed one-time recovery codes.
  ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_secret text;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_enabled integer NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_recovery jsonb NOT NULL DEFAULT '[]'::jsonb;
  -- Highest accepted TOTP time-step, to reject replay of a code within its window.
  ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_last_step bigint NOT NULL DEFAULT 0;
  -- Wrong two-step codes since the last right one (sign-in review F3): at
  -- TOTP_WRONG_CODE_LIMIT the account's authenticator codes are refused until
  -- a recovery code is used or an administrator resets two-step sign-in.
  ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_failed_codes integer NOT NULL DEFAULT 0;
  -- Wrong tries at the checks a signed-in session can make of its own
  -- account (the current password of a password change, the typed
  -- signature, the code that turns two-step off), whatever the address
  -- (sign-in review F1): the tries in the current window, when it began,
  -- and until when the checks are refused.
  ALTER TABLE users ADD COLUMN IF NOT EXISTS reauth_failed integer NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS reauth_window_at timestamptz;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS reauth_locked_until timestamptz;
  -- Personal incoming-webhook URL (Slack/Teams); notifications POST there too.
  ALTER TABLE users ADD COLUMN IF NOT EXISTS notify_webhook_url text NOT NULL DEFAULT '';

  -- Personal account settings (0.73.0): appearance, locale, avatar, and
  -- per-event notification routing. notify_prefs maps kind -> channel booleans
  -- ({"mention":{"inapp":false}}); a missing kind/channel means "on", so an
  -- empty object preserves pre-0.73 behavior exactly.
  ALTER TABLE users ADD COLUMN IF NOT EXISTS theme text NOT NULL DEFAULT 'system';
  -- The time zone choice (lib/zone): '' Browser (automatic), 'workspace'
  -- Workspace default, or an IANA zone.
  ALTER TABLE users ADD COLUMN IF NOT EXISTS timezone text NOT NULL DEFAULT '';
  -- The zone the person's browser last reported (BrowserZoneSync), which
  -- '' (Browser, automatic) reads, in the app and in emails to them.
  ALTER TABLE users ADD COLUMN IF NOT EXISTS browser_timezone text NOT NULL DEFAULT '';
  -- The newest version whose What's new the person has seen, or had nothing
  -- in for them (lib/whats-new); '' until their first visit to a landing.
  ALTER TABLE users ADD COLUMN IF NOT EXISTS whats_new_seen text NOT NULL DEFAULT '';
  ALTER TABLE users ADD COLUMN IF NOT EXISTS date_format text NOT NULL DEFAULT 'auto';
  -- Small data: URL (client-resized to ~128px); empty = initials.
  ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar text NOT NULL DEFAULT '';
  ALTER TABLE users ADD COLUMN IF NOT EXISTS notify_prefs jsonb NOT NULL DEFAULT '{}'::jsonb;
  -- ISO week ("2026-W31") of the user's last weekly digest, for per-timezone sends.
  ALTER TABLE users ADD COLUMN IF NOT EXISTS digest_last_week text NOT NULL DEFAULT '';
  -- A temporary password (an administrator's reset or a new account's first
  -- password) stops working at this time unless its owner has changed it
  -- (1.20.27, security review M2: 72 hours). NULL: not a temporary password.
  ALTER TABLE users ADD COLUMN IF NOT EXISTS temp_password_expires_at timestamptz;

  -- Per-user notification inbox (the bell). Rows are cheap and pruned by the
  -- hourly maintenance sweep once read and older than 90 days.
  CREATE TABLE IF NOT EXISTS notifications (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind text NOT NULL,
    title text NOT NULL,
    body text NOT NULL DEFAULT '',
    link text NOT NULL DEFAULT '',
    actor_name text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now(),
    read_at timestamptz
  );
  CREATE INDEX IF NOT EXISTS idx_notifications_user
    ON notifications(user_id, created_at DESC);

  -- Personal API tokens (Claude connector / MCP, integrations). Only a SHA-256
  -- hash is stored; the raw token is shown once at creation.
  CREATE TABLE IF NOT EXISTS api_tokens (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name text NOT NULL DEFAULT '',
    token_hash text UNIQUE NOT NULL,
    prefix text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now(),
    last_used_at timestamptz
  );
  CREATE INDEX IF NOT EXISTS idx_api_tokens_user ON api_tokens(user_id);
  -- Token scopes for the public REST API. Pre-scope tokens keep full
  -- read+write (matches their historical behavior with the MCP connector).
  ALTER TABLE api_tokens ADD COLUMN IF NOT EXISTS
    scopes jsonb NOT NULL DEFAULT '["read","write"]'::jsonb;
  -- When the token stops working (1.20.27, security review H4). NULL: no
  -- expiry (every token made before 1.20.27, and an administrator's choice).
  ALTER TABLE api_tokens ADD COLUMN IF NOT EXISTS expires_at timestamptz;

  -- OAuth 2.1 authorization server for the MCP connector ("Add custom
  -- connector" in Claude): dynamically registered clients, short-lived auth
  -- codes, and issued access/refresh token pairs (hashes only).
  CREATE TABLE IF NOT EXISTS oauth_clients (
    client_id text PRIMARY KEY,
    name text NOT NULL DEFAULT '',
    redirect_uris jsonb NOT NULL DEFAULT '[]'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS oauth_codes (
    code_hash text PRIMARY KEY,
    client_id text NOT NULL REFERENCES oauth_clients(client_id) ON DELETE CASCADE,
    user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    redirect_uri text NOT NULL,
    code_challenge text NOT NULL,
    expires_at timestamptz NOT NULL
  );
  CREATE TABLE IF NOT EXISTS oauth_tokens (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    client_id text NOT NULL REFERENCES oauth_clients(client_id) ON DELETE CASCADE,
    user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    access_hash text UNIQUE NOT NULL,
    refresh_hash text UNIQUE NOT NULL,
    access_expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    last_used_at timestamptz
  );
  CREATE INDEX IF NOT EXISTS idx_oauth_tokens_user ON oauth_tokens(user_id);
  -- When the grant behind a token pair was approved (1.20.27, security
  -- review H4): carried across every refresh, so a connector grant has an
  -- absolute lifetime (OAUTH_GRANT_MAX_DAYS) however often it refreshes.
  ALTER TABLE oauth_tokens ADD COLUMN IF NOT EXISTS grant_started_at timestamptz NOT NULL DEFAULT now();

  -- Outgoing notification webhooks (Webex, Teams, Slack, generic JSON).
  CREATE TABLE IF NOT EXISTS webhooks (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL DEFAULT '',
    url text NOT NULL,
    format text NOT NULL DEFAULT 'generic',
    events jsonb NOT NULL DEFAULT '[]'::jsonb,
    enabled integer NOT NULL DEFAULT 1,
    created_at timestamptz NOT NULL DEFAULT now(),
    last_sent_at timestamptz,
    last_status text
  );
  -- Optional space scoping: empty array = all spaces.
  ALTER TABLE webhooks ADD COLUMN IF NOT EXISTS space_ids jsonb NOT NULL DEFAULT '[]'::jsonb;

  CREATE TABLE IF NOT EXISTS settings (
    key text PRIMARY KEY,
    value text NOT NULL
  );

  CREATE TABLE IF NOT EXISTS suggestions (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    document_id integer REFERENCES documents(id) ON DELETE CASCADE,
    proposed_title text NOT NULL DEFAULT '',
    body text NOT NULL,
    status text NOT NULL DEFAULT 'open',
    created_by integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    resolved_by integer REFERENCES users(id),
    resolved_at timestamptz
  );
  CREATE INDEX IF NOT EXISTS idx_suggestions_status ON suggestions(status);
  -- 1.29.13: what the reviewer answered whoever sent it ('' = nobody was told).
  ALTER TABLE suggestions ADD COLUMN IF NOT EXISTS reply text NOT NULL DEFAULT '';

  CREATE TABLE IF NOT EXISTS change_requests (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    document_id integer NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    kind text NOT NULL DEFAULT 'edit',
    title text NOT NULL,
    content text NOT NULL,
    summary text NOT NULL DEFAULT '',
    tags text NOT NULL DEFAULT '',
    type text NOT NULL DEFAULT 'knowledge',
    target_status text NOT NULL DEFAULT 'published',
    note text NOT NULL DEFAULT '',
    status text NOT NULL DEFAULT 'pending',
    created_by integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    reviewed_by integer REFERENCES users(id),
    reviewed_at timestamptz,
    review_note text NOT NULL DEFAULT ''
  );

  -- A change request may also move the document to another space (null = stay).
  ALTER TABLE change_requests ADD COLUMN IF NOT EXISTS space_id integer;
  CREATE INDEX IF NOT EXISTS idx_cr_status ON change_requests(status);

  -- Knowledge-base analytics: raw view/search/download events, aggregated by
  -- src/lib/analytics.ts. Views carry a duration updated by heartbeats while
  -- the reader's tab stays visible; source distinguishes in-app from the
  -- public site (where user_id is null).
  CREATE TABLE IF NOT EXISTS doc_views (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    document_id integer NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    user_id integer REFERENCES users(id) ON DELETE SET NULL,
    source text NOT NULL DEFAULT 'app',
    duration_seconds integer NOT NULL DEFAULT 0,
    viewed_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS idx_views_doc_at ON doc_views(document_id, viewed_at);
  CREATE INDEX IF NOT EXISTS idx_views_at ON doc_views(viewed_at);
  CREATE INDEX IF NOT EXISTS idx_views_user ON doc_views(user_id);
  -- One person's views of one document, newest first: the read time a
  -- confirmation records (readSecondsSince, C3) and the never-opened probe
  -- (F1) both ask for exactly this.
  CREATE INDEX IF NOT EXISTS idx_views_doc_user ON doc_views(document_id, user_id, viewed_at DESC);

  -- 1.11.0 (A6): the submitter's recommendation for the readers of a confirmed
  -- document ('keep' | 'reset'; 'auto' = none given) and their reason. The
  -- approver decides at approval; both sides land on the decision row.
  -- Placed after the doc_views index on purpose: SCHEMA_SQL is one
  -- transaction, so the exclusive lock these two take on change_requests
  -- (which every app page reads for the review badge) is held for the tail
  -- of the first 1.11.0 boot rather than across the index build above.
  ALTER TABLE change_requests ADD COLUMN IF NOT EXISTS ack_policy text NOT NULL DEFAULT 'auto';
  ALTER TABLE change_requests ADD COLUMN IF NOT EXISTS ack_reason text NOT NULL DEFAULT '';

  -- "Was this helpful?" votes: one per user per document, revisable.
  CREATE TABLE IF NOT EXISTS doc_feedback (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    document_id integer NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    helpful smallint NOT NULL,
    note text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (document_id, user_id)
  );
  CREATE INDEX IF NOT EXISTS idx_feedback_doc ON doc_feedback(document_id);

  CREATE TABLE IF NOT EXISTS search_events (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id integer REFERENCES users(id) ON DELETE SET NULL,
    query text NOT NULL,
    results integer NOT NULL DEFAULT 0,
    source text NOT NULL DEFAULT 'search',
    searched_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS idx_search_at ON search_events(searched_at);
  -- 1.29.6: whether the AI's answer to an "ask" was right, as the asker said (1 or 0). The answer itself is never kept.
  ALTER TABLE search_events ADD COLUMN IF NOT EXISTS helpful smallint;

  CREATE TABLE IF NOT EXISTS download_events (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    attachment_id integer,
    document_id integer NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    user_id integer REFERENCES users(id) ON DELETE SET NULL,
    filename text NOT NULL DEFAULT '',
    downloaded_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS idx_downloads_at ON download_events(downloaded_at);
  CREATE INDEX IF NOT EXISTS idx_downloads_doc ON download_events(document_id);

  CREATE TABLE IF NOT EXISTS attachments (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    document_id integer NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    filename text NOT NULL,
    stored_name text UNIQUE NOT NULL,
    mime_type text NOT NULL DEFAULT 'application/octet-stream',
    size integer NOT NULL DEFAULT 0,
    created_by integer REFERENCES users(id),
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS idx_attachments_doc ON attachments(document_id);

  -- Links to records in external document-management systems (iManage,
  -- NetDocuments, SharePoint, …). Shown alongside attachments on the doc,
  -- but nothing is stored locally — they're just titled deep links.
  CREATE TABLE IF NOT EXISTS doc_dms_links (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    document_id integer NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    system text NOT NULL DEFAULT 'link',
    title text NOT NULL,
    url text NOT NULL,
    added_by text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS idx_dms_links_doc ON doc_dms_links(document_id);

  -- SaaS status board (0.74.0): the third-party tools an org tracks, polled
  -- from their public status pages (or Graph for M365), plus manual incidents
  -- for internal systems that have no status page. status is the normalized
  -- vendor state: operational | degraded | outage | maintenance | unknown.
  CREATE TABLE IF NOT EXISTS status_services (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL,
    provider text NOT NULL DEFAULT 'statuspage',
    source_url text NOT NULL DEFAULT '',
    status text NOT NULL DEFAULT 'unknown',
    status_detail text NOT NULL DEFAULT '',
    status_url text NOT NULL DEFAULT '',
    last_checked_at timestamptz,
    last_changed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS status_incidents (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    service_id integer NOT NULL REFERENCES status_services(id) ON DELETE CASCADE,
    title text NOT NULL,
    severity text NOT NULL DEFAULT 'outage',
    state text NOT NULL DEFAULT 'open',
    created_by text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now(),
    resolved_at timestamptz
  );
  CREATE TABLE IF NOT EXISTS status_incident_updates (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    incident_id integer NOT NULL REFERENCES status_incidents(id) ON DELETE CASCADE,
    body text NOT NULL,
    author text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS idx_status_incidents_service ON status_incidents(service_id);
  CREATE INDEX IF NOT EXISTS idx_status_inc_updates ON status_incident_updates(incident_id);

  -- Who has a document open in the editor right now (heartbeat rows). Rows
  -- older than ~2 minutes are dead sessions; the hourly sweep clears them.
  CREATE TABLE IF NOT EXISTS doc_editing_presence (
    document_id integer NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    user_name text NOT NULL DEFAULT '',
    last_seen timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (document_id, user_id)
  );

  -- Audit log: an append-only record of security- and content-significant
  -- actions (who did what, when). Reads are intentionally not logged.
  CREATE TABLE IF NOT EXISTS audit_log (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    at timestamptz NOT NULL DEFAULT now(),
    actor_id integer,
    actor_name text NOT NULL DEFAULT 'system',
    actor_role text,
    action text NOT NULL,
    target_type text,
    target_id text,
    target_label text,
    details jsonb,
    ip text
  );
  CREATE INDEX IF NOT EXISTS idx_audit_at ON audit_log(at DESC);
  CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_log(action);
  CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_log(actor_id);

  -- People directory. Rows come from manual entry (source='manual') or the
  -- enterprise Microsoft Graph sync (source='graph', keyed by external_id).
  CREATE TABLE IF NOT EXISTS directory_people (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    source text NOT NULL DEFAULT 'manual',
    external_id text,
    name text NOT NULL,
    title text NOT NULL DEFAULT '',
    department text NOT NULL DEFAULT '',
    email text NOT NULL DEFAULT '',
    phone text NOT NULL DEFAULT '',
    mobile text NOT NULL DEFAULT '',
    office text NOT NULL DEFAULT '',
    photo text NOT NULL DEFAULT '',
    hidden integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_directory_external
    ON directory_people(external_id) WHERE external_id IS NOT NULL;
  CREATE INDEX IF NOT EXISTS idx_directory_name ON directory_people(name);
  -- Palette typeahead: lower(name) LIKE 'maya%'. text_pattern_ops is required —
  -- a plain btree on lower(name) will NOT serve a LIKE prefix under a non-C
  -- collation.
  CREATE INDEX IF NOT EXISTS idx_directory_name_lower
    ON directory_people(lower(name) text_pattern_ops);
  CREATE INDEX IF NOT EXISTS idx_directory_email_lower
    ON directory_people(lower(email) text_pattern_ops);

  -- Directory v2: assistant link + admin-defined custom fields.
  ALTER TABLE directory_people
    ADD COLUMN IF NOT EXISTS assistant_id integer REFERENCES directory_people(id) ON DELETE SET NULL;
  ALTER TABLE directory_people
    ADD COLUMN IF NOT EXISTS custom jsonb NOT NULL DEFAULT '{}'::jsonb;

  -- Custom field definitions. graph_path (optional) maps the field to any
  -- Microsoft Graph user property for the enterprise sync — including nested
  -- ones like onPremisesExtensionAttributes.extensionAttribute1 (the Exchange
  -- custom attributes 1–15).
  CREATE TABLE IF NOT EXISTS directory_fields (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    key text UNIQUE NOT NULL,
    label text NOT NULL,
    graph_path text NOT NULL DEFAULT '',
    show_in_card integer NOT NULL DEFAULT 0,
    sort integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  -- How a custom attribute renders: 'field' = label + text value; 'tag' =
  -- comma-separated values shown as badge chips (skills, certifications, …).
  ALTER TABLE directory_fields ADD COLUMN IF NOT EXISTS display text NOT NULL DEFAULT 'field';

  -- Account ↔ directory linking: a user can be tied to their directory entry
  -- (auto-matched by SSO id or email, or set by an admin). Survives directory
  -- syncs because Graph people upsert by external_id; if an entry is removed,
  -- the link clears and auto-link restores it later.
  ALTER TABLE users ADD COLUMN IF NOT EXISTS
    directory_person_id integer REFERENCES directory_people(id) ON DELETE SET NULL;
  -- Per-user master switch for subscription emails.
  ALTER TABLE users ADD COLUMN IF NOT EXISTS email_notifications integer NOT NULL DEFAULT 1;
  -- Weekly digest email: opt-in (0 = off) so existing installs see no new mail.
  ALTER TABLE users ADD COLUMN IF NOT EXISTS weekly_digest integer NOT NULL DEFAULT 0;

  -- Space subscriptions. A row with state='subscribed' is a personal opt-in;
  -- state='muted' overrides a group-based subscription. No row = follow the
  -- admin-assigned group subscriptions below.
  CREATE TABLE IF NOT EXISTS space_subscriptions (
    space_id integer NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
    user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    state text NOT NULL DEFAULT 'subscribed',
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (space_id, user_id)
  );
  -- Admin-assigned: every member of these groups is subscribed to the space
  -- (resolved live at send time, so membership changes just work).
  CREATE TABLE IF NOT EXISTS space_subscription_groups (
    space_id integer NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
    group_id integer NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    PRIMARY KEY (space_id, group_id)
  );

  -- Read confirmations (enterprise "policy_ack"): docs can require readers to
  -- confirm they've read them. The ledger is append-only for compliance. A
  -- confirmation is "current" while acknowledged_at >= the doc's
  -- ack_revision_at (ACK_CURRENT below) — the marker only moves when an
  -- editor asks everyone again (resetAcknowledgements, 1.10.0), never on a
  -- metadata-only save, so updated_at stays the conflict token and nothing else.
  ALTER TABLE documents ADD COLUMN IF NOT EXISTS ack_required integer NOT NULL DEFAULT 0;
  -- Spam guard + display for compliance reminders (central portal).
  ALTER TABLE documents ADD COLUMN IF NOT EXISTS ack_last_reminded_at timestamptz;
  -- 1.10.1 (A5): how a policy treats a change to its text. 'ask' opens the
  -- editor's question on every text save, 'material' only when the change
  -- looks material (smaller edits are kept and recorded), 'reset' always asks
  -- everyone again. A document receives the workspace default the first time
  -- it is set to required (setAckRequired). Metadata-only: a default on an
  -- existing column takes no rewrite.
  ALTER TABLE documents ADD COLUMN IF NOT EXISTS ack_edit_default text NOT NULL DEFAULT 'ask';
  -- 1.12.0 (C2): the confirmation statement this policy prints on its card
  -- (NULL = the workspace default, compliance_statement_default) and
  -- whether the reader signs with a typed name (a local account also
  -- re-enters its password; an SSO account is identified by its session).
  -- Metadata-only: a constant default on an added column takes no rewrite.
  ALTER TABLE documents ADD COLUMN IF NOT EXISTS ack_statement text;
  ALTER TABLE documents ADD COLUMN IF NOT EXISTS ack_signature integer NOT NULL DEFAULT 0;
  -- 1.12.0 (G3): retirement. A retired policy keeps every confirmation and
  -- its marker (ack_revision_at / ack_version_id stay put so the final roster
  -- is reproducible from the ledger); ack_required drops to 0 and these five
  -- columns say when, by whom, why and which policy replaced it. Metadata-only.
  ALTER TABLE documents ADD COLUMN IF NOT EXISTS ack_retired_at timestamptz;
  ALTER TABLE documents ADD COLUMN IF NOT EXISTS ack_retired_by integer REFERENCES users(id) ON DELETE SET NULL;
  ALTER TABLE documents ADD COLUMN IF NOT EXISTS ack_retired_by_name text NOT NULL DEFAULT '';
  ALTER TABLE documents ADD COLUMN IF NOT EXISTS ack_retired_reason text NOT NULL DEFAULT '';
  ALTER TABLE documents ADD COLUMN IF NOT EXISTS ack_superseded_by integer REFERENCES documents(id) ON DELETE SET NULL;
  -- Both references SET NULL on delete: removing an account or purging a
  -- replacement looks for the documents that cite it, and without an index
  -- each firing is a sequential scan of documents (idx_documents_ack_version
  -- is the same case). Partial, so the indexes hold only retired rows.
  CREATE INDEX IF NOT EXISTS idx_documents_ack_retired_by ON documents(ack_retired_by) WHERE ack_retired_by IS NOT NULL;
  CREATE INDEX IF NOT EXISTS idx_documents_ack_superseded_by ON documents(ack_superseded_by) WHERE ack_superseded_by IS NOT NULL;
  -- 1.12.0 (G1): periodic re-confirmation. ack_recert_months NULL = no cycle;
  -- ack_next_recert_at is stored, never derived (set with the interval, moved
  -- by every reset and by the sweep's claim, whose WHERE tests it: see
  -- claimDueRecertifications); ack_effective_at is the day the requirement
  -- was first switched on (setAckRequired). The partial index is the sweep's
  -- only scan. Metadata-only.
  ALTER TABLE documents ADD COLUMN IF NOT EXISTS ack_recert_months integer;
  ALTER TABLE documents ADD COLUMN IF NOT EXISTS ack_next_recert_at timestamptz;
  ALTER TABLE documents ADD COLUMN IF NOT EXISTS ack_effective_at date;
  CREATE INDEX IF NOT EXISTS idx_documents_ack_recert ON documents(ack_next_recert_at) WHERE ack_required = 1 AND ack_recert_months IS NOT NULL;
  CREATE TABLE IF NOT EXISTS acknowledgements (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    document_id integer NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    acknowledged_at timestamptz NOT NULL DEFAULT now(),
    ip text NOT NULL DEFAULT ''
  );
  CREATE INDEX IF NOT EXISTS idx_ack_doc ON acknowledgements(document_id, user_id, acknowledged_at DESC);

  -- 1.10.0: the currency marker. The order of these four statements is
  -- load-bearing: a no-default ADD COLUMN, the backfill from updated_at, and
  -- only THEN the default and NOT NULL. "ADD COLUMN ... DEFAULT now()" in one
  -- statement would stamp upgrade time on every row and mark every existing
  -- confirmation stale. SCHEMA_SQL runs as one implicit transaction, so no
  -- request ever sees a half-migrated table. The whole sequence is guarded on
  -- the column being absent: SET DEFAULT and SET NOT NULL take an exclusive
  -- lock on documents whether or not they change anything, and a boot that
  -- takes it on every start can deadlock against an instance that is saving
  -- a document at that moment (the ALTERs earlier in this transaction already
  -- hold doc_versions). Once the column exists this block touches nothing.
  DO $$ BEGIN
    IF NOT EXISTS (
      SELECT 1 FROM pg_attribute
      WHERE attrelid = to_regclass('documents') AND attname = 'ack_revision_at' AND attnum > 0 AND NOT attisdropped
    ) THEN
      ALTER TABLE documents ADD COLUMN ack_revision_at timestamptz;
      UPDATE documents SET ack_revision_at = updated_at WHERE ack_revision_at IS NULL;
      ALTER TABLE documents ALTER COLUMN ack_revision_at SET DEFAULT now();
      ALTER TABLE documents ALTER COLUMN ack_revision_at SET NOT NULL;
      -- The version everyone is asked to confirm (the marker's version).
      ALTER TABLE documents ADD COLUMN ack_version_id integer REFERENCES doc_versions(id) ON DELETE SET NULL;
    END IF;
  END $$;
  -- The FK's ON DELETE SET NULL fires once per version row a purge removes;
  -- without this index each firing is a sequential scan of documents.
  CREATE INDEX IF NOT EXISTS idx_documents_ack_version ON documents(ack_version_id);
  -- What each person confirmed: the version row and the SHA-256 of its text.
  -- version_id is a plain integer on purpose (like training's
  -- confirmed_version): a purged document takes its doc_versions rows with it,
  -- and the id must survive so getAttestedVersion() can still resolve it
  -- through attested_texts. Rows from before 1.10.0 get version_id inferred by
  -- migrateAckRevisions() and keep content_sha256 NULL ("version inferred").
  ALTER TABLE acknowledgements ADD COLUMN IF NOT EXISTS version_id integer;
  ALTER TABLE acknowledgements ADD COLUMN IF NOT EXISTS content_sha256 text;
  CREATE INDEX IF NOT EXISTS idx_ack_user ON acknowledgements(user_id, acknowledged_at DESC);
  -- 1.11.0 reading evidence (C3). read_seconds: how long the document was
  -- open on screen for this person since everyone was last asked, summed on
  -- the server from doc_views at confirmation time and copied here because
  -- doc_views is not retained with the document (NULL when no view was
  -- recorded, and on every row from before 1.11.0). reached_end: the card's
  -- self-reported latch (use-reached-end.ts), 1 or 0, never trusted for time.
  ALTER TABLE acknowledgements ADD COLUMN IF NOT EXISTS read_seconds integer;
  ALTER TABLE acknowledgements ADD COLUMN IF NOT EXISTS reached_end integer NOT NULL DEFAULT 0;
  -- 1.12.0 (C2): what the person agreed to and how they were identified.
  -- statement_text is the confirmation statement the server served when
  -- the row was written (the policy's own, else the workspace default at
  -- that moment; never the client's text; '' on rows from before 1.12.0).
  -- signed_name is the typed name when the policy required a signature
  -- (NULL on an unsigned row); identity_proof is 'password' (a local
  -- account re-entered it), 'sso_session' or 'typed_name_only' on a signed
  -- row and '' otherwise; user_agent is the first 300 characters of the
  -- browser's header ('' when unknown). Metadata-only, like the pair above.
  ALTER TABLE acknowledgements ADD COLUMN IF NOT EXISTS statement_text text NOT NULL DEFAULT '';
  ALTER TABLE acknowledgements ADD COLUMN IF NOT EXISTS signed_name text;
  ALTER TABLE acknowledgements ADD COLUMN IF NOT EXISTS identity_proof text NOT NULL DEFAULT '';
  ALTER TABLE acknowledgements ADD COLUMN IF NOT EXISTS user_agent text NOT NULL DEFAULT '';

  -- 1.10.0 retention: attestation records outlive the person and the policy.
  -- Metadata-only here; the ON DELETE SET NULL swap and the snapshot backfill
  -- run once in migrateAckRetention() (NOT VALID + VALIDATE, no write stall).
  -- 1.9.x's INSERT (document_id, user_id, ip) stays valid against nullable
  -- columns and its queries JOIN users/documents, so a rollback simply stops
  -- showing rows whose person or policy is gone.
  -- Guarded for the same reason as the marker block above: DROP NOT NULL
  -- takes an exclusive lock on the ledger on every boot otherwise.
  DO $$ BEGIN
    IF EXISTS (
      SELECT 1 FROM pg_attribute
      WHERE attrelid = to_regclass('acknowledgements') AND attname = 'user_id' AND attnum > 0 AND NOT attisdropped AND attnotnull
    ) THEN
      ALTER TABLE acknowledgements ALTER COLUMN user_id DROP NOT NULL;
      ALTER TABLE acknowledgements ALTER COLUMN document_id DROP NOT NULL;
    END IF;
  END $$;
  ALTER TABLE acknowledgements ADD COLUMN IF NOT EXISTS user_name text NOT NULL DEFAULT '';
  ALTER TABLE acknowledgements ADD COLUMN IF NOT EXISTS user_email text NOT NULL DEFAULT '';
  ALTER TABLE acknowledgements ADD COLUMN IF NOT EXISTS document_title text NOT NULL DEFAULT '';
  -- The words a hash was taken over, kept when a policy is purged from the
  -- Trash: every doc_versions row cited by a confirmation or a marker is copied
  -- here first (archiveAttestedTexts). No FK to doc_versions on purpose.
  CREATE TABLE IF NOT EXISTS attested_texts (
    version_id integer PRIMARY KEY,
    document_id integer,
    document_title text NOT NULL DEFAULT '',
    title text NOT NULL DEFAULT '',
    content text NOT NULL DEFAULT '',
    content_sha256 text NOT NULL DEFAULT '',
    author text NOT NULL DEFAULT '',
    version_created_at timestamptz,
    archived_at timestamptz NOT NULL DEFAULT now()
  );

  -- 1.10.0 decision ledger (C1): every time the text of a confirmed document
  -- changed, who decided whether everyone is asked again ('reset') or the
  -- confirmations stand ('kept'), why, and how many people it touched. Both
  -- outcomes are rows, because the keep is the decision an auditor questions.
  -- Relaxed FKs and name/title snapshots from day one so the row outlives the
  -- person and the policy; version_id is a plain integer like
  -- acknowledgements.version_id (a purge takes doc_versions with it and the
  -- id must survive to reach attested_texts). No backfill: the ledger starts
  -- at upgrade. Written only by resetAcknowledgements / keepAcknowledgements.
  CREATE TABLE IF NOT EXISTS ack_decisions (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    document_id integer REFERENCES documents(id) ON DELETE SET NULL,
    document_title text NOT NULL DEFAULT '',
    version_id integer,
    outcome text NOT NULL,
    decided_at timestamptz NOT NULL DEFAULT now(),
    source text NOT NULL,
    scope text NOT NULL DEFAULT 'all',
    decided_by integer REFERENCES users(id) ON DELETE SET NULL,
    decided_by_name text NOT NULL DEFAULT '',
    submitted_policy text NOT NULL DEFAULT '',
    submitted_by integer REFERENCES users(id) ON DELETE SET NULL,
    submitted_by_name text NOT NULL DEFAULT '',
    reason text NOT NULL DEFAULT '',
    suggested text NOT NULL DEFAULT '',
    overrode_suggestion integer NOT NULL DEFAULT 0,
    change_pct numeric(5,1),
    change_json text,
    confirmations_affected integer,
    eligible integer,
    notified_at timestamptz
  );
  CREATE INDEX IF NOT EXISTS idx_ack_decisions_doc ON ack_decisions(document_id, decided_at DESC);
  -- Both person FKs are ON DELETE SET NULL; indexed so deleting an account
  -- is not a scan of the ledger.
  CREATE INDEX IF NOT EXISTS idx_ack_decisions_decided_by ON ack_decisions(decided_by);
  CREATE INDEX IF NOT EXISTS idx_ack_decisions_submitted_by ON ack_decisions(submitted_by);

  -- 1.10.1 version provenance (C6): who published a version and, through a
  -- change request, who approved it, as data next to the version a reader
  -- confirmed rather than as note text. Stamped by createDocument,
  -- updateDocument and approveChangeRequest; rows from before 1.10.1 are
  -- filled once by migrateVersionProvenance() (name from author, approver
  -- from the legacy note suffix). Person FKs are ON DELETE SET NULL with
  -- name snapshots, indexed so deleting an account is not a scan of
  -- doc_versions. Guarded like the marker block: ADD COLUMN IF NOT EXISTS
  -- takes an exclusive lock on doc_versions before it looks, and a boot
  -- that takes it on every start can deadlock against a request
  -- transaction that already holds a lock the boot wants next (a save
  -- writes documents then doc_versions, in the same order as this file,
  -- so it waits rather than deadlocks; a transaction that writes users,
  -- sessions or audit_log first and documents second is the real partner).
  -- Once the column exists this block touches nothing.
  DO $$ BEGIN
    IF NOT EXISTS (
      SELECT 1 FROM pg_attribute
      WHERE attrelid = to_regclass('doc_versions') AND attname = 'published_by' AND attnum > 0 AND NOT attisdropped
    ) THEN
      ALTER TABLE doc_versions ADD COLUMN published_by integer REFERENCES users(id) ON DELETE SET NULL;
      ALTER TABLE doc_versions ADD COLUMN published_by_name text NOT NULL DEFAULT '';
      ALTER TABLE doc_versions ADD COLUMN approved_by integer REFERENCES users(id) ON DELETE SET NULL;
      ALTER TABLE doc_versions ADD COLUMN approved_by_name text NOT NULL DEFAULT '';
      ALTER TABLE doc_versions ADD COLUMN change_request_id integer;
      CREATE INDEX idx_doc_versions_published_by ON doc_versions(published_by);
      CREATE INDEX idx_doc_versions_approved_by ON doc_versions(approved_by);
    END IF;
  END $$;

  -- 1.10.1 per-person notice log (E3): one append-only row per recipient of
  -- every read-confirmation request, reminder, re-confirmation notice,
  -- escalation or digest, with the channels that actually went out
  -- ('email' only when the server accepted the mail). Written by one helper
  -- (recordNotices in lib/compliance) from the outbox drain, never by a
  -- route. Relaxed FKs and name/title snapshots so the row outlives the
  -- person and the policy; the second index is H1's coalescing key ("no
  -- 'updated' notice for this person and document in the last 24 hours").
  CREATE TABLE IF NOT EXISTS ack_notices (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id integer REFERENCES users(id) ON DELETE SET NULL,
    user_name text NOT NULL DEFAULT '',
    user_email text NOT NULL DEFAULT '',
    document_id integer REFERENCES documents(id) ON DELETE SET NULL,
    document_title text NOT NULL DEFAULT '',
    kind text NOT NULL,
    channels jsonb NOT NULL DEFAULT '[]'::jsonb,
    sent_at timestamptz NOT NULL DEFAULT now(),
    by_user_id integer REFERENCES users(id) ON DELETE SET NULL,
    by_name text NOT NULL DEFAULT 'system',
    outbox_id integer
  );
  -- The indexes are created with the table, guarded: CREATE INDEX IF NOT
  -- EXISTS takes a share lock on the table before it looks, and a boot that
  -- holds one on ack_outbox while a save's transaction (documents,
  -- doc_versions, ack_decisions, then ack_outbox) waits for it, and then
  -- itself waits for documents, is a deadlock. A guarded block locks
  -- nothing once the index exists.
  DO $$ BEGIN
    IF to_regclass('idx_ack_notices_user') IS NULL THEN
      CREATE INDEX idx_ack_notices_user ON ack_notices(user_id, sent_at DESC);
      CREATE INDEX idx_ack_notices_doc_user_kind ON ack_notices(document_id, user_id, kind, sent_at DESC);
      CREATE INDEX idx_ack_notices_by_user ON ack_notices(by_user_id);
    END IF;
  END $$;

  -- 1.10.1 notification outbox (H4): every read-confirmation fan-out is a
  -- row here, claimed by the minute tick (FOR UPDATE SKIP LOCKED, so every
  -- instance may drain), delivered by notifyAckRequest, retried after a
  -- 10-minute reclaim up to three attempts. Nothing on a request path sends
  -- mail. user_ids NULL = everyone pending at delivery time. A row goes
  -- with its document (CASCADE): the per-person record is ack_notices.
  CREATE TABLE IF NOT EXISTS ack_outbox (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    document_id integer REFERENCES documents(id) ON DELETE CASCADE,
    mode text NOT NULL,
    source text NOT NULL DEFAULT '',
    reason text NOT NULL DEFAULT '',
    actor_id integer,
    actor_name text NOT NULL DEFAULT '',
    user_ids jsonb,
    not_before timestamptz NOT NULL DEFAULT now(),
    claimed_at timestamptz,
    done_at timestamptz,
    attempts integer NOT NULL DEFAULT 0,
    emailed integer,
    noticed integer,
    error text
  );
  -- The sending request's origin (1.10.1): the drain runs from a timer with
  -- no request to take one from, so the origin travels with the row and a
  -- workspace without custom_domain still mails absolute links. Nothing is
  -- remembered across requests. guardAddColumns rewrites this statement.
  ALTER TABLE ack_outbox ADD COLUMN IF NOT EXISTS origin text NOT NULL DEFAULT '';
  -- 1.13.0 (E2): what a sweep hands the drain beside the recipient list. A
  -- 'due' row carries each person's due date and whether it is past; an
  -- 'escalation' row the overdue people, the threshold in days and who is
  -- told through which role. NULL on every other row; a 1.12.0 binary
  -- ignores it. guardAddColumns rewrites this statement.
  ALTER TABLE ack_outbox ADD COLUMN IF NOT EXISTS payload jsonb;
  DO $$ BEGIN
    IF to_regclass('idx_ack_outbox_due') IS NULL THEN
      CREATE INDEX idx_ack_outbox_due ON ack_outbox(done_at, not_before);
    END IF;
  END $$;

  -- 1.13.0 audiences (D1): who must confirm a policy, as materialised rows.
  -- policy_settings is the per-policy audience and deadline configuration
  -- (one row per policy, inserted by setAckRequired / the migration, healed
  -- by reconcileAllPolicies); policy_audience_rules the include / exclude
  -- rules of 'targeted' mode; policy_assignments one row per person the
  -- policy currently asks (open), asked and excused (exempt_at), or asked
  -- and then no longer (removed_at: kept as history, never deleted; the
  -- same row re-opens when the person returns). The acknowledgements ledger
  -- is untouched: a row here says who OWES a confirmation, never who gave
  -- one. Metadata-only and rollback-safe: a 1.12.0 binary ignores all three.
  -- The E1 deadline (due_days | due_at), the E2 reminder cadence and the
  -- owner live on policy_settings; the per-person clock on the assignment.
  CREATE TABLE IF NOT EXISTS policy_settings (
    document_id integer PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
    audience_mode text NOT NULL DEFAULT 'space',
    assign_new_members integer NOT NULL DEFAULT 1,
    exclude_stewards integer NOT NULL DEFAULT 0,
    owner_user_id integer REFERENCES users(id) ON DELETE SET NULL,
    due_days integer,
    due_at date,
    remind_before_days integer,
    remind_every_days integer,
    escalate_after_days integer,
    nudge_every_days integer,
    requested_by integer REFERENCES users(id) ON DELETE SET NULL,
    requested_at timestamptz
  );
  CREATE TABLE IF NOT EXISTS policy_audience_rules (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    document_id integer NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    kind text NOT NULL,
    ref text NOT NULL,
    effect text NOT NULL DEFAULT 'include',
    UNIQUE (document_id, kind, ref, effect)
  );
  CREATE INDEX IF NOT EXISTS idx_policy_rules_doc ON policy_audience_rules(document_id);
  CREATE TABLE IF NOT EXISTS policy_assignments (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    document_id integer NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    source text NOT NULL DEFAULT 'space',
    assigned_at timestamptz NOT NULL DEFAULT now(),
    cycle_started_at timestamptz NOT NULL DEFAULT now(),
    due_at timestamptz,
    due_history jsonb NOT NULL DEFAULT '[]',
    reminded_at timestamptz,
    reminder_count integer NOT NULL DEFAULT 0,
    escalated_at timestamptz,
    snoozed_until timestamptz,
    snoozed_by integer,
    exempt_at timestamptz,
    exempt_by integer,
    exempt_by_name text NOT NULL DEFAULT '',
    exempt_reason text NOT NULL DEFAULT '',
    exempt_until timestamptz,
    removed_at timestamptz,
    removed_reason text NOT NULL DEFAULT '',
    UNIQUE (document_id, user_id)
  );
  CREATE INDEX IF NOT EXISTS idx_policy_assign_user ON policy_assignments(user_id, due_at);
  CREATE INDEX IF NOT EXISTS idx_policy_assign_doc_exempt ON policy_assignments(document_id, exempt_at);
  CREATE INDEX IF NOT EXISTS idx_policy_assign_due ON policy_assignments(due_at) WHERE exempt_at IS NULL AND removed_at IS NULL;

  -- 1.13.0 deadlines (E1): the space layer of the defaults cascade
  -- (policy_settings -> spaces.policy_defaults -> ack_defaults -> built-in).
  -- Any subset of {due_days, new_joiner_days, overdue_grace_days,
  -- remind_before_days, remind_every_days, escalate_after_days,
  -- nudge_every_days, owner_user_id}; a key absent means inherit
  -- (lib/ack-due). Metadata-only: a 1.12.0 binary never reads it.
  ALTER TABLE spaces ADD COLUMN IF NOT EXISTS policy_defaults jsonb NOT NULL DEFAULT '{}';

  -- 1.14.0 evidence (F2): tamper-evident snapshots of the read confirmation
  -- programme. The data column is the canonical JSON TEXT the sha256 was computed
  -- over (text, not jsonb, so the download re-hashes byte for byte);
  -- kind 'manual' (Take snapshot now), 'monthly' (the orchestrator, one per
  -- 'YYYY-MM' through the partial unique index, which is the claim) or
  -- 'retirement' (one per policy, written by retirePolicy, document_id set).
  -- The two SET NULL references are indexed where they are filled so
  -- purging a policy or deleting an account is not a scan of the snapshots.
  -- Metadata-only and rollback-safe: a 1.13.0 binary never reads it.
  CREATE TABLE IF NOT EXISTS compliance_snapshots (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    taken_at timestamptz NOT NULL DEFAULT now(),
    kind text NOT NULL DEFAULT 'manual',
    period text NOT NULL DEFAULT '',
    document_id integer REFERENCES documents(id) ON DELETE SET NULL,
    taken_by integer REFERENCES users(id) ON DELETE SET NULL,
    taken_by_name text NOT NULL DEFAULT 'system',
    sha256 text NOT NULL,
    data text NOT NULL
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_compliance_snapshots_monthly ON compliance_snapshots(period) WHERE kind = 'monthly';
  CREATE INDEX IF NOT EXISTS idx_compliance_snapshots_doc ON compliance_snapshots(document_id) WHERE document_id IS NOT NULL;
  CREATE INDEX IF NOT EXISTS idx_compliance_snapshots_taken_by ON compliance_snapshots(taken_by) WHERE taken_by IS NOT NULL;

  -- 1.14.0 policy sets (D3): a named, ordered bundle of policies assigned
  -- to people, groups or everyone as one unit and, when assign_new_members
  -- is on, to every new account on day one. Assigning a set writes the same
  -- include rules onto every member policy (policy_audience_rules.set_id
  -- names the set that wrote a rule, so the row's source reads 'set' and a
  -- deleted set leaves its rules behind untagged: ON DELETE SET NULL); the
  -- rows of policy_assignments stay the audience's materialisation. A
  -- deactivated set (active = 0, deactivated_at) stops auto-assigning and
  -- changes no row. Metadata-only and rollback-safe: a 1.13.0 binary ignores
  -- both tables and the column, and its UNIQUE on the rules still holds.
  CREATE TABLE IF NOT EXISTS policy_sets (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL,
    description text NOT NULL DEFAULT '',
    active integer NOT NULL DEFAULT 1,
    assign_new_members integer NOT NULL DEFAULT 1,
    created_by integer REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    deactivated_at timestamptz
  );
  CREATE TABLE IF NOT EXISTS policy_set_docs (
    set_id integer NOT NULL REFERENCES policy_sets(id) ON DELETE CASCADE,
    document_id integer NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    position integer NOT NULL DEFAULT 0,
    PRIMARY KEY (set_id, document_id)
  );
  CREATE INDEX IF NOT EXISTS idx_policy_set_docs_doc ON policy_set_docs(document_id);
  ALTER TABLE policy_audience_rules ADD COLUMN IF NOT EXISTS set_id integer REFERENCES policy_sets(id) ON DELETE SET NULL;
  -- The SET NULL action and the "rules of this set" lookups (a member edited
  -- out of a set) never scan the rules table (1.14.0, metadata-only).
  CREATE INDEX IF NOT EXISTS idx_policy_rules_set ON policy_audience_rules(set_id) WHERE set_id IS NOT NULL;

  -- Training decks (enterprise "training" entitlement): a published document
  -- becomes a slide deck (split on ---) that can be assigned to users with a
  -- due date and a final compliance confirmation. Completion records the doc
  -- version confirmed, so a later edit is visible in the audit trail.
  CREATE TABLE IF NOT EXISTS training_decks (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    document_id integer NOT NULL UNIQUE REFERENCES documents(id) ON DELETE CASCADE,
    active integer NOT NULL DEFAULT 1,
    due_days integer,
    assign_new_members integer NOT NULL DEFAULT 0,
    created_by integer REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS training_assignments (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    deck_id integer NOT NULL REFERENCES training_decks(id) ON DELETE CASCADE,
    user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    assigned_by text NOT NULL DEFAULT '',
    source text NOT NULL DEFAULT 'manual',
    assigned_at timestamptz NOT NULL DEFAULT now(),
    due_at timestamptz,
    last_slide integer NOT NULL DEFAULT 0,
    completed_at timestamptz,
    confirmed_version integer,
    reminded_at timestamptz,
    UNIQUE (deck_id, user_id)
  );
  CREATE INDEX IF NOT EXISTS idx_training_user ON training_assignments(user_id, completed_at);
  ALTER TABLE training_decks ADD COLUMN IF NOT EXISTS archived_at timestamptz;

  -- Onboarding programs: a named bundle of decks. Active programs with
  -- assign_new_members auto-assign every deck to just-created users, and a
  -- program can be assigned to people/groups/everyone as one unit.
  CREATE TABLE IF NOT EXISTS training_programs (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL,
    active integer NOT NULL DEFAULT 1,
    assign_new_members integer NOT NULL DEFAULT 1,
    created_by integer REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS training_program_decks (
    program_id integer NOT NULL REFERENCES training_programs(id) ON DELETE CASCADE,
    deck_id integer NOT NULL REFERENCES training_decks(id) ON DELETE CASCADE,
    position integer NOT NULL DEFAULT 0,
    PRIMARY KEY (program_id, deck_id)
  );

  -- 0.80: quizzes (server-graded score gates the confirmation), recurring
  -- recertification, overdue escalation, and a history table that keeps each
  -- prior completion when an assignment reopens for a new cycle.
  ALTER TABLE training_decks ADD COLUMN IF NOT EXISTS pass_pct integer NOT NULL DEFAULT 80;
  ALTER TABLE training_decks ADD COLUMN IF NOT EXISTS recert_months integer;
  ALTER TABLE training_assignments ADD COLUMN IF NOT EXISTS quiz_score integer;
  ALTER TABLE training_assignments ADD COLUMN IF NOT EXISTS quiz_total integer;
  ALTER TABLE training_assignments ADD COLUMN IF NOT EXISTS escalated_at timestamptz;
  CREATE TABLE IF NOT EXISTS training_completion_history (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    deck_id integer NOT NULL REFERENCES training_decks(id) ON DELETE CASCADE,
    user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    assigned_at timestamptz NOT NULL,
    completed_at timestamptz,
    confirmed_version integer,
    quiz_score integer,
    quiz_total integer,
    source text NOT NULL DEFAULT '',
    closed_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS idx_training_history ON training_completion_history(deck_id, user_id);

  -- 0.81: console at scale + evidence retention. Deck tags for filtering,
  -- activity timestamp for stall detection, snooze for the attention queue —
  -- and the history table stops cascading away when a person or deck goes:
  -- FKs relax to SET NULL and rows carry name/title snapshots.
  ALTER TABLE training_decks ADD COLUMN IF NOT EXISTS tag text NOT NULL DEFAULT '';
  ALTER TABLE training_assignments ADD COLUMN IF NOT EXISTS progress_at timestamptz;
  ALTER TABLE training_assignments ADD COLUMN IF NOT EXISTS snoozed_until timestamptz;
  ALTER TABLE training_completion_history ADD COLUMN IF NOT EXISTS user_name text NOT NULL DEFAULT '';
  ALTER TABLE training_completion_history ADD COLUMN IF NOT EXISTS user_email text NOT NULL DEFAULT '';
  ALTER TABLE training_completion_history ADD COLUMN IF NOT EXISTS deck_title text NOT NULL DEFAULT '';
  -- Each step is guarded on the catalog (1.10.1): DROP NOT NULL and the
  -- constraint swap take an exclusive lock on the history table, and ADD
  -- FOREIGN KEY a share-row-exclusive lock on users / training_decks plus a
  -- validation scan, on every boot otherwise. A fresh table starts NOT NULL
  -- with CASCADE FKs (the CREATE TABLE above), so the first boot still
  -- runs every step; a later boot finds nothing to do.
  DO $$ BEGIN
    IF EXISTS (
      SELECT 1 FROM pg_attribute
      WHERE attrelid = to_regclass('training_completion_history') AND attname = 'user_id' AND attnum > 0 AND NOT attisdropped AND attnotnull
    ) THEN
      ALTER TABLE training_completion_history ALTER COLUMN user_id DROP NOT NULL;
    END IF;
    IF EXISTS (
      SELECT 1 FROM pg_attribute
      WHERE attrelid = to_regclass('training_completion_history') AND attname = 'deck_id' AND attnum > 0 AND NOT attisdropped AND attnotnull
    ) THEN
      ALTER TABLE training_completion_history ALTER COLUMN deck_id DROP NOT NULL;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = to_regclass('training_completion_history')
        AND conname = 'training_completion_history_user_id_fkey' AND contype = 'f' AND confdeltype = 'n'
    ) THEN
      ALTER TABLE training_completion_history
        DROP CONSTRAINT IF EXISTS training_completion_history_user_id_fkey;
      ALTER TABLE training_completion_history
        ADD CONSTRAINT training_completion_history_user_id_fkey
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = to_regclass('training_completion_history')
        AND conname = 'training_completion_history_deck_id_fkey' AND contype = 'f' AND confdeltype = 'n'
    ) THEN
      ALTER TABLE training_completion_history
        DROP CONSTRAINT IF EXISTS training_completion_history_deck_id_fkey;
      ALTER TABLE training_completion_history
        ADD CONSTRAINT training_completion_history_deck_id_fkey
        FOREIGN KEY (deck_id) REFERENCES training_decks(id) ON DELETE SET NULL;
    END IF;
  END $$;
  UPDATE training_completion_history h
    SET user_name = COALESCE(u.name, h.user_name),
        user_email = COALESCE(u.email, h.user_email)
    FROM users u WHERE u.id = h.user_id AND h.user_name = '';
  UPDATE training_completion_history h
    SET deck_title = COALESCE(d.title, h.deck_title)
    FROM training_decks t JOIN documents d ON d.id = t.document_id
    WHERE t.id = h.deck_id AND h.deck_title = '';

  -- 0.82: auditor-grade evidence + team leads. E-signature completions record
  -- the typed name and a SHA-256 of the exact content confirmed; quiz answers
  -- persist per question for analytics; point-in-time snapshots store the
  -- canonical JSON text they were hashed over (text, not jsonb, so the hash
  -- stays verifiable byte-for-byte); group leads get a scoped team view.
  ALTER TABLE training_decks ADD COLUMN IF NOT EXISTS require_signature integer NOT NULL DEFAULT 0;
  ALTER TABLE training_assignments ADD COLUMN IF NOT EXISTS signed_name text;
  ALTER TABLE training_assignments ADD COLUMN IF NOT EXISTS content_sha256 text;
  ALTER TABLE training_assignments ADD COLUMN IF NOT EXISTS quiz_answers jsonb;
  ALTER TABLE training_completion_history ADD COLUMN IF NOT EXISTS signed_name text;
  ALTER TABLE training_completion_history ADD COLUMN IF NOT EXISTS content_sha256 text;
  ALTER TABLE training_completion_history ADD COLUMN IF NOT EXISTS quiz_answers jsonb;
  -- 1.29.10: what the person who assigned it wrote ("before the audit on
  -- Friday"), and the answers ticked in a quiz that isn't handed in yet. The
  -- second is a draft, not a record: only the assignee reads it, it is in no
  -- report or export, and it goes when the training is confirmed. quiz_sha is
  -- the questions it answers, so an edited quiz never takes old ticks.
  ALTER TABLE training_assignments ADD COLUMN IF NOT EXISTS note text NOT NULL DEFAULT '';
  CREATE TABLE IF NOT EXISTS training_quiz_drafts (
    assignment_id integer PRIMARY KEY REFERENCES training_assignments(id) ON DELETE CASCADE,
    answers jsonb NOT NULL,
    quiz_sha text NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS training_snapshots (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    taken_at timestamptz NOT NULL DEFAULT now(),
    kind text NOT NULL DEFAULT 'manual',
    period text NOT NULL DEFAULT '',
    taken_by text NOT NULL DEFAULT '',
    sha256 text NOT NULL,
    data text NOT NULL
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_training_snapshots_monthly
    ON training_snapshots(period) WHERE kind = 'monthly';
  CREATE TABLE IF NOT EXISTS group_leads (
    group_id integer NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (group_id, user_id)
  );

  -- Quick links: an admin-curated launchpad of external shortcuts (Duo
  -- Central-style bookmarks). A link with no link_groups rows is visible to
  -- every signed-in user; with rows, only to members of those groups (admins
  -- always see everything).
  CREATE TABLE IF NOT EXISTS link_categories (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL,
    position integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS links (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    category_id integer REFERENCES link_categories(id) ON DELETE SET NULL,
    title text NOT NULL,
    url text NOT NULL,
    description text NOT NULL DEFAULT '',
    -- favicon = auto-fetched site icon (cached below); brand = workspace logo;
    -- custom = an uploaded image. icon_file/icon_mime hold the cached favicon
    -- or the custom upload; empty = fall back to a letter tile.
    icon_type text NOT NULL DEFAULT 'favicon',
    icon_file text,
    icon_mime text,
    position integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS link_groups (
    link_id integer NOT NULL REFERENCES links(id) ON DELETE CASCADE,
    group_id integer NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    PRIMARY KEY (link_id, group_id)
  );

  -- --- Quick links 1.17.0 ---------------------------------------------------
  -- An admin can feature a link on everyone's dashboard Quick links
  -- (dashboard_featured) and show it on the sign-in page (signin, only for a
  -- link with no link_groups rows: the sign-in page is public, and the API
  -- refuses the flag on a restricted link and clears it when one is
  -- restricted later).
  ALTER TABLE links ADD COLUMN IF NOT EXISTS dashboard_featured integer NOT NULL DEFAULT 0;
  ALTER TABLE links ADD COLUMN IF NOT EXISTS signin integer NOT NULL DEFAULT 0;
  -- One row per click on a curated link (the Links page, the dashboard's
  -- Quick links, the sign-in page), recorded by a same-origin beacon; the
  -- href itself is never rewritten. user_id is NULL for a click on the
  -- sign-in page and once the account is deleted. Pruned after 90 days
  -- (runDbMaintenance); the counts shown are over the last 30.
  CREATE TABLE IF NOT EXISTS link_clicks (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    link_id integer NOT NULL REFERENCES links(id) ON DELETE CASCADE,
    user_id integer REFERENCES users(id) ON DELETE SET NULL,
    clicked_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS idx_link_clicks_link_at ON link_clicks(link_id, clicked_at);
  CREATE INDEX IF NOT EXISTS idx_link_clicks_user_at ON link_clicks(user_id, clicked_at);
  CREATE INDEX IF NOT EXISTS idx_link_clicks_at ON link_clicks(clicked_at);
  -- A person's own dashboard pins: either a curated link (link_id) or their
  -- own title + URL (link_id NULL). Ordered by position; at most 12 a person
  -- (enforced by the API). They go with the account and with the link.
  CREATE TABLE IF NOT EXISTS user_quick_links (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    link_id integer REFERENCES links(id) ON DELETE CASCADE,
    title text NOT NULL DEFAULT '',
    url text NOT NULL DEFAULT '',
    position integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS idx_user_quick_links_user ON user_quick_links(user_id, position);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_user_quick_links_pin
    ON user_quick_links(user_id, link_id) WHERE link_id IS NOT NULL;

  -- 1.29.2: a person's favorites (lib/favorites): the spaces and documents
  -- they starred, exactly one of the two per row, by position. Only a
  -- pointer: whether they may still open it is asked every time the list is
  -- read. They go with the account, the space and the document.
  CREATE TABLE IF NOT EXISTS user_favorites (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    space_id integer REFERENCES spaces(id) ON DELETE CASCADE,
    document_id integer REFERENCES documents(id) ON DELETE CASCADE,
    position integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((space_id IS NULL) <> (document_id IS NULL))
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_user_favorites_space
    ON user_favorites(user_id, space_id) WHERE space_id IS NOT NULL;
  CREATE UNIQUE INDEX IF NOT EXISTS idx_user_favorites_doc
    ON user_favorites(user_id, document_id) WHERE document_id IS NOT NULL;
  CREATE INDEX IF NOT EXISTS idx_user_favorites_document ON user_favorites(document_id) WHERE document_id IS NOT NULL;
  CREATE INDEX IF NOT EXISTS idx_user_favorites_in_space ON user_favorites(space_id) WHERE space_id IS NOT NULL;

  -- Organization announcements: admin-posted messages shown on every user's
  -- dashboard until they expire, are archived by an admin, or the user
  -- dismisses them for themselves. Email/webhook delivery happens at post
  -- time and doesn't affect who sees the dashboard block.
  CREATE TABLE IF NOT EXISTS announcements (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title text NOT NULL,
    body text NOT NULL DEFAULT '',
    level text NOT NULL DEFAULT 'info',
    author_name text NOT NULL DEFAULT '',
    created_by integer REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz,
    archived_at timestamptz
  );
  CREATE TABLE IF NOT EXISTS announcement_dismissals (
    announcement_id integer NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
    user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (announcement_id, user_id)
  );

  -- Per-user page width preference (normal | wide | full), applied app-wide.
  ALTER TABLE users ADD COLUMN IF NOT EXISTS page_width text NOT NULL DEFAULT 'wide';
  -- How they read documents (lib/reading-prefs): the sheet's width (normal | wide | full,
  -- '' until chosen) and the text's size (small | normal | large).
  ALTER TABLE users ADD COLUMN IF NOT EXISTS read_width text NOT NULL DEFAULT '';
  ALTER TABLE users ADD COLUMN IF NOT EXISTS read_size text NOT NULL DEFAULT 'normal';
  -- Per-user interface scale (compact | default | large | larger), a multiplier
  -- on the fluid root size (globals.css --ui-scale).
  ALTER TABLE users ADD COLUMN IF NOT EXISTS ui_scale text NOT NULL DEFAULT 'default';
  ALTER TABLE users ADD COLUMN IF NOT EXISTS single_key_shortcuts boolean NOT NULL DEFAULT true;
  -- Per-user dark style (1.20.35, lib/dark-style): workspace | slate | graphite | black.
  -- 'workspace' follows Settings → Workspace's default dark style.
  ALTER TABLE users ADD COLUMN IF NOT EXISTS dark_style text NOT NULL DEFAULT 'workspace';

  -- Categories within a space: an optional grouping level for its documents.
  -- Deleting a category never deletes documents (they fall back to General).
  CREATE TABLE IF NOT EXISTS space_categories (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    space_id integer NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
    name text NOT NULL,
    position integer NOT NULL DEFAULT 0
  );
  ALTER TABLE documents ADD COLUMN IF NOT EXISTS
    category_id integer REFERENCES space_categories(id) ON DELETE SET NULL;

  -- Org newsletters: rich (markdown) emails with an editorial workflow.
  -- Lifecycle: draft -> in_review -> (changes_requested -> draft…) ->
  -- approved -> sent. Pre-workflow rows default to 'sent' (they were the
  -- send history). Access is per-user (users.newsletter_role) with an
  -- optional per-newsletter approver list.
  CREATE TABLE IF NOT EXISTS newsletters (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    subject text NOT NULL,
    body text NOT NULL DEFAULT '',
    author_name text NOT NULL DEFAULT '',
    created_by integer REFERENCES users(id) ON DELETE SET NULL,
    audience text NOT NULL DEFAULT '',
    sent_count integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  ALTER TABLE newsletters ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'sent';
  ALTER TABLE newsletters ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'all';
  ALTER TABLE newsletters ADD COLUMN IF NOT EXISTS group_ids text NOT NULL DEFAULT '';
  ALTER TABLE newsletters ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
  ALTER TABLE newsletters ADD COLUMN IF NOT EXISTS sent_at timestamptz;
  UPDATE newsletters SET sent_at = created_at WHERE status = 'sent' AND sent_at IS NULL;
  -- none | contributor | approver (admins implicitly have full access).
  ALTER TABLE users ADD COLUMN IF NOT EXISTS newsletter_role text NOT NULL DEFAULT 'none';
  CREATE TABLE IF NOT EXISTS newsletter_approvers (
    newsletter_id integer NOT NULL REFERENCES newsletters(id) ON DELETE CASCADE,
    user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (newsletter_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS newsletter_comments (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    newsletter_id integer NOT NULL REFERENCES newsletters(id) ON DELETE CASCADE,
    user_id integer REFERENCES users(id) ON DELETE SET NULL,
    author_name text NOT NULL DEFAULT '',
    body text NOT NULL,
    kind text NOT NULL DEFAULT 'comment',
    created_at timestamptz NOT NULL DEFAULT now()
  );

  -- Approved newsletters can be scheduled: the in-app sweeper sends them when
  -- due. scheduled_origin remembers the site origin from when the schedule was
  -- set, so links absolutize correctly outside a request context.
  ALTER TABLE newsletters ADD COLUMN IF NOT EXISTS scheduled_at timestamptz;
  ALTER TABLE newsletters ADD COLUMN IF NOT EXISTS scheduled_origin text NOT NULL DEFAULT '';
  -- Optional per-newsletter sender, picked from the admin-curated list
  -- (setting: newsletter_from_addresses). Empty = the SMTP default From.
  ALTER TABLE newsletters ADD COLUMN IF NOT EXISTS from_address text NOT NULL DEFAULT '';
  -- When set, sending also files the newsletter as a published document in
  -- this space (the archive). Chosen by the author in the draft window.
  ALTER TABLE newsletters ADD COLUMN IF NOT EXISTS
    archive_space_id integer REFERENCES spaces(id) ON DELETE SET NULL;
  -- Sent newsletters surface on every dashboard for a few days; the X hides
  -- one for that user only (mirrors announcement_dismissals).
  CREATE TABLE IF NOT EXISTS newsletter_dismissals (
    newsletter_id integer NOT NULL REFERENCES newsletters(id) ON DELETE CASCADE,
    user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (newsletter_id, user_id)
  );

  -- Cached favicons for external links in documents and newsletters, keyed
  -- by host. stored_name '' = negative cache (site had no usable icon).
  CREATE TABLE IF NOT EXISTS site_icons (
    host text PRIMARY KEY,
    stored_name text NOT NULL DEFAULT '',
    mime text NOT NULL DEFAULT '',
    fetched_at timestamptz NOT NULL DEFAULT now()
  );

  -- Images uploaded for a newsletter (tokens review F5): the only names
  -- /api/newsletter/assets/[name] serves, which it does without a sign-in
  -- (a recipient's mail client fetches them). Before, that route served any
  -- image in the upload store to whoever knew its name. Images that were in
  -- use before this table existed are recorded once by
  -- migrateNewsletterAssets.
  CREATE TABLE IF NOT EXISTS newsletter_assets (
    stored_name text PRIMARY KEY,
    created_by integer REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  );

  -- Files attached to a newsletter and sent WITH the email (real MIME
  -- attachments), not just linked. Stored like document attachments.
  CREATE TABLE IF NOT EXISTS newsletter_files (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    newsletter_id integer NOT NULL REFERENCES newsletters(id) ON DELETE CASCADE,
    filename text NOT NULL,
    stored_name text NOT NULL,
    mime_type text NOT NULL DEFAULT 'application/octet-stream',
    size integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now()
  );

  -- 1.20.31: a newsletter sent through Microsoft 365 goes out in the
  -- background, paced under Exchange's sending limits (lib/newsletter-delivery):
  -- one job per newsletter (the rendered mail, who asked, where it stands)
  -- and one row per recipient (queued, sent or failed, with the reason).
  CREATE TABLE IF NOT EXISTS newsletter_send_jobs (
    newsletter_id integer PRIMARY KEY REFERENCES newsletters(id) ON DELETE CASCADE,
    payload text NOT NULL,
    audience text NOT NULL DEFAULT '',
    actor_id integer,
    actor_name text NOT NULL DEFAULT '',
    scheduled boolean NOT NULL DEFAULT false,
    state text NOT NULL DEFAULT 'sending',
    paused_until timestamptz,
    stop_reason text NOT NULL DEFAULT '',
    finished_once boolean NOT NULL DEFAULT false,
    claimed_until timestamptz,
    last_batch_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    finished_at timestamptz
  );
  CREATE TABLE IF NOT EXISTS newsletter_deliveries (
    newsletter_id integer NOT NULL REFERENCES newsletters(id) ON DELETE CASCADE,
    email text NOT NULL,
    state text NOT NULL DEFAULT 'queued',
    error text NOT NULL DEFAULT '',
    attempts integer NOT NULL DEFAULT 0,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (newsletter_id, email)
  );

  -- 1.20.32: the outbox for the workspace's email through Microsoft 365
  -- (lib/mail-outbox). Every message is built to MIME when it is queued and
  -- kept sealed with the master key (it can hold sign-in links) until it is
  -- sent, when the body is wiped; the row's metadata is kept 30 days.
  -- mail_send_ledger is the one sending budget of the mailbox (one row per
  -- send handed to Microsoft, by the outbox or a newsletter), and
  -- mail_outbox_control its single row: the pause, and the lock every claim
  -- takes, so several instances together stay under Exchange's limits.
  CREATE TABLE IF NOT EXISTS mail_outbox (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT now(),
    priority smallint NOT NULL DEFAULT 1,
    kind text NOT NULL DEFAULT '',
    recipient_count integer NOT NULL DEFAULT 1,
    recipients text NOT NULL DEFAULT '',
    subject text NOT NULL DEFAULT '',
    message_id text NOT NULL DEFAULT '',
    mime text,
    size integer NOT NULL DEFAULT 0,
    status text NOT NULL DEFAULT 'queued',
    attempts integer NOT NULL DEFAULT 0,
    next_attempt_at timestamptz NOT NULL DEFAULT now(),
    last_error text NOT NULL DEFAULT '',
    claimed_at timestamptz,
    claimed_by text,
    posted_at timestamptz,
    sent_at timestamptz,
    settle_checks integer NOT NULL DEFAULT 0,
    ref_type text,
    ref_id bigint,
    updated_at timestamptz NOT NULL DEFAULT now(),
    -- The envelope recipients as parsed (recipients is the admin's display copy).
    rcpt text[] NOT NULL DEFAULT '{}',
    -- When it last went into the queue (enqueue, Retry, Send again): "waiting" counts from here.
    queued_at timestamptz NOT NULL DEFAULT now(),
    -- The budget's row for the current claim, given back when nothing reached Microsoft.
    ledger_id bigint,
    -- Tries that Microsoft answered 500/502 (429s and refusals are not counted here).
    transient_attempts integer NOT NULL DEFAULT 0,
    -- Refusals that would repeat for everyone, and the last one's time.
    refusals integer NOT NULL DEFAULT 0,
    refused_at timestamptz,
    -- Sign-ins that got no answer (nothing left; tried again with a growing wait).
    signin_failures integer NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_mail_outbox_queue ON mail_outbox (priority, id) WHERE status = 'queued';
  CREATE INDEX IF NOT EXISTS idx_mail_outbox_status ON mail_outbox (status, updated_at);
  CREATE INDEX IF NOT EXISTS idx_mail_outbox_ref ON mail_outbox (ref_type, ref_id) WHERE ref_type IS NOT NULL;
  CREATE TABLE IF NOT EXISTS mail_send_ledger (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    at timestamptz NOT NULL DEFAULT now(),
    recipients integer NOT NULL DEFAULT 1,
    source text NOT NULL DEFAULT ''
  );
  CREATE INDEX IF NOT EXISTS idx_mail_send_ledger_at ON mail_send_ledger (at);
  CREATE TABLE IF NOT EXISTS mail_outbox_control (
    id integer PRIMARY KEY CHECK (id = 1),
    paused_until timestamptz,
    pause_reason text NOT NULL DEFAULT '',
    pause_kind text NOT NULL DEFAULT '',
    noticed_reason text NOT NULL DEFAULT '',
    noticed_at timestamptz,
    failure_notice_at timestamptz,
    -- The end of Microsoft's own slow-down, kept apart so lifting a refusal never lifts it.
    rate_until timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now()
  );
  DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM mail_outbox_control WHERE id = 1) THEN INSERT INTO mail_outbox_control (id) VALUES (1) ON CONFLICT (id) DO NOTHING; END IF; END $$;
  -- 1.21.5: email through Azure Communication Services (lib/mail-outbox, lib/mail-acs).
  -- provider_op is the send's Operation-Id (ours, stamped before the POST, so a send
  -- whose answer never came can be looked up); a row ACS accepted is 'accepted' until
  -- its result is known, and provider_check_at is when it is looked up next.
  ALTER TABLE mail_outbox ADD COLUMN IF NOT EXISTS provider_op text NOT NULL DEFAULT '';
  ALTER TABLE mail_outbox ADD COLUMN IF NOT EXISTS provider_check_at timestamptz;
  CREATE INDEX IF NOT EXISTS idx_mail_outbox_accepted ON mail_outbox (provider_check_at) WHERE status = 'accepted';
  -- 1.25.0: one outbox for every email (lib/mail-outbox). Every message goes
  -- through here, SMTP included, so each one has a row the admin can see,
  -- search and send again.
  --   route          'workspace': the way chosen under Settings → Email
  --                  (SMTP, Microsoft 365 or ACS, read when it is sent);
  --                  'desk': through the desk's Microsoft 365 connection
  --                  as the help mailbox (lib/helpdesk/m365/send).
  --   transport      what it went (or goes) through: smtp, m365, acs,
  --                  graph ('' on a row from before 1.25.0 until the
  --                  migration fills it).
  --   from_addr      the From's bare address; envelope_from the SMTP
  --                  envelope sender (Return-Path) it was given ('' = the
  --                  From's, only when nothing else is known).
  --   ticket_id, hd_mailbox_id   the desk ticket and help address it is about.
  --   smtp_fallback  a desk row whose help address allows SMTP when
  --                  Microsoft 365 fails.
  --   note           one sentence on how it went that is not an error ("Sent
  --                  by SMTP: Microsoft 365 refused it").
  --   resent_from    the row this one is a Resend of.
  -- A sent message's body is kept (sealed) MAIL_SENT_BODY_KEEP_DAYS days for
  -- Resend, except sign-in links and the like, wiped at once.
  -- mail_outbox_control.desk_hold_*: the desk's Microsoft 365 refused every
  -- reply (its sign-in, a 403, the connection removed): desk rows wait, with
  -- the reason, until it is fixed or an agent presses Retry all.
  ALTER TABLE mail_outbox ADD COLUMN IF NOT EXISTS route text NOT NULL DEFAULT 'workspace';
  ALTER TABLE mail_outbox ADD COLUMN IF NOT EXISTS transport text NOT NULL DEFAULT '';
  ALTER TABLE mail_outbox ADD COLUMN IF NOT EXISTS from_addr text NOT NULL DEFAULT '';
  ALTER TABLE mail_outbox ADD COLUMN IF NOT EXISTS envelope_from text NOT NULL DEFAULT '';
  ALTER TABLE mail_outbox ADD COLUMN IF NOT EXISTS ticket_id integer;
  ALTER TABLE mail_outbox ADD COLUMN IF NOT EXISTS hd_mailbox_id integer;
  ALTER TABLE mail_outbox ADD COLUMN IF NOT EXISTS smtp_fallback boolean NOT NULL DEFAULT false;
  ALTER TABLE mail_outbox ADD COLUMN IF NOT EXISTS note text NOT NULL DEFAULT '';
  ALTER TABLE mail_outbox ADD COLUMN IF NOT EXISTS resent_from bigint;
  -- A desk reply From a send-from address (lib/helpdesk/send-addresses): the
  -- address's id, and the From it goes out with when the provider refuses
  -- that address (the workspace address under the same name).
  ALTER TABLE mail_outbox ADD COLUMN IF NOT EXISTS send_address_id integer;
  ALTER TABLE mail_outbox ADD COLUMN IF NOT EXISTS alt_from text NOT NULL DEFAULT '';
  CREATE INDEX IF NOT EXISTS idx_mail_outbox_created ON mail_outbox (created_at DESC, id DESC);
  CREATE INDEX IF NOT EXISTS idx_mail_outbox_ticket ON mail_outbox (ticket_id) WHERE ticket_id IS NOT NULL;
  CREATE INDEX IF NOT EXISTS idx_mail_outbox_desk ON mail_outbox (status) WHERE route = 'desk';
  ALTER TABLE mail_outbox_control ADD COLUMN IF NOT EXISTS desk_hold_reason text NOT NULL DEFAULT '';
  ALTER TABLE mail_outbox_control ADD COLUMN IF NOT EXISTS desk_hold_code text NOT NULL DEFAULT '';
  ALTER TABLE mail_outbox_control ADD COLUMN IF NOT EXISTS desk_hold_at timestamptz;
  ALTER TABLE mail_outbox_control ADD COLUMN IF NOT EXISTS desk_retry_at timestamptz;
  ALTER TABLE mail_outbox_control ADD COLUMN IF NOT EXISTS desk_noticed_reason text NOT NULL DEFAULT '';
  ALTER TABLE mail_outbox_control ADD COLUMN IF NOT EXISTS desk_noticed_at timestamptz;
  -- Bounce handling (lib/helpdesk/bounce, lib/helpdesk/bounce-record): an
  -- email the recipient's server returned later. The row stays 'sent' (the
  -- queue never reads these columns); what came back is kept beside it.
  --   bounced_at     when the bounce was recorded (NULL = none came back).
  --   bounce_kind    'failed' (returned) or 'delayed' (the server is still
  --                  trying); a failure replaces a delay, never the reverse.
  --   bounce_status  the enhanced status code ("5.1.1"), '' when none.
  --   bounce_reason  one plain sentence for the agent.
  --   bounce_detail  the mail server's own diagnostic, one line. A
  --                  stranger's text: shown as text only.
  --   bounce_rcpt    which of the row's recipients it came back for.
  -- A bounce names the email by its Message-ID, so that is indexed the way
  -- it is compared: without angle brackets, lower-cased. A ticket's delivery
  -- line asks whether a bounced copy was sent again since (resent_from).
  ALTER TABLE mail_outbox ADD COLUMN IF NOT EXISTS bounced_at timestamptz;
  ALTER TABLE mail_outbox ADD COLUMN IF NOT EXISTS bounce_kind text NOT NULL DEFAULT '';
  ALTER TABLE mail_outbox ADD COLUMN IF NOT EXISTS bounce_status text NOT NULL DEFAULT '';
  ALTER TABLE mail_outbox ADD COLUMN IF NOT EXISTS bounce_reason text NOT NULL DEFAULT '';
  ALTER TABLE mail_outbox ADD COLUMN IF NOT EXISTS bounce_detail text NOT NULL DEFAULT '';
  ALTER TABLE mail_outbox ADD COLUMN IF NOT EXISTS bounce_rcpt text[] NOT NULL DEFAULT '{}';
  CREATE INDEX IF NOT EXISTS idx_mail_outbox_message_id ON mail_outbox (lower(btrim(message_id, '<> '))) WHERE message_id <> '';
  CREATE INDEX IF NOT EXISTS idx_mail_outbox_resent ON mail_outbox (resent_from) WHERE resent_from IS NOT NULL;

  -- Document comments (0.38): a flat discussion under each document, with
  -- @mentions. Admin-deleted comments stay as rows (deleted_at set) so the
  -- thread keeps its shape; their body is never returned to clients.
  CREATE TABLE IF NOT EXISTS doc_comments (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    document_id integer NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    user_id integer REFERENCES users(id) ON DELETE SET NULL,
    author_name text NOT NULL DEFAULT '',
    body text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    deleted_at timestamptz,
    deleted_by text NOT NULL DEFAULT ''
  );
  -- 1.29.3: when its author last changed the words. NULL: never.
  ALTER TABLE doc_comments ADD COLUMN IF NOT EXISTS edited_at timestamptz;
  CREATE INDEX IF NOT EXISTS doc_comments_doc_idx ON doc_comments(document_id);
  CREATE TABLE IF NOT EXISTS doc_comment_mentions (
    comment_id integer NOT NULL REFERENCES doc_comments(id) ON DELETE CASCADE,
    user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (comment_id, user_id)
  );
  -- Mention notifications reuse announcements, targeted at ONE user
  -- (target_user_id NULL = org-wide, the pre-0.38 behavior) and optionally
  -- carrying a link rendered as a button on the dashboard block.
  ALTER TABLE announcements ADD COLUMN IF NOT EXISTS
    target_user_id integer REFERENCES users(id) ON DELETE CASCADE;
  ALTER TABLE announcements ADD COLUMN IF NOT EXISTS link text NOT NULL DEFAULT '';

  -- A second provider's attribute path, beside graph_path (0.96). Not a rename:
  -- graph_path is in the DirectorySettings API contract and the print-columns
  -- validator, and the two are structurally different anyway —
  -- onPremisesExtensionAttributes.extensionAttribute1 against
  -- customSchemas.HR.employee_id. One column each, one input each in the mapper.
  ALTER TABLE directory_fields ADD COLUMN IF NOT EXISTS google_path text NOT NULL DEFAULT '';

  -- (Image upload tickets, 1.1, stood here: they are file_requests since
  -- 1.29.1, declared after the helpdesk tables, lib/file-requests-schema.)

  -- --- Directory registry (1.2) ----------------------------------------------
  --
  -- directory_fields stops being "a label plus a Graph path" and becomes the
  -- directory's schema. Built-in columns (title, department, office, assistant)
  -- are seeded as rows with builtin = 1 so the same machinery -- options with
  -- an admin-defined order, value maps, mappings, group-by -- reaches them.
  --   kind          text | choice | people
  --   multi         a choice/people field can hold several values
  --   group_by      offered in the directory's "Group by" menu
  --   options       ordered [{value, label, matches[], color, hidden}]
  --   value_format  raw | label | code_label  (how a value with an option shows)
  --   show_with     render this field's chips beside another field's value
  --   highlight     chips in the accent colour (existing tag fields keep it)
  --   inverse_label people fields: the label on the other end ("Assists")
  --   mappings      {microsoft?: Mapping, google?: Mapping} -- see
  --                 directory-mapping.ts. graph_path/google_path stay as the
  --                 legacy single-property form the older overlay reads.
  ALTER TABLE directory_fields ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'text';
  ALTER TABLE directory_fields ADD COLUMN IF NOT EXISTS multi integer NOT NULL DEFAULT 0;
  ALTER TABLE directory_fields ADD COLUMN IF NOT EXISTS group_by integer NOT NULL DEFAULT 0;
  ALTER TABLE directory_fields ADD COLUMN IF NOT EXISTS builtin integer NOT NULL DEFAULT 0;
  ALTER TABLE directory_fields ADD COLUMN IF NOT EXISTS options jsonb NOT NULL DEFAULT '[]'::jsonb;
  ALTER TABLE directory_fields ADD COLUMN IF NOT EXISTS value_format text NOT NULL DEFAULT 'raw';
  ALTER TABLE directory_fields ADD COLUMN IF NOT EXISTS show_with text NOT NULL DEFAULT '';
  ALTER TABLE directory_fields ADD COLUMN IF NOT EXISTS highlight integer NOT NULL DEFAULT 0;
  ALTER TABLE directory_fields ADD COLUMN IF NOT EXISTS inverse_label text NOT NULL DEFAULT '';
  ALTER TABLE directory_fields ADD COLUMN IF NOT EXISTS link_direction text NOT NULL DEFAULT 'out';
  ALTER TABLE directory_fields ADD COLUMN IF NOT EXISTS mappings jsonb NOT NULL DEFAULT '{}'::jsonb;

  -- Two layers per person. synced = what the provider's mappings produced on
  -- the last run, replaced wholesale each sync; custom = what an admin typed,
  -- which no sync ever writes. The effective value is custom over synced, per
  -- key. provider_record is the raw user object the provider returned (minus
  -- the photo), so a mapping can be previewed and re-applied without another
  -- sync. pin_order is admin-owned like hidden: never named in the upsert.
  ALTER TABLE directory_people ADD COLUMN IF NOT EXISTS synced jsonb NOT NULL DEFAULT '{}'::jsonb;
  ALTER TABLE directory_people ADD COLUMN IF NOT EXISTS provider_record jsonb;
  ALTER TABLE directory_people ADD COLUMN IF NOT EXISTS pin_order integer;
  -- 1.3: the 48px thumbnail stays in photo (every list row carries it); a
  -- 240px copy for profiles and contact cards lives apart so listing the
  -- directory never ships it. A field can be a date, and a date can mean
  -- something (start date, birthday) -- see directory-display milestones.
  ALTER TABLE directory_people ADD COLUMN IF NOT EXISTS photo_large text NOT NULL DEFAULT '';
  ALTER TABLE directory_fields ADD COLUMN IF NOT EXISTS date_role text NOT NULL DEFAULT '';
  ALTER TABLE directory_fields ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'everyone';

  -- People-kind fields: a relation between two rows, queried from both ends,
  -- owned by whoever wrote it. The old single assistant_id is folded in here by
  -- migrateDirectoryRegistry and no longer read.
  CREATE TABLE IF NOT EXISTS directory_person_links (
    person_id integer NOT NULL REFERENCES directory_people(id) ON DELETE CASCADE,
    field_key text NOT NULL,
    target_id integer NOT NULL REFERENCES directory_people(id) ON DELETE CASCADE,
    source text NOT NULL DEFAULT 'manual',
    sort integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (person_id, field_key, target_id),
    CHECK (person_id <> target_id)
  );
  CREATE INDEX IF NOT EXISTS idx_directory_links_target
    ON directory_person_links(target_id, field_key);

  -- --- Role-based access control (0.91) ------------------------------------
  --
  -- Three tables. Roles hold permissions; assignments bind a role to a subject
  -- (a user or a group) at a scope (workspace-wide, or one space).
  --
  -- Permission keys are stored as plain text and validated against the
  -- code-defined catalog in lib/permissions.ts on write. They are deliberately
  -- NOT a foreign key to a permissions table: the catalog ships with the code,
  -- so a downgrade must not fail on rows referencing a key it doesn't know —
  -- unknown keys are ignored on read, which fails closed.
  CREATE TABLE IF NOT EXISTS roles (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    key text NOT NULL UNIQUE,
    name text NOT NULL,
    description text NOT NULL DEFAULT '',
    -- Built-in roles are seeded from PRESET_ROLES and cannot be deleted; their
    -- permission sets are reset to the catalog on every boot so an upgrade
    -- that adds a permission grants it without a migration.
    is_builtin boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS role_permissions (
    role_id integer NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    permission text NOT NULL,
    PRIMARY KEY (role_id, permission)
  );
  CREATE TABLE IF NOT EXISTS role_assignments (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    role_id integer NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    -- Exactly one of user_id / group_id is set (enforced below).
    user_id integer REFERENCES users(id) ON DELETE CASCADE,
    group_id integer REFERENCES groups(id) ON DELETE CASCADE,
    -- 'global' applies everywhere; 'space' applies to space_id only.
    scope_type text NOT NULL DEFAULT 'global',
    space_id integer REFERENCES spaces(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT role_assignment_subject CHECK (
      (user_id IS NOT NULL AND group_id IS NULL) OR (user_id IS NULL AND group_id IS NOT NULL)
    ),
    CONSTRAINT role_assignment_scope CHECK (
      (scope_type = 'global' AND space_id IS NULL) OR
      (scope_type = 'space'  AND space_id IS NOT NULL)
    )
  );
  -- One assignment per (subject, role, scope). Partial uniques because NULLs
  -- don't compare equal, so a plain UNIQUE would let duplicates through.
  CREATE UNIQUE INDEX IF NOT EXISTS idx_ra_user_global
    ON role_assignments (user_id, role_id) WHERE user_id IS NOT NULL AND scope_type = 'global';
  CREATE UNIQUE INDEX IF NOT EXISTS idx_ra_user_space
    ON role_assignments (user_id, role_id, space_id) WHERE user_id IS NOT NULL AND scope_type = 'space';
  CREATE UNIQUE INDEX IF NOT EXISTS idx_ra_group_global
    ON role_assignments (group_id, role_id) WHERE group_id IS NOT NULL AND scope_type = 'global';
  CREATE UNIQUE INDEX IF NOT EXISTS idx_ra_group_space
    ON role_assignments (group_id, role_id, space_id) WHERE group_id IS NOT NULL AND scope_type = 'space';
  -- The hot path is "everything this user holds", resolved once per request.
  CREATE INDEX IF NOT EXISTS idx_ra_user ON role_assignments (user_id) WHERE user_id IS NOT NULL;
  CREATE INDEX IF NOT EXISTS idx_ra_group ON role_assignments (group_id) WHERE group_id IS NOT NULL;

  -- Keep the legacy ladder and the new assignments in step, in the database
  -- rather than in application code.
  --
  -- users.role is written from several places — the admin API, SCIM
  -- provisioning, SSO just-in-time creation, the first-run bootstrap — and
  -- until 0.92 removes the ladder entirely, every one of them must also produce
  -- an assignment or the user silently has no permissions. Finding all those
  -- writers and remembering to patch each is exactly the kind of "did we get
  -- them all?" problem this rewrite exists to stop having, so the invariant
  -- lives next to the data instead.
  --
  -- Only the four LADDER rungs at global scope are touched. Custom roles,
  -- space-scoped grants, and the seeded delegated roles (Announcements
  -- manager, Newsletter approver, …) are never created or removed by this —
  -- they are built-in too, and an unqualified is_builtin test would have wiped
  -- someone's section delegation the moment an admin changed their role.
  CREATE OR REPLACE FUNCTION compass_sync_ladder_assignment() RETURNS trigger AS $fn$
  BEGIN
    DELETE FROM role_assignments ra
     USING roles r
     WHERE ra.role_id = r.id AND r.is_builtin
       AND r.key IN ('viewer','editor','approver','admin')
       AND ra.user_id = NEW.id AND ra.scope_type = 'global' AND r.key <> NEW.role;
    INSERT INTO role_assignments (role_id, user_id, scope_type)
    SELECT r.id, NEW.id, 'global' FROM roles r WHERE r.is_builtin AND r.key = NEW.role
    ON CONFLICT DO NOTHING;
    RETURN NEW;
  END;
  $fn$ LANGUAGE plpgsql;

  -- Shadow-mode observations for the 0.92 authorization port. Each row is a
  -- (route, permission, legacy answer, RBAC answer) combination with a counter,
  -- so the table stays small however much traffic flows through it. A row where
  -- the two answers differ is a porting bug, and the count of such rows is the
  -- gate on flipping enforcement over.
  CREATE TABLE IF NOT EXISTS authz_shadow (
    route text NOT NULL,
    permission text NOT NULL,
    legacy_allowed boolean NOT NULL,
    rbac_allowed boolean NOT NULL,
    hits bigint NOT NULL DEFAULT 0,
    first_seen timestamptz NOT NULL DEFAULT now(),
    last_seen timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (route, permission, legacy_allowed, rbac_allowed)
  );

  -- The trigger is created once (1.10.1): DROP TRIGGER takes an exclusive
  -- lock on users and CREATE TRIGGER a share-row-exclusive one, on every
  -- boot otherwise. The function it calls is CREATE OR REPLACE'd above, so
  -- a change to the function reaches the existing trigger without
  -- recreating it; a change to the trigger's own definition (its events)
  -- needs a new name or a one-shot migration.
  DO $$ BEGIN
    IF NOT EXISTS (
      SELECT 1 FROM pg_trigger WHERE tgrelid = to_regclass('users') AND tgname = 'compass_users_ladder_sync'
    ) THEN
      CREATE TRIGGER compass_users_ladder_sync
        AFTER INSERT OR UPDATE OF role ON users
        FOR EACH ROW EXECUTE FUNCTION compass_sync_ladder_assignment();
    END IF;
  END $$;

  -- 1.16.0: who set the account's email. 1 when its owner typed it on their
  -- profile (unverified), 0 when an administrator, SCIM or the identity
  -- provider did. A self-set email never links an SSO identity, matches a
  -- synced group member or links a directory profile. Created once, after
  -- audit_log: every profile email change the audit log recorded on a local
  -- account is backfilled as 1. An account already linked to SSO is not
  -- marked: its owner could not edit the email once linked, so it is the
  -- one the identity provider matched.
  DO $$ BEGIN
    IF NOT EXISTS (
      SELECT 1 FROM pg_attribute
      WHERE attrelid = to_regclass('users') AND attname = 'email_self_set' AND attnum > 0 AND NOT attisdropped
    ) THEN
      ALTER TABLE users ADD COLUMN email_self_set integer NOT NULL DEFAULT 0;
      UPDATE users u SET email_self_set = 1
       WHERE u.email <> '' AND u.auth_provider = 'local'
         AND EXISTS (SELECT 1 FROM audit_log a
                      WHERE a.actor_id = u.id AND a.action = 'account.profile_updated'
                        AND a.details->>'email_changed' = 'true');
    END IF;
  END $$;
  -- The password step and the sign-in lookup match on these (1.16.0).
  CREATE INDEX IF NOT EXISTS idx_users_username_lower ON users(lower(username));
  CREATE INDEX IF NOT EXISTS idx_users_email_lower ON users(lower(email));

  -- --- Dashboard 1.17.0 ------------------------------------------------------
  -- The home dashboard sections a person has switched off with Edit
  -- dashboard (keys from lib/dashboard-sections). Empty = everything shown,
  -- so a new section appears for everyone until they hide it.
  ALTER TABLE users ADD COLUMN IF NOT EXISTS dashboard_hidden text[] NOT NULL DEFAULT '{}';

  --- Handbooks 1.18.0 ------------------------------------------------------
  -- A handbook is a named, ordered bundle of published documents from any
  -- spaces, in sections, read, printed and (policy_ack) confirmed as one
  -- (lib/handbooks). space_id NULL = a workspace handbook, otherwise the
  -- space that owns it (deleting the space removes its handbooks, never the
  -- documents). status 'draft' (its editors only) or 'published'. audience
  -- 'all' = everyone (workspace) or everyone who can read the space (space
  -- handbook), 'groups' = the handbook_audience groups. Items reference
  -- documents and go with them on purge; a trashed or unpublished document
  -- is left out of every read rather than removed. New tables and
  -- metadata-only column adds (constant defaults): a 1.17 binary on the same
  -- database is unaffected.
  CREATE TABLE IF NOT EXISTS handbooks (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title text NOT NULL,
    introduction text NOT NULL DEFAULT '',
    space_id integer REFERENCES spaces(id) ON DELETE CASCADE,
    status text NOT NULL DEFAULT 'draft',
    audience text NOT NULL DEFAULT 'all',
    confirm_whole integer NOT NULL DEFAULT 0,
    require_signature integer NOT NULL DEFAULT 0,
    created_by integer REFERENCES users(id) ON DELETE SET NULL,
    created_by_name text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_by_name text NOT NULL DEFAULT '',
    updated_at timestamptz NOT NULL DEFAULT now(),
    published_at timestamptz
  );
  CREATE INDEX IF NOT EXISTS idx_handbooks_space ON handbooks(space_id) WHERE space_id IS NOT NULL;
  CREATE INDEX IF NOT EXISTS idx_handbooks_created_by ON handbooks(created_by) WHERE created_by IS NOT NULL;
  CREATE TABLE IF NOT EXISTS handbook_sections (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    handbook_id integer NOT NULL REFERENCES handbooks(id) ON DELETE CASCADE,
    title text NOT NULL DEFAULT '',
    position integer NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_handbook_sections_hb ON handbook_sections(handbook_id, position);
  -- One row per document per handbook, ordered within its section by position.
  CREATE TABLE IF NOT EXISTS handbook_items (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    handbook_id integer NOT NULL REFERENCES handbooks(id) ON DELETE CASCADE,
    section_id integer NOT NULL REFERENCES handbook_sections(id) ON DELETE CASCADE,
    document_id integer NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    position integer NOT NULL DEFAULT 0,
    UNIQUE (handbook_id, document_id)
  );
  CREATE INDEX IF NOT EXISTS idx_handbook_items_section ON handbook_items(section_id, position);
  -- "Is this document in a published handbook?" (no orphans, access) and the purge cascade.
  CREATE INDEX IF NOT EXISTS idx_handbook_items_doc ON handbook_items(document_id);
  CREATE TABLE IF NOT EXISTS handbook_audience (
    handbook_id integer NOT NULL REFERENCES handbooks(id) ON DELETE CASCADE,
    group_id integer NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    PRIMARY KEY (handbook_id, group_id)
  );
  CREATE INDEX IF NOT EXISTS idx_handbook_audience_group ON handbook_audience(group_id);
  -- A whole-handbook confirmation, for reporting: who, when, and of which
  -- contents (fingerprint = sha256 of the ordered "doc_id:version_id" list,
  -- items = that list as JSON). The per-policy rows are acknowledgements as
  -- always. Like the ledger, a record outlives its handbook and its person:
  -- both references SET NULL and the names are snapshots.
  CREATE TABLE IF NOT EXISTS handbook_confirmations (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    handbook_id integer REFERENCES handbooks(id) ON DELETE SET NULL,
    handbook_title text NOT NULL DEFAULT '',
    user_id integer REFERENCES users(id) ON DELETE SET NULL,
    user_name text NOT NULL DEFAULT '',
    confirmed_at timestamptz NOT NULL DEFAULT now(),
    fingerprint text NOT NULL,
    items jsonb NOT NULL DEFAULT '[]',
    policies_confirmed integer NOT NULL DEFAULT 0,
    signed_name text,
    ip text NOT NULL DEFAULT '',
    user_agent text NOT NULL DEFAULT ''
  );
  CREATE INDEX IF NOT EXISTS idx_handbook_conf_hb ON handbook_confirmations(handbook_id, user_id, confirmed_at DESC);
  -- One record per handbook, person and contents: two submits at once write
  -- one (insertHandbookConfirmation's ON CONFLICT DO NOTHING). The table is
  -- new in 1.18.0, so no earlier binary wrote duplicates this could trip on;
  -- a deleted handbook's records (handbook_id NULL) never conflict.
  CREATE UNIQUE INDEX IF NOT EXISTS idx_handbook_conf_once ON handbook_confirmations(handbook_id, user_id, fingerprint);
  CREATE INDEX IF NOT EXISTS idx_handbook_conf_user ON handbook_confirmations(user_id) WHERE user_id IS NOT NULL;
  -- "Where people find it": 'space' (listed as usual) or 'handbook_only'
  -- (hidden from ordinary readers outside its handbooks, but only while it
  -- is in a published handbook: handbookOnlyEffectiveSql). Summary points
  -- ("In short", up to 5) and "applies to" belong to the policy page.
  ALTER TABLE documents ADD COLUMN IF NOT EXISTS find_mode text NOT NULL DEFAULT 'space';
  ALTER TABLE documents ADD COLUMN IF NOT EXISTS summary_points text[] NOT NULL DEFAULT '{}';
  ALTER TABLE documents ADD COLUMN IF NOT EXISTS applies_to text NOT NULL DEFAULT '';
  -- 1.38.0: a cover at the top of the document, and of what a template starts.
  ALTER TABLE documents ADD COLUMN IF NOT EXISTS cover boolean NOT NULL DEFAULT false;
  ALTER TABLE doc_templates ADD COLUMN IF NOT EXISTS cover boolean NOT NULL DEFAULT false;
  --- end Handbooks 1.18.0 --------------------------------------------------

  --- Helpdesk 1.19.0 ------------------------------------------------------
  -- The Enterprise helpdesk ("helpdesk" licence feature; lib/helpdesk/*).
  -- Requesters are the workspace's own users; agents work tickets in /desk
  -- for the teams they belong to (hd_team_members). Every table is new and
  -- every column default constant (the ticket number's sequence default is
  -- on a new table), so a 1.18 binary on the same database is unaffected.
  -- Names on tickets and messages are snapshots: a deleted user leaves the
  -- history readable (references SET NULL).
  CREATE TABLE IF NOT EXISTS hd_teams (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL UNIQUE,
    description text NOT NULL DEFAULT '',
    icon text NOT NULL DEFAULT '',
    email_alias text NOT NULL DEFAULT '',
    position integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS hd_team_members (
    team_id integer NOT NULL REFERENCES hd_teams(id) ON DELETE CASCADE,
    user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role text NOT NULL DEFAULT 'agent',
    PRIMARY KEY (team_id, user_id)
  );
  CREATE INDEX IF NOT EXISTS idx_hd_team_members_user ON hd_team_members(user_id);
  -- Office hours per team, holidays and per-team reply targets (agent L,
  -- lib/helpdesk/calendars-schema).
  ${HD_CALENDARS_SCHEMA}
  -- An agent's availability (the desk's top bar): one row per agent who set it.
  CREATE TABLE IF NOT EXISTS hd_agent_prefs (
    user_id integer PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    availability text NOT NULL DEFAULT 'available',
    updated_at timestamptz NOT NULL DEFAULT now()
  );
  -- Workflows: definition = the published steps new runs pin (by version);
  -- draft = unpublished edits (NULL = none). Publishing copies draft into
  -- definition and bumps version.
  CREATE TABLE IF NOT EXISTS hd_workflows (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    slug text NOT NULL UNIQUE,
    title text NOT NULL,
    description text NOT NULL DEFAULT '',
    definition jsonb NOT NULL DEFAULT '{"trigger":{},"steps":[]}',
    draft jsonb,
    published integer NOT NULL DEFAULT 0,
    version integer NOT NULL DEFAULT 1,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  );
  -- What people pick in Get help; form = HdFormField[] (lib/helpdesk/types).
  CREATE TABLE IF NOT EXISTS hd_request_types (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    slug text NOT NULL UNIQUE,
    title text NOT NULL,
    description text NOT NULL DEFAULT '',
    icon text NOT NULL DEFAULT '',
    team_id integer REFERENCES hd_teams(id) ON DELETE SET NULL,
    category text NOT NULL DEFAULT '',
    form jsonb NOT NULL DEFAULT '[]',
    workflow_id integer REFERENCES hd_workflows(id) ON DELETE SET NULL,
    sla_priority text NOT NULL DEFAULT 'normal',
    visibility text NOT NULL DEFAULT 'all',
    active integer NOT NULL DEFAULT 1,
    position integer NOT NULL DEFAULT 0,
    eta_label text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS hd_request_type_groups (
    request_type_id integer NOT NULL REFERENCES hd_request_types(id) ON DELETE CASCADE,
    group_id integer NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    PRIMARY KEY (request_type_id, group_id)
  );
  CREATE INDEX IF NOT EXISTS idx_hd_rt_groups_group ON hd_request_type_groups(group_id);
  -- One target row per priority; business_hours 1 = minutes count only the
  -- helpdesk_settings hours (lib/helpdesk/sla).
  CREATE TABLE IF NOT EXISTS hd_sla_policies (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL DEFAULT '',
    priority text NOT NULL UNIQUE,
    first_reply_minutes integer NOT NULL,
    resolve_minutes integer NOT NULL,
    business_hours integer NOT NULL DEFAULT 1
  );
  -- Display numbers (#1047): a sequence from 1001, never reused.
  CREATE SEQUENCE IF NOT EXISTS hd_ticket_number_seq START WITH 1001;
  CREATE TABLE IF NOT EXISTS hd_tickets (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    number integer NOT NULL UNIQUE DEFAULT nextval('hd_ticket_number_seq'),
    subject text NOT NULL,
    requester_id integer REFERENCES users(id) ON DELETE SET NULL,
    requester_name text NOT NULL DEFAULT '',
    requester_email text NOT NULL DEFAULT '',
    team_id integer REFERENCES hd_teams(id) ON DELETE SET NULL,
    assignee_id integer REFERENCES users(id) ON DELETE SET NULL,
    status text NOT NULL DEFAULT 'new',
    priority text NOT NULL DEFAULT 'normal',
    category text NOT NULL DEFAULT '',
    tags text[] NOT NULL DEFAULT '{}',
    request_type_id integer REFERENCES hd_request_types(id) ON DELETE SET NULL,
    form_answers jsonb NOT NULL DEFAULT '{}',
    source text NOT NULL DEFAULT 'portal',
    source_ref jsonb NOT NULL DEFAULT '{}',
    parent_ticket_id integer REFERENCES hd_tickets(id) ON DELETE SET NULL,
    sla_policy_id integer REFERENCES hd_sla_policies(id) ON DELETE SET NULL,
    first_reply_due timestamptz,
    resolve_due timestamptz,
    first_replied_at timestamptz,
    solved_at timestamptz,
    closed_at timestamptz,
    sla_paused_at timestamptz,
    sla_paused_ms bigint NOT NULL DEFAULT 0,
    reply_token text UNIQUE,
    csat_score integer,
    csat_comment text NOT NULL DEFAULT '',
    csat_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  );
  -- The SLA sweep's once-only claims (lib/helpdesk/sla.slaSweep): when a
  -- target was first seen breached, and when its "nearing" warning went.
  ALTER TABLE hd_tickets ADD COLUMN IF NOT EXISTS first_reply_breached_at timestamptz;
  ALTER TABLE hd_tickets ADD COLUMN IF NOT EXISTS resolve_breached_at timestamptz;
  ALTER TABLE hd_tickets ADD COLUMN IF NOT EXISTS sla_warned_at timestamptz;
  CREATE INDEX IF NOT EXISTS idx_hd_tickets_status_team ON hd_tickets(status, team_id);
  CREATE INDEX IF NOT EXISTS idx_hd_tickets_assignee_open ON hd_tickets(assignee_id) WHERE status IN ('new', 'open', 'pending', 'on_hold');
  CREATE INDEX IF NOT EXISTS idx_hd_tickets_requester ON hd_tickets(requester_id);
  CREATE INDEX IF NOT EXISTS idx_hd_tickets_parent ON hd_tickets(parent_ticket_id) WHERE parent_ticket_id IS NOT NULL;
  CREATE INDEX IF NOT EXISTS idx_hd_tickets_reply_due ON hd_tickets(first_reply_due) WHERE first_replied_at IS NULL AND status IN ('new', 'open', 'pending', 'on_hold');
  CREATE INDEX IF NOT EXISTS idx_hd_tickets_resolve_due ON hd_tickets(resolve_due) WHERE status IN ('new', 'open', 'pending', 'on_hold');
  CREATE INDEX IF NOT EXISTS idx_hd_tickets_updated ON hd_tickets(updated_at DESC);
  -- The conversation and the timeline: kind 'public' (the requester sees
  -- it), 'internal' (agents only, never in a requester read), 'system'
  -- (timeline events: assignment, status, workflow steps).
  CREATE TABLE IF NOT EXISTS hd_messages (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ticket_id integer NOT NULL REFERENCES hd_tickets(id) ON DELETE CASCADE,
    author_id integer REFERENCES users(id) ON DELETE SET NULL,
    author_name text NOT NULL DEFAULT '',
    author_email text NOT NULL DEFAULT '',
    kind text NOT NULL DEFAULT 'public',
    body text NOT NULL DEFAULT '',
    via text NOT NULL DEFAULT 'portal',
    attachments jsonb NOT NULL DEFAULT '[]',
    email_message_id text,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS idx_hd_messages_ticket ON hd_messages(ticket_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_hd_messages_email_id ON hd_messages(email_message_id) WHERE email_message_id IS NOT NULL;
  -- Desk roles and newbie reply review (agent J, lib/helpdesk/roles-schema).
  ${HD_ROLES_SCHEMA}
  CREATE TABLE IF NOT EXISTS hd_macros (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title text NOT NULL,
    body text NOT NULL DEFAULT '',
    actions jsonb NOT NULL DEFAULT '{}',
    team_id integer REFERENCES hd_teams(id) ON DELETE SET NULL,
    created_by integer REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  );
  -- Personal macros (lib/helpdesk/macros MACRO_SCHEMA, agent C): owner_id
  -- set = only its owner sees and uses it.
  ALTER TABLE hd_macros ADD COLUMN IF NOT EXISTS owner_id integer REFERENCES users(id) ON DELETE CASCADE;
  CREATE INDEX IF NOT EXISTS idx_hd_macros_owner ON hd_macros(owner_id) WHERE owner_id IS NOT NULL;
  CREATE TABLE IF NOT EXISTS hd_automations (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL,
    event text NOT NULL,
    conditions jsonb NOT NULL DEFAULT '{}',
    actions jsonb NOT NULL DEFAULT '{}',
    active integer NOT NULL DEFAULT 1,
    position integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    last_run_at timestamptz
  );
  CREATE INDEX IF NOT EXISTS idx_hd_automations_event ON hd_automations(event, position) WHERE active = 1;
  -- 1.20.16: drafts from Claude (lib/helpdesk/automations saveAutomationDraft). published = 0 is a
  -- new rule Claude drafted (saved switched off; never runs until a person publishes it); on a
  -- published rule, draft holds proposed changes ({ name, event, conditions, actions }) while the
  -- live rule keeps running unchanged. Existing rules: published = 1, no draft.
  ALTER TABLE hd_automations ADD COLUMN IF NOT EXISTS published integer NOT NULL DEFAULT 1;
  ALTER TABLE hd_automations ADD COLUMN IF NOT EXISTS draft jsonb;
  ALTER TABLE hd_automations ADD COLUMN IF NOT EXISTS draft_by integer REFERENCES users(id) ON DELETE SET NULL;
  ALTER TABLE hd_automations ADD COLUMN IF NOT EXISTS draft_by_name text NOT NULL DEFAULT '';
  ALTER TABLE hd_automations ADD COLUMN IF NOT EXISTS draft_at timestamptz;
  ALTER TABLE hd_automations ADD COLUMN IF NOT EXISTS draft_via text NOT NULL DEFAULT '';
  -- 1.20.16 review fix: the live rule's updated_at when Claude's changes were drafted (publishing them refuses a rule edited since).
  ALTER TABLE hd_automations ADD COLUMN IF NOT EXISTS draft_base_at timestamptz;
  -- A run pins its workflow's version; current holds the runtime cursor and
  -- the definition snapshot taken at start (lib/helpdesk/engine).
  CREATE TABLE IF NOT EXISTS hd_workflow_runs (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    workflow_id integer REFERENCES hd_workflows(id) ON DELETE SET NULL,
    workflow_version integer NOT NULL DEFAULT 1,
    ticket_id integer NOT NULL REFERENCES hd_tickets(id) ON DELETE CASCADE,
    state text NOT NULL DEFAULT 'running',
    current jsonb NOT NULL DEFAULT '{}',
    started_at timestamptz NOT NULL DEFAULT now(),
    finished_at timestamptz
  );
  CREATE INDEX IF NOT EXISTS idx_hd_runs_ticket ON hd_workflow_runs(ticket_id);
  CREATE INDEX IF NOT EXISTS idx_hd_runs_state ON hd_workflow_runs(state) WHERE state IN ('running', 'waiting');
  ALTER TABLE hd_tickets ADD COLUMN IF NOT EXISTS workflow_run_id integer REFERENCES hd_workflow_runs(id) ON DELETE SET NULL;
  CREATE INDEX IF NOT EXISTS idx_hd_tickets_run ON hd_tickets(workflow_run_id) WHERE workflow_run_id IS NOT NULL;
  CREATE TABLE IF NOT EXISTS hd_workflow_steps (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    run_id integer NOT NULL REFERENCES hd_workflow_runs(id) ON DELETE CASCADE,
    step_key text NOT NULL,
    kind text NOT NULL,
    state text NOT NULL DEFAULT 'pending',
    task_ticket_id integer REFERENCES hd_tickets(id) ON DELETE SET NULL,
    wait_until timestamptz,
    started_at timestamptz,
    finished_at timestamptz,
    result jsonb NOT NULL DEFAULT '{}'
  );
  -- One runtime step per definition key per run: step creation is idempotent.
  CREATE UNIQUE INDEX IF NOT EXISTS idx_hd_steps_run_key ON hd_workflow_steps(run_id, step_key);
  CREATE INDEX IF NOT EXISTS idx_hd_steps_task ON hd_workflow_steps(task_ticket_id) WHERE task_ticket_id IS NOT NULL;
  CREATE INDEX IF NOT EXISTS idx_hd_steps_wait ON hd_workflow_steps(wait_until) WHERE state = 'active' AND wait_until IS NOT NULL;
  CREATE TABLE IF NOT EXISTS hd_approvals (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    run_id integer NOT NULL REFERENCES hd_workflow_runs(id) ON DELETE CASCADE,
    step_id integer NOT NULL REFERENCES hd_workflow_steps(id) ON DELETE CASCADE,
    ticket_id integer NOT NULL REFERENCES hd_tickets(id) ON DELETE CASCADE,
    approver_kind text NOT NULL,
    approver_team_id integer REFERENCES hd_teams(id) ON DELETE SET NULL,
    approver_user_id integer REFERENCES users(id) ON DELETE SET NULL,
    decided_by integer REFERENCES users(id) ON DELETE SET NULL,
    decided_by_name text NOT NULL DEFAULT '',
    decision text NOT NULL DEFAULT 'pending',
    note text NOT NULL DEFAULT '',
    reminded_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    decided_at timestamptz
  );
  CREATE INDEX IF NOT EXISTS idx_hd_approvals_user ON hd_approvals(decision, approver_user_id);
  CREATE INDEX IF NOT EXISTS idx_hd_approvals_team ON hd_approvals(approver_team_id) WHERE approver_team_id IS NOT NULL;
  CREATE INDEX IF NOT EXISTS idx_hd_approvals_ticket ON hd_approvals(ticket_id);
  -- Files on tickets (lib/helpdesk/attachments): stored in the uploads
  -- volume under an opaque name. An upload is unbound (ticket_id and
  -- message_id NULL) until the message it goes with is posted; unbound rows
  -- older than a day are swept with their files.
  CREATE TABLE IF NOT EXISTS hd_attachments (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    stored_name text NOT NULL UNIQUE,
    filename text NOT NULL,
    mime_type text NOT NULL,
    size integer NOT NULL,
    ticket_id integer REFERENCES hd_tickets(id) ON DELETE CASCADE,
    message_id integer REFERENCES hd_messages(id) ON DELETE SET NULL,
    uploaded_by integer REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS idx_hd_attachments_ticket ON hd_attachments(ticket_id);
  CREATE INDEX IF NOT EXISTS idx_hd_attachments_unbound ON hd_attachments(created_at) WHERE message_id IS NULL;
  -- Web push (the desk as an installed web app): one row per browser
  -- subscription; endpoint is the push service URL. Notification
  -- preferences per person (shape owned by lib/helpdesk/notify-prefs).
  CREATE TABLE IF NOT EXISTS hd_push_subscriptions (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint text NOT NULL UNIQUE,
    p256dh text NOT NULL,
    auth text NOT NULL,
    user_agent text NOT NULL DEFAULT '',
    label text NOT NULL DEFAULT '',
    platform text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now(),
    last_used_at timestamptz,
    last_error text NOT NULL DEFAULT ''
  );
  CREATE INDEX IF NOT EXISTS idx_hd_push_user ON hd_push_subscriptions(user_id);
  -- The session that turned the device on (md5 of sessions.token, the
  -- sid listUserSessions shows): signing that session out drops it.
  ALTER TABLE hd_push_subscriptions ADD COLUMN IF NOT EXISTS session_sid text;
  CREATE TABLE IF NOT EXISTS hd_notify_prefs (
    user_id integer PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    prefs jsonb NOT NULL DEFAULT '{}',
    updated_at timestamptz NOT NULL DEFAULT now()
  );
  -- Machine intake: alerts and API (agent P, lib/helpdesk/intake-schema).
  ${HD_INTAKE_SCHEMA}
  -- Reports: dashboards, report schedules, report indexes (agent K, lib/helpdesk/analytics/schema).
  ${HD_ANALYTICS_SCHEMA}
  -- Auto-assignment (agent N, lib/helpdesk/assignment-schema).
  ${HD_ASSIGNMENT_SCHEMA}
  -- CCs and followers (1.19.1, agent V3, lib/helpdesk/cc-schema).
  ${HD_CC_SCHEMA}
  -- Reply drafts from the Claude connector (1.19.1, agent V1, lib/helpdesk/drafts-schema).
  ${HD_DRAFTS_SCHEMA}
  -- Files the Claude connector is waiting for, on documents and tickets (1.29.1, lib/file-requests-schema; after hd_reply_drafts).
  ${FILE_REQUESTS_SCHEMA}
  -- The files attachments had before they were replaced (1.29.3, lib/attachment-files-schema).
  ${ATTACHMENT_FILES_SCHEMA}
  -- Who trashed it, a space's front page, and files of purged documents (1.29.5, lib/spaces-schema).
  ${SPACES_SCHEMA}
  -- Handbook notices, reminders and reading places (1.29.9, lib/handbooks-schema).
  ${HANDBOOKS_SCHEMA}
  -- Who an announcement is for, its schedule, its edits and its emails (1.29.11, lib/news-schema).
  ${NEWS_SCHEMA}
  -- Favorite people and suggested corrections (1.29.12, lib/directory-finding-schema).
  ${DIRECTORY_FINDING_SCHEMA}
  -- The front page of Settings (1.29.14, lib/settings-home-schema).
  ${SETTINGS_HOME_SCHEMA}
  -- Merged tickets (1.19.1, agent V2, lib/helpdesk/merge-schema).
  ${HD_MERGE_SCHEMA}
  -- Ticket presence for collision warnings (1.19.1, agent V4, lib/helpdesk/presence-schema).
  ${HD_PRESENCE_SCHEMA}
  -- Saved queue views (1.19.1, agent V4, lib/helpdesk/saved-views-schema).
  ${HD_SAVED_VIEWS_SCHEMA}
  -- Recurring tickets (1.19.1, agent V8, lib/helpdesk/recurring-schema).
  ${HD_RECURRING_SCHEMA}
  -- Time tracking (1.19.1, agent V8, lib/helpdesk/time-schema).
  ${HD_TIME_SCHEMA}
  -- Ticket import from Zoho Desk or CSV (1.19.1, agent V7, lib/helpdesk/import-schema).
  ${HD_IMPORT_SCHEMA}
  -- Customer portal for outside requesters (1.19.1, agent V6, lib/helpdesk/portal-schema).
  ${HD_PORTAL_SCHEMA}
  -- Paused time in business minutes (1.19.1, agent V5, lib/helpdesk/sla-pause-schema).
  ${HD_SLA_PAUSE_SCHEMA}
  -- Retention and privacy: legal hold, anonymised tickets (1.19.1, agent V5, lib/helpdesk/retention-schema).
  ${HD_RETENTION_SCHEMA}
  -- Skills and languages routing (1.19.2, agent W2, lib/helpdesk/skills-schema).
  ${HD_SKILLS_SCHEMA}
  -- Canned responses (1.19.2, agent W4, lib/helpdesk/canned-schema).
  ${HD_CANNED_SCHEMA}
  -- Checklists on tickets (1.19.2, agent W3, lib/helpdesk/checklists-schema).
  ${HD_CHECKLISTS_SCHEMA}
  -- Major incidents (1.19.2, agent W1, lib/helpdesk/incidents-schema).
  ${HD_INCIDENTS_SCHEMA}
  -- "New" badges in the desk settings rail (1.19.2, agent W5, lib/helpdesk/whats-new-schema).
  ${HD_WHATS_NEW_SCHEMA}
  -- Import checks in the background (1.19.2, agent W5, lib/helpdesk/import-check-schema; after hd_import_jobs).
  ${HD_IMPORT_CHECK_SCHEMA}
  -- Status page services per team (1.19.2, agent W6, lib/helpdesk/status-teams-schema; after hd_incidents).
  ${HD_STATUS_TEAMS_SCHEMA}
  -- Assets on tickets, Snipe-IT (1.19.3, lib/helpdesk/assets-schema; after hd_tickets).
  ${HD_ASSETS_SCHEMA}
  -- Intune as an asset source (1.19.4 C4, lib/helpdesk/intune-schema; after HD_ASSETS_SCHEMA).
  ${HD_INTUNE_SCHEMA}
  -- Recycle bin for deleted tickets (1.19.4 C7, lib/helpdesk/recycle-bin-schema; after hd_tickets).
  ${HD_RECYCLE_BIN_SCHEMA}
  -- Customer portal help centre stats (1.19.4 C3, lib/helpdesk/help-centre-schema).
  ${HD_HELP_CENTRE_SCHEMA}
  -- API tokens and outgoing webhooks (1.19.4 C2, lib/helpdesk/api-schema; after users and hd_tickets).
  ${HD_API_SCHEMA}
  -- Chat apps: Microsoft Teams and Slack (1.19.4 C1, lib/helpdesk/chat-schema; after users, hd_tickets, hd_request_types).
  ${HD_CHAT_SCHEMA}
  -- Desk background artwork (1.19.4 C5, lib/helpdesk/appearance-schema; after users).
  ${HD_APPEARANCE_SCHEMA}
  -- Share a ticket: hd_messages.event, the share line's marker (1.19.4 C6, lib/helpdesk/share-schema; after hd_messages).
  ${HD_SHARE_SCHEMA}
  -- Claude in the desk: chats, cards and usage (1.20.0, lib/helpdesk/claude-schema; after hd_tickets).
  ${HD_CLAUDE_SCHEMA}
  -- Several help addresses: hd_mailboxes, hd_tickets.mailbox_id (1.20.2, lib/helpdesk/mailboxes-schema; after hd_teams, hd_tickets).
  ${HD_MAILBOXES_SCHEMA}
  -- Microsoft 365 mailboxes read through Graph (1.20.7, lib/helpdesk/m365-mail-schema; after hd_mailboxes).
  ${HD_M365_MAIL_SCHEMA}
  -- "Before you solve" requirement sets and a ticket's answers (1.20.5, lib/helpdesk/solve-requirements-schema; after hd_tickets).
  ${HD_SOLVE_REQUIREMENTS_SCHEMA}
  -- Managed categories and sub-categories: hd_categories, hd_tickets.subcategory, hd_request_types.subcategory (1.20.6, lib/helpdesk/categories-schema; after hd_tickets, hd_request_types).
  ${HD_CATEGORIES_SCHEMA}
  -- The event calendar: a ticket's event, reminders sent, feed links (1.20.6, lib/helpdesk/desk-calendar-schema; after hd_tickets, hd_request_types).
  ${HD_DESK_CALENDAR_SCHEMA}
  -- Custom fields per team and a ticket's values (1.20.6, lib/helpdesk/custom-fields-schema; after hd_tickets, hd_solve_requirement_sets).
  ${HD_CUSTOM_FIELDS_SCHEMA}
  -- An inbound email's original HTML beside its message (1.20.8, lib/helpdesk/email-html-schema; after hd_messages).
  ${HD_EMAIL_HTML_SCHEMA}
  -- Live queue updates: the hd_tickets trigger that signals a change to the desk (1.20.19, lib/helpdesk/live-schema; after hd_tickets).
  ${HD_LIVE_SCHEMA}
  -- The reply lock: who holds a ticket's public reply (1.20.20, lib/helpdesk/reply-lock-schema; after hd_messages, hd_ticket_presence, settings).
  ${HD_REPLY_LOCK_SCHEMA}
  -- Undo on a reply or a solve: what waits before it goes out (1.29.8, lib/helpdesk/undo-send-schema; after hd_messages).
  ${HD_UNDO_SEND_SCHEMA}
  -- Log contact: an agent called, visited or wrote from somewhere else (1.30.0, lib/helpdesk/contact-schema; after hd_messages).
  ${HD_CONTACT_SCHEMA}
  ${DIAG_SCHEMA}
  -- Start a workflow from the desk: a start's idempotency keys (1.20.21, lib/helpdesk/workflow-start-schema; after hd_tickets, users).
  ${HD_WORKFLOW_START_SCHEMA}
  -- Who can start workflows from the desk, and starting one with no ticket (1.41.0; after hd_workflows, hd_workflow_runs, groups).
  ${HD_WORKFLOW_STARTERS_SCHEMA}
  -- The steps of a request: a step's number, "1003-4" (1.41.0, lib/helpdesk/steps-schema; after hd_tickets, hd_workflow_runs).
  ${HD_STEPS_SCHEMA}
  ${HD_STEPS_LIVE_SCHEMA}
  -- Desk departments: teams and their content grouped per department, "General" by default (1.20.23,
  -- lib/helpdesk/desk-departments-schema; after hd_teams, hd_macros, hd_automations, hd_workflows,
  -- hd_request_types, hd_canned_responses and hd_checklist_templates).
  ${HD_DESK_DEPARTMENTS_SCHEMA}
  -- Automations that read the body and change the requester: the sender check, the manual-change lock, the held acknowledgement (1.20.33, lib/helpdesk/automation-body-schema; after hd_messages, hd_tickets).
  ${HD_AUTOMATION_BODY_SCHEMA}
  -- Asking for help: a request marked as sorted by its requester, the portal's sign-in code, a customer's file on its way (1.29.7, lib/helpdesk/asking-schema; after hd_tickets, hd_portal_links, hd_attachments).
  ${HD_ASKING_SCHEMA}
  -- Deleted desk settings, kept for 30 days (1.29.14, lib/helpdesk/deleted-settings-schema; after hd_tickets, hd_workflow_runs, users).
  ${HD_DELETED_SETTINGS_SCHEMA}
  -- What each rule did, and matched but couldn't do, for 30 days (1.40.0, lib/helpdesk/automation-runs-schema; after hd_automations, hd_tickets).
  ${HD_AUTOMATION_RUNS_SCHEMA}
  --- end Helpdesk 1.19.0 ---------------------------------------------------
  ${EMAIL_PARTS_SCHEMA}
  ${NOTIFY_POLICY_SCHEMA}
  -- Support access and workspace exports (1.21.4, lib/support-schema; after users and sessions).
  ${SUPPORT_SCHEMA}
  ${WORKSPACE_EXPORT_SCHEMA}
  -- CompassDocs Cloud plan usage (1.22.0, lib/plan-schema; after users and hd_claude_usage).
  ${PLAN_SCHEMA}
`;

/**
 * One-time rename for the 0.14 visibility tiers: before 0.14, 'public' meant
 * "every signed-in user". That tier is now 'internal', and 'public' means
 * anonymous internet access — so existing rows must flip exactly once (never
 * again, or an admin's deliberate 'public' choice would be reverted on boot).
 */
/**
 * Rebuild documents.search with per-field weights (title A, summary/tags B,
 * body C). Generated columns can't be altered in place, so drop + re-add +
 * reindex — a one-time table rewrite, guarded by inspecting the current
 * generation expression rather than a flag (fresh installs are already
 * weighted and skip the rewrite).
 */
async function migrateWeightedSearch(client: import("pg").PoolClient) {
  const expr = await client.query(
    `SELECT pg_get_expr(d.adbin, d.adrelid) AS expr
     FROM pg_attrdef d
     JOIN pg_attribute a ON a.attrelid = d.adrelid AND a.attnum = d.adnum
     WHERE d.adrelid = 'documents'::regclass AND a.attname = 'search'`
  );
  if (!expr.rowCount || /setweight/.test(expr.rows[0].expr)) return;
  console.log("[db] rebuilding documents.search with field weights (one-time)…");
  await client.query(`
    ALTER TABLE documents DROP COLUMN search;
    ALTER TABLE documents ADD COLUMN search tsvector GENERATED ALWAYS AS (
      setweight(to_tsvector('english', coalesce(title,'')), 'A') ||
      setweight(to_tsvector('english', coalesce(summary,'')), 'B') ||
      setweight(to_tsvector('english', coalesce(replace(tags, ',', ' '), '')), 'B') ||
      setweight(to_tsvector('english', coalesce(content,'')), 'C')
    ) STORED;
    CREATE INDEX idx_documents_search ON documents USING gin(search);
  `);
}

/**
 * Directory registry migrations (1.2). Every step is idempotent, and the two
 * that would otherwise re-run on every boot -- folding assistant_id into the
 * links table, splitting synced values out of custom -- are recorded in the
 * settings table, because both copy data that an admin may then legitimately
 * delete; re-running them at the next restart would resurrect it.
 */
const DIRECTORY_RESERVED_KEYS = [
  "name", "title", "department", "email", "phone", "mobile", "office",
  "assistant", "assists", "photo", "hidden", "source", "id", "manager", "reports",
];
const DIRECTORY_BUILTIN_FIELDS: {
  key: string; label: string; kind: string; multi: number; group_by: number; inverse_label: string; sort: number;
}[] = [
  { key: "title", label: "Title", kind: "text", multi: 0, group_by: 1, inverse_label: "", sort: -40 },
  { key: "department", label: "Department", kind: "text", multi: 0, group_by: 1, inverse_label: "", sort: -30 },
  { key: "office", label: "Office", kind: "text", multi: 0, group_by: 1, inverse_label: "", sort: -20 },
  { key: "assistant", label: "Assistant", kind: "people", multi: 1, group_by: 0, inverse_label: "Assists", sort: -10 },
  // 1.3.3: the org chart's edge. One manager per person; the inverse is the team.
  { key: "manager", label: "Reports to", kind: "people", multi: 0, group_by: 0, inverse_label: "Direct reports", sort: -5 },
];

async function migrateDirectoryRegistry(client: import("pg").PoolClient) {
  const doneRow = await client.query<{ value: string }>(
    "SELECT value FROM settings WHERE key = 'directory_migrations'"
  );
  const done = new Set<string>(
    (() => {
      try {
        const parsed = JSON.parse(doneRow.rows[0]?.value ?? "[]");
        return Array.isArray(parsed) ? parsed.map(String) : [];
      } catch {
        return [];
      }
    })()
  );
  const markDone = async (step: string) => {
    done.add(step);
    await client.query(
      `INSERT INTO settings (key, value) VALUES ('directory_migrations', $1)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
      [JSON.stringify([...done])]
    );
  };

  // A custom field that happens to be keyed like a built-in column would shadow
  // it the moment the built-in row exists. Rename it (and its values) instead
  // of refusing to boot.
  const clashes = await client.query<{ id: number; key: string }>(
    "SELECT id, key FROM directory_fields WHERE builtin = 0 AND key = ANY($1::text[])",
    [DIRECTORY_RESERVED_KEYS]
  );
  for (const row of clashes.rows) {
    const next = `${row.key}_custom`;
    console.warn(`[db] directory field "${row.key}" collides with a built-in column; renaming to "${next}"`);
    await client.query("UPDATE directory_fields SET key = $2 WHERE id = $1", [row.id, next]);
    for (const col of ["custom", "synced"]) {
      await client.query(
        `UPDATE directory_people SET ${col} = (${col} - $1::text) || jsonb_build_object($2::text, ${col}->$1::text)
         WHERE ${col} ? $1::text`,
        [row.key, next]
      );
    }
  }

  for (const f of DIRECTORY_BUILTIN_FIELDS) {
    await client.query(
      `INSERT INTO directory_fields (key, label, graph_path, google_path, show_in_card, sort, display, kind, multi, group_by, builtin, inverse_label)
       VALUES ($1, $2, '', '', 0, $3, 'field', $4, $5, $6, 1, $7)
       ON CONFLICT (key) DO UPDATE SET builtin = 1`,
      [f.key, f.label, f.sort, f.kind, f.multi, f.group_by, f.inverse_label]
    );
  }

  if (!done.has("links_v1")) {
    const moved = await client.query(
      `INSERT INTO directory_person_links (person_id, field_key, target_id, source, sort)
       SELECT id, 'assistant', assistant_id, 'manual', 0 FROM directory_people
       WHERE assistant_id IS NOT NULL AND assistant_id <> id
       ON CONFLICT DO NOTHING`
    );
    if (moved.rowCount) console.log(`[db] directory: folded ${moved.rowCount} assistant link(s) into directory_person_links`);
    await markDone("links_v1");
  }

  if (!done.has("synced_v1")) {
    // Values the old sync wrote into custom for mapped keys belong in the synced
    // layer, or they would shadow every future sync as "manual overrides".
    const mapped = await client.query<{ key: string }>(
      "SELECT key FROM directory_fields WHERE builtin = 0 AND (graph_path <> '' OR google_path <> '')"
    );
    const keys = mapped.rows.map((r) => r.key);
    if (keys.length) {
      const res = await client.query(
        `UPDATE directory_people
            SET synced = synced || COALESCE((SELECT jsonb_object_agg(e.key, e.value) FROM jsonb_each(custom) AS e WHERE e.key = ANY($1::text[])), '{}'::jsonb),
                custom = custom - $1::text[]
          WHERE source <> 'manual' AND custom ?| $1::text[]`,
        [keys]
      );
      if (res.rowCount) console.log(`[db] directory: moved mapped values into the synced layer for ${res.rowCount} people`);
    }
    await markDone("synced_v1");
  }

  if (!done.has("manager_mappings_v1")) {
    // Reports to fills itself from the identity system unless an admin says
    // otherwise: Graph's manager relationship, Google's manager relation.
    // Seeded once, so clearing the mapping under Fields sticks.
    await client.query(
      `UPDATE directory_fields
          SET mappings = '{"microsoft":{"kind":"path","path":"manager.mail"},"google":{"kind":"path","path":"relations[manager].value"}}'::jsonb,
              graph_path = 'manager.mail', google_path = 'relations[manager].value'
        WHERE key = 'manager' AND builtin = 1 AND mappings = '{}'::jsonb AND graph_path = '' AND google_path = ''`
    );
    await markDone("manager_mappings_v1");
  }

  if (!done.has("tag_highlight_v1")) {
    // Chips default to neutral from 1.2; fields that were tags before keep the
    // accent so nothing on an existing workspace changes colour.
    await client.query("UPDATE directory_fields SET highlight = 1 WHERE display = 'tag' AND builtin = 0");
    await markDone("tag_highlight_v1");
  }
}

/**
 * Reconcile the four built-in roles with the code catalog, every boot.
 *
 * Built-ins are owned by the code, not the database: an upgrade that adds a
 * permission to the Editor preset should grant it without anyone running a
 * migration. So their permission sets are replaced wholesale here. Custom
 * roles' permissions are never touched (one holding a new built-in's key
 * is moved to another key first: moveCustomRoleOffKey).
 *
 * Deliberately not `DELETE FROM role_permissions` + re-INSERT: that would leave
 * a window inside the transaction where a concurrent reader sees a role with no
 * permissions. Instead the delete is narrowed to keys that are no longer in the
 * preset, and inserts are ON CONFLICT DO NOTHING.
 */
/**
 * A release that seeds a new built-in key (1.19.0: helpdesk-agent,
 * helpdesk-manager) can meet a custom role that createRole already gave
 * that key (slugify("Helpdesk agent")). The custom role keeps its id,
 * people, permissions and name; only its key moves to `<key>-custom`
 * (or -custom-2, …), with " (custom)" on a name that reads like the
 * built-in's, an audit row and a log line. Then the key is free for the
 * built-in.
 */
export async function moveCustomRoleOffKey(client: import("pg").PoolClient, key: string, label: string): Promise<void> {
  const clash = (
    await client.query<{ id: number; name: string }>("SELECT id, name FROM roles WHERE key = $1 AND NOT is_builtin", [key])
  ).rows[0];
  if (!clash) return;
  let next = `${key}-custom`;
  for (let i = 2; (await client.query("SELECT 1 FROM roles WHERE key = $1", [next])).rowCount; i++) next = `${key}-custom-${i}`;
  const name = clash.name.trim().toLowerCase() === label.trim().toLowerCase() ? `${clash.name} (custom)` : clash.name;
  await client.query("UPDATE roles SET key = $2, name = $3 WHERE id = $1", [clash.id, next, name]);
  await client.query(
    `INSERT INTO audit_log (actor_name, action, target_type, target_id, target_label, details)
     VALUES ('system', 'role.updated', 'role', $1, $2, $3)`,
    [String(clash.id), name, JSON.stringify({ reason: "key_reserved_for_builtin", previous_key: key, key: next, previous_name: clash.name, name })]
  );
  console.warn(`[roles] custom role #${clash.id} "${clash.name}" moved from key "${key}" to "${next}": the key is now a built-in role's.`);
}

async function syncPresetRoles(client: import("pg").PoolClient) {
  const { PRESET_ROLES, PRESET_ROLE_KEYS, DELEGATED_ROLES } = await import("./permissions");
  const seeded: Record<string, { label: string; description: string; permissions: readonly string[] }> = {
    ...Object.fromEntries(
      PRESET_ROLE_KEYS.map((k) => [k, PRESET_ROLES[k] as { label: string; description: string; permissions: readonly string[] }])
    ),
    ...DELEGATED_ROLES,
  };
  for (const key of Object.keys(seeded)) {
    const preset = seeded[key];
    await moveCustomRoleOffKey(client, key, preset.label);
    const { rows } = await client.query<{ id: number }>(
      `INSERT INTO roles (key, name, description, is_builtin)
       VALUES ($1, $2, $3, true)
       ON CONFLICT (key) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description
         WHERE roles.is_builtin
       RETURNING id`,
      [key, preset.label, preset.description]
    );
    // Never rewrite a custom role's permissions (moveCustomRoleOffKey failed to free the key).
    if (!rows[0]) {
      console.error(`[roles] a custom role holds the built-in key "${key}"; it was left as it is and the built-in was not seeded.`);
      continue;
    }
    const roleId = rows[0].id;
    const want = preset.permissions as readonly string[];
    await client.query(
      "DELETE FROM role_permissions WHERE role_id = $1 AND permission <> ALL($2::text[])",
      [roleId, want]
    );
    await client.query(
      `INSERT INTO role_permissions (role_id, permission)
       SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING`,
      [roleId, want]
    );
  }
}

/**
 * Keep every user's ladder role represented as a real global assignment.
 *
 * Runs on every boot, not once. A trigger keeps the two in step for writes made
 * while the app is running, but a backfill costs one indexed anti-join when
 * there is nothing to do and means the system repairs itself after a restore
 * from an older dump, a manual UPDATE, or any future writer that bypasses the
 * trigger. For something that decides whether a user has any permissions at
 * all, self-healing beats a one-shot flag.
 */
export async function migrateLadderToAssignments(client: import("pg").PoolClient) {
  // The users it fills in are locked FOR KEY SHARE as they are read (what the
  // new rows' foreign key check takes anyway), skipping any user another
  // transaction is deleting. Without that the check locked them one by one
  // in its own order, and a statement deleting several users in another
  // order (an admin's bulk removal on a running instance, an integration
  // test's teardown) deadlocked with it: one held user A and wanted B, the
  // other held B and wanted A (40P01). Postgres aborts one of the two, so
  // either a boot or the deletion failed. A skipped user is being deleted;
  // if that rolls back, the next boot fills it in.
  //
  // A user deleted after the read still fails the FK check (23503), which ON
  // CONFLICT doesn't cover, and a deadlock remains possible against a writer
  // this does not foresee. Boot runs these statements outside a transaction,
  // so the next attempt takes a fresh snapshot; a startup never fails over it.
  for (let attempt = 1; ; attempt++) {
    try {
      const { rowCount } = await client.query(
        `INSERT INTO role_assignments (role_id, user_id, scope_type)
         SELECT m.role_id, m.user_id, 'global'
           FROM (SELECT r.id AS role_id, u.id AS user_id
                   FROM users u JOIN roles r ON r.key = u.role AND r.is_builtin
                  WHERE NOT EXISTS (
                    SELECT 1 FROM role_assignments ra
                     WHERE ra.user_id = u.id AND ra.role_id = r.id AND ra.scope_type = 'global')
                    FOR KEY SHARE OF u SKIP LOCKED) m
         ON CONFLICT DO NOTHING`
      );
      if (rowCount) console.log(`[rbac] backfilled ${rowCount} role assignment(s) from the ladder`);
      return;
    } catch (e) {
      const code = (e as { code?: string }).code;
      if ((code !== "23503" && code !== "40P01") || attempt >= 3) throw e;
      console.warn(code === "23503" ? "[rbac] a user went away during the ladder backfill; retrying" : "[rbac] the ladder backfill deadlocked with another writer; retrying");
    }
  }
}

/**
 * Move the two remaining parallel grant stores into role assignments (0.94).
 *
 * Section delegation lived as JSON in `settings` (`section_access_announcements`
 * and friends); the newsletter capability lived as a text column on `users`.
 * Both expressed "this person or group may do this set of things" — which is
 * an assignment — so both become assignments of the seeded roles.
 *
 * Runs once, guarded by a settings flag, because unlike the ladder backfill
 * this is not self-healing: re-running it after an admin has deliberately
 * revoked one of the migrated grants would put it back.
 *
 * The old data is left in place, untouched. It costs nothing, it is the only
 * record of what the previous state was, and a downgrade to 0.93 needs it.
 */
async function migrateDelegationToAssignments(client: import("pg").PoolClient) {
  const done = await client.query("SELECT 1 FROM settings WHERE key = 'migrated_delegation_rbac'");
  if (done.rowCount) return;

  const { SECTION_ROLES, NEWSLETTER_ROLES } = await import("./permissions");
  let moved = 0;

  const roleId = async (key: string): Promise<number | null> => {
    const { rows } = await client.query<{ id: number }>("SELECT id FROM roles WHERE key = $1", [key]);
    return rows[0]?.id ?? null;
  };

  for (const [key, def] of Object.entries(SECTION_ROLES)) {
    const id = await roleId(key);
    if (!id) continue;
    const { rows } = await client.query<{ value: string }>(
      "SELECT value FROM settings WHERE key = $1",
      [`section_access_${def.section}`]
    );
    if (!rows[0]?.value) continue;
    let parsed: { users?: unknown; groups?: unknown };
    try {
      parsed = JSON.parse(rows[0].value);
    } catch {
      continue; // unreadable grant: leave it alone rather than guess
    }
    const nums = (v: unknown) =>
      Array.isArray(v) ? v.map(Number).filter((n) => Number.isInteger(n) && n > 0) : [];
    for (const userId of nums(parsed.users)) {
      const r = await client.query(
        `INSERT INTO role_assignments (role_id, user_id, scope_type) VALUES ($1, $2, 'global')
         ON CONFLICT DO NOTHING`,
        [id, userId]
      );
      moved += r.rowCount ?? 0;
    }
    for (const groupId of nums(parsed.groups)) {
      const r = await client.query(
        `INSERT INTO role_assignments (role_id, group_id, scope_type) VALUES ($1, $2, 'global')
         ON CONFLICT DO NOTHING`,
        [id, groupId]
      );
      moved += r.rowCount ?? 0;
    }
  }

  for (const [key, def] of Object.entries(NEWSLETTER_ROLES)) {
    const id = await roleId(key);
    if (!id) continue;
    const r = await client.query(
      `INSERT INTO role_assignments (role_id, user_id, scope_type)
       SELECT $1, u.id, 'global' FROM users u WHERE u.newsletter_role = $2
       ON CONFLICT DO NOTHING`,
      [id, def.level]
    );
    moved += r.rowCount ?? 0;
  }

  await client.query(
    "INSERT INTO settings (key, value) VALUES ('migrated_delegation_rbac','1') ON CONFLICT (key) DO NOTHING"
  );
  console.log(`[rbac] migrated ${moved} delegated grant(s) into role assignments`);
}

/**
 * The three legacy per-space grant tables, and the statement that turns each
 * one into the equivalent role assignment. Shared by the 0.99 migration and by
 * the 1.0 drop, so the sweep before the drop cannot drift from the migration
 * it is double-checking.
 */
const LEGACY_SPACE_GRANT_COPIES: Record<string, string> = {
  space_groups: `INSERT INTO role_assignments (role_id, group_id, scope_type, space_id)
     SELECT r.id, sg.group_id, 'space', sg.space_id
       FROM space_groups sg CROSS JOIN roles r WHERE r.key = 'space-member'
     ON CONFLICT DO NOTHING`,
  space_editors: `INSERT INTO role_assignments (role_id, user_id, scope_type, space_id)
     SELECT r.id, se.user_id, 'space', se.space_id
       FROM space_editors se CROSS JOIN roles r WHERE r.key = 'space-author'
     ON CONFLICT DO NOTHING`,
  space_editor_groups: `INSERT INTO role_assignments (role_id, group_id, scope_type, space_id)
     SELECT r.id, seg.group_id, 'space', seg.space_id
       FROM space_editor_groups seg CROSS JOIN roles r WHERE r.key = 'space-author'
     ON CONFLICT DO NOTHING`,
};

/** Which of the legacy tables still exist in this database? */
async function presentLegacyTables(client: import("pg").PoolClient): Promise<Set<string>> {
  const { rows } = await client.query<{ table_name: string }>(
    `SELECT table_name FROM information_schema.tables
      WHERE table_schema = current_schema()
        AND table_name = ANY($1::text[])`,
    [Object.keys(LEGACY_SPACE_GRANT_COPIES)]
  );
  return new Set(rows.map((r) => r.table_name));
}

/**
 * Move per-space grants out of their three side tables and into role
 * assignments (0.99).
 *
 * `space_groups` said "members of this group can read this private space";
 * `space_editors` / `space_editor_groups` said "these people can author here".
 * A space-scoped assignment of the seeded `space-member` / `space-author` role
 * says exactly the same thing, and unlike the tables it shows up in the roles
 * console, the effective-permission explainer, and the audit trail.
 *
 * Insert-only and ON CONFLICT DO NOTHING throughout, so running it twice is a
 * no-op rather than a duplication. That is what lets dropLegacySpaceGrantTables
 * re-run the same copies as a final sweep in 1.0 before the tables go.
 */
async function migrateSpaceGrantsToAssignments(client: import("pg").PoolClient) {
  const done = await client.query("SELECT 1 FROM settings WHERE key = 'migrated_space_grants_rbac'");
  if (done.rowCount) return;

  // A fresh 1.0 install never had these tables; an upgrade from 0.98 still does.
  const have = await presentLegacyTables(client);

  const copy = async (sql: string, table: string) => {
    if (!have.has(table)) return 0;
    const r = await client.query(sql);
    return r.rowCount ?? 0;
  };

  let moved = 0;
  for (const [table, sql] of Object.entries(LEGACY_SPACE_GRANT_COPIES)) {
    moved += await copy(sql, table);
  }

  await client.query(
    "INSERT INTO settings (key, value) VALUES ('migrated_space_grants_rbac','1') ON CONFLICT (key) DO NOTHING"
  );
  console.log(`[rbac] migrated ${moved} per-space grant(s) into role assignments`);
}

/**
 * Drop the three legacy per-space grant tables (1.0).
 *
 * 0.99 copied their contents into role assignments and stopped reading them;
 * this removes them. Two things make that safe to do at boot:
 *
 *   - The copies run once more first, unconditionally. They are insert-only
 *     with ON CONFLICT DO NOTHING, so the sweep costs one indexed anti-join
 *     when there is nothing to move — and it means the drop is lossless by
 *     construction rather than by trusting that the 0.99 marker was written
 *     after a complete run. A tenant upgrading 0.98 -> 1.0 directly is
 *     migrated by the call above and swept by this one.
 *   - It refuses to drop anything if the seeded roles the grants were copied
 *     INTO are missing. Without them the sweep silently moves nothing, and
 *     dropping would discard live grants.
 *
 * This is the release's one-way door: a workspace that rolls back below 0.99
 * after booting 1.0 loses its per-space grants, because the tables they lived
 * in are gone. Called out in the changelog and the upgrade notes.
 */
async function dropLegacySpaceGrantTables(client: import("pg").PoolClient) {
  const have = await presentLegacyTables(client);
  if (have.size === 0) return;

  const { rows: roles } = await client.query<{ key: string }>(
    "SELECT key FROM roles WHERE key IN ('space-member','space-author')"
  );
  if (roles.length < 2) {
    console.error(
      "[rbac] refusing to drop the legacy space-grant tables: the space-member/space-author roles are missing, so the grants have nowhere to go"
    );
    return;
  }

  let swept = 0;
  for (const [table, sql] of Object.entries(LEGACY_SPACE_GRANT_COPIES)) {
    if (have.has(table)) swept += (await client.query(sql)).rowCount ?? 0;
  }
  if (swept) console.log(`[rbac] swept ${swept} straggling per-space grant(s) before the drop`);

  for (const table of have) await client.query(`DROP TABLE IF EXISTS ${table}`);
  console.log(`[rbac] dropped ${have.size} legacy per-space grant table(s)`);
}

/**
 * 1.25.0, once: the helpdesk's "send replies through Microsoft 365" moves
 * from the link (hd_m365_links.send_via, deleted with a disconnected
 * mailbox) to the help address (hd_mailboxes.m365_send), so a disconnect
 * and reconnect keeps it. An address linked now keeps exactly the choice it
 * had (on or off: nothing changes how a reply leaves on the upgrade); one
 * not linked keeps the column's default, on, for when its mailbox is
 * connected. And the outbox's rows from before 1.25.0 learn what they went
 * through: an ACS operation id says ACS, anything else was Microsoft 365
 * (the only two methods the outbox carried then).
 */
export async function migrateMailRoutes(client: import("pg").PoolClient) {
  const done = await client.query("SELECT 1 FROM settings WHERE key = 'migrated_mail_routes'");
  if (done.rowCount) return;
  await client.query("UPDATE hd_mailboxes b SET m365_send = l.send_via FROM hd_m365_links l WHERE l.mailbox_id = b.id AND b.m365_send IS DISTINCT FROM l.send_via");
  await client.query("UPDATE mail_outbox SET transport = CASE WHEN provider_op <> '' THEN 'acs' ELSE 'm365' END WHERE transport = ''");
  await client.query("INSERT INTO settings (key, value) VALUES ('migrated_mail_routes','1') ON CONFLICT (key) DO NOTHING");
}

/**
 * Record the newsletter images that were in use before newsletter_assets
 * existed: every stored image name that a newsletter, a setting (the
 * newsletter's header image), an announcement or a document refers to by its
 * /api/newsletter/assets/ address, unless the name is a document
 * attachment's. Exported for its test; the boot runs it once
 * (migrateNewsletterAssets).
 */
export async function backfillNewsletterAssets(client: import("pg").PoolClient | import("pg").Pool): Promise<number> {
  const ref = "/api/newsletter/assets/([a-f0-9]{32}\\.(?:png|jpg|gif|webp))";
  let added = 0;
  for (const [table, column] of [
    ["newsletters", "body"],
    ["settings", "value"],
    ["announcements", "body"],
    ["documents", "content"],
  ]) {
    const r = await client.query(
      `INSERT INTO newsletter_assets (stored_name)
       SELECT DISTINCT m[1] FROM ${table} t, regexp_matches(t.${column}, $1, 'g') AS m
        WHERE t.${column} LIKE '%/api/newsletter/assets/%'
          AND NOT EXISTS (SELECT 1 FROM attachments a WHERE a.stored_name = m[1])
       ON CONFLICT (stored_name) DO NOTHING`,
      [ref]
    );
    added += r.rowCount ?? 0;
  }
  return added;
}

async function migrateNewsletterAssets(client: import("pg").PoolClient) {
  const done = await client.query("SELECT 1 FROM settings WHERE key = 'migrated_newsletter_assets'");
  if (done.rowCount) return;
  await backfillNewsletterAssets(client);
  await client.query("INSERT INTO settings (key, value) VALUES ('migrated_newsletter_assets','1') ON CONFLICT (key) DO NOTHING");
}

async function migrateVisibilityTiers(client: import("pg").PoolClient) {
  const done = await client.query("SELECT 1 FROM settings WHERE key = 'migrated_visibility_tiers'");
  if (done.rowCount) return;
  await client.query("UPDATE spaces SET visibility = 'internal' WHERE visibility = 'public'");
  await client.query(
    "INSERT INTO settings (key, value) VALUES ('migrated_visibility_tiers','1') ON CONFLICT (key) DO NOTHING"
  );
}

/**
 * One-shot backfill for the 1.10.0 confirmation marker (A1). SCHEMA_SQL has
 * already added the columns and copied updated_at into ack_revision_at (that
 * part is atomic and must be); this stamps the row-level evidence that can be
 * inferred for rows written before 1.10.0:
 *
 *   - documents.ack_version_id = the newest version (what everyone is asked
 *     to confirm from now on);
 *   - acknowledgements.version_id = the newest version that existed when the
 *     person confirmed. content_sha256 stays NULL, which is how every surface
 *     tells an inferred row ("version inferred") from a recorded one.
 *
 * The documents half runs on every boot: it only touches rows without a
 * marker version, and a document created while the workspace was rolled
 * back to 1.9.x (whose createDocument writes no stamp) must get one when
 * 1.10 boots again. The confirmation inference stays one-shot behind the
 * settings flag, so a tenant that later edits documents never has its
 * ledger re-inferred underneath it; ack_marker_schema tells support the
 * tenant has been through it.
 */
async function migrateAckRevisions(client: import("pg").PoolClient) {
  const docs = await client.query(
    `UPDATE documents d
     SET ack_version_id = (SELECT MAX(v.id) FROM doc_versions v WHERE v.document_id = d.id)
     WHERE d.ack_version_id IS NULL
       AND EXISTS (SELECT 1 FROM doc_versions v WHERE v.document_id = d.id)`
  );
  const done = await client.query("SELECT 1 FROM settings WHERE key = 'migrated_ack_revisions'");
  if (done.rowCount) {
    if (docs.rowCount) {
      console.log(`[ack] stamped the confirmation marker on ${docs.rowCount} document(s) created without one`);
    }
    return;
  }
  const acks = await client.query(
    `UPDATE acknowledgements a SET version_id = (
       SELECT v.id FROM doc_versions v
       WHERE v.document_id = a.document_id AND v.created_at <= a.acknowledged_at
       ORDER BY v.created_at DESC, v.id DESC LIMIT 1
     )
     WHERE a.version_id IS NULL AND a.document_id IS NOT NULL`
  );
  await client.query(
    "INSERT INTO settings (key, value) VALUES ('migrated_ack_revisions','1') ON CONFLICT (key) DO NOTHING"
  );
  await client.query(
    "INSERT INTO settings (key, value) VALUES ('ack_marker_schema','1') ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value"
  );
  console.log(
    `[ack] stamped the confirmation marker on ${docs.rowCount ?? 0} document(s) and inferred the version on ${acks.rowCount ?? 0} earlier confirmation(s)`
  );
}

/**
 * One-shot retention migration (C5): the attestation ledger stops cascading
 * away with its person or policy. The FKs are swapped to ON DELETE SET NULL
 * as NOT VALID and then VALIDATEd (SHARE UPDATE EXCLUSIVE, so a years-deep
 * table is checked without blocking writes), and every row gets the
 * name/email/title snapshots the live queries fall back to once the join
 * target is gone. Guarded like migrateVisibilityTiers; ack_retention_schema
 * tells support the tenant has been through it.
 */
async function migrateAckRetention(client: import("pg").PoolClient) {
  const done = await client.query("SELECT 1 FROM settings WHERE key = 'migrated_ack_retention'");
  if (done.rowCount) return;
  for (const [column, target] of [
    ["user_id", "users"],
    ["document_id", "documents"],
  ] as const) {
    const name = `acknowledgements_${column}_fkey`;
    // The swap is one short transaction, so the table is never without the
    // constraint: during a rolling upgrade a 1.9.x instance still serving
    // could otherwise delete a person or purge a policy in the gap and leave
    // orphan rows that make VALIDATE fail and wedge every later boot.
    // VALIDATE runs outside it, under SHARE UPDATE EXCLUSIVE, so writes are
    // not blocked while a years-deep table is checked.
    await client.query("BEGIN");
    try {
      await client.query(`ALTER TABLE acknowledgements DROP CONSTRAINT IF EXISTS ${name}`);
      await client.query(
        `ALTER TABLE acknowledgements ADD CONSTRAINT ${name}
           FOREIGN KEY (${column}) REFERENCES ${target}(id) ON DELETE SET NULL NOT VALID`
      );
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      throw e;
    }
    // A stray row (a hand edit, or an older instance that slipped through)
    // must not wedge the boot either: the record stays, its dead link goes.
    await client.query(
      `UPDATE acknowledgements a SET ${column} = NULL
       WHERE a.${column} IS NOT NULL AND NOT EXISTS (SELECT 1 FROM ${target} t WHERE t.id = a.${column})`
    );
    await client.query(`ALTER TABLE acknowledgements VALIDATE CONSTRAINT ${name}`);
  }
  const people = await client.query(
    `UPDATE acknowledgements a SET user_name = u.name, user_email = u.email
     FROM users u WHERE u.id = a.user_id AND a.user_name = ''`
  );
  const titles = await client.query(
    `UPDATE acknowledgements a SET document_title = d.title
     FROM documents d WHERE d.id = a.document_id AND a.document_title = ''`
  );
  await client.query(
    "INSERT INTO settings (key, value) VALUES ('migrated_ack_retention','1') ON CONFLICT (key) DO NOTHING"
  );
  await client.query(
    "INSERT INTO settings (key, value) VALUES ('ack_retention_schema','1') ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value"
  );
  console.log(
    `[ack] attestation records now outlive their person and policy; snapshotted ${people.rowCount ?? 0} name(s) and ${titles.rowCount ?? 0} title(s)`
  );
}

/**
 * The row-rewriting half of the C6 provenance backfill: published_by_name
 * from the version's author for every row that lacks one, approved_by_name
 * from the fixed note suffix approveChangeRequest wrote before 1.10.1
 * ("{note} — approved by {name}" or "Approved by {name}") where present.
 * Only blank names are touched, so running it twice changes nothing; the
 * ids stay null (a name is not an account). Exported for the test; the boot
 * calls it once through migrateVersionProvenance.
 */
export async function backfillVersionProvenance(
  client: Queryable
): Promise<{ published: number; approved: number }> {
  const published = await client.query(
    "UPDATE doc_versions SET published_by_name = author WHERE published_by_name = '' AND author <> ''"
  );
  const approved = await client.query(
    `UPDATE doc_versions
     SET approved_by_name = COALESCE(
           substring(note from ' — approved by (.+)$'),
           substring(note from '^Approved by (.+)$'))
     WHERE approved_by_name = ''
       AND (note ~ ' — approved by .+$' OR note ~ '^Approved by .+$')`
  );
  return { published: published.rowCount ?? 0, approved: approved.rowCount ?? 0 };
}

/**
 * One-shot provenance backfill (1.10.1, C6), guarded like migrateAckRetention:
 * the names a version can tell from what it already holds, so the AckCard
 * and the record can say "published by Dana · approved by Priya" for
 * versions written before the columns existed. Rows that carry no legacy
 * approval note stay blank; the docs say provenance is recorded from the
 * upgrade onward.
 */
async function migrateVersionProvenance(client: import("pg").PoolClient) {
  const done = await client.query("SELECT 1 FROM settings WHERE key = 'migrated_version_provenance'");
  if (done.rowCount) return;
  const n = await backfillVersionProvenance(client);
  await client.query(
    "INSERT INTO settings (key, value) VALUES ('migrated_version_provenance','1') ON CONFLICT (key) DO NOTHING"
  );
  console.log(
    `[ack] version provenance backfilled: ${n.published} publisher name(s) and ${n.approved} approver name(s)`
  );
}

/**
 * One-shot audience migration (1.13.0, D1), guarded like
 * migrateVersionProvenance: every policy that requires confirmation or was
 * retired gets its policy_settings row (space mode, the defaults) and one
 * policy_assignments row per person who owed it under 1.12.0's rule (an
 * active account that can see the space), with the row's cycle dated from
 * the document marker and source 'space', so every confirmation that was
 * current stays current and no count moves on the upgrade boot
 * (test/ack-boot.test.ts proves the KPI sums and each roster identical
 * before and after). Trashed and paused policies are included, so a
 * restore or a republish finds its audience as it was. A policy switched
 * on later by a rolled-back 1.12.0 binary is healed by the hourly sweep.
 * Exported for test/ack-audience.test.ts, which runs it inside a rolled-back
 * transaction; the boot calls it once.
 */
export async function migratePolicyAssignments(client: Queryable) {
  const done = await client.query("SELECT 1 FROM settings WHERE key = 'policy_assignments_migrated'");
  if (done.rowCount) return;
  const settings = await client.query(
    `INSERT INTO policy_settings (document_id)
     SELECT d.id FROM documents d WHERE d.ack_required = 1 OR d.ack_retired_at IS NOT NULL
     ON CONFLICT (document_id) DO NOTHING`
  );
  const rows = await client.query(
    `INSERT INTO policy_assignments (document_id, user_id, source, cycle_started_at)
     SELECT d.id, u.id, 'space', d.ack_revision_at
     FROM documents d
     JOIN spaces s ON s.id = d.space_id
     JOIN users u ON ${ACK_ELIGIBLE}
     WHERE d.ack_required = 1 OR d.ack_retired_at IS NOT NULL
     ON CONFLICT (document_id, user_id) DO NOTHING`
  );
  await client.query(
    "INSERT INTO settings (key, value) VALUES ('policy_assignments_migrated','1') ON CONFLICT (key) DO NOTHING"
  );
  console.log(
    `[ack] policy audiences materialized: ${settings.rowCount ?? 0} policy setting row(s) and ${rows.rowCount ?? 0} assignment(s)`
  );
}

/**
 * One-time security migrations (0.41.0), inside the init advisory lock:
 * 1. Seal existing plaintext credential settings with the master key.
 * 2. Replace raw session tokens with their SHA-256 (cookies stay valid — the
 *    lookup hashes the cookie value from then on). Guarded by a settings flag
 *    since a raw token and a hash are both 64 hex chars.
 */
async function migrateSecuritySealing(client: import("pg").PoolClient) {
  const keys = Array.from(SENSITIVE_SETTINGS);
  const { rows: secretRows } = await client.query(
    "SELECT key, value FROM settings WHERE key = ANY($1) AND value <> ''",
    [keys]
  );
  for (const r of secretRows) {
    if (!isSealed(r.value)) {
      await client.query("UPDATE settings SET value = $1 WHERE key = $2", [
        sealSecret(r.value),
        r.key,
      ]);
    }
  }

  const done = await client.query("SELECT 1 FROM settings WHERE key = 'sessions_hashed'");
  if (!done.rowCount) {
    const { rows: sessions } = await client.query("SELECT token FROM sessions");
    for (const s of sessions) {
      await client.query("UPDATE sessions SET token = $1 WHERE token = $2", [
        createHash("sha256").update(s.token).digest("hex"),
        s.token,
      ]);
    }
    await client.query(
      "INSERT INTO settings (key, value) VALUES ('sessions_hashed','1') ON CONFLICT (key) DO NOTHING"
    );
  }
}

async function seedIfEmpty(client: import("pg").PoolClient) {
  const { rows } = await client.query("SELECT COUNT(*)::int AS n FROM spaces");
  if (rows[0].n > 0) return;

  const spaceIds: Record<string, number> = {};
  for (const s of SEED_SPACES) {
    const r = await client.query(
      "INSERT INTO spaces (slug, name, description, icon, color) VALUES ($1,$2,$3,$4,$5) RETURNING id",
      [s.slug, s.name, s.description, s.icon, s.color]
    );
    spaceIds[s.slug] = r.rows[0].id;
  }

  let daysAgo = 24;
  for (const d of SEED_DOCS) {
    const r = await client.query(
      `INSERT INTO documents (space_id, title, slug, type, status, content, summary, tags, author, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, now() - ($10 * interval '1 day'), now() - ($10 * interval '1 day'))
       RETURNING id`,
      [
        spaceIds[d.space],
        d.title,
        slugify(d.title),
        d.type,
        d.status,
        d.content,
        d.summary,
        d.tags.join(","),
        d.author,
        daysAgo,
      ]
    );
    await client.query(
      "INSERT INTO doc_versions (document_id, title, content, author, note) VALUES ($1,$2,$3,$4,$5)",
      [r.rows[0].id, d.title, d.content, d.author, "Initial version"]
    );
    daysAgo = Math.max(0, daysAgo - 3);
  }
}

/**
 * 1.20.27 (second review H1): a workspace that already had "SSO only" on
 * before the break-glass list existed would lock every administrator out at
 * the upgrade (a password now signs in only a break-glass account, and an
 * administrator is never linked to single sign-on). So at boot, while SSO
 * only is saved as on and no account on the list could sign in with a
 * password (empty, or every one gone, disabled or without one), the list is
 * filled with the active administrators who have a password (at most
 * BREAK_GLASS_MAX, the most recently signed-in first), on the audit log as
 * settings.break_glass_seeded. With none to name, the log says how to get
 * back in (COMPASSDOCS_SSO_ONLY_DISABLED=1).
 */
async function migrateBreakGlassSeed(client: import("pg").PoolClient) {
  const { rows } = await client.query<{ key: string; value: string }>(
    "SELECT key, value FROM settings WHERE key IN ('sso_only', 'sso_break_glass_user_ids')"
  );
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  if (map.sso_only !== "1") return;
  const { parseBreakGlass, BREAK_GLASS_MAX } = await import("./sign-in-security-shared");
  const listed = parseBreakGlass(map.sso_break_glass_user_ids);
  if (listed.length) {
    const ok = await client.query(
      "SELECT 1 FROM users WHERE id = ANY($1::int[]) AND status = 'active' AND password_hash IS NOT NULL LIMIT 1",
      [listed]
    );
    if (ok.rowCount) return;
  }
  const admins = await client.query<{ id: number; username: string }>(
    `SELECT id, username FROM users WHERE role = 'admin' AND status = 'active' AND password_hash IS NOT NULL
      ORDER BY last_login_at DESC NULLS LAST, id LIMIT ${BREAK_GLASS_MAX}`
  );
  if (!admins.rowCount) {
    console.warn(
      "[sso] SSO only is on and no break-glass account can sign in with a password. If single sign-on stops working, set COMPASSDOCS_SSO_ONLY_DISABLED=1 and restart to sign in with a password."
    );
    return;
  }
  const ids = [...new Set([...listed, ...admins.rows.map((r) => r.id)])].slice(0, BREAK_GLASS_MAX);
  await client.query(
    "INSERT INTO settings (key, value) VALUES ('sso_break_glass_user_ids', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
    [JSON.stringify(ids)]
  );
  await client.query(
    `INSERT INTO audit_log (actor_name, action, target_type, target_label, details)
     VALUES ('system', 'settings.break_glass_seeded', 'setting', 'sso_break_glass_user_ids', $1)`,
    [JSON.stringify({ break_glass_user_ids: { from: listed, to: ids }, usernames: admins.rows.map((r) => r.username), reason: "upgrade" })]
  );
  console.warn(
    `[sso] SSO only is on: named ${admins.rowCount} administrator account(s) break-glass (${admins.rows.map((r) => r.username).join(", ")}) so they can still sign in with a password. Review the list under Settings → Single sign-on.`
  );
}

/**
 * 1.29.5: a space's top level can be put in order by hand, and position 0
 * means "not placed yet". Until now a page that left its parent kept the
 * number it had there, which meant nothing at the top: cleared, once, so the
 * top level reads by title until somebody arranges it.
 */
async function migratePageOrder(client: import("pg").PoolClient) {
  const done = await client.query("SELECT 1 FROM settings WHERE key = 'migrated_page_order'");
  if (done.rowCount) return;
  await client.query("UPDATE documents SET position = 0 WHERE parent_id IS NULL AND position <> 0");
  await client.query("INSERT INTO settings (key, value) VALUES ('migrated_page_order','1') ON CONFLICT (key) DO NOTHING");
}

/**
 * 1.37.0: every space opens with its front page. Cards was the default nobody
 * had to choose, so those spaces move; one set to open another way keeps it,
 * and so does a person who picked a layout (their browser remembers it). Once.
 */
async function migrateFrontPage(client: import("pg").PoolClient) {
  const mark = await client.query("INSERT INTO settings (key, value) VALUES ('migrated_front_page','1') ON CONFLICT (key) DO NOTHING RETURNING 1");
  if (!mark.rowCount) return;
  await client.query("UPDATE spaces SET default_view = 'front' WHERE default_view = 'cards'");
  await client.query("ALTER TABLE spaces ALTER COLUMN default_view SET DEFAULT 'front'");
}

/**
 * 1.20.27 (second review, Low): a temporary password set before 1.20.27 had
 * no expiry. Once, at the upgrade, each one still waiting to be changed gets
 * the same 72 hours a new one gets (TEMP_PASSWORD_HOURS), counted from now.
 */
async function migrateTempPasswordExpiry(client: import("pg").PoolClient) {
  const mark = await client.query(
    "INSERT INTO settings (key, value) VALUES ('migration_temp_password_expiry', '1') ON CONFLICT (key) DO NOTHING RETURNING 1"
  );
  if (!mark.rowCount) return;
  await client.query(
    `UPDATE users SET temp_password_expires_at = now() + make_interval(hours => ${TEMP_PASSWORD_HOURS})
      WHERE must_change_password = 1 AND password_hash IS NOT NULL AND temp_password_expires_at IS NULL`
  );
}

async function bootstrapAuth(client: import("pg").PoolClient) {
  await client.query(
    "INSERT INTO settings (key, value) VALUES ('approval_mode', 'strict') ON CONFLICT (key) DO NOTHING"
  );
  const { rows } = await client.query("SELECT COUNT(*)::int AS n FROM users");
  if (rows[0].n > 0) {
    await renewExpiredFirstAdmin(client);
    return;
  }

  // Auto-create the admin only when credentials are provided via the
  // environment (headless / automated provisioning). Otherwise leave the
  // instance with no users so the first-run web setup wizard (/setup) can
  // create the admin account interactively — no default password to leak.
  const password = process.env.COMPASSDOCS_ADMIN_PASSWORD;
  if (!password) return;
  const username = process.env.COMPASSDOCS_ADMIN_USER || "admin";
  const { hash, salt } = await hashPassword(password);
  // 1.20.27 (security review M7): the headless password goes through the
  // password policy too. This runs only on a fresh install (no users yet),
  // so an existing install's admin is never touched. A password the policy
  // refuses does not stop the boot (a container that will not start helps
  // nobody): the admin is created, must choose a new password at first
  // sign-in, and the log says why.
  const { passwordProblem } = await import("./password-policy");
  const problem = passwordProblem(password);
  //
  // Sign-in review F6: such a password is a temporary one like any other,
  // so it stops working after 72 hours (TEMP_PASSWORD_HOURS) instead of
  // staying valid until someone happens to sign in. The way back is
  // renewExpiredFirstAdmin below.
  if (problem) {
    console.warn(
      `[setup] COMPASSDOCS_ADMIN_PASSWORD: ${problem} The admin account "${username}" was created and must set a new password at first sign-in, within ${TEMP_PASSWORD_HOURS} hours.`
    );
  }
  await client.query(
    `INSERT INTO users (username, email, name, password_hash, password_salt, role, must_change_password, temp_password_expires_at)
     VALUES ($1,$2,$3,$4,$5,'admin',$6, CASE WHEN $6::int = 1 THEN now() + make_interval(hours => ${TEMP_PASSWORD_HOURS}) END)`,
    [username, `${username}@compassdocs.local`, "Administrator", hash, salt, problem ? 1 : 0]
  );
}

/**
 * The way back for a first administrator whose temporary password ran out
 * before it was changed (sign-in review F6): nobody else can reset it on an
 * install that has no other account yet. Whoever runs the server sets a
 * different COMPASSDOCS_ADMIN_PASSWORD and restarts: the account named by
 * COMPASSDOCS_ADMIN_USER takes it, under the same rule as at creation (a
 * password the policy refuses is temporary again). Only while that account
 * is the install's only one, still owes its password change and its
 * temporary password has expired (so nothing has been done on the install
 * yet), and only for a password other than the expired one, so a restart
 * alone never brings an expired password back. Otherwise the log says what
 * to do, at every start.
 */
async function renewExpiredFirstAdmin(client: import("pg").PoolClient) {
  const password = process.env.COMPASSDOCS_ADMIN_PASSWORD;
  if (!password) return;
  const username = process.env.COMPASSDOCS_ADMIN_USER || "admin";
  const { rows } = await client.query<{ id: number; password_hash: string | null; password_salt: string | null }>(
    `SELECT id, password_hash, password_salt FROM users
      WHERE lower(username) = lower($1) AND role = 'admin' AND status = 'active' AND must_change_password = 1
        AND temp_password_expires_at IS NOT NULL AND temp_password_expires_at < now()
        AND (SELECT count(*) FROM users WHERE status <> 'service') = 1`,
    [username]
  );
  const row = rows[0];
  if (!row?.password_hash || !row.password_salt) return;
  const { verifyPassword } = await import("./password");
  if (await verifyPassword(password, row.password_hash, row.password_salt)) {
    console.warn(
      `[setup] The temporary password of the admin account "${username}" expired before it was changed. Set a different COMPASSDOCS_ADMIN_PASSWORD and restart to sign in.`
    );
    return;
  }
  const { passwordProblem } = await import("./password-policy");
  const problem = passwordProblem(password);
  const { hash, salt } = await hashPassword(password);
  await client.query(
    `UPDATE users SET password_hash = $1, password_salt = $2, must_change_password = $3,
            temp_password_expires_at = CASE WHEN $3::int = 1 THEN now() + make_interval(hours => ${TEMP_PASSWORD_HOURS}) END
      WHERE id = $4`,
    [hash, salt, problem ? 1 : 0, row.id]
  );
  await client.query(
    `INSERT INTO audit_log (actor_name, action, target_type, target_id, target_label, details)
     VALUES ('system', 'user.first_admin_password_renewed', 'user', $1, $2, $3)`,
    [row.id, username, JSON.stringify({ temporary: Boolean(problem) })]
  );
  console.warn(
    `[setup] The temporary password of the admin account "${username}" had expired before it was changed: the account now has the new COMPASSDOCS_ADMIN_PASSWORD${problem ? `, to be changed at first sign-in within ${TEMP_PASSWORD_HOURS} hours (${problem})` : ""}.`
  );
}

/** True when the instance has no users yet — first-run setup is required. */
export async function needsSetup(): Promise<boolean> {
  return (await q<{ n: number }>("SELECT COUNT(*)::int AS n FROM users"))[0].n === 0;
}

// --- Attachments -------------------------------------------------------------

export async function createAttachment(input: {
  document_id: number;
  filename: string;
  stored_name: string;
  mime_type: string;
  size: number;
  created_by: number | null;
  /** 1.29.1: "claude" when the connector added it (lib/file-intake); the Attachments panel says so and offers Undo. */
  added_via?: "claude";
  /** 1.36.0: whether a PDF is shown on the page (lib/attached-pdf): a copied document's files keep the choice. */
  on_page?: boolean | null;
}): Promise<Attachment> {
  const r = await q<Attachment>(
    `INSERT INTO attachments (document_id, filename, stored_name, mime_type, size, created_by, added_via, on_page)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
    [
      input.document_id,
      input.filename,
      input.stored_name,
      input.mime_type,
      input.size,
      input.created_by,
      input.added_via ?? "",
      input.on_page ?? null,
    ]
  );
  return r[0];
}

export async function listAttachments(documentId: number): Promise<Attachment[]> {
  return q(
    `SELECT a.*, (SELECT MAX(v.id) FROM attachment_versions v WHERE v.attachment_id = a.id) AS replaced
     FROM attachments a WHERE a.document_id = $1 ORDER BY a.created_at DESC`,
    [documentId]
  );
}

export async function getAttachment(id: number): Promise<Attachment | undefined> {
  return (await q<Attachment>("SELECT * FROM attachments WHERE id = $1", [id]))[0];
}

/** Delete an attachment row, returning it (so the caller can unlink the file). */
export async function deleteAttachmentRow(id: number): Promise<Attachment | undefined> {
  return (await q<Attachment>("DELETE FROM attachments WHERE id = $1 RETURNING *", [id]))[0];
}

// --- DMS links (iManage / NetDocuments / SharePoint deep links) -----------------

export interface DmsLink {
  id: number;
  document_id: number;
  system: string;
  title: string;
  url: string;
  added_by: string;
  created_at: string;
}

export async function listDmsLinks(documentId: number): Promise<DmsLink[]> {
  return q("SELECT * FROM doc_dms_links WHERE document_id = $1 ORDER BY created_at DESC", [
    documentId,
  ]);
}

export async function addDmsLink(input: {
  document_id: number;
  system: string;
  title: string;
  url: string;
  added_by: string;
}): Promise<DmsLink> {
  return (
    await q<DmsLink>(
      `INSERT INTO doc_dms_links (document_id, system, title, url, added_by)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [
        input.document_id,
        input.system,
        input.title.slice(0, 200),
        input.url.slice(0, 2000),
        input.added_by.slice(0, 100),
      ]
    )
  )[0];
}

/** Editing-presence heartbeat: upsert "this user has the editor open now". */
export async function touchEditingPresence(
  documentId: number,
  userId: number,
  userName: string
): Promise<void> {
  await q(
    `INSERT INTO doc_editing_presence (document_id, user_id, user_name, last_seen)
     VALUES ($1,$2,$3,now())
     ON CONFLICT (document_id, user_id) DO UPDATE SET last_seen = now(), user_name = $3`,
    [documentId, userId, userName.slice(0, 100)]
  );
}

export async function clearEditingPresence(documentId: number, userId: number): Promise<void> {
  await q("DELETE FROM doc_editing_presence WHERE document_id = $1 AND user_id = $2", [
    documentId,
    userId,
  ]);
}

/** Others (not `userId`) editing this doc, heartbeat within the last 90s. */
export async function listOtherEditors(
  documentId: number,
  userId: number
): Promise<{ user_id: number; user_name: string }[]> {
  return q(
    `SELECT user_id, user_name FROM doc_editing_presence
     WHERE document_id = $1 AND user_id <> $2 AND last_seen > now() - interval '90 seconds'
     ORDER BY user_name`,
    [documentId, userId]
  );
}

/** Delete a link, but only from the given document (route-level ownership). */
export async function deleteDmsLink(
  documentId: number,
  id: number
): Promise<DmsLink | undefined> {
  return (
    await q<DmsLink>(
      "DELETE FROM doc_dms_links WHERE id = $1 AND document_id = $2 RETURNING *",
      [id, documentId]
    )
  )[0];
}

// --- SaaS status board ---------------------------------------------------------

import type { ServiceStatus } from "./status-parsers";
export type { ServiceStatus };

export interface StatusService {
  id: number;
  name: string;
  provider: string;
  source_url: string;
  status: ServiceStatus;
  status_detail: string;
  status_url: string;
  last_checked_at: string | null;
  last_changed_at: string | null;
  created_at: string;
}

export interface StatusIncident {
  id: number;
  service_id: number;
  title: string;
  severity: "outage" | "degraded" | "maintenance";
  state: "open" | "resolved";
  created_by: string;
  created_at: string;
  resolved_at: string | null;
  updates: { id: number; body: string; author: string; created_at: string }[];
}

export async function listStatusServices(): Promise<StatusService[]> {
  return q("SELECT * FROM status_services ORDER BY name");
}

export async function addStatusService(input: {
  name: string;
  provider: string;
  source_url: string;
}): Promise<StatusService> {
  // Internal (manual) systems are healthy until someone declares otherwise;
  // polled ones stay unknown until the first check lands.
  return (
    await q<StatusService>(
      `INSERT INTO status_services (name, provider, source_url, status)
       VALUES ($1,$2,$3,$4) RETURNING *`,
      [input.name, input.provider, input.source_url, input.provider === "manual" ? "operational" : "unknown"]
    )
  )[0];
}

/**
 * Change a tracked service in place (1.29.2): its incidents and its place in
 * the list stay. A new source starts over: a polled one is unknown until the
 * next check, an internal one is as its worst open incident says, else fine.
 */
export async function updateStatusService(
  id: number,
  input: { name: string; provider: string; source_url: string }
): Promise<{ service: StatusService; before: Pick<StatusService, "name" | "provider" | "source_url"> } | undefined> {
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    const before = (await client.query("SELECT name, provider, source_url FROM status_services WHERE id = $1 FOR UPDATE", [id])).rows[0];
    if (!before) {
      await client.query("ROLLBACK");
      return undefined;
    }
    const moved = before.provider !== input.provider || before.source_url !== input.source_url;
    const service = (
      await client.query(
        `UPDATE status_services s SET name = $2, provider = $3, source_url = $4
           ${
             moved
               ? `, status_url = '', last_checked_at = NULL,
              status_detail = CASE WHEN $3 = 'manual' THEN COALESCE((SELECT i.title FROM status_incidents i WHERE i.service_id = s.id AND i.state = 'open'
                ORDER BY array_position(ARRAY['outage','degraded','maintenance'], i.severity), i.id DESC LIMIT 1), '') ELSE '' END,
              status = CASE WHEN $3 = 'manual' THEN COALESCE((SELECT i.severity FROM status_incidents i WHERE i.service_id = s.id AND i.state = 'open'
                ORDER BY array_position(ARRAY['outage','degraded','maintenance'], i.severity), i.id DESC LIMIT 1), 'operational') ELSE 'unknown' END`
               : ""
           }
         WHERE s.id = $1 RETURNING *`,
        [id, input.name, input.provider, input.source_url]
      )
    ).rows[0] as StatusService;
    await client.query("COMMIT");
    return { service, before };
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

export async function deleteStatusService(id: number): Promise<boolean> {
  const res = await pool().query("DELETE FROM status_services WHERE id = $1", [id]);
  return (res.rowCount ?? 0) > 0;
}

/** Atomically claim a service for polling. True at most once per interval
 * across instances — the UPDATE only wins if the row is stale. */
export async function claimStatusPoll(id: number, intervalMinutes: number): Promise<boolean> {
  const rows = await q(
    `UPDATE status_services SET last_checked_at = now()
     WHERE id = $1 AND (last_checked_at IS NULL
       OR last_checked_at < now() - make_interval(mins => $2))
     RETURNING id`,
    [id, intervalMinutes]
  );
  return rows.length > 0;
}

/** Record a poll result; returns the previous status for transition alerts. */
export async function setServiceStatus(
  id: number,
  next: { status: ServiceStatus; detail: string; url: string }
): Promise<ServiceStatus | undefined> {
  const rows = await q<{ prev: ServiceStatus }>(
    `UPDATE status_services s SET
       status = $2,
       status_detail = $3,
       status_url = $4,
       last_changed_at = CASE WHEN s.status <> $2 THEN now() ELSE s.last_changed_at END
     FROM (SELECT status AS prev FROM status_services WHERE id = $1) old
     WHERE s.id = $1
     RETURNING old.prev`,
    [id, next.status, next.detail.slice(0, 500), next.url.slice(0, 500)]
  );
  return rows[0]?.prev;
}

export async function createStatusIncident(input: {
  serviceId: number;
  title: string;
  severity: string;
  body: string;
  author: string;
}): Promise<number> {
  const [row] = await q<{ id: number }>(
    `INSERT INTO status_incidents (service_id, title, severity, created_by)
     VALUES ($1,$2,$3,$4) RETURNING id`,
    [input.serviceId, input.title.slice(0, 200), input.severity, input.author]
  );
  if (input.body.trim()) {
    await q(
      "INSERT INTO status_incident_updates (incident_id, body, author) VALUES ($1,$2,$3)",
      [row.id, input.body.slice(0, 2000), input.author]
    );
  }
  return row.id;
}

export async function addStatusIncidentUpdate(
  incidentId: number,
  body: string,
  author: string
): Promise<boolean> {
  const rows = await q(
    `INSERT INTO status_incident_updates (incident_id, body, author)
     SELECT $1, $2, $3 WHERE EXISTS (SELECT 1 FROM status_incidents WHERE id = $1)
     RETURNING id`,
    [incidentId, body.slice(0, 2000), author]
  );
  return rows.length > 0;
}

/** `note` is the closing update people read; without one it just says "Resolved." */
export async function resolveStatusIncident(id: number, author: string, note = ""): Promise<
  { service_id: number; title: string } | undefined
> {
  const rows = await q<{ service_id: number; title: string }>(
    `UPDATE status_incidents SET state = 'resolved', resolved_at = now()
     WHERE id = $1 AND state = 'open' RETURNING service_id, title`,
    [id]
  );
  if (rows[0]) {
    await q(
      "INSERT INTO status_incident_updates (incident_id, body, author) VALUES ($1,$3,$2)",
      [id, author, note || "Resolved."]
    );
  }
  return rows[0];
}

export async function getStatusIncident(
  id: number
): Promise<{ id: number; service_id: number; title: string; state: string } | undefined> {
  return (
    await q("SELECT id, service_id, title, state FROM status_incidents WHERE id = $1", [id])
  )[0];
}

/** Incidents (open first, then recent resolved) with their update timelines. */
export async function listStatusIncidents(limit = 50): Promise<StatusIncident[]> {
  const incidents = await q<StatusIncident>(
    `SELECT * FROM status_incidents
     ORDER BY (state = 'open') DESC, created_at DESC LIMIT $1`,
    [limit]
  );
  if (incidents.length === 0) return [];
  const updates = await q<{ id: number; incident_id: number; body: string; author: string; created_at: string }>(
    `SELECT id, incident_id, body, author, created_at FROM status_incident_updates
     WHERE incident_id = ANY($1) ORDER BY created_at ASC`,
    [incidents.map((i) => i.id)]
  );
  const byIncident = new Map<number, StatusIncident["updates"]>();
  for (const u of updates) {
    const list = byIncident.get(u.incident_id) ?? [];
    list.push({ id: u.id, body: u.body, author: u.author, created_at: u.created_at });
    byIncident.set(u.incident_id, list);
  }
  return incidents.map((i) => ({ ...i, updates: byIncident.get(i.id) ?? [] }));
}

/** Everything currently wrong, by the rule the Status page uses (lib/status-problems). */
export async function listStatusProblems(): Promise<StatusProblem[]> {
  const [services, incidents] = await Promise.all([
    listStatusServices(),
    q<{ service_id: number; title: string; severity: string; state: string }>(
      "SELECT service_id, title, severity, state FROM status_incidents WHERE state = 'open' ORDER BY created_at DESC"
    ),
  ]);
  return statusProblems(services, incidents);
}

/** Every active user id — status-change alerts fan out to the whole org. */
export async function listActiveUserIds(): Promise<number[]> {
  const rows = await q<{ id: number }>("SELECT id FROM users WHERE status = 'active'");
  return rows.map((r) => r.id);
}

export async function attachmentsUsage(): Promise<{ count: number; bytes: number }> {
  const [row] = await q<{ count: number; bytes: string }>(
    // The bytes of files that were replaced count too (1.29.3): they are kept for the version history.
    `SELECT COUNT(*)::int AS count,
            (COALESCE(SUM(size),0) + (SELECT COALESCE(SUM(size),0) FROM attachment_versions))::text AS bytes FROM attachments`
  );
  return { count: row.count, bytes: Number(row.bytes) };
}

export interface DatabaseStats {
  version: string;
  sizeBytes: number;
  documents: number;
  documents_trashed: number;
  users: number;
  spaces: number;
  versions: number;
  active_sessions: number;
  pending_changes: number;
  open_suggestions: number;
}

/** Postgres version, database size, and row counts for the System page. */
export async function getDatabaseStats(): Promise<DatabaseStats> {
  const [ver] = await q<{ version: string }>("SELECT version()");
  const [sz] = await q<{ bytes: string }>(
    "SELECT pg_database_size(current_database())::text AS bytes"
  );
  const [c] = await q<any>(`SELECT
    (SELECT COUNT(*) FROM documents WHERE deleted_at IS NULL)::int AS documents,
    (SELECT COUNT(*) FROM documents WHERE deleted_at IS NOT NULL)::int AS documents_trashed,
    (SELECT COUNT(*) FROM users)::int AS users,
    (SELECT COUNT(*) FROM spaces)::int AS spaces,
    (SELECT COUNT(*) FROM doc_versions)::int AS versions,
    (SELECT COUNT(*) FROM sessions WHERE expires_at > now())::int AS active_sessions,
    (SELECT COUNT(*) FROM change_requests WHERE status='pending')::int AS pending_changes,
    (SELECT COUNT(*) FROM suggestions WHERE status='open')::int AS open_suggestions`);
  return {
    // e.g. "PostgreSQL 16.13 (Ubuntu…) on x86_64…" -> "PostgreSQL 16.13"
    version: (ver.version || "").match(/^\S+ [\d.]+/)?.[0] || ver.version,
    sizeBytes: Number(sz.bytes),
    ...c,
  };
}

// --- Row mapping -------------------------------------------------------------

function parseTags(tags: string): string[] {
  return tags
    ? tags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean)
    : [];
}

function mapDoc(row: any): DocumentWithSpace {
  return { ...row, tags: parseTags(row.tags) };
}

// --- Spaces ------------------------------------------------------------------

export async function listSpaces(
  scope: SpaceScope,
  /** Handbooks 1.18.0 (H6): leave handbook-only documents outside these spaces out of doc_count and last_activity; omit for none hidden. */
  find?: FindScope
): Promise<(Space & { doc_count: number; last_activity: string | null })[]> {
  const params: unknown[] = Array.isArray(scope) ? [scope] : [];
  const filter = Array.isArray(scope) ? " WHERE s.id = ANY($1)" : "";
  const hidden = handbookFilterSql("d", find, params); // Handbooks 1.18.0 (H6): one parameter, both subqueries
  return q(
    `SELECT s.*, (SELECT COUNT(*)::int FROM documents d
       WHERE d.space_id = s.id AND d.deleted_at IS NULL AND d.branch_of IS NULL${hidden}) AS doc_count,
       (SELECT MAX(d.updated_at) FROM documents d
       WHERE d.space_id = s.id AND d.deleted_at IS NULL AND d.branch_of IS NULL${hidden}) AS last_activity
     FROM spaces s${filter} ORDER BY s.name`,
    params
  );
}

export async function getSpaceBySlug(slug: string): Promise<Space | undefined> {
  return (await q<Space>("SELECT * FROM spaces WHERE slug = $1", [slug]))[0];
}

export async function getSpaceById(id: number): Promise<Space | undefined> {
  return (await q<Space>("SELECT * FROM spaces WHERE id = $1", [id]))[0];
}

/** Turn a name into a slug that isn't already taken (appending -2, -3, …). */
export async function uniqueSpaceSlug(name: string): Promise<string> {
  const base = slugify(name) || "space";
  let slug = base;
  for (let n = 2; await getSpaceBySlug(slug); n++) slug = `${base}-${n}`.slice(0, 80);
  return slug;
}

export async function updateSpace(
  id: number,
  patch: {
    name?: string;
    description?: string;
    icon?: string;
    color?: string;
    visibility?: string;
    default_template_id?: number | null;
    default_view?: string;
    front_style?: string;
    /** The space layer of the deadline cascade (E1), stored whole: the route merges a PATCH over the current object first (lib/ack-due mergeLayer). */
    policy_defaults?: PolicyDefaultsLayer;
  }
): Promise<Space | undefined> {
  if (patch.visibility !== undefined && !["public", "internal", "private"].includes(patch.visibility)) {
    delete patch.visibility;
  }
  if (
    patch.default_view !== undefined &&
    !(SPACE_VIEWS as string[]).includes(patch.default_view)
  ) {
    delete patch.default_view;
  }
  if (patch.front_style !== undefined && !isFrontStyle(patch.front_style)) delete patch.front_style;
  // Only known keys with values in range are stored; a junk value from a
  // direct caller is dropped, never written (the route refuses it with 400).
  if (patch.policy_defaults !== undefined) patch.policy_defaults = sanitizeLayer(patch.policy_defaults);
  const sets: string[] = [];
  const vals: any[] = [];
  for (const key of ["name", "description", "icon", "color", "visibility", "default_template_id", "default_view", "front_style"] as const) {
    if (patch[key] !== undefined) {
      sets.push(`${key} = $${sets.length + 1}`);
      vals.push(patch[key]);
    }
  }
  if (patch.policy_defaults !== undefined) {
    sets.push(`policy_defaults = $${sets.length + 1}::jsonb`);
    vals.push(JSON.stringify(patch.policy_defaults));
  }
  if (!sets.length) return getSpaceById(id);
  vals.push(id);
  const before = patch.visibility !== undefined ? await getSpaceById(id) : undefined;
  const r = await q<Space>(
    `UPDATE spaces SET ${sets.join(", ")} WHERE id = $${vals.length} RETURNING *`,
    vals
  );
  // A visibility change moves who can see the space, so its policies'
  // audiences follow (D1): private shrinks them to the granted people,
  // internal opens them to every active account.
  if (before && r[0] && r[0].visibility !== before.visibility) {
    await reconcilePoliciesForSpace(id).catch((e) => console.error("[ack] could not reconcile the space's policies:", e));
  }
  return r[0];
}

/**
 * Delete a space. Refuses if it still holds any documents (including trashed
 * ones) so a space can never silently cascade-delete content.
 */
/** A handbook a space delete took with it (Handbooks 1.18.0): what its handbook.deleted audit row names. */
export interface CascadedHandbook {
  id: number;
  title: string;
  status: "draft" | "published";
  doc_ids: number[];
}

/**
 * Delete an empty space. Its handbooks go with it (handbooks.space_id ON
 * DELETE CASCADE; the documents they held live in other spaces and stay):
 * they are answered in `handbooks` for the caller's handbook.deleted audit
 * rows, and the policies the published ones held are reconciled here, since
 * their readers were within those policies' ceiling (ACK_DOC_VISIBILITY).
 * 1.20.30: the customer portal's help centre settings stop naming the space
 * in the delete's transaction.
 */
export async function deleteSpace(
  id: number
): Promise<{ ok: boolean; docCount: number; handbooks: CascadedHandbook[]; helpCentre?: import("./helpdesk/portal-refs").HelpCentrePruneResult | null }> {
  // 1.20.30: the customer portal's help centre stops naming the space (and
  // its folders) in the same transaction (lib/helpdesk/portal-refs), and the
  // checks run inside it, after the space's row is locked: a document or
  // handbook added meanwhile (its foreign key waits on that lock) is either
  // counted here or refused, never cascaded away unseen.
  const { pruneHelpCentreSettingsTx } = await import("./helpdesk/portal-refs");
  await ready();
  const client = await pool().connect();
  let handbooks: CascadedHandbook[] = [];
  let helpCentre: import("./helpdesk/portal-refs").HelpCentrePruneResult | null = null;
  try {
    await client.query("BEGIN");
    const locked = await client.query("SELECT id FROM spaces WHERE id = $1 FOR UPDATE", [id]);
    if (!locked.rows[0]) {
      await client.query("ROLLBACK");
      return { ok: true, docCount: 0, handbooks: [] };
    }
    const docCount = (await client.query<{ n: number }>("SELECT COUNT(*)::int AS n FROM documents WHERE space_id = $1", [id])).rows[0].n;
    if (docCount > 0) {
      await client.query("ROLLBACK");
      return { ok: false, docCount, handbooks: [] };
    }
    handbooks = (
      await client.query<CascadedHandbook>(
        `SELECT h.id, h.title, h.status,
                COALESCE((SELECT array_agg(hi.document_id ORDER BY hi.document_id) FROM handbook_items hi WHERE hi.handbook_id = h.id),
                         '{}'::int[]) AS doc_ids
           FROM handbooks h WHERE h.space_id = $1 ORDER BY h.id`,
        [id]
      )
    ).rows;
    await client.query("DELETE FROM spaces WHERE id = $1", [id]);
    helpCentre = await pruneHelpCentreSettingsTx(client);
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
  const affected = [...new Set(handbooks.filter((h) => h.status === "published").flatMap((h) => h.doc_ids))];
  if (affected.length > 0) {
    await reconcilePoliciesForDocuments(affected).catch((e) =>
      console.error("[ack] could not reconcile the policies of the deleted space's handbooks:", e)
    );
  }
  return { ok: true, docCount: 0, handbooks, helpCentre };
}

export async function createSpace(input: {
  slug: string;
  name: string;
  description?: string;
  icon?: string;
  color?: string;
  visibility?: string;
  front_style?: unknown;
}): Promise<Space> {
  const r = await q<Space>(
    `INSERT INTO spaces (slug, name, description, icon, color, visibility, front_style)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [
      input.slug,
      input.name,
      input.description ?? "",
      input.icon ?? "📁",
      input.color ?? "#3366f2",
      ["public", "internal", "private"].includes(input.visibility ?? "") ? input.visibility : "internal",
      frontStyle(input.front_style),
    ]
  );
  return r[0];
}

// --- Documents ---------------------------------------------------------------

const DOC_SELECT = `
  SELECT d.*, s.name AS space_name, s.slug AS space_slug, s.icon AS space_icon,
         s.color AS space_color, s.visibility AS space_visibility
  FROM documents d JOIN spaces s ON s.id = d.space_id`;

/** An id from an address can be anything ("/doc/abc" is NaN): only a number a row can have is looked up, so the page says "not found" instead of failing (1.29.0). */
const rowId = (id: number) => Number.isInteger(id) && id > 0 && id <= 2_147_483_647;

export async function getDocument(id: number): Promise<DocumentWithSpace | undefined> {
  if (!rowId(id)) return undefined;
  const rows = await q(`${DOC_SELECT} WHERE d.id = $1 AND d.deleted_at IS NULL`, [id]);
  return rows[0] ? mapDoc(rows[0]) : undefined;
}

/** Find a live document within a space by its slug (used by import upsert). */
export async function getDocumentBySpaceAndSlug(
  spaceId: number,
  slug: string
): Promise<DocumentWithSpace | undefined> {
  const rows = await q(
    `${DOC_SELECT} WHERE d.space_id = $1 AND d.slug = $2 AND d.deleted_at IS NULL`,
    [spaceId, slug]
  );
  return rows[0] ? mapDoc(rows[0]) : undefined;
}

/** Every live document of a space at this slug, the oldest first: titles may repeat. */
export async function documentIdsBySpaceAndSlug(spaceId: number, slug: string): Promise<number[]> {
  return (await q<{ id: number }>("SELECT id FROM documents WHERE space_id = $1 AND slug = $2 AND deleted_at IS NULL AND branch_of IS NULL ORDER BY id", [spaceId, slug])).map((r) => r.id);
}

/** Live documents credited to an author display name (directory profiles). */
/** Display names of accounts linked to a directory person (byline aliases). */
export async function listLinkedUserNames(personId: number): Promise<string[]> {
  return (
    await q<{ name: string }>(
      "SELECT name FROM users WHERE directory_person_id = $1 AND name <> ''",
      [personId]
    )
  ).map((r) => r.name);
}

export async function listDocumentsByAuthor(
  author: string | string[],
  includeDrafts: DraftScope = false,
  scope: SpaceScope,
  /** Handbooks 1.18.0 (H6): hide handbook-only documents outside these spaces; omit for none hidden. */
  find?: FindScope
): Promise<DocumentWithSpace[]> {
  const names = (Array.isArray(author) ? author : [author]).map((n) => n.toLowerCase());
  const conds = ["lower(d.author) = ANY($1)", "d.deleted_at IS NULL", "d.branch_of IS NULL"];
  const params: any[] = [names];
  const draftCond = draftCondSql(includeDrafts);
  if (draftCond) conds.push(draftCond);
  if (Array.isArray(scope)) {
    params.push(scope);
    conds.push(`d.space_id = ANY($${params.length})`);
  }
  const hidden = handbookFilterSql("d", find, params); // Handbooks 1.18.0 (H6)
  const rows = await q(
    `${DOC_SELECT} WHERE ${conds.join(" AND ")}${hidden} ORDER BY d.updated_at DESC LIMIT 100`,
    params
  );
  return rows.map(mapDoc);
}

/** All live documents (incl. drafts) with their space, for a full export. */
export async function exportDocuments(): Promise<DocumentWithSpace[]> {
  const rows = await q(
    `${DOC_SELECT} WHERE d.deleted_at IS NULL AND d.branch_of IS NULL ORDER BY s.slug, d.slug, d.id`
  );
  return rows.map(mapDoc);
}

export async function listDocumentsBySpace(
  spaceId: number,
  includeDrafts = false,
  /** Handbooks 1.18.0 (H6): hide handbook-only documents outside these spaces; omit for none hidden. */
  find?: FindScope
): Promise<DocumentWithSpace[]> {
  const filter = includeDrafts ? "" : " AND d.status = 'published'";
  const params: unknown[] = [spaceId];
  const hidden = handbookFilterSql("d", find, params); // Handbooks 1.18.0 (H6)
  const rows = await q(
    `${DOC_SELECT} WHERE d.space_id = $1 AND d.deleted_at IS NULL AND d.branch_of IS NULL${filter}${hidden} ORDER BY d.updated_at DESC`,
    params
  );
  return rows.map(mapDoc);
}

/** Paged listing for the public REST API (space/status filters, newest first). */
export async function listDocumentsV1(opts: {
  scope: SpaceScope;
  spaceId?: number;
  status?: "published" | "draft";
  includeDrafts: DraftScope;
  limit: number;
  offset: number;
  /** Handbooks 1.18.0 (H6): hide handbook-only documents outside these spaces; omit for none hidden. */
  find?: FindScope;
}): Promise<{ items: DocumentWithSpace[]; total: number }> {
  const conds = ["d.deleted_at IS NULL", "d.branch_of IS NULL"];
  const params: unknown[] = [];
  const draftCond = draftCondSql(opts.includeDrafts);
  if (draftCond) conds.push(draftCond);
  if (seesDrafts(opts.includeDrafts) && opts.status) {
    params.push(opts.status);
    conds.push(`d.status = $${params.length}`);
  }
  if (Array.isArray(opts.scope)) {
    params.push(opts.scope);
    conds.push(`d.space_id = ANY($${params.length})`);
  }
  if (opts.spaceId) {
    params.push(opts.spaceId);
    conds.push(`d.space_id = $${params.length}`);
  }
  // Handbooks 1.18.0 (H6): in the WHERE, so `total` and the pages agree.
  const where = conds.join(" AND ") + handbookFilterSql("d", opts.find, params);
  const total = (
    await q<{ n: number }>(`SELECT COUNT(*)::int AS n FROM documents d WHERE ${where}`, params)
  )[0].n;
  params.push(opts.limit, opts.offset);
  const rows = await q(
    `${DOC_SELECT} WHERE ${where} ORDER BY d.updated_at DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  return { items: rows.map(mapDoc), total };
}

export async function listRecentDocuments(
  limit = 8,
  includeDrafts: DraftScope = false,
  scope: SpaceScope,
  /** Handbooks 1.18.0 (H6): hide handbook-only documents outside these spaces; omit for none hidden. */
  find?: FindScope
): Promise<DocumentWithSpace[]> {
  const filter = draftFilterSql(includeDrafts);
  const scoped = Array.isArray(scope) ? " AND d.space_id = ANY($2)" : "";
  const params: unknown[] = Array.isArray(scope) ? [limit, scope] : [limit];
  const hidden = handbookFilterSql("d", find, params); // Handbooks 1.18.0 (H6)
  const rows = await q(
    `${DOC_SELECT} WHERE d.deleted_at IS NULL AND d.branch_of IS NULL${filter}${scoped}${hidden} ORDER BY d.updated_at DESC LIMIT $1`,
    params
  );
  return rows.map(mapDoc);
}

/**
 * The most-read documents of the last 30 days within the viewer's scope —
 * the Ask page's first-run suggestions (1.9.3). Published only unless the
 * caller may see drafts; never a branch or a trashed document.
 */
export async function listPopularDocuments(
  scope: SpaceScope,
  includeDrafts: DraftScope = false,
  limit = 6,
  /** Handbooks 1.18.0 (H6): hide handbook-only documents outside these spaces; omit for none hidden. */
  find?: FindScope
): Promise<DocumentWithSpace[]> {
  const filter = draftFilterSql(includeDrafts);
  const scoped = Array.isArray(scope) ? " AND d.space_id = ANY($2)" : "";
  const params: unknown[] = Array.isArray(scope) ? [limit, scope] : [limit];
  const hidden = handbookFilterSql("d", find, params); // Handbooks 1.18.0 (H6)
  const rows = await q(
    `${DOC_SELECT} JOIN (
       SELECT v.document_id, COUNT(*)::int AS views FROM doc_views v
       WHERE v.viewed_at > now() - interval '30 days' GROUP BY v.document_id
     ) pv ON pv.document_id = d.id
     WHERE d.deleted_at IS NULL AND d.branch_of IS NULL${filter}${scoped}${hidden}
     ORDER BY pv.views DESC, d.updated_at DESC LIMIT $1`,
    params
  );
  return rows.map(mapDoc);
}

/**
 * Documents this user opened most recently (deduped, newest view first) —
 * the "pick up where you left off" list on the dashboard. Draft docs are
 * included only when the caller says so (editors see their drafts; a viewer
 * who once opened a doc that later became a draft shouldn't).
 */
export async function listRecentlyViewedBy(
  userId: number,
  scope: SpaceScope,
  includeDrafts: DraftScope = false,
  limit = 6,
  /** Handbooks 1.18.0 (H6): hide handbook-only documents outside these spaces; omit for none hidden. */
  find?: FindScope
): Promise<DocumentWithSpace[]> {
  const filter = draftFilterSql(includeDrafts);
  const scoped = Array.isArray(scope) ? " AND d.space_id = ANY($3)" : "";
  const params: unknown[] = Array.isArray(scope) ? [userId, limit, scope] : [userId, limit];
  const hidden = handbookFilterSql("d", find, params); // Handbooks 1.18.0 (H6)
  const rows = await q(
    `SELECT dd.*, s.name AS space_name, s.slug AS space_slug, s.icon AS space_icon,
            s.color AS space_color, s.visibility AS space_visibility
     FROM (
       SELECT d.*, MAX(v.viewed_at) AS last_viewed_at
       FROM doc_views v
       JOIN documents d ON d.id = v.document_id
       WHERE v.user_id = $1 AND d.deleted_at IS NULL AND d.branch_of IS NULL${filter}${scoped}${hidden}
       GROUP BY d.id
       ORDER BY MAX(v.viewed_at) DESC
       LIMIT $2
     ) dd JOIN spaces s ON s.id = dd.space_id
     ORDER BY dd.last_viewed_at DESC`,
    params
  );
  return rows.map(mapDoc);
}

export async function countDocuments(
  includeDrafts: DraftScope = false,
  scope: SpaceScope
): Promise<number> {
  const filter =
    draftFilterSql(includeDrafts, "") +
    (Array.isArray(scope) ? " AND space_id = ANY($1)" : "");
  return (
    await q<{ n: number }>(
      `SELECT COUNT(*)::int AS n FROM documents WHERE deleted_at IS NULL AND branch_of IS NULL${filter}`,
      Array.isArray(scope) ? [scope] : []
    )
  )[0].n;
}

export async function allTags(
  /** Handbooks 1.18.0 (H6): leave handbook-only documents outside these spaces out of the counts; omit for none hidden. */
  find?: FindScope
): Promise<{ tag: string; count: number }[]> {
  const params: unknown[] = [];
  const hidden = handbookFilterSql("d", find, params); // Handbooks 1.18.0 (H6)
  const rows = await q<{ tags: string }>(
    `SELECT d.tags FROM documents d WHERE d.tags <> '' AND d.deleted_at IS NULL${hidden}`,
    params
  );
  const counts = new Map<string, number>();
  for (const r of rows) {
    for (const t of parseTags(r.tags)) counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count);
}

/** How many tags the editor's suggestions hold at most: the most used. */
export const TAG_SUGGESTIONS_MAX = 500;

/**
 * 1.29.4: the tags in use on documents this person can open, most used first,
 * for the editor's suggestions. Every filter a listing applies applies here
 * (space, drafts, handbook-only, Trash, branches): a tag used only where they
 * cannot look is a thing they must not learn. Spellings that differ only in
 * capitals count as one, under the most used spelling.
 */
export async function suggestedTags(
  scope: SpaceScope,
  drafts: DraftScope,
  find: FindScope | undefined
): Promise<{ tag: string; count: number }[]> {
  const params: unknown[] = [];
  const space = Array.isArray(scope) ? ` AND d.space_id = ANY($${params.push([...scope])}::int[])` : "";
  const hidden = handbookFilterSql("d", find, params);
  const limit = `$${params.push(TAG_SUGGESTIONS_MAX)}`;
  return q<{ tag: string; count: number }>(
    `SELECT (array_agg(t.tag ORDER BY t.n DESC, t.tag))[1] AS tag, SUM(t.n)::int AS count
       FROM (SELECT btrim(x.tag) AS tag, COUNT(DISTINCT d.id) AS n
               FROM documents d CROSS JOIN LATERAL unnest(string_to_array(d.tags, ',')) AS x(tag)
              WHERE d.tags <> '' AND d.deleted_at IS NULL AND d.branch_of IS NULL${draftFilterSql(drafts)}${space}${hidden}
              GROUP BY btrim(x.tag)) t
      WHERE t.tag <> '' AND length(t.tag) <= 100
      GROUP BY lower(t.tag)
      ORDER BY count DESC, lower(t.tag)
      LIMIT ${limit}`,
    params
  );
}

// --- Space categories ---------------------------------------------------------

export interface SpaceCategory {
  id: number;
  space_id: number;
  name: string;
  position: number;
}

export async function listSpaceCategories(spaceId: number): Promise<SpaceCategory[]> {
  return q("SELECT * FROM space_categories WHERE space_id = $1 ORDER BY position, name", [spaceId]);
}

/** Every category across all spaces (editor dropdowns, admin screen). */
export async function listAllSpaceCategories(): Promise<SpaceCategory[]> {
  return q("SELECT * FROM space_categories ORDER BY space_id, position, name");
}

export async function getSpaceCategory(id: number): Promise<SpaceCategory | undefined> {
  return (await q<SpaceCategory>("SELECT * FROM space_categories WHERE id = $1", [id]))[0];
}

export async function createSpaceCategory(spaceId: number, name: string): Promise<SpaceCategory> {
  const max = (
    await q<{ m: number }>(
      "SELECT COALESCE(MAX(position), 0)::int AS m FROM space_categories WHERE space_id = $1",
      [spaceId]
    )
  )[0].m;
  return (
    await q<SpaceCategory>(
      "INSERT INTO space_categories (space_id, name, position) VALUES ($1,$2,$3) RETURNING *",
      [spaceId, name.trim().slice(0, 60), max + 1]
    )
  )[0];
}

export async function updateSpaceCategory(
  id: number,
  patch: { name?: string; position?: number }
): Promise<void> {
  if (patch.name !== undefined) {
    await q("UPDATE space_categories SET name = $1 WHERE id = $2", [
      patch.name.trim().slice(0, 60),
      id,
    ]);
  }
  if (patch.position !== undefined) {
    await q("UPDATE space_categories SET position = $1 WHERE id = $2", [patch.position, id]);
  }
}

/** Delete a category; its documents stay (category_id becomes NULL). */
export async function deleteSpaceCategory(id: number): Promise<boolean> {
  const res = await pool().query("DELETE FROM space_categories WHERE id = $1", [id]);
  return (res.rowCount ?? 0) > 0;
}

/** Per-user page width preference. */
export async function setPageWidth(userId: number, width: string): Promise<void> {
  await q("UPDATE users SET page_width = $1 WHERE id = $2", [width, userId]);
}

/** Per-user appearance / locale preferences; only provided keys change. */
export async function setUserPrefs(
  userId: number,
  prefs: { theme?: string; dark_style?: string; timezone?: string; date_format?: string; ui_scale?: string; single_key_shortcuts?: boolean; read_width?: string; read_size?: string }
): Promise<void> {
  const sets: string[] = [];
  const vals: unknown[] = [];
  for (const key of ["theme", "dark_style", "timezone", "date_format", "ui_scale", "single_key_shortcuts", "read_width", "read_size"] as const) {
    if (prefs[key] !== undefined) {
      vals.push(prefs[key]);
      sets.push(`${key} = $${vals.length}`);
    }
  }
  if (sets.length === 0) return;
  vals.push(userId);
  await q(`UPDATE users SET ${sets.join(", ")} WHERE id = $${vals.length}`, vals);
}

/**
 * The zone this person's browser reports (BrowserZoneSync): what "Browser
 * (automatic)" reads, here and in emails to them. True when it changed, so
 * the page re-renders only then. `tz` is a zone the caller has checked.
 */
export async function setBrowserZone(userId: number, tz: string): Promise<boolean> {
  const rows = await q<{ id: number }>("UPDATE users SET browser_timezone = $1 WHERE id = $2 AND browser_timezone IS DISTINCT FROM $1 RETURNING id", [tz, userId]);
  return rows.length > 0;
}

/**
 * Self-service profile edit (local accounts): display name and email. False,
 * and nothing saved, when a new email is another account's email or username
 * (1.16.0: an email signs in, so it must name one account). A new email is
 * marked self-set; clearing it clears the mark; an unchanged one (case
 * aside) keeps it.
 */
export async function setUserProfile(
  userId: number,
  profile: { name: string; email: string }
): Promise<boolean> {
  const rows = await q(
    `UPDATE users SET name = $1, email = $2,
            email_self_set = CASE WHEN $2 = '' THEN 0 WHEN lower($2) = lower(email) THEN email_self_set ELSE 1 END
      WHERE id = $3
        AND ($2 = '' OR lower($2) = lower(email) OR NOT EXISTS (
              SELECT 1 FROM users o
               WHERE o.id <> $3 AND (lower(o.email) = lower($2) OR lower(o.username) = lower($2))))
      RETURNING id`,
    [profile.name, profile.email, userId]
  );
  return rows.length > 0;
}

/** Avatar as a small data: URL; empty string removes it. */
export async function setUserAvatar(userId: number, avatar: string): Promise<void> {
  await q("UPDATE users SET avatar = $1 WHERE id = $2", [avatar, userId]);
}

/** Per-event notification routing map (kind -> {inapp?, webhook?, email?}). */
export async function setNotifyPrefs(userId: number, prefs: object): Promise<void> {
  await q("UPDATE users SET notify_prefs = $1 WHERE id = $2", [JSON.stringify(prefs), userId]);
}

/** notify_prefs for a set of users in one query (notification fan-out). */
export async function getNotifyPrefsFor(
  ids: number[]
): Promise<Map<number, Record<string, Record<string, boolean>>>> {
  const map = new Map<number, Record<string, Record<string, boolean>>>();
  if (ids.length === 0) return map;
  const rows = await q<{ id: number; notify_prefs: Record<string, Record<string, boolean>> }>(
    "SELECT id, notify_prefs FROM users WHERE id = ANY($1)",
    [ids]
  );
  for (const r of rows) map.set(r.id, r.notify_prefs ?? {});
  return map;
}

export interface DocInput {
  space_id: number;
  title: string;
  type: DocType;
  status: DocStatus;
  content: string;
  summary: string;
  tags: string[];
  author: string;
  /** Optional category within the space; validated against space_id. */
  category_id?: number | null;
  /** A colored top with the title, the summary and the quiet line's facts (1.38.0). Off unless given. */
  cover?: boolean;
  /** Create as a draft branch of this document. */
  branch_of?: number | null;
}

/** A category id valid for the given space, else null. */
async function categoryForSpace(categoryId: number | null | undefined, spaceId: number) {
  if (!categoryId) return null;
  const cat = await getSpaceCategory(categoryId);
  return cat && cat.space_id === spaceId ? cat.id : null;
}

export async function createDocument(input: DocInput): Promise<DocumentWithSpace> {
  const r = await q<{ id: number }>(
    `INSERT INTO documents (space_id, title, slug, type, status, content, summary, tags, author, category_id, branch_of, cover)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
    [
      input.space_id,
      input.title,
      slugify(input.title) || "untitled",
      input.type,
      // Branches are working copies: they must stay drafts until merged.
      input.branch_of ? "draft" : input.status,
      input.content,
      input.summary,
      input.tags.join(","),
      input.author,
      await categoryForSpace(input.category_id, input.space_id),
      input.branch_of ?? null,
      input.cover === true,
    ]
  );
  const id = r[0].id;
  const v = await q<{ id: number }>(
    `INSERT INTO doc_versions (document_id, title, content, author, note, published_by_name)
     VALUES ($1,$2,$3,$4,$5,$4) RETURNING id`,
    [id, input.title, input.content, input.author, input.branch_of ? "Branched" : "Created"]
  );
  // The confirmation marker starts at the first version (ack_revision_at took
  // its default of now() on insert); resetAcknowledgements moves it later.
  await q("UPDATE documents SET ack_version_id = $2 WHERE id = $1", [id, v[0].id]);
  // Fire-and-forget semantic index (dynamic import avoids a module cycle).
  void import("./embeddings").then((m) => m.indexDocument(id)).catch(() => {});
  void import("./backlinks").then((m) => m.syncDocLinks(id)).catch(() => {});
  return (await getDocument(id))!;
}

/** Who took a confirmation decision: the signed-in user, or a system actor (id null) with a display name. */
export interface AckActor {
  id: number | null;
  name: string;
}

/**
 * documents.ack_edit_default (A5, 1.10.1): what a policy does when its text
 * changes. The same three values as the workspace setting
 * (lib/compliance-settings EditDefault; a type-only import, so this module
 * never loads that server-only one).
 */
export type AckEditDefault = EditDefault;
export const ACK_EDIT_DEFAULTS: readonly AckEditDefault[] = ["ask", "material", "reset"];
export function isAckEditDefault(v: unknown): v is AckEditDefault {
  return typeof v === "string" && (ACK_EDIT_DEFAULTS as readonly string[]).includes(v);
}
/**
 * The column as a row carries it (a documents row, a DocumentWithSpace,
 * which selects d.*), with the column default for anything unreadable. The
 * Document type does not declare the field (lib/types is not this
 * release's to change); the handoff asks for it.
 */
export function editDefaultOf(row: object | null | undefined): AckEditDefault {
  const v = (row as { ack_edit_default?: unknown } | null | undefined)?.ack_edit_default;
  return isAckEditDefault(v) ? v : "ask";
}

/**
 * How a caller that cannot ask resolves 'auto' (A5, rule 4): the document's
 * edit default decides. 'material' keeps a change the heuristic calls
 * editorial with high confidence (only keep/high is safe to act on
 * unasked), and the row then names source 'default', because the setting
 * decided, not the caller; 'ask' and 'reset', and every other change under
 * 'material', reset with the caller's source. One helper, so updateDocument
 * (edit, merge, restore, the API, MCP, imports), approveChangeRequest and
 * the scheduled publish take the same decision for the same text.
 */
export function resolveAutoAckPolicy(
  row: object | null | undefined,
  suggestion: { policy: "keep" | "reset"; confidence: "high" | "low" }
): { resolved: "keep" | "reset"; decidedBySetting: boolean } {
  const keep =
    editDefaultOf(row) === "material" && suggestion.policy === "keep" && suggestion.confidence === "high";
  return { resolved: keep ? "keep" : "reset", decidedBySetting: keep };
}

/**
 * A save's outcome together with the ledger row it wrote (null when no
 * decision was taken). The audit echo (auditAckDecision) reads that row by
 * id, never "the newest row for the document", so two concurrent saves of
 * one document cannot echo each other's decision.
 */
export type AckOutcomeWithDecision = AckOutcomeInfo & { decision_id: number | null };

/** The shortest change note a person may give when the text of a confirmed document changes. */
export const ACK_REASON_MIN = 10;

/**
 * Thrown by updateDocument before any write when an explicit 'keep' or
 * 'reset' arrives without a usable reason for a substantive change to a
 * confirmed, published document. Routes answer 400 with the message as is.
 */
export class AckReasonRequiredError extends Error {
  readonly code = "ack_reason_required";
  constructor() {
    super(
      "A change note of at least 10 characters is required when the text of a confirmed document changes."
    );
    this.name = "AckReasonRequiredError";
  }
}

export type UpdateDocumentInput = Partial<DocInput> & {
  versionNote?: string;
  restoredFrom?: number;
  /**
   * What to do with existing confirmations when the text of a confirmed,
   * published document changes (A2). 'keep' and 'reset' are a person's
   * decision and need ackReason (10+ characters; the keep side is excused
   * when ackKeepReasonRequired is false). 'auto', the default when a caller
   * says nothing, resolves from the document's edit default (A5, 1.10.1):
   * 'ask' and 'reset' reset (a caller that could ask would have asked, and
   * system actors cannot); 'material' keeps only when the change-size
   * heuristic says keep with high confidence, and the row then records
   * source 'default' because the document's setting took the decision. For
   * 'auto' the reason is ackReason, else the versionNote, else "Content
   * changed", with no length rule, so merge, restore, bulk, MCP, v1 and the
   * importers (which pass no policy until A6, 1.11.0) keep working exactly
   * as before and simply record what they did.
   */
  ackPolicy?: AckPolicy;
  /** Who decided; the version's author when absent. */
  ackActor?: AckActor;
  ackReason?: string;
  /** Where the save came from (the C1 vocabulary); 'default' when absent. */
  ackSource?: AckSource;
  /**
   * The workspace setting "Require a reason for editorial fixes too" (E4,
   * ack_defaults.keep_reason_required; the route reads it). True when
   * absent. Only the keep side is excused: a reset always needs its note.
   */
  ackKeepReasonRequired?: boolean;
  /**
   * The sending request's origin (requestOrigin(req)), carried on the
   * outbox row a reset queues so the notice's links are absolute on a
   * workspace without custom_domain; empty when no request exists (an
   * import).
   */
  ackOrigin?: string;
  /**
   * 1.29.4: this save continues the same person's editing run (Ctrl S again,
   * or Save soon after it), so it may go into their last version instead of
   * adding one: see lastOfRun.
   */
  continueEdit?: boolean;
};

/** How long after a version the same person's next save may still go into it. */
export const EDIT_RUN_MINUTES = 10;

/** The version note of a save from the editor that came without one. */
const EDITOR_NOTE = "Edited via editor";

/**
 * 1.29.4, "Ctrl S saves and stays". Saving often must not bury the version
 * history, and the history must not lose text that mattered. So a save that
 * continues an editing run goes into the last version, instead of adding one,
 * only when that version
 *   - is the newest, by the same person, and under ten minutes old;
 *   - is an ordinary edit (not a restore, not an approved change);
 *   - is cited by nothing: no confirmation, no confirmation decision, no
 *     marker of a required confirmation, no restore made from it, and it
 *     isn't the version that says a file was replaced (undoing that takes
 *     the version away again);
 *   - has been opened by nobody else since it was saved.
 * Otherwise a version is written as always. A note the person wrote is never
 * replaced by another: a second note starts a version of its own.
 *
 * `continued` is the first line alone, their own fresh version: the space's
 * followers have been told about this run already.
 */
async function lastOfRun(
  client: import("pg").PoolClient,
  docId: number,
  actorId: number,
  note: string
): Promise<{ continued: boolean; fold: { id: number; note: string } | null }> {
  const row = (
    await client.query<{ id: number; note: string; cited: boolean }>(
      `SELECT v.id, v.note,
              (v.restored_from IS NOT NULL OR v.approved_by IS NOT NULL OR v.change_request_id IS NOT NULL
               OR EXISTS (SELECT 1 FROM documents d WHERE d.id = v.document_id AND d.ack_required = 1 AND d.ack_version_id = v.id)
               OR EXISTS (SELECT 1 FROM acknowledgements a WHERE a.version_id = v.id)
               OR EXISTS (SELECT 1 FROM ack_decisions x WHERE x.version_id = v.id)
               OR EXISTS (SELECT 1 FROM attachment_versions f WHERE f.version_id = v.id)
               OR EXISTS (SELECT 1 FROM doc_versions r WHERE r.document_id = v.document_id AND r.restored_from = v.id)
               OR EXISTS (SELECT 1 FROM doc_views w WHERE w.document_id = v.document_id
                            AND w.viewed_at >= v.created_at AND w.user_id IS DISTINCT FROM $2::int)) AS cited
         FROM doc_versions v
        WHERE v.id = (SELECT MAX(id) FROM doc_versions WHERE document_id = $1)
          AND v.published_by = $2
          AND v.created_at > now() - make_interval(mins => $3::int)`,
      [docId, actorId, EDIT_RUN_MINUTES]
    )
  ).rows[0];
  if (!row) return { continued: false, fold: null };
  const plain = (n: string) => !n || n === "Edited" || n === EDITOR_NOTE;
  if (row.cited || (!plain(note) && !plain(row.note) && note !== row.note)) return { continued: true, fold: null };
  return { continued: true, fold: { id: row.id, note: plain(note) ? row.note : note } };
}

/**
 * Update a document. The five rules for confirmations (A2, 1.10.0), in order,
 * on the normalised next row (author excluded from the comparison, because
 * PUT always passes the current user as author):
 *
 *   1. Nothing changed: return the existing row with ack_outcome.changed
 *      false. No UPDATE, no updated_at bump, no version, no reset.
 *   2. Substantive = the next text or title differs from the version
 *      everyone was last asked to confirm (documents.ack_version_id), not
 *      merely from the previous save, and the save either writes a version
 *      (text/title changed) or publishes the document. So a draft edited
 *      over several saves and then published counts at the publish
 *      transition, while a tag-only save after a kept edit does not.
 *   3. Substantive while the requirement is off: the marker advances to the
 *      new version silently (no ledger row, no notice), so "off, edit, on"
 *      can never show 100% for unread text. While the requirement is on but
 *      the document is a draft, the marker stays: the decision is taken at
 *      publish, against the text people actually confirmed.
 *   4. Substantive, required and published: 'reset' calls
 *      resetAcknowledgements, 'keep' calls keepAcknowledgements, both with
 *      the reason; 'auto' follows documents.ack_edit_default (see
 *      UpdateDocumentInput.ackPolicy).
 *   5. Metadata-only: UPDATE as before; the ack columns are untouched
 *      whatever the policy.
 *
 * Everything from the UPDATE to the decision row runs in one transaction, so
 * a failure leaves no half-applied save. A reset also queues the 'updated'
 * notice in that transaction (resetAcknowledgements, 1.10.1); nothing here
 * sends mail.
 */
export async function updateDocument(
  id: number,
  input: UpdateDocumentInput
): Promise<(DocumentWithSpace & { ack_outcome?: AckOutcomeWithDecision; continued?: boolean }) | undefined> {
  const existing = await getDocument(id);
  if (!existing) return undefined;

  const next = {
    title: input.title ?? existing.title,
    type: input.type ?? existing.type,
    // A draft branch can never be published directly — it publishes by merging.
    status: existing.branch_of ? "draft" : (input.status ?? existing.status),
    content: input.content ?? existing.content,
    summary: input.summary ?? existing.summary,
    tags: input.tags ? input.tags.join(",") : existing.tags.join(","),
    author: input.author ?? existing.author,
    space_id: input.space_id ?? existing.space_id,
    category_id: input.category_id !== undefined ? input.category_id : existing.category_id,
    cover: input.cover ?? existing.cover === true,
  };
  // A category must belong to the doc's (possibly new) space; a cross-space
  // move with a stale category quietly falls back to General.
  const categoryId = await categoryForSpace(next.category_id, next.space_id);

  const policy: AckPolicy = input.ackPolicy ?? "auto";
  const source: AckSource = input.ackSource ?? "default";
  const outcomeOf = (o: Partial<AckOutcomeWithDecision>): AckOutcomeWithDecision => ({
    changed: false,
    substantive: false,
    reset: false,
    confirmations_reset: 0,
    policy,
    source,
    decision_id: null,
    ...o,
  });

  // Rule 1: a save that changes nothing is not a save.
  const versionWorthy = next.content !== existing.content || next.title !== existing.title;
  const metadataChanged =
    next.type !== existing.type ||
    next.status !== existing.status ||
    next.summary !== existing.summary ||
    next.tags !== existing.tags.join(",") ||
    next.space_id !== existing.space_id ||
    next.cover !== (existing.cover === true) ||
    (categoryId ?? null) !== (existing.category_id ?? null);
  if (!versionWorthy && !metadataChanged) {
    return { ...existing, ack_outcome: outcomeOf({}) };
  }

  // Rule 2: compare with the text people were last asked to confirm.
  const baseline = existing.ack_version_id
    ? (
        await q<{ title: string; content: string }>(
          "SELECT title, content FROM doc_versions WHERE id = $1 AND document_id = $2",
          [existing.ack_version_id, id]
        )
      )[0]
    : undefined;
  const base = baseline ?? { title: existing.title, content: existing.content };
  const driftsFromBaseline = next.content !== base.content || next.title !== base.title;
  const publishing = existing.status !== "published" && next.status === "published";
  const substantive = driftsFromBaseline && (versionWorthy || publishing);
  const decides = substantive && existing.ack_required === 1 && next.status === "published";
  const silentAdvance = substantive && existing.ack_required !== 1;

  // The reason is checked before any write, so a refused save leaves the
  // document exactly as it was. A keep without a usable note is allowed
  // only when the workspace excuses editorial fixes (keep_reason_required
  // off); the reset side is never excused.
  let reason = (input.ackReason ?? "").trim();
  if (decides) {
    if (policy === "auto") {
      reason = reason || (input.versionNote ?? "").trim() || "Content changed";
    } else if (reason.length < ACK_REASON_MIN && (policy === "reset" || input.ackKeepReasonRequired !== false)) {
      throw new AckReasonRequiredError();
    }
  }

  await ready();
  const client = await pool().connect();
  let ack = outcomeOf({ changed: true, substantive });
  let continued = false;
  try {
    await client.query("BEGIN");

    // Nested pages can't span spaces: moving a doc detaches it from its parent
    // and promotes its children to top level (in their own space).
    // Under the space's tree lock (lib/doc-tree): nobody nests a page under
    // this one while it leaves.
    if (next.space_id !== existing.space_id) {
      await client.query(LOCK_TREE_SQL, [existing.space_id]);
      await client.query("UPDATE documents SET parent_id = NULL, position = 0 WHERE id = $1 OR parent_id = $1", [id]);
    }

    // A real content edit refreshes the review clock — the doc was just
    // touched, so its next review is a full interval away again.
    if (next.content !== existing.content) {
      await client.query(
        `UPDATE documents
         SET review_due_at = now() + make_interval(days => review_interval_days),
             review_reminded_at = NULL
         WHERE id = $1 AND review_interval_days IS NOT NULL`,
        [id]
      );
    }

    await client.query(
      `UPDATE documents SET title=$1, slug=$2, type=$3, status=$4, content=$5, summary=$6,
         tags=$7, author=$8, space_id=$9, category_id=$10, cover=$11, updated_at=now() WHERE id=$12`,
      [
        next.title,
        slugify(next.title) || "untitled",
        next.type,
        next.status,
        next.content,
        next.summary,
        next.tags,
        next.author,
        next.space_id,
        categoryId,
        next.cover,
        id,
      ]
    );

    // A policy resumed from a pause (G2): a pause does not stop the clock,
    // so the open rows whose deadline ran out while it was unpublished are
    // re-armed from the cascade (E1, rearmAfterResume) before the sweeps
    // see the policy again.
    if (publishing && existing.ack_required === 1) {
      await rearmAfterResume(client, id);
    }

    // The version the decision is about: the row written now, or (publish
    // transition without a text change) the newest row already there.
    let versionId: number | null = null;
    // 1.29.4: the UPDATE above holds the documents row, so the newest version
    // cannot change between this look and the write.
    const run =
      input.continueEdit && input.ackActor?.id != null
        ? await lastOfRun(client, id, input.ackActor.id, (input.versionNote ?? "").trim())
        : { continued: false, fold: null };
    continued = run.continued;
    if (versionWorthy && run.fold && !decides) {
      versionId = run.fold.id;
      await client.query(
        "UPDATE doc_versions SET title = $2, content = $3, author = $4, note = $5, published_by_name = $6, created_at = now() WHERE id = $1",
        [versionId, next.title, next.content, next.author, run.fold.note, input.ackActor?.name || next.author]
      );
    } else if (versionWorthy) {
      // Provenance (C6): the signed-in person when the route passed one,
      // otherwise the author byline (an import, the API with no actor).
      const v = await client.query<{ id: number }>(
        `INSERT INTO doc_versions (document_id, title, content, author, note, restored_from, published_by, published_by_name)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [
          id,
          next.title,
          next.content,
          next.author,
          input.versionNote || "Edited",
          input.restoredFrom ?? null,
          input.ackActor?.id ?? null,
          input.ackActor?.name || next.author,
        ]
      );
      versionId = v.rows[0].id;
    } else if (substantive) {
      const v = await client.query<{ id: number | null }>(
        "SELECT MAX(id) AS id FROM doc_versions WHERE document_id = $1",
        [id]
      );
      versionId = v.rows[0]?.id ?? null;
    }

    if (decides && versionId !== null) {
      // Rule 4: a decision, recorded either way (C1).
      const actor: AckActor = input.ackActor ?? { id: null, name: next.author };
      const summary = changeSummary(base.content, next.content, { oldTitle: base.title, newTitle: next.title });
      const suggestion = suggestReconfirm(summary);
      // 'auto' resolves from the document's edit default (A5), through the
      // helper every caller that cannot ask shares (resolveAutoAckPolicy).
      const { resolved, decidedBySetting } =
        policy === "auto"
          ? resolveAutoAckPolicy(existing, suggestion)
          : { resolved: policy, decidedBySetting: false };
      const decision = {
        versionId,
        actor,
        source: decidedBySetting ? ("default" as const) : source,
        reason,
        summary,
        suggested: suggestion.policy,
        overrodeSuggestion: policy !== "auto" && policy !== suggestion.policy,
        submittedPolicy: policy === "auto" ? ("" as const) : policy,
        origin: input.ackOrigin,
      };
      if (resolved === "keep") {
        const k = await keepAcknowledgements(client, id, decision);
        ack = outcomeOf({
          changed: true,
          substantive: true,
          decision_id: k.decision_id,
          ...(decidedBySetting ? { source: "default" as const } : {}),
        });
      } else {
        const r = await resetAcknowledgements(client, id, decision);
        ack = outcomeOf({
          changed: true,
          substantive: true,
          reset: true,
          confirmations_reset: r.confirmations_reset,
          decision_id: r.decision_id,
        });
      }
    } else if (silentAdvance && versionId !== null) {
      // Rule 3: nobody is being asked, so the marker simply follows the text.
      await resetAcknowledgements(client, id, {
        versionId,
        actor: input.ackActor ?? { id: null, name: next.author },
        source,
        reason: "",
        silent: true,
      });
    }

    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }

  if (versionWorthy) {
    // Fire-and-forget semantic re-index (dynamic import avoids a module cycle).
    void import("./embeddings").then((m) => m.indexDocument(id)).catch(() => {});
    void import("./backlinks").then((m) => m.syncDocLinks(id)).catch(() => {});
  }
  const doc = await getDocument(id);
  return doc ? { ...doc, ack_outcome: ack, ...(continued ? { continued } : {}) } : undefined;
}

/**
 * Held (to the end of the transaction) by every change to where a space's
 * pages are: two people nesting pages at once could otherwise make a circle,
 * pass the depth limit together, or leave a sub-page in another space.
 */
export const LOCK_TREE_SQL = "SELECT pg_advisory_xact_lock(hashtext('space-pages'), $1)";

/** Soft-delete: move a document to the Trash (recoverable). `by` is who did, for the Trash to say. */
export async function deleteDocument(id: number, by?: { id: number; name: string }): Promise<boolean> {
  await ready();
  await adoptBranchFiles([id]);
  const res = await pool().query(
    "UPDATE documents SET deleted_at = now(), deleted_by = $2, deleted_by_name = $3 WHERE id = $1 AND deleted_at IS NULL",
    [id, by?.id ?? null, by?.name ?? ""]
  );
  return (res.rowCount ?? 0) > 0;
}

export interface TrashedDocRow {
  id: number;
  title: string;
  type: string;
  status: string;
  deleted_at: string | null;
  /** Who moved it to the Trash; "" when nobody noted it (before 1.29.5). */
  deleted_by: string;
  space_id: number;
  space_name: string;
  space_icon: string;
  space_slug: string;
  /** Confirmations on record for this document (G3, 1.12.0): a row with any is never auto-purged. */
  ack_count: number;
  /** When the policy was retired (G3), null for a document that never was. */
  ack_retired_at: string | null;
}

export interface TrashQuery {
  /** The spaces this person can see: a trashed title is as private as a live one. */
  scope: SpaceScope;
  /** Where they may read drafts: a trashed draft is listed only there. */
  drafts: DraftScope;
  q?: string;
}

function trashWhere(opts: TrashQuery): { from: string; params: unknown[] } {
  const needle = (opts.q ?? "").trim();
  const params: unknown[] = [];
  let where = `d.deleted_at IS NOT NULL${draftFilterSql(opts.drafts)}`;
  if (Array.isArray(opts.scope)) {
    params.push(opts.scope);
    where += ` AND d.space_id = ANY($${params.length}::int[])`;
  }
  if (needle) {
    params.push(`%${needle}%`);
    where += ` AND (d.title ILIKE $${params.length} OR s.name ILIKE $${params.length})`;
  }
  return { from: `FROM documents d JOIN spaces s ON s.id = d.space_id LEFT JOIN users du ON du.id = d.deleted_by WHERE ${where}`, params };
}

/**
 * The Trash as one person may see it, a page at a time and without document
 * bodies, most recently deleted first. `q` matches the title or the space
 * name, case-insensitively. Each row carries its confirmation count and its
 * retirement stamp (G3, 1.12.0) so the page can say which rows the retention
 * sweep leaves alone.
 */
export async function listTrashedDocuments(opts: TrashQuery & { limit?: number; offset?: number }): Promise<{
  rows: TrashedDocRow[];
  total: number;
}> {
  const limit = Math.min(200, Math.max(1, opts.limit ?? 50));
  const offset = Math.max(0, opts.offset ?? 0);
  const { from, params } = trashWhere(opts);
  const [{ n: total }] = await q<{ n: number }>(`SELECT COUNT(*)::int AS n ${from}`, params);
  const rows = await q<TrashedDocRow>(
    `SELECT d.id, d.title, d.type, d.status, d.deleted_at, COALESCE(NULLIF(du.name, ''), du.username, d.deleted_by_name) AS deleted_by,
            s.id AS space_id, s.name AS space_name, s.icon AS space_icon, s.slug AS space_slug,
            (SELECT COUNT(*)::int FROM acknowledgements a WHERE a.document_id = d.id) AS ack_count,
            d.ack_retired_at
     ${from} ORDER BY d.deleted_at DESC, d.id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, offset]
  );
  return { rows, total };
}

/** What the filter matches, for "Select all": ids and what a confirmation should say, newest first. */
export async function listTrashedIds(opts: TrashQuery, limit: number): Promise<{ id: number; space_id: number; ack_count: number }[]> {
  const { from, params } = trashWhere(opts);
  return q(
    `SELECT d.id, d.space_id, (SELECT COUNT(*)::int FROM acknowledgements a WHERE a.document_id = d.id) AS ack_count
     ${from} ORDER BY d.deleted_at DESC, d.id DESC LIMIT $${params.length + 1}`,
    [...params, limit]
  );
}

/** One document in the Trash, whole: its preview, and what the audit log says of it. Undefined for a live one. */
export async function getTrashedDocument(id: number): Promise<(DocumentWithSpace & { trashed_by: string; ack_count: number }) | undefined> {
  if (!rowId(id)) return undefined;
  const row = (
    await q(
      `SELECT d.*, s.name AS space_name, s.slug AS space_slug, s.icon AS space_icon, s.color AS space_color, s.visibility AS space_visibility,
              COALESCE(NULLIF(du.name, ''), du.username, d.deleted_by_name) AS trashed_by,
              (SELECT COUNT(*)::int FROM acknowledgements a WHERE a.document_id = d.id) AS ack_count
         FROM documents d JOIN spaces s ON s.id = d.space_id LEFT JOIN users du ON du.id = d.deleted_by
        WHERE d.id = $1 AND d.deleted_at IS NOT NULL`,
      [id]
    )
  )[0];
  return row ? { ...mapDoc(row), trashed_by: row.trashed_by, ack_count: row.ack_count } : undefined;
}

/** The space a trashed doc belongs to (for edit-rights checks on restore). */
export async function getTrashedDocumentSpaceId(id: number): Promise<number | undefined> {
  await ready();
  const rows = await q<{ space_id: number }>(
    "SELECT space_id FROM documents WHERE id = $1 AND deleted_at IS NOT NULL",
    [id]
  );
  return rows[0]?.space_id;
}

/** Restore a trashed document back to its space. */
export async function restoreDocument(id: number): Promise<boolean> {
  await ready();
  const res = await pool().query(
    "UPDATE documents SET deleted_at = NULL, deleted_by = NULL, deleted_by_name = '' WHERE id = $1 AND deleted_at IS NOT NULL",
    [id]
  );
  return (res.rowCount ?? 0) > 0;
}

/**
 * Before a document's versions go (purge), copy every version a confirmation
 * or a marker cites into attested_texts so the words behind each
 * content_sha256 stay verifiable (C5). Insert-only with ON CONFLICT DO
 * NOTHING, so running it twice is free. Also fills the document_title
 * snapshot on any confirmation that still lacks one (rows written by 1.9.x
 * after a rollback), since the join target is about to disappear. Runs inside
 * the caller's transaction, before the DELETE. The cited set is every version
 * a confirmation, the marker or a decision row (ack_decisions, C1) names.
 */
async function archiveAttestedTexts(client: import("pg").PoolClient, docIds: number[]): Promise<number> {
  if (docIds.length === 0) return 0;
  await client.query(
    `UPDATE acknowledgements a SET document_title = d.title
     FROM documents d WHERE d.id = a.document_id AND a.document_id = ANY($1) AND a.document_title = ''`,
    [docIds]
  );
  const res = await client.query(
    `INSERT INTO attested_texts
       (version_id, document_id, document_title, title, content, content_sha256, author, version_created_at)
     SELECT v.id, v.document_id, d.title, v.title, v.content,
            encode(sha256(convert_to(v.content, 'UTF8')), 'hex'), v.author, v.created_at
     FROM doc_versions v
     JOIN documents d ON d.id = v.document_id
     WHERE v.document_id = ANY($1)
       AND (d.ack_version_id = v.id
            OR EXISTS (SELECT 1 FROM acknowledgements a WHERE a.version_id = v.id)
            OR EXISTS (SELECT 1 FROM ack_decisions x WHERE x.version_id = v.id))
     ON CONFLICT (version_id) DO NOTHING`,
    [docIds]
  );
  return res.rowCount ?? 0;
}

/**
 * A picture added while editing a draft branch belongs to the branch, and the
 * merge puts its address in the source's text: the file goes with the text.
 * Until 1.29.5 it stayed behind, so it stopped loading when the branch went
 * to the Trash and would go for good with it. Only files the source shows.
 */
async function adoptBranchFiles(branchIds: number[], client?: import("pg").PoolClient): Promise<number> {
  if (branchIds.length === 0) return 0;
  await ready();
  const r = await (client ?? pool()).query(
    `UPDATE attachments a SET document_id = src.id
       FROM documents b JOIN documents src ON src.id = b.branch_of
      WHERE a.document_id = b.id AND b.id = ANY($1::int[]) AND src.id <> ALL($1::int[])
        AND src.content ~ ('/api/attachments/' || a.id || '([^0-9]|$)')`,
    [branchIds]
  );
  return r.rowCount ?? 0;
}

/**
 * Delete these trashed documents for good, inside the caller's transaction:
 * the words behind every confirmation are archived first, their files (and
 * those of their draft branches, and the ones a replacement kept) are written
 * down for lib/purged-files to delete once this has happened, and their
 * sub-pages go to the top level, not placed there.
 */
async function purgeTrashedTx(client: import("pg").PoolClient, ids: number[]): Promise<number> {
  await adoptBranchFiles(ids, client);
  await archiveAttestedTexts(client, ids);
  await client.query(
    `WITH gone AS (
       SELECT a.id, a.stored_name FROM attachments a JOIN documents d ON d.id = a.document_id
        WHERE d.id = ANY($1::int[]) OR d.branch_of = ANY($1::int[])
     )
     INSERT INTO purged_files (stored_name)
     SELECT stored_name FROM gone
     UNION
     SELECT v.stored_name FROM attachment_versions v JOIN gone ON gone.id = v.attachment_id
     ON CONFLICT (stored_name) DO NOTHING`,
    [ids]
  );
  await client.query("UPDATE documents SET parent_id = NULL, position = 0 WHERE parent_id = ANY($1::int[])", [ids]);
  return (await client.query("DELETE FROM documents WHERE id = ANY($1::int[])", [ids])).rowCount ?? 0;
}

/** Take the purged documents' files out of the store. Never the purge's problem: what fails is tried again (runDbMaintenance). */
export async function dropPurgedFiles(ms?: number): Promise<void> {
  try {
    await (await import("./purged-files")).sweepPurgedFiles(ms);
  } catch (e) {
    console.error("[trash] files of purged documents:", e instanceof Error ? e.message : String(e));
  }
}

/**
 * Permanently delete a trashed document (irreversible). Only affects Trash.
 * The caller audits it (lib/trash). `files: false` leaves its files to a
 * dropPurgedFiles() after the last of several.
 */
export async function purgeDocument(id: number, opts: { files?: boolean } = {}): Promise<boolean> {
  await ready();
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    // Only a document in the Trash can be purged, and the check comes before
    // the archive: a live document's versions are never copied into
    // attested_texts (the route passes any id through).
    const trashed = await client.query(
      "SELECT 1 FROM documents WHERE id = $1 AND deleted_at IS NOT NULL FOR UPDATE",
      [id]
    );
    if (trashed.rowCount === 0) {
      await client.query("ROLLBACK");
      return false;
    }
    const n = await purgeTrashedTx(client, [id]);
    await client.query("COMMIT");
    if (n === 0) return false;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
  if (opts.files !== false) await dropPurgedFiles();
  return true;
}

/**
 * Permanently delete trashed documents older than `retentionDays`. A value of
 * 0 (or less) disables auto-purge (Trash is kept forever). Returns the count
 * removed; each one is in the audit log, as the system's (1.29.5). The
 * attested text behind every confirmation is archived first, in the same
 * transaction.
 *
 * A document with confirmations on record is never auto-purged (G3,
 * 1.12.0): the NOT EXISTS leaves it in the Trash, where the page says so,
 * until someone chooses "Delete permanently" (purgeDocument, which archives the
 * cited versions first). The sweep is for ordinary documents; evidence
 * waits for a deliberate decision.
 */
export async function purgeExpiredTrash(retentionDays: number): Promise<number> {
  if (!Number.isFinite(retentionDays) || retentionDays <= 0) return 0;
  await ready();
  const client = await pool().connect();
  let due: { id: number; title: string; space: string; deleted_at: string; trashed_by: string }[] = [];
  try {
    await client.query("BEGIN");
    due = (
      await client.query(
        `SELECT documents.id, documents.title, s.name AS space, documents.deleted_at, documents.deleted_by_name AS trashed_by
           FROM documents JOIN spaces s ON s.id = documents.space_id
          WHERE documents.deleted_at IS NOT NULL AND documents.deleted_at < now() - ($1 * interval '1 day')
            AND NOT EXISTS (SELECT 1 FROM acknowledgements a WHERE a.document_id = documents.id)
          FOR UPDATE OF documents SKIP LOCKED`,
        [retentionDays]
      )
    ).rows;
    if (due.length === 0) {
      await client.query("COMMIT");
      return 0;
    }
    await purgeTrashedTx(client, due.map((r) => r.id));
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
  const { audit } = await import("./audit");
  for (const d of due) {
    await audit({
      actor: null,
      action: "document.purge",
      targetType: "document",
      targetId: d.id,
      targetLabel: d.title,
      details: { automatic: true, retention_days: retentionDays, space: d.space, trashed_at: d.deleted_at, ...(d.trashed_by ? { trashed_by: d.trashed_by } : {}) },
    });
  }
  await dropPurgedFiles();
  return due.length;
}

/**
 * Hourly housekeeping (driven from instrumentation.ts): drop rows that can
 * never be read again so hot tables don't grow without bound. Expired sessions
 * are dead weight after the idle timeout; expired OAuth codes were only ever
 * valid for minutes. OAuth *tokens* are intentionally untouched — their
 * refresh halves outlive access_expires_at.
 */
export async function runDbMaintenance(): Promise<{ sessions: number; oauthCodes: number }> {
  await ready();
  const sessions = await pool().query("DELETE FROM sessions WHERE expires_at < now()");
  const codes = await pool().query("DELETE FROM oauth_codes WHERE expires_at < now()");
  // 1.20.27 (security review H4, M1): connector grants past their absolute
  // lifetime, client registrations nobody used within a day, and personal
  // tokens 30 days past their expiry (kept that long so their owner sees
  // "Expired" rather than a token that silently vanished).
  await pool().query(`DELETE FROM oauth_tokens WHERE grant_started_at < now() - make_interval(days => ${OAUTH_GRANT_MAX_DAYS})`);
  await pool().query(
    `DELETE FROM oauth_clients c
      WHERE c.created_at < now() - make_interval(hours => ${OAUTH_CLIENT_UNUSED_HOURS})
        AND NOT EXISTS (SELECT 1 FROM oauth_tokens t WHERE t.client_id = c.client_id)
        AND NOT EXISTS (SELECT 1 FROM oauth_codes o WHERE o.client_id = c.client_id)`
  );
  await pool().query("DELETE FROM api_tokens WHERE expires_at IS NOT NULL AND expires_at < now() - interval '30 days'");
  // Read notifications older than 90 days are noise nobody revisits.
  await pool().query(
    "DELETE FROM notifications WHERE read_at IS NOT NULL AND created_at < now() - interval '90 days'"
  );
  // Editing-presence heartbeats go stale within seconds of a closed tab.
  await pool().query(
    "DELETE FROM doc_editing_presence WHERE last_seen < now() - interval '10 minutes'"
  );
  // Link clicks (1.17.0) feed 30-day counts; nothing reads past 90 days.
  await pool().query("DELETE FROM link_clicks WHERE clicked_at < now() - interval '90 days'");
  // 1.20.32 (lib/mail-outbox): outbox rows that are done (sent, discarded,
  // failed, uncertain) are kept 30 days for the admin's list, then dropped;
  // the sending budget only ever looks back a day.
  try {
    const { pruneOutbox } = await import("./mail-outbox");
    await pruneOutbox();
  } catch (e) {
    console.error("[maintenance] outbox prune failed:", e instanceof Error ? e.message : String(e));
  }
  // 1.31.0: errors, starts and reports of Diagnostics past their time.
  await (await import("./diag/journal")).sweepDiagnostics().catch((e) => console.error("[maintenance] diagnostics:", e instanceof Error ? e.message : String(e)));
  // 1.29.1: files the Claude connector was waiting for, a week past their time.
  await (await import("./file-requests")).sweepFileRequests().catch((e) => console.error("[maintenance] file requests:", e instanceof Error ? e.message : String(e)));
  // 1.29.5: files of documents deleted for good that the file store hadn't let go of yet.
  await dropPurgedFiles(30_000);
  // The notice outbox is a queue, not a record (ack_notices is the record):
  // closed rows are kept a month for support and then dropped. A row that
  // gave up (three failed attempts, or an instance that died on the last
  // one) is closed with its error like a delivered one, so it is swept too;
  // the audit row ack.notice_failed is what lasts.
  await pool().query(
    "DELETE FROM ack_outbox WHERE done_at IS NOT NULL AND done_at < now() - interval '30 days'"
  );
  // The deadline notice's per-policy claim (H3, 1.14.0: one settings row
  // 'ack_deadline_hook_{docId}' per policy a subscribed hook heard about)
  // outlives a purged policy: a key whose suffix names no document goes.
  // Up to 18 digits, so the cast never overflows; nothing else is touched.
  await pool().query(
    `DELETE FROM settings
     WHERE key ~ '^ack_deadline_hook_[0-9]{1,18}$'
       AND NOT EXISTS (
         SELECT 1 FROM documents d
         WHERE d.id = substring(key from '^ack_deadline_hook_([0-9]{1,18})$')::bigint)`
  );
  return { sessions: sessions.rowCount ?? 0, oauthCodes: codes.rowCount ?? 0 };
}

/** Distinct authors of live documents (analytics filter options). */
/** Who wrote the documents this person can open: a name met only where they cannot look is not theirs to see (1.29.13). */
export async function listAuthors(scope: SpaceScope, drafts: DraftScope): Promise<string[]> {
  const params: unknown[] = [];
  const space = Array.isArray(scope) ? ` AND d.space_id = ANY($${params.push([...scope])}::int[])` : "";
  return (
    await q<{ author: string }>(
      `SELECT DISTINCT d.author FROM documents d
       WHERE d.deleted_at IS NULL AND d.branch_of IS NULL AND d.author <> ''${draftFilterSql(drafts)}${space} ORDER BY d.author`,
      params
    )
  ).map((r) => r.author);
}

export async function listVersions(documentId: number): Promise<DocVersion[]> {
  return q(
    "SELECT * FROM doc_versions WHERE document_id = $1 ORDER BY created_at DESC, id DESC",
    [documentId]
  );
}

export async function getVersion(
  documentId: number,
  versionId: number
): Promise<DocVersion | undefined> {
  return (
    await q<DocVersion>("SELECT * FROM doc_versions WHERE id = $1 AND document_id = $2", [
      versionId,
      documentId,
    ])
  )[0];
}

/** Live draft branches of a document, newest first. */
export async function listBranches(documentId: number): Promise<DocumentWithSpace[]> {
  const rows = await q(
    `${DOC_SELECT} WHERE d.branch_of = $1 AND d.deleted_at IS NULL ORDER BY d.updated_at DESC`,
    [documentId]
  );
  return rows.map(mapDoc);
}

// --- Search (native Postgres full-text search) -------------------------------

// websearch_to_tsquery safely parses arbitrary user input but ANDs the terms,
// which is too strict for a small knowledge base (one absent word => no hits).
// Rewriting the '&' operators to '|' gives lenient, ts_rank-ordered recall while
// keeping the safe parsing. Empty input yields an empty tsquery (matches none).
const OR_TSQUERY = `replace(websearch_to_tsquery('english', $1)::text, '&', '|')::tsquery`;

export interface SearchSqlFilters {
  space?: string; // slug or name, case-insensitive
  type?: string;
  tag?: string;
  author?: string;
  status?: "draft" | "published";
  /** Changed since: a week, a month or a day (lib/search-query updatedSince). */
  updated?: string;
}

/**
 * Who may see what, and the filters they chose, for every search over
 * documents (`d`, joined to spaces `s`): words, everyday words, file names,
 * what Ask reads, the filter menus' values. One place, so a new source can't
 * forget a rule: drafts per space, the space scope, handbook-only documents.
 */
function documentFilterSql(
  who: { drafts: DraftScope; scope: SpaceScope; find?: FindScope; spaceId?: number; only?: number[] },
  f: SearchSqlFilters | undefined,
  params: unknown[]
): string {
  const p = (v: unknown) => `$${params.push(v)}`;
  let filter =
    draftFilterSql(who.drafts) +
    (Array.isArray(who.scope) ? ` AND d.space_id = ANY(${p([...who.scope])}::int[])` : "") +
    (who.spaceId ? ` AND d.space_id = ${Number(who.spaceId)}` : "") +
    (who.only ? ` AND d.id = ANY(${p(who.only)}::int[])` : "");
  if (f?.space) filter += ` AND (s.slug = lower(${p(f.space)}) OR lower(s.name) = lower(${p(f.space)}))`;
  if (f?.type) filter += ` AND d.type = ${p(f.type)}`;
  if (f?.tag) filter += ` AND EXISTS (SELECT 1 FROM unnest(string_to_array(lower(d.tags), ',')) tg(t) WHERE btrim(tg.t) = ${p(f.tag.toLowerCase())})`;
  if (f?.author) filter += ` AND d.author ILIKE ${p(`%${f.author.replace(/[\\%_]/g, "\\$&")}%`)}`;
  if (f?.status && seesDrafts(who.drafts)) filter += ` AND d.status = ${p(f.status)}`;
  const since = f?.updated ? updatedSince(f.updated) : null;
  if (since) filter += ` AND d.updated_at >= ${p(since)}::timestamptz`;
  return filter + handbookFilterSql("d", who.find, params); // Handbooks 1.18.0 (H6)
}

const HIT_COLUMNS = `d.id, d.title, d.slug, d.type, d.status, d.tags, d.updated_at,
            s.name AS space_name, s.slug AS space_slug, s.icon AS space_icon, s.color AS space_color`;
const mapHit = (r: any): SearchHit => ({
  id: r.id,
  title: r.title,
  slug: r.slug,
  type: r.type,
  status: r.status,
  space_name: r.space_name,
  space_slug: r.space_slug,
  space_icon: r.space_icon,
  space_color: r.space_color,
  tags: parseTags(r.tags),
  snippet: r.snippet,
  updated_at: r.updated_at,
});

/** Operator-only search (no words): newest matching docs, summary as snippet. */
async function browseDocuments(
  limit: number,
  includeDrafts: DraftScope,
  scope: SpaceScope,
  spaceId: number | undefined,
  f: SearchSqlFilters,
  find?: FindScope
): Promise<SearchHit[]> {
  const params: unknown[] = [limit];
  const filter = documentFilterSql({ drafts: includeDrafts, scope, find, spaceId }, f, params);
  const rows = await q(
    `SELECT ${HIT_COLUMNS},
            left(d.summary, 160) AS snippet
     FROM documents d
     JOIN spaces s ON s.id = d.space_id
     WHERE d.deleted_at IS NULL AND d.branch_of IS NULL${filter}
     ORDER BY d.updated_at DESC
     LIMIT $1`,
    params
  );
  return rows.map(mapHit);
}

/** Best first: the pages for a question with everyday words in it (lib/search-rank), and which word stood in for a typed one. */
async function rankWithEverydayWords(
  raw: string,
  concepts: Concept[],
  limit: number,
  who: { drafts: DraftScope; scope: SpaceScope; find?: FindScope; spaceId?: number; only?: number[] },
  f?: SearchSqlFilters
): Promise<{ id: number; also?: { word: string; found: string } }[]> {
  const params: unknown[] = [raw, limit];
  const filter = documentFilterSql(who, f, params);
  const { sql } = rankedSql(concepts, { typedQuery: OR_TSQUERY, title: "$1", filter, limit: "$2" }, (v) => `$${params.push(v)}`);
  const rows = await q(sql, params);
  return rows.map((r) => {
    const i = concepts.findIndex((_, n) => r[`a${n}`] != null);
    return { id: r.id, ...(i >= 0 && { also: { word: concepts[i].typed, found: concepts[i].also[r[`a${i}`] - 1] } }) };
  });
}

export async function searchDocuments(
  raw: string,
  limit = 25,
  includeDrafts: DraftScope = false,
  scope: SpaceScope,
  /** Restrict hits to one space (the in-space search box). */
  spaceId?: number,
  /** Parsed `type:`/`tag:`/… operators from the query. */
  f?: SearchSqlFilters,
  /** Handbooks 1.18.0 (H6): hide handbook-only documents outside these spaces; omit for none hidden. */
  find?: FindScope,
  /**
   * 1.29.6: the workspace's own everyday words (lib/search-words), for a
   * search by somebody signed in. The built-in ones always apply.
   */
  own: string[][] = [],
  /**
   * 1.29.9: these documents and no others (find inside a handbook, whose
   * reader's view is the list: lib/handbook-search).
   */
  only?: number[]
): Promise<SearchHit[]> {
  // Filter-only queries ("type:sop" with no words) browse by recency instead.
  if (!raw.trim()) {
    if (!f || Object.keys(f).length === 0) return [];
    return browseDocuments(limit, includeDrafts, scope, spaceId, f, find);
  }
  const headline = (query: string) => `ts_headline('english', d.summary || ' ' || d.content, ${query},
              'StartSel=<mark>, StopSel=</mark>, MaxWords=22, MinWords=8, ShortWord=2, MaxFragments=1') AS snippet`;

  // A word that others stand in for ("vacation"): ranked with them, then read for the snippets.
  const concepts = conceptsOf(raw, own);
  if (concepts) {
    const found = await rankWithEverydayWords(raw, concepts, limit, { drafts: includeDrafts, scope, find, spaceId, only }, f);
    if (!found.length) return [];
    const params: unknown[] = [raw, found.map((r) => r.id)];
    const also = concepts.flatMap((c) => c.also).map((t) => `phraseto_tsquery('english', $${params.push(spaced(t))})`);
    const rows = await q(
      `SELECT ${HIT_COLUMNS}, ${headline([OR_TSQUERY, ...also].join(" || "))}
       FROM documents d JOIN spaces s ON s.id = d.space_id WHERE d.id = ANY($2::int[])`,
      params
    );
    const byId = new Map(rows.map((r) => [r.id, mapHit(r)]));
    return found.flatMap((r) => {
      const hit = byId.get(r.id);
      return hit ? [r.also ? { ...hit, also: r.also } : hit] : [];
    });
  }

  const params: unknown[] = [raw, limit];
  const filter = documentFilterSql({ drafts: includeDrafts, scope, find, spaceId, only }, f, params);
  // Rank = weighted full-text score (normalized to 0..1 with flag 32) plus a
  // bonus when the query appears verbatim in the title, scaled by a gentle
  // freshness factor so recently-updated docs win ties against stale ones.
  const rows = await q(
    `SELECT ${HIT_COLUMNS},
            ${headline("tq.query")}
     FROM documents d
     JOIN spaces s ON s.id = d.space_id
     CROSS JOIN LATERAL (SELECT ${OR_TSQUERY} AS query) tq
     WHERE d.search @@ tq.query AND d.deleted_at IS NULL AND d.branch_of IS NULL${filter}
     ORDER BY
       (ts_rank(d.search, tq.query, 32)
         + CASE WHEN d.title ILIKE '%' || $1 || '%' THEN 0.2 ELSE 0 END)
       * (1 + 0.3 * exp(-GREATEST(extract(epoch FROM now() - d.updated_at), 0) / (86400.0 * 180)))
       DESC
     LIMIT $2`,
    params
  );
  return rows.map(mapHit);
}

/**
 * 1.37.0: how many documents a search finds, not only how many it lists: the
 * same words, the same rights and the same filters as searchDocuments, and
 * `also`, the ones already found by meaning, each counted once.
 */
export async function countSearchDocuments(
  raw: string,
  includeDrafts: DraftScope,
  scope: SpaceScope,
  spaceId: number | undefined,
  f: SearchSqlFilters | undefined,
  find: FindScope | undefined,
  own: string[][],
  also: number[]
): Promise<number> {
  const words = raw.trim();
  if (!words && (!f || Object.keys(f).length === 0)) return 0;
  const params: unknown[] = [raw];
  const p = (v: unknown) => `$${params.push(v)}`;
  const filter = documentFilterSql({ drafts: includeDrafts, scope, find, spaceId }, f, params);
  const concepts = words ? conceptsOf(raw, own) : null;
  const from = "FROM documents d JOIN spaces s ON s.id = d.space_id WHERE d.deleted_at IS NULL AND d.branch_of IS NULL";
  const found = concepts
    ? `SELECT id FROM (${rankedSql(concepts, { typedQuery: OR_TSQUERY, title: "$1", filter, limit: "ALL" }, p).sql}) ranked`
    : words
      ? `SELECT d.id ${from} AND d.search @@ (${OR_TSQUERY})${filter}`
      : `SELECT d.id ${from} AND $1::text IS NOT NULL${filter}`;
  const rows = await q(`SELECT count(*)::int AS n FROM (${found} UNION SELECT unnest(${p(also)}::int[])) every`, params);
  return rows[0].n;
}

export interface FileHit {
  id: number;
  filename: string;
  mime_type: string;
  size: number;
  document_id: number;
  document_title: string;
  space_name: string;
}

/**
 * 1.29.6: attached files whose name has the words, each with its document.
 * Seen exactly where the document is: the same filter, so a file on a draft,
 * in a private space, on a handbook-only document or in the Trash comes up
 * only for who finds that document. The file an attachment has now; what it
 * was before a replacement (attachment_versions) is history, not a file.
 *
 * Only the names with the most of the words: for "budget 2027" the ones with
 * both, if there are any.
 */
export async function searchFiles(
  raw: string,
  limit: number,
  includeDrafts: DraftScope,
  scope: SpaceScope,
  spaceId?: number,
  f?: SearchSqlFilters,
  find?: FindScope,
  own: string[][] = []
): Promise<(FileHit & { /** How many there are in all, the same on every row. */ found: number })[]> {
  const terms = fileTerms(conceptsIn(raw, own));
  if (!terms) return [];
  const params: unknown[] = [limit];
  const p = (v: unknown) => `$${params.push(v)}`;
  const filter = documentFilterSql({ drafts: includeDrafts, scope, find, spaceId }, f, params);
  const typed = terms.map((t) => `x.words LIKE ANY(${p(t.typed)}::text[])`);
  const any = terms.map((t, i) => (t.also.length ? `(${typed[i]} OR x.words LIKE ANY(${p(t.also)}::text[]))` : typed[i]));
  const count = (cond: string[]) => cond.map((c) => `(${c})::int`).join(" + ") || "0";
  const finds = any.filter((_, i) => !terms[i].ending);
  return q<FileHit & { found: number }>(
    `SELECT id, filename, mime_type, size, document_id, document_title, space_name, (count(*) OVER ())::int AS found
     FROM (
       SELECT x.*, ${count(finds)} AS hits, max(${count(finds)}) OVER () AS best, ${count(typed)} AS typed, ${count(any)} AS words_found
       FROM (
         SELECT a.id, a.filename, a.mime_type, a.size, a.created_at, d.id AS document_id, d.title AS document_title, s.name AS space_name, ${FILE_WORDS_SQL} AS words
         FROM attachments a JOIN documents d ON d.id = a.document_id JOIN spaces s ON s.id = d.space_id
         WHERE d.deleted_at IS NULL AND d.branch_of IS NULL${filter}
         OFFSET 0
       ) x
       WHERE ${finds.join(" OR ")}
     ) y
     WHERE hits = best
     ORDER BY words_found DESC, typed DESC, created_at DESC, id DESC
     LIMIT $1`,
    params
  );
}

/** How many authors the search page's menu offers: those with the most documents. */
const AUTHORS_MAX = 500;

/**
 * 1.29.6: the types and authors of the documents this person finds, for the
 * search page's menus: nobody is offered an author whose only page is a
 * draft or in a space they can't open. (Its tags are suggestedTags, under
 * the same rules.)
 */
export async function searchFacets(scope: SpaceScope, drafts: DraftScope, find: FindScope): Promise<{ types: string[]; authors: string[] }> {
  const params: unknown[] = [];
  const filter = documentFilterSql({ drafts, scope, find }, undefined, params);
  const visible = `FROM documents d WHERE d.deleted_at IS NULL AND d.branch_of IS NULL${filter}`;
  const [types, authors] = await Promise.all([
    q<{ type: string }>(`SELECT DISTINCT d.type ${visible}`, params),
    q<{ author: string }>(
      `SELECT btrim(d.author) AS author ${visible} AND btrim(d.author) NOT IN ('', 'Unknown') GROUP BY 1 ORDER BY count(*) DESC, 1 LIMIT ${AUTHORS_MAX}`,
      params
    ),
  ]);
  return { types: types.map((r) => r.type), authors: authors.map((r) => r.author) };
}

/**
 * 1.29.6: what the search page makes its starter questions from
 * (lib/starter-questions): published documents this person finds, the most
 * read first. Never a draft, not even for someone who reads drafts.
 */
export async function starterDocuments(scope: SpaceScope, find: FindScope, limit = 12): Promise<{ title: string; type: DocType; content: string }[]> {
  const params: unknown[] = [limit];
  const filter = documentFilterSql({ drafts: false, scope, find }, undefined, params);
  return q(
    `SELECT d.title, d.type, left(d.content, 20000) AS content
     FROM documents d
     LEFT JOIN (
       SELECT document_id, count(*) AS views FROM doc_views WHERE viewed_at > now() - interval '30 days' GROUP BY document_id
     ) v ON v.document_id = d.id
     WHERE d.deleted_at IS NULL AND d.branch_of IS NULL${filter}
     ORDER BY v.views DESC NULLS LAST, d.updated_at DESC, d.id
     LIMIT $1`,
    params
  );
}

/** Search-hit-shaped cards for a set of ids (for merging semantic results). */
export async function searchCardsByIds(ids: number[]): Promise<Omit<SearchHit, "snippet">[]> {
  if (ids.length === 0) return [];
  const rows = await q(
    `SELECT d.id, d.title, d.slug, d.type, d.status, d.tags, d.updated_at,
            s.name AS space_name, s.slug AS space_slug, s.icon AS space_icon, s.color AS space_color
     FROM documents d JOIN spaces s ON s.id = d.space_id
     WHERE d.id = ANY($1)`,
    [ids]
  );
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    slug: r.slug,
    type: r.type,
    status: r.status,
    space_name: r.space_name,
    space_slug: r.space_slug,
    space_icon: r.space_icon,
    space_color: r.space_color,
    tags: parseTags(r.tags),
    updated_at: r.updated_at,
  }));
}

export async function getDocumentsByIds(ids: number[]): Promise<Document[]> {
  if (ids.length === 0) return [];
  const rows = await q("SELECT * FROM documents WHERE id = ANY($1)", [ids]);
  return rows.map((r) => ({ ...r, tags: parseTags(r.tags) }));
}

export async function retrieveForAnswer(
  raw: string,
  limit = 6,
  includeDrafts: DraftScope = false,
  scope: SpaceScope,
  /** Handbooks 1.18.0 (H6): hide handbook-only documents outside these spaces; omit for none hidden. */
  find?: FindScope,
  /** 1.29.6: the filters chosen on the search page, and the workspace's own everyday words. */
  f?: SearchSqlFilters,
  own: string[][] = []
): Promise<Document[]> {
  if (!raw.trim()) return [];
  const who = { drafts: includeDrafts, scope, find };
  const concepts = conceptsOf(raw, own);
  if (concepts) {
    const ids = (await rankWithEverydayWords(raw, concepts, limit, who, f)).map((r) => r.id);
    const byId = new Map((await getDocumentsByIds(ids)).map((d) => [d.id, d]));
    return ids.flatMap((id) => byId.get(id) ?? []);
  }
  const params: unknown[] = [raw, limit];
  const filter = documentFilterSql(who, f, params);
  const rows = await q(
    `SELECT d.* FROM documents d
     JOIN spaces s ON s.id = d.space_id
     CROSS JOIN LATERAL (SELECT ${OR_TSQUERY} AS query) tq
     WHERE d.search @@ tq.query AND d.deleted_at IS NULL AND d.branch_of IS NULL${filter}
     ORDER BY ts_rank(d.search, tq.query) DESC
     LIMIT $2`,
    params
  );
  return rows.map((r) => ({ ...r, tags: parseTags(r.tags) }));
}

// --- Settings ----------------------------------------------------------------

// Settings values that are credentials. They're sealed with the master key on
// write and transparently opened on read; everything else stays plaintext.
const SENSITIVE_SETTINGS = new Set([
  "smtp_pass",
  "anthropic_api_key",
  "embeddings_api_key",
  "sso_client_secret",
  "backup_s3_secret_access_key",
  "backup_azure_connection_string",
  "tls_key_pem",
  // 1.20.29: a private key pasted for a custom domain still waiting for its check.
  "tls_key_pem_pending",
  "chat_slack_signing_secret",
  "chat_teams_hmac_secret",
  "ai_openai_api_key",
  // Microsoft Graph directory-sync app secret — an Entra client secret; must be
  // sealed like sso_client_secret. Existing plaintext rows auto-seal on next
  // boot via migrateSecuritySealing().
  "directory_graph_client_secret",
  // Google Workspace service-account key (the whole JSON, including its
  // private_key). Sealed for the same reason and auto-sealed on next boot.
  "directory_google_service_account",
  // The Duo application's client secret (1.20.5): it signs and verifies every
  // Duo token, so it is sealed like sso_client_secret.
  "duo_client_secret",
  // 1.20.31: the client secret of the app registration the workspace's
  // outgoing email signs in with when it goes through Microsoft 365
  // (lib/mail-config). An Entra client secret, sealed like sso_client_secret.
  "mail_m365_client_secret",
]);

export async function getSetting(key: string): Promise<string | undefined> {
  const value = (await q<{ value: string }>("SELECT value FROM settings WHERE key = $1", [key]))[0]
    ?.value;
  return value === undefined ? undefined : openSecret(value);
}

export async function setSetting(key: string, value: string): Promise<void> {
  const stored = SENSITIVE_SETTINGS.has(key) ? sealSecret(value) : value;
  await q(
    "INSERT INTO settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
    [key, stored]
  );
}

/**
 * Run `fn` inside a transaction that holds a transaction-scoped advisory
 * lock on `name`, so concurrent callers of the same job run one after the
 * other (1.15.0: saving export presets, whose two settings must move
 * together). `fn` sends EVERY query through `client`: a caller waiting for
 * the lock holds a pool connection, so a holder that asked the pool for a
 * second one could wait forever once the pool is full. A wait longer than
 * 15 seconds fails with Postgres's lock_timeout (code 55P03) instead.
 */
export async function withAdvisoryLock<T>(name: string, fn: (client: Queryable) => Promise<T>): Promise<T> {
  await ready();
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL lock_timeout = '15s'");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [name]);
    const out = await fn(client);
    await client.query("COMMIT");
    return out;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

export async function getApprovalMode(): Promise<ApprovalMode> {
  return (await getSetting("approval_mode")) === "open" ? "open" : "strict";
}

/** All settings as a plain key→value map (missing keys simply absent). */
export async function getAllSettings(): Promise<Record<string, string>> {
  const rows = await q<{ key: string; value: string }>("SELECT key, value FROM settings");
  const out: Record<string, string> = {};
  for (const r of rows) out[r.key] = openSecret(r.value);
  return out;
}

// --- Users -------------------------------------------------------------------

const USER_COLUMNS = `id, username, email, name, role, status, auth_provider, external_id,
  must_change_password, totp_enabled, directory_person_id, email_notifications,
  notify_webhook_url, page_width, read_width, read_size, ui_scale, single_key_shortcuts, newsletter_role, theme, dark_style, timezone, browser_timezone, date_format,
  avatar, notify_prefs, email_self_set, created_at, last_login_at`;

export async function getUserById(id: number): Promise<User | undefined> {
  if (!rowId(id)) return undefined;
  return (await q<User>(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [id]))[0];
}

export async function getUserByUsername(
  username: string
): Promise<
  | (User & {
      password_hash: string | null;
      password_salt: string | null;
      totp_secret: string | null;
    })
  | undefined
> {
  return (await q("SELECT * FROM users WHERE lower(username) = lower($1)", [username]))[0];
}

export async function listUsers(): Promise<User[]> {
  // 1.19.4: helpdesk API tokens' service accounts (status 'service', lib/helpdesk/api-tokens) are not people.
  return q(`SELECT ${USER_COLUMNS} FROM users WHERE status <> 'service' ORDER BY role DESC, username`);
}

/** SSO identity lookup: the (provider, external_id) pair is the stable key. */
export async function getUserByExternalId(
  provider: string,
  externalId: string
): Promise<User | undefined> {
  return (
    await q<User>(
      `SELECT ${USER_COLUMNS} FROM users WHERE auth_provider = $1 AND external_id = $2`,
      [provider, externalId]
    )
  )[0];
}

/**
 * The accounts the password step chooses from (1.16.0, lib/auth
 * resolveSignInAccount), in one query whatever the outcome, so the time it
 * takes says nothing about the account: the one whose username is
 * `identifier` first, then, for an email, active accounts with a password
 * that have it. Three rows tell one email match from many even after lib/auth
 * drops a username row only Postgres lower() matched.
 */
export async function signInCandidates(identifier: string): Promise<
  (User & {
    password_hash: string | null;
    password_salt: string | null;
    totp_secret: string | null;
    by_username: boolean;
  })[]
> {
  return q(
    `SELECT *, lower(username) = lower($1) AS by_username
       FROM users
      WHERE lower(username) = lower($1)
         OR (position('@' in $1) > 0 AND lower(email) = lower($1) AND status = 'active' AND password_hash IS NOT NULL)
      ORDER BY by_username DESC
      LIMIT 3`,
    [identifier]
  );
}

/**
 * What the sign-in lookup may know about an identifier (1.16.0): flags only,
 * never the account's name or anything shown back. The username match comes
 * first; an email match counts only when exactly one account has it. A row
 * counts only when it equals the identifier under JS toLowerCase() too, as on
 * the password step (lib/auth resolveSignInAccount).
 */
export async function signInAccountFlags(
  identifier: string
): Promise<{ auth_provider: string; has_password: boolean } | null> {
  const rows = await q<{ username: string; email: string | null; auth_provider: string; has_password: boolean }>(
    `SELECT username, email, auth_provider, password_hash IS NOT NULL AS has_password
       FROM users
      WHERE lower(username) = lower($1) OR (position('@' in $1) > 0 AND lower(email) = lower($1))
      ORDER BY lower(username) = lower($1) DESC
      LIMIT 3`,
    [identifier]
  );
  const key = identifier.toLowerCase();
  const byName = (r: (typeof rows)[number]) => r.username.toLowerCase() === key;
  const hits = rows.filter((r) => byName(r) || (key.includes("@") && (r.email || "").toLowerCase() === key));
  const hit = hits.find(byName) ?? (hits.length === 1 ? hits[0] : undefined);
  return hit ? { auth_provider: hit.auth_provider, has_password: hit.has_password } : null;
}

/** The oldest account with that email. SSO linking uses getUserByEmailForLink. */
export async function getUserByEmail(email: string): Promise<User | undefined> {
  return (
    await q<User>(
      `SELECT ${USER_COLUMNS} FROM users WHERE lower(email) = lower($1) ORDER BY id LIMIT 1`,
      [email]
    )
  )[0];
}

/**
 * Email match for linking an SSO identity to a pre-existing account (1.16.0):
 * the account only when it is the one account with that email. `ambiguous`
 * when more than one has it, which the caller refuses rather than picking
 * one. The row carries email_self_set for the overlay's link guard.
 */
export async function getUserByEmailForLink(
  email: string
): Promise<{ user: User | undefined; ambiguous: boolean }> {
  const rows = await q<User>(
    `SELECT ${USER_COLUMNS} FROM users WHERE lower(email) = lower($1) LIMIT 2`,
    [email]
  );
  return { user: rows.length === 1 ? rows[0] : undefined, ambiguous: rows.length > 1 };
}

/**
 * Attach an SSO identity to an existing (typically local) account. The
 * password, if any, is left in place so both sign-in paths keep working.
 */
export async function linkSsoIdentity(
  userId: number,
  provider: string,
  externalId: string
): Promise<void> {
  await q("UPDATE users SET auth_provider = $1, external_id = $2 WHERE id = $3", [
    provider,
    externalId,
    userId,
  ]);
}

/**
 * Take an account's single sign-on identity off it: it is a local account
 * until the next single sign-on with its email links it again (the overlay
 * refuses to move an account from one identity to another by itself). Its
 * sessions end with the link. False when it had none.
 */
export async function unlinkSsoIdentity(userId: number): Promise<boolean> {
  const rows = await q(
    `UPDATE users SET auth_provider = 'local', external_id = NULL
      WHERE id = $1 AND status <> 'service' AND auth_provider IN ('oidc', 'saml')
      RETURNING id`,
    [userId]
  );
  if (rows.length === 0) return false;
  await deleteUserSessions(userId);
  return true;
}

/**
 * The accounts "Let everyone link again" unlinks after a move to another
 * identity provider: every single sign-on account but the administrators
 * (by role, or by one of `adminKeys` through a role held for the whole
 * workspace), which single sign-on never links again by email.
 */
export async function ssoLinkedAccounts(adminKeys: readonly string[]): Promise<number[]> {
  const rows = await q<{ id: number }>(
    `SELECT u.id FROM users u
      WHERE u.auth_provider IN ('oidc', 'saml') AND u.status <> 'service' AND u.role <> 'admin'
        AND NOT EXISTS (
          SELECT 1 FROM role_assignments ra
            JOIN role_permissions rp ON rp.role_id = ra.role_id
           WHERE ra.scope_type = 'global' AND rp.permission = ANY($1)
             AND (ra.user_id = u.id
                  OR ra.group_id IN (SELECT group_id FROM group_members WHERE user_id = u.id)))
      ORDER BY u.id`,
    [adminKeys]
  );
  return rows.map((r) => r.id);
}

/**
 * An SSO sign-in to an account already linked to that identity, whose
 * provider asserts the account's own email in any case (1.16.0): the
 * provider vouches for it, so it is no longer self-set. True when the mark
 * was cleared.
 */
export async function confirmEmailBySso(userId: number, email: string): Promise<boolean> {
  const rows = await q(
    `UPDATE users SET email_self_set = 0
      WHERE id = $1 AND email_self_set = 1 AND email <> '' AND lower(email) = lower($2)
      RETURNING id`,
    [userId, email]
  );
  return rows.length > 0;
}

/** Provision a user from an SSO assertion — no password, so no local login. */
export async function createSsoUser(input: {
  username: string;
  name: string;
  email: string;
  role: Role;
  provider: string;
  externalId: string;
}): Promise<User> {
  const r = await q<{ id: number }>(
    `INSERT INTO users (username, email, name, role, auth_provider, external_id)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [input.username, input.email, input.name, input.role, input.provider, input.externalId]
  );
  // New members inherit any auto-assign training decks (best effort —
  // a failure here must never block account creation), and a row for every
  // policy whose audience admits them, with one welcome notice (D1).
  await autoAssignTraining(r[0].id).catch(() => {});
  await autoAssignPolicies(r[0].id).catch((e) => console.error("[ack] could not enroll the new account:", e));
  return (await getUserById(r[0].id))!;
}

/**
 * Lookup by external id across every provider.
 *
 * Case-INSENSITIVE, which the comment here used to claim while the query did a
 * plain equality. Entra sends lowercase GUIDs and Google sends digits, so the
 * gap never bit — but a comment promising a behaviour the code doesn't have is
 * a trap for the next person, and adding a second provider is exactly when
 * someone would rely on it. Fixed rather than re-documented (0.96).
 *
 * `provider` scopes the search. SCIM's uniqueness check must pass its
 * configured vendor: once two directories can write `external_id`, "is this id
 * taken anywhere?" is the wrong question — a Google id colliding with an Entra
 * id would refuse a legitimate account. Omitting it keeps the old cross-provider
 * behaviour for callers that genuinely want it.
 */
export async function getUserByAnyExternalId(
  externalId: string,
  provider?: string
): Promise<User | undefined> {
  return (
    await q<User>(
      `SELECT ${USER_COLUMNS} FROM users
        WHERE lower(external_id) = lower($1)
          AND ($2::text IS NULL OR auth_provider = $2)
        ORDER BY id LIMIT 1`,
      [externalId, provider ?? null]
    )
  )[0];
}

/** Provision a user from a SCIM push. No password — sign-in is via SSO. */
export async function scimCreateUser(input: {
  username: string;
  name: string;
  email: string;
  externalId: string | null;
  active: boolean;
  /**
   * Which directory pushed this user. Defaults to 'oidc' — a protocol rather
   * than a provider, which is what this column held before 0.96 and why an
   * Entra-provisioned user and a Google-signed-in user could land on the same
   * value and cross-match in getUserByExternalId(). New installs should pass
   * the configured vendor; the default keeps existing rows meaningful.
   */
  authProvider?: string;
}): Promise<User> {
  const r = await q<{ id: number }>(
    `INSERT INTO users (username, email, name, role, status, auth_provider, external_id)
     VALUES ($1,$2,$3,'viewer',$4,$6,$5) RETURNING id`,
    [
      input.username,
      input.email,
      input.name,
      input.active ? "active" : "disabled",
      input.externalId,
      input.authProvider ?? "oidc",
    ]
  );
  // New members inherit any auto-assign training decks (best effort —
  // a failure here must never block account creation), and a row for every
  // policy whose audience admits them, with one welcome notice (D1).
  await autoAssignTraining(r[0].id).catch(() => {});
  await autoAssignPolicies(r[0].id).catch((e) => console.error("[ack] could not enroll the new account:", e));
  return (await getUserById(r[0].id))!;
}

/**
 * Thrown by scimUpdateUser, before anything is written (SSO review F1): the
 * account is one provisioning never changes whoever asks (an administrator
 * by role, a local account, a service account), or the externalId is
 * another account's under the same provider. The route answers 403 or 409.
 */
export class ScimUpdateRefused extends Error {
  constructor(
    public readonly reason: "protected_account" | "external_id_in_use",
    message: string
  ) {
    super(message);
    this.name = "ScimUpdateRefused";
  }
}

/**
 * Partial profile update from a SCIM push; only provided fields change.
 *
 * SSO review F1: this is the last line behind the route's own checks
 * (lib/scim scimTargetRefusal, which also knows custom roles and the
 * break-glass list). It never writes to an administrator, a local account
 * or a service account, and never gives an account an externalId that
 * another account of the same provider holds: (provider, external_id) is
 * what single sign-on signs in by, so a second holder would sign in as the
 * first. The check and the write run under one advisory lock per
 * (provider, externalId), so two pushes at once cannot both take the same
 * id.
 */
export async function scimUpdateUser(
  id: number,
  fields: {
    username?: string;
    name?: string;
    email?: string;
    status?: "active" | "disabled";
    externalId?: string;
  }
): Promise<User | undefined> {
  const existing = await getUserById(id);
  if (!existing) return undefined;
  if (existing.role === "admin" || (existing.status as string) === "service" || !existing.auth_provider || existing.auth_provider === "local") {
    throw new ScimUpdateRefused("protected_account", "SCIM provisioning does not change this account.");
  }
  const externalId = fields.externalId ?? existing.external_id;
  const client = await pool().connect();
  let changed = 0;
  try {
    await client.query("BEGIN");
    // One writer at a time per (provider, externalId): the check below and the write are then one step.
    if (externalId) {
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`scim-external-id:${existing.auth_provider}:${externalId.toLowerCase()}`]);
    }
    // An email the directory sends is the directory's, not the owner's (1.16.0).
    const res = await client.query(
      `UPDATE users SET username = $1, name = $2, email = $3, status = $4, external_id = $5,
              email_self_set = CASE WHEN $7 THEN 0 ELSE email_self_set END
        WHERE id = $6
          AND ($5::text IS NULL OR $5 = '' OR NOT EXISTS (
                SELECT 1 FROM users o
                 WHERE o.id <> $6 AND o.auth_provider = users.auth_provider AND lower(o.external_id) = lower($5)))`,
      [
        fields.username ?? existing.username,
        fields.name ?? existing.name,
        fields.email ?? existing.email,
        fields.status ?? existing.status,
        externalId,
        id,
        fields.email !== undefined,
      ]
    );
    changed = res.rowCount ?? 0;
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
  if (!changed) {
    // The row is there (read above), so the externalId is another account's.
    if (await getUserById(id)) throw new ScimUpdateRefused("external_id_in_use", "That externalId belongs to another account.");
    return undefined;
  }
  // A status flip closes or re-opens the person's policy rows (D1).
  if (fields.status !== undefined && fields.status !== existing.status) {
    await reconcilePoliciesForUser(id).catch((e) => console.error("[ack] could not reconcile the account's policies:", e));
    if (fields.status !== "active") await forgetPushDevices(id);
  }
  return getUserById(id);
}

/**
 * Thrown by createUser, before anything is written, when the email is
 * another account's email or username (1.16.0, the rule setUserProfile and
 * setUserEmailByAdmin follow). Routes answer 409 with the message as is.
 */
export class EmailInUseError extends Error {
  constructor() {
    super("That email address is already used by another account.");
    this.name = "EmailInUseError";
  }
}

export async function createUser(input: {
  username: string;
  name: string;
  email: string;
  role: Role;
  passwordHash: string;
  passwordSalt: string;
  mustChange?: boolean;
}): Promise<User> {
  // The check and the insert are one statement, as in setUserEmailByAdmin.
  const r = await q<{ id: number }>(
    `INSERT INTO users (username, email, name, password_hash, password_salt, role, must_change_password, temp_password_expires_at)
     SELECT $1::text, $2::text, $3::text, $4::text, $5::text, $6::text, $7::int,
            CASE WHEN $7::int = 1 THEN now() + make_interval(hours => ${TEMP_PASSWORD_HOURS}) END
      WHERE $2::text = '' OR NOT EXISTS (
              SELECT 1 FROM users o
               WHERE lower(o.email) = lower($2::text) OR lower(o.username) = lower($2::text))
     RETURNING id`,
    [
      input.username,
      input.email,
      input.name,
      input.passwordHash,
      input.passwordSalt,
      input.role,
      input.mustChange ? 1 : 0,
    ]
  );
  if (!r[0]) throw new EmailInUseError();
  // New members inherit any auto-assign training decks (best effort —
  // a failure here must never block account creation), and a row for every
  // policy whose audience admits them, with one welcome notice (D1).
  await autoAssignTraining(r[0].id).catch(() => {});
  await autoAssignPolicies(r[0].id).catch((e) => console.error("[ack] could not enroll the new account:", e));
  return (await getUserById(r[0].id))!;
}

export async function updateUser(
  id: number,
  fields: { role?: Role; status?: "active" | "disabled" },
  /**
   * `guardLastAdmin`: the change takes an administrator's rights away (a
   * demotion, or disabling the account). The check that someone else can
   * still administer users then runs in the same transaction as the change,
   * under lockRecoveryHolders, and throws LastAdminError (nothing changed)
   * when nobody would be left: two concurrent demotions cannot both pass
   * (tokens review F8).
   */
  opts: { guardLastAdmin?: boolean } = {}
): Promise<User | undefined> {
  const existing = await getUserById(id);
  if (!existing) return undefined;
  if (opts.guardLastAdmin) {
    const { countGlobalUserAdmins, lockRecoveryHolders, LastAdminError } = await import("./authz");
    const client = await pool().connect();
    try {
      await client.query("BEGIN");
      await lockRecoveryHolders(client);
      if ((await countGlobalUserAdmins(client, id)) === 0) throw new LastAdminError();
      await client.query("UPDATE users SET role = $1, status = $2 WHERE id = $3", [fields.role ?? existing.role, fields.status ?? existing.status, id]);
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  } else {
    await q("UPDATE users SET role = $1, status = $2 WHERE id = $3", [
      fields.role ?? existing.role,
      fields.status ?? existing.status,
      id,
    ]);
  }
  // A status flip closes or re-opens the person's policy rows (D1); a role
  // change waits for the hourly sweep, as every role writer does.
  if (fields.status !== undefined && fields.status !== existing.status) {
    await reconcilePoliciesForUser(id).catch((e) => console.error("[ack] could not reconcile the account's policies:", e));
    // A disabled account's desk devices stop at once (helpdesk Web Push).
    if (fields.status !== "active") await forgetPushDevices(id);
  }
  return getUserById(id);
}

/**
 * An administrator sets an account's email (1.16.0). It is no longer
 * self-set, even when the address is unchanged: re-saving it is how an
 * administrator vouches for an address its owner typed. False, and nothing
 * saved, when the address is another account's email or username.
 */
export async function setUserEmailByAdmin(id: number, email: string): Promise<boolean> {
  const rows = await q(
    `UPDATE users SET email = $1, email_self_set = 0
      WHERE id = $2
        AND ($1 = '' OR NOT EXISTS (
              SELECT 1 FROM users o
               WHERE o.id <> $2 AND (lower(o.email) = lower($1) OR lower(o.username) = lower($1))))
      RETURNING id`,
    [email, id]
  );
  return rows.length > 0;
}

/**
 * How long a temporary password works (1.20.27, security review M2): an
 * administrator's reset, or a new account's first password, must be changed
 * within 72 hours or it stops signing in (lib/auth login refuses it; an
 * administrator resets it again).
 */
export const TEMP_PASSWORD_HOURS = 72;

export async function setUserPassword(
  id: number,
  hash: string,
  salt: string,
  mustChange = false
): Promise<void> {
  await q(
    `UPDATE users SET password_hash = $1, password_salt = $2, must_change_password = $3,
            temp_password_expires_at = CASE WHEN $3 = 1 THEN now() + make_interval(hours => ${TEMP_PASSWORD_HOURS}) END
      WHERE id = $4`,
    [hash, salt, mustChange ? 1 : 0, id]
  );
}

/**
 * Store a password again under the current hashing parameters after it
 * verified (lib/password needsRehash; 1.20.27). Only when the row still
 * holds the hash that was checked, so a change made meanwhile wins. Leaves
 * must_change_password and the temporary expiry as they are.
 */
export async function rehashUserPassword(id: number, oldHash: string, hash: string, salt: string): Promise<void> {
  await q("UPDATE users SET password_hash = $1, password_salt = $2 WHERE id = $3 AND password_hash = $4", [hash, salt, id, oldHash]);
}

/**
 * Every bearer credential of the account (1.20.27, security review H4):
 * its personal API tokens and its connector (OAuth) grants and codes. A
 * password reset or change calls this, so a credential an attacker minted
 * stops with the password. Answers how many of each went.
 */
export async function revokeUserBearerCredentials(userId: number): Promise<{ api_tokens: number; oauth_grants: number }> {
  const t = await pool().query("DELETE FROM api_tokens WHERE user_id = $1", [userId]);
  const g = await q<{ n: number }>(
    "WITH d AS (DELETE FROM oauth_tokens WHERE user_id = $1 RETURNING client_id) SELECT count(DISTINCT client_id)::int AS n FROM d",
    [userId]
  );
  await pool().query("DELETE FROM oauth_codes WHERE user_id = $1", [userId]);
  return { api_tokens: t.rowCount ?? 0, oauth_grants: g[0]?.n ?? 0 };
}

/**
 * "Remove local passwords" (1.20.27, security review H1): clear the
 * password of every account in an SSO-only workspace except the
 * break-glass accounts (`keep`) and (second review M5) every account with
 * the admin role: administrators are never linked to single sign-on, so a
 * password is the only way they can ever sign in, and keeping it lets one
 * be named break-glass later without a reset. Their pending two-step
 * secrets are left alone. Each cleared account's bearer credentials go too
 * (API tokens, connector grants and unexchanged codes), and every session
 * of it not opened by single sign-on (sessions from before 1.20.27 have no
 * method recorded, so they go as well), except `exceptToken`'s, the
 * administrator's own. Answers the accounts cleared.
 */
export async function removeLocalPasswords(keep: number[], exceptToken = ""): Promise<{ id: number; username: string }[]> {
  const rows = await q<{ id: number; username: string }>(
    `UPDATE users SET password_hash = NULL, password_salt = NULL, must_change_password = 0, temp_password_expires_at = NULL
      WHERE ${LOCAL_PASSWORD_CLEARABLE}
      RETURNING id, username`,
    [keep]
  );
  const ids = rows.map((r) => r.id);
  if (ids.length) {
    await pool().query(
      "DELETE FROM sessions WHERE user_id = ANY($1::int[]) AND auth_method IS DISTINCT FROM 'sso' AND token <> $2",
      [ids, exceptToken ? sessionKey(exceptToken) : ""]
    );
    await pool().query("DELETE FROM api_tokens WHERE user_id = ANY($1::int[])", [ids]);
    await pool().query("DELETE FROM oauth_tokens WHERE user_id = ANY($1::int[])", [ids]);
    await pool().query("DELETE FROM oauth_codes WHERE user_id = ANY($1::int[])", [ids]);
  }
  return rows;
}

/**
 * "SSO only" came into effect (sign-in review F7): every session that was
 * not opened by single sign-on ends, except the break-glass accounts'
 * (`keep`: they are the ones a password still signs in) and `exceptToken`'s,
 * the administrator who made the change (as "Remove local passwords" does,
 * so they can see single sign-on work and turn the rule off again if it
 * does not). Sessions from before 1.20.27 have no method recorded and go
 * too; a CompassDocs support session is not the workspace's to end here.
 * A password session could otherwise stay signed in for up to the session
 * lifetime (30 days by default). Answers how many ended.
 */
export async function endPasswordSessions(keep: number[], exceptToken = ""): Promise<number> {
  const rows = await q<{ user_id: number; sid: string }>(
    `DELETE FROM sessions
      WHERE auth_method IS DISTINCT FROM 'sso' AND auth_method IS DISTINCT FROM 'support'
        AND NOT (user_id = ANY($1::int[])) AND token <> $2
      RETURNING user_id, md5(token) AS sid`,
    [keep, exceptToken ? sessionKey(exceptToken) : ""]
  );
  const byUser = new Map<number, string[]>();
  for (const r of rows) byUser.set(r.user_id, [...(byUser.get(r.user_id) ?? []), r.sid]);
  for (const [userId, sids] of byUser) await forgetPushDevices(userId, { sids });
  return rows.length;
}

/** The accounts "Remove local passwords" clears ($1: the break-glass ids): not a service account, an administrator or break-glass. */
const LOCAL_PASSWORD_CLEARABLE =
  "password_hash IS NOT NULL AND status <> 'service' AND role <> 'admin' AND NOT (id = ANY($1::int[]))";

/** How many accounts "Remove local passwords" would clear (the button's confirmation says so). */
export async function countLocalPasswords(keep: number[]): Promise<number> {
  const r = await q<{ n: number }>(`SELECT count(*)::int AS n FROM users WHERE ${LOCAL_PASSWORD_CLEARABLE}`, [keep]);
  return r[0]?.n ?? 0;
}

/**
 * Administrators with a password who are not break-glass (1.20.27, second
 * review M5): with SSO only on they cannot sign in at all (a password is
 * refused, and single sign-on never links an administrator), so the Single
 * sign-on page names them.
 */
export async function adminsOutsideBreakGlass(keep: number[]): Promise<{ id: number; username: string; name: string }[]> {
  return q(
    `SELECT id, username, name FROM users
      WHERE role = 'admin' AND status = 'active' AND password_hash IS NOT NULL AND NOT (id = ANY($1::int[]))
      ORDER BY lower(coalesce(nullif(name, ''), username)) LIMIT 50`,
    [keep]
  );
}

/**
 * Has `ip` signed account `userId` in during the last 30 days? (1.20.27,
 * second review M1: the sign-in throttle's "known address", read from the
 * database so a restart or a second instance does not forget it.) A session
 * opened from it, or a recorded sign-in (password or single sign-on) from
 * it; the audit log keeps the record after the session is gone.
 */
export async function knownSignInAddress(userId: number, ip: string): Promise<boolean> {
  if (!ip || ip === "unknown") return false;
  const r = await q<{ known: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM sessions WHERE user_id = $1 AND ip = $2 AND created_at > now() - interval '30 days')
         OR EXISTS (SELECT 1 FROM audit_log WHERE actor_id = $1 AND ip = $2 AND action IN ('auth.login', 'auth.sso_login')
                     AND at > now() - interval '30 days') AS known`,
    [userId, ip]
  );
  return r[0]?.known === true;
}

export async function markLogin(id: number): Promise<void> {
  await q("UPDATE users SET last_login_at = now() WHERE id = $1", [id]);
}

export async function deleteUser(
  id: number,
  /**
   * `guardLastAdmin`: the last-administrator check runs in the deleting
   * transaction, under lockRecoveryHolders, and throws LastAdminError
   * (nothing deleted) when nobody else could administer users: two
   * concurrent removals cannot both pass (tokens review F8). It is checked
   * here, before the training archive below, so a refused removal leaves no
   * archived copy behind; the same check runs again inside the transaction.
   */
  opts: { guardLastAdmin?: boolean } = {}
): Promise<boolean> {
  const recovery = opts.guardLastAdmin ? await import("./authz") : null;
  if (recovery && (await recovery.countGlobalUserAdmins(pool(), id)) === 0) throw new recovery.LastAdminError();
  // Completed training is compliance evidence — archive it (with snapshots)
  // before the user row and its assignments cascade away.
  await q(
    `INSERT INTO training_completion_history
       (deck_id, user_id, assigned_at, completed_at, confirmed_version, quiz_score, quiz_total,
        source, user_name, user_email, deck_title, signed_name, content_sha256, quiz_answers)
     SELECT a.deck_id, a.user_id, a.assigned_at, a.completed_at, a.confirmed_version,
            a.quiz_score, a.quiz_total, a.source, u.name, u.email, d.title,
            a.signed_name, a.content_sha256, a.quiz_answers
     FROM training_assignments a
     JOIN users u ON u.id = a.user_id
     JOIN training_decks t ON t.id = a.deck_id
     JOIN documents d ON d.id = t.document_id
     WHERE a.user_id = $1 AND a.completed_at IS NOT NULL`,
    [id]
  ).catch(() => {});
  // Helpdesk 1.19.1 (lib/helpdesk/retention): the person's tickets as
  // requester and CC are anonymised (Desk settings → Retention and privacy)
  // inside the transaction below, so a failed delete changes nothing; their
  // files go after the commit.
  const retention = await import("./helpdesk/retention");
  // Read confirmations are kept (their FK is ON DELETE SET NULL since 1.10.0);
  // every row must carry the name snapshot the record will show once the
  // join target is gone (rows written by 1.9.x after a rollback lack it).
  // The snapshot and the delete are one transaction, and a failed snapshot
  // keeps the account: it is the only thing that will ever name the record.
  const client = await pool().connect();
  let removal: Awaited<ReturnType<typeof retention.anonymiseRemovedAccountTx>> | null = null;
  try {
    await client.query("BEGIN");
    if (recovery) {
      await recovery.lockRecoveryHolders(client);
      if ((await recovery.countGlobalUserAdmins(client, id)) === 0) throw new recovery.LastAdminError();
    }
    removal = await retention.anonymiseRemovedAccountTx(client, id);
    await retention.keepHeldCcRowsTx(client, id);
    await client.query(
      `UPDATE acknowledgements a SET user_name = u.name, user_email = u.email
       FROM users u WHERE u.id = $1 AND a.user_id = $1 AND a.user_name = ''`,
      [id]
    );
    // Whole-handbook confirmations (Handbooks 1.18.0) are kept the same way
    // (user_id SET NULL); every row is written with its name, and a blank
    // one gets it here before the account goes.
    await client.query(
      `UPDATE handbook_confirmations hc SET user_name = COALESCE(NULLIF(u.name, ''), u.username)
       FROM users u WHERE u.id = $1 AND hc.user_id = $1 AND hc.user_name = ''`,
      [id]
    );
    const res = await client.query("DELETE FROM users WHERE id = $1", [id]);
    await client.query("COMMIT");
    if (removal) await retention.finishRemovedAccount(id, removal);
    return (res.rowCount ?? 0) > 0;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/** How many attestation records a user has, whole-handbook confirmations included (kept after deleteUser; the audit detail). */
export async function countUserAttestations(userId: number): Promise<number> {
  const r = await q<{ n: number }>(
    `SELECT ((SELECT COUNT(*) FROM acknowledgements WHERE user_id = $1)
           + (SELECT COUNT(*) FROM handbook_confirmations WHERE user_id = $1))::int AS n`,
    [userId]
  );
  return r[0]?.n ?? 0;
}

// countAdmins() lived here until 1.0. Its callers — the demote/disable/delete
// lockout guards — now ask countGlobalUserAdmins, which counts who still holds
// the recovery permission rather than who has an 'admin' row. Removed rather
// than deprecated: a function that answers "how many admins" with a role count
// is exactly the thing the next lockout guard would reach for.

// --- Personal API tokens (Claude connector / integrations) --------------------

export interface ApiToken {
  id: number;
  name: string;
  prefix: string;
  scopes: string[];
  created_at: string;
  last_used_at: string | null;
  /** When it stops working (1.20.27); null: no expiry. */
  expires_at: string | null;
}

export const API_TOKEN_SCOPES = ["read", "write"] as const;

/**
 * How long a new personal token lasts (1.20.27, security review H4): one of
 * these numbers of days, 90 by default. `null` (no expiry) is for
 * administrators only (account/tokens route); tokens made before 1.20.27
 * keep working and show "No expiry".
 */
export const API_TOKEN_DAYS = [30, 90, 365] as const;
export const API_TOKEN_DEFAULT_DAYS = 90;

function hashApiToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

/** Mint a token for a user. The raw value is returned ONCE and never stored. */
export async function createApiToken(
  userId: number,
  name: string,
  scopes: string[] = ["read", "write"],
  /** Days until it expires (1.20.27); null: no expiry. */
  days: number | null = API_TOKEN_DEFAULT_DAYS
): Promise<{ token: string; record: ApiToken }> {
  const clean = [...new Set(scopes.filter((s) => (API_TOKEN_SCOPES as readonly string[]).includes(s)))];
  const finalScopes = clean.length ? clean : ["read"];
  const raw = "cdk_" + randomBytes(24).toString("base64url");
  const prefix = raw.slice(0, 12) + "…";
  const r = await q<{ id: number; created_at: string; expires_at: string | null }>(
    `INSERT INTO api_tokens (user_id, name, token_hash, prefix, scopes, expires_at)
     VALUES ($1,$2,$3,$4,$5, CASE WHEN $6::int IS NULL THEN NULL ELSE now() + make_interval(days => $6::int) END)
     RETURNING id, created_at, expires_at`,
    [userId, name.trim().slice(0, 60) || "token", hashApiToken(raw), prefix, JSON.stringify(finalScopes), days]
  );
  return {
    token: raw,
    record: {
      id: r[0].id,
      name,
      prefix,
      scopes: finalScopes,
      created_at: r[0].created_at,
      last_used_at: null,
      expires_at: r[0].expires_at,
    },
  };
}

export async function listApiTokens(userId: number): Promise<ApiToken[]> {
  return q(
    `SELECT id, name, prefix, scopes, created_at, last_used_at, expires_at FROM api_tokens
     WHERE user_id = $1 ORDER BY created_at DESC`,
    [userId]
  );
}

/** Every account's personal tokens and connector grants (1.20.27: Settings → Sign-in security). */
export interface CredentialRow {
  kind: "token" | "connector";
  /** api_tokens.id for a token; the client_id for a connector grant. */
  id: string;
  user_id: number;
  username: string;
  user_name: string;
  /** The owner's role (second review, Low: revoking needs a higher one, unless you are an administrator). */
  user_role: Role;
  name: string;
  prefix: string;
  scopes: string[];
  created_at: string;
  last_used_at: string | null;
  expires_at: string | null;
}

export async function listAllBearerCredentials(): Promise<CredentialRow[]> {
  const tokens = await q<CredentialRow>(
    `SELECT 'token' AS kind, t.id::text AS id, t.user_id, u.username, u.name AS user_name, u.role AS user_role, t.name, t.prefix, t.scopes,
            t.created_at, t.last_used_at, t.expires_at
       FROM api_tokens t JOIN users u ON u.id = t.user_id
      ORDER BY t.created_at DESC
      LIMIT 2000`
  );
  const grants = await q<CredentialRow>(
    `SELECT 'connector' AS kind, t.client_id AS id, t.user_id, u.username, u.name AS user_name, u.role AS user_role, c.name, '' AS prefix,
            '["read","write"]'::jsonb AS scopes, min(t.grant_started_at) AS created_at, max(t.last_used_at) AS last_used_at,
            min(t.grant_started_at) + make_interval(days => ${OAUTH_GRANT_MAX_DAYS}) AS expires_at
       FROM oauth_tokens t JOIN users u ON u.id = t.user_id JOIN oauth_clients c ON c.client_id = t.client_id
      GROUP BY t.client_id, t.user_id, u.username, u.name, u.role, c.name
      ORDER BY min(t.grant_started_at) DESC
      LIMIT 2000`
  );
  return [...tokens, ...grants].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
}

/** An administrator revokes any account's token (1.20.27). Answers the token's owner and name, or null. */
/** Who owns API token `id` (1.20.27: the revoke checks the owner's role first). */
export async function apiTokenOwner(id: number): Promise<number | null> {
  const r = await q<{ user_id: number }>("SELECT user_id FROM api_tokens WHERE id = $1", [id]);
  return r[0]?.user_id ?? null;
}

export async function adminDeleteApiToken(id: number): Promise<{ user_id: number; username: string; name: string } | null> {
  const r = await q<{ user_id: number; name: string }>("DELETE FROM api_tokens WHERE id = $1 RETURNING user_id, name", [id]);
  if (!r[0]) return null;
  const u = await q<{ username: string }>("SELECT username FROM users WHERE id = $1", [r[0].user_id]);
  return { user_id: r[0].user_id, username: u[0]?.username ?? "", name: r[0].name };
}

export async function deleteApiToken(userId: number, id: number): Promise<boolean> {
  const res = await pool().query("DELETE FROM api_tokens WHERE id = $1 AND user_id = $2", [
    id,
    userId,
  ]);
  return (res.rowCount ?? 0) > 0;
}

/** Resolve a raw bearer token to its (active) user, updating last_used_at. */
export async function getUserByApiToken(
  raw: string
): Promise<(User & { token_scopes: string[]; token_never_expires: boolean }) | undefined> {
  if (!raw.startsWith("cdk_")) return undefined;
  const rows = await q<User & { token_id: number; token_scopes: string[]; token_never_expires: boolean }>(
    `SELECT ${USER_COLUMNS
      .split(",")
      .map((c) => "u." + c.trim())
      .join(", ")}, t.id AS token_id, t.scopes AS token_scopes, t.expires_at IS NULL AS token_never_expires
     FROM api_tokens t JOIN users u ON u.id = t.user_id
     WHERE t.token_hash = $1 AND u.status = 'active' AND (t.expires_at IS NULL OR t.expires_at > now())`,
    [hashApiToken(raw)]
  );
  const hit = rows[0];
  if (!hit) return undefined;
  // Fire-and-forget freshness stamp; not worth failing the request over.
  q("UPDATE api_tokens SET last_used_at = now() WHERE id = $1", [hit.token_id]).catch(() => {});
  const { token_id: _ignored, ...user } = hit;
  return user as User & { token_scopes: string[]; token_never_expires: boolean };
}

// --- OAuth (MCP connector authorization server) --------------------------------

const ACCESS_TTL_MS = 60 * 60 * 1000; // 1h — clients refresh silently
const CODE_TTL_MS = 10 * 60 * 1000;
/**
 * A connector grant's absolute lifetime (1.20.27, security review H4): its
 * refresh token rotates on every use, but the grant it belongs to ends this
 * many days after it was approved, and the person approves again.
 */
export const OAUTH_GRANT_MAX_DAYS = 90;
/** An unused client registration is forgotten after this long (runDbMaintenance, 1.20.27). */
export const OAUTH_CLIENT_UNUSED_HOURS = 24;

export interface OAuthClient {
  client_id: string;
  name: string;
  redirect_uris: string[];
}

export async function registerOAuthClient(name: string, redirectUris: string[]): Promise<OAuthClient> {
  const clientId = "cdc_" + randomBytes(16).toString("base64url");
  await q("INSERT INTO oauth_clients (client_id, name, redirect_uris) VALUES ($1,$2,$3)", [
    clientId,
    name.slice(0, 100),
    JSON.stringify(redirectUris),
  ]);
  return { client_id: clientId, name, redirect_uris: redirectUris };
}

export async function getOAuthClient(clientId: string): Promise<OAuthClient | undefined> {
  const r = (
    await q<{ client_id: string; name: string; redirect_uris: string[] }>(
      "SELECT client_id, name, redirect_uris FROM oauth_clients WHERE client_id = $1",
      [clientId]
    )
  )[0];
  return r ? { ...r, redirect_uris: r.redirect_uris ?? [] } : undefined;
}

export async function createOAuthCode(input: {
  clientId: string;
  userId: number;
  redirectUri: string;
  codeChallenge: string;
}): Promise<string> {
  const code = "cda_" + randomBytes(24).toString("base64url");
  await q(
    `INSERT INTO oauth_codes (code_hash, client_id, user_id, redirect_uri, code_challenge, expires_at)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [
      hashApiToken(code),
      input.clientId,
      input.userId,
      input.redirectUri,
      input.codeChallenge,
      new Date(Date.now() + CODE_TTL_MS).toISOString(),
    ]
  );
  return code;
}

/** Fetch-and-delete: an auth code is single-use, expired or not. */
export async function consumeOAuthCode(code: string): Promise<
  { client_id: string; user_id: number; redirect_uri: string; code_challenge: string } | undefined
> {
  const rows = await q<any>(
    `DELETE FROM oauth_codes WHERE code_hash = $1
     RETURNING client_id, user_id, redirect_uri, code_challenge, expires_at`,
    [hashApiToken(code)]
  );
  const r = rows[0];
  if (!r || new Date(r.expires_at).getTime() < Date.now()) return undefined;
  return r;
}

export async function createOAuthTokens(
  clientId: string,
  userId: number,
  /** When the grant was approved (a refresh carries it over); now for a new grant. */
  grantStartedAt?: string | Date
): Promise<{ accessToken: string; refreshToken: string; expiresIn: number }> {
  const access = "cdo_" + randomBytes(24).toString("base64url");
  const refresh = "cdr_" + randomBytes(24).toString("base64url");
  await q(
    `INSERT INTO oauth_tokens (client_id, user_id, access_hash, refresh_hash, access_expires_at, grant_started_at)
     VALUES ($1,$2,$3,$4,$5, COALESCE($6::timestamptz, now()))`,
    [
      clientId,
      userId,
      hashApiToken(access),
      hashApiToken(refresh),
      new Date(Date.now() + ACCESS_TTL_MS).toISOString(),
      grantStartedAt ? new Date(grantStartedAt).toISOString() : null,
    ]
  );
  return { accessToken: access, refreshToken: refresh, expiresIn: ACCESS_TTL_MS / 1000 };
}

/**
 * Refresh-token rotation: the old pair dies, a fresh pair is issued.
 *
 * 1.20.27: `clientId`, when the request names one, must be the token's
 * own, checked inside the DELETE (security review L4): a request with
 * another client's id changes nothing and the real client's token keeps
 * working. A grant past its absolute lifetime (OAUTH_GRANT_MAX_DAYS) is
 * deleted and refused, and so is one whose account is no longer active.
 */
export async function rotateOAuthTokens(
  refreshToken: string,
  clientId?: string | null
): Promise<{ accessToken: string; refreshToken: string; expiresIn: number; clientId: string } | undefined> {
  const rows = await q<{ client_id: string; user_id: number; grant_started_at: string; expired: boolean; active: boolean }>(
    `DELETE FROM oauth_tokens t WHERE t.refresh_hash = $1 AND ($2::text IS NULL OR t.client_id = $2::text)
     RETURNING t.client_id, t.user_id, t.grant_started_at,
               t.grant_started_at < now() - make_interval(days => ${OAUTH_GRANT_MAX_DAYS}) AS expired,
               EXISTS (SELECT 1 FROM users u WHERE u.id = t.user_id AND u.status = 'active') AS active`,
    [hashApiToken(refreshToken), clientId || null]
  );
  const r = rows[0];
  if (!r || r.expired || !r.active) return undefined;
  const fresh = await createOAuthTokens(r.client_id, r.user_id, r.grant_started_at);
  return { ...fresh, clientId: r.client_id };
}

/** Resolve an OAuth access token to its (active) user. */
export async function getUserByOAuthToken(raw: string): Promise<User | undefined> {
  if (!raw.startsWith("cdo_")) return undefined;
  const rows = await q<User & { token_id: number; access_expires_at: string }>(
    `SELECT ${USER_COLUMNS.split(",").map((c) => "u." + c.trim()).join(", ")},
            t.id AS token_id, t.access_expires_at
     FROM oauth_tokens t JOIN users u ON u.id = t.user_id
     WHERE t.access_hash = $1 AND u.status = 'active'
       AND t.grant_started_at > now() - make_interval(days => ${OAUTH_GRANT_MAX_DAYS})`,
    [hashApiToken(raw)]
  );
  const hit = rows[0];
  if (!hit || new Date(hit.access_expires_at).getTime() < Date.now()) return undefined;
  q("UPDATE oauth_tokens SET last_used_at = now() WHERE id = $1", [hit.token_id]).catch(() => {});
  const { token_id: _t, access_expires_at: _e, ...user } = hit;
  return user as User;
}

/** A user's connected OAuth apps (grouped by client) for the account page. */
export async function listOAuthGrants(
  userId: number
): Promise<{ client_id: string; name: string; created_at: string; last_used_at: string | null }[]> {
  return q(
    `SELECT t.client_id, c.name, min(t.created_at) AS created_at, max(t.last_used_at) AS last_used_at
     FROM oauth_tokens t JOIN oauth_clients c ON c.client_id = t.client_id
     WHERE t.user_id = $1 GROUP BY t.client_id, c.name ORDER BY min(t.created_at) DESC`,
    [userId]
  );
}

/** How many clients registered in the last hour (1.20.27: registration is limited in total as well as per address). */
export async function countRecentOAuthClients(): Promise<number> {
  const r = await q<{ n: number }>("SELECT count(*)::int AS n FROM oauth_clients WHERE created_at > now() - interval '1 hour'");
  return r[0]?.n ?? 0;
}

export async function revokeOAuthGrant(userId: number, clientId: string): Promise<boolean> {
  const res = await pool().query("DELETE FROM oauth_tokens WHERE user_id = $1 AND client_id = $2", [
    userId,
    clientId,
  ]);
  return (res.rowCount ?? 0) > 0;
}

// --- Groups & space access ------------------------------------------------------

export interface Group {
  id: number;
  name: string;
  source: string; // "manual" | "entra"
  external_id: string | null;
  created_at: string;
  last_synced_at: string | null;
}

export async function listGroups(): Promise<(Group & { member_count: number; space_count: number })[]> {
  return q(`
    SELECT g.*,
      (SELECT COUNT(*) FROM group_members gm WHERE gm.group_id = g.id)::int AS member_count,
      (SELECT COUNT(*) FROM (${GRANT_SUBJECTS("space.member")}) sub
        WHERE sub.group_id = g.id)::int AS space_count
    FROM groups g ORDER BY g.name`);
}

export async function getGroup(id: number): Promise<Group | undefined> {
  return (await q<Group>("SELECT * FROM groups WHERE id = $1", [id]))[0];
}

export async function createGroup(input: {
  name: string;
  source?: string;
  externalId?: string | null;
}): Promise<Group> {
  const r = await q<{ id: number }>(
    "INSERT INTO groups (name, source, external_id) VALUES ($1,$2,$3) RETURNING id",
    [input.name.slice(0, 80), input.source ?? "manual", input.externalId ?? null]
  );
  return (await getGroup(r[0].id))!;
}

export async function renameGroup(id: number, name: string): Promise<void> {
  await q("UPDATE groups SET name = $1 WHERE id = $2", [name.slice(0, 80), id]);
}

export async function deleteGroup(id: number): Promise<boolean> {
  // Handbooks 1.18.0: the policies the group reaches (its rules, its
  // private spaces, the published handbooks whose audience names it) are
  // captured first — the grants and handbook audience rows that name the
  // group cascade with it — and reconciled once it is gone, so a handbook
  // whose only audience group this was stops asking its readers now rather
  // than at the next hourly sweep.
  const affected = (await q<{ id: number }>(GROUP_POLICIES_SQL, [String(id), id])).map((d) => d.id);
  const res = await pool().query("DELETE FROM groups WHERE id = $1", [id]);
  if ((res.rowCount ?? 0) > 0 && affected.length > 0) {
    await reconcilePoliciesForDocuments(affected, { narrowing: "left_group" }).catch((e) =>
      console.error("[ack] could not reconcile the deleted group's policies:", e)
    );
  }
  return (res.rowCount ?? 0) > 0;
}

export async function listGroupMembers(groupId: number): Promise<User[]> {
  return q(
    `SELECT ${USER_COLUMNS.split(",").map((c) => "u." + c.trim()).join(", ")}
     FROM group_members gm JOIN users u ON u.id = gm.user_id
     WHERE gm.group_id = $1 ORDER BY u.name, u.username`,
    [groupId]
  );
}

export async function addGroupMember(groupId: number, userId: number): Promise<void> {
  await q(
    "INSERT INTO group_members (group_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING",
    [groupId, userId]
  );
  // The policies the group reaches (a group rule, a private space) follow (D1).
  await reconcilePoliciesForGroup(groupId).catch((e) => console.error("[ack] could not reconcile the group's policies:", e));
}

export async function removeGroupMember(groupId: number, userId: number): Promise<void> {
  await q("DELETE FROM group_members WHERE group_id = $1 AND user_id = $2", [groupId, userId]);
  await reconcilePoliciesForGroup(groupId).catch((e) => console.error("[ack] could not reconcile the group's policies:", e));
}

/** Replace a group's membership wholesale (used by the Entra sync). */
export async function setGroupMembers(groupId: number, userIds: number[]): Promise<void> {
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM group_members WHERE group_id = $1", [groupId]);
    for (const uid of userIds) {
      await client.query(
        "INSERT INTO group_members (group_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING",
        [groupId, uid]
      );
    }
    await client.query("UPDATE groups SET last_synced_at = now() WHERE id = $1", [groupId]);
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
  // After the commit, never inside it: the membership stands whatever the
  // audiences do. The counts feed the sync report (drainAudienceSyncTally).
  await reconcilePoliciesForGroup(groupId).catch((e) => console.error("[ack] could not reconcile the group's policies:", e));
}

// --- Per-space grants ------------------------------------------------------------
//
// Space membership and per-space edit rights are role assignments at space
// scope (0.99). They used to be rows in `space_groups`, `space_editors` and
// `space_editor_groups`; those tables are migrated once at boot and then never
// read again. See migrateSpaceGrantsToAssignments for why they still exist.
//
// Everything below goes through these two fragments rather than hand-rolling
// the join, because the join is the part that is easy to get subtly wrong: a
// grant reaches a user either directly or through any group they belong to,
// and it only counts when scoped to the space in question.

/** Subjects holding `permission` on a space, as a subquery over role_assignments. */
const GRANT_SUBJECTS = (permission: string) => `
  SELECT ra.space_id, ra.user_id, ra.group_id
    FROM role_assignments ra
    JOIN role_permissions rp ON rp.role_id = ra.role_id AND rp.permission = '${permission}'
   WHERE ra.scope_type = 'space' AND ra.space_id IS NOT NULL`;

/**
 * SQL predicate: does the user in column `userCol` hold `permission` on the
 * space in column `spaceCol`? Both arguments are column references written by
 * this module — never user input.
 */
const HOLDS_ON_SPACE = (permission: string, spaceCol: string, userCol: string) => `
  EXISTS (
    SELECT 1 FROM (${GRANT_SUBJECTS(permission)}) g
     WHERE g.space_id = ${spaceCol}
       AND (g.user_id = ${userCol}
            OR g.group_id IN (SELECT gm.group_id FROM group_members gm WHERE gm.user_id = ${userCol}))
  )`;

/**
 * SQL predicate: does the user in column `userCol` hold `permission` globally?
 *
 * The counterpart to HOLDS_ON_SPACE, and the SQL half of the 1.0 port. These
 * queries pick an audience rather than gate a request — who is notified, who is
 * expected to acknowledge a policy, who may be reached for review — and every
 * one of them spelled the admin bypass `u.role = 'admin'`. That is the last
 * place the ladder decided anything: a custom role holding `space.read_all`
 * could open a private space in the app and still be left out of its
 * notifications, and no permission check anywhere would show it.
 */
const HOLDS_GLOBALLY = (permission: string, userCol: string) => `
  EXISTS (
    SELECT 1 FROM role_assignments ra
      JOIN role_permissions rp ON rp.role_id = ra.role_id AND rp.permission = '${permission}'
     WHERE ra.scope_type = 'global'
       AND (ra.user_id = ${userCol}
            OR ra.group_id IN (SELECT gm.group_id FROM group_members gm WHERE gm.user_id = ${userCol}))
  )`;

/** Active people who hold a permission for the whole workspace, for a notice; without the one it is about. */
export async function listHoldersOf(permission: import("./permissions").PermissionKey, excludeUserId = 0): Promise<number[]> {
  const rows = await q<{ id: number }>(
    `SELECT u.id FROM users u WHERE u.status = 'active' AND u.id <> $1 AND ${HOLDS_GLOBALLY(permission, "u.id")} ORDER BY u.id`,
    [excludeUserId]
  );
  return rows.map((r) => r.id);
}

/**
 * The spaces a user may read, as a subquery. `userParam` is a placeholder this
 * module or its caller controls (`$1`, `u.id`, …) — never user input.
 *
 * Exported because the weekly digest needs the same set inline, and a second
 * hand-written copy of this join is how the digest and the app end up
 * disagreeing about who can see a private space.
 *
 * The `space.read_all` arm is 1.0: spaceScopeFor has always had it, this had
 * not, so someone who could see every private space in the app got a digest
 * covering only the public ones.
 */
export function readableSpaceIdsSql(userParam: string): string {
  return `SELECT s.id FROM spaces s WHERE s.visibility IN ('public', 'internal')
          UNION
          SELECT s.id FROM spaces s WHERE ${HOLDS_GLOBALLY("space.read_all", userParam)}
          UNION
          SELECT g.space_id FROM (${GRANT_SUBJECTS("space.member")}) g
           WHERE g.user_id = ${userParam}
              OR g.group_id IN (SELECT gm.group_id FROM group_members gm
                                 WHERE gm.user_id = ${userParam})`;
}

/** space_id → granted group ids, for the whole workspace (admin UI). */
export async function listAllSpaceGroups(): Promise<Record<number, number[]>> {
  const rows = await q<{ space_id: number; group_id: number }>(
    `SELECT g.space_id, g.group_id FROM (${GRANT_SUBJECTS("space.member")}) g
      WHERE g.group_id IS NOT NULL ORDER BY g.space_id`
  );
  const map: Record<number, number[]> = {};
  for (const r of rows) (map[r.space_id] ??= []).push(r.group_id);
  return map;
}

export async function getSpaceGroupIds(spaceId: number): Promise<number[]> {
  return (
    await q<{ group_id: number }>(
      `SELECT g.group_id FROM (${GRANT_SUBJECTS("space.member")}) g
        WHERE g.space_id = $1 AND g.group_id IS NOT NULL`,
      [spaceId]
    )
  ).map((r) => r.group_id);
}

/**
 * Replace a space's granted groups.
 *
 * Scoped to *group* assignments of the seeded role: a user granted membership
 * directly, or a group granted it through a custom role, is not this screen's
 * to remove. The old table could not express either, so "delete every row for
 * this space" was safe there and would be a silent revocation here.
 */
export async function setSpaceGroups(spaceId: number, groupIds: number[]): Promise<void> {
  await setSpaceRoleGroups(spaceId, groupIds, "space-member");
}

/**
 * Who holds what this seeded role stands for on the space through another
 * role only (1.34.0). The space's form lists them, so saving it for any other
 * reason would hand them the seeded role too, which since 1.34.0 is fuller
 * than a custom role may have been written to be.
 */
async function heldAnotherWay(client: import("pg").PoolClient, spaceId: number, roleKey: string, subject: "user_id" | "group_id"): Promise<Set<number>> {
  const { rows } = await client.query<{ id: number }>(
    `SELECT ra.${subject} AS id
       FROM role_assignments ra JOIN roles r ON r.id = ra.role_id
       JOIN role_permissions rp ON rp.role_id = r.id AND rp.permission = replace($2, '-', '.')
      WHERE ra.scope_type = 'space' AND ra.space_id = $1 AND ra.${subject} IS NOT NULL
      GROUP BY ra.${subject} HAVING bool_and(r.key IS DISTINCT FROM $2)`,
    [spaceId, roleKey]
  );
  return new Set(rows.map((r) => r.id));
}

/** Replace the space-scoped group assignments of one seeded role. */
async function setSpaceRoleGroups(spaceId: number, groupIds: number[], roleKey: string) {
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    const already = await heldAnotherWay(client, spaceId, roleKey, "group_id");
    await client.query(
      `DELETE FROM role_assignments ra USING roles r
        WHERE ra.role_id = r.id AND r.key = $2
          AND ra.scope_type = 'space' AND ra.space_id = $1 AND ra.group_id IS NOT NULL`,
      [spaceId, roleKey]
    );
    for (const gid of groupIds) {
      if (already.has(gid)) continue;
      await client.query(
        `INSERT INTO role_assignments (role_id, group_id, scope_type, space_id)
         SELECT r.id, $2, 'space', $1 FROM roles r WHERE r.key = $3
         ON CONFLICT DO NOTHING`,
        [spaceId, gid, roleKey]
      );
    }
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
  // Who can see a private space changed: its policies' audiences follow (D1).
  if (roleKey === "space-member") {
    await reconcilePoliciesForSpace(spaceId).catch((e) => console.error("[ack] could not reconcile the space's policies:", e));
  }
}

/** Replace the space-scoped user assignments of one seeded role. */
async function setSpaceRoleUsers(spaceId: number, userIds: number[], roleKey: string) {
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    const already = await heldAnotherWay(client, spaceId, roleKey, "user_id");
    await client.query(
      `DELETE FROM role_assignments ra USING roles r
        WHERE ra.role_id = r.id AND r.key = $2
          AND ra.scope_type = 'space' AND ra.space_id = $1 AND ra.user_id IS NOT NULL`,
      [spaceId, roleKey]
    );
    for (const uid of userIds) {
      if (already.has(uid)) continue;
      await client.query(
        `INSERT INTO role_assignments (role_id, user_id, scope_type, space_id)
         SELECT r.id, $2, 'space', $1 FROM roles r WHERE r.key = $3
         ON CONFLICT DO NOTHING`,
        [spaceId, uid, roleKey]
      );
    }
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
  if (roleKey === "space-member") {
    await reconcilePoliciesForSpace(spaceId).catch((e) => console.error("[ack] could not reconcile the space's policies:", e));
  }
}

// --- Per-space edit rights -------------------------------------------------------

export async function getSpaceEditorUserIds(spaceId: number): Promise<number[]> {
  return (
    await q<{ user_id: number }>(
      `SELECT g.user_id FROM (${GRANT_SUBJECTS("space.author")}) g
        WHERE g.space_id = $1 AND g.user_id IS NOT NULL`,
      [spaceId]
    )
  ).map((r) => r.user_id);
}

export async function getSpaceEditorGroupIds(spaceId: number): Promise<number[]> {
  return (
    await q<{ group_id: number }>(
      `SELECT g.group_id FROM (${GRANT_SUBJECTS("space.author")}) g
        WHERE g.space_id = $1 AND g.group_id IS NOT NULL`,
      [spaceId]
    )
  ).map((r) => r.group_id);
}

export async function setSpaceEditors(spaceId: number, userIds: number[]): Promise<void> {
  await setSpaceRoleUsers(spaceId, userIds, "space-author");
}

export async function setSpaceEditorGroups(spaceId: number, groupIds: number[]): Promise<void> {
  await setSpaceRoleGroups(spaceId, groupIds, "space-author");
}

/** All edit grants at once, for the admin spaces screen. */
export async function listAllSpaceEditorGrants(): Promise<{
  users: Record<number, number[]>;
  groups: Record<number, number[]>;
}> {
  const [u, g] = await Promise.all([
    q<{ space_id: number; user_id: number }>(
      `SELECT g.space_id, g.user_id FROM (${GRANT_SUBJECTS("space.author")}) g
        WHERE g.user_id IS NOT NULL`
    ),
    q<{ space_id: number; group_id: number }>(
      `SELECT g.space_id, g.group_id FROM (${GRANT_SUBJECTS("space.author")}) g
        WHERE g.group_id IS NOT NULL`
    ),
  ]);
  const users: Record<number, number[]> = {};
  const groups: Record<number, number[]> = {};
  for (const r of u) (users[r.space_id] ??= []).push(r.user_id);
  for (const r of g) (groups[r.space_id] ??= []).push(r.group_id);
  return { users, groups };
}

/**
 * Whether the user may author in the space under per-space rules: true when
 * the space has no grants at all (unrestricted), or the user is granted
 * directly or via a group. Role and visibility are checked by the caller.
 *
 * The "no grants at all means anyone" arm is deliberately preserved from the
 * `space_editors` era (0.99). It reads oddly against role assignments, where
 * absence of a grant normally means no access — and it carries a real edge:
 * removing a space's last editor does not lock the space down, it re-opens it
 * to every editor. That is how per-space rights have behaved since 0.23, and
 * changing it is a policy decision, not a side effect of moving where the rows
 * live. Note it only bites at all when the org-level `editors_edit_all` switch
 * is off; with the default on, callers never reach here.
 */
export async function spaceEditGrantAllows(spaceId: number, userId: number): Promise<boolean> {
  const rows = await q<{ ok: boolean }>(
    `SELECT (
       NOT EXISTS (SELECT 1 FROM (${GRANT_SUBJECTS("space.author")}) g WHERE g.space_id = $1)
       OR ${HOLDS_ON_SPACE("space.author", "$1", "$2")}
     ) AS ok`,
    [spaceId, userId]
  );
  return rows[0]?.ok ?? false;
}

/** Space ids the user may author in under per-space rules (unrestricted ∪ granted). */
export async function editGrantedSpaceIdsFor(userId: number): Promise<number[]> {
  const rows = await q<{ id: number }>(
    `SELECT s.id FROM spaces s
      WHERE NOT EXISTS (SELECT 1 FROM (${GRANT_SUBJECTS("space.author")}) g WHERE g.space_id = s.id)
     UNION
     SELECT g.space_id FROM (${GRANT_SUBJECTS("space.author")}) g
      WHERE g.user_id = $1
         OR g.group_id IN (SELECT gm.group_id FROM group_members gm WHERE gm.user_id = $1)`,
    [userId]
  );
  return rows.map((r) => r.id);
}

/**
 * The space ids a user may see: every public space plus private spaces where
 * one of their groups is granted. Admins bypass (callers use "all").
 */
export async function accessibleSpaceIdsFor(userId: number): Promise<number[]> {
  const rows = await q<{ id: number }>(
    readableSpaceIdsSql("$1"),
    [userId]
  );
  return rows.map((r) => r.id);
}

/**
 * Spaces exposed on the anonymous public site (visibility 'public').
 *
 * This is the scope resolver for the anonymous principal — the counterpart to
 * spaceScopeFor() for someone with no account — so it returns a real
 * SpaceScope rather than a bare id list that a caller would have to brand.
 */
export async function publicSpaceScope(): Promise<SpaceScope> {
  const rows = await q<{ id: number }>("SELECT id FROM spaces WHERE visibility = 'public'");
  return asScope(rows.map((r) => r.id));
}

/**
 * Public spaces with their *published* doc counts, for the public landing
 * (and the admin's preview of it). Counted as the anonymous reader sees
 * them (publicDocumentSql): a retired or handbook-only document is not on the
 * public site, so it is not counted either.
 */
export async function listPublicSpaces(): Promise<(Space & { doc_count: number })[]> {
  const params: unknown[] = [];
  const shown = handbookFilterSql("d", FIND_PUBLIC_SITE, params);
  return q(
    `SELECT s.*, (SELECT COUNT(*)::int FROM documents d
       WHERE d.space_id = s.id${shown}) AS doc_count
     FROM spaces s WHERE s.visibility = 'public' ORDER BY s.name`,
    params
  );
}

// --- Account ↔ directory linking & space subscriptions ---------------------------

/**
 * Link unlinked users to directory entries — by SSO external id first, then
 * by email. Returns how many links were created. Idempotent; never relinks.
 * The email must be one its owner did not set and no other account has
 * (1.16.0), the rule SSO linking and group sync follow.
 */
export async function autoLinkUsersToDirectory(): Promise<number> {
  const res = await pool().query(
    `UPDATE users u SET directory_person_id = p.id
     FROM directory_people p
     WHERE u.directory_person_id IS NULL AND p.hidden = 0
       AND (
         (u.external_id IS NOT NULL AND u.external_id <> '' AND u.external_id = p.external_id)
         OR (u.email <> '' AND u.email_self_set = 0 AND lower(u.email) = lower(p.email)
             AND NOT EXISTS (SELECT 1 FROM users o WHERE o.id <> u.id AND lower(o.email) = lower(u.email)))
       )`
  );
  return res.rowCount ?? 0;
}

export async function setUserDirectoryPerson(userId: number, personId: number | null): Promise<void> {
  await q("UPDATE users SET directory_person_id = $1 WHERE id = $2", [personId, userId]);
}

export async function setEmailNotifications(userId: number, on: boolean): Promise<void> {
  await q("UPDATE users SET email_notifications = $1 WHERE id = $2", [on ? 1 : 0, userId]);
}

export async function setNotifyWebhookUrl(userId: number, url: string): Promise<void> {
  await q("UPDATE users SET notify_webhook_url = $1 WHERE id = $2", [url, userId]);
}

// --- Notification inbox (the bell) -----------------------------------------

export interface Notification {
  id: number;
  kind: string;
  title: string;
  body: string;
  link: string;
  actor_name: string;
  created_at: string;
  read_at: string | null;
}

/**
 * Bulk-insert one notification row per recipient. An id whose account is
 * gone by now is skipped, not a failed batch: the join reads the statement's
 * snapshot and the foreign-key check the latest commit, so a deletion that
 * lands between the two fails once with 23503 and the second attempt sees it.
 */
export async function insertNotifications(
  userIds: number[],
  n: { kind: string; title: string; body?: string; link?: string; actor_name?: string }
): Promise<void> {
  if (userIds.length === 0) return;
  for (let attempt = 0; ; attempt++) {
    try {
      await q(
        `INSERT INTO notifications (user_id, kind, title, body, link, actor_name)
         SELECT u.id, $2, $3, $4, $5, $6 FROM unnest($1::int[]) AS uid JOIN users u ON u.id = uid`,
        [userIds, n.kind, n.title.slice(0, 300), (n.body || "").slice(0, 1000), n.link || "", n.actor_name || ""]
      );
      return;
    } catch (e) {
      if ((e as { code?: string } | null)?.code !== "23503" || attempt >= 3) throw e;
    }
  }
}

/** Newest first. `beforeId` pages older than a row the caller already has
 *  (the Notifications page's "Load older"); ids rise with time. */
export async function listNotificationsFor(
  userId: number,
  limit = 30,
  beforeId?: number,
  /** Only the ones not read yet (1.29.13). */
  unread = false
): Promise<Notification[]> {
  return q(
    `SELECT id, kind, title, body, link, actor_name, created_at, read_at
     FROM notifications WHERE user_id = $1 AND ($3::int IS NULL OR id < $3)${unread ? " AND read_at IS NULL" : ""}
     ORDER BY created_at DESC, id DESC LIMIT $2`,
    [userId, limit, beforeId ?? null]
  );
}

export async function unreadNotificationCount(userId: number): Promise<number> {
  return (
    await q<{ n: number }>(
      "SELECT COUNT(*)::int AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL",
      [userId]
    )
  )[0].n;
}

/** Mark one of the user's notifications read; no-op on others' rows. */
export async function markNotificationRead(userId: number, id: number): Promise<void> {
  await q(
    "UPDATE notifications SET read_at = now() WHERE id = $1 AND user_id = $2 AND read_at IS NULL",
    [id, userId]
  );
}

/** Keep one of the user's own for later (1.29.13); no-op on others' rows. */
export async function markNotificationUnread(userId: number, id: number): Promise<void> {
  await q("UPDATE notifications SET read_at = NULL WHERE id = $1 AND user_id = $2", [id, userId]);
}

export async function markAllNotificationsRead(userId: number): Promise<void> {
  await q("UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL", [
    userId,
  ]);
}

/**
 * Space subscribers as bare user ids — same audience as
 * listSubscriberRecipients minus the email-specific filters (the in-app
 * inbox doesn't care about email_notifications or a missing address).
 */
export async function listSubscriberIds(
  spaceId: number,
  excludeUserId: number
): Promise<number[]> {
  const rows = await q<{ id: number }>(
    `SELECT u.id FROM users u
     JOIN spaces s ON s.id = $1
     WHERE u.status = 'active' AND u.id <> $2
       AND (
         EXISTS (SELECT 1 FROM space_subscriptions ss
                 WHERE ss.space_id = $1 AND ss.user_id = u.id AND ss.state = 'subscribed')
         OR (
           EXISTS (SELECT 1 FROM space_subscription_groups sg
                   JOIN group_members gm ON gm.group_id = sg.group_id
                   WHERE sg.space_id = $1 AND gm.user_id = u.id)
           AND NOT EXISTS (SELECT 1 FROM space_subscriptions ss
                           WHERE ss.space_id = $1 AND ss.user_id = u.id AND ss.state = 'muted')
         )
       )
       AND (
         s.visibility IN ('public', 'internal')
         OR ${HOLDS_GLOBALLY("space.read_all", "u.id")}
         OR ${HOLDS_ON_SPACE("space.member", "$1", "u.id")}
       )`,
    [spaceId, excludeUserId]
  );
  return rows.map((r) => r.id);
}

/** Everyone (besides the author) who commented on a doc — reply audience. */
export async function listCommenterIds(docId: number, excludeUserId: number): Promise<number[]> {
  const rows = await q<{ user_id: number }>(
    `SELECT DISTINCT c.user_id FROM doc_comments c
     JOIN users u ON u.id = c.user_id AND u.status = 'active'
     WHERE c.document_id = $1 AND c.deleted_at IS NULL AND c.user_id <> $2`,
    [docId, excludeUserId]
  );
  return rows.map((r) => r.user_id);
}

/**
 * Active people who may review changes in the given space AND can see it.
 *
 * Both halves were role rungs until 1.0: `role IN ('approver','admin')` and
 * `role = 'admin'`. Reviewing is now a permission, and it can be held on one
 * space — so a space-scoped reviewer is finally in the audience for the space
 * they actually review.
 */
export async function listApproverIdsForSpace(
  spaceId: number,
  excludeUserId: number
): Promise<number[]> {
  const rows = await q<{ id: number }>(
    `SELECT u.id FROM users u
     JOIN spaces s ON s.id = $1
     WHERE u.status = 'active' AND u.id <> $2
       AND (
         ${HOLDS_GLOBALLY("change_request.read", "u.id")}
         OR ${HOLDS_ON_SPACE("change_request.read", "s.id", "u.id")}
       )
       AND (
         ${HOLDS_GLOBALLY("space.read_all", "u.id")}
         OR s.visibility <> 'private'
         OR ${HOLDS_ON_SPACE("space.member", "s.id", "u.id")}
       )`,
    [spaceId, excludeUserId]
  );
  return rows.map((r) => r.id);
}

export async function setWeeklyDigest(userId: number, on: boolean): Promise<void> {
  await q("UPDATE users SET weekly_digest = $1 WHERE id = $2", [on ? 1 : 0, userId]);
}

export async function getWeeklyDigest(userId: number): Promise<boolean> {
  const r = await q<{ weekly_digest: number }>(
    "SELECT weekly_digest FROM users WHERE id = $1",
    [userId]
  );
  return r[0]?.weekly_digest === 1;
}

export type SubscriptionState = "subscribed" | "muted" | null;

export async function getSubscriptionState(
  spaceId: number,
  userId: number
): Promise<{ state: SubscriptionState; viaGroup: boolean }> {
  const row = (
    await q<{ state: string }>(
      "SELECT state FROM space_subscriptions WHERE space_id = $1 AND user_id = $2",
      [spaceId, userId]
    )
  )[0];
  const via = (
    await q<{ n: number }>(
      `SELECT COUNT(*)::int AS n FROM space_subscription_groups sg
       JOIN group_members gm ON gm.group_id = sg.group_id
       WHERE sg.space_id = $1 AND gm.user_id = $2`,
      [spaceId, userId]
    )
  )[0];
  return { state: (row?.state as SubscriptionState) ?? null, viaGroup: via.n > 0 };
}

export async function setSubscriptionState(
  spaceId: number,
  userId: number,
  state: SubscriptionState
): Promise<void> {
  if (state === null) {
    await q("DELETE FROM space_subscriptions WHERE space_id = $1 AND user_id = $2", [spaceId, userId]);
  } else {
    await q(
      `INSERT INTO space_subscriptions (space_id, user_id, state) VALUES ($1,$2,$3)
       ON CONFLICT (space_id, user_id) DO UPDATE SET state = EXCLUDED.state`,
      [spaceId, userId, state]
    );
  }
}

/** A user's subscriptions (direct + via admin-assigned groups), for the account page. */
export async function listSubscriptionsForUser(
  userId: number
): Promise<{ space_id: number; name: string; slug: string; icon: string; state: SubscriptionState; via_group: boolean }[]> {
  return q(
    `SELECT s.id AS space_id, s.name, s.slug, s.icon, ss.state,
            EXISTS (
              SELECT 1 FROM space_subscription_groups sg
              JOIN group_members gm ON gm.group_id = sg.group_id
              WHERE sg.space_id = s.id AND gm.user_id = $1
            ) AS via_group
     FROM spaces s
     LEFT JOIN space_subscriptions ss ON ss.space_id = s.id AND ss.user_id = $1
     WHERE ss.state = 'subscribed'
        OR (ss.state IS DISTINCT FROM 'muted' AND EXISTS (
              SELECT 1 FROM space_subscription_groups sg
              JOIN group_members gm ON gm.group_id = sg.group_id
              WHERE sg.space_id = s.id AND gm.user_id = $1
            ))
        OR ss.state = 'muted'
     ORDER BY s.name`,
    [userId]
  );
}

export async function getSpaceSubscriptionGroupIds(spaceId: number): Promise<number[]> {
  return (
    await q<{ group_id: number }>(
      "SELECT group_id FROM space_subscription_groups WHERE space_id = $1",
      [spaceId]
    )
  ).map((r) => r.group_id);
}

export async function setSpaceSubscriptionGroups(spaceId: number, groupIds: number[]): Promise<void> {
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM space_subscription_groups WHERE space_id = $1", [spaceId]);
    for (const gid of groupIds) {
      await client.query(
        "INSERT INTO space_subscription_groups (space_id, group_id) VALUES ($1,$2) ON CONFLICT DO NOTHING",
        [spaceId, gid]
      );
    }
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

export async function listAllSpaceSubscriptionGroups(): Promise<Record<number, number[]>> {
  const rows = await q<{ space_id: number; group_id: number }>(
    "SELECT space_id, group_id FROM space_subscription_groups"
  );
  const map: Record<number, number[]> = {};
  for (const r of rows) (map[r.space_id] ??= []).push(r.group_id);
  return map;
}

/**
 * Who should be emailed about activity in a space: direct subscribers plus
 * members of admin-subscribed groups, minus mutes — restricted to active
 * accounts with an email, the personal master switch on, and (crucially)
 * permission to see the space. The actor is excluded.
 */
export async function listSubscriberRecipients(
  spaceId: number,
  excludeUserId: number
): Promise<{ id: number; email: string; name: string }[]> {
  return q(
    `SELECT u.id, u.email, u.name
     FROM users u
     JOIN spaces s ON s.id = $1
     WHERE u.status = 'active' AND u.email <> '' AND u.email_notifications = 1
       AND u.id <> $2
       AND (
         EXISTS (SELECT 1 FROM space_subscriptions ss
                 WHERE ss.space_id = $1 AND ss.user_id = u.id AND ss.state = 'subscribed')
         OR (
           EXISTS (SELECT 1 FROM space_subscription_groups sg
                   JOIN group_members gm ON gm.group_id = sg.group_id
                   WHERE sg.space_id = $1 AND gm.user_id = u.id)
           AND NOT EXISTS (SELECT 1 FROM space_subscriptions ss
                           WHERE ss.space_id = $1 AND ss.user_id = u.id AND ss.state = 'muted')
         )
       )
       AND (
         s.visibility IN ('public', 'internal')
         OR ${HOLDS_GLOBALLY("space.read_all", "u.id")}
         OR ${HOLDS_ON_SPACE("space.member", "$1", "u.id")}
       )`,
    [spaceId, excludeUserId]
  );
}

// --- Policy acknowledgements (enterprise) ---------------------------------------

/**
 * The workspace's "When the text of a policy changes" (E4) and "Re-confirm
 * every" (G1) defaults. A dynamic import: lib/compliance-settings imports
 * this module, and a static import back would be a cycle. Unreadable
 * settings fall back to the column defaults ('ask', no cycle).
 */
async function workspaceAckDefaults(): Promise<{ edit_default: AckEditDefault; recert_months: number | null }> {
  try {
    const m = await import("./compliance-settings");
    const d = (await m.getComplianceSettings()).ack_defaults;
    return { edit_default: d.edit_default, recert_months: d.recert_months };
  } catch {
    return { edit_default: "ask", recert_months: null };
  }
}

/**
 * Switch the requirement on or off. Switching ON applies the workspace edit
 * default to a document that still carries the column default 'ask' (A5): a
 * document receives the workspace value the first time it is set to
 * required, and a per-document choice of 'material' or 'reset' survives a
 * later off-and-on. (An explicit 'ask' cannot be told from the default, so
 * it follows the workspace value again after a toggle; the popover shows
 * the result.) Pass `editDefault: null` to leave the column alone, or a
 * value to apply instead of the workspace's. Every caller of the old
 * two-argument form keeps working: the portal's Request and the shield both
 * reach this through requestAcknowledgement.
 *
 * 1.12.0 (G1): the switch-on that wins the claim also dates the policy
 * (ack_effective_at = today, kept once set) and, when the workspace has a
 * default interval and the document has none, starts its cycle
 * (ack_recert_months = the default, ack_next_recert_at = now + interval).
 * `recertMonths` works like `editDefault`: undefined reads the workspace,
 * null leaves the columns alone, a number applies instead.
 *
 * A policy with an interval of its own that is stopped and switched on
 * again keeps its next date, unless that date passed while it was off:
 * then the switch-on moves it to now + interval, the rule un-retire
 * applies (RECERT_NEXT_ON_RESUME), so the sweep does not fire a cycle at
 * the next tick on top of the request that just went out.
 *
 * A retired policy (G3, ack_retired_at set) never switches on here: the
 * WHERE refuses it and the call answers `switched_on: false` like a policy
 * that already requires confirmation. Un-retire (unretirePolicy) is the one
 * way back; the routes answer 409 before they get here.
 */
export async function setAckRequired(
  docId: number,
  required: boolean,
  opts: { editDefault?: AckEditDefault | null; recertMonths?: number | null; requestedBy?: number | null } = {}
): Promise<{ switched_on: boolean; edit_default: AckEditDefault }> {
  if (!required) {
    const r = await q<{ ack_edit_default: string }>(
      "UPDATE documents SET ack_required = 0 WHERE id = $1 RETURNING ack_edit_default",
      [docId]
    );
    return { switched_on: false, edit_default: editDefaultOf(r[0]) };
  }
  const workspace =
    opts.editDefault === undefined || opts.recertMonths === undefined ? await workspaceAckDefaults() : null;
  const apply = opts.editDefault === undefined ? workspace!.edit_default : opts.editDefault;
  const recert = opts.recertMonths === undefined ? workspace!.recert_months : opts.recertMonths;
  // The flip is the claim: `ack_required = 0` in the WHERE is re-checked
  // against the row as updated by a concurrent call (READ COMMITTED), so of
  // two simultaneous switch-ons exactly one gets a row back. A snapshot
  // subquery here would let both report switched_on.
  //
  // The next date's second WHEN is RECERT_NEXT_ON_RESUME's body: a stale
  // date on a policy with an interval moves out a whole interval.
  const r = await q<{ ack_edit_default: string }>(
    `UPDATE documents
     SET ack_required = 1,
         ack_edit_default = CASE
           WHEN ack_edit_default = 'ask' AND $2::text IS NOT NULL THEN $2::text
           ELSE ack_edit_default
         END,
         ack_effective_at = COALESCE(ack_effective_at, CURRENT_DATE),
         ack_next_recert_at = CASE
           WHEN ack_recert_months IS NULL AND $3::int IS NOT NULL THEN now() + make_interval(months => $3::int)
           WHEN ack_recert_months IS NOT NULL AND ack_next_recert_at <= now()
           THEN now() + make_interval(months => ack_recert_months)
           ELSE ack_next_recert_at
         END,
         ack_recert_months = COALESCE(ack_recert_months, $3::int)
     WHERE id = $1 AND ack_required = 0 AND ack_retired_at IS NULL
     RETURNING ack_edit_default`,
    [docId, apply, recert]
  );
  if (r[0]) {
    // The audience (D1, 1.13.0): the policy's settings row (space mode
    // unless it already had one) and a row for everyone its audience names,
    // in one transaction, so the first count after a switch-on is right.
    // Only the call that flipped the requirement does this; the loser of a
    // race changes nothing. `requestedBy` (the actor of the route or the
    // portal's Request) is the escalation's stand-in for a policy with no
    // owner (E2); the first requester is kept across a later switch-on.
    if (opts.requestedBy != null) {
      await q(
        `INSERT INTO policy_settings (document_id, requested_by, requested_at) VALUES ($1, $2, now())
         ON CONFLICT (document_id) DO UPDATE
           SET requested_by = COALESCE(policy_settings.requested_by, EXCLUDED.requested_by),
               requested_at = COALESCE(policy_settings.requested_at, EXCLUDED.requested_at)`,
        [docId, opts.requestedBy]
      );
    }
    await reconcilePolicyAssignments(null, docId, { auto: false, initial: true });
    return { switched_on: true, edit_default: editDefaultOf(r[0]) };
  }
  const cur = await q<{ ack_edit_default: string }>("SELECT ack_edit_default FROM documents WHERE id = $1", [docId]);
  return { switched_on: false, edit_default: editDefaultOf(cur[0]) };
}

/**
 * Set the per-document edit default (the popover's Select). Returns the
 * values before and after for the audit row, or null when the document is
 * gone. The value is validated by the caller (isAckEditDefault).
 */
export async function setAckEditDefault(
  docId: number,
  value: AckEditDefault
): Promise<{ from: AckEditDefault; to: AckEditDefault } | null> {
  const r = await q<{ before: string; after: string }>(
    `UPDATE documents d SET ack_edit_default = $2
     FROM (SELECT id, ack_edit_default AS before FROM documents WHERE id = $1) o
     WHERE d.id = o.id
     RETURNING o.before, d.ack_edit_default AS after`,
    [docId, value]
  );
  if (!r[0]) return null;
  return { from: editDefaultOf({ ack_edit_default: r[0].before }), to: editDefaultOf({ ack_edit_default: r[0].after }) };
}

// Users "eligible" for a doc's acknowledgement = active users who can see its
// space (public/internal, admins, or granted via a group on private spaces).
// Kept as fragments so the central compliance portal and the per-doc record
// count the same people.
/** ACK_VISIBILITY for the account `userExpr` (a placeholder or column this module writes, never input) against the space alias `s`. */
const ackVisibilitySql = (userExpr: string) => `(
    s.visibility IN ('public', 'internal')
    OR ${HOLDS_GLOBALLY("space.read_all", userExpr)}
    OR ${HOLDS_ON_SPACE("space.member", "s.id", userExpr)}
  )`;
const ACK_VISIBILITY = ackVisibilitySql("u.id");
const ACK_ELIGIBLE = `u.status = 'active' AND ${ACK_VISIBILITY}`;
// Handbooks 1.18.0: "handbook access opens its policies". A person in the
// audience of a PUBLISHED handbook that holds the published policy (alias
// d) reads it through the handbook whether or not they can open its space,
// so the policy may ask them to confirm it: ACK_DOC_VISIBILITY is the
// audience's ceiling (the reconcile, its user-scoped twin and the preview),
// and POST /api/documents/[id]/ack admits them through the same grant
// (lib/handbooks documentReadVia). Every rule still narrows within it.
//
// 1.18.3: the people these rows name are reached too. Every person-facing
// list (My policies, the sidebar badge, the dashboard, the nav gate) ORs
// the user-scoped twin of ACK_VIA_HANDBOOK (viaHandbookSql) into its space
// scope; every notice path (compliancePendingUsers, the Remind stamp, the
// team view, the dashboard's Team compliance) tests ACK_DOC_VISIBILITY; and
// a notice to someone who cannot open the space links into the handbook
// (ackHandbookRoutes, VIA_HANDBOOK_FIRST below) instead of the document
// page, so a notice still never links anyone to a page they cannot open.
// The arm is an EXISTS served by idx_handbook_items_doc, and the audience
// test checks only the handbook's owning space (1.18.0 D5).
const viaHandbookSql = (userExpr: string) => `EXISTS (
    SELECT 1 FROM handbook_items ahi JOIN handbooks ah ON ah.id = ahi.handbook_id
     WHERE ahi.document_id = d.id AND ah.status = 'published' AND d.status = 'published'
       AND ${handbookAudienceAdmitsSql("ah", userExpr)}
  )`;
const ACK_VIA_HANDBOOK = viaHandbookSql("u.id");
const ACK_DOC_VISIBILITY = `(${ACK_VISIBILITY} OR ${ACK_VIA_HANDBOOK})`;
/**
 * The handbook a person who reads the policy (alias d) only through
 * handbooks is sent to: of the PUBLISHED handbooks holding the published
 * policy whose audience admits `userExpr`, the one with the LOWEST id (the
 * oldest, so the link a person was given keeps pointing where it did when
 * a newer handbook takes the policy in too). `cols` picks what the scalar
 * subquery answers: `json_build_object('id', ah.id, 'title', ah.title)`
 * for the `via_handbook` field, `ah.title` for `via_handbook_title`, or
 * `ah.id`. NULL when no handbook admits them. The caller decides when the
 * question is asked at all: only for someone who cannot open the space
 * (the space path wins).
 */
const VIA_HANDBOOK_FIRST = (userExpr: string, cols: string) => `(
    SELECT ${cols} FROM handbook_items ahi JOIN handbooks ah ON ah.id = ahi.handbook_id
     WHERE ahi.document_id = d.id AND ah.status = 'published' AND d.status = 'published'
       AND ${handbookAudienceAdmitsSql("ah", userExpr)}
     ORDER BY ah.id LIMIT 1
  )`;
/** `via_handbook_title` over the aliases d, s and the account `userExpr`: the handbook's title when they cannot open the space, else NULL. */
const viaHandbookTitleSql = (userExpr: string) =>
  `CASE WHEN ${ackVisibilitySql(userExpr)} THEN NULL ELSE ${VIA_HANDBOOK_FIRST(userExpr, "ah.title")} END`;

/**
 * SQL twin of lib/handbooks managesOwner for the handbook alias `h` and the
 * account `viewerExpr`: handbook.manage held globally (a workspace
 * handbook), or held globally or on the owning space and that space is one
 * the viewer can read. The break-glass ladder (legacyAuthzEnforcement, read
 * here from the environment as that function does: lib/authz imports this
 * module) is an admin only, as managesOwner says.
 */
const managesHandbookSql = (h: string, viewerExpr: string): string => {
  if (process.env.COMPASSDOCS_AUTHZ_LEGACY === "1") {
    return `EXISTS (SELECT 1 FROM users hbm WHERE hbm.id = ${viewerExpr} AND hbm.role = 'admin')`;
  }
  return `(${HOLDS_GLOBALLY("handbook.manage", viewerExpr)} AND ${h}.space_id IS NULL
      OR ${h}.space_id IS NOT NULL
         AND (${HOLDS_GLOBALLY("handbook.manage", viewerExpr)} OR ${HOLDS_ON_SPACE("handbook.manage", `${h}.space_id`, viewerExpr)})
         AND EXISTS (
           SELECT 1 FROM spaces hbo
            WHERE hbo.id = ${h}.space_id
              AND (hbo.visibility IN ('public', 'internal')
                   OR ${HOLDS_GLOBALLY("space.read_all", viewerExpr)}
                   OR ${HOLDS_ON_SPACE("space.member", "hbo.id", viewerExpr)})))`;
};

/**
 * May the account `viewerExpr` see the handbook `h` by name? The rule
 * listHandbooks and readsRow apply (lib/handbooks): they manage its owner,
 * or it is published and its audience admits them. Callers that name the
 * handbook a MEMBER is asked through (VIA_HANDBOOK_FIRST) to someone else
 * test this first, so a lead, a roster reader or the programme never reads
 * the title of a handbook they cannot open (1.18.3).
 */
const handbookSeenBySql = (h: string, viewerExpr: string): string =>
  `(${h}.status = 'published' AND ${handbookAudienceAdmitsSql(h, viewerExpr)} OR ${managesHandbookSql(h, viewerExpr)})`;

/**
 * The handbook the member `userExpr` is asked through, as json
 * `{"id": …, "title": …}`, for the viewer `viewerExpr` (aliases d, s): NULL
 * when the member can open the space (the space path wins) or reads the
 * policy through no published handbook; otherwise the member's handbook
 * (VIA_HANDBOOK_FIRST) with its title only when the viewer may see it
 * (handbookSeenBySql), else a JSON null title. `viewerExpr` null names no
 * viewer (titles withheld); the member's own view passes their own
 * expression and keeps the title (they are in its audience by definition).
 * Readers take `->>'title'` for `via_handbook_title` and `IS NOT NULL` for
 * `asked_through_handbook`.
 */
const viaHandbookSeenSql = (userExpr: string, viewerExpr: string | null): string => {
  const title =
    viewerExpr === userExpr ? "ah.title" : viewerExpr === null ? "NULL::text" : `CASE WHEN ${handbookSeenBySql("ah", viewerExpr)} THEN ah.title END`;
  return `CASE WHEN ${ackVisibilitySql(userExpr)} THEN NULL
               ELSE ${VIA_HANDBOOK_FIRST(userExpr, `json_build_object('id', ah.id, 'title', ${title})`)} END`;
};

// A confirmation (alias a) counts for a document (alias d) while it was made
// on or after the doc's confirmation marker. The marker — not updated_at — is
// the single source of currency (1.10.0): metadata-only saves, moves,
// scheduling and trash/restore never touch it. Every compliance query below
// uses this fragment and nothing else, so they cannot disagree.
const ACK_CURRENT = `a.acknowledged_at >= d.ack_revision_at`;

// Who owes a policy, since 1.13.0 (D1): an open row of policy_assignments
// (alias pa; PA_OPEN from lib/audience = not removed, not exempt) for an
// active account. ACK_ELIGIBLE is no longer recomputed by the counts: the
// rows are materialised from the policy's audience by
// reconcilePolicyAssignments (below), which intersects every target with
// ACK_VISIBILITY, so the private-space ceiling still holds. Where a query
// joins pa, a confirmation counts from the later of the document marker and
// the row's own cycle start (a per-person re-ask, D4, or a return to the
// audience), so the roster, the portal, My policies and the reader agree.
const ACK_CURRENT_PA = `a.acknowledged_at >= GREATEST(d.ack_revision_at, pa.cycle_started_at)`;
/** An open row of an active account: the people a policy asks. */
const PA_OWES = `${PA_OPEN} AND u.status = 'active'`;

// 1-based position of a version among its document's versions, ordered the
// way Version history numbers them (oldest = v1). NULL when the column is
// NULL or the version row is gone (a purged policy: the archive keeps the
// text, but not the numbering).
const VERSION_REV = (col: string) => `(
    SELECT NULLIF(COUNT(*), 0)::int FROM doc_versions v2
    JOIN doc_versions v ON v.id = ${col}
    WHERE v2.document_id = v.document_id
      AND (v2.created_at, v2.id) <= (v.created_at, v.id)
  )`;

/** 'recorded' when the row carries the hash of the text confirmed; 'inferred' for rows from before 1.10.0. */
export type AckVersionSource = "recorded" | "inferred";
const VERSION_SOURCE = (shaCol: string) =>
  `CASE WHEN ${shaCol} IS NOT NULL THEN 'recorded' ELSE 'inferred' END`;

/** The slice of a decision row the portal and the CSVs show. */
export interface AckDecisionBrief {
  decided_at: string;
  decided_by_name: string;
  reason: string;
  outcome: AckOutcome;
  source: AckSource;
}

export interface ComplianceDocRow {
  id: number;
  title: string;
  space_name: string;
  space_icon: string;
  /**
   * 'published', or 'draft' for a paused policy (G2, 1.11.0): unpublished
   * with the requirement still on. The portal lists it under "Paused
   * (unpublished)" with no actions, and the KPI sums skip it, so a policy
   * taken down for a rewrite neither drops the percentage nor vanishes.
   */
  status: DocStatus;
  updated_at: string;
  ack_revision_at: string;
  ack_version_id: number | null;
  /** The marker version's number ("v12"), null when the version row is gone. */
  ack_rev: number | null;
  ack_last_reminded_at: string | null;
  /** How the policy treats a text edit (A5): the portal's "Asks editor" / "Asks when material" / "Always re-asks" chip. */
  ack_edit_default: AckEditDefault;
  required: number;
  acked: number;
  /** The newest decision of either outcome (C1); null before the ledger started. */
  last_decision: AckDecisionBrief | null;
  /** The newest 'reset' (who last asked everyone, and why); null when the marker predates the ledger. */
  last_reset: AckDecisionBrief | null;
  /** Kept edits since everyone was last asked. */
  kept_since_reset: number;
  /** How far the live text drifted from the confirmed version, in % of words (0 when nothing was kept). */
  drift_pct: number;
  /**
   * Retirement (G3, 1.12.0): when the policy was retired, by whom and why;
   * null / '' for a live policy. A retired row's `required` and `acked` are
   * the counts frozen on its 'retired' ledger row (the final standing), not
   * the live audience, and `retired_rev` is the version people had been
   * asked to confirm at that moment (the marker may move on later edits).
   * The portal lists retired rows in their own collapsed group; the tiles
   * leave them out.
   */
  ack_retired_at: string | null;
  ack_retired_by_name: string;
  ack_retired_reason: string;
  /** The policy that replaced this one, and its title (null when none, or when it was trashed). */
  ack_superseded_by: number | null;
  superseded_by_title: string | null;
  retired_rev: number | null;
  /**
   * Periodic re-confirmation (G1, 1.12.0): the interval in months (null =
   * off), the stored next date and the effective date as 'YYYY-MM-DD'. The
   * portal row reads "Next re-confirmation {date}" from them and the
   * Overview tile counts the rows due within 30 days (recertDueWithin).
   */
  ack_recert_months: number | null;
  ack_next_recert_at: string | null;
  ack_effective_at: string | null;
  /**
   * Deadlines (E1, 1.13.0): `overdue` counts the open rows of active
   * accounts whose due date plus the grace (the space's policy_defaults,
   * else the workspace's ack_defaults, else 0 days) has passed with no
   * current confirmation; `due_days` / `due_at` are the policy's own rule as
   * policy_settings stores it (both null = inherit; `due_at` is
   * 'YYYY-MM-DD') and `due_days_resolved` the days the cascade settles on
   * (policy, space, workspace, built-in 14), so the portal row can read
   * "Due 29 Oct 2026 · 12 overdue" or "Due 14 days after assignment"
   * (portalDueLine in lib/ack-due). A retired row's counts are the live
   * ones (nothing is overdue on a policy that asks nobody).
   */
  overdue: number;
  /** Not confirmed and due inside the next seven days (1.29.10), the rows behind the "Due in 7 days" tile. */
  due_7d: number;
  due_days: number | null;
  due_at: string | null;
  due_days_resolved: number;
  /**
   * Audiences (D1, 1.13.0): people whose assignment row was opened in the
   * last seven days and is still open ("+6 enrolled this week"); a row
   * re-opened for a returning person keeps its original assigned_at, so a
   * return is not an enrolment.
   */
  enrolled_week: number;
  /**
   * The stacked bar's four numbers (F1, 1.14.0): `confirmed` (= acked) and
   * `pending` (= required - acked, overdue rows included) partition
   * `required`; `overdue` is the late part of `pending`; `exempt` counts
   * the policy's exempt rows of active accounts, outside the denominator.
   * A retired row's `confirmed` / `pending` follow its frozen counts.
   */
  confirmed: number;
  pending: number;
  exempt: number;
  /** When the policy's people were last reminded: the manual Remind or the sweep's newest stamp over the open rows, whichever is later. */
  last_reminded_at: string | null;
  /**
   * The policy's owner for the row subtitle ("owner Priya Shah"): the
   * policy's own owner_user_id, else the space's Policy owner
   * (policy_defaults), else whoever switched the requirement on; null when
   * none of them is an active account.
   */
  owner_user_id: number | null;
  owner_name: string | null;
  /** The policy's answer to a text edit (documents.ack_edit_default, resolved): the "Asks editor" / "Asks when material" / "Always re-asks" chip. */
  edit_default: AckEditDefault;
  /** The grace after the due date the overdue count applies (the space's policy_defaults, else the workspace's, else 0): the CSV's status cell uses the same number. */
  overdue_grace_days: number;
  /** The policy sets this policy belongs to (D3, policySetNames), by name; empty when none. */
  set_names: string[];
}

// The workspace's grace after a due date (ack_defaults.overdue_grace_days,
// E1) is read raw by workspaceOverdueGraceDays, declared beside the My
// policies queries further down (one reader for the portal, the dashboard
// and My policies); null there means the built-in 0.

/**
 * An open row past its due date and the grace with no current confirmation,
 * over the aliases complianceDocs and complianceUserSummary share (pa, s, a
 * the LATERAL confirmation): the portal's overdue counts (E1). The grace has
 * no per-policy column, so it resolves space, workspace (the parameter),
 * built-in 0; isOverdue in lib/ack-due is the same rule in TypeScript.
 */
const PA_OVERDUE = (graceParam: string) =>
  `a.acknowledged_at IS NULL AND pa.due_at IS NOT NULL
   AND pa.due_at + make_interval(days => COALESCE((s.policy_defaults->>'overdue_grace_days')::int, ${graceParam}::int, 0)) < now()`;

/**
 * The policy's named owner, one rule for the compliance portal
 * (complianceDocs) and a handbook's Owner fact (listHandbookItemRows), so
 * the two cannot drift: the policy's own owner (policy_settings.owner_user_id),
 * else its space's Policy owner (spaces.policy_defaults), else whoever
 * switched the requirement on (policy_settings.requested_by) — the first of
 * them that is an active account. The WHERE/ORDER BY/LIMIT of a LATERAL over
 * `users o`, given the policy_settings and spaces aliases; the caller picks
 * the columns.
 */
const POLICY_OWNER_PICK = (ps: string, s: string) =>
  `o.status = 'active'
     AND o.id IN (${ps}.owner_user_id, (${s}.policy_defaults->>'owner_user_id')::int, ${ps}.requested_by)
   ORDER BY COALESCE(o.id = ${ps}.owner_user_id, false) DESC,
            COALESCE(o.id = (${s}.policy_defaults->>'owner_user_id')::int, false) DESC
   LIMIT 1`;

/**
 * The owner a policy's or a procedure's facts box names (1.38.0): the owner
 * somebody set on it, and, while reading it has to be confirmed, the one the
 * compliance portal shows for it. Null otherwise: who wrote or published it
 * is not its owner, and the quiet line says that already.
 */
export async function documentOwnerName(docId: number): Promise<string | null> {
  const r = await q<{ name: string }>(
    `SELECT COALESCE(NULLIF(po.name, ''), po.username) AS name
       FROM documents d JOIN spaces s ON s.id = d.space_id
       LEFT JOIN policy_settings ps ON ps.document_id = d.id
       JOIN LATERAL (SELECT o.id, o.name, o.username FROM users o WHERE ${POLICY_OWNER_PICK("ps", "s")}) po ON true
      WHERE d.id = $1 AND (d.ack_required = 1 OR po.id = ps.owner_user_id)`,
    [docId]
  );
  return r[0]?.name ?? null;
}

/**
 * Central compliance portal: every ack-required doc with counts and its last
 * decisions. Published policies and paused ones alike (G2, 1.11.0: an
 * unpublished policy keeps its requirement and its confirmations; `status`
 * says which it is, and the route's KPI sums and the CSV matrix take only
 * the published rows), and retired ones (G3, 1.12.0: the requirement is off
 * but the record stays; they sort last, with their counts frozen at
 * retirement). Draft branches never appear: they are working copies whose
 * text reaches readers only by merging, and only setAckRequired ever
 * writes ack_required, so a branch cannot carry it anyway.
 */
export async function complianceDocs(): Promise<ComplianceDocRow[]> {
  // The workspace layer of the cascade (E1), read once: the days a policy
  // without its own rule gets, and the grace before a row counts as overdue.
  const [workspaceDays, workspaceGrace] = await Promise.all([workspaceDueDays(), workspaceOverdueGraceDays()]);
  const docs = await q<
    Omit<
      ComplianceDocRow,
      | "last_decision"
      | "last_reset"
      | "kept_since_reset"
      | "drift_pct"
      | "retired_rev"
      | "enrolled_week"
      | "confirmed"
      | "pending"
      | "exempt"
      | "edit_default"
      | "set_names"
    >
  >(
    `SELECT d.id, d.title, s.name AS space_name, s.icon AS space_icon, d.status,
            d.updated_at, d.ack_revision_at, d.ack_version_id, d.ack_last_reminded_at,
            d.ack_edit_default,
            d.ack_retired_at, d.ack_retired_by_name, d.ack_retired_reason, d.ack_superseded_by,
            r.title AS superseded_by_title,
            d.ack_recert_months, d.ack_next_recert_at, d.ack_effective_at::text AS ack_effective_at,
            ${VERSION_REV("d.ack_version_id")} AS ack_rev,
            COUNT(u.id)::int AS required,
            COUNT(u.id) FILTER (WHERE a.acknowledged_at IS NOT NULL)::int AS acked,
            COUNT(u.id) FILTER (WHERE ${PA_OVERDUE("$2")})::int AS overdue,
            COUNT(u.id) FILTER (WHERE a.acknowledged_at IS NULL AND pa.due_at > now() AND pa.due_at <= now() + interval '7 days')::int AS due_7d,
            ps.due_days, ps.due_at::text AS due_at,
            COALESCE(ps.due_days, (s.policy_defaults->>'due_days')::int, $1::int, 14) AS due_days_resolved,
            COALESCE((s.policy_defaults->>'overdue_grace_days')::int, $2::int, 0) AS overdue_grace_days,
            GREATEST(d.ack_last_reminded_at, MAX(pa.reminded_at)) AS last_reminded_at,
            o.id AS owner_user_id, o.name AS owner_name
     FROM documents d
     JOIN spaces s ON s.id = d.space_id
     LEFT JOIN documents r ON r.id = d.ack_superseded_by AND r.deleted_at IS NULL
     LEFT JOIN policy_settings ps ON ps.document_id = d.id
     LEFT JOIN LATERAL (
       SELECT o.id, o.name FROM users o WHERE ${POLICY_OWNER_PICK("ps", "s")}
     ) o ON true
     LEFT JOIN policy_assignments pa ON pa.document_id = d.id AND ${PA_OPEN}
     LEFT JOIN users u ON u.id = pa.user_id AND u.status = 'active'
     LEFT JOIN LATERAL (
       SELECT a.acknowledged_at FROM acknowledgements a
       WHERE a.document_id = d.id AND a.user_id = u.id AND ${ACK_CURRENT_PA}
       ORDER BY a.acknowledged_at DESC LIMIT 1
     ) a ON true
     WHERE (d.ack_required = 1 OR d.ack_retired_at IS NOT NULL) AND d.deleted_at IS NULL AND d.branch_of IS NULL
     GROUP BY d.id, d.title, s.id, s.name, s.icon, d.status, d.updated_at, d.ack_revision_at, d.ack_version_id,
              d.ack_last_reminded_at, d.ack_edit_default,
              d.ack_retired_at, d.ack_retired_by_name, d.ack_retired_reason, d.ack_superseded_by, r.title,
              d.ack_recert_months, d.ack_next_recert_at, d.ack_effective_at, ps.document_id, o.id, o.name
     ORDER BY (d.ack_retired_at IS NOT NULL), (d.status <> 'published'),
              (COUNT(u.id) - COUNT(u.id) FILTER (WHERE a.acknowledged_at IS NOT NULL)) DESC, d.title`,
    [workspaceDays, workspaceGrace]
  );
  if (docs.length === 0) return [];
  const ids = docs.map((d) => d.id);
  const retiredIds = docs.filter((d) => d.ack_retired_at !== null).map((d) => d.id);
  // Seven set-based reads instead of seven per policy: the newest decision,
  // the newest reset, the kept edits since the marker with the drift they
  // left (from the rows, no document text crosses the wire), for the
  // retired rows the 'retired' ledger row whose counts and version are the
  // final standing (G3), the rows opened this week (D1: over every open
  // row, exempt ones included, so the count says who joined the audience
  // rather than who owes it today), the exempt rows of active accounts (F1:
  // the bar's fourth number, outside the denominator the main query
  // counts), and the policy sets each policy belongs to (D3).
  const briefCols = "x.document_id, x.decided_at, x.decided_by_name, x.reason, x.outcome, x.source";
  const [latest, resets, driftBy, retiredRows, enrolled, exemptRows, setNamesBy] = await Promise.all([
    q<AckDecisionBrief & { document_id: number }>(
      `SELECT DISTINCT ON (x.document_id) ${briefCols} FROM ack_decisions x
       WHERE x.document_id = ANY($1) ORDER BY x.document_id, x.decided_at DESC, x.id DESC`,
      [ids]
    ),
    q<AckDecisionBrief & { document_id: number }>(
      `SELECT DISTINCT ON (x.document_id) ${briefCols} FROM ack_decisions x
       WHERE x.document_id = ANY($1) AND x.outcome = 'reset' AND x.scope = 'all'
       ORDER BY x.document_id, x.decided_at DESC, x.id DESC`,
      [ids]
    ),
    keptSinceMarker(ids),
    retiredIds.length === 0
      ? Promise.resolve([] as { document_id: number; confirmations_affected: number | null; eligible: number | null; rev: number | null }[])
      : q<{ document_id: number; confirmations_affected: number | null; eligible: number | null; rev: number | null }>(
          `SELECT DISTINCT ON (x.document_id) x.document_id, x.confirmations_affected, x.eligible,
                  ${VERSION_REV("x.version_id")} AS rev
           FROM ack_decisions x
           WHERE x.document_id = ANY($1) AND x.outcome = 'retired'
           ORDER BY x.document_id, x.decided_at DESC, x.id DESC`,
          [retiredIds]
        ),
    q<{ document_id: number; n: number }>(
      `SELECT document_id, COUNT(*)::int AS n FROM policy_assignments
       WHERE document_id = ANY($1) AND removed_at IS NULL AND assigned_at > now() - interval '7 days'
       GROUP BY document_id`,
      [ids]
    ),
    q<{ document_id: number; n: number }>(
      `SELECT pa.document_id, COUNT(*)::int AS n
       FROM policy_assignments pa JOIN users u ON u.id = pa.user_id AND u.status = 'active'
       WHERE pa.document_id = ANY($1) AND pa.removed_at IS NULL AND pa.exempt_at IS NOT NULL
       GROUP BY pa.document_id`,
      [ids]
    ),
    policySetNames(ids),
  ]);
  const brief = (r: AckDecisionBrief & { document_id: number }): AckDecisionBrief => ({
    decided_at: r.decided_at,
    decided_by_name: r.decided_by_name,
    reason: r.reason,
    outcome: r.outcome,
    source: r.source,
  });
  const latestBy = new Map(latest.map((r) => [r.document_id, brief(r)]));
  const resetBy = new Map(resets.map((r) => [r.document_id, brief(r)]));
  const retiredBy = new Map(retiredRows.map((r) => [r.document_id, r]));
  const enrolledBy = new Map(enrolled.map((r) => [r.document_id, r.n]));
  const exemptBy = new Map(exemptRows.map((r) => [r.document_id, r.n]));
  return docs.map((d) => {
    const frozen = d.ack_retired_at !== null ? retiredBy.get(d.id) : undefined;
    // A retired policy answers with the standing frozen on its ledger row
    // (a row written by hand before 1.12.0 has none: the live counts stand in).
    const required = frozen?.eligible ?? d.required;
    const acked = frozen?.confirmations_affected ?? d.acked;
    return {
      ...d,
      required,
      acked,
      // The stacked bar (F1): confirmed and pending partition required.
      confirmed: acked,
      pending: Math.max(0, required - acked),
      exempt: exemptBy.get(d.id) ?? 0,
      edit_default: editDefaultOf(d),
      set_names: setNamesBy.get(d.id) ?? [],
      retired_rev: frozen ? (frozen.rev ?? d.ack_rev) : null,
      last_decision: latestBy.get(d.id) ?? null,
      last_reset: resetBy.get(d.id) ?? null,
      kept_since_reset: driftBy.get(d.id)?.n ?? 0,
      drift_pct: driftBy.get(d.id)?.pct ?? 0,
      enrolled_week: enrolledBy.get(d.id) ?? 0,
    };
  });
}

/**
 * People the policy asks (open assignment rows of active accounts) who have
 * NOT confirmed its current ask and can still read it, in its space or
 * through a published handbook whose audience holds them
 * (ACK_DOC_VISIBILITY, 1.18.3): the recipients of every event-driven notice
 * (a request, the edit reset's 'updated' notice, the manual Remind, the
 * recert cycle). The drain links each person to where they read it
 * (ackHandbookRoutes). The live visibility test is the ceiling between a
 * grant revoked in Roles & permissions (not hooked) and the hourly
 * reconcile that closes the row; the counts stay row-based.
 */
export async function compliancePendingUsers(
  docId: number
): Promise<{ id: number; name: string; username: string; email: string }[]> {
  return q(
    `SELECT u.id, u.name, u.username, u.email
     FROM policy_assignments pa
     JOIN users u ON u.id = pa.user_id
     JOIN documents d ON d.id = pa.document_id
     JOIN spaces s ON s.id = d.space_id
     WHERE pa.document_id = $1 AND ${PA_OWES} AND ${ACK_DOC_VISIBILITY}
       AND NOT EXISTS (
         SELECT 1 FROM acknowledgements a
         WHERE a.document_id = d.id AND a.user_id = u.id AND ${ACK_CURRENT_PA}
       )
     ORDER BY u.name`,
    [docId]
  );
}

/**
 * Per-user compliance: how many required policies each active user has
 * left, and how many of those are overdue (E1, 1.13.0: the open row's due
 * date plus the grace has passed with no current confirmation; the space's
 * grace, else the workspace's, else none). Published policies only: a
 * paused (unpublished) policy is not owed by anyone while it is down, and a
 * draft branch is never a policy.
 */
export async function complianceUserSummary(): Promise<
  { id: number; name: string; username: string; role: string; required: number; acked: number; overdue: number; exempt: number }[]
> {
  const workspaceGrace = await workspaceOverdueGraceDays();
  // `exempt` (F1, 1.14.0) is the person's exempt rows on live policies: a
  // subquery of its own, so the open-row join and its three counts stay as
  // they are (an exempt row is in no denominator).
  return q(
    `SELECT u.id, u.name, u.username, u.role,
            COUNT(d.id)::int AS required,
            COUNT(d.id) FILTER (WHERE a.acknowledged_at IS NOT NULL)::int AS acked,
            COUNT(d.id) FILTER (WHERE ${PA_OVERDUE("$1")})::int AS overdue,
            (SELECT COUNT(*) FROM policy_assignments px
               JOIN documents dx ON dx.id = px.document_id
              WHERE px.user_id = u.id AND px.removed_at IS NULL AND px.exempt_at IS NOT NULL
                AND dx.ack_required = 1 AND dx.status = 'published' AND dx.deleted_at IS NULL AND dx.branch_of IS NULL)::int AS exempt
     FROM users u
     LEFT JOIN policy_assignments pa ON pa.user_id = u.id AND ${PA_OPEN}
     LEFT JOIN documents d
       ON d.id = pa.document_id
      AND d.ack_required = 1 AND d.status = 'published' AND d.deleted_at IS NULL AND d.branch_of IS NULL
     LEFT JOIN spaces s ON s.id = d.space_id
     LEFT JOIN LATERAL (
       SELECT a.acknowledged_at FROM acknowledgements a
       WHERE a.document_id = d.id AND a.user_id = u.id AND ${ACK_CURRENT_PA}
       ORDER BY a.acknowledged_at DESC LIMIT 1
     ) a ON true
     WHERE u.status = 'active'
     GROUP BY u.id, u.name, u.username, u.role
     ORDER BY (COUNT(d.id) - COUNT(d.id) FILTER (WHERE a.acknowledged_at IS NOT NULL)) DESC, u.name`,
    [workspaceGrace]
  );
}

/**
 * Published docs not yet requiring acknowledgement (request-ack picker). A
 * retired policy is left out (G3): "Request read confirmation" must never
 * silently re-require one; un-retire is the named way back.
 */
export async function ackCandidateDocs(): Promise<
  { id: number; title: string; space_name: string; space_icon: string }[]
> {
  return q(
    `SELECT d.id, d.title, s.name AS space_name, s.icon AS space_icon
     FROM documents d JOIN spaces s ON s.id = d.space_id
     WHERE d.ack_required = 0 AND d.status = 'published' AND d.deleted_at IS NULL
       AND d.branch_of IS NULL AND d.ack_retired_at IS NULL
     ORDER BY s.name, d.title`
  );
}

export async function setAckLastReminded(docId: number): Promise<void> {
  await q("UPDATE documents SET ack_last_reminded_at = now() WHERE id = $1", [docId]);
}

// --- Needs attention and the KPI extras (F1, 1.14.0) ------------------------
//
// The Overview's queue: one reason per open, unconfirmed row of an active
// account on a live policy (published, required, not retired, never a
// branch), decided in the priority order of PolicyAttentionReason, with the
// person's latest view of the document since they were asked read through
// idx_views_doc_user (one LATERAL per row, never a scan of the document's
// view history); plus the standing exemptions (exempt rows with no end date,
// older than twelve months) and two policy-level rows from the decisions
// ledger (the confirmed text drifted past RESET_MIN_PCT through kept edits;
// the suggestion to re-ask overridden three times or more since the last
// ask). A snoozed row (snoozed_until ahead) leaves the list and is counted
// apart: a snooze hides a row from this queue and pauses its reminders, and
// changes nothing else (the KPIs, the rosters, the exports and the snapshot
// never look at it). Set-based throughout: the queue is three statements
// however many rows it names.

/** A live policy, as every sum of the portal reads it (alias d). */
const LIVE_POLICY_SQL = `d.ack_required = 1 AND d.status = 'published' AND d.deleted_at IS NULL
       AND d.branch_of IS NULL AND d.ack_retired_at IS NULL`;

/** The grace after a due date for a row of the policy (alias s): the space's policy_defaults, else the workspace's (the parameter), else 0. */
const ATTENTION_GRACE_SQL = (graceParam: string) =>
  `COALESCE((s.policy_defaults->>'overdue_grace_days')::int, ${graceParam}::int, 0)`;

/**
 * The open, unconfirmed rows of active accounts on live policies, with the
 * columns the queue and the KPI extras decide on; `withView` adds the
 * person's latest view since they were asked (the queue needs it, the
 * numbers do not). `docsParam` is an int[] or NULL (every policy).
 */
const ATTENTION_ROWS_SQL = (graceParam: string, docsParam: string, withView: boolean) => `
  SELECT pa.id AS assignment_id, u.id AS user_id, u.name AS user_name,
         d.id AS document_id, d.title, d.space_id,
         pa.due_at, pa.escalated_at, pa.snoozed_until,
         GREATEST(d.ack_revision_at, pa.cycle_started_at) AS asked_at,
         ${withView ? "v.viewed_at" : "NULL::timestamptz"} AS last_viewed_at,
         pa.due_at + make_interval(days => ${ATTENTION_GRACE_SQL(graceParam)}) AS overdue_since,
         (pa.due_at IS NOT NULL AND pa.due_at + make_interval(days => ${ATTENTION_GRACE_SQL(graceParam)}) < now()) AS overdue
  FROM policy_assignments pa
  JOIN documents d ON d.id = pa.document_id
  JOIN spaces s ON s.id = d.space_id
  JOIN users u ON u.id = pa.user_id AND u.status = 'active'
  ${
    withView
      ? `LEFT JOIN LATERAL (
    SELECT v.viewed_at FROM doc_views v
    WHERE v.document_id = d.id AND v.user_id = u.id
      AND v.viewed_at >= GREATEST(d.ack_revision_at, pa.cycle_started_at)
    ORDER BY v.viewed_at DESC LIMIT 1
  ) v ON true`
      : ""
  }
  WHERE ${LIVE_POLICY_SQL} AND ${PA_OPEN}
    AND (${docsParam}::int[] IS NULL OR d.id = ANY(${docsParam}::int[]))
    AND NOT EXISTS (
      SELECT 1 FROM acknowledgements a
      WHERE a.document_id = d.id AND a.user_id = u.id AND ${ACK_CURRENT_PA}
    )`;

/** Days a person may sit on an ask before the queue names them ('never_opened' / 'opened_not_confirmed'). */
export const ATTENTION_STALE_DAYS = 14;
/** Months a standing exemption (no end date) may stand before the queue asks for a review. */
export const ATTENTION_EXEMPTION_MONTHS = 12;
/** Kept edits against the heuristic's suggestion since the last ask at which the queue names the policy. */
export const ATTENTION_KEPT_MIN = 3;

export interface PolicyAttentionQueue {
  rows: PolicyAttentionRow[];
  /** Every row the queue would name, before the limit (snoozed rows not counted). */
  total: number;
  /** Per-person rows hidden by a snooze that is still running. */
  snoozed: number;
}

interface AttentionQueueRow {
  assignment_id: number;
  user_id: number;
  user_name: string;
  document_id: number;
  title: string;
  space_id: number;
  reason: Exclude<PolicyAttentionReason, "drifted" | "kept_n">;
  detail: string | null;
  due_at: string | null;
  since: string | null;
  via_handbook_title: string | null;
  asked_through_handbook: boolean;
}

/**
 * The queue, newest problems first within each reason: the policy-level
 * rows (few, and each a decision only a compliance manager takes), then the
 * overdue people by due date, the escalated, the never-opened and the
 * opened-but-unconfirmed by how long they have been asked, and the standing
 * exemptions by age. `limit` cuts the list; `total` counts before it.
 * `documentIds` scopes every branch (a test, or a space's view). `viewerId`
 * is who reads the queue: a person's handbook is named only to a viewer
 * who may see it (no viewer: never), `asked_through_handbook` says the rest.
 */
export async function policyNeedsAttention(
  limit = 200,
  opts: { documentIds?: number[]; viewerId?: number | null } = {}
): Promise<PolicyAttentionQueue> {
  const take = Math.min(5000, Math.max(1, Math.floor(limit)));
  const docs = opts.documentIds ?? null;
  const grace = await workspaceOverdueGraceDays();
  const queue = `WITH people AS (${ATTENTION_ROWS_SQL("$1", "$2", true)}),
    queue AS (
      SELECT p.assignment_id, p.user_id, p.user_name, p.document_id, p.title, p.space_id,
             CASE WHEN p.overdue THEN 'overdue'
                  WHEN p.escalated_at IS NOT NULL THEN 'escalated'
                  WHEN p.last_viewed_at IS NULL THEN 'never_opened'
                  ELSE 'opened_not_confirmed' END AS reason,
             NULL::text AS detail,
             p.due_at,
             CASE WHEN p.overdue THEN p.overdue_since
                  WHEN p.escalated_at IS NOT NULL THEN p.escalated_at
                  WHEN p.last_viewed_at IS NULL THEN p.asked_at
                  ELSE p.last_viewed_at END AS since,
             (p.snoozed_until IS NOT NULL AND p.snoozed_until > now()) AS snoozed,
             CASE WHEN p.overdue THEN 1 WHEN p.escalated_at IS NOT NULL THEN 2
                  WHEN p.last_viewed_at IS NULL THEN 3 ELSE 4 END AS rank
      FROM people p
      WHERE p.overdue OR p.escalated_at IS NOT NULL
         OR p.asked_at < now() - make_interval(days => $3::int)
      UNION ALL
      SELECT pa.id, u.id, u.name, d.id, d.title, d.space_id,
             'standing_exemption', pa.exempt_reason, NULL::timestamptz, pa.exempt_at, false, 5
      FROM policy_assignments pa
      JOIN documents d ON d.id = pa.document_id
      JOIN spaces s ON s.id = d.space_id
      JOIN users u ON u.id = pa.user_id AND u.status = 'active'
      WHERE ${LIVE_POLICY_SQL} AND pa.removed_at IS NULL
        AND pa.exempt_at IS NOT NULL AND pa.exempt_until IS NULL
        AND pa.exempt_at < now() - make_interval(months => $4::int)
        AND ($2::int[] IS NULL OR d.id = ANY($2::int[]))
    )`;
  const params = [grace, docs, ATTENTION_STALE_DAYS, ATTENTION_EXEMPTION_MONTHS];
  const viewer = opts.viewerId ?? null;
  // The handbook a person is asked through is looked up for the rows the
  // limit keeps only (one LATERAL each, after the cut), and named only to a
  // viewer who may see it (viaHandbookSeenSql).
  const [people, counts, kept] = await Promise.all([
    q<AttentionQueueRow>(
      `${queue}
       SELECT k.assignment_id, k.user_id, k.user_name, k.document_id, k.title, k.space_id, k.reason, k.detail, k.due_at, k.since,
              vh.via->>'title' AS via_handbook_title, (vh.via IS NOT NULL) AS asked_through_handbook
       FROM (
         SELECT assignment_id, user_id, user_name, document_id, title, space_id, reason, detail, due_at, since, rank
         FROM queue WHERE NOT snoozed
         ORDER BY rank, due_at ASC NULLS LAST, since ASC NULLS LAST, title, user_name
         LIMIT $5
       ) k
       JOIN documents d ON d.id = k.document_id
       JOIN spaces s ON s.id = d.space_id
       CROSS JOIN LATERAL (SELECT ${viaHandbookSeenSql("k.user_id", viewer === null ? null : "$6::int")} AS via) vh
       ORDER BY k.rank, k.due_at ASC NULLS LAST, k.since ASC NULLS LAST, k.title, k.user_name`,
      viewer === null ? [...params, take] : [...params, take, viewer]
    ),
    q<{ total: number; snoozed: number }>(
      `${queue}
       SELECT COUNT(*) FILTER (WHERE NOT snoozed)::int AS total, COUNT(*) FILTER (WHERE snoozed)::int AS snoozed FROM queue`,
      params
    ),
    // The policy-level rows: live policies with kept edits since the marker
    // (the drift is the newest kept row's change_pct, measured against the
    // marker version: keptSinceMarker) and how many of those kept rows went
    // against the suggestion.
    q<{ document_id: number; title: string; space_id: number; ack_revision_at: string; rev: number | null; overrode: number }>(
      `SELECT d.id AS document_id, d.title, d.space_id, d.ack_revision_at,
              ${VERSION_REV("d.ack_version_id")} AS rev,
              COUNT(*) FILTER (WHERE x.overrode_suggestion = 1)::int AS overrode
       FROM documents d
       JOIN ack_decisions x ON x.document_id = d.id AND x.outcome = 'kept' AND x.decided_at >= d.ack_revision_at
       WHERE ${LIVE_POLICY_SQL} AND ($1::int[] IS NULL OR d.id = ANY($1::int[]))
       GROUP BY d.id, d.title, d.space_id, d.ack_revision_at, d.ack_version_id
       ORDER BY d.title`,
      [docs]
    ),
  ]);
  const driftBy = await keptSinceMarker(kept.map((k) => k.document_id));
  const policyRows: PolicyAttentionRow[] = [];
  for (const k of kept) {
    const base = {
      assignment_id: null,
      user_id: null,
      user_name: null,
      document_id: k.document_id,
      title: k.title,
      space_id: k.space_id,
      due_at: null,
      since: k.ack_revision_at,
      via_handbook_title: null,
      asked_through_handbook: false,
    };
    // The raw drift is compared, as the Drifted tile compares it (the route
    // filters complianceDocs' drift_pct); only the detail rounds.
    const raw = driftBy.get(k.document_id)?.pct ?? 0;
    if (raw >= RESET_MIN_PCT) {
      const pct = Math.round(raw * 10) / 10;
      policyRows.push({
        ...base,
        reason: "drifted",
        detail: k.rev != null ? `${pct}% since v${k.rev}` : `${pct}% since the last ask`,
      });
    }
    if (k.overrode >= ATTENTION_KEPT_MIN) {
      policyRows.push({ ...base, reason: "kept_n", detail: `Kept against the suggestion ${k.overrode} times` });
    }
  }
  const personRows: PolicyAttentionRow[] = people.map((r) => ({
    assignment_id: r.assignment_id,
    user_id: r.user_id,
    user_name: r.user_name,
    document_id: r.document_id,
    title: r.title,
    space_id: r.space_id,
    reason: r.reason,
    // 'overdue' details the due date (the chip reads "Overdue · 29 Oct").
    detail: r.reason === "overdue" ? r.due_at : r.detail,
    due_at: r.due_at,
    since: r.since,
    via_handbook_title: r.via_handbook_title,
    asked_through_handbook: r.asked_through_handbook,
  }));
  return {
    rows: [...policyRows, ...personRows].slice(0, take),
    total: (counts[0]?.total ?? 0) + policyRows.length,
    snoozed: counts[0]?.snoozed ?? 0,
  };
}

/** The three Overview numbers the portal's rows cannot add up (F1); the rest of the tiles sum complianceDocs / complianceUserSummary. */
export interface ComplianceKpiExtras {
  /** Open, unconfirmed rows whose deadline falls inside the next seven days. */
  due_7d: number;
  /** Open, unconfirmed rows whose escalation has fired (escalated_at set). */
  escalated: number;
  /** Open, unconfirmed rows under a snooze that is still running. */
  snoozed: number;
}

/** Over the live policies' open, unconfirmed rows of active accounts (the same rows the queue reads); `documentIds` scopes it. */
export async function complianceKpiExtras(opts: { documentIds?: number[] } = {}): Promise<ComplianceKpiExtras> {
  const grace = await workspaceOverdueGraceDays();
  const r = await q<ComplianceKpiExtras>(
    `WITH people AS (${ATTENTION_ROWS_SQL("$1", "$2", false)})
     SELECT COUNT(*) FILTER (WHERE p.due_at > now() AND p.due_at <= now() + interval '7 days')::int AS due_7d,
            COUNT(*) FILTER (WHERE p.escalated_at IS NOT NULL)::int AS escalated,
            COUNT(*) FILTER (WHERE p.snoozed_until IS NOT NULL AND p.snoozed_until > now())::int AS snoozed
     FROM people p`,
    [grace, opts.documentIds ?? null]
  );
  return { due_7d: r[0]?.due_7d ?? 0, escalated: r[0]?.escalated ?? 0, snoozed: r[0]?.snoozed ?? 0 };
}

// --- Audiences (D1, 1.13.0) ------------------------------------------------------
//
// Who must confirm a policy is a row of policy_assignments, materialised
// from the policy's audience (policy_settings.audience_mode and the rows of
// policy_audience_rules; the predicates in lib/audience) by
// reconcilePolicyAssignments and read by every count above. Rows are never
// deleted: a person who leaves the audience keeps their row with removed_at
// and a reason, and the same row re-opens when they return, their exemption
// and reminder history with it. Nothing here touches the acknowledgements
// ledger: a row says who owes a confirmation, never who gave one.
//
// The target of a policy = the people its rules admit who are active and
// can see its space (ACK_VISIBILITY, the ceiling the ack route and the
// document page enforce) or read it through a published handbook
// (ACK_DOC_VISIBILITY, Handbooks 1.18.0), so a rule narrows and never widens. Rows of a
// policy that stopped asking (requirement off, retired, trashed) are left
// as they are: ack_required = 0 takes the policy out of every sum, and
// un-retiring reconciles. The doc-scoped reconcile serves a save, a switch-on
// and the group, space and hourly hooks; the user-scoped one serves a new
// account and a status flip, so provisioning five thousand people does not
// rebuild every policy five thousand times.
//
// "Enrol new joiners automatically" (policy_settings.assign_new_members)
// gates the automatic paths only: a new account, a group or space change, a
// status flip and the hourly sweep add nobody to a policy that has it off
// (they still close rows that no longer belong). A manager's save of the
// audience and the switch-on always enrol everyone the target names.

export interface ReconcileResult {
  added: number;
  closed: number;
  reopened: number;
}

/** The workspace layer the reconcile needs: the two day counts of ack_defaults (null = built-in) and the zone a fixed date's day ends in. */
export interface AudienceDefaults {
  due_days: number | null;
  new_joiner_days: number | null;
  timeZone: string;
}

/**
 * Read raw from the settings table: lib/compliance-settings is server-only
 * and imports this module. A value outside 1..365, or an unreadable row,
 * reads as null and the SQL falls through to the built-in 14; a blank zone
 * is UTC (what the app shows when none is set).
 */
export async function workspaceAudienceDefaults(): Promise<AudienceDefaults> {
  let due_days: number | null = null;
  let new_joiner_days: number | null = null;
  let timeZone = "UTC";
  try {
    const raw = await getSetting("ack_defaults");
    const o = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
    const pick = (k: string): number | null => {
      const v = o?.[k];
      return typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 365 ? v : null;
    };
    due_days = pick("due_days");
    new_joiner_days = pick("new_joiner_days");
  } catch {
    /* built-in */
  }
  try {
    timeZone = (await getSetting("timezone"))?.trim() || "UTC";
  } catch {
    /* UTC */
  }
  return { due_days, new_joiner_days, timeZone };
}

/**
 * The byline names this account: the person's own display name, or any
 * name in their directory aliases (the directory person they are linked to
 * and every account linked to it, what the directory profile credits
 * through listLinkedUserNames), so a renamed author is still matched
 * through the directory and never by bare name equality alone.
 */
const ACK_AUTHOR = `(
    u.name = d.author
    OR (u.directory_person_id IS NOT NULL AND (
         EXISTS (SELECT 1 FROM directory_people p WHERE p.id = u.directory_person_id AND p.name = d.author)
         OR EXISTS (SELECT 1 FROM users a WHERE a.directory_person_id = u.directory_person_id AND a.name <> '' AND a.name = d.author)))
  )`;

/** The author and approvers of a policy (aliases d, s, u): what "Exempt the document's author and approvers" takes out. */
const ACK_STEWARD = `(
    ${ACK_AUTHOR}
    OR EXISTS (SELECT 1 FROM doc_versions v WHERE v.document_id = d.id AND v.published_by = u.id)
    OR ${HOLDS_GLOBALLY("change_request.read", "u.id")}
    OR ${HOLDS_ON_SPACE("change_request.read", "s.id", "u.id")}
  )`;

const audienceSql = (rules: string, mode: string, excludeStewards: string): AudienceSqlAliases => ({
  doc: "d",
  user: "u",
  rules,
  mode,
  excludeStewards,
  visible: ACK_DOC_VISIBILITY,
  steward: ACK_STEWARD,
});

/** The policy's saved audience, over the aliases d, s, ps (LEFT JOINed: a missing row reads as space mode) and u. */
const SAVED_AUDIENCE = audienceSql(
  audienceRulesFromTable("d.id"),
  "COALESCE(ps.audience_mode, 'space')",
  "COALESCE(ps.exclude_stewards, 0) = 1"
);
/** A policy whose audience is kept: the requirement on, live, not a branch, not retired (paused ones included: they resume with the audience they had). */
const AUDIENCE_POLICY = `d.ack_required = 1 AND d.deleted_at IS NULL AND d.branch_of IS NULL AND d.ack_retired_at IS NULL`;
/** In the audience: an active account that can see the space and the rules admit. */
const IN_AUDIENCE = `u.status = 'active' AND ${ACK_DOC_VISIBILITY} AND ${audienceAdmitsSql(SAVED_AUDIENCE)}`;
/** The FROM list the audience statements share: the policy, its space and its settings row. */
const AUDIENCE_FROM = `documents d
       JOIN spaces s ON s.id = d.space_id
       LEFT JOIN policy_settings ps ON ps.document_id = d.id`;
/**
 * The upsert's conflict arm: a closed row of a returning person re-opens
 * with a fresh deadline and the reminder and escalation stamps cleared (the
 * new cycle is reminded and escalated on its own; the count and the
 * exemption are history and stay); an open row is left alone. A fresh row
 * (the INSERT arm) takes the policy's cycle, d.ack_revision_at: a first
 * assignment counts a confirmation from the marker, as 1.12.0 did, so the
 * heal of a row a 1.12.0 binary never wrote moves no count.
 *
 * The cycle (1.18.0): a returning person whose newest confirmation would
 * still have counted on the closed row (made on or after both the policy's
 * marker and the row's own cycle start: ACK_CURRENT_PA) keeps that cycle,
 * so the confirmation still counts. Closing and re-opening a row is the
 * audience moving — a handbook unpublished and republished, a policy taken
 * out of one and put back, a group left and re-joined, a narrowing undone,
 * or the sweep of a binary that does not know an audience path closing rows
 * the next one re-opens — and none of that is asking again. A real re-ask
 * still asks: a material revision moves the marker past the confirmation,
 * and a per-person re-ask moves the row's cycle past it, so neither
 * confirmation passes this test. Anyone else re-opens with a fresh cycle
 * (now()), as before.
 */
const AUDIENCE_REOPEN = `ON CONFLICT (document_id, user_id) DO UPDATE
       SET removed_at = NULL, removed_reason = '',
           cycle_started_at = CASE WHEN EXISTS (
               SELECT 1 FROM acknowledgements ka
                WHERE ka.document_id = policy_assignments.document_id AND ka.user_id = policy_assignments.user_id
                  AND ka.acknowledged_at >= GREATEST(
                        (SELECT kd.ack_revision_at FROM documents kd WHERE kd.id = policy_assignments.document_id),
                        policy_assignments.cycle_started_at))
             THEN policy_assignments.cycle_started_at ELSE now() END,
           due_at = EXCLUDED.due_at, source = EXCLUDED.source,
           reminded_at = NULL, escalated_at = NULL
       WHERE policy_assignments.removed_at IS NOT NULL`;
/**
 * The status flip's conflict arm (reconcileUserOn): a re-enabled account is
 * asked afresh, its earlier confirmations no longer counting (1.13.0, and
 * unchanged: a disabled account coming back is not the audience moving).
 */
const AUDIENCE_REOPEN_AFRESH = `ON CONFLICT (document_id, user_id) DO UPDATE
       SET removed_at = NULL, removed_reason = '', cycle_started_at = now(),
           due_at = EXCLUDED.due_at, source = EXCLUDED.source,
           reminded_at = NULL, escalated_at = NULL
       WHERE policy_assignments.removed_at IS NOT NULL`;

const NO_CHANGE: ReconcileResult = { added: 0, closed: 0, reopened: 0 };

/**
 * Bring one policy's rows in line with its audience: close the open rows
 * of people the target no longer names (removed_at = now() and why), insert
 * a row for each person it names who has none, and re-open the closed row
 * of a person who is back. Returns the three counts. `client` runs it
 * inside the caller's transaction (a save of the rules); null runs it in
 * one of its own. `auto` marks the automatic paths (see the header):
 * nothing is added to a policy with assign_new_members off. `defaults` is
 * the workspace layer; a sweep loads it once and passes it in. `initial`
 * is the switch-on's first audience, dated by the policy's deadline rule
 * (due_days); every later add or re-open is a person added to the audience
 * and gets the new-joiner days, as the card's help says.
 */
export async function reconcilePolicyAssignments(
  client: Queryable | null,
  docId: number,
  opts: { defaults?: AudienceDefaults; auto?: boolean; narrowing?: AudienceNarrowing; initial?: boolean } = {}
): Promise<ReconcileResult> {
  // The three counts only: who was told is saveAudienceRules' business.
  const counts = (r: ReconcileResult): ReconcileResult => ({ added: r.added, closed: r.closed, reopened: r.reopened });
  if (client) return counts(await reconcilePolicyOn(client, docId, opts));
  await ready();
  const own = await pool().connect();
  try {
    await own.query("BEGIN");
    const r = await reconcilePolicyOn(own, docId, opts);
    await own.query("COMMIT");
    return counts(r);
  } catch (e) {
    await own.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    own.release();
  }
}

async function reconcilePolicyOn(
  client: Queryable,
  docId: number,
  opts: { defaults?: AudienceDefaults; auto?: boolean; narrowing?: AudienceNarrowing; initial?: boolean }
): Promise<ReconcileResult & { told: number[] }> {
  const defaults = opts.defaults ?? (await workspaceAudienceDefaults());
  // Self-healing: a policy switched on by a 1.12.0 binary during a rolling
  // deploy has no settings row; it gets one here, in space mode.
  await client.query(
    "INSERT INTO policy_settings (document_id) SELECT id FROM documents WHERE id = $1 ON CONFLICT (document_id) DO NOTHING",
    [docId]
  );
  // The settings row is the lock: two reconciles of one policy (a group
  // sync and a save at once) run one after the other and neither doubles.
  const head = await client.query<{ live: boolean; auto_on: boolean }>(
    `SELECT (${AUDIENCE_POLICY}) AS live, (ps.assign_new_members = 1) AS auto_on
     FROM documents d JOIN policy_settings ps ON ps.document_id = d.id
     WHERE d.id = $1 FOR UPDATE OF ps`,
    [docId]
  );
  const h = head.rows[0];
  if (!h || !h.live) return { ...NO_CHANGE, told: [] };
  const closed = await client.query(
    `UPDATE policy_assignments pa
     SET removed_at = now(), removed_reason = ${audienceRemovedReasonSql(SAVED_AUDIENCE, opts.narrowing)}
     FROM ${AUDIENCE_FROM}, users u
     WHERE pa.document_id = $1 AND d.id = pa.document_id AND u.id = pa.user_id
       AND pa.removed_at IS NULL
       AND NOT (${IN_AUDIENCE})`,
    [docId]
  );
  if (opts.auto && !h.auto_on) return { added: 0, closed: closed.rowCount ?? 0, reopened: 0, told: [] };
  // The switch-on dates its first audience by the policy's rule; anyone
  // added later gets the new-joiner days (the cascade from the space down).
  const key = opts.initial ? "due_days" : "new_joiner_days";
  const opened = await client.query<{ user_id: number; inserted: boolean; asks: boolean }>(
    `INSERT INTO policy_assignments (document_id, user_id, source, due_at, cycle_started_at)
     SELECT d.id, u.id, ${audienceSourceSql(SAVED_AUDIENCE)},
            ${dueAtSql({ from: "now()", workspace: "$2", timeZone: "$3", key })},
            d.ack_revision_at
     FROM ${AUDIENCE_FROM}, users u
     WHERE d.id = $1 AND ${IN_AUDIENCE}
       -- Only people with no open row (to insert, or to re-open): the rest
       -- are the conflict arm's no-op, and the hourly sweep of every policy
       -- would otherwise lock every audience member's users row for nothing.
       AND NOT EXISTS (SELECT 1 FROM policy_assignments op WHERE op.document_id = d.id AND op.user_id = u.id AND op.removed_at IS NULL)
     -- An account removed while this runs is skipped, not a foreign-key
     -- failure: the lock waits for the removal, then drops the row.
     FOR KEY SHARE OF u
     ${AUDIENCE_REOPEN}
     RETURNING user_id, (xmax = 0) AS inserted,
               -- A re-opened row whose confirmation still counts kept its
               -- cycle (AUDIENCE_REOPEN): nothing is asked of that person.
               (exempt_at IS NULL AND (xmax = 0 OR cycle_started_at = now())) AS asks`,
    [docId, opts.initial ? defaults.due_days : defaults.new_joiner_days, defaults.timeZone]
  );
  let added = 0;
  let reopened = 0;
  for (const r of opened.rows) {
    if (r.inserted) added++;
    else reopened++;
  }
  // The people this reconcile started asking (a re-opened exempt row asks nobody): what a save tells.
  const told = opened.rows.filter((r) => r.asks).map((r) => r.user_id);
  return { added, closed: closed.rowCount ?? 0, reopened, told };
}

/** One policy a user-scoped reconcile opened or re-opened, for the welcome notice and the audit row. */
export interface EnrolledPolicy {
  id: number;
  title: string;
  due_at: string | null;
  /**
   * listOwedPoliciesFor only (1.18.3): the title of the handbook the person
   * reads the policy through when they cannot open its space (the welcome's
   * list line says "(in {handbook})"); null when they can. Absent on the
   * enrolment hook's answer.
   */
  via_handbook_title?: string | null;
}

/**
 * The user-scoped form: the same predicates over every live policy for one
 * person. Closes their rows where the target no longer names them (when
 * `close` is set: a status flip), opens or re-opens rows where it does.
 * Every row it opens is a person added to an audience after the switch-on
 * (a new account, a re-enabled one), so it takes the new-joiner days from
 * the cascade (the space, the workspace, the built-in) rather than the
 * policy's deadline rule; a fixed date still ahead wins in both cases.
 */
async function reconcileUserOn(
  client: Queryable,
  userId: number,
  opts: { defaults: AudienceDefaults; source: "rules" | "new_member"; auto: boolean; close: boolean }
): Promise<ReconcileResult & { opened: EnrolledPolicy[] }> {
  let closed = 0;
  if (opts.close) {
    const c = await client.query(
      `UPDATE policy_assignments pa
       SET removed_at = now(), removed_reason = ${audienceRemovedReasonSql(SAVED_AUDIENCE)}
       FROM ${AUDIENCE_FROM}, users u
       WHERE pa.user_id = $1 AND u.id = pa.user_id AND d.id = pa.document_id
         AND pa.removed_at IS NULL AND ${AUDIENCE_POLICY}
         AND NOT (${IN_AUDIENCE})`,
      [userId]
    );
    closed = c.rowCount ?? 0;
  }
  const joiner = opts.source === "new_member";
  // A new account's row reads 'set' when an onboarding set's rule names them
  // (D3: autoAssignPolicies writes it just before this), else 'new_member'.
  const source = joiner ? audienceJoinerSourceSql(SAVED_AUDIENCE) : audienceSourceSql(SAVED_AUDIENCE);
  // The policy's own "Enrol new joiners automatically" gates the automatic
  // paths; for a new account an active set that auto-assigns the policy is
  // the explicit onboarding instruction and admits them past it (D3).
  const gate = joiner ? `(COALESCE(ps.assign_new_members, 1) = 1 OR ${SET_AUTO_ASSIGNS})` : "COALESCE(ps.assign_new_members, 1) = 1";
  const due = dueAtSql({ from: "now()", workspace: "$2", timeZone: "$3", key: "new_joiner_days" });
  const opened = await client.query<{ document_id: number; due_at: string | null; inserted: boolean }>(
    `INSERT INTO policy_assignments (document_id, user_id, source, due_at, cycle_started_at)
     SELECT d.id, u.id, ${source}, ${due}, d.ack_revision_at
     FROM ${AUDIENCE_FROM}, users u
     WHERE u.id = $1 AND ${AUDIENCE_POLICY}
       AND ($4::boolean = false OR ${gate})
       AND ${IN_AUDIENCE}
       -- As reconcilePolicyOn: lock only for the rows this inserts or re-opens.
       AND NOT EXISTS (SELECT 1 FROM policy_assignments op WHERE op.document_id = d.id AND op.user_id = u.id AND op.removed_at IS NULL)
     FOR KEY SHARE OF u
     ${AUDIENCE_REOPEN_AFRESH}
     RETURNING document_id, due_at, (xmax = 0) AS inserted`,
    [userId, opts.defaults.new_joiner_days, opts.defaults.timeZone, opts.auto]
  );
  let added = 0;
  let reopened = 0;
  for (const r of opened.rows) {
    if (r.inserted) added++;
    else reopened++;
  }
  const ids = opened.rows.map((r) => r.document_id);
  const titles =
    ids.length === 0
      ? []
      : (await client.query<{ id: number; title: string }>("SELECT id, title FROM documents WHERE id = ANY($1)", [ids])).rows;
  const titleOf = new Map(titles.map((t) => [t.id, t.title]));
  const rows = opened.rows
    .map((r) => ({ id: r.document_id, title: titleOf.get(r.document_id) ?? "", due_at: r.due_at }))
    .sort((a, b) => (a.due_at ?? "9").localeCompare(b.due_at ?? "9") || a.title.localeCompare(b.title));
  return { added, closed, reopened, opened: rows };
}

/** The audit row for a policy whose audience moved (ack.audience_reconciled), written only when something did. A dynamic import: lib/audit imports this module. */
async function auditAudienceMoved(doc: { id: number; title: string }, r: ReconcileResult): Promise<void> {
  if (r.added + r.closed + r.reopened === 0) return;
  try {
    const { audit } = await import("./audit");
    await audit({
      actor: { id: null, name: "system" },
      action: "ack.audience_reconciled",
      targetType: "document",
      targetId: doc.id,
      targetLabel: doc.title,
      details: { doc_id: doc.id, added: r.added, closed: r.closed, reopened: r.reopened },
    });
  } catch (e) {
    console.error("[ack] could not audit the audience change:", e);
  }
}

/**
 * Reconcile each policy in its own transaction, one after the other. A
 * policy whose reconcile throws (a lock timeout, a bad rule) is logged and
 * counted in `failed`; the rest of the list still runs, and the hourly
 * sweep is the safety net for the one that did not.
 */
async function reconcileEach(
  docs: { id: number; title: string }[],
  opts: { defaults: AudienceDefaults; auto: boolean; narrowing?: AudienceNarrowing }
): Promise<ReconcileResult & { failed: number }> {
  const total: ReconcileResult & { failed: number } = { added: 0, closed: 0, reopened: 0, failed: 0 };
  for (const d of docs) {
    try {
      const r = await reconcilePolicyAssignments(null, d.id, opts);
      total.added += r.added;
      total.closed += r.closed;
      total.reopened += r.reopened;
      await auditAudienceMoved(d, r);
    } catch (e) {
      total.failed++;
      console.error(`[ack] could not reconcile policy ${d.id}:`, e);
    }
  }
  return total;
}

/**
 * The hourly safety net (first in lib/compliance's complianceHourly):
 * every live policy against its audience, so a role granted or revoked in
 * Roles & permissions (not hooked: too many writers) takes effect within
 * the hour, and a settings row missing after a rolling deploy heals. One
 * ack.audience_reconciled row per policy whose rows moved; `failed` counts
 * the policies whose reconcile threw (logged, the others still ran).
 */
export async function reconcileAllPolicies(
  opts: { documentIds?: number[] } = {}
): Promise<ReconcileResult & { policies: number; failed: number }> {
  await ready();
  const defaults = await workspaceAudienceDefaults();
  // `documentIds` limits the sweep (tests sharing a database); the tick passes nothing.
  const docs = await q<{ id: number; title: string }>(
    `SELECT d.id, d.title FROM documents d
     WHERE ${AUDIENCE_POLICY} AND ($1::int[] IS NULL OR d.id = ANY($1::int[]))
     ORDER BY d.id`,
    [opts.documentIds ?? null]
  );
  const total = await reconcileEach(docs, { defaults, auto: true });
  return { ...total, policies: docs.length };
}

/** What the group hooks moved since the last drain: the directory sync report's "Policy audiences updated: +12 / −3". */
const audienceSyncTally = { added: 0, closed: 0 };

/** Read and reset the tally. The scheduled sync drains it before and after a run; a manual group edit in between is counted with the run, which is the truth of what the hour changed. */
export function drainAudienceSyncTally(): { added: number; closed: number } {
  const out = { ...audienceSyncTally };
  audienceSyncTally.added = 0;
  audienceSyncTally.closed = 0;
  return out;
}

/**
 * SQL predicate: does the group `$2` reach the private space `spaceAlias`
 * (a space.member grant on it, or space.read_all held globally, whichever
 * role carries them)? Over the parameter the group statements bind.
 */
const GROUP_REACHES_PRIVATE = (spaceAlias: string) => `(${spaceAlias}.visibility = 'private'
       AND (EXISTS (SELECT 1 FROM (${GRANT_SUBJECTS("space.member")}) g WHERE g.space_id = ${spaceAlias}.id AND g.group_id = $2::int)
            OR EXISTS (SELECT 1 FROM role_assignments ra
                       JOIN role_permissions rp ON rp.role_id = ra.role_id AND rp.permission = 'space.read_all'
                       WHERE ra.scope_type = 'global' AND ra.group_id = $2::int)))`;

/**
 * The live policies a group's membership reaches, over `$1` (the group id
 * as text, the rules' ref) and `$2` (the id): a rule naming the group,
 * every policy in a private space the group reaches, and (Handbooks
 * 1.18.0) every policy in a PUBLISHED handbook whose audience names the
 * group or whose owning space is a private one the group reaches — the
 * handbook's readers are within those policies' ceiling
 * (ACK_DOC_VISIBILITY). A private space the group holds nothing on is left
 * to the hourly sweep: a sync of many groups must not reconcile every
 * private-space policy per group.
 */
const GROUP_POLICIES_SQL = `SELECT d.id, d.title FROM documents d JOIN spaces s ON s.id = d.space_id
     WHERE ${AUDIENCE_POLICY}
       AND (${GROUP_REACHES_PRIVATE("s")}
            OR EXISTS (SELECT 1 FROM policy_audience_rules r
                       WHERE r.document_id = d.id AND r.kind = 'group' AND r.ref = $1::text)
            OR EXISTS (SELECT 1 FROM handbook_items ghi
                         JOIN handbooks gh ON gh.id = ghi.handbook_id AND gh.status = 'published'
                         LEFT JOIN spaces ghs ON ghs.id = gh.space_id
                        WHERE ghi.document_id = d.id
                          AND (EXISTS (SELECT 1 FROM handbook_audience gha WHERE gha.handbook_id = gh.id AND gha.group_id = $2::int)
                               OR (ghs.id IS NOT NULL AND ${GROUP_REACHES_PRIVATE("ghs")}))))
     ORDER BY d.id`;

/** A group's membership changed (a manual edit, an Entra or Google sync): the policies it reaches (GROUP_POLICIES_SQL). */
export async function reconcilePoliciesForGroup(groupId: number): Promise<ReconcileResult> {
  await ready();
  const defaults = await workspaceAudienceDefaults();
  const docs = await q<{ id: number; title: string }>(GROUP_POLICIES_SQL, [String(groupId), groupId]);
  const total = await reconcileEach(docs, { defaults, auto: true, narrowing: "left_group" });
  audienceSyncTally.added += total.added + total.reopened;
  audienceSyncTally.closed += total.closed;
  return total;
}

/**
 * A space's visibility or its member grants changed: every live policy in
 * it, and (Handbooks 1.18.0) every live policy in a published handbook the
 * space owns, whose readers are the space's (handbookAudienceAdmitsSql).
 */
export async function reconcilePoliciesForSpace(spaceId: number): Promise<ReconcileResult> {
  await ready();
  const defaults = await workspaceAudienceDefaults();
  const docs = await q<{ id: number; title: string }>(
    `SELECT d.id, d.title FROM documents d
      WHERE ${AUDIENCE_POLICY}
        AND (d.space_id = $1
             OR EXISTS (SELECT 1 FROM handbook_items shi
                          JOIN handbooks sh ON sh.id = shi.handbook_id AND sh.status = 'published'
                         WHERE shi.document_id = d.id AND sh.space_id = $1))
      ORDER BY d.id`,
    [spaceId]
  );
  return reconcileEach(docs, { defaults, auto: true });
}

/**
 * Handbooks 1.18.0: these live policies, each against its audience — the
 * ones a delete is about to take a path away from (a group whose handbook
 * audience rows cascade, a space whose handbooks do), captured before the
 * delete because the rows that named them are gone after it.
 */
export async function reconcilePoliciesForDocuments(
  docIds: number[],
  opts: { narrowing?: AudienceNarrowing } = {}
): Promise<ReconcileResult> {
  if (docIds.length === 0) return { ...NO_CHANGE };
  await ready();
  const defaults = await workspaceAudienceDefaults();
  const docs = await q<{ id: number; title: string }>(
    `SELECT d.id, d.title FROM documents d WHERE ${AUDIENCE_POLICY} AND d.id = ANY($1::int[]) ORDER BY d.id`,
    [docIds]
  );
  return reconcileEach(docs, { defaults, auto: true, narrowing: opts.narrowing });
}

/**
 * Handbooks 1.18.0: a handbook was published or unpublished, its contents
 * changed, or its audience did — every live policy it holds (or held:
 * `extraDocIds`, the ones a contents change just removed), since its
 * readers are within those policies' ceiling only while it is published
 * (ACK_DOC_VISIBILITY). Automatic, like a space change.
 */
export async function reconcilePoliciesForHandbook(handbookId: number, extraDocIds: number[] = []): Promise<ReconcileResult> {
  await ready();
  const defaults = await workspaceAudienceDefaults();
  const docs = await q<{ id: number; title: string }>(
    `SELECT d.id, d.title FROM documents d
      WHERE ${AUDIENCE_POLICY}
        AND (d.id IN (SELECT hi.document_id FROM handbook_items hi WHERE hi.handbook_id = $1) OR d.id = ANY($2::int[]))
      ORDER BY d.id`,
    [handbookId, extraDocIds]
  );
  return reconcileEach(docs, { defaults, auto: true });
}

/**
 * An account's status flipped (updateUser, scimUpdateUser): disabling
 * closes every open row with 'disabled'; re-enabling re-opens them with a
 * fresh cycle and deadline, and opens rows for policies that admit the
 * person now. User-scoped, so it costs two statements whatever the
 * workspace's size.
 */
export async function reconcilePoliciesForUser(userId: number): Promise<ReconcileResult> {
  await ready();
  const defaults = await workspaceAudienceDefaults();
  const r = await reconcileUserOn(pool(), userId, { defaults, source: "rules", auto: true, close: true });
  if (r.added + r.closed + r.reopened > 0) {
    try {
      const { audit } = await import("./audit");
      const who = await getUserById(userId);
      await audit({
        actor: { id: null, name: "system" },
        action: "ack.audience_reconciled",
        targetType: "user",
        targetId: userId,
        targetLabel: who?.name || who?.username || String(userId),
        details: { user_id: userId, added: r.added, closed: r.closed, reopened: r.reopened, policies: r.opened.map((p) => p.id) },
      });
    } catch (e) {
      console.error("[ack] could not audit the audience change:", e);
    }
  }
  return { added: r.added, closed: r.closed, reopened: r.reopened };
}

/**
 * A new account (createUser, scimCreateUser, createSsoUser, beside
 * autoAssignTraining): a row for every policy whose audience admits them
 * and enrols new joiners, source 'new_member', due the new-joiner days from
 * now, never a past date; then one welcome notice listing them through the
 * outbox (lib/compliance notifyWelcome; a single policy goes as the usual
 * request) and ack.auto_enrolled {user_id, policies}. A disabled account
 * (a SCIM push with active: false) gets nothing: the target is active
 * people, and the status flip enrols them later.
 */
export async function autoAssignPolicies(
  userId: number
): Promise<{ policies: EnrolledPolicy[]; outbox_id: number | null }> {
  await ready();
  const defaults = await workspaceAudienceDefaults();
  // The onboarding sets (D3, 1.14.0): every live, targeted member policy of
  // an active set with "Auto-assign to new joiners" on gets a user rule
  // naming the joiner, tagged with the set, exactly as assigning the set to
  // them would write it. The reconcile below then admits them with source
  // 'set' (and the new-joiner days), and the hourly sweep keeps the row,
  // because the rule names them. A space-mode member needs no rule: the
  // joiner is admitted as everyone is, within the space's visibility; a
  // member in a private space they cannot see is not reached (the ceiling).
  // One rule per policy (the lowest set id when two sets share a policy).
  await pool().query(
    `INSERT INTO policy_audience_rules (document_id, kind, ref, effect, set_id)
     SELECT DISTINCT ON (sd.document_id) sd.document_id, 'user', $1::text, 'include', sd.set_id
     FROM policy_set_docs sd
     JOIN policy_sets ps_set ON ps_set.id = sd.set_id AND ps_set.active = 1 AND ps_set.assign_new_members = 1
     JOIN documents d ON d.id = sd.document_id
     JOIN policy_settings ps ON ps.document_id = d.id AND ps.audience_mode = 'targeted'
     WHERE ${AUDIENCE_POLICY}
     ORDER BY sd.document_id, sd.set_id
     ON CONFLICT (document_id, kind, ref, effect) DO UPDATE SET set_id = EXCLUDED.set_id`,
    [String(userId)]
  );
  const r = await reconcileUserOn(pool(), userId, { defaults, source: "new_member", auto: true, close: false });
  if (r.opened.length === 0) return { policies: [], outbox_id: null };
  try {
    const { audit } = await import("./audit");
    const who = await getUserById(userId);
    await audit({
      actor: { id: null, name: "system" },
      action: "ack.auto_enrolled",
      targetType: "user",
      targetId: userId,
      targetLabel: who?.name || who?.username || String(userId),
      details: { user_id: userId, policies: r.opened.map((p) => p.id), titles: r.opened.map((p) => p.title) },
    });
  } catch (e) {
    console.error("[ack] could not audit the enrollment:", e);
  }
  let outboxId: number | null = null;
  try {
    const { notifyWelcome } = await import("./compliance");
    outboxId = await notifyWelcome(userId, r.opened);
  } catch (e) {
    console.error("[ack] could not queue the welcome notice:", e);
  }
  return { policies: r.opened, outbox_id: outboxId };
}

/** The audience half of policy_settings with its rules, as the Settings tab and GET /ack-settings read it. */
export interface PolicyAudience {
  audience_mode: AudienceMode;
  rules: AudienceRule[];
  exclude_stewards: boolean;
  assign_new_members: boolean;
}

/** What saveAudienceRules accepts: any subset; `rules` replaces the whole list. */
export interface PolicyAudiencePatch {
  audience_mode?: AudienceMode;
  rules?: AudienceRule[];
  exclude_stewards?: boolean;
  assign_new_members?: boolean;
}

/** The saved rules of a policy, in the order they were written. */
export async function listAudienceRules(docId: number): Promise<AudienceRule[]> {
  return q<AudienceRule>(
    "SELECT kind, ref, effect FROM policy_audience_rules WHERE document_id = $1 ORDER BY id",
    [docId]
  );
}

async function policyAudienceOn(client: Queryable, docId: number): Promise<PolicyAudience | null> {
  const s = await client.query<{ audience_mode: string; exclude_stewards: number; assign_new_members: number }>(
    "SELECT audience_mode, exclude_stewards, assign_new_members FROM policy_settings WHERE document_id = $1",
    [docId]
  );
  const row = s.rows[0];
  if (!row) return null;
  const rules = await client.query<AudienceRule>(
    "SELECT kind, ref, effect FROM policy_audience_rules WHERE document_id = $1 ORDER BY id",
    [docId]
  );
  return {
    audience_mode: row.audience_mode === "targeted" ? "targeted" : "space",
    rules: rules.rows,
    exclude_stewards: row.exclude_stewards === 1,
    assign_new_members: row.assign_new_members === 1,
  };
}

/** The policy's audience; null when it has no settings row yet (then it is in space mode with the defaults). */
export async function getPolicyAudience(docId: number): Promise<PolicyAudience | null> {
  await ready();
  return policyAudienceOn(pool(), docId);
}

/** The whole policy_settings row (the deadline and reminder numbers are the E1/E2 agents' to write); null without one. */
export async function getPolicySettings(docId: number): Promise<PolicySettings | null> {
  const r = await q<PolicySettings>(
    `SELECT document_id, audience_mode, assign_new_members, exclude_stewards, owner_user_id,
            due_days, due_at::text AS due_at, remind_before_days, remind_every_days, escalate_after_days,
            nudge_every_days, requested_by, requested_at
     FROM policy_settings WHERE document_id = $1`,
    [docId]
  );
  return r[0] ?? null;
}

/** The deadline (E1) and reminder (E2) columns of policy_settings a PATCH /ack-settings may set: null = inherit; a key absent = untouched. */
export interface PolicySettingsNumbersPatch {
  due_days?: number | null;
  /** A fixed deadline as 'YYYY-MM-DD'. */
  due_at?: string | null;
  remind_before_days?: number | null;
  remind_every_days?: number | null;
  escalate_after_days?: number | null;
  nudge_every_days?: number | null;
  owner_user_id?: number | null;
}

/**
 * Write a policy's own deadline rule, reminder cadence and owner (the
 * Settings tab's Deadline and Reminders cards, wave 2 of 1.13.0). The row is
 * created when the policy has none yet (a 1.12.0 switch-on), only the keys
 * present are touched, and the row is answered as stored. Null when the
 * document is gone. The caller moves deadlines (movePolicyDeadlines) and
 * audits; nothing here reconciles or notifies.
 */
export async function updatePolicySettings(
  docId: number,
  patch: PolicySettingsNumbersPatch
): Promise<PolicySettings | null> {
  const exists = await q("SELECT 1 FROM documents WHERE id = $1", [docId]);
  if (exists.length === 0) return null;
  await q("INSERT INTO policy_settings (document_id) VALUES ($1) ON CONFLICT (document_id) DO NOTHING", [docId]);
  const has = (key: keyof PolicySettingsNumbersPatch) => Object.prototype.hasOwnProperty.call(patch, key);
  await q(
    `UPDATE policy_settings
        SET due_days = CASE WHEN $2::boolean THEN $3::int ELSE due_days END,
            due_at = CASE WHEN $4::boolean THEN $5::date ELSE due_at END,
            remind_before_days = CASE WHEN $6::boolean THEN $7::int ELSE remind_before_days END,
            remind_every_days = CASE WHEN $8::boolean THEN $9::int ELSE remind_every_days END,
            escalate_after_days = CASE WHEN $10::boolean THEN $11::int ELSE escalate_after_days END,
            nudge_every_days = CASE WHEN $12::boolean THEN $13::int ELSE nudge_every_days END,
            owner_user_id = CASE WHEN $14::boolean THEN $15::int ELSE owner_user_id END
      WHERE document_id = $1`,
    [
      docId,
      has("due_days"),
      patch.due_days ?? null,
      has("due_at"),
      patch.due_at ?? null,
      has("remind_before_days"),
      patch.remind_before_days ?? null,
      has("remind_every_days"),
      patch.remind_every_days ?? null,
      has("escalate_after_days"),
      patch.escalate_after_days ?? null,
      has("nudge_every_days"),
      patch.nudge_every_days ?? null,
      has("owner_user_id"),
      patch.owner_user_id ?? null,
    ]
  );
  return getPolicySettings(docId);
}

/**
 * Save a policy's audience (PATCH /ack-settings with audience_mode, rules,
 * exclude_stewards, assign_new_members) and reconcile its rows in the same
 * transaction, so the toast's counts are what the save did. `rules` must
 * already be sanitizeRules' output. Space mode means everyone who can see
 * the space: a save in space mode deletes the policy's rules, whatever the
 * patch carries, so a later move to targeted mode starts from nothing and
 * no stored exclusion keeps anyone out of "everyone". A save tells the
 * people it adds: one 'request' outbox row limited to the rows it opened
 * or re-opened (the drain words it per recipient and their due date; a
 * paused policy's row is dropped at delivery), queued in the same
 * transaction. Answers the audience as stored with the counts, or null
 * when the document is gone. The caller audits ack.audience_set {mode,
 * rules, added, closed}; `actor` and `origin` go on the outbox row.
 */
export async function saveAudienceRules(
  docId: number,
  patch: PolicyAudiencePatch,
  opts: { actor?: AckActor | null; origin?: string } = {}
): Promise<(PolicyAudience & ReconcileResult) | null> {
  await ready();
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    const exists = await client.query("SELECT 1 FROM documents WHERE id = $1", [docId]);
    if (exists.rowCount === 0) {
      await client.query("ROLLBACK");
      return null;
    }
    await client.query(
      "INSERT INTO policy_settings (document_id) VALUES ($1) ON CONFLICT (document_id) DO NOTHING",
      [docId]
    );
    const saved = await client.query<{ audience_mode: string }>(
      `UPDATE policy_settings
       SET audience_mode = COALESCE($2::text, audience_mode),
           exclude_stewards = COALESCE($3::int, exclude_stewards),
           assign_new_members = COALESCE($4::int, assign_new_members)
       WHERE document_id = $1
       RETURNING audience_mode`,
      [
        docId,
        patch.audience_mode ?? null,
        patch.exclude_stewards === undefined ? null : patch.exclude_stewards ? 1 : 0,
        patch.assign_new_members === undefined ? null : patch.assign_new_members ? 1 : 0,
      ]
    );
    const spaceMode = saved.rows[0]?.audience_mode === "space";
    const rules = spaceMode ? [] : patch.rules;
    if (rules) {
      // Space mode clears every rule (1.13.0, decision 3). Targeted mode
      // replaces the rules the Settings tab owns and keeps the ones a policy
      // set wrote (D3, set_id): a set's membership is the set's to change,
      // through its own assignment, and a card save must not untag or drop
      // it. A rule the card re-sends that a set already holds conflicts and
      // stays the set's (ON CONFLICT DO NOTHING below).
      await client.query(
        spaceMode
          ? "DELETE FROM policy_audience_rules WHERE document_id = $1"
          : "DELETE FROM policy_audience_rules WHERE document_id = $1 AND set_id IS NULL",
        [docId]
      );
      if (rules.length > 0) {
        await client.query(
          `INSERT INTO policy_audience_rules (document_id, kind, ref, effect)
           SELECT $1, r.kind, r.ref, r.effect
           FROM jsonb_to_recordset($2::jsonb) AS r(kind text, ref text, effect text)
           ON CONFLICT DO NOTHING`,
          [docId, JSON.stringify(rules)]
        );
      }
    }
    const { told, ...counts } = await reconcilePolicyOn(client, docId, { auto: false });
    if (told.length > 0) {
      await insertAckOutbox(client, {
        document_id: docId,
        mode: "request",
        source: "manual",
        actor: opts.actor ?? null,
        user_ids: told,
        origin: opts.origin ?? "",
      });
    }
    const state = await policyAudienceOn(client, docId);
    await client.query("COMMIT");
    // H3: policy.requested (1.14.0), after the commit so the event reads the
    // rows, for the people this save started asking (counts only, one event
    // per save); nothing when it added nobody, as the set path does.
    if (told.length > 0) emitPolicyRequestedLater(docId, { actor: opts.actor?.name ?? "", people: told.length, origin: opts.origin });
    return { ...(state as PolicyAudience), ...counts };
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/** What GET /ack-settings?preview=1 answers: the audience a draft of the rules would reach. */
export interface AudiencePreview {
  /** Active people the rules name who can see the space: the rows a save would hold open. */
  count: number;
  /** Active people a targeted rule names who cannot see the space (0 in space mode): shown as "No access", not enrolled. */
  no_access: number;
  /** The first five names, alphabetically. */
  sample: string[];
}

/**
 * Count an audience without writing it: the Settings tab's live line
 * "Applies to 412 people · 3 without access". The same predicates as the
 * reconcile over rules from the request (sanitizeRules first), so the
 * preview and the save cannot disagree.
 */
export async function previewAudience(
  docId: number,
  input: { audience_mode: AudienceMode; rules: AudienceRule[]; exclude_stewards: boolean }
): Promise<AudiencePreview> {
  await ready();
  const a = audienceSql(audienceRulesFromJson("$2"), "$3::text", "$4::boolean");
  const r = await q<{ count: number; no_access: number; sample: string[] | null }>(
    `WITH cand AS (
       SELECT u.name, (${ACK_DOC_VISIBILITY}) AS visible
       FROM documents d JOIN spaces s ON s.id = d.space_id, users u
       WHERE d.id = $1 AND u.status = 'active' AND ${audienceAdmitsSql(a)}
     )
     SELECT COUNT(*) FILTER (WHERE visible)::int AS count,
            COUNT(*) FILTER (WHERE NOT visible AND $3::text = 'targeted')::int AS no_access,
            (SELECT array_agg(x.name) FROM (SELECT c.name FROM cand c WHERE c.visible ORDER BY c.name LIMIT 5) x) AS sample
     FROM cand`,
    [docId, JSON.stringify(input.rules), input.audience_mode, input.exclude_stewards]
  );
  const row = r[0];
  return { count: row?.count ?? 0, no_access: row?.no_access ?? 0, sample: row?.sample ?? [] };
}

/** Does this policy ask this person right now (an open row)? The ack route's and the document page's gate. */
export async function hasOpenAssignment(docId: number, userId: number): Promise<boolean> {
  const r = await q<{ one: number }>(
    `SELECT 1 AS one FROM policy_assignments pa WHERE pa.document_id = $1 AND pa.user_id = $2 AND ${PA_OPEN}`,
    [docId, userId]
  );
  return r.length > 0;
}

/**
 * Can this account see this space right now: an active account that passes
 * the audience's visibility rule (a public or internal space, space.read_all,
 * or a space.member grant). The owner pickers' gate (E2 fix round: an
 * escalation must never reach a person who cannot open the policy) and the
 * same predicate escalationRecipients applies at the tick.
 */
export async function canSeeSpace(userId: number, spaceId: number): Promise<boolean> {
  const r = await q<{ one: number }>(
    `SELECT 1 AS one FROM users u JOIN spaces s ON s.id = $2
      WHERE u.id = $1 AND u.status = 'active' AND ${ACK_VISIBILITY}`,
    [userId, spaceId]
  );
  return r.length > 0;
}

/**
 * The policies a person owes right now: open rows of an active account on
 * published, required, unretired policies with no current confirmation,
 * earliest deadline first. The welcome notice lists these at delivery, so
 * a policy confirmed or retired between enqueue and the tick is not named.
 */
export async function listOwedPoliciesFor(userId: number): Promise<EnrolledPolicy[]> {
  return q<EnrolledPolicy>(
    `SELECT d.id, d.title, pa.due_at, ${viaHandbookTitleSql("u.id")} AS via_handbook_title
     FROM policy_assignments pa
     JOIN users u ON u.id = pa.user_id
     JOIN documents d ON d.id = pa.document_id
     JOIN spaces s ON s.id = d.space_id
     WHERE pa.user_id = $1 AND ${PA_OWES}
       AND d.ack_required = 1 AND d.status = 'published' AND d.deleted_at IS NULL
       AND d.branch_of IS NULL AND d.ack_retired_at IS NULL
       AND NOT EXISTS (
         SELECT 1 FROM acknowledgements a
         WHERE a.document_id = d.id AND a.user_id = pa.user_id AND ${ACK_CURRENT_PA}
       )
     ORDER BY pa.due_at NULLS LAST, d.title, d.id`,
    [userId]
  );
}

/** The notice rows one outbox row wrote for one person (a welcome writes one per policy): a retry adds its channel to each. */
export async function ackNoticeIdsFor(outboxId: number, userId: number): Promise<number[]> {
  const rows = await q<{ id: number }>("SELECT id FROM ack_notices WHERE outbox_id = $1 AND user_id = $2 ORDER BY id", [
    outboxId,
    userId,
  ]);
  return rows.map((r) => r.id);
}

// --- Policy sets (D3, 1.14.0) ---------------------------------------------------------
//
// A set (policy_sets, policy_set_docs) is a named, ordered bundle of policies
// a manager assigns to people, groups or everyone as one unit, and that every
// new account lands on when it auto-assigns. A set owns no rows of its own:
// assigning it writes the same include rules onto every member policy
// (policy_audience_rules.set_id names the set, so a row it admits reads
// source 'set'), moves a member to targeted mode unless it already asks
// everyone who can see its space (a set never narrows: such a member is left
// alone and reported), switches on a member that did not yet require
// confirmation, and reconciles each member exactly as a save of its audience
// does, in the same per-policy transaction, so every count keeps reading
// policy_assignments. Assigning to everyone puts each member in space mode
// (its rules cleared, as a save in space mode does). A deactivated set stops
// auto-assigning and can no longer be assigned; nothing it wrote moves.
// Deleting a set leaves its rules (set_id NULL) and every row: policies and
// confirmations stay, only the set is removed. The routes answer the
// sentences in lib/policy-sets; the data layer throws them as PolicySetError.

/** The 400 / 404 / 409 a set operation refuses with, carrying the status the route answers. */
export class PolicySetError extends Error {
  constructor(
    public readonly status: 400 | 404 | 409,
    message: string
  ) {
    super(message);
    this.name = "PolicySetError";
  }
}

/** An active set that auto-assigns names the policy `d` (the new-account reconcile's gate past the policy's own "Enrol new joiners" switch). */
const SET_AUTO_ASSIGNS = `EXISTS (
    SELECT 1 FROM policy_set_docs sd JOIN policy_sets ps_set ON ps_set.id = sd.set_id
    WHERE sd.document_id = d.id AND ps_set.active = 1 AND ps_set.assign_new_members = 1)`;

/**
 * The active sets a policy `d` belongs to, for one row: `names` by name
 * (case-insensitively, then id) and `position` in the first of them (the
 * My policies grouping). One row always comes back (an aggregate), so it
 * drops in as CROSS JOIN LATERAL.
 */
const POLICY_SET_MEMBERSHIP_SQL = `
    SELECT COALESCE(array_agg(p.name ORDER BY lower(p.name), p.id), '{}'::text[]) AS names,
           (array_agg(sd.position ORDER BY lower(p.name), p.id))[1] AS position
    FROM policy_set_docs sd JOIN policy_sets p ON p.id = sd.set_id
    WHERE sd.document_id = d.id AND p.active = 1`;

/**
 * The set rows with their ordered members (trashed documents left out) and
 * their progress over the members' open rows of active accounts on live
 * policies: asked, confirmed (a current confirmation), overdue (past the
 * deadline and the policy's grace, unconfirmed). Active sets first, then by
 * name. `$1` is the workspace's overdue grace (paOverdueSql).
 */
function policySetRowsSql(where: string): string {
  return `
    SELECT p.id, p.name, p.description, p.active, p.assign_new_members, p.created_at, p.deactivated_at,
           COALESCE((SELECT json_agg(json_build_object('id', d.id, 'title', d.title, 'space_name', s.name, 'space_icon', s.icon,
                                                       'position', sd.position, 'ack_required', d.ack_required)
                                     ORDER BY sd.position, d.id)
                     FROM policy_set_docs sd
                     JOIN documents d ON d.id = sd.document_id
                     JOIN spaces s ON s.id = d.space_id
                     WHERE sd.set_id = p.id AND d.deleted_at IS NULL), '[]'::json) AS docs,
           prog.required, prog.confirmed, prog.overdue
    FROM policy_sets p
    CROSS JOIN LATERAL (
      SELECT COUNT(*)::int AS required,
             COUNT(*) FILTER (WHERE x.cur)::int AS confirmed,
             COUNT(*) FILTER (WHERE NOT x.cur AND x.overdue)::int AS overdue
      FROM (
        SELECT EXISTS (SELECT 1 FROM acknowledgements a
                       WHERE a.document_id = d.id AND a.user_id = pa.user_id AND ${ACK_CURRENT_PA}) AS cur,
               (${paOverdueSql("$1")}) AS overdue
        FROM policy_set_docs sd
        JOIN documents d ON d.id = sd.document_id
        JOIN spaces s ON s.id = d.space_id
        JOIN policy_assignments pa ON pa.document_id = d.id
        JOIN users u ON u.id = pa.user_id
        WHERE sd.set_id = p.id AND ${MY_POLICY_DOC} AND ${PA_OWES}
      ) x
    ) prog
    ${where}
    ORDER BY p.active DESC, lower(p.name), p.id`;
}

type PolicySetRaw = Omit<PolicySetRow, "progress"> & { required: number; confirmed: number; overdue: number };

function policySetRow(r: PolicySetRaw): PolicySetRow {
  const { required, confirmed, overdue, ...rest } = r;
  return {
    ...rest,
    docs: rest.docs ?? [],
    progress: { required, confirmed, overdue, pct: required > 0 ? Math.round((confirmed * 100) / required) : 0 },
  };
}

/** Every set, active ones first, each with its ordered members and progress (GET /api/admin/compliance/sets, the page). */
export async function listPolicySets(): Promise<PolicySetRow[]> {
  const grace = await workspaceOverdueGraceDays();
  const rows = await q<PolicySetRaw>(policySetRowsSql(""), [grace]);
  return rows.map(policySetRow);
}

/** One set with its members and progress; null when there is none. */
export async function getPolicySet(id: number): Promise<PolicySetRow | null> {
  const grace = await workspaceOverdueGraceDays();
  const rows = await q<PolicySetRaw>(policySetRowsSql("WHERE p.id = $2"), [grace, id]);
  return rows[0] ? policySetRow(rows[0]) : null;
}

/**
 * The documents a set may hold (the page's "Add policies in order…"
 * picker): published, not a branch, not trashed, not a retired policy;
 * whether or not they require confirmation yet (assigning the set switches
 * the rest on). By space, then title.
 */
export async function policySetCandidates(): Promise<
  { id: number; title: string; space_name: string; space_icon: string; ack_required: number }[]
> {
  return q(
    `SELECT d.id, d.title, s.name AS space_name, s.icon AS space_icon, d.ack_required
     FROM documents d JOIN spaces s ON s.id = d.space_id
     WHERE d.status = 'published' AND d.deleted_at IS NULL AND d.branch_of IS NULL AND d.ack_retired_at IS NULL
     ORDER BY s.name, d.title, d.id`
  );
}

/** Serialise the name check across concurrent creates and renames (one transaction-scoped advisory lock; no unique index beyond the contract's schema). */
async function lockSetNames(client: Queryable): Promise<void> {
  await client.query("SELECT pg_advisory_xact_lock(hashtext('policy_sets:name'))");
}

/** 409 when another active set carries the name, case-insensitively (a deactivated set frees its name). */
async function assertSetNameFree(client: Queryable, name: string, exceptId: number | null): Promise<void> {
  const r = await client.query(
    "SELECT 1 FROM policy_sets WHERE active = 1 AND lower(name) = lower($1) AND ($2::int IS NULL OR id <> $2::int)",
    [name, exceptId]
  );
  if ((r.rowCount ?? 0) > 0) throw new PolicySetError(409, SET_NAME_TAKEN);
}

/** 400 unless every id is a published, unretired, non-branch document that is not in the trash. */
async function assertSetDocs(client: Queryable, docIds: number[]): Promise<void> {
  const r = await client.query(
    `SELECT COUNT(*)::int AS n FROM documents
     WHERE id = ANY($1) AND status = 'published' AND deleted_at IS NULL AND branch_of IS NULL AND ack_retired_at IS NULL`,
    [docIds]
  );
  if ((r.rows[0]?.n ?? 0) !== docIds.length) throw new PolicySetError(400, SET_DOCS_INVALID);
}

/** Replace a set's members in the given order (positions 0..n-1). */
async function writeSetDocs(client: Queryable, setId: number, docIds: number[]): Promise<void> {
  await client.query("DELETE FROM policy_set_docs WHERE set_id = $1", [setId]);
  await client.query(
    `INSERT INTO policy_set_docs (set_id, document_id, position)
     SELECT $1, x.id, x.ord - 1 FROM unnest($2::int[]) WITH ORDINALITY AS x(id, ord)`,
    [setId, docIds]
  );
}

/**
 * Create a set (POST /api/admin/compliance/sets). `input` is parseSetInput's
 * output: the name trimmed and within its length, the ids deduped and in
 * the set's order. Throws PolicySetError 409 when an active set has the
 * name, 400 when an id is not a published document. Nothing is assigned
 * here; the caller audits ack.set_created.
 */
export async function createPolicySet(input: PolicySetInput, actor: AckActor): Promise<PolicySetRow> {
  await ready();
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    await lockSetNames(client);
    await assertSetNameFree(client, input.name, null);
    await assertSetDocs(client, input.doc_ids);
    const r = await client.query<{ id: number }>(
      "INSERT INTO policy_sets (name, description, assign_new_members, created_by) VALUES ($1, $2, $3, $4) RETURNING id",
      [input.name, input.description, input.assign_new_members ? 1 : 0, actor.id]
    );
    await writeSetDocs(client, r.rows[0].id, input.doc_ids);
    await client.query("COMMIT");
    return (await getPolicySet(r.rows[0].id))!;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/**
 * Change a set (PATCH /api/admin/compliance/sets/[id]): the name, the
 * description, the members in a new order (`doc_ids` replaces the list),
 * the auto-assign switch, and `active` (false deactivates: deactivated_at
 * is stamped, auto-assign and assignment stop, every rule and row stays;
 * true reactivates, which needs the name free again). Answers the row
 * before and after, or null for an unknown set. Throws PolicySetError as
 * createPolicySet does. The caller audits ack.set_updated or
 * ack.set_deactivated.
 */
export async function updatePolicySet(
  id: number,
  patch: PolicySetPatch
): Promise<{ before: PolicySetRow; after: PolicySetRow } | null> {
  await ready();
  const before = await getPolicySet(id);
  if (!before) return null;
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    const locked = await client.query<{ name: string; active: number }>("SELECT name, active FROM policy_sets WHERE id = $1 FOR UPDATE", [id]);
    if (locked.rowCount === 0) {
      await client.query("ROLLBACK");
      return null;
    }
    const current = locked.rows[0];
    const name = patch.name ?? current.name;
    const active = patch.active === undefined ? current.active === 1 : patch.active;
    // The name must be free among active sets whenever this one ends up
    // active with it: a rename, or a reactivation under a name taken since.
    if (active && (patch.name !== undefined || (patch.active === true && current.active === 0))) {
      await lockSetNames(client);
      await assertSetNameFree(client, name, id);
    }
    if (patch.doc_ids) await assertSetDocs(client, patch.doc_ids);
    await client.query(
      `UPDATE policy_sets
       SET name = COALESCE($2, name),
           description = COALESCE($3, description),
           assign_new_members = COALESCE($4, assign_new_members),
           active = COALESCE($5, active),
           deactivated_at = CASE WHEN $5::int IS NULL THEN deactivated_at
                                 WHEN $5::int = 0 THEN COALESCE(deactivated_at, now())
                                 ELSE NULL END
       WHERE id = $1`,
      [
        id,
        patch.name ?? null,
        patch.description ?? null,
        patch.assign_new_members === undefined ? null : patch.assign_new_members ? 1 : 0,
        patch.active === undefined ? null : patch.active ? 1 : 0,
      ]
    );
    if (patch.doc_ids) {
      await writeSetDocs(client, id, patch.doc_ids);
      // A policy edited out of the set keeps its people as plain rules the
      // Settings tab can then edit: the rules this set wrote on it are
      // untagged in the same transaction (rows and confirmations untouched,
      // as a delete of the set leaves them); a member kept keeps its tags.
      await client.query("UPDATE policy_audience_rules SET set_id = NULL WHERE set_id = $1 AND document_id <> ALL($2::int[])", [
        id,
        patch.doc_ids,
      ]);
    }
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
  return { before, after: (await getPolicySet(id))! };
}

/**
 * Delete a set (DELETE /api/admin/compliance/sets/[id]). The members list
 * cascades away; the rules the set wrote keep their ids with set_id NULL
 * (the FK) and every assignment row stays: policies and confirmations are
 * untouched, only the set is removed. Answers the name and the member count
 * for the audit row, or null for an unknown set.
 */
export async function deletePolicySet(id: number): Promise<{ name: string; policies: number } | null> {
  const r = await q<{ name: string; policies: number }>(
    `DELETE FROM policy_sets p
     WHERE p.id = $1
     RETURNING p.name, (SELECT COUNT(*)::int FROM policy_set_docs sd WHERE sd.set_id = p.id) AS policies`,
    [id]
  );
  return r[0] ?? null;
}

/**
 * The active sets each policy belongs to, by name: `Map<document_id,
 * names[]>` (a policy in none is absent; read `.get(id) ?? []`). The portal
 * rows' `set_names`, the snapshot and the two CSVs' `set` column
 * (lib/policy-sets policySetCsvCell) read this; a deactivated set names
 * nothing.
 */
export async function policySetNames(docIds: number[]): Promise<Map<number, string[]>> {
  const out = new Map<number, string[]>();
  if (docIds.length === 0) return out;
  const rows = await q<{ document_id: number; name: string }>(
    `SELECT sd.document_id, p.name
     FROM policy_set_docs sd JOIN policy_sets p ON p.id = sd.set_id
     WHERE sd.document_id = ANY($1) AND p.active = 1
     ORDER BY sd.document_id, lower(p.name), p.id`,
    [docIds]
  );
  for (const r of rows) {
    const names = out.get(r.document_id);
    if (names) names.push(r.name);
    else out.set(r.document_id, [r.name]);
  }
  return out;
}

/** What assigning a set did to one member policy. */
type SetPolicyOutcome = "switched_on" | "not_narrowed" | "reconciled" | "unchanged" | "skipped";

/**
 * The channel event for a policy that started asking people (H3, 1.14.0):
 * fired after the outbox row, never awaited. lib/compliance-webhooks is
 * server-only and imports this module, so it is loaded lazily, as
 * retirePolicy loads lib/compliance-audit; a failure only logs.
 */
function emitPolicyRequestedLater(docId: number, opts: { actor: string; people?: number; origin?: string }): void {
  void import("./compliance-webhooks")
    .then((m) => m.emitPolicyRequested(docId, opts))
    .catch((e) => console.error("[ack] policy.requested channel event:", e));
}

/**
 * Assign the set to one member policy, in its own transaction, the way a
 * save of the policy's audience runs (saveAudienceRules): the settings row
 * is the lock, the rules are written, the reconcile runs on the same client
 * and the people it started asking get one 'request' outbox row. A member
 * that no longer exists as a policy (retired, trashed, a branch) is skipped.
 * A member not yet requiring confirmation gets its audience stored first and
 * is then switched on through setAckRequired, whose own reconcile dates the
 * first audience by the policy's deadline rule; its request row names
 * nobody (everyone pending at delivery, as the portal's Request does).
 */
async function assignSetToPolicy(
  setId: number,
  docId: number,
  target: { user_ids: number[]; group_ids: number[]; everyone: boolean },
  actor: AckActor,
  opts: { origin: string; defaults: AudienceDefaults }
): Promise<{ title: string; outcome: SetPolicyOutcome; added: number }> {
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    await client.query(
      "INSERT INTO policy_settings (document_id) SELECT id FROM documents WHERE id = $1 ON CONFLICT (document_id) DO NOTHING",
      [docId]
    );
    const head = await client.query<{ title: string; ack_required: number; unusable: boolean; audience_mode: string }>(
      `SELECT d.title, d.ack_required,
              (d.ack_retired_at IS NOT NULL OR d.deleted_at IS NOT NULL OR d.branch_of IS NOT NULL) AS unusable,
              ps.audience_mode
       FROM documents d JOIN policy_settings ps ON ps.document_id = d.id
       WHERE d.id = $1 FOR UPDATE OF ps`,
      [docId]
    );
    const h = head.rows[0];
    if (!h || h.unusable) {
      await client.query("ROLLBACK");
      return { title: h?.title ?? "", outcome: "skipped", added: 0 };
    }
    // Already asking everyone who can see the space: a set never narrows,
    // and "everyone" changes nothing.
    const asksEveryone = h.ack_required === 1 && h.audience_mode === "space";
    if (asksEveryone) {
      await client.query("COMMIT");
      return { title: h.title, outcome: target.everyone ? "unchanged" : "not_narrowed", added: 0 };
    }
    if (target.everyone) {
      // Space mode means everyone: the rules go, as a save in space mode clears them (1.13.0).
      await client.query("UPDATE policy_settings SET audience_mode = 'space' WHERE document_id = $1", [docId]);
      await client.query("DELETE FROM policy_audience_rules WHERE document_id = $1", [docId]);
    } else {
      await client.query("UPDATE policy_settings SET audience_mode = 'targeted' WHERE document_id = $1", [docId]);
      await client.query(
        `INSERT INTO policy_audience_rules (document_id, kind, ref, effect, set_id)
         SELECT $1::int, 'user', t.id::text, 'include', $4::int FROM unnest($2::int[]) AS t(id)
         UNION ALL
         SELECT $1::int, 'group', t.id::text, 'include', $4::int FROM unnest($3::int[]) AS t(id)
         ON CONFLICT (document_id, kind, ref, effect) DO UPDATE SET set_id = EXCLUDED.set_id`,
        [docId, target.user_ids, target.group_ids, setId]
      );
    }
    if (h.ack_required === 0) {
      // The audience is stored; the switch-on's own transaction reconciles
      // it with the defaults (the workspace's edit default and interval,
      // the actor as the requester).
      await client.query("COMMIT");
      const on = await setAckRequired(docId, true, { requestedBy: actor.id });
      if (!on.switched_on) return { title: h.title, outcome: "reconciled", added: 0 };
      await insertAckOutbox(null, { document_id: docId, mode: "request", source: "manual", actor, user_ids: null, origin: opts.origin });
      await setAckLastReminded(docId);
      // H3: policy.requested (1.14.0), once per policy after the outbox row;
      // the row names nobody, so the helper counts everyone pending now.
      emitPolicyRequestedLater(docId, { actor: actor.name, origin: opts.origin });
      return { title: h.title, outcome: "switched_on", added: 0 };
    }
    const { told, ...counts } = await reconcilePolicyOn(client, docId, { defaults: opts.defaults, auto: false });
    if (told.length > 0) {
      await insertAckOutbox(client, { document_id: docId, mode: "request", source: "manual", actor, user_ids: told, origin: opts.origin });
    }
    await client.query("COMMIT");
    // H3: policy.requested (1.14.0), after the commit so the event reads the
    // rows, for the people the reconcile started asking; nothing when it
    // added nobody.
    if (told.length > 0) emitPolicyRequestedLater(docId, { actor: actor.name, people: told.length, origin: opts.origin });
    return { title: h.title, outcome: "reconciled", added: counts.added + counts.reopened };
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/**
 * Assign a set to named people and groups, or to everyone (POST
 * /api/admin/compliance/sets/[id]): every member policy in turn, each in its
 * own transaction (assignSetToPolicy), so one member's failure leaves the
 * others assigned and the hourly sweep has nothing to undo. Ids that name
 * no account or group are dropped; a target left empty is a 400. Throws
 * PolicySetError 404 for an unknown set and 409 for a deactivated one.
 * `people` counts the distinct active accounts the target names (every
 * active account for everyone), not the rows the reconciles moved: those
 * are `added` for the members already asking (a switched-on member's first
 * audience is dated and told by its switch-on). The caller audits
 * ack.set_assigned {set, people, policies, switched_on}.
 */
export async function assignPolicySet(
  id: number,
  target: PolicySetTarget,
  actor: AckActor,
  opts: { origin?: string } = {}
): Promise<PolicySetAssignResult> {
  await ready();
  const set = await getPolicySet(id);
  if (!set) throw new PolicySetError(404, SET_NOT_FOUND);
  if (set.active !== 1) throw new PolicySetError(409, SET_DEACTIVATED);
  let resolved: { user_ids: number[]; group_ids: number[]; everyone: boolean };
  let people: number;
  if (target.everyone) {
    resolved = { user_ids: [], group_ids: [], everyone: true };
    people = (await q<{ n: number }>("SELECT COUNT(*)::int AS n FROM users WHERE status = 'active'"))[0]?.n ?? 0;
  } else {
    const user_ids = (await q<{ id: number }>("SELECT id FROM users WHERE id = ANY($1) ORDER BY id", [target.user_ids])).map((r) => r.id);
    const group_ids = (await q<{ id: number }>("SELECT id FROM groups WHERE id = ANY($1) ORDER BY id", [target.group_ids])).map((r) => r.id);
    if (user_ids.length + group_ids.length === 0) throw new PolicySetError(400, SET_TARGET_EMPTY);
    resolved = { user_ids, group_ids, everyone: false };
    people =
      (
        await q<{ n: number }>(
          `SELECT COUNT(DISTINCT u.id)::int AS n FROM users u
           WHERE u.status = 'active'
             AND (u.id = ANY($1) OR EXISTS (SELECT 1 FROM group_members gm WHERE gm.user_id = u.id AND gm.group_id = ANY($2)))`,
          [user_ids, group_ids]
        )
      )[0]?.n ?? 0;
  }
  const defaults = await workspaceAudienceDefaults();
  const result: PolicySetAssignResult = { policies: 0, people, added: 0, switched_on: [], not_narrowed: [] };
  for (const doc of set.docs) {
    const r = await assignSetToPolicy(set.id, doc.id, resolved, actor, { origin: opts.origin ?? "", defaults });
    if (r.outcome === "skipped") continue;
    result.policies++;
    result.added += r.added;
    if (r.outcome === "switched_on") result.switched_on.push(r.title);
    if (r.outcome === "not_narrowed") result.not_narrowed.push(r.title);
  }
  return result;
}

// --- Retire a policy (G3, 1.12.0) -------------------------------------------------
//
// An end-of-life state beside `status`, not inside it: a retired policy keeps
// every confirmation, its marker and its ledger, stops asking anyone, and
// says when, by whom, why and which policy replaced it. The requirement is
// switched off in the same UPDATE that stamps the retirement, so nothing
// between the two can ask a reader to confirm a policy that is ending.
// Un-retire is the one way back: setAckRequired and the portal's Request
// never touch a retired policy (ackCandidateDocs leaves it out, PATCH /ack
// answers 409).

/** The error a cancelled outbox row carries (done_at set, nothing sent). */
export const ACK_OUTBOX_CANCELLED_RETIRED = "cancelled: policy retired";

/** What retirePolicy answers: the standing frozen on the ledger row. */
export interface RetireResult {
  title: string;
  /** documents.ack_retired_at, also the ledger row's decided_at. */
  retired_at: string;
  /** The marker at retirement: the version people had been asked to confirm, and its number. */
  version_id: number | null;
  rev: number | null;
  /** Confirmations current at that moment, of the audience then (the ledger row's confirmations_affected / eligible). */
  acked: number;
  required: number;
  decision_id: number;
  /** Queued notices for this policy (not yet claimed by a drain) that were cancelled. */
  cancelled: number;
  /** documents.ack_superseded_by as it stood (set beforehand through setSupersededBy). */
  superseded_by: number | null;
}

/**
 * Retire a policy: one UPDATE switches the requirement off and stamps the
 * retirement, guarded on `ack_retired_at IS NULL`, so a second call (two
 * tabs, two managers) gets no row and answers null (the route's 409).
 * ack_revision_at and ack_version_id are left as they are, so the final
 * roster stays reproducible from the append-only ledger. In the same
 * transaction: the policy's queued notices are cancelled (done_at set with
 * ACK_OUTBOX_CANCELLED_RETIRED as the error, the column the drain treats as
 * finished, so a reminder queued an hour ago never reaches anyone about a
 * policy that has ended; a row a drain has already claimed finishes under
 * its own rules, and the drain's deliverable check skips it), and the
 * 'retired' ledger row is written with the counts taken BEFORE the update
 * (afterwards the policy asks nobody and the number would mean nothing),
 * carrying the retirement stamp as its decided_at. Returns null when the
 * document is gone or already retired.
 */
export async function retirePolicy(docId: number, actor: AckActor, reason: string): Promise<RetireResult | null> {
  await ready();
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    // Counted before the flip: the final standing, as of the moment the
    // policy stopped asking.
    const counts = await ackCounts(client, docId);
    const moved = await client.query<{
      title: string;
      retired_at: string;
      ack_version_id: number | null;
      ack_superseded_by: number | null;
      rev: number | null;
    }>(
      `UPDATE documents
         SET ack_required = 0, ack_retired_at = now(),
             ack_retired_by = $2, ack_retired_by_name = $3, ack_retired_reason = $4
       WHERE id = $1 AND ack_retired_at IS NULL
       RETURNING title, ack_retired_at::text AS retired_at, ack_version_id, ack_superseded_by,
                 ${VERSION_REV("documents.ack_version_id")} AS rev`,
      [docId, actor.id, actor.name, reason]
    );
    if (moved.rowCount === 0) {
      await client.query("ROLLBACK");
      return null;
    }
    const row = moved.rows[0];
    const cancelled = await client.query(
      `UPDATE ack_outbox SET done_at = now(), error = $2
       WHERE document_id = $1 AND done_at IS NULL AND claimed_at IS NULL`,
      [docId, ACK_OUTBOX_CANCELLED_RETIRED]
    );
    const decisionId = await recordAckDecision(client, {
      ...decisionColumns(
        docId,
        row.title,
        "retired",
        { versionId: row.ack_version_id, actor, source: "manual", reason },
        counts
      ),
      decided_at: row.retired_at,
    });
    await client.query("COMMIT");
    // The retirement snapshot (F2, 1.14.0): the policy's record as it stands
    // the moment it stopped asking, hashed and stored with kind
    // 'retirement'. Taken after the commit so it reads the retired row and
    // the ledger row above; a failure to snapshot never fails the retire
    // (retirementSnapshot logs and audits ack.snapshot_failed itself, and an
    // import failure is caught here). The import is lazy: lib/compliance-audit
    // is server-only and imports this module.
    await import("./compliance-audit")
      .then((m) => m.retirementSnapshot(docId, actor))
      .catch((e) => console.error("[ack] retirement snapshot:", e));
    // The channel notice (H3, 1.14.0): "retired by …; replaced by …" with the
    // counts frozen above, loaded lazily for the same reason and never
    // awaited: a slow channel never slows the retire.
    void import("./compliance-webhooks")
      .then((m) => m.emitPolicyRetired(docId, actor, row.ack_superseded_by, { counts: { acked: counts.current, required: counts.eligible } }))
      .catch((e) => console.error("[ack] policy.retired channel event:", e));
    return {
      title: row.title,
      retired_at: row.retired_at,
      version_id: row.ack_version_id,
      rev: row.rev,
      acked: counts.current,
      required: counts.eligible,
      decision_id: decisionId,
      cancelled: cancelled.rowCount ?? 0,
      superseded_by: row.ack_superseded_by,
    };
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/**
 * Resume a retired policy: the five retirement columns are cleared (the
 * replacement too: a policy that is live again is not replaced by anything)
 * and the requirement switches back on. The marker is untouched, so every
 * confirmation made before it was retired is current again unless the text
 * changed while it was retired (a save with the requirement off advances
 * the marker silently, A2 rule 3, so those people are asked again rather
 * than shown as 100% for words they never read). An unpublished document
 * resumes as Paused (G2). Answers the standing after the switch, or null
 * when the document is gone or not retired (the route's 409).
 */
export async function unretirePolicy(docId: number): Promise<{ title: string; current: number; eligible: number } | null> {
  await ready();
  // When it was retired, read before the flip clears it: the deadlines that
  // ran out since then are the ones the resume re-arms.
  const was = await q<{ retired_at: string | null }>("SELECT ack_retired_at::text AS retired_at FROM documents WHERE id = $1", [docId]);
  const r = await q<{ title: string }>(
    `UPDATE documents
       SET ack_required = 1, ack_retired_at = NULL, ack_retired_by = NULL,
           ack_retired_by_name = '', ack_retired_reason = '', ack_superseded_by = NULL,
           ${RECERT_NEXT_ON_RESUME}
     WHERE id = $1 AND ack_retired_at IS NOT NULL AND deleted_at IS NULL
     RETURNING title`,
    [docId]
  );
  if (!r[0]) return null;
  // The audience (D1): retiring left the rows as they were; people who
  // joined or left while the policy was retired are brought in line now.
  await reconcilePolicyAssignments(null, docId, { auto: false });
  // A pause does not stop the clock (E1): the deadlines that ran out while
  // the policy was retired are re-armed from the cascade, so nobody is
  // overdue and escalated at the first tick for a date that passed while
  // nothing was asked.
  await rearmAfterResume(null, docId, { since: was[0]?.retired_at ?? null });
  const counts = await ackCounts(pool(), docId);
  return { title: r[0].title, current: counts.current, eligible: counts.eligible };
}

/**
 * Name the policy that replaces this one (the Lifecycle card's "Replaced
 * by", PATCH /ack-settings { superseded_by }), or clear it with null. The
 * target must be a published, live, non-branch document other than this
 * one, inside `scope` when the caller passes theirs (spaceScopeFor), so a
 * manager cannot point readers at a document they may not see. Answers
 * the value before and after for the audit row, with the target's title,
 * or the first problem in a sentence the route can return as its 400.
 */
export async function setSupersededBy(
  docId: number,
  supersededBy: number | null,
  scope?: SpaceScope
): Promise<{ ok: true; from: number | null; to: number | null; to_title: string | null } | { ok: false; error: string }> {
  await ready();
  let toTitle: string | null = null;
  if (supersededBy !== null) {
    if (!Number.isInteger(supersededBy) || supersededBy <= 0) {
      return { ok: false, error: "'superseded_by' must be a document id or null." };
    }
    if (supersededBy === docId) return { ok: false, error: "A policy cannot be replaced by itself." };
    const scoped = scope !== undefined && Array.isArray(scope);
    const target = await q<{ title: string }>(
      `SELECT d.title FROM documents d
       WHERE d.id = $1 AND d.status = 'published' AND d.deleted_at IS NULL AND d.branch_of IS NULL
         ${scoped ? "AND d.space_id = ANY($2)" : ""}`,
      scoped ? [supersededBy, scope] : [supersededBy]
    );
    if (!target[0]) return { ok: false, error: "The replacement must be a published document you can see." };
    toTitle = target[0].title;
  }
  const r = await q<{ before: number | null; after: number | null }>(
    `UPDATE documents d SET ack_superseded_by = $2
     FROM (SELECT id, ack_superseded_by AS before FROM documents WHERE id = $1 AND deleted_at IS NULL) o
     WHERE d.id = o.id
     RETURNING o.before, d.ack_superseded_by AS after`,
    [docId, supersededBy]
  );
  if (!r[0]) return { ok: false, error: "Document not found." };
  return { ok: true, from: r[0].before, to: r[0].after, to_title: toTitle };
}

/** The portal's Retired group: every retired policy, as complianceDocs lists it (counts frozen at retirement). */
export async function listRetiredPolicies(): Promise<ComplianceDocRow[]> {
  return (await complianceDocs()).filter((d) => d.ack_retired_at !== null);
}

/**
 * Record a read confirmation (append-only). The reader declares the version
 * they read; the row is inserted only when that is still the document's
 * latest version and the marker has not moved past it — otherwise `stale`
 * and the caller answers 409 so the page reloads into what changed. The hash
 * is taken from that doc_versions row's text, never from documents.content,
 * so a row can never cite words the person did not see. The name, email and
 * title snapshots are written on every insert (C5).
 *
 * The checks and the insert run in one transaction that first locks the
 * document row. A save that is resetting the marker holds the same lock for
 * the length of its own transaction, so this either runs before it (and the
 * reset then stamps a wall-clock marker later than this row, which goes
 * stale) or after it (and the checks see the committed new version and
 * marker, so the old version is refused). Without the lock a confirmation
 * could land inside the reset's window citing the old text while counting
 * as current. The row's own stamp is the wall clock at insert, not the
 * transaction start, for the same reason.
 *
 * A second row is accepted when the person's current confirmation cites an
 * older version than the latest (a kept edit): the ledger keeps both, and
 * the newer one is what the record shows.
 *
 * `evidence` (C3, 1.11.0) is what the row records beside the version: the
 * read time the caller summed on the server (readSecondsSince; null when no
 * view was recorded) and the reader's own reached-the-end report. The
 * route derives the first and parses the second; this function stores
 * them as given, whole seconds and a 1/0 flag.
 *
 * The attestation fields (C2, 1.12.0) ride in the same object: the
 * statement the server served (never the client's text), the typed name
 * and identity proof when the policy required a signature, and the
 * browser's User-Agent. A caller shaped like 1.11.x passes none and the
 * row takes the column defaults ('' / NULL), which is also what a 1.11.2
 * binary writes during a rollback.
 */
export interface AckEvidence {
  /** Seconds the document was open on screen for this person since everyone was last asked; null when unknown. */
  readSeconds?: number | null;
  /** The card's self-reported latch: the end of the text was on screen (or focus entered the card). */
  reachedEnd?: boolean;
  /** The confirmation statement the server served for this document (the policy's own, else the workspace default). */
  statementText?: string;
  /** The typed name when the policy required a signature; null (the default) on an unsigned row. */
  signedName?: string | null;
  /** How the signer was identified (lib/attestation's IdentityProof); '' on an unsigned row. */
  identityProof?: AckIdentityProof | "";
  /** The browser's User-Agent header, first 300 characters; '' when unknown. */
  userAgent?: string;
}

/** How a signed confirmation's identity was asserted (lib/attestation). */
export type AckIdentityProof = "password" | "sso_session" | "typed_name_only";

export async function recordAcknowledgement(
  docId: number,
  userId: number,
  ip: string,
  versionId: number,
  evidence: AckEvidence = {}
): Promise<{ recorded: boolean; stale: boolean }> {
  await ready();
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    const doc = (
      await client.query<{ ack_version_id: number | null }>(
        "SELECT ack_version_id FROM documents WHERE id = $1 FOR UPDATE",
        [docId]
      )
    ).rows[0];
    if (!doc) {
      await client.query("ROLLBACK");
      return { recorded: false, stale: true };
    }
    const current = await currentAckRow(client, docId, userId);
    if (current && current.version_id === versionId) {
      await client.query("ROLLBACK");
      return { recorded: false, stale: false };
    }
    const latest =
      (
        await client.query<{ id: number | null }>(
          "SELECT MAX(id) AS id FROM doc_versions WHERE document_id = $1",
          [docId]
        )
      ).rows[0]?.id ?? null;
    const version = (
      await client.query<{ content: string }>(
        "SELECT content FROM doc_versions WHERE id = $1 AND document_id = $2",
        [versionId, docId]
      )
    ).rows[0];
    if (!version || latest !== versionId || (doc.ack_version_id !== null && doc.ack_version_id > versionId)) {
      await client.query("ROLLBACK");
      return { recorded: false, stale: true };
    }
    const sha = createHash("sha256").update(version.content).digest("hex");
    const readSeconds = storedReadSeconds(evidence.readSeconds);
    const reachedEnd = evidence.reachedEnd === true ? 1 : 0;
    // The attestation fields (C2): stored as given, bounded like the ip.
    const statementText = typeof evidence.statementText === "string" ? evidence.statementText : "";
    const signedName =
      typeof evidence.signedName === "string" && evidence.signedName.trim() ? evidence.signedName.trim().slice(0, 200) : null;
    const identityProof = signedName ? (evidence.identityProof ?? "") : "";
    const userAgent = typeof evidence.userAgent === "string" ? evidence.userAgent.slice(0, 300) : "";
    const inserted = await client.query<{ id: number }>(
      `INSERT INTO acknowledgements
         (document_id, user_id, ip, version_id, content_sha256, user_name, user_email, document_title, acknowledged_at,
          read_seconds, reached_end, statement_text, signed_name, identity_proof, user_agent)
       SELECT d.id, u.id, $3, $4, $5, u.name, u.email, d.title, clock_timestamp(), $6, $7, $8, $9, $10, $11
       FROM documents d
       JOIN users u ON u.id = $2
       WHERE d.id = $1
       RETURNING id`,
      [docId, userId, ip.slice(0, 100), versionId, sha, readSeconds, reachedEnd, statementText, signedName, identityProof, userAgent]
    );
    if (inserted.rowCount === 0) {
      await client.query("ROLLBACK");
      return { recorded: false, stale: true };
    }
    await client.query("COMMIT");
    return { recorded: true, stale: false };
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

export interface CurrentAck {
  acknowledged_at: string;
  /** The version confirmed; null only on a pre-1.10 row no version could be inferred for. */
  version_id: number | null;
  /** 1-based position of that version in Version history ("v12"); null when version_id is null or the version is gone. */
  rev: number | null;
  /** SHA-256 of the version text at confirmation; null on inferred rows. */
  content_sha256: string | null;
  /** The typed name on a signed confirmation (C2); null on an unsigned row. */
  signed_name: string | null;
}

/** The user's confirmation that is current against the doc's marker, if any. */
export async function getCurrentAck(docId: number, userId: number): Promise<CurrentAck | undefined> {
  await ready();
  return currentAckRow(pool(), docId, userId);
}

/**
 * getCurrentAck on a given client (recordAcknowledgement asks inside its own
 * transaction). Current against the later of the document marker and the
 * person's own cycle start (D1/D4, 1.13.0) when they have an assignment row
 * (LEFT JOIN: a person with no row, or a closed one, is measured against
 * the marker alone), so the card and the roster agree after a per-person
 * re-ask or a return to the audience.
 */
async function currentAckRow(client: Queryable, docId: number, userId: number): Promise<CurrentAck | undefined> {
  const r = await client.query<CurrentAck>(
    `SELECT a.acknowledged_at, a.version_id, a.content_sha256, a.signed_name,
            ${VERSION_REV("a.version_id")} AS rev
     FROM acknowledgements a
     JOIN documents d ON d.id = a.document_id
     LEFT JOIN policy_assignments pa ON pa.document_id = a.document_id AND pa.user_id = a.user_id AND pa.removed_at IS NULL
     WHERE a.document_id = $1 AND a.user_id = $2 AND ${ACK_CURRENT_PA}
     ORDER BY a.acknowledged_at DESC, a.id DESC LIMIT 1`,
    [docId, userId]
  );
  return r.rows[0];
}

export interface LatestAck extends CurrentAck {
  /**
   * True when the row carries no version and the version was worked out
   * from the confirmation time (a confirmation from before 1.10.0, or one
   * made on 1.9.x during a rollback): the newest version that existed when
   * the person confirmed. Surfaces say "(version inferred)".
   */
  version_inferred: boolean;
  /** True while the row counts against the marker (the row getCurrentAck returns); false once everyone was asked again. */
  current: boolean;
}

/**
 * The person's newest confirmation of a document, current or lapsed (B3,
 * 1.11.0): what "This document changed since you confirmed it on 3 Mar"
 * compares against. getCurrentAck answers "does a confirmation count";
 * this answers "what did they last confirm", so the page can diff the
 * live text against that version. Served by idx_ack_doc (document_id,
 * user_id, acknowledged_at DESC).
 */
export async function getLatestAck(docId: number, userId: number): Promise<LatestAck | undefined> {
  await ready();
  const r = await pool().query<LatestAck>(
    `SELECT a.acknowledged_at,
            COALESCE(a.version_id, inf.id) AS version_id,
            (a.version_id IS NULL AND inf.id IS NOT NULL) AS version_inferred,
            a.content_sha256, a.signed_name,
            ${VERSION_REV("COALESCE(a.version_id, inf.id)")} AS rev,
            (${ACK_CURRENT_PA}) AS current
     FROM acknowledgements a
     JOIN documents d ON d.id = a.document_id
     LEFT JOIN policy_assignments pa ON pa.document_id = a.document_id AND pa.user_id = a.user_id AND pa.removed_at IS NULL
     LEFT JOIN LATERAL (
       SELECT MAX(x.id) AS id FROM doc_versions x
       WHERE x.document_id = a.document_id AND x.created_at <= a.acknowledged_at
     ) inf ON true
     WHERE a.document_id = $1 AND a.user_id = $2
     ORDER BY a.acknowledged_at DESC, a.id DESC LIMIT 1`,
    [docId, userId]
  );
  return r.rows[0];
}

export interface AckVersionInfo {
  /** The version everyone is asked to confirm (documents.ack_version_id; the latest version when unset). */
  version_id: number | null;
  rev: number | null;
  created_at: string | null;
  author: string;
  /** The document's newest version: what POST /ack must cite. Equal to version_id except after a kept edit. */
  latest_version_id: number | null;
  latest_rev: number | null;
  /** When and by whom the newest version was written (the card's meta line follows the text on screen). */
  latest_created_at: string | null;
  latest_author: string;
  /**
   * Provenance of the marker's version (C6): who published it (the author
   * byline when the version predates the stamp) and who approved it ('' when
   * it did not come through a change request, or predates 1.10.1 without a
   * legacy approval note).
   */
  published_by_name: string;
  approved_by_name: string;
  /** The same for the newest version. */
  latest_published_by_name: string;
  latest_approved_by_name: string;
}

/** The marker's version for a document, with its Version-history number, and the newest version beside it. */
export async function getAckVersionInfo(docId: number): Promise<AckVersionInfo> {
  const row = (
    await q<AckVersionInfo>(
      `SELECT COALESCE(d.ack_version_id, l.latest) AS version_id,
              ${VERSION_REV("COALESCE(d.ack_version_id, l.latest)")} AS rev,
              v.created_at, COALESCE(v.author, '') AS author,
              l.latest AS latest_version_id,
              ${VERSION_REV("l.latest")} AS latest_rev,
              lv.created_at AS latest_created_at, COALESCE(lv.author, '') AS latest_author,
              COALESCE(NULLIF(v.published_by_name, ''), v.author, '') AS published_by_name,
              COALESCE(v.approved_by_name, '') AS approved_by_name,
              COALESCE(NULLIF(lv.published_by_name, ''), lv.author, '') AS latest_published_by_name,
              COALESCE(lv.approved_by_name, '') AS latest_approved_by_name
       FROM documents d
       LEFT JOIN LATERAL (
         SELECT MAX(x.id) AS latest FROM doc_versions x WHERE x.document_id = d.id
       ) l ON true
       LEFT JOIN doc_versions v ON v.id = COALESCE(d.ack_version_id, l.latest)
       LEFT JOIN doc_versions lv ON lv.id = l.latest
       WHERE d.id = $1`,
      [docId]
    )
  )[0];
  return (
    row ?? {
      version_id: null,
      rev: null,
      created_at: null,
      author: "",
      latest_version_id: null,
      latest_rev: null,
      latest_created_at: null,
      latest_author: "",
      published_by_name: "",
      approved_by_name: "",
      latest_published_by_name: "",
      latest_approved_by_name: "",
    }
  );
}

export interface AckStatusRow {
  id: number;
  name: string;
  username: string;
  email: string;
  role: string;
  acknowledged_at: string | null;
  version_id: number | null;
  rev: number | null;
  content_sha256: string | null;
  version_source: AckVersionSource | null;
  /**
   * Reading evidence (C3): seconds the document was open on screen for this
   * person since everyone was last asked, summed on the server when they
   * confirmed. null while pending, when no view was recorded, and on rows
   * from before 1.11.0.
   */
  read_seconds: number | null;
  /** The reader's own report that the end of the text was on screen. null while pending. */
  reached_end: boolean | null;
  /**
   * The attestation (C2, 1.12.0): the statement the person agreed to as the
   * server served it ('' on rows from before 1.12.0), the typed name when
   * the policy required a signature, and how the signer was identified
   * ('password' | 'sso_session' | 'typed_name_only'; '' unsigned). All
   * three null while pending.
   */
  statement_text: string | null;
  signed_name: string | null;
  identity_proof: string | null;
  /**
   * The person's assignment row (D1/D2, 1.13.0): its id (what the roster's
   * actions send), the deadline (null when the policy sets none), whether
   * the row is exempt (then it is in no count) with the reason, who recorded
   * it, when and until when ('' / null when not exempt), when a snooze ends
   * (null when not snoozed), and the per-person cycle start when it is later
   * than both the document marker and the row's own assignment (a per-person
   * re-ask, D4, or a row re-opened when the person returned; null on a row
   * first assigned after the marker, whose cycle simply began then).
   */
  assignment_id: number | null;
  due_at: string | null;
  exempt: boolean;
  exempt_reason: string;
  exempt_by_name: string;
  exempt_at: string | null;
  exempt_until: string | null;
  snoozed_until: string | null;
  asked_again_at: string | null;
  /**
   * The per-person re-ask behind asked_again_at (D4): the reason the manager
   * gave and their name, from the ledger row the claim wrote at the same
   * instant (ack_decisions, outcome 'reset', scope 'users', decided_at =
   * the row's cycle_started_at). '' when the cycle restarted for another
   * reason (the person re-joined the audience) or asked_again_at is null.
   */
  asked_again_reason: string;
  asked_again_by: string;
  /**
   * The handbook through which the person is asked (1.18.3): its title when
   * they cannot open the policy's space and read it through a published
   * handbook (VIA_HANDBOOK_FIRST, the lowest id), for the Record tab's and
   * the portal's "Through a handbook" tag; null when they can open the
   * space, and when the viewer may not see that handbook (handbookSeenBySql;
   * no viewer passed: always), where `asked_through_handbook` alone says so.
   */
  via_handbook_title: string | null;
  /** The person is asked through a handbook (1.18.3), whether or not the viewer may see its title. */
  asked_through_handbook: boolean;
}

/**
 * Compliance status: everyone who is expected to confirm the doc (active
 * accounts that can see its space, or read it through a published handbook:
 * `via_handbook_title`) with their current confirmation, if any,
 * and their assignment row beside it (exempt rows last). A confirmation is
 * current against the later of the document marker and the person's own
 * cycle start (D4), so a per-person re-ask shows that person pending and
 * nobody else. The re-ask's reason rides along from the ledger: the claim
 * stamps the rows and its decision row with one clock_timestamp(), so the
 * equality join is exact (handoff-reask.md). `viewerId` is who reads the
 * roster: a handbook-only person's `via_handbook_title` names the handbook
 * only when that viewer may see it (handbookSeenBySql); without a viewer
 * the title is withheld and `asked_through_handbook` alone says so.
 */
export async function ackStatusForDocument(docId: number, viewerId: number | null = null): Promise<AckStatusRow[]> {
  return q(
    `SELECT u.id, u.name, u.username, u.email, u.role,
            a.acknowledged_at, a.version_id, a.content_sha256,
            ${VERSION_REV("a.version_id")} AS rev,
            CASE WHEN a.acknowledged_at IS NULL THEN NULL
                 ELSE ${VERSION_SOURCE("a.content_sha256")} END AS version_source,
            a.read_seconds,
            CASE WHEN a.acknowledged_at IS NULL THEN NULL ELSE (a.reached_end = 1) END AS reached_end,
            a.statement_text, a.signed_name, a.identity_proof,
            pa.id AS assignment_id, pa.due_at,
            (pa.exempt_at IS NOT NULL) AS exempt,
            COALESCE(pa.exempt_reason, '') AS exempt_reason,
            COALESCE(pa.exempt_by_name, '') AS exempt_by_name,
            pa.exempt_at, pa.exempt_until, pa.snoozed_until,
            CASE WHEN pa.cycle_started_at > d.ack_revision_at AND pa.cycle_started_at > pa.assigned_at
                 THEN pa.cycle_started_at END AS asked_again_at,
            CASE WHEN pa.cycle_started_at > d.ack_revision_at AND pa.cycle_started_at > pa.assigned_at
                 THEN COALESCE(reask.reason, '') ELSE '' END AS asked_again_reason,
            CASE WHEN pa.cycle_started_at > d.ack_revision_at AND pa.cycle_started_at > pa.assigned_at
                 THEN COALESCE(reask.decided_by_name, '') ELSE '' END AS asked_again_by,
            vh.via->>'title' AS via_handbook_title, (vh.via IS NOT NULL) AS asked_through_handbook
     FROM policy_assignments pa
     JOIN users u ON u.id = pa.user_id
     JOIN documents d ON d.id = pa.document_id
     JOIN spaces s ON s.id = d.space_id
     LEFT JOIN LATERAL (
       SELECT a.acknowledged_at, a.version_id, a.content_sha256, a.read_seconds, a.reached_end,
              a.statement_text, a.signed_name, a.identity_proof
       FROM acknowledgements a
       WHERE a.document_id = d.id AND a.user_id = u.id AND ${ACK_CURRENT_PA}
       ORDER BY a.acknowledged_at DESC, a.id DESC LIMIT 1
     ) a ON true
     LEFT JOIN LATERAL (
       SELECT x.reason, x.decided_by_name FROM ack_decisions x
       WHERE x.document_id = d.id AND x.outcome = 'reset' AND x.scope = 'users'
         AND x.decided_at = pa.cycle_started_at
       ORDER BY x.id DESC LIMIT 1
     ) reask ON true
     CROSS JOIN LATERAL (SELECT ${viaHandbookSeenSql("u.id", viewerId === null ? null : "$2::int")} AS via) vh
     WHERE pa.document_id = $1 AND pa.removed_at IS NULL AND u.status = 'active'
     ORDER BY (pa.exempt_at IS NOT NULL), (a.acknowledged_at IS NULL) DESC, u.name`,
    viewerId === null ? [docId] : [docId, viewerId]
  );
}

export interface AckFormerStaffRow {
  /** The newest confirmation row for this person. */
  id: number;
  user_id: number | null;
  name: string;
  email: string;
  username: string;
  role: string;
  /** 'left' = the account is gone (user_id NULL); 'disabled' = the account exists but is disabled. */
  reason: "left" | "disabled";
  acknowledged_at: string;
  /** Whether that confirmation is current against the marker (for the record; never counted). */
  current: boolean;
  version_id: number | null;
  rev: number | null;
  content_sha256: string | null;
  version_source: AckVersionSource;
  /** Reading evidence (C3), as on AckStatusRow; null when no view was recorded or the row predates 1.11.0. */
  read_seconds: number | null;
  /** The reader's own report that the end of the text was on screen. */
  reached_end: boolean;
  /** The attestation (C2), as on AckStatusRow: the statement served ('' before 1.12.0), the typed name (null unsigned) and the identity proof ('' unsigned). */
  statement_text: string;
  signed_name: string | null;
  identity_proof: string;
}

/**
 * Confirmations by people who are no longer in the audience: deleted
 * accounts (user_id NULL, shown from the name snapshot) and disabled ones.
 * One row per person, their newest confirmation. Read separately so the
 * eligible-user joins above stay simple; never part of the denominator.
 * `current` is measured the way every count measures it (D1/D4): against
 * the later of the document marker and the person's open row's cycle
 * start, the marker alone when they have no open row.
 */
export async function ackFormerStaffRows(docId: number): Promise<AckFormerStaffRow[]> {
  return q(
    `SELECT DISTINCT ON (x.grp)
            x.id, x.user_id,
            COALESCE(NULLIF(x.user_name, ''), NULLIF(u.name, ''), u.username, '') AS name,
            COALESCE(NULLIF(x.user_email, ''), u.email, '') AS email,
            COALESCE(u.username, '') AS username,
            COALESCE(u.role, '') AS role,
            CASE WHEN x.user_id IS NULL THEN 'left' ELSE 'disabled' END AS reason,
            x.acknowledged_at,
            (x.acknowledged_at >= GREATEST(d.ack_revision_at, COALESCE(pa.cycle_started_at, d.ack_revision_at))) AS current,
            x.version_id, x.content_sha256,
            ${VERSION_REV("x.version_id")} AS rev,
            ${VERSION_SOURCE("x.content_sha256")} AS version_source,
            x.read_seconds, (x.reached_end = 1) AS reached_end,
            x.statement_text, x.signed_name, x.identity_proof
     FROM (
       SELECT a.*, COALESCE(a.user_id::text, 'gone:' || a.user_name || '|' || a.user_email) AS grp
       FROM acknowledgements a WHERE a.document_id = $1
     ) x
     JOIN documents d ON d.id = x.document_id
     LEFT JOIN policy_assignments pa ON pa.document_id = x.document_id AND pa.user_id = x.user_id AND pa.removed_at IS NULL
     LEFT JOIN users u ON u.id = x.user_id
     WHERE x.user_id IS NULL OR u.status <> 'active'
     ORDER BY x.grp, x.acknowledged_at DESC, x.id DESC`,
    [docId]
  );
}

// --- Per-policy confirmation settings (C2, 1.12.0) ---------------------------
//
// The Settings tab of the Read confirmation page edits two columns on the
// document: its own confirmation statement (NULL = the workspace default,
// compliance_statement_default) and whether readers sign with a typed name.
// Wave 2 adds the re-confirmation interval and the lifecycle fields through
// their own setters (setAckRecert, setSupersededBy); this pair stays what
// the statement card needs. Neither touches updated_at: a settings change
// is not an edit of the text, so it must not read as a conflict.

export interface AckSettings {
  /** The policy's own confirmation statement; null = the workspace default. */
  statement: string | null;
  /** Whether the reader types their full name (and a local account its password) to confirm. */
  signature: boolean;
}

// --- Exemptions, extensions and snooze (D2, 1.13.0) ---------------------------
//
// Per-assignment levers on policy_assignments. Each is one UPDATE bounded
// by the ids given and, when a document is named (`docId`, the space-scoped
// twin route), by `pa.document_id = $docId` as well, so a steward of one
// space can never move another space's rows by guessing ids; every call
// answers which ids it skipped. Nothing here deletes a row, and nothing
// here touches the acknowledgements ledger: who confirmed what stays as
// recorded whatever happens to the assignment.
//
// Exempt rows leave every denominator: PA_OPEN (the open-row predicate the
// compliance queries share) excludes them, so the portal, the record, My
// policies and the sweeps stop counting the person the moment the row is
// stamped, and the roster shows the row with status 'exempt' and the
// reason, who recorded it and until when, in plain text.
//
// The invariant (printed on the roster and in the docs): snooze never
// changes a person's status, the KPIs, the rosters, the exports or the
// snapshot. It only pauses automatic reminders (claimAckReminders skips a
// snoozed row) and, once the needs-attention queue ships, hides the row
// from it. Overdue is a function of due_at and the confirmation alone.

/** One row a lever changed: enough for the audit row without a second read. */
export interface AssignmentChange {
  id: number;
  document_id: number;
  user_id: number;
  /** The policy's title, for the audit row's target label. */
  title: string;
}

/** What every lever answers: the rows it changed and the ids it did not. */
export interface AssignmentResult<T extends AssignmentChange = AssignmentChange> {
  changed: T[];
  /**
   * Ids given that no row answered: unknown, another document than the one
   * named, removed, on a policy that no longer asks (ack_required = 0:
   * stopped or retired; the levers take no such row), or already in the
   * state asked for (exempting an exempt row, unsnoozing a row that is not
   * snoozed, undoing with nothing to undo).
   */
  skipped: number[];
}

/** A due-date change on a row, for ack.due_extended / ack.due_extension_undone. */
export interface AssignmentDueChange extends AssignmentChange {
  from_at: string | null;
  to_at: string | null;
}

// DueHistoryEntry, the one shape both writers of policy_assignments.due_history
// use (extendAssignments and moveDeadlines), is declared in lib/ack-due and
// re-exported at the top of this module.

/** An assignment row as the roster and the levers read it (open and exempt rows; removed rows are history). */
export interface PolicyAssignmentRow {
  id: number;
  document_id: number;
  user_id: number;
  source: string;
  assigned_at: string;
  cycle_started_at: string;
  due_at: string | null;
  due_history: DueHistoryEntry[];
  reminded_at: string | null;
  reminder_count: number;
  escalated_at: string | null;
  snoozed_until: string | null;
  snoozed_by: number | null;
  exempt_at: string | null;
  exempt_by: number | null;
  exempt_by_name: string;
  exempt_reason: string;
  exempt_until: string | null;
}

/** The longest exemption reason the record keeps (the roster's dialog bounds it the same). */
export const EXEMPT_REASON_MAX = 300;
/** A snooze pauses reminders for at most this many days. */
export const SNOOZE_DAYS_MAX = 30;
/** An extension pushes a deadline out by at most this many days. */
export const EXTEND_DAYS_MAX = 365;
/** due_history keeps this many entries per row, newest last. */
export const DUE_HISTORY_KEEP = 10;

/** Positive integer ids, deduped, in the order given. */
function uniqueIds(ids: readonly unknown[]): number[] {
  const out: number[] = [];
  for (const v of ids) {
    if (typeof v === "number" && Number.isSafeInteger(v) && v > 0 && !out.includes(v)) out.push(v);
  }
  return out;
}

/** The ids of `wanted` that no changed row answers. */
function skippedOf(wanted: number[], changed: { id: number }[]): number[] {
  const done = new Set(changed.map((r) => r.id));
  return wanted.filter((id) => !done.has(id));
}

/** A day count clamped to 1..max, whole days. */
const clampDays = (days: number, max: number) => Math.min(max, Math.max(1, Math.floor(days)));

/**
 * The workspace's default deadline in days (ack_defaults.due_days, E1), or
 * null when unset or unreadable so the SQL falls through to the built-in
 * 14. Read raw here because this module owns the settings table and the
 * typed reader (lib/compliance-settings) is server-only.
 */
async function workspaceDueDays(): Promise<number | null> {
  try {
    const raw = await getSetting("ack_defaults");
    const v = raw ? (JSON.parse(raw) as { due_days?: unknown }).due_days : undefined;
    return typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 365 ? v : null;
  } catch {
    return null;
  }
}

// The deadline a row gets back when its clock restarts (an exemption ends,
// a per-person re-ask, a policy resumes) is dueRearmSql, the one re-arm
// fragment every writer shares with the reconcile and the re-confirmation
// claim (E1): the policy's fixed date's last instant in the workspace zone
// while it is still ahead, else now plus the days of the cascade. The
// workspace's number and zone are read once per call (workspaceAudienceDefaults).

/** The assignment rows of a policy the roster shows: open and exempt, removed rows left out. */
export async function listAssignmentsForDocument(docId: number): Promise<PolicyAssignmentRow[]> {
  return q(
    `SELECT id, document_id, user_id, source, assigned_at, cycle_started_at, due_at, due_history,
            reminded_at, reminder_count, escalated_at, snoozed_until, snoozed_by,
            exempt_at, exempt_by, exempt_by_name, exempt_reason, exempt_until
     FROM policy_assignments
     WHERE document_id = $1 AND removed_at IS NULL
     ORDER BY id`,
    [docId]
  );
}

export interface ExemptResult extends AssignmentResult {
  /**
   * Ids among the request that are the actor's own row. When any is, the
   * whole call is refused and nothing is written (the route answers 400:
   * "Ask another compliance manager to record your exemption.").
   */
  self: number[];
}

/**
 * Exempt open rows: the person leaves every denominator until the exemption
 * is removed or expires. `reason` is required by the routes and kept to
 * EXEMPT_REASON_MAX; `until` is a calendar day (YYYY-MM-DD) or null for a
 * standing exemption. The day is stored as its last instant in the
 * workspace zone (endOfDayIn, the rule a fixed deadline follows), so the
 * roster, the CSV and the audit row, which format the instant in that zone,
 * name the day the manager chose, and expireExemptions clears it once that
 * day has ended there; `timeZone` is the zone when the caller has read it,
 * else it is read here, once. A snooze or an escalation on the row is moot
 * while it is exempt, so both are cleared. A manager cannot exempt their own
 * row, and a policy that no longer asks (ack_required = 0) takes no lever.
 */
export async function exemptAssignments(
  docId: number | null,
  ids: number[],
  actor: AckActor,
  opts: { reason: string; until: string | null; timeZone?: string }
): Promise<ExemptResult> {
  const wanted = uniqueIds(ids);
  if (!wanted.length) return { changed: [], skipped: [], self: [] };
  await ready();
  let until: string | null = null;
  if (opts.until) {
    const timeZone = opts.timeZone ?? (await workspaceAudienceDefaults()).timeZone;
    // A value that is not a day goes to Postgres as it is, which refuses it.
    until = endOfDayIn(opts.until, timeZone)?.toISOString() ?? opts.until;
  }
  if (actor.id != null) {
    const own = await q<{ id: number }>(
      `SELECT id FROM policy_assignments
       WHERE id = ANY($1) AND user_id = $2 AND ($3::int IS NULL OR document_id = $3)`,
      [wanted, actor.id, docId]
    );
    if (own.length) return { changed: [], skipped: wanted, self: own.map((r) => r.id) };
  }
  const changed = await q<AssignmentChange>(
    `UPDATE policy_assignments pa
        SET exempt_at = now(), exempt_by = $3, exempt_by_name = $4, exempt_reason = $5,
            exempt_until = $6::timestamptz,
            snoozed_until = NULL, snoozed_by = NULL, escalated_at = NULL
       FROM documents d
      WHERE d.id = pa.document_id AND d.ack_required = 1 AND pa.id = ANY($1) AND ($2::int IS NULL OR pa.document_id = $2)
        AND pa.removed_at IS NULL AND pa.exempt_at IS NULL
      RETURNING pa.id, pa.document_id, pa.user_id, d.title`,
    [wanted, docId, actor.id, actor.name.slice(0, 200), opts.reason.trim().slice(0, EXEMPT_REASON_MAX), until]
  );
  return { changed, skipped: skippedOf(wanted, changed), self: [] };
}

/**
 * Remove exemptions: the rows return to pending with a fresh deadline from
 * the cascade (dueRearmSql: the policy's fixed date's last instant in the
 * workspace zone while it is still ahead, else now plus the days), and the
 * reminder and escalation stamps are cleared so the new deadline gets its
 * own reminders. The exemption's history stays in the audit log; the row
 * itself carries only its current state. A policy that no longer asks
 * takes no lever: its ids are skipped.
 */
export async function unexemptAssignments(docId: number | null, ids: number[]): Promise<AssignmentResult<AssignmentDueChange>> {
  const wanted = uniqueIds(ids);
  if (!wanted.length) return { changed: [], skipped: [] };
  const defaults = await workspaceAudienceDefaults();
  const changed = await q<AssignmentDueChange>(
    `UPDATE policy_assignments pa
        SET exempt_at = NULL, exempt_by = NULL, exempt_by_name = '', exempt_reason = '', exempt_until = NULL,
            ${dueRearmSql("pa", { workspace: "$3", timeZone: "$4" })},
            reminded_at = NULL, escalated_at = NULL
       FROM documents d
      WHERE d.id = pa.document_id AND d.ack_required = 1 AND pa.id = ANY($1) AND ($2::int IS NULL OR pa.document_id = $2)
        AND pa.removed_at IS NULL AND pa.exempt_at IS NOT NULL
      RETURNING pa.id, pa.document_id, pa.user_id, d.title, NULL::text AS from_at, pa.due_at AS to_at`,
    [wanted, docId, defaults.due_days, defaults.timeZone]
  );
  return { changed, skipped: skippedOf(wanted, changed) };
}

/**
 * Push open rows' deadlines out by `days` (1..EXTEND_DAYS_MAX): due_at =
 * GREATEST(COALESCE(due_at, now()), now()) + days, so an overdue row counts
 * from today and a row still ahead keeps its lead. Clears the escalation
 * and any snooze (the new date starts clean) and appends {kind: 'extend',
 * from, to, by_id, by_name, at, reason} (DueHistoryEntry, the shape
 * moveDeadlines writes too) to due_history, keeping the last
 * DUE_HISTORY_KEEP. Exempt rows are skipped: they have no deadline to move;
 * so are the rows of a policy that no longer asks.
 */
export async function extendAssignments(
  docId: number | null,
  ids: number[],
  days: number,
  reason: string,
  actor: AckActor
): Promise<AssignmentResult<AssignmentDueChange>> {
  const wanted = uniqueIds(ids);
  if (!wanted.length) return { changed: [], skipped: [] };
  const by = clampDays(days, EXTEND_DAYS_MAX);
  const changed = await q<AssignmentDueChange>(
    `UPDATE policy_assignments pa
        SET due_at = GREATEST(COALESCE(pa.due_at, now()), now()) + make_interval(days => $3),
            escalated_at = NULL, snoozed_until = NULL, snoozed_by = NULL,
            due_history = (CASE WHEN jsonb_typeof(pa.due_history) = 'array' AND jsonb_array_length(pa.due_history) >= $7
                                THEN pa.due_history - 0
                                WHEN jsonb_typeof(pa.due_history) = 'array' THEN pa.due_history
                                ELSE '[]'::jsonb END)
              || jsonb_build_array(jsonb_build_object(
                   'kind', 'extend',
                   'from', pa.due_at,
                   'to', GREATEST(COALESCE(pa.due_at, now()), now()) + make_interval(days => $3),
                   'by_id', $6::int, 'by_name', $5::text, 'at', now(), 'reason', $4::text))
       FROM documents d
      WHERE d.id = pa.document_id AND d.ack_required = 1 AND pa.id = ANY($1) AND ($2::int IS NULL OR pa.document_id = $2)
        AND pa.removed_at IS NULL AND pa.exempt_at IS NULL
      RETURNING pa.id, pa.document_id, pa.user_id, d.title,
                pa.due_history -> -1 ->> 'from' AS from_at, pa.due_at AS to_at`,
    [wanted, docId, by, reason.trim().slice(0, ACK_REASON_MAX), actor.name.slice(0, 200), actor.id, DUE_HISTORY_KEEP]
  );
  return { changed, skipped: skippedOf(wanted, changed) };
}

/**
 * The inverse of extendAssignments (the toast's Undo): the newest
 * due_history entry, when it is an 'extend', is popped and its `from` is
 * the deadline again. A row whose newest entry is not an extension (a
 * deadline moved by the policy's rule, E1) is skipped rather than guessed
 * at. `from_at` on the answer is the date undone, `to_at` the one restored.
 */
export async function undoExtension(docId: number | null, ids: number[]): Promise<AssignmentResult<AssignmentDueChange>> {
  const wanted = uniqueIds(ids);
  if (!wanted.length) return { changed: [], skipped: [] };
  const changed = await q<AssignmentDueChange>(
    `WITH last AS (
       SELECT id, due_history -> -1 AS entry FROM policy_assignments WHERE id = ANY($1)
     )
     UPDATE policy_assignments pa
        SET due_at = (pa.due_history -> -1 ->> 'from')::timestamptz,
            due_history = pa.due_history - (-1)
       FROM last l, documents d
      WHERE pa.id = l.id AND d.id = pa.document_id AND d.ack_required = 1 AND ($2::int IS NULL OR pa.document_id = $2)
        AND pa.removed_at IS NULL AND pa.exempt_at IS NULL
        AND jsonb_typeof(pa.due_history) = 'array' AND jsonb_array_length(pa.due_history) > 0
        AND pa.due_history -> -1 ->> 'kind' = 'extend'
      RETURNING pa.id, pa.document_id, pa.user_id, d.title,
                l.entry ->> 'to' AS from_at, pa.due_at AS to_at`,
    [wanted, docId]
  );
  return { changed, skipped: skippedOf(wanted, changed) };
}

/**
 * Pause automatic reminders on open rows for `days` (1..SNOOZE_DAYS_MAX).
 * Nothing else changes: the status, the counts, the record and the exports
 * read exactly as before (the invariant above). An exempt row is skipped:
 * it gets no reminders to pause.
 */
export async function snoozeAssignments(
  docId: number | null,
  ids: number[],
  days: number,
  actor: AckActor
): Promise<AssignmentResult<AssignmentChange & { snoozed_until: string }>> {
  const wanted = uniqueIds(ids);
  if (!wanted.length) return { changed: [], skipped: [] };
  const changed = await q<AssignmentChange & { snoozed_until: string }>(
    `UPDATE policy_assignments pa
        SET snoozed_until = now() + make_interval(days => $3), snoozed_by = $4
       FROM documents d
      WHERE d.id = pa.document_id AND d.ack_required = 1 AND pa.id = ANY($1) AND ($2::int IS NULL OR pa.document_id = $2)
        AND pa.removed_at IS NULL AND pa.exempt_at IS NULL
      RETURNING pa.id, pa.document_id, pa.user_id, d.title, pa.snoozed_until`,
    [wanted, docId, clampDays(days, SNOOZE_DAYS_MAX), actor.id]
  );
  return { changed, skipped: skippedOf(wanted, changed) };
}

/** Resume automatic reminders on snoozed rows (the inverse of snoozeAssignments). */
export async function unsnoozeAssignments(docId: number | null, ids: number[]): Promise<AssignmentResult> {
  const wanted = uniqueIds(ids);
  if (!wanted.length) return { changed: [], skipped: [] };
  const changed = await q<AssignmentChange>(
    `UPDATE policy_assignments pa
        SET snoozed_until = NULL, snoozed_by = NULL
       FROM documents d
      WHERE d.id = pa.document_id AND d.ack_required = 1 AND pa.id = ANY($1) AND ($2::int IS NULL OR pa.document_id = $2)
        AND pa.removed_at IS NULL AND pa.snoozed_until IS NOT NULL
      RETURNING pa.id, pa.document_id, pa.user_id, d.title`,
    [wanted, docId]
  );
  return { changed, skipped: skippedOf(wanted, changed) };
}

/**
 * The hourly sweep's half (complianceHourly runs it after reconciling):
 * exemptions whose `until` has passed are cleared and the rows re-armed
 * exactly as unexemptAssignments re-arms them (dueRearmSql). One UPDATE: a
 * second instance's statement re-reads each row after the lock, finds
 * exempt_at already NULL and matches nothing. Returns the rows it cleared
 * so the caller can audit each (ack.exemption_revoked by the system);
 * standing exemptions (no `until`) are never touched here. `documentIds`
 * bounds the sweep to those policies (the tests; complianceHourly passes
 * nothing and sweeps every policy).
 */
export async function expireExemptions(opts: { documentIds?: number[] } = {}): Promise<AssignmentDueChange[]> {
  const defaults = await workspaceAudienceDefaults();
  return q<AssignmentDueChange>(
    `UPDATE policy_assignments pa
        SET exempt_at = NULL, exempt_by = NULL, exempt_by_name = '', exempt_reason = '', exempt_until = NULL,
            ${dueRearmSql("pa", { workspace: "$1", timeZone: "$2" })},
            reminded_at = NULL, escalated_at = NULL
       FROM documents d
      WHERE d.id = pa.document_id
        AND pa.exempt_at IS NOT NULL AND pa.exempt_until IS NOT NULL AND pa.exempt_until < now()
        AND pa.removed_at IS NULL
        AND ($3::int[] IS NULL OR pa.document_id = ANY($3::int[]))
      RETURNING pa.id, pa.document_id, pa.user_id, d.title, NULL::text AS from_at, pa.due_at AS to_at`,
    [defaults.due_days, defaults.timeZone, opts.documentIds ?? null]
  );
}

/**
 * The rows a per-person re-ask may reach (the assignments routes' 'reask'):
 * open rows on live policies (published, required, not retired), bounded by
 * the document when one is named. The routes group them by policy and hand
 * each group to claimReconfirmation's userIds branch (D4), which moves the
 * people's cycle marker, writes the ledger row and queues their notice.
 */
export async function reaskableAssignments(docId: number | null, ids: number[]): Promise<AssignmentChange[]> {
  const wanted = uniqueIds(ids);
  if (!wanted.length) return [];
  return q<AssignmentChange>(
    `SELECT pa.id, pa.document_id, pa.user_id, d.title
       FROM policy_assignments pa
       JOIN documents d ON d.id = pa.document_id
      WHERE pa.id = ANY($1) AND ($2::int IS NULL OR pa.document_id = $2)
        AND pa.removed_at IS NULL AND pa.exempt_at IS NULL
        AND d.status = 'published' AND d.ack_required = 1 AND d.deleted_at IS NULL AND d.ack_retired_at IS NULL
      ORDER BY pa.document_id, pa.id`,
    [wanted, docId]
  );
}

/** What updateAckSettings accepts: any subset; `statement: null` clears the override. */
export interface AckSettingsPatch {
  statement?: string | null;
  signature?: boolean;
}

/** The two per-policy settings; undefined when the document does not exist. */
export async function getAckSettings(docId: number): Promise<AckSettings | undefined> {
  await ready();
  const row = (
    await q<{ ack_statement: string | null; ack_signature: number }>(
      "SELECT ack_statement, ack_signature FROM documents WHERE id = $1",
      [docId]
    )
  )[0];
  return row ? { statement: row.ack_statement, signature: row.ack_signature === 1 } : undefined;
}

/**
 * Write the given fields and answer what the document now holds. The
 * statement is stored as given (the route trims and bounds it; an empty
 * string is stored as NULL so it can never shadow the default with nothing).
 */
export async function updateAckSettings(docId: number, patch: AckSettingsPatch): Promise<AckSettings | undefined> {
  await ready();
  const sets: string[] = [];
  const params: unknown[] = [docId];
  if (patch.statement !== undefined) {
    params.push(patch.statement === null || patch.statement === "" ? null : patch.statement);
    sets.push(`ack_statement = $${params.length}`);
  }
  if (patch.signature !== undefined) {
    params.push(patch.signature ? 1 : 0);
    sets.push(`ack_signature = $${params.length}`);
  }
  if (sets.length === 0) return getAckSettings(docId);
  const row = (
    await q<{ ack_statement: string | null; ack_signature: number }>(
      `UPDATE documents SET ${sets.join(", ")} WHERE id = $1 RETURNING ack_statement, ack_signature`,
      params
    )
  )[0];
  return row ? { statement: row.ack_statement, signature: row.ack_signature === 1 } : undefined;
}

/**
 * One row of the confirmation ledger (C4, 1.12.0): an acknowledgements row
 * as recorded, with the person as they are today. The current view
 * (ackStatusForDocument) shows one row per person, their newest
 * confirmation that counts against the marker; the ledger shows every row
 * ever written for the document, newest first, including the ones the
 * current view no longer shows (`superseded`) and rows whose account or
 * document is gone (shown from the row's own snapshot).
 */
export interface AckLedgerRow {
  /** The acknowledgements row. */
  id: number;
  /** NULL once the document was purged (the title snapshot still names it). */
  document_id: number | null;
  /** The live title, or the row's snapshot when the document is gone. */
  document_title: string;
  space_name: string;
  user_id: number | null;
  /** The account's live name (its username when the name is blank), or the row's snapshot once the account is gone. */
  name: string;
  username: string;
  /** The live email, or the row's snapshot once the account is gone. */
  email: string;
  role: string;
  /** True when the account is gone (user_id NULL): name and email are the row's snapshot. */
  account_removed: boolean;
  acknowledged_at: string;
  /** True while the row counts against the document's marker (false once the document is gone). */
  current: boolean;
  /**
   * True when the current view does not show this row: a later confirmation
   * by the same person exists (a re-confirmation after a kept edit, or after
   * the marker moved), or the marker moved past it. A purged document's rows
   * are superseded only by a later row of the same person.
   */
  superseded: boolean;
  version_id: number | null;
  rev: number | null;
  content_sha256: string | null;
  version_source: AckVersionSource;
  /** The confirmation statement the person saw (C2); '' on rows from before 1.12.0. */
  statement_text: string;
  /** The name they typed when the policy required a signature (C2); null otherwise. */
  signed_name: string | null;
  /** How the signer was identified (C2): 'password', 'sso_session', 'typed_name_only'; '' when unsigned. */
  identity_proof: string;
  read_seconds: number | null;
  reached_end: boolean;
  /** Personal data: the routes blank both unless the caller holds compliance.export. */
  ip: string;
  user_agent: string;
}

/**
 * The ledger SELECT shared by the one-document and the every-document
 * reads. `where` filters the inner scan (the row number that marks a
 * superseded row is taken per document and person, so the filter must not
 * split a person's rows); `order` closes the statement. Served by
 * idx_ack_doc for one document; the every-document read is an export and
 * scans the table. `current` and `superseded` measure a confirmation the
 * way every count and the roster do (D1/D4): against the later of the
 * document marker and the person's open assignment row's cycle start (a
 * person with no row, or a closed one, keeps the marker, as currentAckRow
 * does), so after a per-person re-ask the All confirmations view and the
 * ledger CSV agree with the Current version view.
 */
function ackLedgerSql(where: string, order: string): string {
  return `SELECT x.id, x.document_id,
            COALESCE(d.title, x.document_title, '') AS document_title,
            COALESCE(s.name, '') AS space_name,
            x.user_id,
            COALESCE(NULLIF(u.name, ''), u.username, NULLIF(x.user_name, ''), '') AS name,
            COALESCE(u.username, '') AS username,
            COALESCE(u.email, x.user_email, '') AS email,
            COALESCE(u.role, '') AS role,
            (x.user_id IS NULL) AS account_removed,
            x.acknowledged_at,
            (d.id IS NOT NULL AND x.acknowledged_at >= GREATEST(d.ack_revision_at, COALESCE(pa.cycle_started_at, d.ack_revision_at))) AS current,
            (x.rn > 1 OR (d.id IS NOT NULL AND x.acknowledged_at < GREATEST(d.ack_revision_at, COALESCE(pa.cycle_started_at, d.ack_revision_at)))) AS superseded,
            x.version_id, x.content_sha256,
            ${VERSION_REV("x.version_id")} AS rev,
            ${VERSION_SOURCE("x.content_sha256")} AS version_source,
            x.statement_text, x.signed_name, x.identity_proof,
            x.read_seconds, (x.reached_end = 1) AS reached_end,
            x.ip, x.user_agent
     FROM (
       SELECT a.*,
              ROW_NUMBER() OVER (
                PARTITION BY a.document_id, COALESCE(a.user_id::text, 'gone:' || a.user_name || '|' || a.user_email)
                ORDER BY a.acknowledged_at DESC, a.id DESC
              ) AS rn
       FROM acknowledgements a${where}
     ) x
     LEFT JOIN documents d ON d.id = x.document_id
     LEFT JOIN policy_assignments pa ON pa.document_id = x.document_id AND pa.user_id = x.user_id AND pa.removed_at IS NULL
     LEFT JOIN spaces s ON s.id = d.space_id
     LEFT JOIN users u ON u.id = x.user_id
     ORDER BY ${order}`;
}

/** Every confirmation ever recorded for one document, newest first (the All confirmations view and the per-document ledger CSV). */
export async function listAckLedger(docId: number): Promise<AckLedgerRow[]> {
  return q(ackLedgerSql(" WHERE a.document_id = $1", "x.acknowledged_at DESC, x.id DESC"), [docId]);
}

/**
 * Every confirmation ever recorded, over every document including purged
 * ones (the workspace ledger CSV): grouped by document title, newest first
 * within each.
 */
export async function listAckLedgerAll(): Promise<AckLedgerRow[]> {
  return q(
    ackLedgerSql("", "COALESCE(d.title, x.document_title, ''), x.document_id NULLS LAST, x.acknowledged_at DESC, x.id DESC")
  );
}

// ── My policies (B4, 1.12.0) ────────────────────────────────────────────────
// What one person is asked to confirm, read four ways: the dashboard row and
// the sidebar badge (the pending ones), the My policies page and its API (every
// policy in scope with where the person stands), and the nav gate (is there a
// policy to see at all). One document predicate feeds all four so they cannot
// disagree: published, requiring confirmation, not a working copy, not in the
// trash and not retired. The retired test reads the column rather than relying
// on retirePolicy's `ack_required = 0`, the way the recert sweep's WHERE does. A
// paused policy (G2) is unpublished and so never owed; a retired one (G3) keeps
// its record but asks nobody. Alias `d`.

const MY_POLICY_DOC = `d.ack_required = 1 AND d.status = 'published' AND d.deleted_at IS NULL
       AND d.branch_of IS NULL AND d.ack_retired_at IS NULL`;

/**
 * The space-scope test of a My policies query for a list scope: the policy's
 * space is in the person's scope ($n), or (1.18.3) they read it through a
 * published handbook whose audience holds them (viaHandbookSql over the
 * person `$1`: the same arm ACK_DOC_VISIBILITY gives the reconcile, so a
 * handbook-only reader's open row counts here exactly when it was
 * materialised). Unlisted ("all") reads every space: TRUE.
 */
function myPolicyInScope(scope: SpaceScope, param: number): string {
  return Array.isArray(scope) ? `d.space_id = ANY($${param})` : "TRUE";
}

/** `AND (in scope OR via a handbook)` for a list scope; nothing for "all". */
function myPolicyScope(scope: SpaceScope, param: number): string {
  return Array.isArray(scope) ? ` AND (${myPolicyInScope(scope, param)} OR ${viaHandbookSql("$1")})` : "";
}

/**
 * The person-facing row's space and handbook columns (1.18.3): for a
 * policy in the person's space scope, the space's name and icon and
 * `via_handbook` NULL (the space path wins); for one they read only
 * through a handbook, blank space fields (the space is not theirs to see,
 * so its name never leaves the database) and `via_handbook` {id, title}
 * (VIA_HANDBOOK_FIRST: the lowest-id published handbook holding the policy
 * whose audience admits them). Needs aliases d and s, the person as $1.
 */
function myPolicyPlaceCols(scope: SpaceScope, param: number): string {
  const inScope = myPolicyInScope(scope, param);
  return `CASE WHEN ${inScope} THEN s.name ELSE '' END AS space_name,
            CASE WHEN ${inScope} THEN s.icon ELSE '' END AS space_icon,
            CASE WHEN ${inScope} THEN NULL
                 ELSE ${VIA_HANDBOOK_FIRST("$1", "json_build_object('id', ah.id, 'title', ah.title)")} END AS via_handbook`;
}

/**
 * The workspace's overdue grace (ack_defaults.overdue_grace_days, 0..90) as
 * stored, or null for the built-in; read raw the way workspaceDueDays reads
 * due_days, because the typed reader (lib/compliance-settings) is
 * server-only and this file is not.
 */
async function workspaceOverdueGraceDays(): Promise<number | null> {
  try {
    const raw = await getSetting("ack_defaults");
    const v = raw ? (JSON.parse(raw) as { overdue_grace_days?: unknown }).overdue_grace_days : undefined;
    return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 90 ? v : null;
  } catch {
    return null;
  }
}

/**
 * One open row's overdue test (E1, 1.13.0): its due date plus the policy's
 * grace has passed. The grace resolves the cascade's way (lib/ack-due
 * resolveDefaults; policy_settings carries no grace column, so the policy
 * layer never sets it): the space's policy_defaults, else the workspace's
 * ack_defaults (the parameter), else the built-in 0; a space value that is
 * not a whole number of days in range reads as unset, as sanitizeLayer
 * reads it. Needs `pa` and `s` (spaces) in scope; the caller adds "and no
 * current confirmation".
 */
function paOverdueSql(workspaceParam: string): string {
  return `pa.due_at IS NOT NULL AND pa.due_at + make_interval(days => COALESCE(
      CASE WHEN s.policy_defaults->>'overdue_grace_days' ~ '^\\d{1,2}$'
            AND (s.policy_defaults->>'overdue_grace_days')::int <= 90
           THEN (s.policy_defaults->>'overdue_grace_days')::int END,
      ${workspaceParam}::int, 0)) < now()`;
}

/** The parameters of a My policies query: the person, the scope when it is a list, and the workspace grace last. */
function myPolicyParams(userId: number, scope: SpaceScope, grace: number | null): { params: unknown[]; graceParam: string } {
  const params: unknown[] = Array.isArray(scope) ? [userId, scope, grace] : [userId, grace];
  return { params, graceParam: `$${params.length}` };
}

/**
 * The handbook a person reads a policy through when they cannot open its
 * space (1.18.3): the lowest-id PUBLISHED handbook holding the published
 * policy whose audience admits them. The person-facing rows carry it as
 * `via_handbook` (null when the person can open the space: the space path
 * wins), and such a row's link is the handbook reader's,
 * `/handbooks/{id}/{docId}`, not `/doc/{docId}`.
 */
export interface ViaHandbook {
  id: number;
  title: string;
}

/** The dashboard's row (listPendingAcksFor): one policy the person has not confirmed the current ask of. */
export interface PendingAckRow {
  id: number;
  title: string;
  /** '' on a row the person reads only through a handbook (`via_handbook` set): the space is not theirs to see. */
  space_name: string;
  /** '' on a row the person reads only through a handbook. */
  space_icon: string;
  /** The person's deadline on this policy (their open row, E1); null without one. */
  due_at: string | null;
  /** The deadline plus the policy's grace has passed (E1). */
  overdue: boolean;
  /** Where the person reads it when they cannot open its space (1.18.3); null when they can. */
  via_handbook: ViaHandbook | null;
}

/**
 * Published ack-required docs in the user's scope they haven't confirmed
 * yet (the dashboard row), with the ones they read only through a
 * published handbook (1.18.3: `via_handbook` set, the space fields blank),
 * in the person's own priority: overdue first,
 * then the soonest deadline, then the most recently changed (the order My
 * policies uses for its To confirm group, so the dashboard's three titles
 * are the page's first three). Unlimited since 1.12.0: the dashboard shows
 * the count, and the count must be the truth.
 */
export async function listPendingAcksFor(userId: number, scope: SpaceScope): Promise<PendingAckRow[]> {
  const { params, graceParam } = myPolicyParams(userId, scope, await workspaceOverdueGraceDays());
  return q(
    `SELECT d.id, d.title, ${myPolicyPlaceCols(scope, 2)}, pa.due_at,
            (${paOverdueSql(graceParam)}) AS overdue
     FROM policy_assignments pa
     JOIN documents d ON d.id = pa.document_id
     JOIN spaces s ON s.id = d.space_id
     WHERE pa.user_id = $1 AND ${PA_OPEN} AND ${MY_POLICY_DOC}${myPolicyScope(scope, 2)}
       AND NOT EXISTS (
         SELECT 1 FROM acknowledgements a
         WHERE a.document_id = d.id AND a.user_id = $1 AND ${ACK_CURRENT_PA}
       )
     ORDER BY (${paOverdueSql(graceParam)}) DESC, pa.due_at ASC NULLS LAST, d.updated_at DESC, d.id DESC`,
    params
  );
}

/**
 * Where a person stands on one policy. 'pending': never confirmed the current
 * ask; 'reconfirm': confirmed before, and the marker moved since (an edit, a
 * manual re-ask or the annual cycle); 'overdue' (E1, 1.13.0): either of
 * those once the deadline plus the policy's grace has passed; 'confirmed': a
 * confirmation on or after the marker (never overdue, however old the date).
 */
export type MyPolicyState = "pending" | "reconfirm" | "overdue" | "confirmed";

export interface MyPolicyRow {
  id: number;
  title: string;
  /** '' on a row the person reads only through a handbook (`via_handbook` set). */
  space_icon: string;
  /** '' on a row the person reads only through a handbook (`via_handbook` set). */
  space_name: string;
  state: MyPolicyState;
  /** The current confirmation's time; null unless 'confirmed'. */
  acknowledged_at: string | null;
  /** The newest confirmation from before the marker moved (the one that lapsed, or the previous cycle's); null when there is none. */
  prior_acknowledged_at: string | null;
  /** The version number the current confirmation cites ("v12"); null unless 'confirmed'. */
  rev: number | null;
  /** The person's deadline on this policy (their open row, E1); null without one. */
  due_at: string | null;
  updated_at: string;
  /** The active policy sets this policy belongs to (D3, 1.14.0), by name; [] when none. The page groups rows by the first. */
  set_names: string[];
  /** The policy's position (0-based) in the first of those sets, the group's order; null when in none. */
  set_position: number | null;
  /** Where the person reads it when they cannot open its space (1.18.3); null when they can. */
  via_handbook: ViaHandbook | null;
}

/**
 * The My policies page (B4): every policy in the person's scope, and every
 * one they are asked through a published handbook whose space they cannot
 * open (1.18.3: `via_handbook` set, the space fields blank), with their
 * current confirmation and their latest earlier one. To-confirm rows first,
 * in the person's priority (E1): overdue ones, then the soonest deadline,
 * then the most recently changed (updated_at, the date each row prints);
 * the confirmed ones follow, most recently changed first. Both confirmations
 * come from one indexed probe each (idx_ack_doc / idx_ack_user), so the page
 * costs two index lookups per policy, not a scan of the person's history.
 */
export async function listMyPolicies(userId: number, scope: SpaceScope): Promise<MyPolicyRow[]> {
  const { params, graceParam } = myPolicyParams(userId, scope, await workspaceOverdueGraceDays());
  return q(
    `SELECT d.id, d.title, ${myPolicyPlaceCols(scope, 2)},
            CASE WHEN cur.acknowledged_at IS NOT NULL THEN 'confirmed'
                 WHEN ov.overdue THEN 'overdue'
                 WHEN prior.acknowledged_at IS NOT NULL THEN 'reconfirm'
                 ELSE 'pending' END AS state,
            cur.acknowledged_at,
            prior.acknowledged_at AS prior_acknowledged_at,
            ${VERSION_REV("cur.version_id")} AS rev,
            pa.due_at,
            d.updated_at,
            sets.names AS set_names,
            sets.position AS set_position
     FROM policy_assignments pa
     JOIN documents d ON d.id = pa.document_id
     JOIN spaces s ON s.id = d.space_id
     LEFT JOIN LATERAL (
       SELECT a.acknowledged_at, a.version_id FROM acknowledgements a
       WHERE a.document_id = d.id AND a.user_id = $1 AND ${ACK_CURRENT_PA}
       ORDER BY a.acknowledged_at DESC, a.id DESC LIMIT 1
     ) cur ON true
     LEFT JOIN LATERAL (
       SELECT a.acknowledged_at FROM acknowledgements a
       WHERE a.document_id = d.id AND a.user_id = $1
         AND a.acknowledged_at < GREATEST(d.ack_revision_at, pa.cycle_started_at)
       ORDER BY a.acknowledged_at DESC, a.id DESC LIMIT 1
     ) prior ON true
     CROSS JOIN LATERAL (SELECT (${paOverdueSql(graceParam)}) AS overdue) ov
     CROSS JOIN LATERAL (${POLICY_SET_MEMBERSHIP_SQL}) sets
     WHERE pa.user_id = $1 AND ${PA_OPEN} AND ${MY_POLICY_DOC}${myPolicyScope(scope, 2)}
     ORDER BY (cur.acknowledged_at IS NOT NULL),
              CASE WHEN cur.acknowledged_at IS NULL THEN ov.overdue END DESC NULLS LAST,
              CASE WHEN cur.acknowledged_at IS NULL THEN pa.due_at END ASC NULLS LAST,
              d.updated_at DESC, d.id DESC`,
    params
  );
}

/**
 * The sidebar badge: how many policies in scope the person has not confirmed
 * the current ask of, a policy read only through a handbook included
 * (1.18.3, the same myPolicyScope). Equals listPendingAcksFor's length.
 */
export async function countPendingAcksFor(userId: number, scope: SpaceScope): Promise<number> {
  const r = await q<{ n: number }>(
    `SELECT COUNT(*)::int AS n
     FROM policy_assignments pa
     JOIN documents d ON d.id = pa.document_id
     WHERE pa.user_id = $1 AND ${PA_OPEN} AND ${MY_POLICY_DOC}${myPolicyScope(scope, 2)}
       AND NOT EXISTS (
         SELECT 1 FROM acknowledgements a
         WHERE a.document_id = d.id AND a.user_id = $1 AND ${ACK_CURRENT_PA}
       )`,
    Array.isArray(scope) ? [userId, scope] : [userId]
  );
  return r[0]?.n ?? 0;
}

/**
 * The dashboard's "· 2 overdue" (E1, 1.13.0): how many of the policies
 * countPendingAcksFor counts are past their deadline and the policy's
 * grace. Equals the overdue rows of listPendingAcksFor and the 'overdue'
 * rows of listMyPolicies.
 */
export async function countOverdueAcksFor(userId: number, scope: SpaceScope): Promise<number> {
  const { params, graceParam } = myPolicyParams(userId, scope, await workspaceOverdueGraceDays());
  const r = await q<{ n: number }>(
    `SELECT COUNT(*)::int AS n
     FROM policy_assignments pa
     JOIN documents d ON d.id = pa.document_id
     JOIN spaces s ON s.id = d.space_id
     WHERE pa.user_id = $1 AND ${PA_OPEN} AND ${MY_POLICY_DOC}${myPolicyScope(scope, 2)}
       AND ${paOverdueSql(graceParam)}
       AND NOT EXISTS (
         SELECT 1 FROM acknowledgements a
         WHERE a.document_id = d.id AND a.user_id = $1 AND ${ACK_CURRENT_PA}
       )`,
    params
  );
  return r[0]?.n ?? 0;
}

/**
 * The nav gate: does any policy in this person's scope ask them? One
 * EXISTS over their open assignment rows (D1, 1.13.0: being in scope no
 * longer means being asked), so a workspace whose policies all live in
 * spaces the person cannot see, or whose audiences leave them out, never
 * shows them the item, and the item does not flicker off once everything
 * is confirmed (a confirmed row is still open).
 */
export async function hasPolicyInScope(userId: number, scope: SpaceScope): Promise<boolean> {
  // No early answer for an empty scope (1.18.3): a person who can open no
  // space may still be asked through a handbook.
  const r = await q<{ some: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM policy_assignments pa
       JOIN documents d ON d.id = pa.document_id
       WHERE pa.user_id = $1 AND ${PA_OPEN} AND ${MY_POLICY_DOC}${myPolicyScope(scope, 2)}
     ) AS some`,
    Array.isArray(scope) ? [userId, scope] : [userId]
  );
  return r[0]?.some === true;
}

/** The reader's own open row on one policy (D1, E1, D4): what the document page needs beside their confirmation. */
export interface MyAssignment {
  /** The person's deadline; null without one. */
  due_at: string | null;
  /** When this row's cycle started: enrolment, or the per-person re-ask / return that restarted it. */
  cycle_started_at: string;
  /**
   * The per-person re-ask that restarted the cycle (D4): the ledger row
   * (outcome 'reset', scope 'users') stamped at the same instant as the
   * row, which the claim writes from one clock reading. Null when the cycle
   * started otherwise (enrolment, a return to the audience).
   */
  asked_again: { decided_at: string; decided_by_name: string; reason: string } | null;
}

/**
 * Does this policy ask this person right now, and on what terms: their open
 * row (not removed, not exempt) with its deadline and cycle, or null (no
 * card, no strip row, no sticky control; POST /ack answers 400). The
 * document page reads this instead of hasOpenAssignment so one probe serves
 * the gate, the due cues and the reason for a lapse.
 */
export async function getMyAssignment(docId: number, userId: number): Promise<MyAssignment | null> {
  const r = await q<{
    due_at: string | null;
    cycle_started_at: string;
    decided_at: string | null;
    decided_by_name: string | null;
    reason: string | null;
  }>(
    `SELECT pa.due_at, pa.cycle_started_at, reask.decided_at, reask.decided_by_name, reask.reason
     FROM policy_assignments pa
     LEFT JOIN LATERAL (
       SELECT x.decided_at, x.decided_by_name, x.reason FROM ack_decisions x
       WHERE x.document_id = pa.document_id AND x.outcome = 'reset' AND x.scope = 'users'
         AND x.decided_at = pa.cycle_started_at
       ORDER BY x.id DESC LIMIT 1
     ) reask ON true
     WHERE pa.document_id = $1 AND pa.user_id = $2 AND ${PA_OPEN}`,
    [docId, userId]
  );
  const row = r[0];
  if (!row) return null;
  return {
    due_at: row.due_at,
    cycle_started_at: row.cycle_started_at,
    asked_again: row.decided_at
      ? { decided_at: row.decided_at, decided_by_name: row.decided_by_name ?? "", reason: row.reason ?? "" }
      : null,
  };
}

export interface AttestedVersion {
  version_id: number;
  document_id: number | null;
  document_title: string;
  title: string;
  content: string;
  content_sha256: string;
  author: string;
  created_at: string | null;
  /** 'live' from doc_versions; 'archived' from attested_texts after the policy was purged. */
  source: "live" | "archived";
}

/**
 * The text behind a version id: the doc_versions row while the policy
 * exists, else the copy archived when it was purged. Every surface that
 * shows or verifies attested text reads through here, so a hash stays
 * checkable after the policy is gone.
 */
export async function getAttestedVersion(versionId: number): Promise<AttestedVersion | undefined> {
  const live = (
    await q<Omit<AttestedVersion, "content_sha256" | "source">>(
      `SELECT v.id AS version_id, v.document_id, d.title AS document_title, v.title, v.content,
              v.author, v.created_at
       FROM doc_versions v JOIN documents d ON d.id = v.document_id
       WHERE v.id = $1`,
      [versionId]
    )
  )[0];
  if (live) {
    return {
      ...live,
      content_sha256: createHash("sha256").update(live.content).digest("hex"),
      source: "live",
    };
  }
  const archived = (
    await q<Omit<AttestedVersion, "source">>(
      `SELECT version_id, document_id, document_title, title, content, content_sha256, author,
              version_created_at AS created_at
       FROM attested_texts WHERE version_id = $1`,
      [versionId]
    )
  )[0];
  return archived ? { ...archived, source: "archived" } : undefined;
}

/**
 * Erasure (C5): replace the person's name, email and IP on every attestation
 * record with "Former staff #id". Counts, dates, versions and hashes stay,
 * and the user_id link stays while the account exists so standing still
 * computes; deleting the account afterwards leaves rows that name nobody.
 * Decision rows (C1) that name the person as decider or submitter are
 * rewritten the same way; `rows` counts both tables. F2 extends this to
 * stored snapshots.
 */
export async function anonymiseComplianceRecord(
  userId: number
): Promise<{ rows: number; snapshots_rewritten: number }> {
  await ready();
  const alias = `Former staff #${userId}`;
  // One transaction: an erasure that renamed the confirmations but not the
  // decisions (or the reverse) would be half a promise.
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    // The typed signature (C2) is the person's name and the user agent
    // their browser: both blank on the person's rows (the record page and
    // the ledger CSV print them).
    const res = await client.query(
      `UPDATE acknowledgements
       SET user_name = $2, user_email = '', ip = '',
           signed_name = CASE WHEN signed_name IS NULL THEN NULL ELSE '' END,
           user_agent = ''
       WHERE user_id = $1`,
      [userId, alias]
    );
    const decisions = await client.query(
      `UPDATE ack_decisions
       SET decided_by_name = CASE WHEN decided_by = $1 THEN $2 ELSE decided_by_name END,
           submitted_by_name = CASE WHEN submitted_by = $1 THEN $2 ELSE submitted_by_name END
       WHERE decided_by = $1 OR submitted_by = $1`,
      [userId, alias]
    );
    // The notice log (E3) names the person twice: as the recipient and as
    // the one who asked. Both snapshots follow the same rule.
    const notices = await client.query(
      `UPDATE ack_notices
       SET user_name = CASE WHEN user_id = $1 THEN $2 ELSE user_name END,
           user_email = CASE WHEN user_id = $1 THEN '' ELSE user_email END,
           by_name = CASE WHEN by_user_id = $1 THEN $2 ELSE by_name END
       WHERE user_id = $1 OR by_user_id = $1`,
      [userId, alias]
    );
    // The outbox names the person as the one who asked (actor_name, no FK
    // on actor_id); its error column never carries an address (the drain
    // writes "Email to user #id"), so the name is all there is to rewrite.
    const outbox = await client.query(`UPDATE ack_outbox SET actor_name = $2 WHERE actor_id = $1`, [
      userId,
      alias,
    ]);
    // A manual snapshot names whoever took it (compliance_snapshots.taken_by_name,
    // F2): the Evidence page prints "by {name}" from it, so it follows the
    // same rule (taken_by itself is SET NULL only when the account goes).
    const taken = await client.query(`UPDATE compliance_snapshots SET taken_by_name = $2 WHERE taken_by = $1`, [
      userId,
      alias,
    ]);
    // A whole-handbook confirmation (Handbooks 1.18.0) is a record of the
    // same kind: the name snapshot becomes the alias, and the typed
    // signature, IP and user agent are blanked as on the acknowledgements.
    const handbookRecords = await client.query(
      `UPDATE handbook_confirmations
       SET user_name = $2, ip = '',
           signed_name = CASE WHEN signed_name IS NULL THEN NULL ELSE '' END,
           user_agent = ''
       WHERE user_id = $1`,
      [userId, alias]
    );
    // Stored snapshots (F2, 1.14.0) that name the person are re-serialised
    // with the alias (lib/evidence rewriteSnapshotText: the person's own
    // rows by user_id, and any string equal to their name or address) and
    // re-hashed. Each rewrite is on the record as ack.snapshot_rewritten
    // with the hash that no longer applies, in the same transaction, so the
    // text and its new hash commit together. Only snapshots whose text can
    // name the person are read.
    const who = (
      await client.query<{ name: string; username: string; email: string }>(
        "SELECT name, username, email FROM users WHERE id = $1",
        [userId]
      )
    ).rows[0];
    const candidates = await client.query<{ id: number; sha256: string; data: string }>(
      `SELECT id, sha256, data FROM compliance_snapshots
       WHERE data ~ ('"user_id": ' || $1::text || '[,\\n]')
          OR ($2::text <> '' AND position(('"' || $2::text || '"') in data) > 0)
          OR ($3::text <> '' AND position(('"' || $3::text || '"') in data) > 0)
       ORDER BY id`,
      [userId, who?.name ?? "", who?.email ?? ""]
    );
    let snapshotsRewritten = 0;
    for (const s of candidates.rows) {
      const { text, changed } = rewriteSnapshotText(s.data, {
        userId,
        alias,
        names: [who?.name ?? "", who?.username ?? ""],
        email: who?.email ?? "",
      });
      if (!changed) continue;
      const sha = createHash("sha256").update(text).digest("hex");
      await client.query("UPDATE compliance_snapshots SET data = $2, sha256 = $3 WHERE id = $1", [s.id, text, sha]);
      await client.query(
        `INSERT INTO audit_log (actor_name, action, target_type, target_id, target_label, details)
         VALUES ('system', 'ack.snapshot_rewritten', 'compliance_snapshot', $1, $2, $3)`,
        [String(s.id), `Snapshot #${s.id}`, JSON.stringify({ snapshot_id: s.id, user_id: userId, previous_sha256: s.sha256, sha256: sha })]
      );
      snapshotsRewritten += 1;
    }
    await client.query("COMMIT");
    return {
      rows:
        (res.rowCount ?? 0) +
        (decisions.rowCount ?? 0) +
        (notices.rowCount ?? 0) +
        (outbox.rowCount ?? 0) +
        (taken.rowCount ?? 0) +
        (handbookRecords.rowCount ?? 0),
      snapshots_rewritten: snapshotsRewritten,
    };
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/**
 * Attestation counts by user id (the Users page shows the erasure action
 * only where there is a record). Whole-handbook confirmations (Handbooks
 * 1.18.0) count too: anonymiseComplianceRecord rewrites them, and a
 * handbook of policies that ask nobody can leave one with no
 * acknowledgement beside it.
 */
export async function attestationCountsByUser(): Promise<Map<number, number>> {
  const rows = await q<{ user_id: number; n: number }>(
    `SELECT user_id, SUM(n)::int AS n FROM (
       SELECT user_id, COUNT(*) AS n FROM acknowledgements WHERE user_id IS NOT NULL GROUP BY user_id
       UNION ALL
       SELECT user_id, COUNT(*) AS n FROM handbook_confirmations WHERE user_id IS NOT NULL GROUP BY user_id
     ) x GROUP BY user_id`
  );
  return new Map(rows.map((r) => [r.user_id, r.n]));
}

// ── Per-person record (F3, 1.14.0) ──────────────────────────────────────────
//
// Everything one person must confirm, has confirmed and was told, for the
// record page (/compliance/person/[id], wave 2), its CSV and the reader's own
// receipt. Four kinds of viewer, decided here and nowhere else (the Scope
// helpers contract): the person themselves and holders of the Compliance
// section see every row; a group lead (the Program setting
// leads_see_policies on, or compliance.team_read) sees members of groups they
// lead, only for policies in spaces they can read; a space roster reader
// (document.ack_roster_read) sees only those spaces' policies; anyone else
// gets null (the route's 404). The viewer's filter is applied IN SQL, so a
// lead never receives a private-space title, IP or row: a hidden policy
// contributes only to `hidden`, how many of the person's policies the viewer
// may not see. The IP address travels only where the viewer holds
// document.ack_roster_read on that row's space or compliance.export, as the
// roster and the exports hold it.

/** Who is opening the record, as the four-way rule decides it. */
export type TranscriptViewerKind = "self" | "program" | "lead" | "roster";

/** Which part of the record a row belongs to: the current requirements, or one of the three kinds of history. */
export type TranscriptRecord = "current" | "superseded" | "closed" | "retired";

/** The row's standing: the roster's four, plus 'superseded' on a prior confirmation. */
export type TranscriptStatus = "confirmed" | "pending" | "overdue" | "exempt" | "superseded";

/** What replaced a superseded confirmation (lib/read-evidence supersededByText renders it). */
export interface TranscriptSuccessor {
  /** The version people were asked to confirm instead (its Version-history number); null when it is gone. */
  version: number | null;
  at: string;
  /** The decision's reason; '' for a later confirmation of the person's own. */
  reason: string;
  /** 'reset' = a ledger decision asked again; 'recert' = the annual cycle; 'confirmation' = the person confirmed again with no decision between. */
  kind: "reset" | "recert" | "confirmation";
}

/** One row of a person's record: an assignment row with its current confirmation, or a prior confirmation on its own. (Training's record row is `TranscriptRow`, below.) */
export interface PolicyTranscriptRow {
  record: TranscriptRecord;
  /** Null on a superseded row whose policy was purged (`purged`; `title` is the row's snapshot). */
  document_id: number | null;
  title: string;
  space_id: number | null;
  space_name: string;
  space_icon: string;
  /** The assignment row; null on a superseded row. */
  assignment_id: number | null;
  status: TranscriptStatus;
  /** The assignment's source ('space' | 'group' | 'role' | 'user' | 'new_member' | 'set' | 'recert' | 'manual'); '' on a superseded row. */
  source: string;
  assigned_at: string | null;
  cycle_started_at: string | null;
  due_at: string | null;
  /** When and why the row was closed ('closed' rows: "Required {assigned_at} to {removed_at} ({removed_reason})"). */
  removed_at: string | null;
  removed_reason: string;
  /**
   * A 'closed' row whose policy stopped asking (the requirement switched off,
   * or the policy paused or trashed with it on) while the row stayed open:
   * removed_at is null, the status is the standing frozen when it stopped,
   * and the page reads "No longer required". False on every other row.
   */
  stopped: boolean;
  /** The confirmation on this row: the current one on an assignment row, the superseded one on a 'superseded' row; null while pending. */
  acknowledged_at: string | null;
  /** The confirmed version's Version-history number ("v12"); null while pending or when the version is gone. */
  version: number | null;
  version_id: number | null;
  /** 'recorded' | 'inferred' (A1: confirmations from before 1.10.0 did not record the text's hash); null while pending. */
  version_source: AckVersionSource | null;
  content_sha256: string | null;
  signed_name: string | null;
  identity_proof: string | null;
  read_seconds: number | null;
  reached_end: boolean | null;
  /** The recorded address, only when the viewer holds document.ack_roster_read on this space or compliance.export; null otherwise. */
  ip: string | null;
  exempt: boolean;
  exempt_reason: string;
  exempt_by_name: string;
  exempt_at: string | null;
  exempt_until: string | null;
  snoozed_until: string | null;
  asked_again_at: string | null;
  asked_again_reason: string;
  asked_again_by: string;
  /** The policy sets the policy belongs to (D3), in name order; [] without one. */
  set_names: string[];
  /** When the policy was retired ('retired' rows, and history rows on a retired policy); null otherwise. */
  retired_at: string | null;
  /** 'superseded' rows: what replaced the confirmation; null when nothing on the record says (a row older than the marker on a policy with no decision rows). */
  superseded_by: TranscriptSuccessor | null;
  /** 'superseded' rows: the policy was purged; the title is the row's snapshot. */
  purged: boolean;
  /**
   * The handbook through which the person is asked (1.18.3): its title when
   * they cannot open the policy's space and read it through a published
   * handbook, for the record's "Through a handbook" tag; null when they can
   * open the space, on 'superseded' rows, and when the VIEWER may not see
   * that handbook (someone else's record: outside its audience, not
   * managing it, handbookSeenBySql), where `asked_through_handbook` alone
   * says so. The person's own record always names it. On the person's own
   * record (viewer_kind 'self') such a row's space_name and space_icon are
   * ''.
   */
  via_handbook_title: string | null;
  /**
   * The same handbook with its id (1.18.3), null exactly when
   * `via_handbook_title` is: on the person's own record the policy links to
   * the handbook reader (`/handbooks/{id}/{docId}`) instead
   * of /doc/{docId}, which they cannot open.
   */
  via_handbook: ViaHandbook | null;
  /** The person is asked through a handbook (1.18.3), whether or not the viewer may see its title. */
  asked_through_handbook: boolean;
}

/** One row of the person's notice log (E3), as listAckNotices lists it. */
export type NoticeRow = AckNotice;

export interface PolicyTranscript {
  person: { id: number; name: string; username: string; email: string; status: "active" | "disabled" };
  /** Open and exempt rows of live policies, unconfirmed first (soonest deadline first), then confirmed, then exempt. */
  current: PolicyTranscriptRow[];
  /** Prior confirmations, closed assignments, rows on retired policies and rows on policies that stopped asking (`stopped`), newest first. */
  history: PolicyTranscriptRow[];
  /** Notices sent to the person, newest first, through the same filter (at most 500). */
  notices: NoticeRow[];
  /** Policies of the person's the viewer may not see (0 for the person and the programme). */
  hidden: number;
  viewer_kind: TranscriptViewerKind;
}

/**
 * The spaces where this user holds document.ack_roster_read: "all" for a
 * global grant (the approver and admin presets, the compliance manager), the
 * list for space-scoped ones, [] for none. The break-glass ladder reads
 * approver and above as everywhere, as the roster route's legacyMin does.
 */
export async function rosterReadSpaceIdsFor(user: { id: number; role: Role }): Promise<"all" | number[]> {
  const { grantsFor, spacesWith, legacyAuthzEnforcement } = await import("./authz");
  if (legacyAuthzEnforcement()) return user.role === "approver" || user.role === "admin" ? "all" : [];
  return spacesWith(await grantsFor(user.id), "document.ack_roster_read");
}

/**
 * The Program setting `ack_defaults.leads_see_policies` (F4, 1.14.0), through
 * the typed reader (server-only, so imported here the way the switch-on
 * reads its defaults): on while the workspace has no ack_defaults row yet,
 * off on an upgraded workspace until an admin switches it on. Uncached on
 * purpose: a lead's access follows the save, not the request that cached it.
 */
async function leadsSeePolicies(): Promise<boolean> {
  const m = await import("./compliance-settings");
  return (await m.readComplianceSettings()).ack_defaults.leads_see_policies;
}

interface TranscriptAccess {
  kind: TranscriptViewerKind;
  /** The spaces the viewer holds document.ack_roster_read on. */
  roster: "all" | number[];
  /** compliance.export: the IP on every row the viewer may see. */
  canExport: boolean;
}

/** The four-way rule, in order; null when none admits the viewer. */
async function transcriptAccess(userId: number, viewer: SessionUser): Promise<TranscriptAccess | null> {
  const { userHolds } = await import("./access");
  const { canAccessSection } = await import("./section-access");
  const roster = await rosterReadSpaceIdsFor(viewer);
  const canExport = await userHolds(viewer, "compliance.export", { legacyMin: "admin" });
  const base = { roster, canExport };
  if (viewer.id === userId) return { kind: "self", ...base };
  if (await canAccessSection(viewer, "compliance")) return { kind: "program", ...base };
  const lead = (
    await q<{ leads: boolean; team_read: boolean; in_group: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM group_leads gl JOIN group_members gm ON gm.group_id = gl.group_id
         WHERE gl.user_id = $1 AND gm.user_id = $2
       ) AS leads,
       ${HOLDS_GLOBALLY("compliance.team_read", "$1")} AS team_read,
       EXISTS (SELECT 1 FROM group_members gm WHERE gm.user_id = $2) AS in_group`,
      [viewer.id, userId]
    )
  )[0];
  // compliance.team_read opens every group's members, as the team page
  // lists them (one reading for F3 and F4, so its links never 404); a lead
  // of one of the person's groups needs the Program setting.
  if (lead && ((lead.team_read && lead.in_group) || (lead.leads && (await leadsSeePolicies())))) return { kind: "lead", ...base };
  if (roster === "all") return { kind: "roster", ...base };
  if (roster.length > 0) {
    // A space-scoped roster reader opens a record only when the person has a
    // row (an assignment or a confirmation) on a policy in one of those
    // spaces that the reader can read; otherwise the same null as a
    // stranger, so the route's 404 never says whether the account exists.
    const hit = (
      await q<{ ok: boolean }>(
        `SELECT EXISTS (
           SELECT 1 FROM documents d
           WHERE d.space_id = ANY($3::int[]) AND d.space_id IN (${readableSpaceIdsSql("$1")})
             AND (EXISTS (SELECT 1 FROM policy_assignments pa WHERE pa.user_id = $2 AND pa.document_id = d.id)
                  OR EXISTS (SELECT 1 FROM acknowledgements a WHERE a.user_id = $2 AND a.document_id = d.id))
         ) AS ok`,
        [viewer.id, userId, roster]
      )
    )[0];
    if (hit?.ok) return { kind: "roster", ...base };
  }
  return null;
}

/** The row as the SQL answers it: PolicyTranscriptRow's columns plus the two successor candidates of a superseded row. */
type RawTranscriptRow = Omit<PolicyTranscriptRow, "set_names" | "superseded_by" | "via_handbook_title" | "via_handbook" | "asked_through_handbook"> & {
  /** The member's handbook, its title null when the viewer may not see it (viaHandbookSeenSql). */
  via_handbook: { id: number; title: string | null } | null;
  next_at: string | null;
  next_version: number | null;
  dec_at: string | null;
  dec_version: number | null;
  dec_reason: string | null;
  dec_source: string | null;
};

/**
 * The parameters of one record statement, numbered as the statement first
 * uses them, so each statement carries exactly the values it references
 * (pg refuses a bound value no placeholder names). `visible` is the viewer's
 * filter over the documents alias `d`; `ipVisible` the per-row IP rule.
 */
function transcriptParams(ctx: {
  userId: number;
  viewerId: number;
  grace: number | null;
  access: TranscriptAccess;
}) {
  const values: unknown[] = [];
  const memo = new Map<string, string>();
  const param = (key: string, v: unknown, cast = ""): string => {
    let s = memo.get(key);
    if (!s) {
      values.push(v);
      s = `$${values.length}${cast}`;
      memo.set(key, s);
    }
    return s;
  };
  const roster = ctx.access.roster;
  const rosterIds = () => param("roster_ids", roster === "all" ? [] : roster, "::int[]");
  const rosterAll = () => param("roster_all", roster === "all", "::boolean");
  return {
    values,
    /** The person reads their own record: a space they cannot open is not named on it (1.18.3). */
    self: ctx.access.kind === "self",
    user: () => param("user", ctx.userId),
    /** Who reads the record, for the handbook titles it may name: the person's own expression on their own record. */
    viewer: (): string => (ctx.access.kind === "self" ? param("user", ctx.userId) : param("viewer", ctx.viewerId)),
    grace: () => param("grace", ctx.grace, "::int"),
    visible: (): string => {
      const kind = ctx.access.kind;
      if (kind === "self" || kind === "program") return "TRUE";
      const readable = `d.space_id IN (${readableSpaceIdsSql(param("viewer", ctx.viewerId))})`;
      return kind === "lead" ? readable : `${readable} AND (${rosterAll()} OR d.space_id = ANY(${rosterIds()}))`;
    },
    ipVisible: (): string =>
      `(${param("export", ctx.access.canExport, "::boolean")} OR ${rosterAll()} OR d.space_id = ANY(${rosterIds()}))`,
  };
}

/** The confirmation columns of a record row from an acknowledgements alias (NULL while pending). */
function transcriptAckCols(a: string, ipVisible: string): string {
  return `${a}.acknowledged_at, ${a}.version_id, ${VERSION_REV(`${a}.version_id`)} AS version, ${a}.content_sha256,
          CASE WHEN ${a}.acknowledged_at IS NULL THEN NULL ELSE ${VERSION_SOURCE(`${a}.content_sha256`)} END AS version_source,
          ${a}.signed_name, ${a}.identity_proof, ${a}.read_seconds,
          CASE WHEN ${a}.acknowledged_at IS NULL THEN NULL ELSE (${a}.reached_end = 1) END AS reached_end,
          CASE WHEN ${a}.acknowledged_at IS NOT NULL AND ${ipVisible} THEN ${a}.ip END AS ip`;
}

/** The assignment-row statement behind the current, closed and retired rows: one per policy_assignments row of the person. */
function transcriptAssignmentSql(
  p: ReturnType<typeof transcriptParams>,
  record: TranscriptRecord,
  opts: { overdue: boolean; where: string; order: string; stopped?: boolean }
): string {
  const user = p.user();
  const ipVisible = p.ipVisible();
  const askedAgain = `pa.cycle_started_at > d.ack_revision_at AND pa.cycle_started_at > pa.assigned_at`;
  const status = `CASE WHEN pa.exempt_at IS NOT NULL THEN 'exempt'
                       WHEN a.acknowledged_at IS NOT NULL THEN 'confirmed'
                       ${opts.overdue ? `WHEN ${paOverdueSql(p.grace())} THEN 'overdue'` : ""}
                       ELSE 'pending' END`;
  const sees = ackVisibilitySql(user);
  const space = (col: string) => (p.self ? `CASE WHEN ${sees} THEN s.${col} ELSE '' END` : `s.${col}`);
  return `SELECT '${record}' AS record, d.id AS document_id, d.title, d.space_id,
                 ${space("name")} AS space_name, ${space("icon")} AS space_icon,
                 ${viaHandbookSeenSql(user, p.viewer())} AS via_handbook,
                 pa.id AS assignment_id, pa.source, pa.assigned_at, pa.cycle_started_at, pa.due_at,
                 pa.removed_at, COALESCE(pa.removed_reason, '') AS removed_reason, ${opts.stopped ? "true" : "false"} AS stopped,
                 ${status} AS status,
                 ${transcriptAckCols("a", ipVisible)},
                 (pa.exempt_at IS NOT NULL) AS exempt, COALESCE(pa.exempt_reason, '') AS exempt_reason,
                 COALESCE(pa.exempt_by_name, '') AS exempt_by_name, pa.exempt_at, pa.exempt_until, pa.snoozed_until,
                 CASE WHEN ${askedAgain} THEN pa.cycle_started_at END AS asked_again_at,
                 CASE WHEN ${askedAgain} THEN COALESCE(reask.reason, '') ELSE '' END AS asked_again_reason,
                 CASE WHEN ${askedAgain} THEN COALESCE(reask.decided_by_name, '') ELSE '' END AS asked_again_by,
                 d.ack_retired_at AS retired_at, false AS purged,
                 NULL::timestamptz AS next_at, NULL::int AS next_version,
                 NULL::timestamptz AS dec_at, NULL::int AS dec_version, NULL::text AS dec_reason, NULL::text AS dec_source
          FROM policy_assignments pa
          JOIN documents d ON d.id = pa.document_id
          JOIN spaces s ON s.id = d.space_id
          LEFT JOIN LATERAL (
            SELECT a.* FROM acknowledgements a
            WHERE a.document_id = d.id AND a.user_id = ${user} AND ${ACK_CURRENT_PA}
            ORDER BY a.acknowledged_at DESC, a.id DESC LIMIT 1
          ) a ON true
          LEFT JOIN LATERAL (
            SELECT x.reason, x.decided_by_name FROM ack_decisions x
            WHERE x.document_id = d.id AND x.outcome = 'reset' AND x.scope = 'users'
              AND x.decided_at = pa.cycle_started_at
            ORDER BY x.id DESC LIMIT 1
          ) reask ON true
          WHERE pa.user_id = ${user} AND ${opts.where} AND ${p.visible()}
          ORDER BY ${opts.order}`;
}

/**
 * The prior confirmations: every acknowledgements row of the person that the
 * current view no longer shows (the ledger's rule: a later confirmation by
 * the same person exists, or the marker or the person's own cycle moved past
 * it), and every row on a purged policy. Each carries the two things that
 * can have replaced it: the first reset decision after it (a whole-audience
 * one, or the per-person re-ask stamped on the person's row) and the
 * person's next confirmation; the mapper keeps whichever came first.
 */
function transcriptSupersededSql(p: ReturnType<typeof transcriptParams>): string {
  const user = p.user();
  const ipVisible = p.ipVisible();
  const sees = ackVisibilitySql(user);
  const space = (col: string) =>
    p.self ? `CASE WHEN ${sees} THEN COALESCE(s.${col}, '') ELSE '' END` : `COALESCE(s.${col}, '')`;
  return `SELECT 'superseded' AS record, x.document_id, COALESCE(d.title, x.document_title, '') AS title,
                 d.space_id, ${space("name")} AS space_name, ${space("icon")} AS space_icon,
                 NULL::json AS via_handbook,
                 NULL::int AS assignment_id, '' AS source, NULL::timestamptz AS assigned_at,
                 NULL::timestamptz AS cycle_started_at, NULL::timestamptz AS due_at,
                 NULL::timestamptz AS removed_at, '' AS removed_reason, false AS stopped,
                 'superseded' AS status,
                 ${transcriptAckCols("x", ipVisible)},
                 false AS exempt, '' AS exempt_reason, '' AS exempt_by_name, NULL::timestamptz AS exempt_at,
                 NULL::timestamptz AS exempt_until, NULL::timestamptz AS snoozed_until,
                 NULL::timestamptz AS asked_again_at, '' AS asked_again_reason, '' AS asked_again_by,
                 d.ack_retired_at AS retired_at, (d.id IS NULL) AS purged,
                 nxt.acknowledged_at AS next_at, ${VERSION_REV("nxt.version_id")} AS next_version,
                 dec.decided_at AS dec_at, ${VERSION_REV("dec.version_id")} AS dec_version,
                 dec.reason AS dec_reason, dec.source AS dec_source
          FROM (
            SELECT a.*, ROW_NUMBER() OVER (PARTITION BY a.document_id ORDER BY a.acknowledged_at DESC, a.id DESC) AS rn
            FROM acknowledgements a WHERE a.user_id = ${user}
          ) x
          LEFT JOIN documents d ON d.id = x.document_id
          LEFT JOIN spaces s ON s.id = d.space_id
          LEFT JOIN policy_assignments pa ON pa.document_id = x.document_id AND pa.user_id = ${user}
          LEFT JOIN LATERAL (
            SELECT n.acknowledged_at, n.version_id FROM acknowledgements n
            WHERE n.document_id = x.document_id AND n.user_id = ${user}
              AND (n.acknowledged_at, n.id) > (x.acknowledged_at, x.id)
            ORDER BY n.acknowledged_at, n.id LIMIT 1
          ) nxt ON true
          LEFT JOIN LATERAL (
            SELECT z.decided_at, z.version_id, z.reason, z.source FROM ack_decisions z
            WHERE z.document_id = x.document_id AND z.outcome = 'reset' AND z.decided_at > x.acknowledged_at
              AND (z.scope = 'all' OR z.decided_at = pa.cycle_started_at)
            ORDER BY z.decided_at, z.id LIMIT 1
          ) dec ON true
          WHERE (d.id IS NULL OR x.rn > 1
                 OR x.acknowledged_at < GREATEST(d.ack_revision_at, COALESCE(pa.cycle_started_at, d.ack_revision_at)))
            AND ${p.visible()}
          ORDER BY x.acknowledged_at DESC, x.id DESC`;
}

/** The policy sets of these policies (D3), as the portal and My policies name them. */
async function transcriptSetNames(docIds: number[]): Promise<Map<number, string[]>> {
  return docIds.length === 0 ? new Map() : policySetNames(docIds);
}

function transcriptRowOf(r: RawTranscriptRow, sets: Map<number, string[]>): PolicyTranscriptRow {
  const { next_at, next_version, dec_at, dec_version, dec_reason, dec_source, ...row } = r;
  let superseded_by: TranscriptSuccessor | null = null;
  if (row.record === "superseded") {
    const decision: TranscriptSuccessor | null = dec_at
      ? { version: dec_version, at: dec_at, reason: dec_reason ?? "", kind: dec_source === "recurrence" ? "recert" : "reset" }
      : null;
    const next: TranscriptSuccessor | null = next_at ? { version: next_version, at: next_at, reason: "", kind: "confirmation" } : null;
    superseded_by =
      decision && next ? (new Date(decision.at).getTime() <= new Date(next.at).getTime() ? decision : next) : (decision ?? next);
  }
  // A handbook whose title the viewer may not see is neither named nor
  // linked: `asked_through_handbook` alone carries it (1.18.3).
  const raw = row.via_handbook;
  const via = raw && raw.title != null ? { id: Number(raw.id), title: String(raw.title) } : null;
  return {
    ...row,
    via_handbook: via,
    via_handbook_title: via?.title ?? null,
    asked_through_handbook: raw != null,
    set_names: row.document_id != null ? (sets.get(row.document_id) ?? []) : [],
    superseded_by,
  };
}

/**
 * One person's compliance record, as the viewer may see it (the four-way
 * rule above), or null when the rule denies them or the account does not
 * exist (the route answers 404 to both, so the record never says which).
 * The filter runs in every statement: current rows, the three kinds of
 * history, the notices and the hidden count all read the same predicate.
 */
export async function userPolicyTranscript(userId: number, viewer: SessionUser): Promise<PolicyTranscript | null> {
  await ready();
  const person = (
    await q<PolicyTranscript["person"]>("SELECT id, name, username, email, status FROM users WHERE id = $1", [userId])
  )[0];
  if (!person) return null;
  const access = await transcriptAccess(userId, viewer);
  if (!access) return null;
  const ctx = { userId, viewerId: viewer.id, grace: await workspaceOverdueGraceDays(), access };
  const run = (make: (p: ReturnType<typeof transcriptParams>) => string) => {
    const p = transcriptParams(ctx);
    const sql = make(p);
    return q<RawTranscriptRow>(sql, p.values);
  };

  const [current, superseded, closed, retired, stopped] = await Promise.all([
    run((p) =>
      transcriptAssignmentSql(p, "current", {
        overdue: true,
        where: `pa.removed_at IS NULL AND ${MY_POLICY_DOC}`,
        order: `CASE WHEN pa.exempt_at IS NOT NULL THEN 3 WHEN a.acknowledged_at IS NOT NULL THEN 2 ELSE 1 END,
                pa.due_at ASC NULLS LAST, d.title, d.id`,
      })
    ),
    run((p) => transcriptSupersededSql(p)),
    run((p) =>
      transcriptAssignmentSql(p, "closed", {
        overdue: false,
        where: `pa.removed_at IS NOT NULL`,
        order: `pa.removed_at DESC, d.id DESC`,
      })
    ),
    run((p) =>
      transcriptAssignmentSql(p, "retired", {
        overdue: false,
        where: `pa.removed_at IS NULL AND d.ack_retired_at IS NOT NULL`,
        order: `d.ack_retired_at DESC, d.id DESC`,
      })
    ),
    // Open rows on a policy that no longer asks and is not retired ("Stop
    // requiring" leaves the rows open; so do pausing and trashing with the
    // requirement on): 'closed' with the standing frozen and `stopped`, so a
    // confirmation the ledger and the roster still carry stays on the record.
    run((p) =>
      transcriptAssignmentSql(p, "closed", {
        overdue: false,
        stopped: true,
        where: `pa.removed_at IS NULL AND d.ack_retired_at IS NULL AND NOT (${MY_POLICY_DOC})`,
        order: `d.updated_at DESC, d.id DESC`,
      })
    ),
  ]);

  const noticeParams = transcriptParams(ctx);
  const noticeSql = `SELECT n.id, n.user_id, n.user_name, n.user_email, n.document_id, n.document_title, n.kind, n.channels,
                            n.sent_at, n.by_user_id, n.by_name, n.outbox_id
                     FROM ack_notices n
                     LEFT JOIN documents d ON d.id = n.document_id
                     WHERE n.user_id = ${noticeParams.user()} AND ${noticeParams.visible()}
                     ORDER BY n.sent_at DESC, n.id DESC LIMIT 500`;
  const notices = await q<NoticeRow>(noticeSql, noticeParams.values);

  let hidden = 0;
  if (access.kind === "lead" || access.kind === "roster") {
    const hp = transcriptParams(ctx);
    const user = hp.user();
    const hiddenSql = `SELECT COUNT(*)::int AS n FROM documents d
                       WHERE d.id IN (SELECT pa.document_id FROM policy_assignments pa WHERE pa.user_id = ${user}
                                      UNION SELECT a.document_id FROM acknowledgements a WHERE a.user_id = ${user})
                         AND NOT (${hp.visible()})`;
    hidden = (await q<{ n: number }>(hiddenSql, hp.values))[0]?.n ?? 0;
  }

  // Newest first by the date that put the row in history: when the
  // assignment was closed, when the policy was retired, or when the
  // superseded confirmation was made; a stopped row (nothing records when
  // the policy stopped asking) takes its confirmation, else its assignment.
  const stamp = (r: RawTranscriptRow) =>
    (r.record === "closed"
      ? (r.removed_at ?? r.acknowledged_at ?? r.assigned_at)
      : r.record === "retired"
        ? r.retired_at
        : r.acknowledged_at) ?? "";
  const history = [...superseded, ...closed, ...retired, ...stopped].sort((x, y) => stamp(y).localeCompare(stamp(x)));
  const docIds = [...new Set([...current, ...history].map((r) => r.document_id).filter((id): id is number => id != null))];
  const sets = await transcriptSetNames(docIds);
  return {
    person,
    current: current.map((r) => transcriptRowOf(r, sets)),
    history: history.map((r) => transcriptRowOf(r, sets)),
    notices,
    hidden,
    viewer_kind: access.kind,
  };
}

// --- Decision ledger (ack_decisions, C1) --------------------------------------
//
// Every keep and every reset of a confirmed document's confirmations, by whom,
// why and how many it touched. Two writers only: resetAcknowledgements (the
// one piece of code that moves documents.ack_revision_at / ack_version_id)
// and keepAcknowledgements. Both take the caller's client so a rolled-back
// save leaves no row and no moved marker.

/** Anything with pg's query(text, values): a PoolClient inside a transaction, or the pool. */
export type Queryable = {
  query<T extends import("pg").QueryResultRow = any>(
    text: string,
    values?: any[]
  ): Promise<import("pg").QueryResult<T>>;
};

/** One ledger row as the writers insert it (ids and timestamps come from the table). */
export interface AckDecisionRow {
  document_id: number;
  document_title: string;
  version_id: number | null;
  outcome: AckOutcome;
  source: AckSource;
  scope?: "all" | "users";
  decided_by: number | null;
  decided_by_name: string;
  submitted_policy?: "keep" | "reset" | "";
  submitted_by?: number | null;
  submitted_by_name?: string;
  reason: string;
  suggested?: "keep" | "reset" | "";
  overrode_suggestion?: boolean;
  change_pct?: number | null;
  change_json?: string | null;
  confirmations_affected?: number | null;
  eligible?: number | null;
  notified_at?: string | null;
  /**
   * When the decision was taken; the wall clock at insert when absent.
   * resetAcknowledgements passes the marker it just wrote, so the row and
   * the marker carry one stamp. Never the transaction's start time: a
   * confirmation that took the row lock first commits later than that.
   */
  decided_at?: string | null;
}

/** Insert one decision row; returns its id. Called by the two writers only. */
export async function recordAckDecision(client: Queryable, row: AckDecisionRow): Promise<number> {
  const r = await client.query<{ id: number }>(
    `INSERT INTO ack_decisions
       (document_id, document_title, version_id, outcome, source, scope,
        decided_by, decided_by_name, submitted_policy, submitted_by, submitted_by_name,
        reason, suggested, overrode_suggestion, change_pct, change_json,
        confirmations_affected, eligible, notified_at, decided_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,
             COALESCE($20::timestamptz, clock_timestamp()))
     RETURNING id`,
    [
      row.document_id,
      row.document_title,
      row.version_id,
      row.outcome,
      row.source,
      row.scope ?? "all",
      row.decided_by,
      row.decided_by_name,
      row.submitted_policy ?? "",
      row.submitted_by ?? null,
      row.submitted_by_name ?? "",
      row.reason,
      row.suggested ?? "",
      row.overrode_suggestion ? 1 : 0,
      row.change_pct ?? null,
      row.change_json ?? null,
      row.confirmations_affected ?? null,
      row.eligible ?? null,
      row.notified_at ?? null,
      row.decided_at ?? null,
    ]
  );
  return r.rows[0].id;
}

/** What the two writers need to know about a decision. */
export interface AckDecisionInput {
  /** The version the decision is about (the new text); null only when the document has no versions. */
  versionId: number | null;
  actor: AckActor;
  source: AckSource;
  reason: string;
  /** The change-size measurement against the confirmed text (A4); stored as change_pct and change_json. */
  summary?: ChangeSummary;
  suggested?: "keep" | "reset" | "";
  overrodeSuggestion?: boolean;
  /** On an approval: what the submitter proposed, and who they were (the approver is `actor`). */
  submittedPolicy?: "keep" | "reset" | "";
  submittedBy?: AckActor | null;
  scope?: "all" | "users";
  /** The sending request's origin, stored on the outbox row a reset queues (1.10.1); '' when there is no request. */
  origin?: string;
}

/** People the policy asks (open assignment rows of active accounts) and their current confirmations (the same joins as complianceDocs). */
async function ackCounts(client: Queryable, docId: number): Promise<{ eligible: number; current: number }> {
  const r = await client.query<{ eligible: number; current: number }>(
    `SELECT COUNT(u.id)::int AS eligible,
            COUNT(u.id) FILTER (WHERE a.acknowledged_at IS NOT NULL)::int AS current
     FROM documents d
     LEFT JOIN policy_assignments pa ON pa.document_id = d.id AND ${PA_OPEN}
     LEFT JOIN users u ON u.id = pa.user_id AND u.status = 'active'
     LEFT JOIN LATERAL (
       SELECT a.acknowledged_at FROM acknowledgements a
       WHERE a.document_id = d.id AND a.user_id = u.id AND ${ACK_CURRENT_PA}
       ORDER BY a.acknowledged_at DESC LIMIT 1
     ) a ON true
     WHERE d.id = $1`,
    [docId]
  );
  return r.rows[0] ?? { eligible: 0, current: 0 };
}

function decisionColumns(docId: number, title: string, outcome: AckOutcome, opts: AckDecisionInput, counts: { eligible: number; current: number }): AckDecisionRow {
  return {
    document_id: docId,
    document_title: title,
    version_id: opts.versionId,
    outcome,
    source: opts.source,
    scope: opts.scope ?? "all",
    decided_by: opts.actor.id,
    decided_by_name: opts.actor.name,
    submitted_policy: opts.submittedPolicy ?? "",
    submitted_by: opts.submittedBy?.id ?? null,
    submitted_by_name: opts.submittedBy?.name ?? "",
    reason: opts.reason,
    suggested: opts.suggested ?? "",
    overrode_suggestion: opts.overrodeSuggestion ?? false,
    change_pct: opts.summary ? opts.summary.pct : null,
    change_json: opts.summary ? JSON.stringify(opts.summary) : null,
    confirmations_affected: counts.current,
    eligible: counts.eligible,
    notified_at: null,
  };
}

/**
 * The SET clause every marker move carries (G1, 1.12.0): a policy with a
 * re-confirmation cycle restarts its interval from the move, so a material
 * change or a manual re-ask pushes the next scheduled cycle out; a policy
 * without one is untouched. The sweep's own claim writes the same column
 * without the CASE (its WHERE already requires an interval).
 */
const RECERT_NEXT_ON_RESET = `ack_next_recert_at = CASE
           WHEN ack_recert_months IS NOT NULL THEN clock_timestamp() + make_interval(months => ack_recert_months)
           ELSE ack_next_recert_at
         END`;

/**
 * Ask everyone to re-confirm: move the confirmation marker to `versionId`
 * (every confirmation made before now goes stale) and write the 'reset'
 * decision row, in the caller's transaction. This is the ONLY code that
 * writes documents.ack_revision_at / ack_version_id.
 *
 * `silent` is rule 3 of updateDocument: the requirement is off, nobody is
 * being asked, the marker simply follows the text. No row is written and
 * the audience is not counted (that join runs on every text save of every
 * document whose requirement is off, for a number nobody reads).
 *
 * The marker is the wall clock at the moment it moves (clock_timestamp()),
 * not the transaction's start (now()): a confirmation whose transaction took
 * the document's row lock first commits with a stamp later than our start,
 * and would otherwise count as current for text it predates. The decision
 * row carries the same stamp as the marker.
 *
 * The notice (H1/H4, 1.10.1): a reset that takes a decision also queues one
 * outbox row of mode 'updated' in the same transaction, so a rolled-back
 * approval or merge tells nobody and a committed one tells everyone within
 * a minute or two. Sources that come from a text save (edit, merge,
 * restore, approval, schedule, and the API-shaped ones) wait two minutes so
 * three saves in an afternoon collapse into one notice; manual and
 * recurrence go out at once. The drain (lib/compliance deliverAckNotices)
 * resolves the recipients at delivery and stamps notified_at on this row
 * when it has.
 */
export async function resetAcknowledgements(
  client: Queryable,
  docId: number,
  opts: AckDecisionInput & { silent?: boolean }
): Promise<{ decision_id: number | null; confirmations_reset: number; eligible: number; outbox_id: number | null }> {
  // Counted before the marker moves: afterwards nothing is current.
  const counts = opts.silent ? null : await ackCounts(client, docId);
  const moved = await client.query<{ title: string; marker: string }>(
    `UPDATE documents SET ack_revision_at = clock_timestamp(), ack_version_id = $2,
         ${RECERT_NEXT_ON_RESET}
     WHERE id = $1 RETURNING title, ack_revision_at::text AS marker`,
    [docId, opts.versionId]
  );
  if (!counts || moved.rowCount === 0) {
    return {
      decision_id: null,
      confirmations_reset: counts?.current ?? 0,
      eligible: counts?.eligible ?? 0,
      outbox_id: null,
    };
  }
  const decisionId = await recordAckDecision(client, {
    ...decisionColumns(docId, moved.rows[0].title, "reset", opts, counts),
    decided_at: moved.rows[0].marker,
  });
  const outboxId = await insertAckOutbox(client, {
    document_id: docId,
    mode: "updated",
    source: opts.source,
    reason: opts.reason,
    actor: opts.actor,
    user_ids: null,
    delay_minutes: ackNoticeDelayMinutes(opts.source),
    origin: opts.origin ?? "",
  });
  return { decision_id: decisionId, confirmations_reset: counts.current, eligible: counts.eligible, outbox_id: outboxId };
}

// --- Notice outbox and per-person notice log (ack_outbox / ack_notices, H4 + E3) --
//
// The SQL behind lib/compliance's enqueueAckNotice, deliverAckNotices and
// recordNotices. Nothing here sends anything: the outbox is a queue, the
// notice log is the record, and compliance.ts is the only module that turns
// one into the other.

/** Sources whose notices wait two minutes and coalesce per person per day; the rest (manual, recurrence) go out at once and always deliver. */
export const ACK_NOTICE_DELAY_MINUTES = 2;
export function ackNoticeDelayMinutes(source: AckSource | "" | null | undefined): number {
  return source === "manual" || source === "recurrence" ? 0 : ACK_NOTICE_DELAY_MINUTES;
}

/** True for a source whose 'updated' notices coalesce (24h per person and document); manual and recurrence always deliver. */
export function ackNoticeCoalesces(source: AckSource | "" | null | undefined): boolean {
  return source !== "manual" && source !== "recurrence";
}

export interface AckOutboxInput {
  document_id: number;
  mode: AckNoticeMode;
  source?: AckSource | "";
  reason?: string;
  actor?: AckActor | null;
  /** Null (the default) = everyone pending at delivery time. */
  user_ids?: number[] | null;
  /** Deliver no earlier than this; `delay_minutes` from now when absent (0 = at once). */
  not_before?: Date | string | null;
  delay_minutes?: number;
  /**
   * The sending request's origin (requestOrigin(req)), kept on the row for
   * the links in the email and webhook when the workspace has no
   * custom_domain; '' when nothing sent it (an import, a sweep). Only an
   * http(s) origin is stored; the drain never remembers one across rows.
   */
  origin?: string | null;
  /**
   * What a sweep hands the drain beside the recipient list (E2, 1.13.0): a
   * 'due' row carries `{ rows: [{ user_id, due_at, overdue }] }`, an
   * 'escalation' row `{ days, overdue: [{ user_id, name, due_at }],
   * recipients: [{ id, via }] }`. Stored as JSON; absent on every other row.
   */
  payload?: unknown;
}

/** An http(s) origin without its trailing slash, or '' for anything else (a path, a header that is not a URL). */
export function ackOutboxOrigin(origin: string | null | undefined): string {
  const o = (origin ?? "").trim();
  return /^https?:\/\/[^\s/?#]+$/i.test(o.replace(/\/+$/, "")) ? o.replace(/\/+$/, "").slice(0, 300) : "";
}

/** Queue one fan-out on the given client (inside the caller's transaction) or the pool. Returns the row id. */
export async function insertAckOutbox(client: Queryable | null, row: AckOutboxInput): Promise<number> {
  if (!client) await ready();
  const r = await (client ?? pool()).query<{ id: number }>(
    `INSERT INTO ack_outbox (document_id, mode, source, reason, actor_id, actor_name, user_ids, not_before, origin, payload)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb,
             COALESCE($8::timestamptz, now() + make_interval(mins => $9::int)), $10, $11::jsonb)
     RETURNING id`,
    [
      row.document_id,
      row.mode,
      row.source ?? "",
      (row.reason ?? "").slice(0, 1000),
      row.actor?.id ?? null,
      row.actor?.name || "system",
      row.user_ids ? JSON.stringify([...new Set(row.user_ids)]) : null,
      row.not_before instanceof Date ? row.not_before.toISOString() : (row.not_before ?? null),
      Math.max(0, row.delay_minutes ?? 0),
      ackOutboxOrigin(row.origin),
      row.payload === undefined || row.payload === null ? null : JSON.stringify(row.payload),
    ]
  );
  return r.rows[0].id;
}

/**
 * The portal's Remind, as one atomic claim: the one-hour stamp is set in
 * the same UPDATE whose WHERE tests it, so two clicks in the same second
 * (or two managers) take the cooldown once and the loser gets false. The
 * document must still take confirmations. The route keeps its early check
 * for the friendly 429 copy; this is the one that holds.
 */
export async function claimAckReminder(docId: number): Promise<boolean> {
  const rows = await q<{ id: number }>(
    `UPDATE documents SET ack_last_reminded_at = now()
     WHERE id = $1 AND ack_required = 1 AND status = 'published' AND deleted_at IS NULL
       AND (ack_last_reminded_at IS NULL OR ack_last_reminded_at < now() - interval '1 hour')
     RETURNING id`,
    [docId]
  );
  return rows.length > 0;
}

/** A claimed row: AckOutboxRow plus the origin column (RETURNING *). */
export type ClaimedAckOutboxRow = AckOutboxRow & { origin: string };

/**
 * Claim the next due rows for this instance: one UPDATE whose SET changes
 * the column its WHERE tests (claimed_at), with FOR UPDATE SKIP LOCKED in
 * the subquery, so two drains running at once never take the same row. A
 * row claimed more than ten minutes ago by an instance that died is taken
 * again (a live delivery keeps its claim fresh with touchAckOutbox, so an
 * old claim means a dead instance); a row that failed three times is
 * closed and never claimed again.
 */
export async function claimAckOutbox(limit = 20, documentIds?: number[]): Promise<ClaimedAckOutboxRow[]> {
  const rows = await q<ClaimedAckOutboxRow>(
    `UPDATE ack_outbox SET claimed_at = now(), attempts = attempts + 1
     WHERE id IN (
       SELECT id FROM ack_outbox
       WHERE done_at IS NULL AND not_before <= now()
         AND (claimed_at IS NULL OR claimed_at < now() - interval '10 minutes')
         AND attempts < 3
         AND ($2::int[] IS NULL OR document_id = ANY($2::int[]))
       ORDER BY id LIMIT $1
       FOR UPDATE SKIP LOCKED
     )
     RETURNING *`,
    [Math.max(1, Math.min(200, limit)), documentIds ?? null]
  );
  return rows.sort((a, b) => a.id - b.id);
}

/**
 * The lease heartbeat: a delivery that outlives the ten-minute reclaim
 * window (hundreds of recipients on a slow relay) would otherwise be taken
 * by the next tick and sent again. The drain calls this before each group
 * and every few recipients inside the mail and webhook loops, for every
 * row of its batch that is still open.
 */
export async function touchAckOutbox(ids: number[]): Promise<void> {
  if (ids.length === 0) return;
  await q("UPDATE ack_outbox SET claimed_at = now() WHERE id = ANY($1) AND done_at IS NULL", [ids]);
}

/**
 * Close rows abandoned on their last attempt: claimed a third time by an
 * instance that died before it could fail or complete them (attempts
 * reached the limit, nothing closed the row, the claim is stale). Nobody
 * would ever claim, audit or sweep them otherwise. Returns the rows closed
 * so the drain can write ack.notice_failed for each. The error keeps what
 * the earlier attempt said, after the fact that this one never reported.
 */
export async function retireAbandonedAckOutbox(documentIds?: number[]): Promise<ClaimedAckOutboxRow[]> {
  const rows = await q<ClaimedAckOutboxRow>(
    `UPDATE ack_outbox
     SET done_at = now(),
         error = 'instance died on the last attempt' || COALESCE('; earlier: ' || NULLIF(error, ''), ''),
         noticed = (SELECT COUNT(*)::int FROM ack_notices n WHERE n.outbox_id = ack_outbox.id),
         emailed = (SELECT COUNT(*)::int FROM ack_notices n WHERE n.outbox_id = ack_outbox.id AND n.channels ? 'email')
     WHERE done_at IS NULL AND attempts >= 3
       AND claimed_at < now() - interval '10 minutes'
       AND ($1::int[] IS NULL OR document_id = ANY($1::int[]))
     RETURNING *`,
    [documentIds ?? null]
  );
  return rows.sort((a, b) => a.id - b.id);
}

/** Mark rows delivered; the counts come from the notice log so a resumed retry reports the whole delivery. */
export async function completeAckOutbox(ids: number[]): Promise<{ emailed: number; noticed: number }> {
  if (ids.length === 0) return { emailed: 0, noticed: 0 };
  const rows = await q<{ emailed: number; noticed: number }>(
    `UPDATE ack_outbox SET done_at = now(), error = NULL,
       noticed = (SELECT COUNT(*)::int FROM ack_notices n WHERE n.outbox_id = ANY($1)),
       emailed = (SELECT COUNT(*)::int FROM ack_notices n WHERE n.outbox_id = ANY($1) AND n.channels ? 'email')
     WHERE id = ANY($1)
     RETURNING emailed, noticed`,
    [ids]
  );
  return rows[0] ?? { emailed: 0, noticed: 0 };
}

/**
 * Record a failed attempt: the row keeps its claim (the 10-minute reclaim
 * is the retry delay) and the error. With `retire` (the last attempt) the
 * row is closed as well, with its error: never claimed again, hidden from
 * the queue, swept with the delivered rows after a month, and told apart
 * from a row abandoned mid-attempt by its done_at.
 */
export async function failAckOutbox(ids: number[], error: string, opts: { retire?: boolean } = {}): Promise<void> {
  if (ids.length === 0) return;
  await q(
    `UPDATE ack_outbox SET error = $2,
       done_at = CASE WHEN $3::boolean THEN now() ELSE done_at END,
       noticed = (SELECT COUNT(*)::int FROM ack_notices n WHERE n.outbox_id = ANY($1)),
       emailed = (SELECT COUNT(*)::int FROM ack_notices n WHERE n.outbox_id = ANY($1) AND n.channels ? 'email')
     WHERE id = ANY($1)`,
    [ids, error.slice(0, 1000), Boolean(opts.retire)]
  );
}

export async function getAckOutboxRow(id: number): Promise<AckOutboxRow | undefined> {
  return (await q<AckOutboxRow>("SELECT * FROM ack_outbox WHERE id = $1", [id]))[0];
}

/** Queued (not yet delivered) rows for a document, oldest first: the portal's "queued" state. */
export async function pendingAckOutboxFor(docId: number): Promise<AckOutboxRow[]> {
  return q<AckOutboxRow>(
    "SELECT * FROM ack_outbox WHERE document_id = $1 AND done_at IS NULL AND attempts < 3 ORDER BY id",
    [docId]
  );
}

/** What the drain needs to know about the policy before it sends: gone, trashed, unpublished or no longer required means nobody is told. */
export async function ackNoticeDocument(
  docId: number
): Promise<{ id: number; title: string; deliverable: boolean } | undefined> {
  const r = await q<{ id: number; title: string; deliverable: boolean }>(
    `SELECT id, title,
            (ack_required = 1 AND status = 'published' AND deleted_at IS NULL) AS deliverable
     FROM documents WHERE id = $1`,
    [docId]
  );
  return r[0];
}

/**
 * Who a fan-out reaches, resolved at delivery: the explicit list (active
 * accounts only) when the row names one, else everyone pending for the
 * document right now (compliancePendingUsers' joins, so a person who
 * confirmed between enqueue and delivery is not told).
 */
export async function ackNoticeRecipients(
  docId: number,
  userIds: number[] | null
): Promise<{ id: number; name: string; email: string }[]> {
  if (userIds === null) return compliancePendingUsers(docId);
  if (userIds.length === 0) return [];
  return q(
    "SELECT id, name, email FROM users WHERE id = ANY($1) AND status = 'active' ORDER BY name",
    [userIds]
  );
}

/** The handbook a notice sends a person into (1.18.3): its id and title. */
export interface AckHandbookRoute {
  id: number;
  title: string;
}

/** The key of ackHandbookRoutes' map: one (policy, person) pair. */
export function ackRouteKey(docId: number, userId: number): string {
  return `${docId}:${userId}`;
}

/**
 * Where each (policy, person) pair's notice links (1.18.3): for a person
 * who cannot open the policy's space (ACK_VISIBILITY) but reads it through
 * a published handbook whose audience holds them, that handbook
 * (VIA_HANDBOOK_FIRST: the lowest id among them), keyed by ackRouteKey. A
 * pair absent from the map keeps the document page: the person can open
 * the space (the space path wins), or no published handbook admits them
 * (a row the hourly reconcile has not closed yet), where the link stays
 * what it always was. Only ever a handbook the person may read, so a
 * notice never links into one they cannot open; a draft or unpublished
 * handbook, or an unpublished policy, routes nobody.
 */
export async function ackHandbookRoutes(
  pairs: { document_id: number; user_id: number }[]
): Promise<Map<string, AckHandbookRoute>> {
  const out = new Map<string, AckHandbookRoute>();
  if (pairs.length === 0) return out;
  const rows = await q<{ doc_id: number; user_id: number; hb: AckHandbookRoute | null }>(
    `SELECT p.doc_id, p.user_id,
            ${VIA_HANDBOOK_FIRST("u.id", "json_build_object('id', ah.id, 'title', ah.title)")} AS hb
     FROM (SELECT DISTINCT * FROM unnest($1::int[], $2::int[]) AS x(doc_id, user_id)) p
     JOIN documents d ON d.id = p.doc_id AND d.deleted_at IS NULL
     JOIN spaces s ON s.id = d.space_id
     JOIN users u ON u.id = p.user_id
     WHERE NOT ${ACK_VISIBILITY}`,
    [pairs.map((p) => p.document_id), pairs.map((p) => p.user_id)]
  );
  for (const r of rows) if (r.hb) out.set(ackRouteKey(r.doc_id, r.user_id), { id: Number(r.hb.id), title: String(r.hb.title) });
  return out;
}

/**
 * People who already have a notice of this kind for this document within
 * the window and have not acted on it since (H1's coalescing key). A
 * person told this morning who re-confirmed at noon and lapsed again on
 * an afternoon change is told again: the notice they got was answered.
 */
export async function recentAckNoticeUserIds(docId: number, kind: AckNoticeKind, hours: number): Promise<Set<number>> {
  const rows = await q<{ user_id: number }>(
    `SELECT DISTINCT n.user_id FROM ack_notices n
     WHERE n.document_id = $1 AND n.kind = $2 AND n.user_id IS NOT NULL
       AND n.sent_at > now() - make_interval(hours => $3::int)
       AND NOT EXISTS (
         SELECT 1 FROM acknowledgements a
         WHERE a.document_id = n.document_id AND a.user_id = n.user_id AND a.acknowledged_at > n.sent_at
       )`,
    [docId, kind, hours]
  );
  return new Set(rows.map((r) => r.user_id));
}

/** Notices an earlier attempt of these outbox rows already wrote, by person: a retry resumes instead of repeating. */
export async function ackNoticesForOutbox(
  outboxIds: number[]
): Promise<Map<number, { id: number; channels: AckNoticeChannel[] }>> {
  const map = new Map<number, { id: number; channels: AckNoticeChannel[] }>();
  if (outboxIds.length === 0) return map;
  const rows = await q<{ id: number; user_id: number | null; channels: AckNoticeChannel[] }>(
    "SELECT id, user_id, channels FROM ack_notices WHERE outbox_id = ANY($1) ORDER BY id",
    [outboxIds]
  );
  for (const r of rows) if (r.user_id != null) map.set(r.user_id, { id: r.id, channels: r.channels ?? [] });
  return map;
}

/**
 * Make a merged group's record follow the row that outlives the rest. The
 * rows of a group are claimed together but joined it at different times,
 * so the oldest has the most attempts and retires first; notices written
 * under its id would then be invisible to the younger row's next claim,
 * and everyone would be told again. Re-keying every notice of the group to
 * its newest row before each delivery keeps the record whole.
 */
export async function rekeyAckNotices(outboxIds: number[], toOutboxId: number): Promise<number> {
  if (outboxIds.length < 2) return 0;
  const r = await pool().query("UPDATE ack_notices SET outbox_id = $2 WHERE outbox_id = ANY($1) AND outbox_id <> $2", [
    outboxIds,
    toOutboxId,
  ]);
  return r.rowCount ?? 0;
}

export interface AckNoticeInput {
  user_id: number;
  user_name: string;
  user_email: string;
  /** The policy; null for a notice that names none (the weekly team digest). An id that matches no document is stored as NULL too. */
  document_id: number | null;
  document_title: string;
  kind: AckNoticeKind;
  channels: AckNoticeChannel[];
  by_user_id?: number | null;
  by_name?: string;
  outbox_id?: number | null;
}

/**
 * The single INSERT behind recordNotices (lib/compliance); returns the new
 * ids in input order. A person or policy deleted between resolving the
 * recipients and writing the record leaves the row with its snapshot and a
 * NULL id (what ON DELETE SET NULL would have done a moment later), rather
 * than failing the whole delivery on the foreign key.
 */
export async function insertAckNotices(rows: AckNoticeInput[]): Promise<number[]> {
  if (rows.length === 0) return [];
  // The subselects read the statement's snapshot; the foreign-key check
  // reads the latest commit. A deletion that lands between the two fails
  // the statement with 23503 once, and the second attempt sees it.
  for (let attempt = 0; ; attempt++) {
    try {
      return await insertAckNoticesOnce(rows);
    } catch (e) {
      if ((e as { code?: string } | null)?.code !== "23503" || attempt >= 3) throw e;
    }
  }
}

async function insertAckNoticesOnce(rows: AckNoticeInput[]): Promise<number[]> {
  const out = await q<{ id: number }>(
    `INSERT INTO ack_notices
       (user_id, user_name, user_email, document_id, document_title, kind, channels, by_user_id, by_name, outbox_id)
     SELECT (SELECT u.id FROM users u WHERE u.id = r.user_id),
            COALESCE(r.user_name, ''), COALESCE(r.user_email, ''),
            (SELECT d.id FROM documents d WHERE d.id = r.document_id),
            COALESCE(r.document_title, ''), r.kind, COALESCE(r.channels, '[]'::jsonb),
            (SELECT b.id FROM users b WHERE b.id = r.by_user_id),
            COALESCE(NULLIF(r.by_name, ''), 'system'), r.outbox_id
     FROM jsonb_to_recordset($1::jsonb) AS r(
       user_id int, user_name text, user_email text, document_id int, document_title text,
       kind text, channels jsonb, by_user_id int, by_name text, outbox_id int)
     RETURNING id`,
    [
      JSON.stringify(
        rows.map((r) => ({
          user_id: r.user_id,
          user_name: r.user_name,
          user_email: r.user_email,
          document_id: r.document_id,
          document_title: r.document_title,
          kind: r.kind,
          channels: [...new Set(r.channels)],
          by_user_id: r.by_user_id ?? null,
          by_name: r.by_name || "system",
          outbox_id: r.outbox_id ?? null,
        }))
      ),
    ]
  );
  return out.map((r) => r.id);
}

/** A retry delivered a channel an earlier attempt could not (the email after an SMTP outage): add it to the row. */
export async function addAckNoticeChannel(id: number, channel: AckNoticeChannel): Promise<void> {
  await q(
    `UPDATE ack_notices SET channels = channels || $2::jsonb
     WHERE id = $1 AND NOT (channels ? $3)`,
    [id, JSON.stringify([channel]), channel]
  );
}

// --- Reminder and escalation claims (E2, 1.13.0) ----------------------------------
//
// The hourly sweep (lib/compliance complianceHourly) reminds the people
// whose confirmation is due or overdue and tells a policy's owner and the
// overdue people's group leads when someone is well past the date. Each
// claim is one statement: the subquery picks the rows under FOR UPDATE SKIP
// LOCKED and the UPDATE stamps the column its WHERE tests (reminded_at,
// escalated_at), so two instances never claim the same row and a crash
// between the claim and the notice drops that cycle's reminder, as the
// training sweep does. The cadence is resolved per policy inside the SQL:
// policy_settings, then the space's policy_defaults, then the workspace
// numbers the sweep passes in (already resolved over the built-ins).

/** The workspace-resolved numbers a sweep passes in as the COALESCE fallbacks. */
export interface AckSweepDefaults {
  remind_before_days: number;
  remind_every_days: number;
  escalate_after_days: number;
  nudge_every_days: number;
  overdue_grace_days: number;
}

/** A policy the sweeps act on: required, published, live, not retired. */
const SWEEP_POLICY = `d.ack_required = 1 AND d.status = 'published' AND d.deleted_at IS NULL
       AND d.branch_of IS NULL AND d.ack_retired_at IS NULL`;
/** An open row (not removed, not exempt) of an active account, not snoozed. */
const SWEEP_OPEN = `pa.removed_at IS NULL AND pa.exempt_at IS NULL AND u.status = 'active'
       AND (pa.snoozed_until IS NULL OR pa.snoozed_until <= now())`;
/** No confirmation current for this row (the document marker or the row's own cycle, whichever is later). */
const SWEEP_UNCONFIRMED = `NOT EXISTS (
         SELECT 1 FROM acknowledgements a
         WHERE a.document_id = d.id AND a.user_id = pa.user_id
           AND a.acknowledged_at >= GREATEST(d.ack_revision_at, pa.cycle_started_at))`;
/** One number of the cadence: the policy's own, else the space's, else the parameter. */
const CADENCE = (col: string, param: string) => `COALESCE(ps.${col}, (s.policy_defaults->>'${col}')::int, ${param}::int)`;
/** The grace period has no per-policy column: the space's, else the parameter. */
const GRACE = (param: string) => `COALESCE((s.policy_defaults->>'overdue_grace_days')::int, ${param}::int)`;

export interface ClaimedAckReminder {
  assignment_id: number;
  user_id: number;
  name: string;
  email: string;
  document_id: number;
  title: string;
  space_id: number;
  due_at: string | null;
  /** The due date plus the grace period has passed. */
  overdue: boolean;
  /** After this claim. */
  reminder_count: number;
}

/**
 * Claim every row due a reminder, across all live policies, in one
 * statement: open row, active account, not snoozed, no current
 * confirmation; with a deadline, due within remind_before_days or past it
 * and the last reminder older than remind_every_days (or none yet); without
 * one, every nudge_every_days when that is above 0. SET reminded_at = now(),
 * reminder_count + 1. `documentIds` limits the claim (tests sharing a
 * database; the tick passes nothing).
 * Known gap (pre-1.18.3, left as is): no ACK_DOC_VISIBILITY test here, so
 * a row whose person lost access (space closed, handbook unpublished) is
 * still claimed until the reconcile closes it.
 */
export async function claimAckReminders(
  defaults: AckSweepDefaults,
  opts: { documentIds?: number[] } = {}
): Promise<ClaimedAckReminder[]> {
  return q<ClaimedAckReminder>(
    `WITH due AS (
       SELECT pa.id, u.name, u.email, d.id AS document_id, d.title, d.space_id,
              (pa.due_at IS NOT NULL AND pa.due_at + make_interval(days => c.grace_days) < now()) AS overdue
       FROM policy_assignments pa
       JOIN documents d ON d.id = pa.document_id
       JOIN spaces s ON s.id = d.space_id
       JOIN users u ON u.id = pa.user_id
       LEFT JOIN policy_settings ps ON ps.document_id = d.id
       CROSS JOIN LATERAL (SELECT
           ${CADENCE("remind_before_days", "$1")} AS before_days,
           ${CADENCE("remind_every_days", "$2")} AS every_days,
           ${CADENCE("nudge_every_days", "$3")} AS nudge_days,
           ${GRACE("$4")} AS grace_days) c
       WHERE ${SWEEP_POLICY} AND ${SWEEP_OPEN} AND ${SWEEP_UNCONFIRMED}
         AND (
           (pa.due_at IS NOT NULL AND pa.due_at < now() + make_interval(days => c.before_days)
              AND (pa.reminded_at IS NULL OR pa.reminded_at < now() - make_interval(days => c.every_days)))
           OR (pa.due_at IS NULL AND c.nudge_days > 0
              AND (pa.reminded_at IS NULL OR pa.reminded_at < now() - make_interval(days => c.nudge_days)))
         )
         AND ($5::int[] IS NULL OR d.id = ANY($5::int[]))
       ORDER BY pa.id
       FOR UPDATE OF pa SKIP LOCKED
     )
     UPDATE policy_assignments pa
     SET reminded_at = now(), reminder_count = pa.reminder_count + 1
     FROM due WHERE pa.id = due.id
     RETURNING pa.id AS assignment_id, pa.user_id, due.name, due.email, due.document_id, due.title, due.space_id,
               pa.due_at, due.overdue, pa.reminder_count`,
    [
      defaults.remind_before_days,
      defaults.remind_every_days,
      defaults.nudge_every_days,
      defaults.overdue_grace_days,
      opts.documentIds ?? null,
    ]
  );
}

export interface ClaimedAckEscalation {
  assignment_id: number;
  user_id: number;
  name: string;
  document_id: number;
  title: string;
  space_id: number;
  due_at: string;
  /** The threshold crossed: overdue_grace_days + escalate_after_days as resolved for the policy. */
  days: number;
}

/**
 * Claim every row to escalate, in one statement: open, active, not
 * snoozed, no current confirmation, never escalated, and
 * due_at + overdue_grace_days + escalate_after_days < now(). SET
 * escalated_at = now(). Extending the due date clears escalated_at (the
 * exemptions agent's extendAssignments), so the row re-arms.
 */
export async function claimAckEscalations(
  defaults: AckSweepDefaults,
  opts: { documentIds?: number[] } = {}
): Promise<ClaimedAckEscalation[]> {
  return q<ClaimedAckEscalation>(
    `WITH over AS (
       SELECT pa.id, u.name, d.id AS document_id, d.title, d.space_id, (c.grace_days + c.esc_days) AS days
       FROM policy_assignments pa
       JOIN documents d ON d.id = pa.document_id
       JOIN spaces s ON s.id = d.space_id
       JOIN users u ON u.id = pa.user_id
       LEFT JOIN policy_settings ps ON ps.document_id = d.id
       CROSS JOIN LATERAL (SELECT
           ${CADENCE("escalate_after_days", "$1")} AS esc_days,
           ${GRACE("$2")} AS grace_days) c
       WHERE ${SWEEP_POLICY} AND ${SWEEP_OPEN} AND ${SWEEP_UNCONFIRMED}
         AND pa.escalated_at IS NULL AND pa.due_at IS NOT NULL
         AND pa.due_at + make_interval(days => c.grace_days + c.esc_days) < now()
         AND ($3::int[] IS NULL OR d.id = ANY($3::int[]))
       ORDER BY pa.id
       FOR UPDATE OF pa SKIP LOCKED
     )
     UPDATE policy_assignments pa
     SET escalated_at = now()
     FROM over WHERE pa.id = over.id
     RETURNING pa.id AS assignment_id, pa.user_id, over.name, over.document_id, over.title, over.space_id,
               pa.due_at, over.days`,
    [defaults.escalate_after_days, defaults.overdue_grace_days, opts.documentIds ?? null]
  );
}

/** How a person came to receive an escalation; a person reached two ways keeps the first. */
export type EscalationVia = "owner" | "requested_by" | "approver" | "lead";

export interface EscalationRecipient {
  id: number;
  name: string;
  email: string;
  via: EscalationVia;
}

/** The audience's visibility rule for the account in `userCol` against the space alias `s`: what every escalation recipient must pass. */
const SEES_SPACE = (userCol: string) => `(s.visibility IN ('public', 'internal')
            OR ${HOLDS_GLOBALLY("space.read_all", userCol)}
            OR ${HOLDS_ON_SPACE("space.member", "s.id", userCol)})`;

/**
 * Who hears that people are overdue on a policy, resolved once per policy:
 * the policy's owner (policy_settings.owner_user_id, else the space's
 * policy_defaults.owner_user_id: the same cascade the Settings tab shows)
 * when that account is active and can see the space, else whoever switched
 * the requirement on (requested_by, under the same two tests), else the
 * space's approvers (listApproverIdsForSpace, which tests visibility
 * itself); plus the leads of every group the overdue people belong to, in
 * one join over group_leads and group_members. Every rung is kept to
 * accounts that can see the policy's space (the audience's rule: a public
 * or internal space, space.read_all, or a space.member grant), so a lead of
 * a broad group, or an owner picked before a grant was revoked, gets
 * nothing about a private-space policy. Active accounts only.
 */
export async function escalationRecipients(
  policies: { document_id: number; space_id: number; user_ids: number[] }[]
): Promise<Map<number, EscalationRecipient[]>> {
  const out = new Map<number, EscalationRecipient[]>();
  for (const p of policies) {
    const chosen = new Map<number, EscalationVia>();
    const settings = (
      await q<{ owner: number | null; requester: number | null }>(
        `SELECT (SELECT o.id FROM users o
                  WHERE o.id = COALESCE(ps.owner_user_id, (s.policy_defaults->>'owner_user_id')::int)
                    AND o.status = 'active' AND ${SEES_SPACE("o.id")}) AS owner,
                (SELECT r.id FROM users r
                  WHERE r.id = ps.requested_by AND r.status = 'active' AND ${SEES_SPACE("r.id")}) AS requester
         FROM documents d
         JOIN spaces s ON s.id = d.space_id
         LEFT JOIN policy_settings ps ON ps.document_id = d.id
         WHERE d.id = $1`,
        [p.document_id]
      )
    )[0];
    if (settings?.owner != null) chosen.set(settings.owner, "owner");
    else if (settings?.requester != null) chosen.set(settings.requester, "requested_by");
    else for (const id of await listApproverIdsForSpace(p.space_id, 0)) chosen.set(id, "approver");
    if (p.user_ids.length > 0) {
      const leads = await q<{ id: number }>(
        `SELECT DISTINCT u.id
         FROM group_leads gl
         JOIN group_members gm ON gm.group_id = gl.group_id AND gm.user_id = ANY($1::int[])
         JOIN users u ON u.id = gl.user_id AND u.status = 'active'
         JOIN spaces s ON s.id = $2
         WHERE ${SEES_SPACE("u.id")}`,
        [p.user_ids, p.space_id]
      );
      for (const l of leads) if (!chosen.has(l.id)) chosen.set(l.id, "lead");
    }
    if (chosen.size === 0) {
      out.set(p.document_id, []);
      continue;
    }
    const people = await q<{ id: number; name: string; email: string }>(
      "SELECT id, name, email FROM users WHERE id = ANY($1::int[]) AND status = 'active' ORDER BY name",
      [[...chosen.keys()]]
    );
    out.set(
      p.document_id,
      people.map((u) => ({ id: u.id, name: u.name, email: u.email, via: chosen.get(u.id)! }))
    );
  }
  return out;
}

/**
 * The portal's manual Remind stamps the rows it reaches (reminded_at,
 * reminder_count), so the automatic cadence counts from it and the row
 * subtitle reads "last reminded today": every open row of an active
 * account with no current confirmation who can still read the policy, in
 * its space or through a published handbook (ACK_DOC_VISIBILITY, 1.18.3:
 * the people compliancePendingUsers hands the drain, whose notice links
 * into the handbook; a row the Remind did not reach is not stamped), or the
 * named people among them. Returns how many rows were stamped.
 */
export async function stampAckReminded(docId: number, userIds: number[] | null = null): Promise<number> {
  const rows = await q<{ id: number }>(
    `UPDATE policy_assignments pa
     SET reminded_at = now(), reminder_count = pa.reminder_count + 1
     FROM documents d JOIN spaces s ON s.id = d.space_id, users u
     WHERE d.id = pa.document_id AND u.id = pa.user_id AND pa.document_id = $1
       AND ($2::int[] IS NULL OR pa.user_id = ANY($2::int[]))
       AND pa.removed_at IS NULL AND pa.exempt_at IS NULL AND u.status = 'active'
       AND ${ACK_DOC_VISIBILITY}
       AND ${SWEEP_UNCONFIRMED}
     RETURNING pa.id`,
    [docId, userIds]
  );
  return rows.length;
}

/** What the portal row's reminder subtitle reads (lib/ack-remind reminderSubtitle). */
export interface AckReminderSummary {
  document_id: number;
  /** The newest reminder stamp over the policy's open rows, or the manual Remind's, whichever is later. */
  last_reminded_at: string | null;
  /** The earliest next automatic reminder over the policy's open, unconfirmed rows (the same rule as the claim); null when none is scheduled. */
  next_reminder_at: string | null;
}

/**
 * Per policy, when people were last reminded and when the sweep will next
 * remind someone, with the cadence resolved as the claim resolves it. The
 * next date is "now" for a row the next tick will take; a snooze pushes a
 * row's date to its end.
 */
export async function ackReminderSummary(docIds: number[], defaults: AckSweepDefaults): Promise<Map<number, AckReminderSummary>> {
  const out = new Map<number, AckReminderSummary>();
  if (docIds.length === 0) return out;
  const rows = await q<AckReminderSummary>(
    `SELECT d.id AS document_id,
            GREATEST(d.ack_last_reminded_at, MAX(pa.reminded_at)) AS last_reminded_at,
            MIN(n.next) AS next_reminder_at
     FROM documents d
     JOIN spaces s ON s.id = d.space_id
     LEFT JOIN policy_settings ps ON ps.document_id = d.id
     LEFT JOIN policy_assignments pa ON pa.document_id = d.id AND pa.removed_at IS NULL AND pa.exempt_at IS NULL
     LEFT JOIN users u ON u.id = pa.user_id
     CROSS JOIN LATERAL (SELECT
         ${CADENCE("remind_before_days", "$2")} AS before_days,
         ${CADENCE("remind_every_days", "$3")} AS every_days,
         ${CADENCE("nudge_every_days", "$4")} AS nudge_days) c
     CROSS JOIN LATERAL (SELECT CASE
         WHEN pa.id IS NULL OR u.status <> 'active' OR NOT ${SWEEP_UNCONFIRMED} THEN NULL
         WHEN pa.due_at IS NOT NULL THEN GREATEST(now(), pa.due_at - make_interval(days => c.before_days),
                                                  pa.reminded_at + make_interval(days => c.every_days), pa.snoozed_until)
         WHEN c.nudge_days > 0 THEN GREATEST(now(), pa.reminded_at + make_interval(days => c.nudge_days), pa.snoozed_until)
         ELSE NULL END AS next) n
     WHERE d.id = ANY($1::int[])
     GROUP BY d.id`,
    [docIds, defaults.remind_before_days, defaults.remind_every_days, defaults.nudge_every_days]
  );
  for (const r of rows) out.set(r.document_id, r);
  return out;
}

/** The notice log, newest first, for a person and/or a document (the person record, the roster expand, notices.csv). */
export async function listAckNotices(opts: {
  userId?: number;
  documentId?: number;
  limit?: number;
}): Promise<AckNotice[]> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (opts.userId != null) {
    params.push(opts.userId);
    where.push(`user_id = $${params.length}`);
  }
  if (opts.documentId != null) {
    params.push(opts.documentId);
    where.push(`document_id = $${params.length}`);
  }
  params.push(Math.min(500, Math.max(1, opts.limit ?? 100)));
  return q<AckNotice>(
    `SELECT id, user_id, user_name, user_email, document_id, document_title, kind, channels,
            sent_at, by_user_id, by_name, outbox_id
     FROM ack_notices ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
     ORDER BY sent_at DESC, id DESC LIMIT $${params.length}`,
    params
  );
}

/** The newest notice per document for a set of documents. Unused in 1.10.1: intended for a "Last notified 3 Oct (reminder)" line on the portal's policy row, which no surface renders yet (the row shows `last reminded` from ack_last_reminded_at). */
export async function lastAckNoticeByDocument(
  docIds: number[]
): Promise<Map<number, { sent_at: string; kind: AckNoticeKind }>> {
  const map = new Map<number, { sent_at: string; kind: AckNoticeKind }>();
  if (docIds.length === 0) return map;
  const rows = await q<{ document_id: number; sent_at: string; kind: AckNoticeKind }>(
    `SELECT DISTINCT ON (document_id) document_id, sent_at, kind
     FROM ack_notices WHERE document_id = ANY($1)
     ORDER BY document_id, sent_at DESC, id DESC`,
    [docIds]
  );
  for (const r of rows) map.set(r.document_id, { sent_at: r.sent_at, kind: r.kind });
  return map;
}

/** Stamp notified_at on the reset decisions an 'updated' delivery covered (the rows queued since the group's earliest not_before, less the debounce). */
export async function stampAckDecisionsNotified(docId: number, since: string): Promise<number> {
  const r = await pool().query(
    `UPDATE ack_decisions SET notified_at = now()
     WHERE document_id = $1 AND outcome = 'reset' AND notified_at IS NULL
       AND decided_at >= $2::timestamptz - make_interval(mins => $3::int)`,
    [docId, since, ACK_NOTICE_DELAY_MINUTES]
  );
  return r.rowCount ?? 0;
}

/**
 * Leave confirmations standing after a text change and say so: the 'kept'
 * decision row with the reason, in the caller's transaction. The marker is
 * untouched; confirmations_affected is how many stayed current.
 */
export async function keepAcknowledgements(
  client: Queryable,
  docId: number,
  opts: AckDecisionInput
): Promise<{ decision_id: number | null; confirmations_kept: number; eligible: number }> {
  const counts = await ackCounts(client, docId);
  const doc = await client.query<{ title: string }>("SELECT title FROM documents WHERE id = $1", [docId]);
  if (doc.rowCount === 0) return { decision_id: null, confirmations_kept: counts.current, eligible: counts.eligible };
  const decisionId = await recordAckDecision(
    client,
    decisionColumns(docId, doc.rows[0].title, "kept", opts, counts)
  );
  return { decision_id: decisionId, confirmations_kept: counts.current, eligible: counts.eligible };
}

const DECISION_SELECT = `
  SELECT x.id, x.document_id, x.version_id, ${VERSION_REV("x.version_id")} AS rev,
         x.outcome, x.decided_at, x.source, x.scope,
         x.decided_by, x.decided_by_name, x.submitted_policy, x.submitted_by, x.submitted_by_name,
         x.reason, x.suggested, (x.overrode_suggestion = 1) AS overrode_suggestion,
         x.change_pct::float8 AS change_pct, x.confirmations_affected, x.eligible, x.notified_at
  FROM ack_decisions x`;

/** Every decision for a document, newest first. */
export async function listAckDecisions(docId: number): Promise<AckDecision[]> {
  return q<AckDecision>(
    `${DECISION_SELECT} WHERE x.document_id = $1 ORDER BY x.decided_at DESC, x.id DESC`,
    [docId]
  );
}

/**
 * The newest decision for a document (of one outcome, or one scope, when
 * asked), or null. `scope: "all"` skips the per-person re-asks (D4, scope
 * 'users'): a sentence about the whole audience ("asked 3 Mar by Jordan")
 * must not date itself from a row that asked one person.
 */
export async function lastAckDecision(
  docId: number,
  opts: { outcome?: AckOutcome; scope?: "all" | "users" } = {}
): Promise<AckDecision | null> {
  const params: unknown[] = [docId];
  let where = "x.document_id = $1";
  if (opts.outcome) {
    params.push(opts.outcome);
    where += ` AND x.outcome = $${params.length}`;
  }
  if (opts.scope) {
    params.push(opts.scope);
    where += ` AND x.scope = $${params.length}`;
  }
  const rows = await q<AckDecision>(
    `${DECISION_SELECT} WHERE ${where} ORDER BY x.decided_at DESC, x.id DESC LIMIT 1`,
    params
  );
  return rows[0] ?? null;
}

/** One decision row by id: the audit echo reads the row a save just wrote, never "the newest". */
export async function getAckDecision(id: number): Promise<AckDecision | null> {
  const rows = await q<AckDecision>(`${DECISION_SELECT} WHERE x.id = $1`, [id]);
  return rows[0] ?? null;
}

/**
 * Kept edits since everyone was last asked (decisions since the marker), and
 * how far the live text has drifted from the confirmed version, in % of
 * words: three edits to the same paragraph count once, because every
 * decision row measures the new text against the version at the marker
 * (updateDocument's baseline), never against the previous save, so the
 * newest kept row's change_pct is that drift and no document text has to
 * be read to answer. Only a row written without a measurement (a kept row
 * inserted by hand) falls back to measuring the texts.
 */
export async function keptSinceLastReset(docId: number): Promise<{ count: number; drift_pct: number }> {
  const kept = (await keptSinceMarker([docId])).get(docId);
  return kept ? { count: kept.n, drift_pct: kept.pct } : { count: 0, drift_pct: 0 };
}

/** keptSinceLastReset for many documents at once (the portal); documents with no kept edits are absent. */
async function keptSinceMarker(ids: number[]): Promise<Map<number, { n: number; pct: number }>> {
  const out = new Map<number, { n: number; pct: number }>();
  if (ids.length === 0) return out;
  const rows = await q<{ document_id: number; n: number; change_pct: number | null }>(
    `SELECT DISTINCT ON (x.document_id) x.document_id,
            COUNT(*) OVER (PARTITION BY x.document_id)::int AS n,
            x.change_pct::float8 AS change_pct
     FROM ack_decisions x
     JOIN documents d ON d.id = x.document_id
     WHERE x.document_id = ANY($1) AND x.outcome = 'kept' AND x.decided_at >= d.ack_revision_at
     ORDER BY x.document_id, x.decided_at DESC, x.id DESC`,
    [ids]
  );
  for (const r of rows) out.set(r.document_id, { n: r.n, pct: r.change_pct ?? 0 });
  const unmeasured = rows.filter((r) => r.change_pct == null).map((r) => r.document_id);
  if (unmeasured.length === 0) return out;
  const texts = await q<{ id: number; title: string; content: string; base_title: string | null; base_content: string | null }>(
    `SELECT d.id, d.title, d.content, v.title AS base_title, v.content AS base_content
     FROM documents d LEFT JOIN doc_versions v ON v.id = d.ack_version_id
     WHERE d.id = ANY($1)`,
    [unmeasured]
  );
  for (const t of texts) {
    if (t.base_content == null) continue;
    out.get(t.id)!.pct = changeSummary(t.base_content, t.content, { oldTitle: t.base_title, newTitle: t.title }).pct;
  }
  return out;
}

export interface AckSummary {
  required: boolean;
  eligible: number;
  current: number;
  pending: number;
  /** The confirmation marker: when everyone was last asked. */
  reset_at: string;
  /** The marker's version (what people confirmed). */
  version_id: number | null;
  rev: number | null;
  /** The newest version (the text on screen). */
  latest_version_id: number | null;
  latest_rev: number | null;
  /** The per-document default for text edits (documents.ack_edit_default, A5). */
  edit_default: AckEditDefault;
  /**
   * The workspace's value (E4), so the popover can mark the matching option
   * "(workspace default)". Filled by GET /api/documents/[id]/ack and the
   * document page from lib/compliance-settings, never here: that module is
   * server-only and imports this one.
   */
  workspace_edit_default?: AckEditDefault;
  /** The workspace's "Require a reason for editorial fixes too" (E4); filled by the route beside workspace_edit_default. */
  keep_reason_required?: boolean;
  /**
   * Periodic re-confirmation (G1, 1.12.0): the interval in months (null =
   * off), the stored next date and the effective date as 'YYYY-MM-DD', so
   * the shield popover's status line (recertStatusLine) reads from the
   * summary the document page already has.
   */
  ack_recert_months: number | null;
  ack_next_recert_at: string | null;
  ack_effective_at: string | null;
  last_decision: AckDecision | null;
  /** The confirmed text, when asked for (the editor's what-changed view). */
  baseline?: { version_id: number; rev: number | null; title: string; content: string };
}

/**
 * Everything the editor needs before it decides (A3) and the ledger pages
 * show at the top: counts, the marker, the newest version and the last
 * decision. Counts only; the names of pending people never leave the
 * roster endpoint. Throws when the document does not exist (callers check
 * getDocument first).
 */
export async function ackSummary(docId: number, opts: { baseline?: boolean } = {}): Promise<AckSummary> {
  await ready();
  const doc = (
    await q<{
      ack_required: number;
      ack_revision_at: string;
      ack_edit_default: string;
      ack_recert_months: number | null;
      ack_next_recert_at: string | null;
      ack_effective_at: string | null;
    }>(
      `SELECT ack_required, ack_revision_at, ack_edit_default,
              ack_recert_months, ack_next_recert_at, ack_effective_at::text AS ack_effective_at
       FROM documents WHERE id = $1`,
      [docId]
    )
  )[0];
  if (!doc) throw new Error(`Document ${docId} not found.`);
  const [counts, info, last] = await Promise.all([
    ackCounts(pool(), docId),
    getAckVersionInfo(docId),
    // The whole audience's newest decision: a per-person re-ask (D4) is a
    // ledger row, not the document's last ask.
    lastAckDecision(docId, { scope: "all" }),
  ]);
  const summary: AckSummary = {
    required: doc.ack_required === 1,
    eligible: counts.eligible,
    current: counts.current,
    pending: Math.max(0, counts.eligible - counts.current),
    reset_at: doc.ack_revision_at,
    version_id: info.version_id,
    rev: info.rev,
    latest_version_id: info.latest_version_id,
    latest_rev: info.latest_rev,
    edit_default: editDefaultOf(doc),
    ack_recert_months: doc.ack_recert_months,
    ack_next_recert_at: doc.ack_next_recert_at,
    ack_effective_at: doc.ack_effective_at,
    last_decision: last,
  };
  if (opts.baseline && info.version_id != null) {
    const v = await getVersion(docId, info.version_id);
    if (v) summary.baseline = { version_id: v.id, rev: info.rev, title: v.title, content: v.content };
  }
  return summary;
}

// --- Ask everyone to re-confirm without an edit (A7, 1.10.1) -------------------
//
// The third writer of the marker, beside resetAcknowledgements (a text
// change) and the silent advance: a manager's deliberate re-ask, and later
// the annual sweep (G1, source 'recurrence'). One statement, so two
// managers, two tabs or two instances cannot double-reset.

/** What a re-ask claim answers: the reset it made, or why it made none. */
export type ReconfirmClaim =
  | {
      claimed: true;
      /** 'all' moved the document marker (A7); 'users' restarted the named people's cycle and left the marker where it was (D4). */
      scope: "all" | "users";
      decision_id: number;
      outbox_id: number;
      /** The decision row's confirmations_affected: everyone current before the move ('all'), or the rows re-opened ('users'). */
      confirmations_reset: number;
      eligible: number;
      /** The marker after the move ('all') or as it stands ('users'): the version and its number. */
      version_id: number | null;
      rev: number | null;
      title: string;
      space_id: number;
      /** The marker (ack_revision_at): new for 'all', unchanged for 'users'. */
      marker: string;
      /** When the ask was made: the decision row's decided_at (the marker for 'all', the cycle stamp for 'users'). */
      asked_at: string;
      /** 'users': the people whose cycle restarted, the outbox row's list; [] for 'all'. */
      user_ids: number[];
      /** 'users': the ids named that were not re-opened (exempt, removed, never assigned, or asked again within the hour); [] for 'all'. */
      skipped: number[];
      /** 'users': the subset of `skipped` held back by the one-hour brake (asked again less than an hour ago); [] for 'all'. */
      cooldown: number[];
    }
  | {
      claimed: false;
      /**
       * The stamp that refused the claim (a request, a reminder or a re-ask
       * inside the hour: for a per-person claim, the newest cycle stamp among
       * the people held back); null when the document no longer takes
       * confirmations (unpublished, trashed, requirement off) or is gone.
       */
      last_asked_at: string | null;
      /**
       * A per-person claim (D4) in which nobody named was re-opened: the
       * ids, so the route can say so. Absent on every other refusal.
       */
      skipped?: number[];
      /**
       * A per-person claim in which every open row named was asked again
       * within the hour: those ids (the route answers 429 for them). Absent
       * when nobody named had an open row at all.
       */
      cooldown?: number[];
    };

export interface ReconfirmInput {
  source: "manual" | "recurrence";
  reason: string;
  actor: AckActor;
  /**
   * D4: ask only these people again. Their open rows' cycle restarts
   * (policy_assignments.cycle_started_at) and the document marker stays, so
   * everyone else's currency is untouched. Null or absent = everyone (A7).
   */
  userIds?: number[] | null;
  /** The sending request's origin, stored on the outbox row (1.10.1); '' for the recurrence sweep. */
  origin?: string;
}

/**
 * Ask everyone to re-confirm without an edit (A7): one atomic claim moves
 * the confirmation marker to the newest version and stamps the reminder
 * cooldown, in a single UPDATE whose WHERE carries the one-hour guard on
 * the column its SET changes (ack_last_reminded_at), so a second claim
 * waits on the row lock, re-reads the stamp the first wrote and matches
 * nothing. The 'reset' decision row (the reason, the confirmations counted
 * before the marker moved) and the 'updated' outbox row (immediate: manual
 * and recurrence never wait or coalesce) are written in the same
 * transaction, so a rollback leaves no trace. No version row is written:
 * the text did not change. Prior confirmations stay in the ledger.
 *
 * `client` is the caller's transaction client (the recurrence sweep, the
 * tests); null opens one here. The marker is the wall clock when it moves
 * (clock_timestamp(), the 1.10.0 rule resetAcknowledgements explains) and
 * the decision row carries the same stamp; the guard compares against
 * now(). The count runs before the claim under the statement's own
 * snapshot, as resetAcknowledgements counts: a confirmation that commits
 * between the two goes stale with the rest and is not in the number.
 */
export async function claimReconfirmation(
  client: Queryable | null,
  docId: number,
  opts: ReconfirmInput
): Promise<ReconfirmClaim> {
  if (client) return claimReconfirmationOn(client, docId, opts);
  await ready();
  const own = await pool().connect();
  try {
    await own.query("BEGIN");
    const claim = await claimReconfirmationOn(own, docId, opts);
    await own.query("COMMIT");
    return claim;
  } catch (e) {
    await own.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    own.release();
  }
}

/** One row a marker claim's UPDATE returns: the document after the move. */
interface MovedMarker {
  id: number;
  title: string;
  space_id: number;
  ack_version_id: number | null;
  rev: number | null;
  /** The new marker (ack_revision_at), also the decision row's decided_at. */
  marker: string;
}

/**
 * The tail of a marker claim, shared by claimReconfirmationOn (A7) and
 * claimDueRecertifications (G1): the 'reset' decision row with the counts
 * taken before the move and the marker's stamp as decided_at, then the
 * 'updated' outbox row (immediate for manual and recurrence, see
 * ackNoticeDelayMinutes; neither coalesces, see ackNoticeCoalesces).
 * `reason` is what the ledger keeps; `noticeReason` is what people read on
 * the outbox row, the same sentence unless the caller separates them (the
 * sweep does: "Annual re-confirmation" on the record, the months-since
 * sentence in the notice).
 */
async function recordMarkerClaim(
  client: Queryable,
  row: MovedMarker,
  counts: { eligible: number; current: number },
  opts: { source: "manual" | "recurrence"; reason: string; noticeReason?: string; actor: AckActor; origin?: string }
): Promise<{ decision_id: number; outbox_id: number }> {
  const decisionId = await recordAckDecision(client, {
    ...decisionColumns(
      row.id,
      row.title,
      "reset",
      { versionId: row.ack_version_id, actor: opts.actor, source: opts.source, reason: opts.reason },
      counts
    ),
    decided_at: row.marker,
  });
  const outboxId = await insertAckOutbox(client, {
    document_id: row.id,
    mode: "updated",
    source: opts.source,
    reason: opts.noticeReason ?? opts.reason,
    actor: opts.actor,
    user_ids: null,
    delay_minutes: ackNoticeDelayMinutes(opts.source),
    origin: opts.origin ?? "",
  });
  return { decision_id: decisionId, outbox_id: outboxId };
}

async function claimReconfirmationOn(client: Queryable, docId: number, opts: ReconfirmInput): Promise<ReconfirmClaim> {
  // A named list is the per-person statement (D4): the marker stays.
  if (opts.userIds != null) return claimPersonalReconfirmationOn(client, docId, opts.userIds, opts);
  // Counted before the marker moves: afterwards nothing is current.
  const counts = await ackCounts(client, docId);
  const moved = await client.query<MovedMarker>(
    `UPDATE documents
       SET ack_revision_at = clock_timestamp(),
           ack_version_id = (SELECT MAX(v.id) FROM doc_versions v WHERE v.document_id = documents.id),
           ack_last_reminded_at = clock_timestamp(),
           ${RECERT_NEXT_ON_RESET}
     WHERE id = $1 AND ack_required = 1 AND status = 'published' AND deleted_at IS NULL
       AND (ack_last_reminded_at IS NULL OR ack_last_reminded_at < now() - interval '1 hour')
     RETURNING id, title, space_id, ack_version_id,
               ${VERSION_REV("documents.ack_version_id")} AS rev,
               ack_revision_at::text AS marker`,
    [docId]
  );
  if (moved.rowCount === 0) {
    // Refused: say when readers were last asked, or that the document no
    // longer takes confirmations. A fresh snapshot, so the stamp a parallel
    // claim just committed is the one reported.
    const stamp = await client.query<{ last: string | null }>(
      `SELECT ack_last_reminded_at::text AS last FROM documents
       WHERE id = $1 AND ack_required = 1 AND status = 'published' AND deleted_at IS NULL`,
      [docId]
    );
    return { claimed: false, last_asked_at: stamp.rows[0]?.last ?? null };
  }
  const row = moved.rows[0];
  const { decision_id, outbox_id } = await recordMarkerClaim(client, row, counts, opts);
  return {
    claimed: true,
    scope: "all",
    decision_id,
    outbox_id,
    confirmations_reset: counts.current,
    eligible: counts.eligible,
    version_id: row.ack_version_id,
    rev: row.rev,
    title: row.title,
    space_id: row.space_id,
    marker: row.marker,
    asked_at: row.marker,
    user_ids: [],
    skipped: [],
    cooldown: [],
  };
}

// --- Ask one person to re-confirm (D4, 1.13.0) ---------------------------------
//
// The per-person marker is policy_assignments.cycle_started_at: a person's
// confirmation counts while it is on or after BOTH the document marker and
// their row's cycle stamp (the audience queries' GREATEST). Restarting one
// row's cycle therefore lapses that person alone; the document marker, the
// Remind cooldown and everyone else's currency are untouched, and the prior
// confirmation stays in the ledger. The same statement serves the roster's
// row action and bulk bar through the reconfirm route (user_ids) and the
// assignments endpoints' 'reask' action.

/**
 * The per-person re-ask statement: restart the confirmation cycle of these
 * people's OPEN rows for one policy in one UPDATE (cycle_started_at moves,
 * the reminder and escalation stamps clear so the E2 cadence starts over),
 * and answer the user ids it re-opened. Exempt and removed rows, and people
 * never assigned, are not touched and not returned: the caller reports them
 * as skipped. Never touches acknowledgements.
 *
 * `at` is the one wall-clock stamp every row takes (the caller's, so the
 * ledger row carries the same instant; clock_timestamp() when absent, for
 * the reason resetAcknowledgements gives: a confirmation whose transaction
 * took the document's row lock first commits later than this transaction's
 * start). `dueAt` re-arms due_at on the rows it re-opens: a cycle that
 * starts today gets today's deadline from the cascade, so a person asked
 * again is not overdue and escalated at the next tick on a date they already
 * met; undefined leaves due_at as it is.
 *
 * `cooldown` is the claim's one-hour brake (the same hour the whole-audience
 * claim and the portal's Remind keep): a row whose cycle was restarted by a
 * re-ask or a re-open less than an hour ago (its stamp is later than both
 * the document marker and the row's assignment) is left alone, so a double
 * submit or a repeated call writes one ledger row and sends one notice. A
 * row in its first cycle never counts: its stamp is the marker (the
 * reconcile) or older than its assignment (the migration), so a person who
 * confirmed in three seconds can be asked again at once.
 */
export async function reopenAssignmentsFor(
  client: Queryable | null,
  docId: number,
  userIds: number[],
  opts: { at?: string | null; dueAt?: "cascade" | Date | string | null; cooldown?: boolean } = {}
): Promise<number[]> {
  const ids = uniqueIds(userIds);
  if (ids.length === 0) return [];
  if (!client) await ready();
  const params: unknown[] = [docId, ids, opts.at ?? null];
  let dueSet = "";
  if (opts.dueAt === "cascade") {
    // The one re-arm fragment (E1): the policy's fixed date's last instant
    // in the workspace zone while still ahead, else the stamp plus the days
    // of the cascade; the workspace's number and zone are read once here.
    const defaults = await workspaceAudienceDefaults();
    params.push(defaults.due_days, defaults.timeZone);
    dueSet = `, ${dueRearmSql("pa", { workspace: "$4", timeZone: "$5", from: "t.at" })}`;
  } else if (opts.dueAt !== undefined) {
    params.push(opts.dueAt instanceof Date ? opts.dueAt.toISOString() : opts.dueAt);
    dueSet = ", due_at = $4::timestamptz";
  }
  // The brake's parameter is pushed last, so its number does not depend on
  // what the re-arm pushed; the document is read through pa.document_id so
  // the clause stands whatever the FROM list carries.
  const brake = `$${params.push(opts.cooldown === true)}`;
  const r = await (client ?? pool()).query<{ user_id: number }>(
    `UPDATE policy_assignments pa
        SET cycle_started_at = t.at, reminded_at = NULL, escalated_at = NULL${dueSet}
       FROM documents d,
            (SELECT COALESCE($3::timestamptz, clock_timestamp()) AS at) t
      WHERE pa.document_id = d.id AND d.id = $1 AND pa.user_id = ANY($2::int[])
        AND pa.removed_at IS NULL AND pa.exempt_at IS NULL
        AND NOT (${brake}::boolean
                 AND pa.cycle_started_at >= now() - interval '1 hour'
                 AND pa.cycle_started_at > pa.assigned_at
                 AND pa.cycle_started_at > (SELECT x.ack_revision_at FROM documents x WHERE x.id = pa.document_id))
      RETURNING pa.user_id`,
    params
  );
  return r.rows.map((x) => x.user_id);
}

/**
 * Of the people a per-person claim named but did not re-open, those with an
 * open row: the brake held them (the only other reason the statement leaves
 * an open row alone), newest cycle first. `last_asked_at` is the newest
 * stamp, what the route's "asked again N minutes ago" reads.
 */
async function cooledAssignments(
  client: Queryable,
  docId: number,
  userIds: number[]
): Promise<{ user_ids: number[]; last_asked_at: string | null }> {
  if (userIds.length === 0) return { user_ids: [], last_asked_at: null };
  const r = await client.query<{ user_id: number; at: string }>(
    `SELECT pa.user_id, pa.cycle_started_at::text AS at
       FROM policy_assignments pa
      WHERE pa.document_id = $1 AND pa.user_id = ANY($2::int[]) AND ${PA_OPEN}
      ORDER BY pa.cycle_started_at DESC, pa.user_id`,
    [docId, userIds]
  );
  return { user_ids: r.rows.map((x) => x.user_id), last_asked_at: r.rows[0]?.at ?? null };
}

/**
 * The per-person branch of claimReconfirmation (D4): the document row is
 * read and locked (a confirmation in flight takes the same lock in
 * recordAcknowledgement, so it commits before or after the stamp, never
 * astride it; a whole-audience claim waits its turn), one wall-clock stamp
 * is taken, the named people's open rows are re-opened with a fresh
 * deadline from the cascade, then the 'reset' ledger row (scope 'users',
 * confirmations_affected = the rows re-opened, eligible = the audience,
 * decided_at = the stamp) and the immediate 'updated' outbox row naming
 * only those people are written in the same transaction. No marker move
 * and no Remind stamp: asking one person again blocks nobody else. The one
 * brake is per person (reopenAssignmentsFor's `cooldown`): a person asked
 * again within the hour is not re-opened, so a double submit or a repeated
 * call cannot flood them with notices; they come back in `skipped` and in
 * `cooldown`.
 *
 * Answers {claimed: false, last_asked_at: null} when the document does not
 * take confirmations; the same with `skipped` (the ids) when nobody named
 * has an open row; and {claimed: false, last_asked_at: <the newest cycle
 * stamp>, skipped, cooldown} when nobody was re-opened because every open
 * row named was asked again within the hour (the route answers 429).
 * Nothing is written on any refusal.
 */
async function claimPersonalReconfirmationOn(
  client: Queryable,
  docId: number,
  userIds: number[],
  opts: ReconfirmInput
): Promise<ReconfirmClaim> {
  const ids = uniqueIds(userIds);
  const doc = await client.query<MovedMarker>(
    `SELECT id, title, space_id, ack_version_id,
            ${VERSION_REV("documents.ack_version_id")} AS rev,
            ack_revision_at::text AS marker
       FROM documents
      WHERE id = $1 AND ack_required = 1 AND status = 'published' AND deleted_at IS NULL
      FOR UPDATE`,
    [docId]
  );
  if (doc.rowCount === 0) return { claimed: false, last_asked_at: null };
  if (ids.length === 0) return { claimed: false, last_asked_at: null, skipped: [] };
  const row = doc.rows[0];
  const at = (await client.query<{ at: string }>("SELECT clock_timestamp()::text AS at")).rows[0].at;
  const reopened = await reopenAssignmentsFor(client, docId, ids, { at, dueAt: "cascade", cooldown: true });
  const done = new Set(reopened);
  const skipped = ids.filter((id) => !done.has(id));
  const cooled = await cooledAssignments(client, docId, skipped);
  if (reopened.length === 0) {
    return cooled.user_ids.length > 0
      ? { claimed: false, last_asked_at: cooled.last_asked_at, skipped: ids, cooldown: cooled.user_ids }
      : { claimed: false, last_asked_at: null, skipped: ids };
  }
  // The audience for the ledger row; the rows re-opened are what the ask touched.
  const counts = await ackCounts(client, docId);
  const decisionId = await recordAckDecision(client, {
    ...decisionColumns(
      row.id,
      row.title,
      "reset",
      { versionId: row.ack_version_id, actor: opts.actor, source: opts.source, reason: opts.reason, scope: "users" },
      { eligible: counts.eligible, current: reopened.length }
    ),
    decided_at: at,
  });
  const outboxId = await insertAckOutbox(client, {
    document_id: row.id,
    mode: "updated",
    source: opts.source,
    reason: opts.reason,
    actor: opts.actor,
    user_ids: reopened,
    delay_minutes: ackNoticeDelayMinutes(opts.source),
    origin: opts.origin ?? "",
  });
  return {
    claimed: true,
    scope: "users",
    decision_id: decisionId,
    outbox_id: outboxId,
    confirmations_reset: reopened.length,
    eligible: counts.eligible,
    version_id: row.ack_version_id,
    rev: row.rev,
    title: row.title,
    space_id: row.space_id,
    marker: row.marker,
    asked_at: at,
    user_ids: reopened,
    skipped,
    cooldown: cooled.user_ids,
  };
}

// --- Periodic re-confirmation (G1, 1.12.0) --------------------------------------
//
// The fourth writer of the marker: the hourly sweep. A policy with an
// interval (documents.ack_recert_months) carries a stored next date
// (ack_next_recert_at); when it passes, one atomic claim moves the marker,
// the next date and the reminder stamp for every due policy at once, and
// A7's tail writes the ledger row and the notice. The per-policy settings
// (getAckRecert / setAckRecert) feed the Settings tab and the ack-settings
// route; the pure rules and copy live in lib/ack-recert.

/** One cycle the sweep fired: what the audit row and the caller need. */
export interface RecertCycle {
  document_id: number;
  title: string;
  space_id: number;
  /** The marker after the move: the newest version and its number. */
  version_id: number | null;
  rev: number | null;
  marker: string;
  decision_id: number;
  outbox_id: number;
  /** Confirmations that went stale (the decision row's confirmations_affected). */
  confirmations_reset: number;
  eligible: number;
  recert_months: number;
  /** Open assignment rows whose due date restarted with the cycle (E1). */
  rearmed: number;
}

/** The ledger and outbox actor of a cycle: nobody clicked. */
export const RECERT_ACTOR: AckActor = { id: null, name: "Scheduler" };

/** What makes a policy due (alias d): the sweep's pre-count and its claim read the same predicate. */
const RECERT_DUE = `d.ack_required = 1 AND d.status = 'published' AND d.deleted_at IS NULL AND d.branch_of IS NULL
       AND d.ack_retired_at IS NULL AND d.ack_recert_months IS NOT NULL AND d.ack_next_recert_at <= now()`;

/**
 * Fire every cycle that is due: ONE UPDATE moves the marker to the newest
 * version, the next date to now + interval and the reminder stamp, for every
 * published, required, unretired policy with a cycle whose next date has
 * passed. The statement moves the column its WHERE tests
 * (ack_next_recert_at), so a second instance's UPDATE waits on the row lock,
 * re-evaluates the row the first wrote and matches nothing: each cycle fires
 * once however many instances tick. Per returned row the tail is A7's
 * (recordMarkerClaim): the 'reset' ledger row (source 'recurrence', reason
 * "Annual re-confirmation", by Scheduler, the counts taken before the move)
 * and one immediate 'updated' outbox row whose reason is the sentence people
 * read; the drain never coalesces a recurrence row (ackNoticeCoalesces).
 *
 * The counts: the due set is read first and counted per policy under the
 * current marker (ackCounts, as claimReconfirmationOn counts before its
 * UPDATE); the claim then names those ids and re-tests the whole predicate,
 * so a row another instance moved in between is not returned and its counts
 * are dropped. A policy that comes due between the read and the claim waits
 * for the next tick. A confirmation that commits between the count and the
 * move goes stale with the rest and is not in the number (A7's rule).
 *
 * `client` is the caller's transaction (the tests); null opens one here and
 * commits it, so a failure leaves no moved marker, no row and no notice.
 * `documentIds` limits the sweep (tests sharing a database; the tick passes
 * nothing).
 *
 * The people's clocks (E1): in the same transaction, every open assignment
 * row of a policy whose cycle fired gets a fresh due date from the cascade
 * (dueAtSql: the policy's fixed date while still ahead, else now plus
 * due_days from policy_settings, the space, the workspace defaults the
 * caller loaded once (`defaults`), or the built-in), and its reminder and
 * escalation stamps are cleared so the E2 cadence starts over. Exempt and
 * removed rows are left as they are. `timeZone` is the workspace's
 * (settings.timezone), the zone a fixed date ends in.
 */
export interface RecertSweepOptions {
  documentIds?: number[];
  /** The workspace layer of the cascade (ack_defaults' numbers, null = built-in), loaded once per sweep by the caller. */
  defaults?: PolicyDefaultsLayer | null;
  timeZone?: string;
}

export async function claimDueRecertifications(
  client: Queryable | null,
  opts: RecertSweepOptions = {}
): Promise<RecertCycle[]> {
  if (client) return claimDueRecertificationsOn(client, opts);
  await ready();
  const own = await pool().connect();
  try {
    await own.query("BEGIN");
    const cycles = await claimDueRecertificationsOn(own, opts);
    await own.query("COMMIT");
    return cycles;
  } catch (e) {
    await own.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    own.release();
  }
}

async function claimDueRecertificationsOn(client: Queryable, opts: RecertSweepOptions): Promise<RecertCycle[]> {
  const only = opts.documentIds ?? null;
  const due = await client.query<{ id: number }>(
    `SELECT d.id FROM documents d
     WHERE ${RECERT_DUE} AND ($1::int[] IS NULL OR d.id = ANY($1::int[]))
     ORDER BY d.id`,
    [only]
  );
  if (due.rowCount === 0) return [];
  const ids = due.rows.map((r) => r.id);
  // Counted before the marker moves: afterwards nothing is current.
  const counts = new Map<number, { eligible: number; current: number }>();
  for (const id of ids) counts.set(id, await ackCounts(client, id));
  const moved = await client.query<MovedMarker & { recert_months: number }>(
    `UPDATE documents d
       SET ack_revision_at = clock_timestamp(),
           ack_version_id = (SELECT MAX(v.id) FROM doc_versions v WHERE v.document_id = d.id),
           ack_next_recert_at = clock_timestamp() + make_interval(months => d.ack_recert_months),
           ack_last_reminded_at = clock_timestamp()
     WHERE d.id = ANY($1::int[]) AND ${RECERT_DUE}
     RETURNING d.id, d.title, d.space_id, d.ack_version_id, d.ack_recert_months AS recert_months,
               ${VERSION_REV("d.ack_version_id")} AS rev,
               d.ack_revision_at::text AS marker`,
    [ids]
  );
  // The people's clocks restart with the cycle (E1): a fresh due date from
  // the cascade on every open row of the policies that fired, the reminder
  // and escalation stamps cleared. Same transaction as the marker, so the
  // notice the drain delivers already carries the new dates.
  const rearmed = new Map<number, number>();
  if (moved.rows.length > 0) {
    const r = await client.query<{ document_id: number }>(
      `UPDATE policy_assignments pa
          SET ${dueRearmSql("pa", { from: "clock_timestamp()", workspace: "$2", timeZone: "$3" })},
              reminded_at = NULL,
              escalated_at = NULL
        WHERE pa.document_id = ANY($1::int[])
          AND pa.removed_at IS NULL AND pa.exempt_at IS NULL
        RETURNING pa.document_id`,
      [moved.rows.map((m) => m.id), opts.defaults?.due_days ?? null, opts.timeZone || "UTC"]
    );
    for (const row of r.rows) rearmed.set(row.document_id, (rearmed.get(row.document_id) ?? 0) + 1);
  }
  const cycles: RecertCycle[] = [];
  for (const row of moved.rows) {
    const c = counts.get(row.id) ?? { eligible: 0, current: 0 };
    const tail = await recordMarkerClaim(client, row, c, {
      source: "recurrence",
      reason: RECERT_LEDGER_REASON,
      noticeReason: recertNoticeSentence(row.recert_months, row.title),
      actor: RECERT_ACTOR,
    });
    cycles.push({
      document_id: row.id,
      title: row.title,
      space_id: row.space_id,
      version_id: row.ack_version_id,
      rev: row.rev,
      marker: row.marker,
      decision_id: tail.decision_id,
      outbox_id: tail.outbox_id,
      confirmations_reset: c.current,
      eligible: c.eligible,
      recert_months: row.recert_months,
      rearmed: rearmed.get(row.id) ?? 0,
    });
  }
  return cycles;
}

/**
 * The SET clause a resume carries (G1 + G3): a cycle that fell due while the
 * policy was retired (or otherwise not taking confirmations) would fire at
 * the next tick, asking everyone again the day the policy came back. When
 * there is an interval and the next date has passed, the next date moves to
 * now + interval; anything else is untouched. unretirePolicy writes it in
 * its own UPDATE so nothing can tick between the resume and the move;
 * recertAfterResume runs it alone for any other path that brings a policy
 * back with a stale date.
 */
const RECERT_NEXT_ON_RESUME = `ack_next_recert_at = CASE
           WHEN ack_recert_months IS NOT NULL AND ack_next_recert_at <= now()
           THEN now() + make_interval(months => ack_recert_months)
           ELSE ack_next_recert_at
         END`;

/** Apply RECERT_NEXT_ON_RESUME on its own; answers the next date after the call (null without a cycle, or when the document is gone). */
export async function recertAfterResume(docId: number): Promise<string | null> {
  const r = await q<{ next: string | null }>(
    `UPDATE documents SET ${RECERT_NEXT_ON_RESUME} WHERE id = $1 RETURNING ack_next_recert_at AS next`,
    [docId]
  );
  return r[0]?.next ?? null;
}

/** The re-confirmation settings of one policy, as the Settings tab's card and the ack-settings GET read them. */
export interface AckRecert extends RecertFields {
  /** The marker (ack_revision_at): the first cycle is dated from it, and the Settings tab's warn line compares it with the interval. */
  ack_revision_at: string;
}

export async function getAckRecert(docId: number): Promise<AckRecert | undefined> {
  const r = await q<AckRecert>(
    `SELECT ack_recert_months, ack_next_recert_at, ack_effective_at::text AS ack_effective_at, ack_revision_at
     FROM documents WHERE id = $1`,
    [docId]
  );
  return r[0];
}

/**
 * Apply a validated re-confirmation patch (validateRecertPatch in
 * lib/ack-recert): the interval, the next date and the effective date, any
 * subset. The next date follows the interval: clearing the interval clears
 * it; setting or changing the interval without a next date (or with it
 * cleared) schedules the first cycle from the marker (marker + N months, or
 * now + 14 days when that is already past); an explicit next date is kept
 * as sent; a next date on a policy with no interval is not stored, there
 * being nothing to fire. Returns the row after the change, or undefined
 * when the document is gone.
 */
export async function setAckRecert(docId: number, patch: RecertPatch): Promise<AckRecert | undefined> {
  const cur = await getAckRecert(docId);
  if (!cur) return undefined;
  const months = patch.recert_months === undefined ? cur.ack_recert_months : patch.recert_months;
  let next: string | null;
  if (months === null) {
    next = null;
  } else if (patch.next_recert_at != null) {
    next = patch.next_recert_at;
  } else if (patch.next_recert_at === null || cur.ack_next_recert_at === null || months !== cur.ack_recert_months) {
    next = nextRecertDate(new Date(cur.ack_revision_at), months).toISOString();
  } else {
    next = cur.ack_next_recert_at;
  }
  const effective = patch.effective_at === undefined ? cur.ack_effective_at : patch.effective_at;
  const r = await q<AckRecert>(
    `UPDATE documents SET ack_recert_months = $2, ack_next_recert_at = $3, ack_effective_at = $4::date
     WHERE id = $1
     RETURNING ack_recert_months, ack_next_recert_at, ack_effective_at::text AS ack_effective_at, ack_revision_at`,
    [docId, months, next, effective]
  );
  return r[0];
}

// --- Deadlines (E1, 1.13.0) ---------------------------------------------------------
//
// A person's due date is materialised on their policy_assignments row when
// the row's clock starts (enrolment, a re-confirmation cycle, a re-ask) and
// moved only by a manager (extend, "Also move existing deadlines") or a
// rule change; nothing derives it at read time. The rule is the same in SQL
// (dueAtSql, for the claims and the reconcile) and in JS (dueAtFor in
// lib/ack-due, for a route): the policy's fixed date while it is still
// ahead, else the start plus due_days resolved through the cascade
// policy_settings -> spaces.policy_defaults -> the workspace's ack_defaults
// -> the built-in. The workspace layer is a parameter: every sweep loads it
// once (lib/compliance workspaceDueDefaults) and passes it in.

/**
 * The due-date expression for one assignment row. Requires the aliases
 * `ps` (policy_settings, LEFT JOINed on the document) and `s` (spaces, the
 * document's space) in scope. `from` is the SQL for the clock's start
 * (now(), clock_timestamp(), pa.cycle_started_at); `workspace` the
 * placeholder holding the workspace's number for `key` (int or null);
 * `timeZone` the placeholder holding the workspace's IANA zone, in which
 * the fixed date's day ends. `key` is 'due_days' (default) or
 * 'new_joiner_days' (which policy_settings does not carry: the cascade
 * starts at the space).
 */
export function dueAtSql(opts: { from: string; workspace: string; timeZone: string; key?: "due_days" | "new_joiner_days" }): string {
  const key = opts.key ?? "due_days";
  const policy = key === "due_days" ? "ps.due_days, " : "";
  const dayEnd = `((ps.due_at + 1)::timestamp AT TIME ZONE ${opts.timeZone}::text)`;
  return `CASE
      WHEN ps.due_at IS NOT NULL AND ${dayEnd} > ${opts.from} THEN ${dayEnd} - interval '1 millisecond'
      ELSE ${opts.from} + make_interval(days => COALESCE(${policy}(s.policy_defaults->>'${key}')::int, ${opts.workspace}::int, ${BUILT_IN[key]}))
    END`;
}

/**
 * THE fragment every writer that restarts a row's clock uses: the
 * re-confirmation claim here, the exempt agent's un-exempt and
 * expireExemptions, the reask agent's re-open, a reconcile's re-open.
 * `due_at = (the cascade from \`from\`)`, as a correlated subquery on the
 * row's own document, so it drops into any `UPDATE policy_assignments <row>
 * SET …` or `INSERT … ON CONFLICT DO UPDATE SET …` without joins. `row` is
 * the alias of the policy_assignments row being written ('pa'; in an ON
 * CONFLICT clause the table name, 'policy_assignments').
 *
 * Parameters the caller binds: `workspace` is the placeholder holding the
 * workspace's due_days, an integer or null (`(await
 * workspaceDueDefaults()).due_days ?? null` in lib/compliance, loaded once
 * per sweep or request); `timeZone` the placeholder holding the workspace's
 * IANA zone (`(await getAppSettings()).timezone`, or 'UTC'), in which a
 * fixed date's day ends; `from` the SQL for the clock's start (now() by
 * default; clock_timestamp() where the caller stamps the rest of the row
 * with it). The rule is dueAtFor's (lib/ack-due): the policy's fixed date
 * while still ahead, else `from` plus due_days resolved policy ->
 * space -> workspace -> built-in 14.
 */
export function dueRearmSql(row: string, opts: { workspace: string; timeZone: string; from?: string }): string {
  return `due_at = (SELECT ${dueAtSql({ from: opts.from ?? "now()", workspace: opts.workspace, timeZone: opts.timeZone })}
      FROM documents d
      LEFT JOIN policy_settings ps ON ps.document_id = d.id
      LEFT JOIN spaces s ON s.id = d.space_id
     WHERE d.id = ${row}.document_id)`;
}

/**
 * A pause does not stop the clock: the audience predicate admits an
 * unpublished policy, so rows opened while it is paused are dated from
 * then, and the rows it already had keep running while the sweeps skip the
 * policy (SWEEP_POLICY wants it published). So when a policy resumes (a
 * republish from updateDocument, an un-retire) every open row whose
 * deadline ran out meanwhile is re-armed from the cascade as of now
 * (dueRearmSql) with its reminder and escalation stamps cleared, so nobody
 * is overdue and escalated at the first tick for a date that passed while
 * nothing was asked. `since` bounds it to the deadlines that passed on or
 * after that instant: un-retire passes the retirement; a republish has no
 * pause stamp and re-arms every deadline that has passed. Rows still ahead,
 * rows without a date, exempt rows and closed rows are untouched. Answers
 * how many rows it re-armed.
 */
export async function rearmAfterResume(
  client: Queryable | null,
  docId: number,
  opts: { since?: string | null } = {}
): Promise<number> {
  if (!client) await ready();
  const defaults = await workspaceAudienceDefaults();
  const r = await (client ?? pool()).query(
    `UPDATE policy_assignments pa
        SET ${dueRearmSql("pa", { workspace: "$2", timeZone: "$3" })},
            reminded_at = NULL, escalated_at = NULL
      WHERE pa.document_id = $1 AND pa.removed_at IS NULL AND pa.exempt_at IS NULL
        AND pa.due_at IS NOT NULL AND pa.due_at < now()
        AND ($4::timestamptz IS NULL OR pa.due_at >= $4::timestamptz)
      RETURNING pa.id`,
    [docId, defaults.due_days, defaults.timeZone, opts.since ?? null]
  );
  return r.rowCount ?? 0;
}

/** The layers of one policy's cascade as stored, for resolvePolicyDefaults (lib/compliance). */
export interface PolicyDefaultLayers {
  /** policy_settings' own numbers and owner (empty when the policy has no row yet). */
  policy: PolicyDefaultsLayer;
  /** The policy's deadline rule: due_days or a fixed 'YYYY-MM-DD', both null = inherit. */
  rule: DueRule;
  space: { id: number; name: string; defaults: PolicyDefaultsLayer };
}

export async function policyDefaultLayers(docId: number): Promise<PolicyDefaultLayers | undefined> {
  const r = await q<{
    space_id: number;
    space_name: string;
    policy_defaults: unknown;
    due_days: number | null;
    due_at: string | null;
    remind_before_days: number | null;
    remind_every_days: number | null;
    escalate_after_days: number | null;
    nudge_every_days: number | null;
    owner_user_id: number | null;
  }>(
    `SELECT s.id AS space_id, s.name AS space_name, s.policy_defaults,
            ps.due_days, ps.due_at::text AS due_at, ps.remind_before_days, ps.remind_every_days,
            ps.escalate_after_days, ps.nudge_every_days, ps.owner_user_id
       FROM documents d
       JOIN spaces s ON s.id = d.space_id
       LEFT JOIN policy_settings ps ON ps.document_id = d.id
      WHERE d.id = $1`,
    [docId]
  );
  const row = r[0];
  if (!row) return undefined;
  return {
    policy: sanitizeLayer({
      due_days: row.due_days,
      remind_before_days: row.remind_before_days,
      remind_every_days: row.remind_every_days,
      escalate_after_days: row.escalate_after_days,
      nudge_every_days: row.nudge_every_days,
      owner_user_id: row.owner_user_id,
    }),
    rule: { due_days: row.due_days, due_at: row.due_at },
    space: { id: row.space_id, name: row.space_name, defaults: sanitizeLayer(row.policy_defaults) },
  };
}

/**
 * The due dates of the open rows of a policy, by user id (null = no due
 * date), for the notices: the drain fills the email's due tags from each
 * recipient's own row. `userIds` null = every open row.
 */
export async function assignmentDueDates(docId: number, userIds: number[] | null): Promise<Map<number, string | null>> {
  const rows = await q<{ user_id: number; due_at: string | null }>(
    `SELECT user_id, due_at FROM policy_assignments
      WHERE document_id = $1 AND removed_at IS NULL AND exempt_at IS NULL
        AND ($2::int[] IS NULL OR user_id = ANY($2::int[]))`,
    [docId, userIds]
  );
  return new Map(rows.map((r) => [r.user_id, r.due_at]));
}

/**
 * "Also move existing deadlines" (E1): recompute the due date of every open
 * row of a policy from the rule as it now stands: the fixed date (its last
 * instant in the workspace zone) while it is still ahead, else the later of
 * each row's cycle start and its assignment plus the days (the rule's own,
 * or `dueDays`, the number the cascade resolves when the rule inherits).
 * The anchor is GREATEST(cycle_started_at, assigned_at) so both shapes date
 * forward: a row the 1.13.0 upgrade wrote carries the old document marker
 * as its cycle (months old) and the upgrade as its assignment; a re-asked
 * or returned row carries a cycle later than its assignment. The old and
 * new dates go onto the row's due_history ({kind: 'moved', from, to, by_id,
 * by_name, at, reason}: DueHistoryEntry, the shape extendAssignments writes
 * too; the last DUE_HISTORY_MAX kept), an escalation stamp is cleared when
 * the new date is ahead so the escalation can fire again, and a row whose
 * date would not change is left alone (no history entry). Exempt and
 * removed rows are not touched. Returns the rows moved; the caller
 * (movePolicyDeadlines in lib/compliance) writes the audit row, and the
 * toast's Undo is the exempt agent's undoExtension over these ids.
 */
export async function moveDeadlines(
  docId: number,
  rule: DueRule,
  opts: { dueDays: number; timeZone?: string; actor: AckActor; reason?: string }
): Promise<{ moved: number; ids: number[] }> {
  const fixed = endOfDayIn(rule.due_at, opts.timeZone || "UTC");
  const fixedAhead = fixed && fixed.getTime() > Date.now() ? fixed.toISOString() : null;
  const days = rule.due_days ?? opts.dueDays;
  const reason = opts.reason ?? (fixedAhead ? "Deadline set to a fixed date" : `Deadline rule changed to ${days} days after assignment`);
  const rows = await q<{ id: number }>(
    `WITH target AS (
       SELECT pa.id, pa.due_at AS from_due,
              CASE WHEN $2::timestamptz IS NOT NULL THEN $2::timestamptz
                   ELSE GREATEST(pa.cycle_started_at, pa.assigned_at) + make_interval(days => $3::int) END AS to_due
         FROM policy_assignments pa
        WHERE pa.document_id = $1 AND pa.removed_at IS NULL AND pa.exempt_at IS NULL
     )
     UPDATE policy_assignments pa
        SET due_at = t.to_due,
            escalated_at = CASE WHEN t.to_due > now() THEN NULL ELSE pa.escalated_at END,
            due_history = (
              SELECT COALESCE(jsonb_agg(h.e ORDER BY h.i), '[]'::jsonb)
                FROM (SELECT e, i FROM jsonb_array_elements(pa.due_history) WITH ORDINALITY AS x(e, i)
                       ORDER BY i DESC LIMIT $6::int - 1) AS h
            ) || jsonb_build_array(jsonb_build_object(
                   'kind', 'moved', 'from', t.from_due, 'to', t.to_due,
                   'by_id', $4::int, 'by_name', $7::text, 'at', now(), 'reason', $5::text))
       FROM target t
      WHERE pa.id = t.id AND pa.due_at IS DISTINCT FROM t.to_due
      RETURNING pa.id`,
    [docId, fixedAhead, days, opts.actor.id ?? null, reason, DUE_HISTORY_MAX, opts.actor.name.slice(0, 200)]
  );
  return { moved: rows.length, ids: rows.map((r) => r.id) };
}

// --- Training decks (enterprise "training") ---------------------------------------

export interface TrainingDeck {
  id: number;
  document_id: number;
  active: number;
  due_days: number | null;
  assign_new_members: number;
  created_by: number | null;
  created_at: string;
  archived_at: string | null;
  pass_pct: number;
  recert_months: number | null;
  tag: string;
  require_signature: number;
  title: string;
  space_name: string;
  space_icon: string;
  doc_status: string;
  assigned: number;
  completed: number;
  waived: number;
  overdue: number;
  /** Slide where the most in-progress trainees stopped (null = none started). */
  stall_slide: number | null;
}

export async function createTrainingDeck(
  documentId: number,
  opts: { due_days: number | null; assign_new_members: boolean },
  createdBy: number
): Promise<{ id: number } | null> {
  const r = await q<{ id: number }>(
    `INSERT INTO training_decks (document_id, due_days, assign_new_members, created_by)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (document_id) DO NOTHING
     RETURNING id`,
    [documentId, opts.due_days, opts.assign_new_members ? 1 : 0, createdBy]
  );
  return r[0] ?? null;
}

export async function updateTrainingDeck(
  id: number,
  patch: {
    active?: boolean;
    due_days?: number | null;
    assign_new_members?: boolean;
    archived?: boolean;
    pass_pct?: number;
    recert_months?: number | null;
    tag?: string;
    require_signature?: boolean;
  }
): Promise<void> {
  const sets: string[] = [];
  const vals: unknown[] = [id];
  if (patch.active !== undefined) sets.push(`active = ${patch.active ? 1 : 0}`);
  if (patch.archived !== undefined)
    sets.push(`archived_at = ${patch.archived ? "now()" : "NULL"}`);
  if (patch.due_days !== undefined) {
    vals.push(patch.due_days);
    sets.push(`due_days = $${vals.length}`);
  }
  if (patch.assign_new_members !== undefined)
    sets.push(`assign_new_members = ${patch.assign_new_members ? 1 : 0}`);
  if (patch.pass_pct !== undefined) {
    vals.push(Math.min(100, Math.max(1, Math.floor(patch.pass_pct))));
    sets.push(`pass_pct = $${vals.length}`);
  }
  if (patch.recert_months !== undefined) {
    vals.push(patch.recert_months);
    sets.push(`recert_months = $${vals.length}`);
  }
  if (patch.tag !== undefined) {
    vals.push(patch.tag.slice(0, 60));
    sets.push(`tag = $${vals.length}`);
  }
  if (patch.require_signature !== undefined)
    sets.push(`require_signature = ${patch.require_signature ? 1 : 0}`);
  if (!sets.length) return;
  await q(`UPDATE training_decks SET ${sets.join(", ")} WHERE id = $1`, vals);
}

export async function listTrainingDecks(archived = false): Promise<TrainingDeck[]> {
  return q(
    `SELECT t.*, d.title, d.status AS doc_status, s.name AS space_name, s.icon AS space_icon,
            (SELECT COUNT(*)::int FROM training_assignments a JOIN users u ON u.id = a.user_id
             WHERE a.deck_id = t.id AND u.status = 'active') AS assigned,
            (SELECT COUNT(*)::int FROM training_assignments a JOIN users u ON u.id = a.user_id
             WHERE a.deck_id = t.id AND u.status = 'active'
               AND a.completed_at IS NOT NULL AND a.source <> 'waived') AS completed,
            (SELECT COUNT(*)::int FROM training_assignments a JOIN users u ON u.id = a.user_id
             WHERE a.deck_id = t.id AND u.status = 'active'
               AND a.completed_at IS NOT NULL AND a.source = 'waived') AS waived,
            (SELECT COUNT(*)::int FROM training_assignments a JOIN users u ON u.id = a.user_id
             WHERE a.deck_id = t.id AND u.status = 'active'
               AND a.completed_at IS NULL AND a.due_at < now()) AS overdue,
            (SELECT a.last_slide FROM training_assignments a
             WHERE a.deck_id = t.id AND a.completed_at IS NULL AND a.last_slide > 0
             GROUP BY a.last_slide ORDER BY COUNT(*) DESC, a.last_slide LIMIT 1) AS stall_slide
     FROM training_decks t
     JOIN documents d ON d.id = t.document_id
     JOIN spaces s ON s.id = d.space_id
     WHERE d.deleted_at IS NULL AND t.archived_at IS ${archived ? "NOT NULL" : "NULL"}
     ORDER BY t.created_at DESC`
  );
}

/**
 * Hard-delete a deck. Completed assignments are archived to the history
 * table first (with name/title snapshots), so the evidence outlives the
 * deck; open assignments and program links cascade away.
 */
export async function deleteTrainingDeck(id: number): Promise<void> {
  await q(
    `INSERT INTO training_completion_history
       (deck_id, user_id, assigned_at, completed_at, confirmed_version, quiz_score, quiz_total,
        source, user_name, user_email, deck_title, signed_name, content_sha256, quiz_answers)
     SELECT a.deck_id, a.user_id, a.assigned_at, a.completed_at, a.confirmed_version,
            a.quiz_score, a.quiz_total, a.source, u.name, u.email, d.title,
            a.signed_name, a.content_sha256, a.quiz_answers
     FROM training_assignments a
     JOIN users u ON u.id = a.user_id
     JOIN training_decks t ON t.id = a.deck_id
     JOIN documents d ON d.id = t.document_id
     WHERE a.deck_id = $1 AND a.completed_at IS NOT NULL`,
    [id]
  );
  await q(`DELETE FROM training_decks WHERE id = $1`, [id]);
}

export async function countArchivedTrainingDecks(): Promise<number> {
  const r = await q<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM training_decks WHERE archived_at IS NOT NULL`
  );
  return r[0]?.n ?? 0;
}

export async function getTrainingDeck(id: number): Promise<TrainingDeck | undefined> {
  if (!rowId(id)) return undefined;
  return (
    await q<TrainingDeck>(
      `SELECT t.*, d.title, d.status AS doc_status, s.name AS space_name, s.icon AS space_icon,
              0 AS assigned, 0 AS completed, 0 AS waived, 0 AS overdue,
              NULL::int AS stall_slide
       FROM training_decks t
       JOIN documents d ON d.id = t.document_id
       JOIN spaces s ON s.id = d.space_id
       WHERE t.id = $1 AND d.deleted_at IS NULL`,
      [id]
    )
  )[0];
}

/** Published docs eligible to become decks (not already one). */
export async function trainingCandidateDocs(
  /** The spaces the manager can read: a deck is made only from a document they can see (tokens review F1). */
  scope: SpaceScope
): Promise<{ id: number; title: string; space_name: string }[]> {
  return q(
    `SELECT d.id, d.title, s.name AS space_name
     FROM documents d JOIN spaces s ON s.id = d.space_id
     WHERE d.status = 'published' AND d.deleted_at IS NULL AND d.branch_of IS NULL
       AND NOT EXISTS (SELECT 1 FROM training_decks t WHERE t.document_id = d.id)${Array.isArray(scope) ? " AND d.space_id = ANY($1)" : ""}
     ORDER BY d.updated_at DESC`,
    Array.isArray(scope) ? [scope] : []
  );
}

/** Assign a deck to users; returns the ids actually newly assigned. */
export async function assignTraining(
  deckId: number,
  userIds: number[],
  assignedBy: string,
  source: string,
  dueAt: string | null,
  /** 1.29.10: a few words for the people it goes to (lib/training-assign cleans and limits them). */
  note = ""
): Promise<number[]> {
  if (!userIds.length) return [];
  const r = await q<{ user_id: number }>(
    `INSERT INTO training_assignments (deck_id, user_id, assigned_by, source, due_at, note)
     SELECT $1, u.id, $2, $3, $4, $6 FROM users u
     WHERE u.id = ANY($5) AND u.status = 'active'
     ON CONFLICT (deck_id, user_id) DO NOTHING
     RETURNING user_id`,
    [deckId, assignedBy.slice(0, 200), source, dueAt, userIds, note]
  );
  return r.map((x) => x.user_id);
}

/**
 * Waive a deck for users: mark it complete without them taking it — for
 * organizations rolling CompassDocs out to staff who already did the
 * training elsewhere. Waived rows keep source='waived' and no confirmed
 * version, so reporting stays honest about what was actually completed.
 * Returns the user ids newly waived (already-completed rows are untouched).
 */
export async function waiveTraining(
  deckId: number,
  userIds: number[],
  waivedBy: string
): Promise<number[]> {
  if (!userIds.length) return [];
  const r = await q<{ user_id: number }>(
    `INSERT INTO training_assignments (deck_id, user_id, assigned_by, source, completed_at)
     SELECT $1, u.id, $2, 'waived', now() FROM users u
     WHERE u.id = ANY($3) AND u.status = 'active'
     ON CONFLICT (deck_id, user_id) DO UPDATE SET completed_at = now(), source = 'waived'
     WHERE training_assignments.completed_at IS NULL
     RETURNING user_id`,
    [deckId, waivedBy.slice(0, 200), userIds]
  );
  return r.map((x) => x.user_id);
}

export interface MyTraining {
  assignment_id: number;
  deck_id: number;
  document_id: number;
  title: string;
  space_name: string;
  space_icon: string;
  content: string;
  assigned_at: string;
  due_at: string | null;
  last_slide: number;
  completed_at: string | null;
  quiz_score: number | null;
  quiz_total: number | null;
  pass_pct: number;
  source: string;
  require_signature: number;
  /** Who assigned it, by name; "auto" for a new member's own. */
  assigned_by: string;
  /** What they wrote with it; '' without. */
  note: string;
}

export async function listMyTraining(userId: number): Promise<MyTraining[]> {
  return q(
    `SELECT a.id AS assignment_id, t.id AS deck_id, d.id AS document_id, d.title,
            s.name AS space_name, s.icon AS space_icon, d.content,
            a.assigned_at, a.due_at, a.last_slide, a.completed_at,
            a.quiz_score, a.quiz_total, t.pass_pct, a.source, t.require_signature, a.assigned_by, a.note
     FROM training_assignments a
     JOIN training_decks t ON t.id = a.deck_id
     JOIN documents d ON d.id = t.document_id
     JOIN spaces s ON s.id = d.space_id
     WHERE a.user_id = $1 AND t.active = 1 AND t.archived_at IS NULL
       AND d.status = 'published' AND d.deleted_at IS NULL
     ORDER BY (a.completed_at IS NULL) DESC, a.due_at NULLS LAST, a.assigned_at DESC
     LIMIT 100`,
    [userId]
  );
}

export async function getMyTrainingAssignment(
  assignmentId: number,
  userId: number
): Promise<MyTraining | undefined> {
  if (!rowId(assignmentId)) return undefined;
  return (
    await q<MyTraining>(
      `SELECT a.id AS assignment_id, t.id AS deck_id, d.id AS document_id, d.title,
              s.name AS space_name, s.icon AS space_icon, d.content,
              a.assigned_at, a.due_at, a.last_slide, a.completed_at,
            a.quiz_score, a.quiz_total, t.pass_pct, a.source, t.require_signature, a.assigned_by, a.note
       FROM training_assignments a
       JOIN training_decks t ON t.id = a.deck_id
       JOIN documents d ON d.id = t.document_id
       JOIN spaces s ON s.id = d.space_id
       WHERE a.id = $1 AND a.user_id = $2 AND t.active = 1 AND t.archived_at IS NULL
         AND d.status = 'published' AND d.deleted_at IS NULL`,
      [assignmentId, userId]
    )
  )[0];
}

export async function setTrainingProgress(
  assignmentId: number,
  userId: number,
  slide: number
): Promise<void> {
  await q(
    `UPDATE training_assignments SET last_slide = GREATEST(last_slide, $3), progress_at = now()
     WHERE id = $1 AND user_id = $2 AND completed_at IS NULL`,
    [assignmentId, userId, Math.max(0, Math.floor(slide))]
  );
}

/**
 * Confirm completion once; records the doc version being confirmed, a
 * SHA-256 of the exact content confirmed, and (when the deck demands an
 * e-signature) the name the trainee typed.
 */
export async function completeTraining(
  assignmentId: number,
  userId: number,
  evidence: { contentSha256: string; signedName: string | null }
): Promise<{ deck_id: number; confirmed_version: number | null } | undefined> {
  return (
    await q<{ deck_id: number; confirmed_version: number | null }>(
      `UPDATE training_assignments a
       SET completed_at = now(),
           content_sha256 = $3,
           signed_name = $4,
           confirmed_version = (
             SELECT MAX(v.id) FROM doc_versions v
             JOIN training_decks t ON t.id = a.deck_id
             WHERE v.document_id = t.document_id
           )
       WHERE a.id = $1 AND a.user_id = $2 AND a.completed_at IS NULL
       RETURNING a.deck_id, a.confirmed_version`,
      [assignmentId, userId, evidence.contentSha256, evidence.signedName]
    )
  )[0];
}

export interface TrainingStatusRow {
  assignment_id: number;
  user_id: number;
  name: string;
  username: string;
  email: string;
  assigned_at: string;
  due_at: string | null;
  last_slide: number;
  completed_at: string | null;
  confirmed_version: number | null;
  source: string;
  quiz_score: number | null;
  quiz_total: number | null;
  prior_completions: number;
  signed_name: string | null;
  content_sha256: string | null;
}

export async function trainingDeckStatus(deckId: number): Promise<TrainingStatusRow[]> {
  return q(
    `SELECT a.id AS assignment_id, a.user_id, u.name, u.username, u.email, a.assigned_at, a.due_at,
            a.last_slide, a.completed_at, a.confirmed_version, a.source,
            a.quiz_score, a.quiz_total, a.signed_name, a.content_sha256,
            (SELECT COUNT(*)::int FROM training_completion_history h
             WHERE h.deck_id = a.deck_id AND h.user_id = a.user_id) AS prior_completions
     FROM training_assignments a JOIN users u ON u.id = a.user_id
     WHERE a.deck_id = $1 AND u.status = 'active'
     ORDER BY (a.completed_at IS NULL) DESC, a.due_at NULLS LAST, u.name`,
    [deckId]
  );
}

/** The user's count of open assignments (sidebar badge). */
export async function countMyOpenTraining(userId: number): Promise<number> {
  const r = await q<{ n: number }>(
    `SELECT COUNT(*)::int AS n
     FROM training_assignments a
     JOIN training_decks t ON t.id = a.deck_id
     JOIN documents d ON d.id = t.document_id
     WHERE a.user_id = $1 AND a.completed_at IS NULL AND t.active = 1
       AND t.archived_at IS NULL AND d.status = 'published' AND d.deleted_at IS NULL`,
    [userId]
  );
  return r[0]?.n ?? 0;
}

/**
 * Atomically claim due/overdue incomplete assignments for a reminder pass
 * (once per 3 days per assignment; due within 3 days or already overdue).
 */
export async function claimTrainingReminders(): Promise<
  {
    assignment_id: number;
    user_id: number;
    name: string;
    email: string;
    notify_prefs: Record<string, Record<string, boolean>> | null;
    title: string;
    due_at: string;
  }[]
> {
  return q(
    `UPDATE training_assignments a
     SET reminded_at = now()
     FROM training_decks t, documents d, users u
     WHERE t.id = a.deck_id AND d.id = t.document_id AND u.id = a.user_id
       AND a.completed_at IS NULL AND t.active = 1 AND t.archived_at IS NULL
       AND u.status = 'active'
       AND d.status = 'published' AND d.deleted_at IS NULL
       AND a.due_at IS NOT NULL AND a.due_at < now() + interval '3 days'
       AND (a.reminded_at IS NULL OR a.reminded_at < now() - interval '3 days')
     RETURNING a.id AS assignment_id, a.user_id, u.name, u.email, u.notify_prefs,
               d.title, a.due_at`
  );
}

/**
 * Store a quiz result, before completion only. The latest attempt wins,
 * except that a standing pass (at the deck's pass mark, on a quiz of the
 * same length) is only replaced by a result at least as good. The
 * per-question outcome array feeds the deck's question analytics. Returns
 * the standing pass when it was kept instead of this result. A new cycle
 * (reopenAssignments) clears the score, so nothing is carried into it.
 */
export async function setTrainingQuizScore(
  assignmentId: number,
  userId: number,
  score: number,
  total: number,
  results: boolean[]
): Promise<{ kept: { score: number; total: number } | null }> {
  const passStands = `a.quiz_total = $4 AND a.quiz_score > $3
       AND a.quiz_score::numeric / NULLIF(a.quiz_total, 0) >= t.pass_pct / 100.0`;
  const stored = await q(
    `UPDATE training_assignments a SET quiz_score = $3, quiz_total = $4, quiz_answers = $5
     FROM training_decks t
     WHERE t.id = a.deck_id AND a.id = $1 AND a.user_id = $2 AND a.completed_at IS NULL
       AND (${passStands}) IS NOT TRUE
     RETURNING a.id`,
    [assignmentId, userId, score, total, JSON.stringify(results)]
  );
  if (stored.length > 0) return { kept: null };
  const standing = await q<{ score: number; total: number }>(
    `SELECT a.quiz_score AS score, a.quiz_total AS total
     FROM training_assignments a JOIN training_decks t ON t.id = a.deck_id
     WHERE a.id = $1 AND a.user_id = $2 AND a.completed_at IS NULL AND ${passStands}`,
    [assignmentId, userId, score, total]
  );
  return { kept: standing[0] ?? null };
}

/**
 * The answers someone ticked and hasn't handed in (1.29.10), while the quiz
 * still asks what it asked then and the assignment is still in the cycle they
 * were ticked in; null otherwise. The assignee's own page and route are the
 * only readers.
 */
export async function getQuizDraft(assignmentId: number, userId: number, quizSha: string): Promise<number[][] | null> {
  const r = await q<{ answers: number[][] }>(
    `SELECT qd.answers FROM training_quiz_drafts qd
     JOIN training_assignments a ON a.id = qd.assignment_id
     WHERE a.id = $1 AND a.user_id = $2 AND a.completed_at IS NULL
       AND qd.quiz_sha = $3 AND qd.updated_at >= a.assigned_at`,
    [assignmentId, userId, quizSha]
  );
  return r[0]?.answers ?? null;
}

/** Keep them; nothing ticked removes them. Never touches the assignment's score or completion. False when it isn't open. */
export async function saveQuizDraft(assignmentId: number, userId: number, quizSha: string, answers: number[][]): Promise<boolean> {
  if (!answers.some((a) => a.length)) {
    await q(
      `DELETE FROM training_quiz_drafts qd USING training_assignments a
       WHERE a.id = qd.assignment_id AND a.id = $1 AND a.user_id = $2`,
      [assignmentId, userId]
    );
    return true;
  }
  const r = await q<{ assignment_id: number }>(
    `INSERT INTO training_quiz_drafts (assignment_id, answers, quiz_sha, updated_at)
     SELECT a.id, $4::jsonb, $3, now() FROM training_assignments a
     WHERE a.id = $1 AND a.user_id = $2 AND a.completed_at IS NULL
     ON CONFLICT (assignment_id) DO UPDATE SET answers = EXCLUDED.answers, quiz_sha = EXCLUDED.quiz_sha, updated_at = now()
     RETURNING assignment_id`,
    [assignmentId, userId, quizSha, JSON.stringify(answers)]
  );
  return r.length > 0;
}

export async function dropQuizDraft(assignmentId: number): Promise<void> {
  await q(`DELETE FROM training_quiz_drafts WHERE assignment_id = $1`, [assignmentId]);
}

/** Per-question outcome arrays for a deck — live attempts plus prior cycles. */
export async function trainingQuizResultRows(deckId: number): Promise<boolean[][]> {
  const rows = await q<{ quiz_answers: unknown }>(
    `SELECT quiz_answers FROM training_assignments
     WHERE deck_id = $1 AND quiz_answers IS NOT NULL
     UNION ALL
     SELECT quiz_answers FROM training_completion_history
     WHERE deck_id = $1 AND quiz_answers IS NOT NULL`,
    [deckId]
  );
  return rows
    .map((r) => r.quiz_answers)
    .filter((a): a is boolean[] => Array.isArray(a) && a.every((x) => typeof x === "boolean"));
}

/**
 * Reopen completed assignments: archive each completion to history, then
 * reset the assignment for a new cycle. Used by the recert sweep (interval
 * elapsed) and the manager's "reopen completed" action (doc changed).
 */
async function reopenAssignments(where: string, params: unknown[]): Promise<
  { assignment_id: number; user_id: number; title: string; due_at: string | null }[]
> {
  return q(
    `WITH due AS (
       SELECT a.id FROM training_assignments a
       JOIN training_decks t ON t.id = a.deck_id
       JOIN documents d ON d.id = t.document_id
       WHERE a.completed_at IS NOT NULL AND t.active = 1 AND t.archived_at IS NULL
         AND d.status = 'published' AND d.deleted_at IS NULL
         AND ${where}
       FOR UPDATE OF a SKIP LOCKED
     ),
     hist AS (
       INSERT INTO training_completion_history
         (deck_id, user_id, assigned_at, completed_at, confirmed_version, quiz_score, quiz_total,
          source, user_name, user_email, deck_title, signed_name, content_sha256, quiz_answers)
       SELECT a.deck_id, a.user_id, a.assigned_at, a.completed_at, a.confirmed_version,
              a.quiz_score, a.quiz_total, a.source, u.name, u.email, d2.title,
              a.signed_name, a.content_sha256, a.quiz_answers
       FROM training_assignments a
       JOIN due ON due.id = a.id
       JOIN users u ON u.id = a.user_id
       JOIN training_decks t3 ON t3.id = a.deck_id
       JOIN documents d2 ON d2.id = t3.document_id
     )
     UPDATE training_assignments a
     SET completed_at = NULL, confirmed_version = NULL, last_slide = 0,
         quiz_score = NULL, quiz_total = NULL, quiz_answers = NULL,
         signed_name = NULL, content_sha256 = NULL, reminded_at = NULL, escalated_at = NULL,
         assigned_at = now(), source = 'recert', note = '',
         due_at = (SELECT CASE WHEN t.due_days IS NULL THEN NULL
                               ELSE now() + make_interval(days => t.due_days) END
                   FROM training_decks t WHERE t.id = a.deck_id)
     FROM due
     WHERE a.id = due.id
     RETURNING a.id AS assignment_id, a.user_id,
               (SELECT d.title FROM training_decks t JOIN documents d ON d.id = t.document_id
                WHERE t.id = a.deck_id) AS title,
               a.due_at`,
    params
  );
}

/** Recert sweep: reopen completions older than the deck's recert interval. */
export async function claimRecertifications(): Promise<
  { assignment_id: number; user_id: number; title: string; due_at: string | null }[]
> {
  return reopenAssignments(
    `t.recert_months IS NOT NULL
       AND a.completed_at < now() - make_interval(months => t.recert_months)`,
    []
  );
}

/**
 * Manager action: reopen completed assignments on one deck — all of them, or
 * just the given assignment ids (individual retraining).
 */
export async function reopenCompletedForDeck(
  deckId: number,
  assignmentIds?: number[]
): Promise<{ assignment_id: number; user_id: number; title: string; due_at: string | null }[]> {
  if (assignmentIds && assignmentIds.length) {
    return reopenAssignments(`a.deck_id = $1 AND a.id = ANY($2)`, [deckId, assignmentIds]);
  }
  return reopenAssignments(`a.deck_id = $1`, [deckId]);
}

/**
 * Escalation claim: incomplete assignments more than 7 days overdue whose
 * deck has a creator, not yet escalated. Marks them so each fires once.
 */
export async function claimTrainingEscalations(): Promise<
  { deck_id: number; creator_id: number; title: string }[]
> {
  return q(
    `UPDATE training_assignments a
     SET escalated_at = now()
     FROM training_decks t, documents d
     WHERE t.id = a.deck_id AND d.id = t.document_id
       AND a.completed_at IS NULL AND a.escalated_at IS NULL
       AND a.due_at IS NOT NULL AND a.due_at < now() - interval '7 days'
       AND t.active = 1 AND t.archived_at IS NULL AND t.created_by IS NOT NULL
       AND d.status = 'published' AND d.deleted_at IS NULL
     RETURNING a.deck_id, t.created_by AS creator_id, d.title`
  );
}

/** Where incomplete trainees stopped, per slide (drop-off insight). */
export async function trainingDropoff(deckId: number): Promise<{ slide: number; n: number }[]> {
  return q(
    `SELECT last_slide AS slide, COUNT(*)::int AS n
     FROM training_assignments
     WHERE deck_id = $1 AND completed_at IS NULL AND last_slide > 0
     GROUP BY last_slide ORDER BY last_slide`,
    [deckId]
  );
}

export interface TrainingOverview {
  decks: number;
  people_assigned: number;
  open: number;
  overdue: number;
  completed: number;
  waived: number;
  overdue_people: { name: string; username: string; deck: string; due_at: string }[];
}

/** Org-wide rollup for the Overview tab. */
export async function trainingOverview(): Promise<TrainingOverview> {
  const base = `FROM training_assignments a
     JOIN training_decks t ON t.id = a.deck_id
     JOIN documents d ON d.id = t.document_id
     JOIN users u ON u.id = a.user_id
     WHERE t.archived_at IS NULL AND d.deleted_at IS NULL AND u.status = 'active'`;
  const totals = await q<{
    decks: number; people_assigned: number; open: number; overdue: number;
    completed: number; waived: number;
  }>(
    `SELECT (SELECT COUNT(*)::int FROM training_decks WHERE archived_at IS NULL) AS decks,
            COUNT(DISTINCT a.user_id)::int AS people_assigned,
            COUNT(*) FILTER (WHERE a.completed_at IS NULL)::int AS open,
            COUNT(*) FILTER (WHERE a.completed_at IS NULL AND a.due_at < now())::int AS overdue,
            COUNT(*) FILTER (WHERE a.completed_at IS NOT NULL AND a.source <> 'waived')::int AS completed,
            COUNT(*) FILTER (WHERE a.completed_at IS NOT NULL AND a.source = 'waived')::int AS waived
     ${base}`
  );
  const overdue_people = await q<{ name: string; username: string; deck: string; due_at: string }>(
    `SELECT u.name, u.username, d.title AS deck, a.due_at
     ${base} AND a.completed_at IS NULL AND a.due_at < now()
     ORDER BY a.due_at ASC LIMIT 50`
  );
  return { ...totals[0], overdue_people };
}

/** Every assignment row across unarchived decks (org CSV). */
export async function trainingOrgRows(): Promise<
  (TrainingStatusRow & { deck: string; deck_id: number })[]
> {
  return q(
    `SELECT d.title AS deck, a.deck_id, a.id AS assignment_id, a.user_id, u.name, u.username, u.email, a.assigned_at, a.due_at,
            a.last_slide, a.completed_at, a.confirmed_version, a.source,
            a.quiz_score, a.quiz_total, a.signed_name, a.content_sha256,
            (SELECT COUNT(*)::int FROM training_completion_history h
             WHERE h.deck_id = a.deck_id AND h.user_id = a.user_id) AS prior_completions
     FROM training_assignments a
     JOIN training_decks t ON t.id = a.deck_id
     JOIN documents d ON d.id = t.document_id
     JOIN users u ON u.id = a.user_id
     WHERE t.archived_at IS NULL AND d.deleted_at IS NULL AND u.status = 'active'
     ORDER BY d.title, (a.completed_at IS NULL) DESC, u.name`
  );
}

/** One assignment with user + deck context (certificates, manager remind). */
export async function getTrainingAssignment(assignmentId: number): Promise<
  | (MyTraining & {
      user_id: number;
      user_name: string;
      username: string;
      confirmed_version: number | null;
      signed_name: string | null;
      content_sha256: string | null;
    })
  | undefined
> {
  if (!rowId(assignmentId)) return undefined;
  const r = await q<
    MyTraining & {
      user_id: number;
      user_name: string;
      username: string;
      confirmed_version: number | null;
      signed_name: string | null;
      content_sha256: string | null;
    }
  >(
    `SELECT a.id AS assignment_id, t.id AS deck_id, d.id AS document_id, d.title,
            s.name AS space_name, s.icon AS space_icon, d.content,
            a.assigned_at, a.due_at, a.last_slide, a.completed_at,
            a.quiz_score, a.quiz_total, t.pass_pct, a.source, t.require_signature, a.assigned_by, a.note,
            a.user_id, u.name AS user_name, u.username, a.confirmed_version,
            a.signed_name, a.content_sha256
     FROM training_assignments a
     JOIN training_decks t ON t.id = a.deck_id
     JOIN documents d ON d.id = t.document_id
     JOIN spaces s ON s.id = d.space_id
     JOIN users u ON u.id = a.user_id
     WHERE a.id = $1 AND d.deleted_at IS NULL`,
    [assignmentId]
  );
  return r[0];
}

/**
 * Remove OPEN assignments (mis-assignments, leavers). Completed rows are
 * records and cannot be unassigned — reopen or archive the deck instead.
 * Returns how many were removed.
 */
export async function unassignTraining(deckId: number, assignmentIds: number[]): Promise<number> {
  if (!assignmentIds.length) return 0;
  const r = await q<{ id: number }>(
    `DELETE FROM training_assignments
     WHERE deck_id = $1 AND id = ANY($2) AND completed_at IS NULL
     RETURNING id`,
    [deckId, assignmentIds]
  );
  return r.length;
}

/**
 * Push selected open assignments' due dates out by N days (from now, or from
 * the current due date if that's later). Re-arms escalation.
 */
export async function extendTrainingDue(
  deckId: number,
  assignmentIds: number[],
  days: number
): Promise<number> {
  if (!assignmentIds.length) return 0;
  const r = await q<{ id: number }>(
    `UPDATE training_assignments
     SET due_at = GREATEST(COALESCE(due_at, now()), now()) + make_interval(days => $3),
         escalated_at = NULL, snoozed_until = NULL
     WHERE deck_id = $1 AND id = ANY($2) AND completed_at IS NULL
     RETURNING id`,
    [deckId, assignmentIds, Math.min(365, Math.max(1, Math.floor(days)))]
  );
  return r.length;
}

/** Mark manual reminders sent so the sweep doesn't double-nudge within hours. */
export async function setTrainingReminded(assignmentIds: number[]): Promise<void> {
  if (!assignmentIds.length) return;
  await q(`UPDATE training_assignments SET reminded_at = now() WHERE id = ANY($1)`, [
    assignmentIds,
  ]);
}

/** Snooze rows out of the needs-attention queue for N days. */
export async function snoozeTraining(assignmentIds: number[], days: number): Promise<void> {
  if (!assignmentIds.length) return;
  await q(
    `UPDATE training_assignments
     SET snoozed_until = now() + make_interval(days => $2)
     WHERE id = ANY($1) AND completed_at IS NULL`,
    [assignmentIds, Math.min(90, Math.max(1, Math.floor(days)))]
  );
}

export interface AttentionRow {
  assignment_id: number;
  deck_id: number;
  deck: string;
  user_id: number;
  name: string;
  username: string;
  due_at: string | null;
  last_slide: number;
  quiz_score: number | null;
  quiz_total: number | null;
  pass_pct: number;
  reason: "overdue" | "failed_quiz" | "stalled";
}

/**
 * The triage queue: overdue, failed-quiz (below the deck's pass %), or
 * stalled (started, then no activity for 14+ days). Snoozed rows drop out.
 */
export async function trainingNeedsAttention(): Promise<{
  rows: AttentionRow[];
  total: number;
}> {
  const where = `a.completed_at IS NULL
       AND (a.snoozed_until IS NULL OR a.snoozed_until < now())
       AND t.active = 1 AND t.archived_at IS NULL
       AND d.status = 'published' AND d.deleted_at IS NULL AND u.status = 'active'
       AND ((a.due_at IS NOT NULL AND a.due_at < now())
         OR (a.quiz_total IS NOT NULL AND a.quiz_total > 0
             AND a.quiz_score::numeric / a.quiz_total < t.pass_pct / 100.0)
         OR (a.last_slide > 0 AND a.progress_at IS NOT NULL
             AND a.progress_at < now() - interval '14 days'))`;
  const from = `FROM training_assignments a
     JOIN training_decks t ON t.id = a.deck_id
     JOIN documents d ON d.id = t.document_id
     JOIN users u ON u.id = a.user_id`;
  const rows = await q<AttentionRow>(
    `SELECT a.id AS assignment_id, t.id AS deck_id, d.title AS deck,
            u.id AS user_id, u.name, u.username, a.due_at, a.last_slide,
            a.quiz_score, a.quiz_total, t.pass_pct,
            CASE WHEN a.due_at IS NOT NULL AND a.due_at < now() THEN 'overdue'
                 WHEN a.quiz_total IS NOT NULL AND a.quiz_total > 0
                      AND a.quiz_score::numeric / a.quiz_total < t.pass_pct / 100.0
                   THEN 'failed_quiz'
                 ELSE 'stalled' END AS reason
     ${from} WHERE ${where}
     ORDER BY (a.due_at IS NULL), a.due_at ASC, u.name
     LIMIT 200`
  );
  const total = await q<{ n: number }>(`SELECT COUNT(*)::int AS n ${from} WHERE ${where}`);
  return { rows, total: total[0]?.n ?? 0 };
}

export interface TranscriptRow {
  assignment_id: number;
  deck_id: number;
  deck: string;
  deck_archived: boolean;
  assigned_at: string;
  due_at: string | null;
  completed_at: string | null;
  confirmed_version: number | null;
  quiz_score: number | null;
  quiz_total: number | null;
  source: string;
  last_slide: number;
}

/** One person's full training record: live assignments + closed cycles. */
export async function userTrainingTranscript(userId: number): Promise<{
  current: TranscriptRow[];
  history: {
    deck_title: string;
    assigned_at: string;
    completed_at: string | null;
    confirmed_version: number | null;
    quiz_score: number | null;
    quiz_total: number | null;
    source: string;
    closed_at: string;
  }[];
}> {
  const current = await q<TranscriptRow>(
    `SELECT a.id AS assignment_id, t.id AS deck_id, d.title AS deck,
            (t.archived_at IS NOT NULL) AS deck_archived,
            a.assigned_at, a.due_at, a.completed_at, a.confirmed_version,
            a.quiz_score, a.quiz_total, a.source, a.last_slide
     FROM training_assignments a
     JOIN training_decks t ON t.id = a.deck_id
     JOIN documents d ON d.id = t.document_id
     WHERE a.user_id = $1 AND d.deleted_at IS NULL
     ORDER BY (a.completed_at IS NULL) DESC, a.due_at NULLS LAST, d.title`,
    [userId]
  );
  const history = await q<{
    deck_title: string;
    assigned_at: string;
    completed_at: string | null;
    confirmed_version: number | null;
    quiz_score: number | null;
    quiz_total: number | null;
    source: string;
    closed_at: string;
  }>(
    `SELECT COALESCE(NULLIF(h.deck_title, ''),
                     (SELECT d.title FROM training_decks t JOIN documents d ON d.id = t.document_id
                      WHERE t.id = h.deck_id)) AS deck_title,
            h.assigned_at, h.completed_at, h.confirmed_version,
            h.quiz_score, h.quiz_total, h.source, h.closed_at
     FROM training_completion_history h
     WHERE h.user_id = $1
     ORDER BY h.closed_at DESC`,
    [userId]
  );
  return { current, history };
}

/** Resolve an assignment audience (users + groups + everyone) to user ids. */
export async function expandTrainingAudience(
  userIds: number[],
  groupIds: number[],
  everyone: boolean
): Promise<number[]> {
  if (everyone) {
    const r = await q<{ id: number }>(`SELECT id FROM users WHERE status = 'active'`);
    return r.map((x) => x.id);
  }
  const ids = new Set<number>(userIds);
  if (groupIds.length) {
    const r = await q<{ user_id: number }>(
      `SELECT DISTINCT gm.user_id FROM group_members gm
       JOIN users u ON u.id = gm.user_id
       WHERE gm.group_id = ANY($1) AND u.status = 'active'`,
      [groupIds]
    );
    for (const x of r) ids.add(x.user_id);
  }
  return [...ids];
}

/**
 * Auto-assign training to a just-created user: every active new-member deck,
 * plus every deck of an active onboarding program with assign_new_members on.
 */
export async function autoAssignTraining(userId: number): Promise<void> {
  await q(
    `INSERT INTO training_assignments (deck_id, user_id, assigned_by, source, due_at)
     SELECT DISTINCT ON (t.id) t.id, $1, 'auto',
            CASE WHEN pd.deck_id IS NULL THEN 'new_member' ELSE 'onboarding' END,
            CASE WHEN t.due_days IS NULL THEN NULL
                 ELSE now() + make_interval(days => t.due_days) END
     FROM training_decks t
     JOIN documents d ON d.id = t.document_id
     LEFT JOIN training_program_decks pd
       ON pd.deck_id = t.id
      AND pd.program_id IN
          (SELECT id FROM training_programs WHERE active = 1 AND assign_new_members = 1)
     WHERE t.active = 1 AND t.archived_at IS NULL
       AND (t.assign_new_members = 1 OR pd.deck_id IS NOT NULL)
       AND d.status = 'published' AND d.deleted_at IS NULL
     ORDER BY t.id
     ON CONFLICT (deck_id, user_id) DO NOTHING`,
    [userId]
  );
}

// --- Onboarding programs (bundles of decks) ---------------------------------------

export interface TrainingProgram {
  id: number;
  name: string;
  active: number;
  assign_new_members: number;
  created_at: string;
  decks: { id: number; title: string }[];
}

export async function createTrainingProgram(
  name: string,
  deckIds: number[],
  createdBy: number
): Promise<number> {
  const r = await q<{ id: number }>(
    `INSERT INTO training_programs (name, created_by) VALUES ($1, $2) RETURNING id`,
    [name.slice(0, 200), createdBy]
  );
  await setProgramDecks(r[0].id, deckIds);
  return r[0].id;
}

async function setProgramDecks(programId: number, deckIds: number[]): Promise<void> {
  await q(`DELETE FROM training_program_decks WHERE program_id = $1`, [programId]);
  for (let i = 0; i < deckIds.length; i++) {
    await q(
      `INSERT INTO training_program_decks (program_id, deck_id, position)
       SELECT $1, $2, $3 WHERE EXISTS (SELECT 1 FROM training_decks WHERE id = $2)
       ON CONFLICT DO NOTHING`,
      [programId, deckIds[i], i]
    );
  }
}

export async function updateTrainingProgram(
  id: number,
  patch: { name?: string; active?: boolean; assign_new_members?: boolean; deck_ids?: number[] }
): Promise<void> {
  const sets: string[] = [];
  const vals: unknown[] = [id];
  if (patch.name !== undefined) {
    vals.push(patch.name.slice(0, 200));
    sets.push(`name = $${vals.length}`);
  }
  if (patch.active !== undefined) sets.push(`active = ${patch.active ? 1 : 0}`);
  if (patch.assign_new_members !== undefined)
    sets.push(`assign_new_members = ${patch.assign_new_members ? 1 : 0}`);
  if (sets.length) await q(`UPDATE training_programs SET ${sets.join(", ")} WHERE id = $1`, vals);
  if (patch.deck_ids) await setProgramDecks(id, patch.deck_ids);
}

export async function deleteTrainingProgram(id: number): Promise<void> {
  await q(`DELETE FROM training_programs WHERE id = $1`, [id]);
}

export async function listTrainingPrograms(): Promise<TrainingProgram[]> {
  return q(
    `SELECT p.id, p.name, p.active, p.assign_new_members, p.created_at,
            COALESCE(
              (SELECT json_agg(json_build_object('id', t.id, 'title', d.title)
                               ORDER BY pd.position)
               FROM training_program_decks pd
               JOIN training_decks t ON t.id = pd.deck_id
               JOIN documents d ON d.id = t.document_id
               WHERE pd.program_id = p.id AND t.archived_at IS NULL
                 AND d.deleted_at IS NULL),
              '[]'::json) AS decks
     FROM training_programs p
     ORDER BY p.created_at DESC`
  );
}

export async function getTrainingProgram(id: number): Promise<TrainingProgram | undefined> {
  const r = await q<TrainingProgram>(
    `SELECT p.id, p.name, p.active, p.assign_new_members, p.created_at,
            COALESCE(
              (SELECT json_agg(json_build_object('id', t.id, 'title', d.title)
                               ORDER BY pd.position)
               FROM training_program_decks pd
               JOIN training_decks t ON t.id = pd.deck_id
               JOIN documents d ON d.id = t.document_id
               WHERE pd.program_id = p.id AND t.archived_at IS NULL
                 AND d.deleted_at IS NULL),
              '[]'::json) AS decks
     FROM training_programs p WHERE p.id = $1`,
    [id]
  );
  return r[0];
}

/** True when the (published) document is an unarchived training deck. */
export async function isTrainingDeckDoc(documentId: number): Promise<boolean> {
  const r = await q<{ id: number }>(
    `SELECT id FROM training_decks WHERE document_id = $1 AND archived_at IS NULL`,
    [documentId]
  );
  return r.length > 0;
}

// --- Training snapshots, history export, team leads (0.82) -------------------------

export interface TrainingSnapshotMeta {
  id: number;
  taken_at: string;
  kind: string;
  period: string;
  taken_by: string;
  sha256: string;
}

/**
 * Store a point-in-time snapshot. `data` is the canonical JSON TEXT the
 * sha256 was computed over — stored verbatim so auditors can re-hash the
 * download byte-for-byte. Monthly snapshots are unique per period (the
 * partial index makes the claim atomic across instances); returns null when
 * this period was already taken.
 */
export async function insertTrainingSnapshot(input: {
  kind: "manual" | "monthly";
  period: string;
  takenBy: string;
  sha256: string;
  data: string;
}): Promise<number | null> {
  const r = await q<{ id: number }>(
    input.kind === "monthly"
      ? `INSERT INTO training_snapshots (kind, period, taken_by, sha256, data)
         VALUES ('monthly', $1, $2, $3, $4)
         ON CONFLICT (period) WHERE kind = 'monthly' DO NOTHING
         RETURNING id`
      : `INSERT INTO training_snapshots (kind, period, taken_by, sha256, data)
         VALUES ('manual', $1, $2, $3, $4)
         RETURNING id`,
    [input.period, input.takenBy.slice(0, 200), input.sha256, input.data]
  );
  return r[0]?.id ?? null;
}

export async function listTrainingSnapshots(): Promise<TrainingSnapshotMeta[]> {
  return q(
    `SELECT id, taken_at, kind, period, taken_by, sha256
     FROM training_snapshots ORDER BY taken_at DESC LIMIT 100`
  );
}

export async function getTrainingSnapshot(
  id: number
): Promise<(TrainingSnapshotMeta & { data: string }) | undefined> {
  return (await q(`SELECT * FROM training_snapshots WHERE id = $1`, [id]))[0] as
    | (TrainingSnapshotMeta & { data: string })
    | undefined;
}

// --- Compliance evidence (F2, 1.14.0) ---------------------------------------
//
// Tamper-evident snapshots of the read confirmation programme, and the reads
// the audit package streams. The snapshot text is built and hashed in
// lib/compliance-audit; this section stores it, lists it and hands the
// builder its rows: every policy in scope with the settings in effect, every
// assignment row with the person's current confirmation (the matrix), the
// decisions and the notice summary, plus keyset cursors over the ledger, the
// notice log and the audit extract so a file of any size goes out in pages
// (lib/evidence addStreamedCsv). "In scope" is every policy that asks or
// was retired (complianceDocs' set) for a workspace snapshot, or the one
// document named, whatever its state, for a per-policy package.

export type ComplianceSnapshotKind = "manual" | "monthly" | "retirement";

export interface ComplianceSnapshotMeta {
  id: number;
  taken_at: string;
  kind: ComplianceSnapshotKind;
  /** 'YYYY-MM' on a monthly snapshot; '' otherwise. */
  period: string;
  /** The policy of a retirement snapshot; null otherwise, and once that document is purged. */
  document_id: number | null;
  /** The policy's live title; null when document_id is null. */
  document_title: string | null;
  taken_by: number | null;
  taken_by_name: string;
  sha256: string;
}

/**
 * Store one snapshot. `data` is the canonical JSON TEXT the sha256 was
 * computed over, stored verbatim so the download re-hashes byte for byte. A
 * monthly snapshot claims its period through the partial unique index:
 * across instances exactly one INSERT wins and the others answer null.
 */
export async function insertComplianceSnapshot(input: {
  kind: ComplianceSnapshotKind;
  period?: string;
  documentId?: number | null;
  takenBy: { id: number | null; name: string };
  sha256: string;
  data: string;
}): Promise<number | null> {
  const params = [
    input.kind,
    input.period ?? "",
    input.documentId ?? null,
    input.takenBy.id,
    input.takenBy.name.slice(0, 200) || "system",
    input.sha256,
    input.data,
  ];
  const r = await q<{ id: number }>(
    input.kind === "monthly"
      ? `INSERT INTO compliance_snapshots (kind, period, document_id, taken_by, taken_by_name, sha256, data)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (period) WHERE kind = 'monthly' DO NOTHING
         RETURNING id`
      : `INSERT INTO compliance_snapshots (kind, period, document_id, taken_by, taken_by_name, sha256, data)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id`,
    params
  );
  return r[0]?.id ?? null;
}

/** The stored snapshots, newest first (the Evidence page's table; `documentId` narrows to one policy's retirement snapshots). */
export async function listComplianceSnapshots(
  limit = 100,
  opts: { documentId?: number | null } = {}
): Promise<ComplianceSnapshotMeta[]> {
  return q(
    `SELECT s.id, s.taken_at, s.kind, s.period, s.document_id, d.title AS document_title,
            s.taken_by, s.taken_by_name, s.sha256
     FROM compliance_snapshots s
     LEFT JOIN documents d ON d.id = s.document_id
     WHERE ($2::int IS NULL OR s.document_id = $2)
     ORDER BY s.taken_at DESC, s.id DESC LIMIT $1`,
    [Math.min(500, Math.max(1, limit)), opts.documentId ?? null]
  );
}

/** One snapshot with its canonical text; undefined when there is none. */
export async function getComplianceSnapshot(id: number): Promise<(ComplianceSnapshotMeta & { data: string }) | undefined> {
  if (!Number.isInteger(id) || id <= 0) return undefined;
  const r = await q<ComplianceSnapshotMeta & { data: string }>(
    `SELECT s.id, s.taken_at, s.kind, s.period, s.document_id, d.title AS document_title,
            s.taken_by, s.taken_by_name, s.sha256, s.data
     FROM compliance_snapshots s
     LEFT JOIN documents d ON d.id = s.document_id
     WHERE s.id = $1`,
    [id]
  );
  return r[0];
}

/** `d` is in scope: the one document named, or (with null) every policy that asks or was retired. */
function snapshotScopeSql(param: string): string {
  return `d.deleted_at IS NULL AND d.branch_of IS NULL
     AND ((${param}::int IS NOT NULL AND d.id = ${param}::int)
          OR (${param}::int IS NULL AND (d.ack_required = 1 OR d.ack_retired_at IS NOT NULL)))`;
}

/** One policy as the snapshot records it: the document, the marker's version, the settings in effect and the audience rules. */
export interface SnapshotPolicyRow {
  id: number;
  title: string;
  space_id: number;
  space_name: string;
  status: string;
  updated_at: string;
  ack_required: number;
  ack_revision_at: string;
  ack_version_id: number | null;
  ack_rev: number | null;
  /** SHA-256 of the marker version's text (what people are asked to confirm); null when the version row is gone. */
  content_sha256: string | null;
  published_by: string;
  approved_by: string;
  ack_edit_default: string;
  ack_statement: string | null;
  signature: boolean;
  ack_recert_months: number | null;
  ack_next_recert_at: string | null;
  ack_effective_at: string | null;
  ack_retired_at: string | null;
  ack_retired_by_name: string;
  ack_retired_reason: string;
  ack_superseded_by: number | null;
  audience_mode: string | null;
  assign_new_members: number | null;
  exclude_stewards: number | null;
  owner_user_id: number | null;
  owner_name: string | null;
  due_days: number | null;
  due_at: string | null;
  due_days_resolved: number;
  remind_before_days: number | null;
  remind_every_days: number | null;
  escalate_after_days: number | null;
  nudge_every_days: number | null;
  requested_by: number | null;
  requested_at: string | null;
  rules: AudienceRule[];
  /** The active policy sets the policy belongs to (D3), by name. */
  set_names: string[];
}

/** Every policy in scope, by id. */
export async function snapshotPolicyRows(documentId: number | null): Promise<SnapshotPolicyRow[]> {
  const workspaceDays = await workspaceDueDays();
  return q<SnapshotPolicyRow>(
    `SELECT d.id, d.title, s.id AS space_id, s.name AS space_name, d.status, d.updated_at,
            d.ack_required, d.ack_revision_at, d.ack_version_id,
            ${VERSION_REV("d.ack_version_id")} AS ack_rev,
            CASE WHEN v.id IS NULL THEN NULL ELSE encode(sha256(convert_to(v.content, 'UTF8')), 'hex') END AS content_sha256,
            COALESCE(NULLIF(v.published_by_name, ''), v.author, '') AS published_by,
            COALESCE(v.approved_by_name, '') AS approved_by,
            d.ack_edit_default, d.ack_statement, (d.ack_signature = 1) AS signature,
            d.ack_recert_months, d.ack_next_recert_at, d.ack_effective_at::text AS ack_effective_at,
            d.ack_retired_at, d.ack_retired_by_name, d.ack_retired_reason, d.ack_superseded_by,
            ps.audience_mode, ps.assign_new_members, ps.exclude_stewards, ps.owner_user_id,
            o.name AS owner_name,
            ps.due_days, ps.due_at::text AS due_at,
            COALESCE(ps.due_days, (s.policy_defaults->>'due_days')::int, $2::int, 14) AS due_days_resolved,
            ps.remind_before_days, ps.remind_every_days, ps.escalate_after_days, ps.nudge_every_days,
            ps.requested_by, ps.requested_at,
            COALESCE((SELECT json_agg(json_build_object('kind', r.kind, 'ref', r.ref, 'effect', r.effect) ORDER BY r.id)
                      FROM policy_audience_rules r WHERE r.document_id = d.id), '[]'::json) AS rules,
            COALESCE((SELECT json_agg(ps2.name ORDER BY ps2.name)
                      FROM policy_set_docs psd JOIN policy_sets ps2 ON ps2.id = psd.set_id AND ps2.active = 1
                      WHERE psd.document_id = d.id), '[]'::json) AS set_names
     FROM documents d
     JOIN spaces s ON s.id = d.space_id
     LEFT JOIN doc_versions v ON v.id = d.ack_version_id
     LEFT JOIN policy_settings ps ON ps.document_id = d.id
     LEFT JOIN users o ON o.id = ps.owner_user_id
     WHERE ${snapshotScopeSql("$1")}
     ORDER BY d.id`,
    [documentId, workspaceDays]
  );
}

/**
 * One cell of the matrix: an assignment row (open, exempt or closed) with
 * the person as they are today and their current confirmation of the
 * policy, if any (current against the later of the marker and the row's
 * cycle start, as every count measures it). `live` says the policy is
 * published, required and not retired (what the totals sum); `overdue` is
 * the open-row rule with the space's or the workspace's grace (PA_OVERDUE).
 */
export interface SnapshotMatrixRow {
  assignment_id: number;
  document_id: number;
  user_id: number;
  name: string;
  username: string;
  email: string;
  role: string;
  account_status: string;
  source: string;
  assigned_at: string;
  cycle_started_at: string;
  due_at: string | null;
  snoozed_until: string | null;
  reminded_at: string | null;
  reminder_count: number;
  escalated_at: string | null;
  exempt_at: string | null;
  exempt_by_name: string;
  exempt_reason: string;
  exempt_until: string | null;
  removed_at: string | null;
  removed_reason: string;
  live: boolean;
  overdue: boolean;
  ack_id: number | null;
  acknowledged_at: string | null;
  version_id: number | null;
  rev: number | null;
  content_sha256: string | null;
  version_source: AckVersionSource | null;
  signed_name: string | null;
  identity_proof: string | null;
  statement_text: string | null;
  ip: string | null;
  user_agent: string | null;
  read_seconds: number | null;
  reached_end: boolean | null;
}

/** Every assignment row of every policy in scope, by policy then row id. */
export async function snapshotMatrixRows(documentId: number | null): Promise<SnapshotMatrixRow[]> {
  const workspaceGrace = await workspaceOverdueGraceDays();
  return q<SnapshotMatrixRow>(
    `SELECT pa.id AS assignment_id, pa.document_id, pa.user_id,
            COALESCE(NULLIF(u.name, ''), u.username, '') AS name, u.username, u.email, u.role,
            u.status AS account_status,
            pa.source, pa.assigned_at, pa.cycle_started_at, pa.due_at, pa.snoozed_until,
            pa.reminded_at, pa.reminder_count, pa.escalated_at,
            pa.exempt_at, pa.exempt_by_name, pa.exempt_reason, pa.exempt_until,
            pa.removed_at, pa.removed_reason,
            (d.ack_required = 1 AND d.status = 'published' AND d.ack_retired_at IS NULL) AS live,
            (${PA_OVERDUE("$2")}) AS overdue,
            a.id AS ack_id, a.acknowledged_at, a.version_id,
            ${VERSION_REV("a.version_id")} AS rev,
            a.content_sha256,
            CASE WHEN a.id IS NULL THEN NULL ELSE ${VERSION_SOURCE("a.content_sha256")} END AS version_source,
            a.signed_name, a.identity_proof, a.statement_text, a.ip, a.user_agent, a.read_seconds,
            CASE WHEN a.id IS NULL THEN NULL ELSE (a.reached_end = 1) END AS reached_end
     FROM policy_assignments pa
     JOIN documents d ON d.id = pa.document_id
     JOIN spaces s ON s.id = d.space_id
     JOIN users u ON u.id = pa.user_id
     LEFT JOIN LATERAL (
       SELECT a.id, a.acknowledged_at, a.version_id, a.content_sha256, a.signed_name, a.identity_proof,
              a.statement_text, a.ip, a.user_agent, a.read_seconds, a.reached_end
       FROM acknowledgements a
       WHERE a.document_id = d.id AND a.user_id = u.id AND ${ACK_CURRENT_PA}
       ORDER BY a.acknowledged_at DESC, a.id DESC LIMIT 1
     ) a ON true
     WHERE ${snapshotScopeSql("$1")}
     ORDER BY pa.document_id, pa.id`,
    [documentId, workspaceGrace]
  );
}

/** A decision row as the snapshot and decisions.csv list it (AckDecision plus the title snapshot). */
export type SnapshotDecisionRow = AckDecision & { document_title: string };

/** Every decision in scope (over every document, purged ones included, for a workspace snapshot), by id. */
export async function snapshotDecisionRows(documentId: number | null): Promise<SnapshotDecisionRow[]> {
  return q<SnapshotDecisionRow>(
    `SELECT x.id, x.document_id, COALESCE(d.title, x.document_title, '') AS document_title,
            x.version_id, ${VERSION_REV("x.version_id")} AS rev,
            x.outcome, x.decided_at, x.source, x.scope,
            x.decided_by, x.decided_by_name, x.submitted_policy, x.submitted_by, x.submitted_by_name,
            x.reason, x.suggested, (x.overrode_suggestion = 1) AS overrode_suggestion,
            x.change_pct::float8 AS change_pct, x.confirmations_affected, x.eligible, x.notified_at
     FROM ack_decisions x
     LEFT JOIN documents d ON d.id = x.document_id
     WHERE ($1::int IS NULL OR x.document_id = $1)
     ORDER BY x.id`,
    [documentId]
  );
}

/** The notice log folded per person and kind: first, last and how many (the snapshot's notices_summary). */
export interface SnapshotNoticeRow {
  user_id: number | null;
  user_name: string;
  kind: string;
  n: number;
  first: string;
  last: string;
}

export async function snapshotNoticeRows(documentId: number | null): Promise<SnapshotNoticeRow[]> {
  return q<SnapshotNoticeRow>(
    `SELECT user_id, user_name, kind, COUNT(*)::int AS n, MIN(sent_at) AS first, MAX(sent_at) AS last
     FROM ack_notices
     WHERE ($1::int IS NULL OR document_id = $1)
     GROUP BY user_id, user_name, kind
     ORDER BY user_id NULLS LAST, user_name, kind`,
    [documentId]
  );
}

/**
 * One page of the confirmation ledger in id order (the streamed
 * acknowledgements.csv and the snapshot's ledger hash): the rows after
 * `afterId`, at most `limit`, over every document (purged ones under their
 * title snapshot) or the one named. The same columns as listAckLedger;
 * `superseded` is computed per row (a later confirmation by the same
 * person, or the marker moved past it) rather than by a window, so a page
 * answers the same as the whole.
 */
export async function ackLedgerBatch(afterId: number | string, limit: number, documentId: number | null = null): Promise<AckLedgerRow[]> {
  return q<AckLedgerRow>(
    `SELECT a.id, a.document_id,
            COALESCE(d.title, a.document_title, '') AS document_title,
            COALESCE(s.name, '') AS space_name,
            a.user_id,
            COALESCE(NULLIF(u.name, ''), u.username, NULLIF(a.user_name, ''), '') AS name,
            COALESCE(u.username, '') AS username,
            COALESCE(u.email, a.user_email, '') AS email,
            COALESCE(u.role, '') AS role,
            (a.user_id IS NULL) AS account_removed,
            a.acknowledged_at,
            (d.id IS NOT NULL AND a.acknowledged_at >= GREATEST(d.ack_revision_at, COALESCE(pa.cycle_started_at, d.ack_revision_at))) AS current,
            (EXISTS (
               SELECT 1 FROM acknowledgements b
               WHERE b.document_id IS NOT DISTINCT FROM a.document_id
                 AND CASE WHEN a.user_id IS NOT NULL THEN b.user_id = a.user_id
                          ELSE b.user_id IS NULL AND b.user_name = a.user_name AND b.user_email = a.user_email END
                 AND (b.acknowledged_at, b.id) > (a.acknowledged_at, a.id))
             OR (d.id IS NOT NULL AND a.acknowledged_at < GREATEST(d.ack_revision_at, COALESCE(pa.cycle_started_at, d.ack_revision_at)))) AS superseded,
            a.version_id, a.content_sha256,
            ${VERSION_REV("a.version_id")} AS rev,
            ${VERSION_SOURCE("a.content_sha256")} AS version_source,
            a.statement_text, a.signed_name, a.identity_proof,
            a.read_seconds, (a.reached_end = 1) AS reached_end,
            a.ip, a.user_agent
     FROM acknowledgements a
     LEFT JOIN documents d ON d.id = a.document_id
     LEFT JOIN policy_assignments pa ON pa.document_id = a.document_id AND pa.user_id = a.user_id AND pa.removed_at IS NULL
     LEFT JOIN spaces s ON s.id = d.space_id
     LEFT JOIN users u ON u.id = a.user_id
     WHERE a.id > $1::int AND ($3::int IS NULL OR a.document_id = $3)
     ORDER BY a.id LIMIT $2`,
    [afterId, Math.min(5000, Math.max(1, limit)), documentId]
  );
}

/** One page of the notice log in id order (the streamed notices.csv). */
export async function ackNoticesBatch(afterId: number | string, limit: number, documentId: number | null = null): Promise<AckNotice[]> {
  return q<AckNotice>(
    `SELECT id, user_id, user_name, user_email, document_id, document_title, kind, channels,
            sent_at, by_user_id, by_name, outbox_id
     FROM ack_notices
     WHERE id > $1::int AND ($3::int IS NULL OR document_id = $3)
     ORDER BY id LIMIT $2`,
    [afterId, Math.min(5000, Math.max(1, limit)), documentId]
  );
}

/** One audit extract row: the audit_log columns, the id as text (bigint). */
export interface AuditExtractRow {
  id: string;
  at: string;
  actor_id: number | null;
  actor_name: string;
  actor_role: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  target_label: string | null;
  details: Record<string, unknown> | null;
  ip: string | null;
}

/** The three keys the read confirmation family wrote before 1.10.0 moved under "ack." (lib/audit ACK_AUDIT_ACTIONS). */
const AUDIT_EXTRACT_LEGACY = ["document.acknowledge", "document.ack_required", "document.ack_removed"];

/**
 * One page of the audit extract in id order (the streamed audit-extract.csv):
 * every row whose action is under "ack." or one of the three legacy
 * document.* keys; for one policy, the rows written against that document.
 */
export async function auditExtractBatch(afterId: number | string, limit: number, documentId: number | null = null): Promise<AuditExtractRow[]> {
  return q<AuditExtractRow>(
    `SELECT id::text, at, actor_id, actor_name, actor_role, action, target_type, target_id, target_label, details, ip
     FROM audit_log
     WHERE id > $1::bigint
       AND (action LIKE 'ack.%' OR action = ANY($4::text[]))
       AND ($3::text IS NULL OR (target_type = 'document' AND target_id = $3))
     ORDER BY id LIMIT $2`,
    [afterId, Math.min(5000, Math.max(1, limit)), documentId == null ? null : String(documentId), AUDIT_EXTRACT_LEGACY]
  );
}

/** When the programme's defaults last changed (the newest settings.compliance or workspace ack.defaults_set audit row); null when never. */
export async function complianceSettingsChangedAt(): Promise<string | null> {
  const r = await q<{ at: string | null }>(
    `SELECT MAX(at) AS at FROM audit_log
     WHERE action IN ('settings.compliance', 'ack.defaults_set') AND target_type = 'setting'`
  );
  return r[0]?.at ?? null;
}

/** The text behind a version id for the package's versions/ folder: live from doc_versions, else the copy archived at purge (attested_texts). */
export interface AttestedTextRow {
  version_id: number;
  document_id: number | null;
  content: string;
  /** The Version-history number; null for an archived text whose document is gone. */
  rev: number | null;
  source: "live" | "archived";
}

export async function attestedTextsFor(versionIds: number[]): Promise<AttestedTextRow[]> {
  const ids = [...new Set(versionIds.filter((v) => Number.isInteger(v) && v > 0))];
  if (ids.length === 0) return [];
  return q<AttestedTextRow>(
    `SELECT v.id AS version_id, v.document_id, v.content, ${VERSION_REV("v.id")} AS rev, 'live' AS source
     FROM doc_versions v WHERE v.id = ANY($1)
     UNION ALL
     SELECT t.version_id, t.document_id, t.content, NULL::int AS rev, 'archived' AS source
     FROM attested_texts t
     WHERE t.version_id = ANY($1) AND NOT EXISTS (SELECT 1 FROM doc_versions v WHERE v.id = t.version_id)
     ORDER BY version_id`,
    [ids]
  );
}

/**
 * The period counts of the programme report (complianceReportSummary), over
 * the live policies, for [from, to). A new joiner is an account created in
 * the period and enrolled in it, whether the space admitted them (source
 * 'new_member') or an onboarding set did (source 'set', D3); an existing
 * account a set admits is an assignment, not a joiner.
 */
export async function complianceReportCounts(from: string, to: string): Promise<{
  escalations: number;
  new_joiners: number;
  exemptions_granted: number;
  standing_exemptions_old: number;
}> {
  const r = await q<{ escalations: number; new_joiners: number; exemptions_granted: number; standing_exemptions_old: number }>(
    `SELECT COUNT(*) FILTER (WHERE pa.escalated_at >= $1::timestamptz AND pa.escalated_at < $2::timestamptz)::int AS escalations,
            COUNT(DISTINCT pa.user_id) FILTER (WHERE pa.source IN ('new_member', 'set')
                                                 AND pa.assigned_at >= $1::timestamptz AND pa.assigned_at < $2::timestamptz
                                                 AND u.created_at >= $1::timestamptz AND u.created_at < $2::timestamptz)::int AS new_joiners,
            COUNT(*) FILTER (WHERE pa.exempt_at >= $1::timestamptz AND pa.exempt_at < $2::timestamptz)::int AS exemptions_granted,
            COUNT(*) FILTER (WHERE pa.removed_at IS NULL AND pa.exempt_at IS NOT NULL AND pa.exempt_until IS NULL
                               AND pa.exempt_at < now() - interval '12 months')::int AS standing_exemptions_old
     FROM policy_assignments pa
     JOIN documents d ON d.id = pa.document_id
     LEFT JOIN users u ON u.id = pa.user_id
     WHERE d.ack_required = 1 AND d.status = 'published' AND d.deleted_at IS NULL AND d.branch_of IS NULL
       AND d.ack_retired_at IS NULL`,
    [from, to]
  );
  return r[0] ?? { escalations: 0, new_joiners: 0, exemptions_granted: 0, standing_exemptions_old: 0 };
}

/** Whether this month's snapshot is already stored (the cheap look before the orchestrator builds one). */
export async function complianceSnapshotTaken(period: string): Promise<boolean> {
  const r = await q<{ id: number }>("SELECT id FROM compliance_snapshots WHERE kind = 'monthly' AND period = $1 LIMIT 1", [period]);
  return r.length > 0;
}

/** When the programme report last went out and for which period (the newest ack.report_sent audit row); null when never. */
export async function lastComplianceReportSent(): Promise<{ at: string; period: string } | null> {
  const r = await q<{ at: string; period: string | null }>(
    `SELECT at, details->>'period' AS period FROM audit_log
     WHERE action = 'ack.report_sent' ORDER BY id DESC LIMIT 1`
  );
  return r[0] ? { at: r[0].at, period: r[0].period ?? "" } : null;
}

export interface TrainingHistoryRow {
  deck_title: string;
  user_name: string;
  user_email: string;
  assigned_at: string;
  completed_at: string | null;
  confirmed_version: number | null;
  quiz_score: number | null;
  quiz_total: number | null;
  source: string;
  signed_name: string | null;
  content_sha256: string | null;
  closed_at: string;
}

/** Every closed training cycle (audit package + history CSV). */
export async function listTrainingHistory(): Promise<TrainingHistoryRow[]> {
  return q(
    `SELECT COALESCE(NULLIF(h.deck_title, ''),
                     (SELECT d.title FROM training_decks t JOIN documents d ON d.id = t.document_id
                      WHERE t.id = h.deck_id), '') AS deck_title,
            h.user_name, h.user_email, h.assigned_at, h.completed_at, h.confirmed_version,
            h.quiz_score, h.quiz_total, h.source, h.signed_name, h.content_sha256, h.closed_at
     FROM training_completion_history h
     ORDER BY h.closed_at DESC`
  );
}

/**
 * Atomic once-per-period claim backed by the settings table: one INSERT …
 * ON CONFLICT that only wins when the stored value differs, so it is true
 * exactly once per distinct `period` per `key`, across instances. The
 * neutral orchestrator (lib/periodic, 1.14.0) keys the weekly team digest
 * ('team_digest_week'), the weekly compliance report ('ack_report_week')
 * and the weekly channel summary ('ack_weekly_hook') on it with
 * isoWeekId(); the monthly evidence claims its month through the snapshots'
 * unique index instead. Callers check what they need (SMTP, a licence)
 * BEFORE claiming, so a tick that can send nothing does not burn the period.
 */
export async function claimPeriod(key: string, period: string): Promise<boolean> {
  const r = await q<{ key: string }>(
    `INSERT INTO settings (key, value) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
     WHERE settings.value <> EXCLUDED.value
     RETURNING key`,
    [key, period]
  );
  return r.length > 0;
}

/** The 1.13.0 name of claimPeriod, kept for one release. */
export const claimTrainingPeriod = claimPeriod;

export interface GroupLeadRow {
  group_id: number;
  group_name: string;
  user_id: number;
  name: string;
  username: string;
}

/** All lead grants, joined for display (managers' Team leads block). */
export async function listGroupLeads(): Promise<GroupLeadRow[]> {
  return q(
    `SELECT gl.group_id, g.name AS group_name, gl.user_id, u.name, u.username
     FROM group_leads gl
     JOIN groups g ON g.id = gl.group_id
     JOIN users u ON u.id = gl.user_id AND u.status = 'active'
     ORDER BY g.name, u.name`
  );
}

export async function setGroupLeads(groupId: number, userIds: number[]): Promise<void> {
  await q(`DELETE FROM group_leads WHERE group_id = $1`, [groupId]);
  if (userIds.length) {
    await q(
      `INSERT INTO group_leads (group_id, user_id)
       SELECT $1, u.id FROM users u WHERE u.id = ANY($2) AND u.status = 'active'
       ON CONFLICT DO NOTHING`,
      [groupId, userIds]
    );
  }
}

/** Groups this user leads (empty = no team view). */
export async function userLeadGroups(userId: number): Promise<{ id: number; name: string }[]> {
  return q(
    `SELECT g.id, g.name FROM group_leads gl JOIN groups g ON g.id = gl.group_id
     WHERE gl.user_id = $1 ORDER BY g.name`,
    [userId]
  );
}

export interface TeamTrainingRow {
  group_id: number;
  group_name: string;
  user_id: number;
  name: string;
  username: string;
  deck: string;
  due_at: string | null;
  completed_at: string | null;
  source: string;
  last_slide: number;
  /** Null for a member with nothing assigned (1.29.10). */
  assignment_id: number | null;
  reminded_at: string | null;
}

/**
 * Training status for every member of the given groups (the lead's scoped
 * view): one row per member × live assignment on an active deck. Members
 * with no assignments still appear (deck = '').
 */
export async function teamTrainingRows(groupIds: number[]): Promise<TeamTrainingRow[]> {
  if (!groupIds.length) return [];
  return q(
    `SELECT g.id AS group_id, g.name AS group_name, u.id AS user_id, u.name, u.username,
            COALESCE(x.deck, '') AS deck, x.due_at, x.completed_at,
            COALESCE(x.source, '') AS source, COALESCE(x.last_slide, 0) AS last_slide,
            x.assignment_id, x.reminded_at
     FROM groups g
     JOIN group_members gm ON gm.group_id = g.id
     JOIN users u ON u.id = gm.user_id AND u.status = 'active'
     LEFT JOIN (
       SELECT a.id AS assignment_id, a.reminded_at, a.user_id, a.due_at, a.completed_at, a.source, a.last_slide, d.title AS deck
       FROM training_assignments a
       JOIN training_decks t ON t.id = a.deck_id AND t.active = 1 AND t.archived_at IS NULL
       JOIN documents d ON d.id = t.document_id AND d.status = 'published' AND d.deleted_at IS NULL
     ) x ON x.user_id = u.id
     WHERE g.id = ANY($1)
     ORDER BY g.name, u.name, (x.completed_at IS NULL) DESC, x.due_at NULLS LAST, x.deck`,
    [groupIds]
  );
}

/** Every lead (deduped) with email + the groups they lead — weekly digest. */
export async function listTrainingDigestLeads(): Promise<
  { user_id: number; name: string; email: string; group_ids: number[] }[]
> {
  return q(
    `SELECT u.id AS user_id, u.name, u.email, array_agg(gl.group_id) AS group_ids
     FROM group_leads gl
     JOIN users u ON u.id = gl.user_id AND u.status = 'active' AND u.email <> ''
     GROUP BY u.id, u.name, u.email
     ORDER BY u.name`
  );
}

// --- Team policies for group leads (F4, 1.14.0) ---------------------------------
//
// The policy counterpart of teamTrainingRows: where the members of the
// groups a lead leads stand on the policies that ask them, scoped twice.
// First to what the member owes (an open or exempt row of a live policy,
// for an active account who can still read it, in its space or through a
// published handbook, ACK_DOC_VISIBILITY since 1.18.3: the roster's rows,
// a handbook-only member's carrying `asked_through_handbook`, and
// `via_handbook_title` when the viewer may see that handbook);
// then to what the VIEWER may read (readableSpaceIdsSql: the same predicate
// the weekly digest and the app use for a private space), applied in SQL so
// a hidden policy's title, dates and status never leave the database. A
// policy the member owes in a space the viewer cannot read counts once in
// `hidden_count`, repeated on each of that member's rows, so a page can say
// "and 2 policies you can't view" beside the name. Members with nothing to
// confirm still appear once, with assignment_id null.

export type TeamPolicyStatus = "confirmed" | "pending" | "overdue" | "exempt";

export interface TeamPolicyRow {
  group_id: number;
  group_name: string;
  user_id: number;
  user_name: string;
  username: string;
  /** Null for a member with no policy to confirm (one row, the other policy fields null). */
  assignment_id: number | null;
  document_id: number | null;
  title: string | null;
  space_id: number | null;
  status: TeamPolicyStatus | null;
  due_at: string | null;
  acknowledged_at: string | null;
  reminded_at: string | null;
  /** Policies this member owes in spaces the viewer cannot read (a count, never a title). */
  hidden_count: number;
  /**
   * The handbook through which the member is asked (1.18.3): its title when
   * the member cannot open the policy's space and reads it through a
   * published handbook, for the team view's "Through a handbook" tag; null
   * when they can open the space, on a member's empty row, and when the
   * VIEWER may not see that handbook (outside its audience, not managing
   * it: handbookSeenBySql), where `asked_through_handbook` alone says so.
   */
  via_handbook_title: string | null;
  /** The member is asked through a handbook (1.18.3), whether or not the viewer may see its title. */
  asked_through_handbook: boolean;
}

/**
 * Every member of the given groups × the policies that ask them which the
 * viewer may read (the group header's counts and the team page's rows).
 * `viewerId` is the lead or permission holder whose space scope filters
 * the rows. Ordered by group, then member, then the rows that need a hand
 * first (overdue, pending, exempt, confirmed; the soonest deadline first).
 */
export async function teamPolicyRows(groupIds: number[], viewerId: number): Promise<TeamPolicyRow[]> {
  if (!groupIds.length) return [];
  const readable = readableSpaceIdsSql("$2");
  const grace = "$3";
  return q<TeamPolicyRow>(
    `SELECT g.id AS group_id, g.name AS group_name, u.id AS user_id, u.name AS user_name, u.username,
            x.assignment_id, x.document_id, x.title, x.space_id, x.status, x.due_at, x.acknowledged_at, x.reminded_at,
            h.n AS hidden_count, x.via_handbook->>'title' AS via_handbook_title,
            (x.via_handbook IS NOT NULL) AS asked_through_handbook
     FROM groups g
     JOIN group_members gm ON gm.group_id = g.id
     JOIN users u ON u.id = gm.user_id AND u.status = 'active'
     CROSS JOIN LATERAL (
       SELECT COUNT(*)::int AS n
       FROM policy_assignments pa
       JOIN documents d ON d.id = pa.document_id
       JOIN spaces s ON s.id = d.space_id
       WHERE pa.user_id = u.id AND pa.removed_at IS NULL AND ${MY_POLICY_DOC} AND ${ACK_DOC_VISIBILITY}
         AND d.space_id NOT IN (${readable})
     ) h
     LEFT JOIN LATERAL (
       SELECT pa.id AS assignment_id, d.id AS document_id, d.title, d.space_id,
              pa.due_at, pa.reminded_at, cur.acknowledged_at,
              ${viaHandbookSeenSql("u.id", "$2")} AS via_handbook,
              CASE WHEN pa.exempt_at IS NOT NULL THEN 'exempt'
                   WHEN cur.acknowledged_at IS NOT NULL THEN 'confirmed'
                   WHEN ${paOverdueSql(grace)} THEN 'overdue'
                   ELSE 'pending' END AS status
       FROM policy_assignments pa
       JOIN documents d ON d.id = pa.document_id
       JOIN spaces s ON s.id = d.space_id
       LEFT JOIN LATERAL (
         SELECT a.acknowledged_at FROM acknowledgements a
         WHERE a.document_id = d.id AND a.user_id = u.id AND ${ACK_CURRENT_PA}
         ORDER BY a.acknowledged_at DESC, a.id DESC LIMIT 1
       ) cur ON true
       WHERE pa.user_id = u.id AND pa.removed_at IS NULL AND ${MY_POLICY_DOC} AND ${ACK_DOC_VISIBILITY}
         AND d.space_id IN (${readable})
     ) x ON true
     WHERE g.id = ANY($1::int[])
     ORDER BY g.name, g.id, u.name, u.id,
              CASE x.status WHEN 'overdue' THEN 0 WHEN 'pending' THEN 1 WHEN 'exempt' THEN 2 WHEN 'confirmed' THEN 3 ELSE 4 END,
              x.due_at ASC NULLS LAST, x.title, x.document_id`,
    [groupIds, viewerId, await workspaceOverdueGraceDays()]
  );
}

// --- Dashboard: Team compliance for directory managers (1.17.0) -----------------
//
// The home dashboard's Team compliance tile (components/dashboard/
// TeamComplianceTile): for a manager whose directory entry has direct
// reports mapped to accounts, how many of those reports hold a current
// confirmation of each policy that asks them. Same fragments as
// teamPolicyRows (an open, non-exempt row of an active account who reads
// the policy in its space or through a handbook; the current-ask
// confirmation; the viewer's readable spaces, so a private-space
// title never reaches a manager who cannot read it). The caller decides who
// counts as a report (lib/dashboard-people) and whether the viewer may see
// policy standing at all.

export interface ReportPolicyStanding {
  document_id: number;
  title: string;
  /** Reports the policy asks (open rows). */
  owed: number;
  /** Of those, how many hold a current confirmation. */
  confirmed: number;
  /** The names still to confirm, by name. */
  outstanding: string[];
}

/** The policies `reportIds` owe, fewest confirmed (by share) first, at most `limit`. */
export async function reportPolicyStanding(
  reportIds: number[],
  viewerId: number,
  limit = 3
): Promise<ReportPolicyStanding[]> {
  if (!reportIds.length) return [];
  return q<ReportPolicyStanding>(
    `SELECT d.id AS document_id, d.title,
            COUNT(*)::int AS owed,
            (COUNT(*) FILTER (WHERE cur.ok))::int AS confirmed,
            COALESCE(array_agg(COALESCE(NULLIF(u.name, ''), u.username) ORDER BY u.name, u.id)
                     FILTER (WHERE NOT cur.ok), '{}') AS outstanding
     FROM policy_assignments pa
     JOIN users u ON u.id = pa.user_id
     JOIN documents d ON d.id = pa.document_id
     JOIN spaces s ON s.id = d.space_id
     CROSS JOIN LATERAL (
       SELECT EXISTS (
         SELECT 1 FROM acknowledgements a
         WHERE a.document_id = d.id AND a.user_id = u.id AND ${ACK_CURRENT_PA}
       ) AS ok
     ) cur
     WHERE pa.user_id = ANY($1::int[]) AND ${PA_OWES} AND ${MY_POLICY_DOC} AND ${ACK_DOC_VISIBILITY}
       AND d.space_id IN (${readableSpaceIdsSql("$2")})
     GROUP BY d.id, d.title
     ORDER BY (COUNT(*) FILTER (WHERE cur.ok))::float / COUNT(*), COUNT(*) DESC, d.title, d.id
     LIMIT $3`,
    [reportIds, viewerId, limit]
  );
}

/** One open requirement a lead asked to remind, with everything the route decides on. */
export interface LeadRemindRow {
  assignment_id: number;
  user_id: number;
  user_name: string;
  document_id: number;
  title: string;
  space_id: number;
  due_at: string | null;
  reminded_at: string | null;
  /** The policy's remind_every_days as the cascade resolves it (policy, space, then the parameter). */
  remind_every_days: number;
  /** The member belongs to a group the leader leads. */
  leads: boolean;
  /** A confirmation stands against the current ask (nothing to remind). */
  confirmed: boolean;
  /** The row is exempt (nothing to remind). */
  exempt: boolean;
}

/**
 * The row behind POST /api/compliance/team { assignment_id } for one
 * leader: the open or exempt row of a live policy for an active account who
 * can read it (its space, or a published handbook: 1.18.3), in a space the
 * LEADER can read (a hidden policy reads
 * as absent: null, the route's 404), with whether the leader leads one of
 * the member's groups (else 403), whether there is anything left to remind
 * (confirmed / exempt: 400), when the person was last reminded and the
 * policy's cadence (remind_every_days resolved as the sweep resolves it;
 * `workspaceRemindEveryDays` is the workspace layer the caller read), so the
 * route's 429 is the per-row cadence and not the per-document hour.
 */
export async function leadMayRemind(
  assignmentId: number,
  leaderId: number,
  workspaceRemindEveryDays: number
): Promise<LeadRemindRow | null> {
  const rows = await q<LeadRemindRow>(
    `SELECT pa.id AS assignment_id, u.id AS user_id, u.name AS user_name, d.id AS document_id, d.title, d.space_id,
            pa.due_at, pa.reminded_at,
            ${CADENCE("remind_every_days", "$3")} AS remind_every_days,
            EXISTS (
              SELECT 1 FROM group_leads gl
              JOIN group_members gm ON gm.group_id = gl.group_id AND gm.user_id = u.id
              WHERE gl.user_id = $2
            ) AS leads,
            EXISTS (
              SELECT 1 FROM acknowledgements a
              WHERE a.document_id = d.id AND a.user_id = u.id AND ${ACK_CURRENT_PA}
            ) AS confirmed,
            (pa.exempt_at IS NOT NULL) AS exempt
     FROM policy_assignments pa
     JOIN documents d ON d.id = pa.document_id
     JOIN spaces s ON s.id = d.space_id
     JOIN users u ON u.id = pa.user_id AND u.status = 'active'
     LEFT JOIN policy_settings ps ON ps.document_id = d.id
     WHERE pa.id = $1 AND pa.removed_at IS NULL AND ${MY_POLICY_DOC} AND ${ACK_DOC_VISIBILITY}
       AND d.space_id IN (${readableSpaceIdsSql("$2")})`,
    [assignmentId, leaderId, workspaceRemindEveryDays]
  );
  return rows[0] ?? null;
}

// --- Remind everyone overdue (1.29.10, lib/remind-overdue) -----------------------
//
// Who a "Remind everyone overdue" reaches, and the claim that sends it. One
// row per person and policy (or training) that is overdue, with when they
// were last reminded and how often they may be: the caller tells the ones it
// may remind now from the ones it leaves out. `groupIds` keeps it to the
// members of those groups (a lead's), null is everyone; `viewerId` keeps
// policies to the spaces that person can read (a lead's), null is the
// program's own view. The claim tests everything again in the UPDATE that
// stamps the row, so two clicks, or a click and the hourly sweep, never
// remind the same person twice within the interval.

export interface OverdueReminderRow {
  assignment_id: number;
  user_id: number;
  user_name: string;
  /** The policy's document, or the training's deck. */
  item_id: number;
  title: string;
  due_at: string;
  reminded_at: string | null;
  /** Reminders are paused until then (a policy's snooze); null when not. */
  paused_until: string | null;
  every_days: number;
}

/** The overdue, unconfirmed rows; $1 grace, $2 the workspace's interval, $3 groups, $4 viewer. */
const OVERDUE_POLICY_FROM = `FROM policy_assignments pa
     JOIN documents d ON d.id = pa.document_id
     JOIN spaces s ON s.id = d.space_id
     JOIN users u ON u.id = pa.user_id AND u.status = 'active'
     LEFT JOIN policy_settings ps ON ps.document_id = d.id
     CROSS JOIN LATERAL (SELECT ${CADENCE("remind_every_days", "$2")} AS every_days) c
     WHERE ${SWEEP_POLICY} AND pa.removed_at IS NULL AND pa.exempt_at IS NULL
       AND pa.due_at IS NOT NULL AND ${paOverdueSql("$1")}
       AND ${SWEEP_UNCONFIRMED} AND ${ACK_DOC_VISIBILITY}
       AND ($3::int[] IS NULL OR EXISTS (
         SELECT 1 FROM group_members gm WHERE gm.group_id = ANY($3::int[]) AND gm.user_id = u.id))
       AND ($4::int IS NULL OR d.space_id IN (${readableSpaceIdsSql("$4::int")}))`;

export async function overduePolicyReminders(
  scope: { groupIds: number[] | null; viewerId: number | null },
  defaults: AckSweepDefaults
): Promise<OverdueReminderRow[]> {
  return q<OverdueReminderRow>(
    `SELECT pa.id AS assignment_id, u.id AS user_id, u.name AS user_name, d.id AS item_id, d.title,
            pa.due_at, pa.reminded_at, c.every_days,
            CASE WHEN pa.snoozed_until > now() THEN pa.snoozed_until END AS paused_until
     ${OVERDUE_POLICY_FROM}
     ORDER BY u.name, u.id, pa.due_at, pa.id`,
    [defaults.overdue_grace_days, defaults.remind_every_days, scope.groupIds, scope.viewerId]
  );
}

/** Stamp the rows that may be reminded now, and answer them. */
export async function claimOverduePolicyReminders(
  scope: { groupIds: number[] | null; viewerId: number | null },
  defaults: AckSweepDefaults
): Promise<{ assignment_id: number; user_id: number; document_id: number; title: string; due_at: string }[]> {
  return q(
    `WITH due AS (
       SELECT pa.id, d.title
       ${OVERDUE_POLICY_FROM}
         AND (pa.snoozed_until IS NULL OR pa.snoozed_until <= now())
         AND (pa.reminded_at IS NULL OR pa.reminded_at < now() - make_interval(days => c.every_days))
       ORDER BY pa.id
       FOR UPDATE OF pa SKIP LOCKED
     )
     UPDATE policy_assignments pa
     SET reminded_at = now(), reminder_count = pa.reminder_count + 1
     FROM due WHERE pa.id = due.id
     RETURNING pa.id AS assignment_id, pa.user_id, pa.document_id, due.title, pa.due_at`,
    [defaults.overdue_grace_days, defaults.remind_every_days, scope.groupIds, scope.viewerId]
  );
}

/** Open and late, on a deck people can still take; $1 groups. */
const OVERDUE_TRAINING_FROM = `FROM training_assignments a
     JOIN training_decks t ON t.id = a.deck_id AND t.active = 1 AND t.archived_at IS NULL
     JOIN documents d ON d.id = t.document_id AND d.status = 'published' AND d.deleted_at IS NULL
     JOIN users u ON u.id = a.user_id AND u.status = 'active'
     WHERE a.completed_at IS NULL AND a.due_at IS NOT NULL AND a.due_at < now()
       AND ($1::int[] IS NULL OR EXISTS (
         SELECT 1 FROM group_members gm WHERE gm.group_id = ANY($1::int[]) AND gm.user_id = u.id))`;

export async function overdueTrainingReminders(groupIds: number[] | null, everyDays: number): Promise<OverdueReminderRow[]> {
  return q<OverdueReminderRow>(
    `SELECT a.id AS assignment_id, u.id AS user_id, u.name AS user_name, t.id AS item_id, d.title,
            a.due_at, a.reminded_at, $2::int AS every_days, NULL::timestamptz AS paused_until
     ${OVERDUE_TRAINING_FROM}
     ORDER BY u.name, u.id, a.due_at, a.id`,
    [groupIds, everyDays]
  );
}

export interface ClaimedTrainingReminder {
  assignment_id: number;
  user_id: number;
  email: string;
  deck_id: number;
  document_id: number;
  title: string;
  due_at: string | null;
}

export async function claimOverdueTrainingReminders(groupIds: number[] | null, everyDays: number): Promise<ClaimedTrainingReminder[]> {
  return q<ClaimedTrainingReminder>(
    `WITH due AS (
       SELECT a.id, u.email, t.document_id, d.title
       ${OVERDUE_TRAINING_FROM}
         AND (a.reminded_at IS NULL OR a.reminded_at < now() - make_interval(days => $2::int))
       ORDER BY a.id
       FOR UPDATE OF a SKIP LOCKED
     )
     UPDATE training_assignments a SET reminded_at = now()
     FROM due WHERE a.id = due.id
     RETURNING a.id AS assignment_id, a.user_id, a.deck_id, a.due_at, due.email, due.document_id, due.title`,
    [groupIds, everyDays]
  );
}

/**
 * One training row for a lead's Remind (POST /api/training/team), the twin of
 * leadMayRemind: whether they lead one of the person's groups, whether there
 * is anything left to do, and when they were last reminded. Null when there
 * is no such open deck.
 */
export async function leadTrainingRow(
  assignmentId: number,
  leaderId: number
): Promise<(ClaimedTrainingReminder & { user_name: string; completed: boolean; leads: boolean; reminded_at: string | null }) | null> {
  if (!rowId(assignmentId)) return null;
  const r = await q<ClaimedTrainingReminder & { user_name: string; completed: boolean; leads: boolean; reminded_at: string | null }>(
    `SELECT a.id AS assignment_id, u.id AS user_id, u.name AS user_name, u.email, t.id AS deck_id, t.document_id, d.title,
            a.due_at, a.reminded_at, (a.completed_at IS NOT NULL) AS completed,
            EXISTS (SELECT 1 FROM group_leads gl
                    JOIN group_members gm ON gm.group_id = gl.group_id AND gm.user_id = u.id
                    WHERE gl.user_id = $2) AS leads
     FROM training_assignments a
     JOIN training_decks t ON t.id = a.deck_id AND t.active = 1 AND t.archived_at IS NULL
     JOIN documents d ON d.id = t.document_id AND d.status = 'published' AND d.deleted_at IS NULL
     JOIN users u ON u.id = a.user_id AND u.status = 'active'
     WHERE a.id = $1`,
    [assignmentId, leaderId]
  );
  return r[0] ?? null;
}

/** Stamp one open row unless it was reminded within the interval; false when it was. */
export async function claimTrainingReminder(assignmentId: number, everyDays: number): Promise<boolean> {
  const r = await q<{ id: number }>(
    `UPDATE training_assignments SET reminded_at = now()
     WHERE id = $1 AND completed_at IS NULL
       AND (reminded_at IS NULL OR reminded_at < now() - make_interval(days => $2::int))
     RETURNING id`,
    [assignmentId, everyDays]
  );
  return r.length > 0;
}

/** About how long each document takes to read, in minutes (1.29.10, My to-dos). */
export async function readingMinutes(ids: number[]): Promise<Map<number, number>> {
  if (!ids.length) return new Map();
  // 1,100 characters is about 200 words.
  const r = await q<{ id: number; minutes: number }>(
    `SELECT id, GREATEST(1, ROUND(length(content) / 1100.0))::int AS minutes FROM documents WHERE id = ANY($1::int[])`,
    [ids]
  );
  return new Map(r.map((x) => [x.id, x.minutes]));
}

// --- Quick links (external shortcuts launchpad) ----------------------------------

export interface LinkCategory {
  id: number;
  name: string;
  position: number;
  created_at: string;
}

export interface QuickLink {
  id: number;
  category_id: number | null;
  title: string;
  url: string;
  description: string;
  /** favicon = cached site icon; brand = workspace logo; custom = uploaded image. */
  icon_type: "favicon" | "brand" | "custom";
  icon_file: string | null;
  icon_mime: string | null;
  position: number;
  created_at: string;
  /** 1 = featured on everyone's dashboard Quick links (1.17.0). */
  dashboard_featured: number;
  /** 1 = shown on the sign-in page; only ever set on an unrestricted link (1.17.0). */
  signin: number;
}

export async function listLinkCategories(): Promise<LinkCategory[]> {
  return q("SELECT * FROM link_categories ORDER BY position, name");
}

export async function createLinkCategory(name: string): Promise<LinkCategory> {
  const max = (
    await q<{ m: number }>("SELECT COALESCE(MAX(position), 0)::int AS m FROM link_categories")
  )[0].m;
  return (
    await q<LinkCategory>(
      "INSERT INTO link_categories (name, position) VALUES ($1,$2) RETURNING *",
      [name.trim().slice(0, 60), max + 1]
    )
  )[0];
}

export async function updateLinkCategory(
  id: number,
  patch: { name?: string; position?: number }
): Promise<void> {
  if (patch.name !== undefined) {
    await q("UPDATE link_categories SET name = $1 WHERE id = $2", [
      patch.name.trim().slice(0, 60),
      id,
    ]);
  }
  if (patch.position !== undefined) {
    await q("UPDATE link_categories SET position = $1 WHERE id = $2", [patch.position, id]);
  }
}

/** Delete a category; its links stay (category_id becomes NULL → "General"). */
export async function deleteLinkCategory(id: number): Promise<boolean> {
  const res = await pool().query("DELETE FROM link_categories WHERE id = $1", [id]);
  return (res.rowCount ?? 0) > 0;
}

export async function getLink(id: number): Promise<QuickLink | undefined> {
  return (await q<QuickLink>("SELECT * FROM links WHERE id = $1", [id]))[0];
}

/**
 * Links the user may see: unrestricted ones (no link_groups rows) plus those
 * granted to one of their groups. Admins pass "all" and see everything.
 */
export async function listLinksVisibleTo(who: number | "all"): Promise<QuickLink[]> {
  if (who === "all") return q("SELECT * FROM links ORDER BY position, title");
  return q(
    `SELECT l.* FROM links l
     WHERE NOT EXISTS (SELECT 1 FROM link_groups lg WHERE lg.link_id = l.id)
        OR EXISTS (SELECT 1 FROM link_groups lg
                     JOIN group_members gm ON gm.group_id = lg.group_id
                   WHERE lg.link_id = l.id AND gm.user_id = $1)
     ORDER BY l.position, l.title`,
    [who]
  );
}

/** Whether a specific link is visible to the user (icon serving). */
export async function linkVisibleTo(linkId: number, userId: number): Promise<boolean> {
  const rows = await q<{ ok: boolean }>(
    `SELECT (NOT EXISTS (SELECT 1 FROM link_groups lg WHERE lg.link_id = $1)
         OR EXISTS (SELECT 1 FROM link_groups lg
                      JOIN group_members gm ON gm.group_id = lg.group_id
                    WHERE lg.link_id = $1 AND gm.user_id = $2)) AS ok`,
    [linkId, userId]
  );
  return rows[0]?.ok ?? false;
}

export async function createLink(input: {
  category_id: number | null;
  title: string;
  url: string;
  description: string;
  icon_type: QuickLink["icon_type"];
  icon_file?: string | null;
  icon_mime?: string | null;
}): Promise<QuickLink> {
  const max = (
    await q<{ m: number }>("SELECT COALESCE(MAX(position), 0)::int AS m FROM links")
  )[0].m;
  return (
    await q<QuickLink>(
      `INSERT INTO links (category_id, title, url, description, icon_type, icon_file, icon_mime, position)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [
        input.category_id,
        input.title.trim().slice(0, 120),
        input.url.trim().slice(0, 2000),
        input.description.trim().slice(0, 300),
        input.icon_type,
        input.icon_file ?? null,
        input.icon_mime ?? null,
        max + 1,
      ]
    )
  )[0];
}

export async function updateLink(
  id: number,
  patch: Partial<{
    category_id: number | null;
    title: string;
    url: string;
    description: string;
    icon_type: QuickLink["icon_type"];
    icon_file: string | null;
    icon_mime: string | null;
    position: number;
    dashboard_featured: boolean;
    signin: boolean;
  }>
): Promise<QuickLink | undefined> {
  const sets: string[] = [];
  const vals: unknown[] = [];
  const push = (col: string, v: unknown) => {
    vals.push(v);
    sets.push(`${col} = $${vals.length}`);
  };
  if (patch.category_id !== undefined) push("category_id", patch.category_id);
  if (patch.title !== undefined) push("title", patch.title.trim().slice(0, 120));
  if (patch.url !== undefined) push("url", patch.url.trim().slice(0, 2000));
  if (patch.description !== undefined) push("description", patch.description.trim().slice(0, 300));
  if (patch.icon_type !== undefined) push("icon_type", patch.icon_type);
  if (patch.icon_file !== undefined) push("icon_file", patch.icon_file);
  if (patch.icon_mime !== undefined) push("icon_mime", patch.icon_mime);
  if (patch.position !== undefined) push("position", patch.position);
  if (patch.dashboard_featured !== undefined) push("dashboard_featured", patch.dashboard_featured ? 1 : 0);
  if (patch.signin !== undefined) push("signin", patch.signin ? 1 : 0);
  if (!sets.length) return getLink(id);
  vals.push(id);
  return (
    await q<QuickLink>(`UPDATE links SET ${sets.join(", ")} WHERE id = $${vals.length} RETURNING *`, vals)
  )[0];
}

/** Delete a link; returns the row so callers can clean up its icon file. */
export async function deleteLink(id: number): Promise<QuickLink | undefined> {
  return (await q<QuickLink>("DELETE FROM links WHERE id = $1 RETURNING *", [id]))[0];
}

export async function getLinkGroupIds(linkId: number): Promise<number[]> {
  return (
    await q<{ group_id: number }>("SELECT group_id FROM link_groups WHERE link_id = $1", [linkId])
  ).map((r) => r.group_id);
}

/** link_id → granted group ids for the whole workspace (admin UI). */
export async function listAllLinkGroups(): Promise<Record<number, number[]>> {
  const rows = await q<{ link_id: number; group_id: number }>(
    "SELECT link_id, group_id FROM link_groups ORDER BY link_id"
  );
  const map: Record<number, number[]> = {};
  for (const r of rows) (map[r.link_id] ??= []).push(r.group_id);
  return map;
}

export async function setLinkGroups(linkId: number, groupIds: number[]): Promise<void> {
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM link_groups WHERE link_id = $1", [linkId]);
    for (const gid of groupIds) {
      await client.query(
        "INSERT INTO link_groups (link_id, group_id) VALUES ($1,$2) ON CONFLICT DO NOTHING",
        [linkId, gid]
      );
    }
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

// --- Quick links 1.17.0: clicks, sign-in links, personal pins --------------------

/** Record one click on a curated link (user NULL: a click on the sign-in page). */
export async function recordLinkClick(linkId: number, userId: number | null): Promise<void> {
  await q("INSERT INTO link_clicks (link_id, user_id) VALUES ($1, $2)", [linkId, userId]);
}

/** link_id → clicks over the last `days` days, workspace-wide (admin counts). */
export async function linkClickCounts(days = 30): Promise<Record<number, number>> {
  const rows = await q<{ link_id: number; n: number }>(
    `SELECT link_id, COUNT(*)::int AS n FROM link_clicks
     WHERE clicked_at > now() - ($1 * interval '1 day')
     GROUP BY link_id`,
    [days]
  );
  const map: Record<number, number> = {};
  for (const r of rows) map[r.link_id] = r.n;
  return map;
}

/**
 * Links ranked over the last `days` days, most first, ties to the most
 * recent click: one person's clicks (userId), or for the whole workspace
 * (null) the number of different people who clicked, so one person's
 * repeated clicks cannot lift a link for everyone. The caller filters to
 * visible links.
 */
export async function rankedLinkClicks(
  userId: number | null,
  days = 30
): Promise<{ link_id: number; n: number }[]> {
  if (userId === null) {
    return q(
      `SELECT link_id, COUNT(DISTINCT user_id)::int AS n FROM link_clicks
       WHERE clicked_at > now() - ($1 * interval '1 day') AND user_id IS NOT NULL
       GROUP BY link_id
       ORDER BY COUNT(DISTINCT user_id) DESC, MAX(clicked_at) DESC, link_id`,
      [days]
    );
  }
  return q(
    `SELECT link_id, COUNT(*)::int AS n FROM link_clicks
     WHERE clicked_at > now() - ($1 * interval '1 day') AND user_id = $2
     GROUP BY link_id
     ORDER BY COUNT(*) DESC, MAX(clicked_at) DESC, link_id`,
    [days, userId]
  );
}

/**
 * The sign-in page's links: flagged and unrestricted (a link restricted to
 * groups never shows before sign-in, whatever its flag says), by position.
 */
export async function listSignInLinkRows(limit = 8): Promise<QuickLink[]> {
  return q(
    `SELECT l.* FROM links l
     WHERE l.signin = 1
       AND NOT EXISTS (SELECT 1 FROM link_groups lg WHERE lg.link_id = l.id)
     ORDER BY l.position, l.title
     LIMIT $1`,
    [limit]
  );
}

/** Whether a link may be served before sign-in (its icon, its click beacon). */
export async function linkIsPublicSignIn(linkId: number): Promise<boolean> {
  const rows = await q<{ ok: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM links l
       WHERE l.id = $1 AND l.signin = 1
         AND NOT EXISTS (SELECT 1 FROM link_groups lg WHERE lg.link_id = l.id)) AS ok`,
    [linkId]
  );
  return rows[0]?.ok ?? false;
}

export interface UserQuickLinkRow {
  id: number;
  user_id: number;
  /** A curated link, or NULL for the person's own title + URL. */
  link_id: number | null;
  title: string;
  url: string;
  position: number;
  created_at: string;
}

/** Most pins one person may keep on their dashboard. */
export const MAX_USER_QUICK_LINKS = 12;

export async function listUserQuickLinks(userId: number): Promise<UserQuickLinkRow[]> {
  return q(
    "SELECT * FROM user_quick_links WHERE user_id = $1 ORDER BY position, id",
    [userId]
  );
}

/**
 * Pin a curated link or an own link at the end of the person's list. Returns
 * null when the list is full; pinning a curated link twice returns the
 * existing pin. The count and insert share a lock on the person's row, so two
 * tabs cannot both take the twelfth place.
 */
export async function addUserQuickLink(
  userId: number,
  pin: { linkId: number } | { title: string; url: string },
  /** Admins see every link; for anyone else a pin whose link they can no
   *  longer see (restricted since) is hidden from them, so it must not hold
   *  one of their slots either. */
  seesAllLinks = false
): Promise<UserQuickLinkRow | null> {
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT id FROM users WHERE id = $1 FOR UPDATE", [userId]);
    if ("linkId" in pin) {
      const existing = await client.query<UserQuickLinkRow>(
        "SELECT * FROM user_quick_links WHERE user_id = $1 AND link_id = $2",
        [userId, pin.linkId]
      );
      if (existing.rows[0]) {
        await client.query("COMMIT");
        return existing.rows[0];
      }
    }
    const stats = await client.query<{ n: number; m: number }>(
      `SELECT COUNT(*) FILTER (
                WHERE $2::boolean OR q.link_id IS NULL
                   OR NOT EXISTS (SELECT 1 FROM link_groups lg WHERE lg.link_id = q.link_id)
                   OR EXISTS (SELECT 1 FROM link_groups lg
                                JOIN group_members gm ON gm.group_id = lg.group_id
                              WHERE lg.link_id = q.link_id AND gm.user_id = q.user_id)
              )::int AS n,
              COALESCE(MAX(q.position), 0)::int AS m
         FROM user_quick_links q WHERE q.user_id = $1`,
      [userId, seesAllLinks]
    );
    if (stats.rows[0].n >= MAX_USER_QUICK_LINKS) {
      await client.query("ROLLBACK");
      return null;
    }
    const row = await client.query<UserQuickLinkRow>(
      `INSERT INTO user_quick_links (user_id, link_id, title, url, position)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      "linkId" in pin
        ? [userId, pin.linkId, "", "", stats.rows[0].m + 1]
        : [userId, null, pin.title.trim().slice(0, 60), pin.url.trim().slice(0, 2000), stats.rows[0].m + 1]
    );
    await client.query("COMMIT");
    return row.rows[0];
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/** Remove one of the person's own pins; false when it is not theirs. */
export async function deleteUserQuickLink(userId: number, pinId: number): Promise<boolean> {
  const res = await pool().query("DELETE FROM user_quick_links WHERE id = $1 AND user_id = $2", [
    pinId,
    userId,
  ]);
  return (res.rowCount ?? 0) > 0;
}

/**
 * Put the person's pins in the given order. Ids that are not theirs are
 * ignored; pins left out keep their relative order after the listed ones.
 */
export async function reorderUserQuickLinks(userId: number, pinIds: number[]): Promise<void> {
  const current = await listUserQuickLinks(userId);
  const mine = new Set(current.map((p) => p.id));
  const listed = [...new Set(pinIds)].filter((id) => mine.has(id));
  const order = [...listed, ...current.map((p) => p.id).filter((id) => !listed.includes(id))];
  if (!order.length) return;
  await q(
    `UPDATE user_quick_links u SET position = o.pos
     FROM unnest($2::int[]) WITH ORDINALITY AS o(id, pos)
     WHERE u.id = o.id AND u.user_id = $1`,
    [userId, order]
  );
}

// --- Document comments (0.38) -----------------------------------------------------

export interface DocComment {
  id: number;
  document_id: number;
  user_id: number | null;
  author_name: string;
  body: string;
  created_at: string;
  /** When its author last changed the words (1.29.3); null when they never did. */
  edited_at: string | null;
  deleted_at: string | null;
  deleted_by: string;
  /** Users @mentioned in this comment (for highlighting + notifications). */
  mentions: { id: number; name: string }[];
}

/**
 * Comments for a document, oldest first. Deleted comments come back with an
 * EMPTY body (the content never leaves the server again) plus who removed
 * them, so the thread keeps its shape.
 */
export async function listDocComments(documentId: number): Promise<DocComment[]> {
  return q(
    `SELECT c.id, c.document_id, c.user_id, c.author_name,
       CASE WHEN c.deleted_at IS NULL THEN c.body ELSE '' END AS body,
       c.created_at, c.edited_at, c.deleted_at, c.deleted_by,
       COALESCE(
         (SELECT json_agg(json_build_object('id', u.id, 'name', u.name) ORDER BY u.name)
            FROM doc_comment_mentions m JOIN users u ON u.id = m.user_id
           WHERE m.comment_id = c.id),
         '[]'::json
       ) AS mentions
     FROM doc_comments c
     WHERE c.document_id = $1
     ORDER BY c.created_at ASC, c.id ASC
     LIMIT 500`,
    [documentId]
  );
}

export async function createDocComment(input: {
  document_id: number;
  user_id: number;
  author_name: string;
  body: string;
  mention_user_ids: number[];
}): Promise<DocComment> {
  const row = (
    await q<Omit<DocComment, "mentions">>(
      `INSERT INTO doc_comments (document_id, user_id, author_name, body)
       VALUES ($1,$2,$3,$4) RETURNING *`,
      [input.document_id, input.user_id, input.author_name.slice(0, 100), input.body]
    )
  )[0];
  let mentions: DocComment["mentions"] = [];
  if (input.mention_user_ids.length > 0) {
    mentions = await q(
      `INSERT INTO doc_comment_mentions (comment_id, user_id)
       SELECT $1, u.id FROM users u WHERE u.id = ANY($2) AND u.status = 'active'
       ON CONFLICT DO NOTHING
       RETURNING user_id AS id, (SELECT name FROM users WHERE id = user_id) AS name`,
      [row.id, input.mention_user_ids]
    );
  }
  return { ...row, mentions };
}

export async function getDocComment(
  id: number
): Promise<(Omit<DocComment, "mentions"> & { space_id: number }) | undefined> {
  return (
    await q<Omit<DocComment, "mentions"> & { space_id: number }>(
      `SELECT c.*, d.space_id FROM doc_comments c
       JOIN documents d ON d.id = c.document_id WHERE c.id = $1`,
      [id]
    )
  )[0];
}

/**
 * Its author's new words (1.29.3), and the people newly mentioned in them.
 * A mention stays on record once made, also when an edit takes the name out
 * of the text: naming somebody again doesn't tell them twice. Undefined when
 * the comment is gone, or isn't this person's.
 */
export async function updateDocComment(
  id: number,
  userId: number,
  body: string,
  mentionUserIds: number[]
): Promise<{ comment: DocComment; added: number[] } | undefined> {
  const changed = await q<{ document_id: number }>(
    `UPDATE doc_comments SET body = $3, edited_at = CASE WHEN body = $3 THEN edited_at ELSE now() END
     WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL RETURNING document_id`,
    [id, userId, body]
  );
  if (!changed[0]) return undefined;
  const added = mentionUserIds.length
    ? await q<{ user_id: number }>(
        `INSERT INTO doc_comment_mentions (comment_id, user_id)
         SELECT $1, u.id FROM users u WHERE u.id = ANY($2) AND u.status = 'active'
         ON CONFLICT DO NOTHING RETURNING user_id`,
        [id, mentionUserIds]
      )
    : [];
  const comment = (
    await q<DocComment>(
      `SELECT c.id, c.document_id, c.user_id, c.author_name, c.body, c.created_at, c.edited_at, c.deleted_at, c.deleted_by,
              COALESCE((SELECT json_agg(json_build_object('id', u.id, 'name', u.name) ORDER BY u.name)
                          FROM doc_comment_mentions m JOIN users u ON u.id = m.user_id WHERE m.comment_id = c.id), '[]'::json) AS mentions
         FROM doc_comments c WHERE c.id = $1`,
      [id]
    )
  )[0];
  return comment ? { comment, added: added.map((r) => r.user_id) } : undefined;
}

/** Soft delete: clears nothing in the row but marks it removed; the body is
 * filtered out at read time. Idempotent. */
export async function softDeleteDocComment(id: number, byLabel: string): Promise<boolean> {
  const res = await pool().query(
    `UPDATE doc_comments SET deleted_at = now(), deleted_by = $2
     WHERE id = $1 AND deleted_at IS NULL`,
    [id, byLabel.slice(0, 100)]
  );
  return (res.rowCount ?? 0) > 0;
}

/** Mention notification targets: active users among the given ids. */
export async function getMentionTargets(
  ids: number[]
): Promise<{ id: number; name: string; email: string; email_notifications: number }[]> {
  if (ids.length === 0) return [];
  return q(
    `SELECT id, name, email, email_notifications FROM users
     WHERE id = ANY($1) AND status = 'active'`,
    [ids]
  );
}

/** Active users a comment can @mention (any signed-in user may look this up). */
export async function listMentionableUsers(): Promise<{ id: number; name: string; username: string }[]> {
  return q(
    `SELECT id, name, username FROM users WHERE status = 'active' ORDER BY name, username`
  );
}

// --- Organization announcements ---------------------------------------------------

export interface Announcement {
  id: number;
  title: string;
  body: string;
  level: "info" | "warning" | "critical";
  author_name: string;
  created_by: number | null;
  created_at: string;
  expires_at: string | null;
  archived_at: string | null;
  /** When set, only this user sees it (mention notifications). */
  target_user_id: number | null;
  /** Optional link rendered as a button on the dashboard block. */
  link: string;
  /** Who it is for (1.29.11): 'all', or 'groups' (announcement_groups). */
  audience: "all" | "groups";
  /** 'scheduled' until publish_at, then 'posted' (lib/announcements). */
  state: "scheduled" | "posted";
  publish_at: string | null;
  /** When it went live; null on a row from before 1.29.11 (created_at then) and while it is scheduled. */
  posted_at: string | null;
  edited_at: string | null;
  edited_by_name: string;
  version: number;
  send_email: boolean;
  send_webhooks: boolean;
  mail_state: "" | "due" | "sending" | "done";
}

/**
 * Who may read an announcement (1.29.11): the dashboard, News, its own page
 * and a dismissal all ask this. A posted one that wasn't taken down, for
 * everyone or for a group the person is in now; the groups gone, nobody.
 */
export const announcementReadersSql = (a: string, userExpr: string): string =>
  `(${a}.state = 'posted' AND ${a}.archived_at IS NULL AND CASE
      WHEN ${a}.target_user_id IS NOT NULL THEN ${a}.target_user_id = ${userExpr}
      WHEN ${a}.audience = 'all' THEN true
      ELSE EXISTS (SELECT 1 FROM announcement_groups ag JOIN group_members agm ON agm.group_id = ag.group_id
                    WHERE ag.announcement_id = ${a}.id AND agm.user_id = ${userExpr}) END)`;

/** The person is in one of the groups a newsletter goes to (group_ids is a list of ids with commas). */
export const inNewsletterGroupsSql = (n: string, userExpr: string): string =>
  `EXISTS (SELECT 1 FROM group_members ngm WHERE ngm.user_id = ${userExpr} AND strpos(',' || ${n}.group_ids || ',', ',' || ngm.group_id || ',') > 0)`;

/** Who may open a sent newsletter: the people it went to. One sent before 1.29.11 was open to everyone signed in, and stays so. */
export const newsletterReadersSql = (n: string, userExpr: string): string =>
  `(${n}.status = 'sent' AND (${n}.readers <> 'groups' OR ${inNewsletterGroupsSql(n, userExpr)}))`;

/** Live announcements for a user's dashboard (not expired/archived/dismissed). */
export async function listActiveAnnouncementsFor(userId: number): Promise<Announcement[]> {
  return q(
    `SELECT a.* FROM announcements a
     WHERE ${announcementReadersSql("a", "$1::int")}
       AND (a.expires_at IS NULL OR a.expires_at > now())
       AND NOT EXISTS (
         SELECT 1 FROM announcement_dismissals d
         WHERE d.announcement_id = a.id AND d.user_id = $1
       )
     ORDER BY COALESCE(a.posted_at, a.created_at) DESC
     LIMIT 10`,
    [userId]
  );
}

/** Per-user dismiss (idempotent). False for one this person can't read. */
export async function dismissAnnouncement(id: number, userId: number): Promise<boolean> {
  if (!rowId(id)) return false;
  const seen = await q(`SELECT 1 FROM announcements a WHERE a.id = $1 AND ${announcementReadersSql("a", "$2::int")}`, [id, userId]);
  if (!seen.length) return false;
  await q("INSERT INTO announcement_dismissals (announcement_id, user_id) SELECT id, $2 FROM announcements WHERE id = $1 ON CONFLICT DO NOTHING", [id, userId]);
  return true;
}

/** Undo of a dismiss (1.29.0): on this person's dashboard again. */
export async function undismissAnnouncement(id: number, userId: number): Promise<void> {
  if (!rowId(id)) return;
  await q("DELETE FROM announcement_dismissals WHERE announcement_id = $1 AND user_id = $2", [id, userId]);
}

/**
 * Email recipients for an announcement: every active account with an email,
 * or only members of the given groups. Deduplicated.
 */
export async function listAnnouncementRecipients(
  groupIds: number[] | "all"
): Promise<{ email: string; name: string }[]> {
  if (groupIds === "all") {
    return q(
      `SELECT DISTINCT email, name FROM users
       WHERE status = 'active' AND email <> '' ORDER BY email`
    );
  }
  if (groupIds.length === 0) return [];
  return q(
    `SELECT DISTINCT u.email, u.name FROM users u
     JOIN group_members gm ON gm.user_id = u.id
     WHERE gm.group_id = ANY($1) AND u.status = 'active' AND u.email <> ''
     ORDER BY u.email`,
    [groupIds]
  );
}

// --- Newsletters -------------------------------------------------------------------

export type NewsletterStatus = "draft" | "in_review" | "changes_requested" | "approved" | "sent";

export const NEWSLETTER_STATUSES: NewsletterStatus[] = [
  "draft",
  "in_review",
  "changes_requested",
  "approved",
  "sent",
];

export interface Newsletter {
  id: number;
  subject: string;
  body: string;
  author_name: string;
  created_by: number | null;
  audience: string;
  sent_count: number;
  status: NewsletterStatus;
  /** Planned recipients: 'all' or 'groups' (group_ids holds the ids). */
  mode: string;
  group_ids: string;
  created_at: string;
  updated_at: string;
  sent_at: string | null;
  /** When set (status approved), the sweeper sends it at this time. */
  scheduled_at: string | null;
  scheduled_origin: string;
  /** Sender override from the admin-curated list; '' = SMTP default. */
  from_address: string;
  /** Space that receives an archive document on send; null = no archive. */
  archive_space_id: number | null;
  /** Who may open it once it is sent (1.29.11): 'groups' when it went to chosen groups. */
  readers: string;
}

/** A list of ids as the group_ids column keeps it: whole ids only, never one cut in half. */
const idList = (csv: string): string => csv.split(",").map(Number).filter(rowId).slice(0, 500).join(",");

export interface NewsletterComment {
  id: number;
  newsletter_id: number;
  user_id: number | null;
  author_name: string;
  body: string;
  /** comment | submitted | changes_requested | approved | sent — events share the thread. */
  kind: string;
  created_at: string;
}

export async function createNewsletterDraft(input: {
  subject: string;
  body: string;
  author_name: string;
  created_by: number;
  mode: string;
  group_ids: string;
}): Promise<Newsletter> {
  return (
    await q<Newsletter>(
      `INSERT INTO newsletters (subject, body, author_name, created_by, status, mode, group_ids)
       VALUES ($1,$2,$3,$4,'draft',$5,$6) RETURNING *`,
      [
        input.subject.trim().slice(0, 200),
        input.body.slice(0, 100_000),
        input.author_name.slice(0, 100),
        input.created_by,
        input.mode === "groups" ? "groups" : "all",
        idList(input.group_ids),
      ]
    )
  )[0];
}

export async function getNewsletter(id: number): Promise<Newsletter | undefined> {
  if (!rowId(id)) return undefined;
  return (await q<Newsletter>("SELECT * FROM newsletters WHERE id = $1", [id]))[0];
}

/** The people a sent newsletter went to may read it (newsletterReadersSql). */
export async function newsletterIsFor(id: number, userId: number): Promise<boolean> {
  return (await q(`SELECT 1 FROM newsletters n WHERE n.id = $1 AND ${newsletterReadersSql("n", "$2::int")}`, [id, userId])).length > 0;
}

/**
 * Newsletters visible to a user: everything for admins/approvers (seeAll),
 * otherwise their own and the sent ones they may read. Capped, newest
 * activity first.
 */
export async function listNewslettersFor(userId: number, seeAll: boolean): Promise<Newsletter[]> {
  if (seeAll) {
    return q("SELECT * FROM newsletters ORDER BY updated_at DESC LIMIT 100");
  }
  return q(
    `SELECT n.* FROM newsletters n WHERE n.created_by = $1 OR ${newsletterReadersSql("n", "$1::int")}
     ORDER BY n.updated_at DESC LIMIT 100`,
    [userId]
  );
}

export async function updateNewsletterContent(
  id: number,
  input: {
    subject: string;
    body: string;
    mode: string;
    group_ids: string;
    from_address: string;
    archive_space_id: number | null;
  },
  /** The updated_at this edit started from: nothing is written when someone saved since. */
  baseUpdatedAt: string | null = null
): Promise<Newsletter | undefined> {
  return (
    await q<Newsletter>(
      `UPDATE newsletters SET subject = $2, body = $3, mode = $4, group_ids = $5,
       from_address = $6, archive_space_id = $7, updated_at = now()
       WHERE id = $1
         AND ($8::timestamptz IS NULL OR date_trunc('milliseconds', updated_at) = date_trunc('milliseconds', $8::timestamptz))
       RETURNING *`,
      [
        id,
        input.subject.trim().slice(0, 200),
        input.body.slice(0, 100_000),
        input.mode === "groups" ? "groups" : "all",
        idList(input.group_ids),
        input.from_address.slice(0, 200),
        input.archive_space_id,
        baseUpdatedAt,
      ]
    )
  )[0];
}

/**
 * Move a newsletter on. `when` (1.29.11) makes the step count once: only from
 * these statuses, and only while its text is what the person had in front of
 * them; undefined when it moved meanwhile.
 */
export async function setNewsletterStatus(
  id: number,
  status: NewsletterStatus,
  when: { from?: NewsletterStatus[]; baseUpdatedAt?: string | null } = {}
): Promise<Newsletter | undefined> {
  return (
    await q<Newsletter>(
      `UPDATE newsletters SET status = $2, updated_at = now() WHERE id = $1
         AND ($3::text[] IS NULL OR status = ANY($3::text[]))
         AND ($4::timestamptz IS NULL OR date_trunc('milliseconds', updated_at) = date_trunc('milliseconds', $4::timestamptz))
       RETURNING *`,
      [id, status, when.from ?? null, when.baseUpdatedAt ?? null]
    )
  )[0];
}

/** Stamp a newsletter as sent with the final audience + recipient count. */
export async function markNewsletterSent(
  id: number,
  audience: string,
  sentCount: number
): Promise<void> {
  await q(
    `UPDATE newsletters SET status = 'sent', audience = $2, sent_count = $3,
     readers = CASE WHEN mode = 'groups' THEN 'groups' ELSE 'all' END,
     sent_at = now(), updated_at = now(), scheduled_at = NULL WHERE id = $1`,
    [id, audience.slice(0, 300), sentCount]
  );
}

export async function deleteNewsletter(id: number): Promise<void> {
  await q("DELETE FROM newsletters WHERE id = $1", [id]);
}

/** Per-newsletter approver override; empty = the whole approver pool may act. */
export async function getNewsletterApproverIds(newsletterId: number): Promise<number[]> {
  const rows = await q<{ user_id: number }>(
    "SELECT user_id FROM newsletter_approvers WHERE newsletter_id = $1 ORDER BY user_id",
    [newsletterId]
  );
  return rows.map((r) => r.user_id);
}

export async function setNewsletterApprovers(newsletterId: number, userIds: number[]): Promise<void> {
  await q("DELETE FROM newsletter_approvers WHERE newsletter_id = $1", [newsletterId]);
  for (const uid of [...new Set(userIds)]) {
    await q(
      `INSERT INTO newsletter_approvers (newsletter_id, user_id)
       VALUES ($1,$2) ON CONFLICT DO NOTHING`,
      [newsletterId, uid]
    );
  }
}

export async function addNewsletterComment(input: {
  newsletter_id: number;
  /** null for system events (the schedule sweeper). */
  user_id: number | null;
  author_name: string;
  body: string;
  kind: string;
}): Promise<NewsletterComment> {
  return (
    await q<NewsletterComment>(
      `INSERT INTO newsletter_comments (newsletter_id, user_id, author_name, body, kind)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [
        input.newsletter_id,
        input.user_id,
        input.author_name.slice(0, 100),
        input.body.slice(0, 10_000),
        input.kind.slice(0, 30),
      ]
    )
  )[0];
}

export async function listNewsletterComments(newsletterId: number): Promise<NewsletterComment[]> {
  return q(
    "SELECT * FROM newsletter_comments WHERE newsletter_id = $1 ORDER BY created_at ASC, id ASC LIMIT 500",
    [newsletterId]
  );
}

/** Active people holding `newsletter.decide` — the newsletter review audience. */
export async function listNewsletterApproverPool(): Promise<
  { id: number; name: string; email: string }[]
> {
  return q(
    `SELECT u.id, u.name, u.email FROM users u
      WHERE u.status = 'active' AND ${HOLDS_GLOBALLY("newsletter.decide", "u.id")}
      ORDER BY u.name`
  );
}

/**
 * Set someone's newsletter capability.
 *
 * Since 0.94 the assignment is what decides; the column is kept in step so the
 * people list still reads it, a downgrade to 0.93 still works, and the
 * break-glass path has something to fall back on. Both move together, in one
 * transaction, for the same reason the ladder has a trigger: two stores that
 * can disagree eventually will.
 */
export async function setUserNewsletterRole(userId: number, role: string): Promise<void> {
  const value = role === "contributor" || role === "approver" ? role : "none";
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    await client.query("UPDATE users SET newsletter_role = $2 WHERE id = $1", [userId, value]);
    await client.query(
      `DELETE FROM role_assignments ra USING roles r
        WHERE ra.role_id = r.id AND r.key IN ('newsletter-contributor','newsletter-approver')
          AND ra.user_id = $1 AND ra.scope_type = 'global'`,
      [userId]
    );
    if (value !== "none") {
      await client.query(
        `INSERT INTO role_assignments (role_id, user_id, scope_type)
         SELECT r.id, $1, 'global' FROM roles r WHERE r.key = $2 ON CONFLICT DO NOTHING`,
        [userId, `newsletter-${value}`]
      );
    }
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

/** Set (or clear, with null) the send time of an approved newsletter. */
export async function setNewsletterSchedule(
  id: number,
  at: string | null,
  origin: string
): Promise<Newsletter | undefined> {
  return (
    await q<Newsletter>(
      `UPDATE newsletters SET scheduled_at = $2, scheduled_origin = $3, schedule_claimed_until = NULL, updated_at = now()
       WHERE id = $1 AND status = 'approved' RETURNING *`,
      [id, at, at ? origin.slice(0, 300) : ""]
    )
  )[0];
}

/**
 * Claim newsletters whose scheduled send time has arrived. The claim is a
 * hold of five minutes (1.29.11): the schedule itself goes when the send is
 * queued, in the same transaction (lib/newsletter-delivery), so a server
 * that stops in between loses nothing, and one newsletter has one send
 * however many instances ask.
 */
export async function claimDueNewsletters(): Promise<Newsletter[]> {
  return q<Newsletter>(
    `UPDATE newsletters SET schedule_claimed_until = now() + interval '5 minutes'
     WHERE status = 'approved' AND scheduled_at IS NOT NULL AND scheduled_at <= now()
       AND (schedule_claimed_until IS NULL OR schedule_claimed_until < now())
     RETURNING *`
  );
}

/** A due newsletter that couldn't be sent: its schedule is off, an approver sends it by hand. False when it was already off. */
export async function dropDueSchedule(id: number): Promise<boolean> {
  const r = await pool().query("UPDATE newsletters SET scheduled_at = NULL, schedule_claimed_until = NULL WHERE id = $1 AND scheduled_at <= now()", [id]);
  return (r.rowCount ?? 0) > 0;
}

/** Sent newsletters still fresh enough for the dashboard, minus dismissed. */
export async function listDashboardNewslettersFor(
  userId: number,
  days = 3
): Promise<Newsletter[]> {
  return q<Newsletter>(
    `SELECT n.* FROM newsletters n
     WHERE ${newsletterReadersSql("n", "$1::int")} AND n.sent_at > now() - ($2 || ' days')::interval
       AND NOT EXISTS (
         SELECT 1 FROM newsletter_dismissals d
         WHERE d.newsletter_id = n.id AND d.user_id = $1
       )
     ORDER BY n.sent_at DESC LIMIT 10`,
    [userId, days]
  );
}

export async function dismissNewsletter(userId: number, newsletterId: number): Promise<void> {
  await q(
    `INSERT INTO newsletter_dismissals (newsletter_id, user_id)
     VALUES ($1,$2) ON CONFLICT DO NOTHING`,
    [newsletterId, userId]
  );
}

/** Undo of a dismiss (1.29.11): on this person's dashboard again. */
export async function undismissNewsletter(userId: number, newsletterId: number): Promise<void> {
  if (!rowId(newsletterId)) return;
  await q("DELETE FROM newsletter_dismissals WHERE newsletter_id = $1 AND user_id = $2", [newsletterId, userId]);
}

export interface NewsletterFile {
  id: number;
  newsletter_id: number;
  filename: string;
  stored_name: string;
  mime_type: string;
  size: number;
  created_at: string;
}

export async function addNewsletterFile(input: {
  newsletter_id: number;
  filename: string;
  stored_name: string;
  mime_type: string;
  size: number;
}): Promise<NewsletterFile> {
  return (
    await q<NewsletterFile>(
      `INSERT INTO newsletter_files (newsletter_id, filename, stored_name, mime_type, size)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [
        input.newsletter_id,
        input.filename.slice(0, 200),
        input.stored_name,
        input.mime_type.slice(0, 100),
        input.size,
      ]
    )
  )[0];
}

export async function listNewsletterFiles(newsletterId: number): Promise<NewsletterFile[]> {
  return q("SELECT * FROM newsletter_files WHERE newsletter_id = $1 ORDER BY id", [newsletterId]);
}

export async function getNewsletterFile(id: number): Promise<NewsletterFile | undefined> {
  return (await q<NewsletterFile>("SELECT * FROM newsletter_files WHERE id = $1", [id]))[0];
}

export async function deleteNewsletterFileRow(id: number): Promise<void> {
  await q("DELETE FROM newsletter_files WHERE id = $1", [id]);
}

// --- Site icons (external-link favicons) ---------------------------------------

export interface SiteIcon {
  host: string;
  stored_name: string;
  mime: string;
  fetched_at: string;
}

/** Record an image uploaded for a newsletter (the names /api/newsletter/assets/[name] serves). */
export async function recordNewsletterAsset(storedName: string, userId: number | null): Promise<void> {
  await q("INSERT INTO newsletter_assets (stored_name, created_by) VALUES ($1, $2) ON CONFLICT (stored_name) DO NOTHING", [storedName, userId]);
}

/** Whether the stored name was uploaded as a newsletter image. */
export async function isNewsletterAsset(storedName: string): Promise<boolean> {
  return (await q("SELECT 1 FROM newsletter_assets WHERE stored_name = $1", [storedName])).length > 0;
}

export async function getSiteIcon(host: string): Promise<SiteIcon | undefined> {
  return (await q<SiteIcon>("SELECT * FROM site_icons WHERE host = $1", [host]))[0];
}

export async function saveSiteIcon(host: string, stored: string, mime: string): Promise<void> {
  await q(
    `INSERT INTO site_icons (host, stored_name, mime, fetched_at) VALUES ($1,$2,$3,now())
     ON CONFLICT (host) DO UPDATE SET stored_name = $2, mime = $3, fetched_at = now()`,
    [host, stored, mime]
  );
}

/**
 * Map Entra member identities to local user ids (SSO id first, then email).
 * The email match ignores emails their owners set (1.16.0) and counts only
 * when exactly one of the remaining accounts has it: typing a colleague's
 * email never pulls in their groups, and never pushes the colleague out.
 * (SSO linking is stricter: any second account with the email refuses.)
 */
export async function matchUsersByIdentity(
  members: { externalId?: string | null; email?: string | null }[],
  /**
   * The provider the directory's ids belong to (SSO review F9): "oidc" for
   * Microsoft Entra and Google, the two directories that sync groups. The
   * id match used to ignore the provider, so an account of another
   * provider whose external id happened to be (or was made to be) the same
   * text, a SAML NameID say, was taken for the directory's member and
   * given its groups. An account of another provider is still matched by
   * its email, under the rule below.
   */
  provider = "oidc"
): Promise<number[]> {
  const ids = new Set<number>();
  for (const m of members) {
    let hit: { id: number } | undefined;
    if (m.externalId) {
      const byId = await q<{ id: number }>(
        "SELECT id FROM users WHERE auth_provider = $2 AND external_id = $1 ORDER BY id LIMIT 2",
        [m.externalId, provider]
      );
      // Two accounts with one id under one provider cannot both be the member: neither is taken.
      if (byId.length === 1) hit = byId[0];
    }
    if (!hit && m.email) {
      const byEmail = await q<{ id: number }>(
        "SELECT id FROM users WHERE lower(email) = lower($1) AND email_self_set = 0 LIMIT 2",
        [m.email]
      );
      if (byEmail.length === 1) hit = byEmail[0];
    }
    if (hit) ids.add(hit.id);
  }
  return [...ids];
}

// --- Notification webhooks -----------------------------------------------------

export interface Webhook {
  id: number;
  name: string;
  url: string;
  format: string;
  events: string[];
  space_ids: number[];
  enabled: number;
  created_at: string;
  last_sent_at: string | null;
  last_status: string | null;
}

export async function listWebhooks(): Promise<Webhook[]> {
  return q("SELECT * FROM webhooks ORDER BY id");
}

export async function getWebhook(id: number): Promise<Webhook | undefined> {
  return (await q<Webhook>("SELECT * FROM webhooks WHERE id = $1", [id]))[0];
}

export async function createWebhook(input: {
  name: string;
  url: string;
  format: string;
  events: string[];
  spaceIds?: number[];
}): Promise<Webhook> {
  const r = await q<{ id: number }>(
    "INSERT INTO webhooks (name, url, format, events, space_ids) VALUES ($1,$2,$3,$4,$5) RETURNING id",
    [
      input.name.slice(0, 80),
      input.url,
      input.format,
      JSON.stringify(input.events),
      JSON.stringify(input.spaceIds ?? []),
    ]
  );
  return (await getWebhook(r[0].id))!;
}

export async function updateWebhook(
  id: number,
  patch: {
    name?: string;
    url?: string;
    format?: string;
    events?: string[];
    spaceIds?: number[];
    enabled?: boolean;
  }
): Promise<Webhook | undefined> {
  const existing = await getWebhook(id);
  if (!existing) return undefined;
  await q(
    "UPDATE webhooks SET name=$1, url=$2, format=$3, events=$4, space_ids=$5, enabled=$6 WHERE id=$7",
    [
      (patch.name ?? existing.name).slice(0, 80),
      patch.url ?? existing.url,
      patch.format ?? existing.format,
      JSON.stringify(patch.events ?? existing.events),
      JSON.stringify(patch.spaceIds ?? existing.space_ids),
      patch.enabled === undefined ? existing.enabled : patch.enabled ? 1 : 0,
      id,
    ]
  );
  return getWebhook(id);
}

export async function deleteWebhook(id: number): Promise<boolean> {
  const res = await pool().query("DELETE FROM webhooks WHERE id = $1", [id]);
  return (res.rowCount ?? 0) > 0;
}

/** Delivery bookkeeping so the admin UI can show per-hook health. */
export async function markWebhookResult(id: number, status: string): Promise<void> {
  await q("UPDATE webhooks SET last_sent_at = now(), last_status = $1 WHERE id = $2", [
    status.slice(0, 200),
    id,
  ]);
}

// --- Sessions ----------------------------------------------------------------

// Sessions are stored by the SHA-256 of the cookie token, so a leaked database
// can't be replayed as a login. The raw token exists only in the user's cookie.
export function sessionKey(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** How a session was opened (1.20.27, sessions.auth_method). Single sign-on is "sso"; null for sessions from before 1.20.27. */
/** "break_glass" (1.20.27, second review): a password with no authenticator, signed in through the break-glass door while SSO only is on. */
export type SessionAuthMethod = "password" | "password_totp" | "break_glass" | "setup" | "sso";

export async function createSession(
  token: string,
  userId: number,
  expiresAt: string,
  ip?: string | null,
  userAgent?: string | null,
  authMethod?: SessionAuthMethod | null
): Promise<void> {
  await q("INSERT INTO sessions (token, user_id, expires_at, ip, user_agent, auth_method) VALUES ($1,$2,$3,$4,$5,$6)", [
    sessionKey(token),
    userId,
    expiresAt,
    ip || null,
    (userAgent || "").slice(0, 300) || null,
    authMethod ?? null,
  ]);
}

/**
 * 1.21.4: the browser session of a CompassDocs support sign-in (lib/support):
 * its service account, its support session, auth_method "support", and an
 * expiry that never slides (lib/auth currentSession).
 */
export async function createSupportBrowserSession(
  client: Queryable,
  token: string,
  userId: number,
  expiresAt: Date,
  supportSessionId: number,
  ip?: string | null,
  userAgent?: string | null
): Promise<void> {
  await client.query(
    "INSERT INTO sessions (token, user_id, expires_at, ip, user_agent, auth_method, support_session_id) VALUES ($1,$2,$3,$4,$5,'support',$6)",
    [sessionKey(token), userId, expiresAt.toISOString(), ip || null, (userAgent || "").slice(0, 300) || null, supportSessionId]
  );
}

export interface SessionInfo {
  sid: string; // md5 of the token — an identifier, never a credential
  created_at: string;
  expires_at: string;
  ip: string | null;
  user_agent: string | null;
  current: boolean;
}

export async function listUserSessions(userId: number, currentToken: string): Promise<SessionInfo[]> {
  return q(
    `SELECT md5(token) AS sid, created_at, expires_at, ip, user_agent,
            (token = $2) AS current
     FROM sessions WHERE user_id = $1 AND expires_at > now()
     ORDER BY (token = $2) DESC, created_at DESC`,
    [userId, sessionKey(currentToken)]
  );
}

/** The session's sid (md5 of its stored key), as listUserSessions shows it; hd_push_subscriptions.session_sid. */
export function sessionSid(token: string): string {
  return createHash("md5").update(sessionKey(token)).digest("hex");
}

/**
 * Helpdesk Web Push (1.19.0): the devices a signed-out session turned on
 * stop with it, and a disabled account's stop altogether. Best effort: a
 * failure is logged, never blocks the sign-out.
 */
export async function forgetPushDevices(userId: number, opts: { sids?: string[]; exceptSid?: string } = {}): Promise<void> {
  try {
    if (opts.sids) {
      if (opts.sids.length) await q("DELETE FROM hd_push_subscriptions WHERE user_id = $1 AND session_sid = ANY($2::text[])", [userId, opts.sids]);
    } else if (opts.exceptSid !== undefined) {
      await q("DELETE FROM hd_push_subscriptions WHERE user_id = $1 AND session_sid IS DISTINCT FROM $2", [userId, opts.exceptSid]);
    } else {
      await q("DELETE FROM hd_push_subscriptions WHERE user_id = $1", [userId]);
    }
  } catch (e) {
    console.error("[push] could not forget the account's desk devices:", e);
  }
}

export async function deleteSessionBySid(userId: number, sid: string): Promise<boolean> {
  const res = await pool().query("DELETE FROM sessions WHERE user_id = $1 AND md5(token) = $2", [
    userId,
    sid,
  ]);
  await forgetPushDevices(userId, { sids: [sid] });
  return (res.rowCount ?? 0) > 0;
}

/** "Sign out everywhere else" — keeps only the calling session alive (and only its desk push devices). */
export async function deleteOtherSessions(userId: number, currentToken: string): Promise<number> {
  const res = await pool().query("DELETE FROM sessions WHERE user_id = $1 AND token <> $2", [
    userId,
    sessionKey(currentToken),
  ]);
  await forgetPushDevices(userId, { exceptSid: sessionSid(currentToken) });
  return res.rowCount ?? 0;
}

// --- Two-factor auth (TOTP) ----------------------------------------------------

/** Stash a pending secret during enrollment (2FA not yet enforced). */
export async function setPendingTotpSecret(userId: number, secret: string): Promise<void> {
  // Seal the shared secret at rest (like every other credential); reset the
  // replay counter for the fresh enrollment.
  await q("UPDATE users SET totp_secret = $1, totp_enabled = 0, totp_last_step = 0, totp_failed_codes = 0 WHERE id = $2", [
    sealSecret(secret),
    userId,
  ]);
}

/**
 * Record the highest accepted TOTP step for a user (replay guard). True
 * when this call consumed the step. The write is conditional (sign-in
 * review F4): of two requests carrying the same code at once, one row
 * update wins and the other gets false, so one code opens one session.
 */
export async function recordTotpStep(userId: number, step: number): Promise<boolean> {
  const rows = await q("UPDATE users SET totp_last_step = $1 WHERE id = $2 AND totp_last_step < $1 RETURNING id", [step, userId]);
  return rows.length > 0;
}

/**
 * SAML replay guard: record a validated response's digest as consumed. Returns
 * true when it was newly recorded (accept the sign-in) and false when the same
 * response was already seen (reject as a replay). Works across app instances
 * (unlike node-saml's in-memory cache) via a unique-insert race.
 */
export async function markSamlResponseSeen(digest: string, expiresAt: Date): Promise<boolean> {
  await q("DELETE FROM saml_seen_responses WHERE expires_at < now()").catch(() => {});
  const res = await q(
    "INSERT INTO saml_seen_responses (digest, expires_at) VALUES ($1, $2) ON CONFLICT (digest) DO NOTHING RETURNING digest",
    [digest, expiresAt.toISOString()]
  );
  return res.length > 0;
}

export async function getTotpState(
  userId: number
): Promise<{ secret: string | null; enabled: boolean; recovery_left: number } | undefined> {
  const r = (
    await q<{ totp_secret: string | null; totp_enabled: number; n: number }>(
      `SELECT totp_secret, totp_enabled, jsonb_array_length(totp_recovery) AS n
       FROM users WHERE id = $1`,
      [userId]
    )
  )[0];
  return r
    ? {
        secret: r.totp_secret ? openSecret(r.totp_secret) : null,
        enabled: r.totp_enabled === 1,
        recovery_left: r.n,
      }
    : undefined;
}

export async function enableTotp(userId: number, recoveryHashes: string[]): Promise<void> {
  await q("UPDATE users SET totp_enabled = 1, totp_recovery = $1 WHERE id = $2", [
    JSON.stringify(recoveryHashes),
    userId,
  ]);
}

export async function disableTotp(userId: number): Promise<void> {
  await q(
    "UPDATE users SET totp_enabled = 0, totp_secret = NULL, totp_recovery = '[]'::jsonb, totp_failed_codes = 0 WHERE id = $1",
    [userId]
  );
}

// --- The account's own re-checks (sign-in review F1) ----------------------------
//
// Three checks let a signed-in session test a secret of its own account:
// the current password of a password change, the password of a typed
// signature, and the code that turns two-step sign-in off. They were
// throttled per username AND address only (lib/login-guard's pair), and
// the address comes from a header a client can set when port 3000 is
// reachable without a proxy: a stolen session could then guess without
// limit. These counters are the account's, whatever the address, and live
// in the database, so they hold across restarts and replicas.
//
// REAUTH_LIMIT wrong tries within REAUTH_MINUTES refuse all three checks
// for REAUTH_MINUTES. Nothing else is touched: the account's sessions stay
// signed in and sign-in itself never reads this. The way back: it ends by
// itself, a right answer before the limit clears the count, and an
// administrator's password reset or two-step reset clears it at once.

export const REAUTH_LIMIT = 5;
export const REAUTH_MINUTES = 15;

/**
 * Count a try before it is checked, in one conditional write (a burst sent
 * at once cannot all pass). `wait` > 0: refused, for that many seconds, and
 * not counted. `lockEngaged`: this try was the last one allowed; the caller
 * audits that once if the try fails. A try that passes goes to
 * clearAccountChecks.
 */
export async function beginAccountCheck(userId: number): Promise<{ wait: number; lockEngaged: boolean }> {
  const fresh = `(reauth_window_at IS NULL OR reauth_window_at < now() - make_interval(mins => ${REAUTH_MINUTES}))`;
  const next = `(CASE WHEN ${fresh} THEN 1 ELSE reauth_failed + 1 END)`;
  const rows = await q<{ n: number }>(
    `UPDATE users SET
            reauth_failed = ${next},
            reauth_window_at = CASE WHEN ${fresh} THEN now() ELSE reauth_window_at END,
            reauth_locked_until = CASE WHEN ${next} >= ${REAUTH_LIMIT} THEN now() + make_interval(mins => ${REAUTH_MINUTES}) ELSE NULL END
      WHERE id = $1 AND (reauth_locked_until IS NULL OR reauth_locked_until <= now())
      RETURNING reauth_failed AS n`,
    [userId]
  );
  if (rows[0]) return { wait: 0, lockEngaged: rows[0].n >= REAUTH_LIMIT };
  const left = await q<{ s: number | null }>(
    "SELECT ceil(extract(epoch FROM reauth_locked_until - now()))::int AS s FROM users WHERE id = $1",
    [userId]
  );
  // No such account: nothing to check either, so nothing is refused here.
  if (!left[0]) return { wait: 0, lockEngaged: false };
  return { wait: Math.max(1, left[0].s ?? 1), lockEngaged: false };
}

/**
 * Are the account's re-checks refused right now? The callers also count the
 * username and address pair (lib/login-guard), whose lock can engage on the
 * same wrong tries: in a burst sent at once, one request may be the pair's
 * fifth and another the account's fifth. The pair's request asks this after
 * its check, and leaves the one auth.lockout entry to the account's.
 */
export async function accountChecksLocked(userId: number): Promise<boolean> {
  const r = await q<{ locked: boolean }>("SELECT coalesce(reauth_locked_until > now(), false) AS locked FROM users WHERE id = $1", [userId]);
  return r[0]?.locked === true;
}

/** The check passed, or an administrator reset the account's password or two-step sign-in: the count starts again. */
export async function clearAccountChecks(userId: number): Promise<void> {
  await q(
    "UPDATE users SET reauth_failed = 0, reauth_window_at = NULL, reauth_locked_until = NULL WHERE id = $1 AND (reauth_failed > 0 OR reauth_locked_until IS NOT NULL)",
    [userId]
  );
}

/**
 * How many wrong two-step codes in a row lock an account's authenticator
 * codes (sign-in review F3). A code is one of a million and three are valid
 * at any moment, so ten tries find one about once in 33,000 times.
 */
export const TOTP_WRONG_CODE_LIMIT = 10;

/**
 * Count one two-step code for the account before it is checked, in the
 * database, so the count holds across restarts, replicas and addresses (a
 * right code clears it again: clearWrongTotpCodes). Answers the count
 * after it; exactly one caller ever gets TOTP_WRONG_CODE_LIMIT (the last
 * try), and once the limit is reached nothing more is counted and every
 * caller gets a number above it.
 */
export async function countWrongTotpCode(userId: number): Promise<number> {
  const rows = await q<{ n: number }>(
    `UPDATE users SET totp_failed_codes = totp_failed_codes + 1
      WHERE id = $1 AND totp_failed_codes < ${TOTP_WRONG_CODE_LIMIT}
      RETURNING totp_failed_codes AS n`,
    [userId]
  );
  return rows[0]?.n ?? TOTP_WRONG_CODE_LIMIT + 1;
}


/** A right code or a recovery code: the count starts again, and a lock is lifted. */
export async function clearWrongTotpCodes(userId: number): Promise<void> {
  await q("UPDATE users SET totp_failed_codes = 0 WHERE id = $1 AND totp_failed_codes > 0", [userId]);
}

/** Burn a recovery code (by hash). True if it existed and was removed. */
export async function consumeRecoveryCode(userId: number, codeHash: string): Promise<boolean> {
  const res = await pool().query(
    `UPDATE users SET totp_recovery = totp_recovery - $1
     WHERE id = $2 AND totp_recovery ? $1`,
    [codeHash, userId]
  );
  return (res.rowCount ?? 0) > 0;
}

/** What the session row itself says, beside its user (1.20.5: the Duo step's columns). */
export interface SessionFacts {
  expires_at: string;
  mfa_at: string | null;
  mfa_method: string | null;
  mfa_bypass_at: string | null;
  /** When the session was opened (1.20.27: the absolute lifetime counts from here). */
  session_created_at: string;
  /** sessions.auth_method (1.20.27). */
  session_auth_method: string | null;
  /** 1.21.4: the support session this browser session belongs to (lib/support), else null. */
  support_session_id: number | null;
}

/**
 * The dark style (1.20.35, lib/dark-style) of the account behind a session
 * token, or null when the token opens no live session. One indexed read, for
 * the root layout's first paint; it neither slides the session nor asks
 * anything else of it (that stays with currentSession).
 */
export async function sessionDarkStyle(token: string): Promise<string | null> {
  const rows = await q<{ dark_style: string }>(
    `SELECT u.dark_style FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token = $1 AND s.expires_at > now() AND u.status = 'active'`,
    [sessionKey(token)]
  );
  return rows[0]?.dark_style ?? null;
}

export async function getSessionUser(
  token: string
): Promise<(User & SessionFacts) | undefined> {
  const cols = USER_COLUMNS.split(",")
    .map((c) => "u." + c.trim())
    .join(", ");
  return (
    await q<User & SessionFacts>(
      `SELECT ${cols}, s.expires_at, s.mfa_at, s.mfa_method, s.mfa_bypass_at,
              s.created_at AS session_created_at, s.auth_method AS session_auth_method,
              s.support_session_id
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token = $1 AND s.expires_at > now()
         AND ((u.status = 'active' AND s.support_session_id IS NULL)
           -- 1.21.4: a CompassDocs support session (lib/support) is its own service account,
           -- and only a session the support sign-in opened can be one; lib/auth checks the rest.
           OR (u.status = 'service' AND u.auth_provider = 'compassdocs_support' AND s.support_session_id IS NOT NULL))`,
      [sessionKey(token)]
    )
  )[0];
}

// --- The Duo sign-in check (1.20.5) -------------------------------------------

/** Record that this session passed the Duo step now. False when the session is gone. */
export async function markSessionMfa(token: string, method: "duo" | "duo_unreachable"): Promise<boolean> {
  const r = await q("UPDATE sessions SET mfa_at = now(), mfa_method = $2 WHERE token = $1 AND expires_at > now() RETURNING 1", [
    sessionKey(token),
    method,
  ]);
  return r.length > 0;
}

/** Note a bypass-list account's session the first time it is seen. True exactly once per session, so the audit row is written once. */
export async function markSessionBypassSeen(token: string): Promise<boolean> {
  const r = await q("UPDATE sessions SET mfa_bypass_at = now() WHERE token = $1 AND mfa_bypass_at IS NULL RETURNING 1", [
    sessionKey(token),
  ]);
  return r.length > 0;
}

export interface DuoStateRow {
  nonce: string;
  username: string;
  purpose: "signin" | "test";
  return_to: string;
  redirect_uri: string;
  config_rev: string;
  /** Did the session that started the step send this callback? */
  same_session: boolean;
  expired: boolean;
}

function duoStateKey(state: string): string {
  return createHash("sha256").update(state).digest("hex");
}

/** Remember one in-flight Duo step for `token`'s session. Older steps of the same session and anything expired are dropped. */
export async function saveDuoState(input: {
  state: string;
  token: string;
  nonce: string;
  username: string;
  purpose: "signin" | "test";
  returnTo: string;
  redirectUri: string;
  configRev: string;
  ttlSeconds: number;
}): Promise<void> {
  const key = sessionKey(input.token);
  await q("DELETE FROM duo_states WHERE expires_at < now() OR session_token = $1", [key]);
  await q(
    `INSERT INTO duo_states (state_hash, session_token, nonce, username, purpose, return_to, redirect_uri, config_rev, expires_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8, now() + make_interval(secs => $9))`,
    [duoStateKey(input.state), key, input.nonce, input.username, input.purpose, input.returnTo, input.redirectUri, input.configRev, input.ttlSeconds]
  );
}

/**
 * Take the step a callback's `state` names. The row is deleted whatever
 * happens next, so a state works once: a replay finds nothing. The caller
 * refuses a row from another session or past its time.
 */
export async function takeDuoState(state: string, token: string): Promise<DuoStateRow | undefined> {
  const r = await q<Omit<DuoStateRow, "same_session"> & { session_token: string }>(
    `DELETE FROM duo_states WHERE state_hash = $1
     RETURNING session_token, nonce, username, purpose, return_to, redirect_uri, config_rev, (expires_at < now()) AS expired`,
    [duoStateKey(state)]
  );
  if (!r[0]) return undefined;
  const { session_token, ...row } = r[0];
  return { ...row, same_session: session_token === sessionKey(token) };
}

/** Slide a session's expiry forward (sliding idle timeout). */
export async function touchSession(token: string, expiresAt: string): Promise<void> {
  await q("UPDATE sessions SET expires_at = $1 WHERE token = $2", [expiresAt, sessionKey(token)]);
}

export async function deleteSession(token: string): Promise<void> {
  const r = await q<{ user_id: number }>("DELETE FROM sessions WHERE token = $1 RETURNING user_id", [sessionKey(token)]);
  if (r[0]) await forgetPushDevices(r[0].user_id, { sids: [sessionSid(token)] });
}

/** Every session of the account (disable, admin password reset, SCIM), and with them every desk push device. */
export async function deleteUserSessions(userId: number): Promise<void> {
  await q("DELETE FROM sessions WHERE user_id = $1", [userId]);
  await forgetPushDevices(userId);
}

// --- Suggestions -------------------------------------------------------------

export async function createSuggestion(input: {
  document_id: number | null;
  proposed_title: string;
  body: string;
  created_by: number;
}): Promise<number> {
  const r = await q<{ id: number }>(
    "INSERT INTO suggestions (document_id, proposed_title, body, created_by) VALUES ($1,$2,$3,$4) RETURNING id",
    [input.document_id, input.proposed_title, input.body, input.created_by]
  );
  return r[0].id;
}

export async function resolveSuggestion(
  id: number,
  resolverId: number,
  status: "accepted" | "dismissed",
  scope: SpaceScope,
  /** What the reviewer answers whoever sent it (1.29.13); '' when nobody is told. */
  reply = ""
): Promise<boolean> {
  // Enforce space scope in the UPDATE (race-free): an approver may only resolve
  // a suggestion that is doc-less or attached to a doc in a space they can see.
  const params: unknown[] = [status, resolverId, id, reply];
  let scopeClause = "";
  if (Array.isArray(scope)) {
    params.push(scope);
    scopeClause = ` AND (document_id IS NULL OR document_id IN (SELECT id FROM documents WHERE space_id = ANY($${params.length})))`;
  }
  const res = await q(
    `UPDATE suggestions SET status = $1, resolved_by = $2, resolved_at = now(), reply = $4 WHERE id = $3 AND status = 'open'${scopeClause} RETURNING id`,
    params
  );
  return res.length > 0;
}

/** One suggestion with the space of the document it is about (null for one about no document). */
export async function getSuggestion(id: number): Promise<
  { id: number; document_id: number | null; proposed_title: string; created_by: number; space_id: number | null; document_title: string | null } | undefined
> {
  if (!rowId(id)) return undefined;
  return (
    await q(
      `SELECT sg.id, sg.document_id, sg.proposed_title, sg.created_by, d.space_id, d.title AS document_title
       FROM suggestions sg LEFT JOIN documents d ON d.id = sg.document_id WHERE sg.id = $1`,
      [id]
    )
  )[0];
}

// --- Change requests ---------------------------------------------------------

/** The submitter's recommendation as the request stores it (A6): 'keep' or 'reset' as given, 'auto' for anything else. */
export type ChangeRequestAckPolicy = "keep" | "reset" | "auto";

/** The longest reason a request or a decision keeps (the dialog's own limit, ReconfirmModal NOTE_MAX). */
export const ACK_REASON_MAX = 500;

/** Normalise a submitter's ack_policy: only the two real choices are kept; absent, 'auto' or anything else means "no recommendation". */
export function changeRequestAckPolicy(raw: unknown): ChangeRequestAckPolicy {
  return raw === "keep" || raw === "reset" ? raw : "auto";
}

/** Normalise a reason as every write path does: a string, trimmed, cut at ACK_REASON_MAX; anything else is ''. */
export function changeRequestAckReason(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().slice(0, ACK_REASON_MAX) : "";
}

export async function createChangeRequest(input: {
  document_id: number;
  kind: "edit" | "publish";
  title: string;
  content: string;
  summary: string;
  tags: string[];
  type: DocType;
  target_status: DocStatus;
  note: string;
  created_by: number;
  /** Move the doc to this space on approval (null/undefined = stay put). */
  space_id?: number | null;
  /**
   * The submitter's recommendation for the readers of a confirmed document
   * (A6, 1.11.0): 'keep' (editorial fix) or 'reset' (material change), with
   * their reason. Anything else is stored as 'auto' (no recommendation);
   * the reason is cut at ACK_REASON_MAX. The approver decides at approval.
   */
  ack_policy?: unknown;
  ack_reason?: unknown;
}): Promise<number> {
  const r = await q<{ id: number }>(
    `INSERT INTO change_requests (document_id, kind, title, content, summary, tags, type, target_status, note, created_by, space_id, ack_policy, ack_reason)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
    [
      input.document_id,
      input.kind,
      input.title,
      input.content,
      input.summary,
      input.tags.join(","),
      input.type,
      input.target_status,
      input.note,
      input.created_by,
      input.space_id ?? null,
      changeRequestAckPolicy(input.ack_policy),
      changeRequestAckReason(input.ack_reason),
    ]
  );
  return r[0].id;
}

// The review list carries only d.ack_required and d.ack_version_id of the
// target (A6): enough for the queue's chips. The live text is read with
// SELECT ... FOR UPDATE inside the approval transaction, never here.
const CR_SELECT = `
  SELECT cr.*, u.name AS author_name, d.title AS document_title,
         d.ack_required, d.ack_version_id,
         s.visibility AS space_visibility, ts.name AS target_space_name
  FROM change_requests cr
  JOIN users u ON u.id = cr.created_by
  LEFT JOIN documents d ON d.id = cr.document_id
  LEFT JOIN spaces s ON s.id = d.space_id
  LEFT JOIN spaces ts ON ts.id = cr.space_id`;

export async function getChangeRequest(id: number): Promise<ChangeRequest | undefined> {
  return (await q<ChangeRequest>(`${CR_SELECT} WHERE cr.id = $1`, [id]))[0];
}

export async function listPendingForDocument(documentId: number): Promise<ChangeRequest[]> {
  return q(
    `${CR_SELECT} WHERE cr.document_id = $1 AND cr.status = 'pending' ORDER BY cr.created_at DESC`,
    [documentId]
  );
}

/** A change this person sent in that a reviewer sent back (1.44.6), with their own text, to go on from. */
export interface SentBackChange {
  id: number;
  title: string;
  content: string;
  summary: string;
  tags: string;
  type: DocType;
  /** Where it was to move, if anywhere. */
  space_id: number | null;
  review_note: string;
  reviewed_at: string;
  /** "" when the account is gone. */
  reviewer_name: string;
  /** Somebody saved the document after this was sent. */
  changed_since: boolean;
}

/**
 * With `id`, that change, whatever came after it. Without, the one to remind
 * its author of: the last they sent for this document, unless they have
 * written in it since, or it says by now what they wanted.
 */
export async function sentBackChange(documentId: number, userId: number, id?: number): Promise<SentBackChange | null> {
  if (id !== undefined && !rowId(id)) return null;
  const rows = await q<SentBackChange>(
    `SELECT cr.id, cr.title, cr.content, cr.summary, cr.tags, cr.type, cr.space_id, cr.review_note, cr.reviewed_at,
            coalesce(nullif(r.name, ''), r.username, '') AS reviewer_name,
            EXISTS (SELECT 1 FROM doc_versions v WHERE v.document_id = d.id AND v.created_at > cr.created_at) AS changed_since
       FROM change_requests cr
       JOIN documents d ON d.id = cr.document_id AND d.deleted_at IS NULL
       JOIN users u ON u.id = cr.created_by
       LEFT JOIN users r ON r.id = cr.reviewed_by
      WHERE cr.document_id = $1 AND cr.created_by = $2 AND cr.status = 'rejected' AND cr.reviewed_by IS DISTINCT FROM cr.created_by
        AND ${
          id !== undefined
            ? "cr.id = $3"
            : `NOT EXISTS (SELECT 1 FROM change_requests n WHERE n.document_id = cr.document_id AND n.created_by = cr.created_by AND n.id > cr.id)
        AND NOT EXISTS (SELECT 1 FROM doc_versions v WHERE v.document_id = d.id AND v.created_at > cr.reviewed_at AND v.author = coalesce(nullif(u.name, ''), u.username))
        AND (cr.title, cr.content, cr.summary, cr.tags, cr.type) IS DISTINCT FROM (d.title, d.content, d.summary, d.tags, d.type)`
        }`,
    id !== undefined ? [documentId, userId, id] : [documentId, userId]
  );
  return rows[0] ?? null;
}

/** What approving a change request did to the document and its confirmations. */
export interface ApproveChangeRequestResult {
  /** False when the proposed title and text equal the live row: no version row was written. */
  version_written: boolean;
  /** As updateDocument reports it; the route echoes it to the audit log through auditAckDecision. */
  ack_outcome: AckOutcomeWithDecision;
}

/** What the reviewer sends with an approval (A6). */
export interface ApproveChangeRequestOptions {
  /** The sending request's origin, carried on the notice a reset queues (1.10.1). */
  origin?: string;
  /**
   * The reviewer's own decision for a substantive change to a confirmed,
   * published document; absent = the submitter's stored recommendation when
   * it is 'keep' or 'reset', otherwise the document's edit default
   * (resolveAutoAckPolicy). Checked before any write: a reset needs a
   * reason of ACK_REASON_MIN characters; a keep follows
   * ackKeepReasonRequired (true when absent), as updateDocument does. The
   * reason, when given, is also the version note (the approve question's
   * change note), in place of the request's note.
   */
  ackPolicy?: "keep" | "reset";
  ackReason?: string;
  ackKeepReasonRequired?: boolean;
  /** The mark of what the reviewer was shown (lib/review-seen, 1.29.13): a document changed since throws ReviewChangedError. Absent from a caller that shows nothing. */
  seen?: string;
}

/**
 * Until 1.39.2 an approval left the editor before in "Updated by". Put the
 * person whose change was approved there, on a document nothing has touched
 * since: the version and the document were written in one transaction, so
 * their times are equal. Runs every boot; a no-op once done.
 */
export const REPAIR_APPROVED_AUTHORS_SQL = `UPDATE documents d SET author = v.author
  FROM doc_versions v
  WHERE v.document_id = d.id AND v.change_request_id IS NOT NULL AND v.created_at = d.updated_at
    AND v.author <> '' AND v.author <> d.author`;
async function repairApprovedAuthors(client: import("pg").PoolClient): Promise<void> {
  try {
    await client.query(REPAIR_APPROVED_AUTHORS_SQL);
  } catch (e) {
    console.error("[documents] could not correct who made approved changes:", e);
  }
}

/**
 * Approve a change request: apply its proposed state to the document. An
 * approval is a text write like any other, so it takes updateDocument's
 * decisions (A2): no version row when the proposed title and text equal the
 * live row; `substantive` is measured against the version everyone was last
 * asked to confirm, on the live row locked inside this transaction; on a
 * confirmed, published document the reviewer's ackPolicy applies when given,
 * otherwise the submitter's recommendation stored on the request (A6,
 * 1.11.0), otherwise the document's edit default (A5). The decision row
 * records both sides (C1): submitted_policy and submitted_by are the
 * request's, decided_by is the reviewer, the reason is the reviewer's when
 * they gave one, else the submitter's, else the change note. With the
 * requirement off the marker follows the text silently (rule 3); into a
 * draft the marker waits for the publish. Everything runs in one transaction
 * on a locked document row. Returns false when the request is no longer
 * pending or its document is gone; throws AckReasonRequiredError, before any
 * write, when the reviewer's policy comes without a usable reason.
 */
export async function approveChangeRequest(
  id: number,
  reviewerId: number,
  reviewerName: string,
  note = "",
  opts: ApproveChangeRequestOptions = {}
): Promise<ApproveChangeRequestResult | false> {
  await ready();
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    const cr = (
      await client.query(`${CR_SELECT} WHERE cr.id = $1 FOR UPDATE OF cr`, [id])
    ).rows[0] as ChangeRequest | undefined;
    if (!cr || cr.status !== "pending") {
      await client.query("ROLLBACK");
      return false;
    }
    const live = (
      await client.query<SeenRow & { status: string; ack_required: number; ack_version_id: number | null; ack_edit_default: string }>(
        `SELECT ${LIVE_COLUMNS}, ack_required, ack_version_id, ack_edit_default FROM documents WHERE id = $1 FOR UPDATE`,
        [cr.document_id]
      )
    ).rows[0];
    if (!live) {
      await client.query("ROLLBACK");
      return false;
    }
    if (opts.seen !== undefined && opts.seen !== reviewSeen(cr, live)) throw new ReviewChangedError();

    // The same rules as updateDocument, on the proposed row.
    const versionWorthy = cr.title !== live.title || cr.content !== live.content;
    const baseline = live.ack_version_id
      ? (
          await client.query<{ title: string; content: string }>(
            "SELECT title, content FROM doc_versions WHERE id = $1 AND document_id = $2",
            [live.ack_version_id, cr.document_id]
          )
        ).rows[0]
      : undefined;
    const base = baseline ?? { title: live.title, content: live.content };
    const driftsFromBaseline = cr.content !== base.content || cr.title !== base.title;
    const publishing = live.status !== "published" && cr.target_status === "published";
    const substantive = driftsFromBaseline && (versionWorthy || publishing);
    const decides = substantive && live.ack_required === 1 && cr.target_status === "published";
    const silentAdvance = substantive && live.ack_required !== 1;

    // Who decides (A6): the reviewer when they said, else the submitter's
    // recommendation, else nobody ('auto', the edit default). The
    // reviewer's reason is checked before any write, so a refused approval
    // leaves the request pending and the document untouched; the
    // submitter's stored choice is applied with the reason as they gave it
    // (the route's pre-flight is where the API enforces its length).
    const submitted = changeRequestAckPolicy(cr.ack_policy);
    const reviewerReason = (opts.ackReason ?? "").trim().slice(0, ACK_REASON_MAX);
    const chosen: AckPolicy = opts.ackPolicy ?? submitted;
    // The version note: the reviewer's change note from the approve question
    // when they gave one (the dialog's note is the version note in every
    // mode, as a merge's and a restore's are), else the submitter's change
    // note; either way it records who approved it.
    const versionNote = reviewerReason
      ? `${reviewerReason} — approved by ${reviewerName}`
      : cr.note
        ? `${cr.note} — approved by ${reviewerName}`
        : `Approved by ${reviewerName}`;
    if (decides && opts.ackPolicy) {
      if (
        reviewerReason.length < ACK_REASON_MIN &&
        (opts.ackPolicy === "reset" || opts.ackKeepReasonRequired !== false)
      ) {
        throw new AckReasonRequiredError();
      }
    }

    await client.query(
      `UPDATE documents SET title=$1, slug=$2, type=$3, status=$4, content=$5, summary=$6, tags=$7,
         space_id=COALESCE($8, space_id), author=COALESCE(NULLIF($10, ''), author), updated_at=now()
       WHERE id=$9`,
      [
        cr.title,
        slugify(cr.title) || "untitled",
        cr.type,
        cr.target_status,
        cr.content,
        cr.summary,
        cr.tags,
        cr.space_id ?? null,
        cr.document_id,
        // "Updated by" is whoever wrote the words (1.39.2), as on a direct
        // save and on the version row below: not the editor before them.
        cr.author_name,
      ]
    );
    // A policy resumed from a pause through an approved request (G2): the
    // pause did not stop the clock, so open rows whose deadline ran out
    // while it was unpublished are re-armed from the cascade (E1), exactly
    // as updateDocument's publish path does.
    if (publishing && live.ack_required === 1) {
      await rearmAfterResume(client, cr.document_id);
    }
    // The version the decision is about: the row written now, or (publish
    // transition without a text change) the newest row already there.
    let versionId: number | null = null;
    if (versionWorthy) {
      // Provenance (C6): the submitter published the words, the reviewer
      // approved them, and the request that carried them is on the row.
      const v = await client.query<{ id: number }>(
        `INSERT INTO doc_versions
           (document_id, title, content, author, note,
            published_by, published_by_name, approved_by, approved_by_name, change_request_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
        [
          cr.document_id,
          cr.title,
          cr.content,
          cr.author_name,
          versionNote,
          cr.created_by,
          cr.author_name,
          reviewerId,
          reviewerName,
          id,
        ]
      );
      versionId = v.rows[0].id;
    } else if (substantive) {
      const v = await client.query<{ id: number | null }>(
        "SELECT MAX(id) AS id FROM doc_versions WHERE document_id = $1",
        [cr.document_id]
      );
      versionId = v.rows[0]?.id ?? null;
    }

    const actor: AckActor = { id: reviewerId, name: reviewerName };
    let ack: AckOutcomeWithDecision = {
      changed: true,
      substantive,
      reset: false,
      confirmations_reset: 0,
      policy: chosen,
      source: "approval",
      decision_id: null,
    };
    if (decides && versionId !== null) {
      // A person's choice (the reviewer's, else the submitter's) applies as
      // given. With neither, nobody is there to ask, so the document's edit
      // default decides (A5): under 'material' an editorial-looking request
      // is kept and recorded from source 'default', like a kept save;
      // anything else resets with source 'approval'. The same helper
      // updateDocument uses.
      const summary = changeSummary(base.content, cr.content, { oldTitle: base.title, newTitle: cr.title });
      const suggestion = suggestReconfirm(summary);
      const { resolved, decidedBySetting } =
        chosen === "auto" ? resolveAutoAckPolicy(live, suggestion) : { resolved: chosen, decidedBySetting: false };
      const decision = {
        versionId,
        actor,
        source: decidedBySetting ? ("default" as const) : ("approval" as const),
        reason: reviewerReason || changeRequestAckReason(cr.ack_reason) || cr.note.trim() || versionNote,
        summary,
        suggested: suggestion.policy,
        overrodeSuggestion: chosen !== "auto" && chosen !== suggestion.policy,
        submittedPolicy: submitted === "auto" ? ("" as const) : submitted,
        submittedBy: { id: cr.created_by, name: cr.author_name },
        origin: opts.origin,
      };
      if (resolved === "keep") {
        const k = await keepAcknowledgements(client, cr.document_id, decision);
        ack = { ...ack, source: decidedBySetting ? "default" : "approval", decision_id: k.decision_id };
      } else {
        const r = await resetAcknowledgements(client, cr.document_id, decision);
        ack = { ...ack, reset: true, confirmations_reset: r.confirmations_reset, decision_id: r.decision_id };
      }
    } else if (silentAdvance && versionId !== null) {
      await resetAcknowledgements(client, cr.document_id, {
        versionId,
        actor,
        source: "approval",
        reason: "",
        silent: true,
      });
    }

    await client.query(
      "UPDATE change_requests SET status='approved', reviewed_by=$1, reviewed_at=now(), review_note=$2 WHERE id=$3",
      [reviewerId, note, id]
    );
    await client.query("COMMIT");
    return { version_written: versionWorthy, ack_outcome: ack };
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/**
 * Turn a change request down. With `seen` (the mark of what the reviewer was
 * shown, 1.29.13) the document is compared first, on the locked rows as an
 * approval's is: a reason may be about words that are no longer there.
 */
export async function rejectChangeRequest(id: number, reviewerId: number, note = "", seen?: string): Promise<boolean> {
  await ready();
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    if (seen !== undefined) {
      const cr = (await client.query("SELECT * FROM change_requests WHERE id = $1 AND status = 'pending' FOR UPDATE", [id])).rows[0];
      const live = cr && (await client.query(`SELECT ${LIVE_COLUMNS} FROM documents WHERE id = $1 FOR SHARE`, [cr.document_id])).rows[0];
      if (cr && live && seen !== reviewSeen(cr, live)) throw new ReviewChangedError();
    }
    const res = await client.query(
      "UPDATE change_requests SET status='rejected', reviewed_by=$1, reviewed_at=now(), review_note=$2 WHERE id=$3 AND status='pending'",
      [reviewerId, note, id]
    );
    await client.query("COMMIT");
    return (res.rowCount ?? 0) > 0;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

// --- RBAC introspection (0.91) ---------------------------------------------

export async function listRolesWithCounts(): Promise<
  { id: number; key: string; name: string; description: string; is_builtin: boolean; permission_count: number }[]
> {
  return q(
    `SELECT r.id, r.key, r.name, r.description, r.is_builtin,
            count(rp.permission)::int AS permission_count
       FROM roles r LEFT JOIN role_permissions rp ON rp.role_id = r.id
      GROUP BY r.id ORDER BY r.is_builtin DESC, permission_count DESC, r.name`
  );
}

/**
 * Cross-check the migrated LADDER assignments against the ladder they came
 * from. Delegated roles (Announcements manager, Newsletter approver, …) are
 * built-in too but are not rungs, so they are excluded from both counts —
 * including them would report every delegated grant as a mismatch. Both are live until 0.92 ports the check sites, so a disagreement means
 * something wrote one and not the other — worth catching while there is still a
 * second source of truth to compare against.
 */
export async function rbacMigrationAudit(): Promise<{
  users: number;
  users_without_assignment: number;
  mismatched: number;
}> {
  const rows = await q<{ users: string; without: string; mismatched: string }>(
    `SELECT
       (SELECT count(*) FROM users)::text AS users,
       (SELECT count(*) FROM users u
          WHERE NOT EXISTS (SELECT 1 FROM role_assignments ra
                             JOIN roles r ON r.id = ra.role_id
                            WHERE ra.user_id = u.id AND ra.scope_type = 'global'
                              AND r.key IN ('viewer','editor','approver','admin')))::text AS without,
       (SELECT count(*) FROM users u
          JOIN role_assignments ra ON ra.user_id = u.id AND ra.scope_type = 'global'
          JOIN roles r ON r.id = ra.role_id AND r.is_builtin
         WHERE r.key IN ('viewer','editor','approver','admin') AND r.key <> u.role)::text AS mismatched`
  );
  const r = rows[0];
  return {
    users: Number(r?.users ?? 0),
    users_without_assignment: Number(r?.without ?? 0),
    mismatched: Number(r?.mismatched ?? 0),
  };
}

// --- Shadow-mode observations (0.92) ---------------------------------------

/**
 * Record one legacy-vs-RBAC comparison. Upserts a counter rather than logging a
 * row per request, so this is safe to leave on in production: the table is
 * bounded by the number of distinct (route, permission, outcome) shapes.
 *
 * Never throws — an observability write must not be able to fail a request that
 * authorization already allowed.
 */
export async function recordShadowObservation(
  route: string,
  permission: string,
  legacyAllowed: boolean,
  rbacAllowed: boolean
): Promise<void> {
  try {
    await pool().query(
      `INSERT INTO authz_shadow (route, permission, legacy_allowed, rbac_allowed, hits)
       VALUES ($1, $2, $3, $4, 1)
       ON CONFLICT (route, permission, legacy_allowed, rbac_allowed)
       DO UPDATE SET hits = authz_shadow.hits + 1, last_seen = now()`,
      [route.slice(0, 200), permission.slice(0, 100), legacyAllowed, rbacAllowed]
    );
  } catch {
    /* observability only */
  }
}

export async function shadowReport(): Promise<{
  agreements: number;
  disagreements: number;
  rows: {
    route: string;
    permission: string;
    legacy_allowed: boolean;
    rbac_allowed: boolean;
    hits: string;
    last_seen: string;
  }[];
}> {
  const rows = await q<{
    route: string;
    permission: string;
    legacy_allowed: boolean;
    rbac_allowed: boolean;
    hits: string;
    last_seen: string;
  }>(
    `SELECT route, permission, legacy_allowed, rbac_allowed, hits::text, last_seen
       FROM authz_shadow ORDER BY (legacy_allowed <> rbac_allowed) DESC, hits DESC LIMIT 500`
  );
  return {
    agreements: rows.filter((r) => r.legacy_allowed === r.rbac_allowed).length,
    disagreements: rows.filter((r) => r.legacy_allowed !== r.rbac_allowed).length,
    rows,
  };
}

// --- Role management (0.93) -------------------------------------------------
//
// Every mutation below that could *reduce* someone's access runs the change and
// then asserts the workspace invariant inside the same transaction, rolling
// back if it no longer holds:
//
//   at least one active person still holds RECOVERY_PERMISSION globally
//
// Apply-then-assert rather than predict-then-apply, deliberately. Predicting
// whether a permission edit strands the workspace means re-implementing the
// resolver in the guard, and any drift between the two is a lockout. Asking the
// database what is true after the change cannot drift.

/** The four rungs of the legacy ladder, mirrored into assignments by a trigger. */
export const LADDER_ROLE_KEYS = ["viewer", "editor", "approver", "admin"];

export type RoleMutationError =
  | "not_found"
  | "builtin"
  | "duplicate"
  | "invalid_permission"
  | "would_orphan"
  | "in_use";

export interface RoleDetail {
  id: number;
  key: string;
  name: string;
  description: string;
  is_builtin: boolean;
  permissions: string[];
}

export interface RoleAssignmentRow {
  id: number;
  role_id: number;
  role_name: string;
  user_id: number | null;
  group_id: number | null;
  subject: string;
  subject_kind: "user" | "group";
  scope_type: string;
  space_id: number | null;
  space_name: string | null;
}

export async function getRoleDetail(id: number): Promise<RoleDetail | null> {
  const rows = await q<RoleDetail>(
    `SELECT r.id, r.key, r.name, r.description, r.is_builtin,
            coalesce(array_agg(rp.permission ORDER BY rp.permission)
                     FILTER (WHERE rp.permission IS NOT NULL), '{}') AS permissions
       FROM roles r LEFT JOIN role_permissions rp ON rp.role_id = r.id
      WHERE r.id = $1 GROUP BY r.id`,
    [id]
  );
  return rows[0] ?? null;
}

/** Reject anything not in the shipped catalog before it reaches a role. */
async function validPermissions(keys: string[]): Promise<string[] | null> {
  const { isPermissionKey } = await import("./permissions");
  const clean = [...new Set(keys.map((k) => String(k)))];
  return clean.every(isPermissionKey) ? clean : null;
}

/**
 * Create a custom role, optionally seeded from an existing one. The key is
 * derived from the name and must not collide — including with a built-in key,
 * which would make the ladder trigger start writing assignments for a role that
 * is not a ladder rung.
 */
export async function createRole(input: {
  name: string;
  description?: string;
  permissions: string[];
  copyFromRoleId?: number;
}): Promise<{ id: number } | { error: RoleMutationError }> {
  const name = input.name.trim();
  if (!name) return { error: "duplicate" };
  const key = slugify(name) || `role-${Date.now()}`;

  let want = input.permissions;
  if (input.copyFromRoleId) {
    const src = await getRoleDetail(input.copyFromRoleId);
    if (!src) return { error: "not_found" };
    want = src.permissions;
  }
  const perms = await validPermissions(want);
  if (!perms) return { error: "invalid_permission" };

  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    const existing = await client.query("SELECT 1 FROM roles WHERE key = $1", [key]);
    if (existing.rowCount) {
      await client.query("ROLLBACK");
      return { error: "duplicate" };
    }
    const { rows } = await client.query<{ id: number }>(
      `INSERT INTO roles (key, name, description, is_builtin)
       VALUES ($1, $2, $3, false) RETURNING id`,
      [key, name, input.description?.trim() ?? ""]
    );
    const id = rows[0].id;
    if (perms.length) {
      await client.query(
        `INSERT INTO role_permissions (role_id, permission)
         SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING`,
        [id, perms]
      );
    }
    await client.query("COMMIT");
    return { id };
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

/**
 * Edit a custom role. Built-in roles are rejected: their permission sets are
 * re-derived from the catalog on every boot, so an edit here would silently
 * revert on the next restart — worse than refusing.
 */
export async function updateRole(
  id: number,
  patch: { name?: string; description?: string; permissions?: string[] }
): Promise<{ ok: true } | { error: RoleMutationError }> {
  const role = await getRoleDetail(id);
  if (!role) return { error: "not_found" };
  if (role.is_builtin) return { error: "builtin" };

  let perms: string[] | null = null;
  if (patch.permissions) {
    perms = await validPermissions(patch.permissions);
    if (!perms) return { error: "invalid_permission" };
  }

  const { countGlobalUserAdmins, lockRecoveryHolders } = await import("./authz");
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    // Serialised with every other change to who can administer users (tokens review F8).
    await lockRecoveryHolders(client);
    if (patch.name !== undefined || patch.description !== undefined) {
      await client.query(
        "UPDATE roles SET name = coalesce($2, name), description = coalesce($3, description) WHERE id = $1",
        [id, patch.name?.trim() || null, patch.description?.trim() ?? null]
      );
    }
    if (perms) {
      await client.query(
        "DELETE FROM role_permissions WHERE role_id = $1 AND permission <> ALL($2::text[])",
        [id, perms]
      );
      if (perms.length) {
        await client.query(
          `INSERT INTO role_permissions (role_id, permission)
           SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING`,
          [id, perms]
        );
      }
    }
    if ((await countGlobalUserAdmins(client)) === 0) {
      await client.query("ROLLBACK");
      return { error: "would_orphan" };
    }
    await client.query("COMMIT");
    return { ok: true };
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

export async function deleteRole(id: number): Promise<{ ok: true } | { error: RoleMutationError }> {
  const role = await getRoleDetail(id);
  if (!role) return { error: "not_found" };
  if (role.is_builtin) return { error: "builtin" };

  const { countGlobalUserAdmins, lockRecoveryHolders } = await import("./authz");
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    // Serialised with every other change to who can administer users (tokens review F8).
    await lockRecoveryHolders(client);
    // Assignments cascade, which is the point: deleting a role is how you
    // revoke it from everyone at once. The invariant check below is what stops
    // that from being how you lock everyone out at once.
    await client.query("DELETE FROM roles WHERE id = $1", [id]);
    if ((await countGlobalUserAdmins(client)) === 0) {
      await client.query("ROLLBACK");
      return { error: "would_orphan" };
    }
    await client.query("COMMIT");
    return { ok: true };
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

export async function listRoleAssignments(roleId?: number): Promise<RoleAssignmentRow[]> {
  return q<RoleAssignmentRow>(
    `SELECT ra.id, ra.role_id, r.name AS role_name, ra.user_id, ra.group_id,
            coalesce(u.name, u.username, g.name, '(removed)') AS subject,
            CASE WHEN ra.user_id IS NOT NULL THEN 'user' ELSE 'group' END AS subject_kind,
            ra.scope_type, ra.space_id, s.name AS space_name
       FROM role_assignments ra
       JOIN roles r ON r.id = ra.role_id
       LEFT JOIN users u ON u.id = ra.user_id
       LEFT JOIN groups g ON g.id = ra.group_id
       LEFT JOIN spaces s ON s.id = ra.space_id
      WHERE $1::int IS NULL OR ra.role_id = $1
      ORDER BY r.is_builtin DESC, r.name, subject_kind, subject`,
    [roleId ?? null]
  );
}

export async function assignRole(input: {
  roleId: number;
  userId?: number;
  groupId?: number;
  spaceId?: number;
}): Promise<{ ok: true } | { error: RoleMutationError }> {
  const role = await getRoleDetail(input.roleId);
  if (!role) return { error: "not_found" };
  if ((input.userId === undefined) === (input.groupId === undefined)) return { error: "not_found" };
  const scope = input.spaceId === undefined ? "global" : "space";
  // Granting can only widen access, so there is no invariant to re-check.
  await q(
    `INSERT INTO role_assignments (role_id, user_id, group_id, scope_type, space_id)
     VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING`,
    [input.roleId, input.userId ?? null, input.groupId ?? null, scope, input.spaceId ?? null]
  );
  return { ok: true };
}

/**
 * Revoke one assignment.
 *
 * A built-in role held globally by a user is the ladder's own representation
 * (kept in step by the compass_users_ladder_sync trigger). Deleting that row
 * directly would leave the user with no permissions while `users.role` still
 * says otherwise, and the next boot's backfill would silently put it back —
 * so it is refused here and the user's role is changed in Settings → Users
 * instead, which moves both together.
 */
export async function unassignRole(id: number): Promise<{ ok: true } | { error: RoleMutationError }> {
  const rows = await q<{ user_id: number | null; key: string; scope_type: string }>(
    `SELECT ra.user_id, r.key, ra.scope_type
       FROM role_assignments ra JOIN roles r ON r.id = ra.role_id WHERE ra.id = $1`,
    [id]
  );
  const row = rows[0];
  if (!row) return { error: "not_found" };
  // Only the four LADDER rungs are refused here — those rows are the ladder's
  // own mirror and must move with users.role. The seeded delegated roles are
  // built-in too, but they are ordinary grants and revoking one here is exactly
  // what an admin means to do.
  if (LADDER_ROLE_KEYS.includes(row.key) && row.user_id !== null && row.scope_type === "global") {
    return { error: "in_use" };
  }

  const { countGlobalUserAdmins, lockRecoveryHolders } = await import("./authz");
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    // Serialised with every other change to who can administer users (tokens review F8).
    await lockRecoveryHolders(client);
    await client.query("DELETE FROM role_assignments WHERE id = $1", [id]);
    if ((await countGlobalUserAdmins(client)) === 0) {
      await client.query("ROLLBACK");
      return { error: "would_orphan" };
    }
    await client.query("COMMIT");
    return { ok: true };
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

// --- Seeded-role grants (0.94) ---------------------------------------------
//
// The Section access page and the newsletter people picker both edit "who is
// granted this capability", which is now a set of assignments of one seeded
// role. These two helpers are the whole storage layer for that: read the
// subjects, or replace them.

export async function sectionRoleGrants(
  roleKey: string
): Promise<{ users: number[]; groups: number[] }> {
  const rows = await q<{ user_id: number | null; group_id: number | null }>(
    `SELECT ra.user_id, ra.group_id
       FROM role_assignments ra JOIN roles r ON r.id = ra.role_id
      WHERE r.key = $1 AND ra.scope_type = 'global'`,
    [roleKey]
  );
  return {
    users: rows.filter((r) => r.user_id !== null).map((r) => r.user_id as number),
    groups: rows.filter((r) => r.group_id !== null).map((r) => r.group_id as number),
  };
}

/**
 * Replace the subject set for one seeded role, in a single transaction so a
 * half-applied change can't leave someone with access nobody intended.
 *
 * Scoped to this role's own assignments: a person who reaches the same section
 * through a custom role is untouched, because this page did not grant that and
 * has no business revoking it.
 */
export async function setSectionRoleGrants(
  roleKey: string,
  users: number[],
  groups: number[]
): Promise<void> {
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{ id: number }>("SELECT id FROM roles WHERE key = $1", [
      roleKey,
    ]);
    const roleId = rows[0]?.id;
    if (!roleId) {
      await client.query("ROLLBACK");
      return;
    }
    await client.query(
      `DELETE FROM role_assignments
        WHERE role_id = $1 AND scope_type = 'global'
          AND (user_id IS NOT NULL AND user_id <> ALL($2::int[])
            OR group_id IS NOT NULL AND group_id <> ALL($3::int[]))`,
      [roleId, users, groups]
    );
    if (users.length) {
      await client.query(
        `INSERT INTO role_assignments (role_id, user_id, scope_type)
         SELECT $1, unnest($2::int[]), 'global' ON CONFLICT DO NOTHING`,
        [roleId, users]
      );
    }
    if (groups.length) {
      await client.query(
        `INSERT INTO role_assignments (role_id, group_id, scope_type)
         SELECT $1, unnest($2::int[]), 'global' ON CONFLICT DO NOTHING`,
        [roleId, groups]
      );
    }
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

/**
 * Extra roles each user holds beyond their ladder rung — the custom and seeded
 * roles that the Users page cannot show from `users.role` alone (0.97).
 *
 * Without this the page states someone's access and is wrong: a Viewer holding
 * "Announcements manager" and a space-scoped "Space editor" renders as plain
 * "Viewer", so an admin auditing access from the obvious page gets the obvious
 * answer and it is incomplete. Returns a map of user id → role labels, deduped,
 * with the space count where a grant is scoped.
 */
export async function extraRolesByUser(): Promise<Map<number, string[]>> {
  const rows = await q<{ user_id: number; name: string; scoped: number }>(
    `SELECT u.id AS user_id, r.name,
            count(*) FILTER (WHERE ra.scope_type = 'space')::int AS scoped
       FROM users u
       JOIN role_assignments ra
         ON ra.user_id = u.id
         OR ra.group_id IN (SELECT group_id FROM group_members WHERE user_id = u.id)
       JOIN roles r ON r.id = ra.role_id
      WHERE NOT (r.is_builtin AND r.key = ANY($1::text[]))
      GROUP BY u.id, r.name
      ORDER BY r.name`,
    [LADDER_ROLE_KEYS]
  );
  const out = new Map<number, string[]>();
  for (const r of rows) {
    const label = r.scoped > 0 ? `${r.name} (${r.scoped} space${r.scoped === 1 ? "" : "s"})` : r.name;
    out.set(r.user_id, [...(out.get(r.user_id) ?? []), label]);
  }
  return out;
}

// --- Handbooks (1.18.0) ------------------------------------------------------------
//
// The handbook tables' queries (schema: "Handbooks 1.18.0" in SCHEMA_SQL).
// Decisions — who builds, who reads, what is addable, the audit — are
// lib/handbooks'; these only read and write rows. The contents are only
// ever written through mutateHandbookContents, which locks the handbook row
// and rewrites sections and items in one transaction, so two editors saving
// at once serialise rather than interleave. Nothing here calls another
// function that takes a pool client while it holds one.

/**
 * SQL predicate: is the user `userExpr` (`$1`, `u.id`, …: a placeholder or
 * column this module or its caller writes, never input) in the audience of
 * the handbook row `h`? Status is not tested — callers add
 * `h.status = 'published'` where a reader is meant. A space handbook only
 * ever reaches people who can read its owning space (the same set
 * readableSpaceIdsSql and spaceScopeFor answer), and 'groups' narrows within
 * them; a workspace handbook reaches everyone, or the chosen groups.
 *
 * The owning-space test is an EXISTS on that one space (public/internal,
 * space.read_all held globally, or space.member on it) rather than
 * `space_id IN (readableSpaceIdsSql(…))`: the same set, but the IN form
 * rebuilt every readable space per user, and this predicate runs per user
 * inside the audience ceiling (ACK_DOC_VISIBILITY) and the progress counts.
 */
export function handbookAudienceAdmitsSql(h: string, userExpr: string): string {
  return `((${h}.space_id IS NULL OR EXISTS (
        SELECT 1 FROM spaces hbs
         WHERE hbs.id = ${h}.space_id
           AND (hbs.visibility IN ('public', 'internal')
                OR ${HOLDS_GLOBALLY("space.read_all", userExpr)}
                OR ${HOLDS_ON_SPACE("space.member", "hbs.id", userExpr)})))
      AND (${h}.audience <> 'groups' OR EXISTS (
        SELECT 1 FROM handbook_audience hba JOIN group_members hbgm ON hbgm.group_id = hba.group_id
         WHERE hba.handbook_id = ${h}.id AND hbgm.user_id = ${userExpr})))`;
}

/** A handbook row with its owner's space and audience groups. */
export interface HandbookRow {
  id: number;
  title: string;
  introduction: string;
  space_id: number | null;
  space_name: string | null;
  space_slug: string | null;
  space_icon: string | null;
  status: "draft" | "published";
  audience: "all" | "groups";
  confirm_whole: number;
  require_signature: number;
  created_by: number | null;
  created_by_name: string;
  created_at: string;
  updated_by_name: string;
  updated_at: string;
  published_at: string | null;
  group_ids: number[];
}

/** A section row. */
export interface HandbookSectionRow {
  id: number;
  handbook_id: number;
  title: string;
  position: number;
}

/**
 * An item row joined to its document and space. `version_id` is what a
 * whole-handbook confirmation is of (the fingerprint): the confirmation
 * marker's version (ack_version_id) for a policy that asks for
 * confirmation — the one the per-document confirmation records against —
 * else the latest version. The facts the reader and the printed copy show
 * — `version`, `version_at`, the approver, the Effective date and the
 * publisher the Owner falls back to — are the LATEST version's: the text
 * the reader is shown (an edit kept without asking again leaves the marker
 * behind, but it is the current text). `live` = published and not in the
 * trash (readers see only live items).
 */
export interface HandbookItemRow {
  id: number;
  handbook_id: number;
  section_id: number;
  position: number;
  doc_id: number;
  title: string;
  type: DocType;
  doc_status: "draft" | "published";
  live: boolean;
  space_id: number;
  space_name: string;
  space_slug: string;
  space_icon: string;
  /** The fingerprint's version: the marker's for a policy that asks for confirmation, else the latest. */
  version_id: number | null;
  /** The latest version's ordinal ("v4"); null before the first version. */
  version: number | null;
  /** When the latest version was written. */
  version_at: string | null;
  updated_at: string;
  find_mode: "space" | "handbook_only";
  /** Effectively handbook-only: stored so AND in a published handbook (effectiveHandbookOnlySql, the no-orphans rule). */
  effective_handbook_only: boolean;
  ack_required: number;
  ack_signature: number;
  summary_points: string[];
  applies_to: string;
  /**
   * The policy page's Owner fact, one rule for the reader and the printed
   * copy, and the compliance portal's own order (POLICY_OWNER_PICK, shared
   * with complianceDocs): the policy's own owner
   * (policy_settings.owner_user_id), else its space's Policy owner
   * (spaces.policy_defaults), else whoever switched the requirement on
   * (policy_settings.requested_by), the first that is an active account;
   * then, where the portal shows nobody, whoever published the latest
   * version, else that version's author, else the document's byline.
   */
  owner_name: string;
  /** Who approved the latest version (doc_versions.approved_by_name); '' when it went live without a review. */
  approver_name: string;
  /** The Effective fact: when the latest version was written (= version_at). */
  effective_at: string | null;
}

const HANDBOOK_SELECT = `
  SELECT h.id, h.title, h.introduction, h.space_id, s.name AS space_name, s.slug AS space_slug, s.icon AS space_icon,
         h.status, h.audience, h.confirm_whole, h.require_signature, h.created_by, h.created_by_name,
         h.created_at, h.updated_by_name, h.updated_at, h.published_at,
         COALESCE((SELECT array_agg(ha.group_id ORDER BY ha.group_id) FROM handbook_audience ha WHERE ha.handbook_id = h.id),
                  '{}'::int[]) AS group_ids
    FROM handbooks h LEFT JOIN spaces s ON s.id = h.space_id`;

/** Every handbook (the domain filters by who may see it), title order. */
export async function listHandbookRows(): Promise<HandbookRow[]> {
  return q<HandbookRow>(`${HANDBOOK_SELECT} ORDER BY lower(h.title), h.id`);
}

export async function getHandbookRow(id: number): Promise<HandbookRow | undefined> {
  return (await q<HandbookRow>(`${HANDBOOK_SELECT} WHERE h.id = $1`, [id]))[0];
}

/** The sections of these handbooks, in order. */
export async function listHandbookSectionRows(handbookIds: number[]): Promise<HandbookSectionRow[]> {
  if (handbookIds.length === 0) return [];
  return q<HandbookSectionRow>(
    `SELECT id, handbook_id, title, position FROM handbook_sections
      WHERE handbook_id = ANY($1::int[]) ORDER BY handbook_id, position, id`,
    [handbookIds]
  );
}

/** The items of these handbooks with their documents, in reading order; trashed documents are left out. */
export async function listHandbookItemRows(handbookIds: number[]): Promise<HandbookItemRow[]> {
  if (handbookIds.length === 0) return [];
  return q<HandbookItemRow>(
    `SELECT hi.id, hi.handbook_id, hi.section_id, hi.position, d.id AS doc_id, d.title, d.type,
            d.status AS doc_status, (d.status = 'published') AS live,
            d.space_id, s.name AS space_name, s.slug AS space_slug, s.icon AS space_icon,
            CASE WHEN d.ack_required = 1 AND d.ack_version_id IS NOT NULL THEN mv.id ELSE lv.id END AS version_id,
            lv.created_at AS version_at,
            ${VERSION_REV("lv.id")} AS version,
            d.updated_at, d.find_mode, ${effectiveHandbookOnlySql("d")} AS effective_handbook_only,
            d.ack_required, d.ack_signature, d.summary_points, d.applies_to,
            COALESCE(po.name, NULLIF(lv.published_by_name, ''), NULLIF(lv.author, ''), d.author, '') AS owner_name,
            COALESCE(lv.approved_by_name, '') AS approver_name,
            lv.created_at AS effective_at
       FROM handbook_items hi
       JOIN handbook_sections hs ON hs.id = hi.section_id
       JOIN documents d ON d.id = hi.document_id
       JOIN spaces s ON s.id = d.space_id
       -- The latest version: the facts.
       LEFT JOIN LATERAL (
         SELECT v.id, v.created_at, v.published_by_name, v.author, v.approved_by_name FROM doc_versions v
          WHERE v.document_id = d.id
          ORDER BY v.created_at DESC, v.id DESC
          LIMIT 1
       ) lv ON true
       -- The confirmation marker's version (a policy that asks): the fingerprint only.
       LEFT JOIN doc_versions mv ON mv.id = d.ack_version_id AND mv.document_id = d.id
       LEFT JOIN policy_settings ps ON ps.document_id = d.id
       LEFT JOIN LATERAL (
         SELECT COALESCE(NULLIF(o.name, ''), o.username) AS name FROM users o WHERE ${POLICY_OWNER_PICK("ps", "s")}
       ) po ON true
      WHERE hi.handbook_id = ANY($1::int[]) AND d.deleted_at IS NULL
      ORDER BY hi.handbook_id, hs.position, hs.id, hi.position, hi.id`,
    [handbookIds]
  );
}

/** What createHandbookRow writes. */
export interface HandbookRowInput {
  title: string;
  introduction: string;
  space_id: number | null;
  audience: "all" | "groups";
  group_ids: number[];
  confirm_whole: boolean;
  require_signature: boolean;
}

async function writeHandbookAudience(client: Queryable, id: number, groupIds: number[]): Promise<void> {
  await client.query("DELETE FROM handbook_audience WHERE handbook_id = $1", [id]);
  if (groupIds.length === 0) return;
  // Unknown group ids are dropped (the join), never an FK error.
  await client.query(
    `INSERT INTO handbook_audience (handbook_id, group_id)
     SELECT $1, g.id FROM groups g WHERE g.id = ANY($2::int[]) ON CONFLICT DO NOTHING`,
    [id, groupIds]
  );
}

/** A new draft handbook with one empty section titled `firstSection`; answers its id. */
export async function createHandbookRow(
  input: HandbookRowInput,
  actor: { id: number; name: string },
  firstSection: string
): Promise<number> {
  await ready();
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    const r = await client.query<{ id: number }>(
      `INSERT INTO handbooks (title, introduction, space_id, audience, confirm_whole, require_signature,
                              created_by, created_by_name, updated_by_name)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8) RETURNING id`,
      [
        input.title,
        input.introduction,
        input.space_id,
        input.audience,
        input.confirm_whole ? 1 : 0,
        input.require_signature ? 1 : 0,
        actor.id,
        actor.name,
      ]
    );
    const id = r.rows[0].id;
    await writeHandbookAudience(client, id, input.audience === "groups" ? input.group_ids : []);
    await client.query("INSERT INTO handbook_sections (handbook_id, title, position) VALUES ($1, $2, 0)", [id, firstSection]);
    await client.query("COMMIT");
    return id;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/**
 * SQL: is the locked handbook row's updated_at still the token the editor
 * loaded (`param`, an ISO string, or NULL for no check)? Compared to the
 * millisecond, the precision the token crosses the wire with (toIso).
 */
const HANDBOOK_TOKEN_FRESH = (param: string) =>
  `(${param}::timestamptz IS NULL OR date_trunc('milliseconds', updated_at) = date_trunc('milliseconds', ${param}::timestamptz))`;

/**
 * Change the details (any subset) under the handbook's row lock; `group_ids`
 * replaces the audience groups. Answers the new updated_at, null for an
 * unknown handbook, or "conflict" (nothing written) when `ifUpdatedAt` is
 * given and the row moved since the editor loaded it.
 */
export async function updateHandbookRow(
  id: number,
  patch: Partial<HandbookRowInput>,
  actorName: string,
  opts: { ifUpdatedAt?: string } = {}
): Promise<string | null | "conflict"> {
  await ready();
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    const locked = await client.query<{ fresh: boolean }>(
      `SELECT ${HANDBOOK_TOKEN_FRESH("$2")} AS fresh FROM handbooks WHERE id = $1 FOR UPDATE`,
      [id, opts.ifUpdatedAt ?? null]
    );
    if (locked.rowCount === 0 || !locked.rows[0].fresh) {
      await client.query("ROLLBACK");
      return locked.rowCount === 0 ? null : "conflict";
    }
    const sets: string[] = [];
    const vals: unknown[] = [id];
    const put = (col: string, v: unknown) => {
      vals.push(v);
      sets.push(`${col} = $${vals.length}`);
    };
    if (patch.title !== undefined) put("title", patch.title);
    if (patch.introduction !== undefined) put("introduction", patch.introduction);
    if (patch.space_id !== undefined) put("space_id", patch.space_id);
    if (patch.audience !== undefined) put("audience", patch.audience);
    if (patch.confirm_whole !== undefined) put("confirm_whole", patch.confirm_whole ? 1 : 0);
    if (patch.require_signature !== undefined) put("require_signature", patch.require_signature ? 1 : 0);
    put("updated_by_name", actorName);
    // clock_timestamp(), not now(): a save that waited on the lock stamps a
    // time after the one it waited for, so the token only moves forward.
    const r = await client.query<{ updated_at: string }>(
      `UPDATE handbooks SET ${sets.join(", ")}, updated_at = clock_timestamp() WHERE id = $1 RETURNING updated_at`,
      vals
    );
    if (r.rowCount === 0) {
      await client.query("ROLLBACK");
      return null;
    }
    if (patch.audience === "all") await writeHandbookAudience(client, id, []);
    else if (patch.group_ids !== undefined) await writeHandbookAudience(client, id, patch.group_ids);
    await client.query("COMMIT");
    return r.rows[0].updated_at;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/** Publish or unpublish; published_at is stamped on every publish. False for an unknown handbook. */
export async function setHandbookStatusRow(id: number, status: "draft" | "published", actorName: string): Promise<boolean> {
  const r = await q(
    `UPDATE handbooks SET status = $2, updated_by_name = $3, updated_at = clock_timestamp(),
            published_at = CASE WHEN $2 = 'published' THEN now() ELSE published_at END
      WHERE id = $1 RETURNING id`,
    [id, status, actorName]
  );
  return r.length > 0;
}

/** Delete a handbook (sections, items and audience go with it; confirmation records stay). */
export async function deleteHandbookRow(id: number): Promise<boolean> {
  return (await q("DELETE FROM handbooks WHERE id = $1 RETURNING id", [id])).length > 0;
}

/** The Contents card as the writer sees it: sections in order, each with its doc ids in order. */
export interface HandbookContentsDraft {
  sections: { id: number | null; title: string; doc_ids: number[] }[];
}

/**
 * Rewrite a handbook's contents under its row lock. `fn` gets the current
 * contents and answers the new ones (or throws, which rolls back and
 * rethrows); it must not query (the transaction's client is held). A
 * section id that is not this handbook's is treated as a new section.
 * Items keep their row when they stay (moved by UPDATE), sections dropped
 * from the answer are deleted after their items have moved. Answers the
 * contents before and after with the new updated_at, null for an unknown
 * handbook, or "conflict" (nothing written, `fn` not called) when
 * `ifUpdatedAt` is given and the row moved since the editor loaded it.
 */
export async function mutateHandbookContents(
  id: number,
  fn: (current: HandbookContentsDraft) => HandbookContentsDraft,
  actorName: string,
  opts: { ifUpdatedAt?: string } = {}
): Promise<{ before: HandbookContentsDraft; after: HandbookContentsDraft; updated_at: string } | null | "conflict"> {
  await ready();
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    const locked = await client.query<{ fresh: boolean }>(
      `SELECT ${HANDBOOK_TOKEN_FRESH("$2")} AS fresh FROM handbooks WHERE id = $1 FOR UPDATE`,
      [id, opts.ifUpdatedAt ?? null]
    );
    if (locked.rowCount === 0 || !locked.rows[0].fresh) {
      await client.query("ROLLBACK");
      return locked.rowCount === 0 ? null : "conflict";
    }
    const secRows = (
      await client.query<{ id: number; title: string }>(
        "SELECT id, title FROM handbook_sections WHERE handbook_id = $1 ORDER BY position, id",
        [id]
      )
    ).rows;
    const itemRows = (
      await client.query<{ section_id: number; document_id: number }>(
        "SELECT section_id, document_id FROM handbook_items WHERE handbook_id = $1 ORDER BY position, id",
        [id]
      )
    ).rows;
    const before: HandbookContentsDraft = {
      sections: secRows.map((s) => ({
        id: s.id,
        title: s.title,
        doc_ids: itemRows.filter((i) => i.section_id === s.id).map((i) => i.document_id),
      })),
    };
    const next = fn(structuredClone(before));
    const known = new Set(secRows.map((s) => s.id));
    const after: HandbookContentsDraft = { sections: [] };
    for (let i = 0; i < next.sections.length; i++) {
      const s = next.sections[i];
      let sid: number;
      if (s.id !== null && known.has(s.id)) {
        sid = s.id;
        await client.query("UPDATE handbook_sections SET title = $2, position = $3 WHERE id = $1", [sid, s.title, i]);
      } else {
        const ins = await client.query<{ id: number }>(
          "INSERT INTO handbook_sections (handbook_id, title, position) VALUES ($1, $2, $3) RETURNING id",
          [id, s.title, i]
        );
        sid = ins.rows[0].id;
      }
      after.sections.push({ id: sid, title: s.title, doc_ids: [...s.doc_ids] });
    }
    const docIds: number[] = [];
    const sectionIds: number[] = [];
    const positions: number[] = [];
    for (const s of after.sections) {
      s.doc_ids.forEach((d, p) => {
        docIds.push(d);
        sectionIds.push(s.id!);
        positions.push(p);
      });
    }
    await client.query("DELETE FROM handbook_items WHERE handbook_id = $1 AND NOT (document_id = ANY($2::int[]))", [id, docIds]);
    if (docIds.length > 0) {
      await client.query(
        `INSERT INTO handbook_items (handbook_id, document_id, section_id, position)
         SELECT $1, x.doc, x.sec, x.pos FROM unnest($2::int[], $3::int[], $4::int[]) AS x(doc, sec, pos)
         ON CONFLICT (handbook_id, document_id) DO UPDATE SET section_id = EXCLUDED.section_id, position = EXCLUDED.position`,
        [id, docIds, sectionIds, positions]
      );
    }
    await client.query("DELETE FROM handbook_sections WHERE handbook_id = $1 AND NOT (id = ANY($2::int[]))", [
      id,
      after.sections.map((s) => s.id!),
    ]);
    const stamped = await client.query<{ updated_at: string }>(
      "UPDATE handbooks SET updated_at = clock_timestamp(), updated_by_name = $2 WHERE id = $1 RETURNING updated_at",
      [id, actorName]
    );
    await client.query("COMMIT");
    return { before, after, updated_at: stamped.rows[0].updated_at };
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/**
 * The documents among `docIds` a handbook may hold: live, published, not a
 * branch and not retired, in one of `spaceIds` ("all" = any space). Answers
 * the ids that qualify.
 */
export async function addableHandbookDocIds(docIds: number[], spaceIds: "all" | number[]): Promise<number[]> {
  if (docIds.length === 0) return [];
  const rows = await q<{ id: number }>(
    `SELECT d.id FROM documents d
      WHERE d.id = ANY($1::int[]) AND d.status = 'published' AND d.deleted_at IS NULL
        AND d.branch_of IS NULL AND d.ack_retired_at IS NULL
        AND ($2::int[] IS NULL OR d.space_id = ANY($2::int[]))`,
    [docIds, spaceIds === "all" ? null : spaceIds]
  );
  return rows.map((r) => r.id);
}

/** A row of the editor's "Add policies" search. */
export interface HandbookCandidateRow {
  id: number;
  title: string;
  type: DocType;
  space_id: number;
  space_name: string;
  space_icon: string;
  version: number | null;
  updated_at: string;
  in_handbook: boolean;
}

/**
 * The "Add policies" search: documents addableHandbookDocIds would accept,
 * in `spaceIds`, matching `q` in the title (or the full-text index), of
 * `type` when given, in `spaceId` when given. Policies first, then title.
 */
export async function handbookCandidateRows(opts: {
  handbookId: number | null;
  spaceIds: "all" | number[];
  q: string;
  type: DocType | null;
  spaceId: number | null;
  limit: number;
}): Promise<HandbookCandidateRow[]> {
  const like = `%${opts.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  return q<HandbookCandidateRow>(
    `SELECT d.id, d.title, d.type, d.space_id, s.name AS space_name, s.icon AS space_icon, d.updated_at,
            NULLIF((SELECT COUNT(*) FROM doc_versions v WHERE v.document_id = d.id), 0)::int AS version,
            EXISTS (SELECT 1 FROM handbook_items hi WHERE hi.handbook_id = $1 AND hi.document_id = d.id) AS in_handbook
       FROM documents d JOIN spaces s ON s.id = d.space_id
      WHERE d.status = 'published' AND d.deleted_at IS NULL AND d.branch_of IS NULL AND d.ack_retired_at IS NULL
        AND ($2::int[] IS NULL OR d.space_id = ANY($2::int[]))
        AND ($3 = '' OR d.title ILIKE $4 OR d.search @@ websearch_to_tsquery('english', $3))
        AND ($5::text IS NULL OR d.type = $5)
        AND ($6::int IS NULL OR d.space_id = $6)
      ORDER BY (d.type = 'policy') DESC, (d.type = 'sop') DESC, lower(d.title), d.id
      LIMIT $7`,
    [
      opts.handbookId,
      opts.spaceIds === "all" ? null : opts.spaceIds,
      opts.q,
      like,
      opts.type,
      opts.spaceId,
      opts.limit,
    ]
  );
}

/**
 * Store "Where people find it" on a document. Metadata only: updated_at
 * (the editor's conflict token) and the confirmation marker do not move.
 * Answers the previous value, or null for an unknown document.
 */
export async function setDocumentFindMode(docId: number, mode: "space" | "handbook_only"): Promise<"space" | "handbook_only" | null> {
  const r = await q<{ before: "space" | "handbook_only" }>(
    `UPDATE documents d SET find_mode = $2 FROM (SELECT id, find_mode FROM documents WHERE id = $1) old
      WHERE d.id = old.id RETURNING old.find_mode AS before`,
    [docId, mode]
  );
  return r[0]?.before ?? null;
}

/**
 * Store "Where people find it" on several documents in one statement
 * (setDocumentFindMode's rule: metadata only). Answers each changed
 * document's previous value; an unknown document is left out.
 */
export async function setDocumentFindModes(
  changes: { doc_id: number; find_mode: "space" | "handbook_only" }[]
): Promise<Map<number, "space" | "handbook_only">> {
  if (changes.length === 0) return new Map();
  const r = await q<{ id: number; before: "space" | "handbook_only" }>(
    `UPDATE documents d SET find_mode = v.mode
       FROM unnest($1::int[], $2::text[]) AS v(id, mode), documents old
      WHERE d.id = v.id AND old.id = v.id
      RETURNING d.id, old.find_mode AS before`,
    [changes.map((c) => c.doc_id), changes.map((c) => c.find_mode)]
  );
  return new Map(r.map((x) => [x.id, x.before]));
}

/** Live documents' space and stored find_mode, for a batch of find-mode changes; trashed or unknown ids are left out. */
export async function documentFindModeRows(
  docIds: number[]
): Promise<{ id: number; space_id: number; find_mode: "space" | "handbook_only" }[]> {
  if (docIds.length === 0) return [];
  return q(
    "SELECT id, space_id, find_mode FROM documents WHERE id = ANY($1::int[]) AND deleted_at IS NULL",
    [docIds]
  );
}

/**
 * What the connector's read_handbook (1.18.2) needs of the documents a
 * handbook opens, in one query: the status, the next review and, only when
 * asked, the text. Trashed or unknown ids are left out.
 */
export async function handbookDocumentRows(
  docIds: number[],
  withContent: boolean
): Promise<{ id: number; status: string; review_due_at: string | null; content?: string }[]> {
  if (docIds.length === 0) return [];
  return q(
    `SELECT id, status, review_due_at${withContent ? ", content" : ""}
       FROM documents WHERE id = ANY($1::int[]) AND deleted_at IS NULL`,
    [docIds]
  );
}

/** documents.find_mode as stored and after the no-orphans rule (effectiveHandbookOnlySql); null for an unknown document. */
export async function documentFindModeRow(
  docId: number
): Promise<{ find_mode: "space" | "handbook_only"; effective_handbook_only: boolean } | null> {
  const r = await q<{ find_mode: "space" | "handbook_only"; effective_handbook_only: boolean }>(
    `SELECT d.find_mode, ${effectiveHandbookOnlySql("d")} AS effective_handbook_only FROM documents d WHERE d.id = $1`,
    [docId]
  );
  return r[0] ?? null;
}

/**
 * Does a PUBLISHED handbook whose audience holds this user contain this
 * live, published document (in `handbookId` only, when given)?
 */
export async function publishedHandbookAdmits(userId: number, docId: number, handbookId: number | null): Promise<boolean> {
  const r = await q<{ ok: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM handbook_items hi
         JOIN handbooks h ON h.id = hi.handbook_id
         JOIN documents d ON d.id = hi.document_id
        WHERE hi.document_id = $2 AND h.status = 'published'
          AND d.status = 'published' AND d.deleted_at IS NULL
          AND ($3::int IS NULL OR h.id = $3)
          AND ${handbookAudienceAdmitsSql("h", "$1")}
     ) AS ok`,
    [userId, docId, handbookId]
  );
  return r[0]?.ok === true;
}

/**
 * "Require a typed signature" for someone who reads this document only
 * through handbooks: is it on in ANY published handbook whose audience
 * holds this user and which holds this live, published document? (One with
 * the switch off cannot be named to step around one with it on.)
 */
export async function publishedHandbookRequiresSignature(userId: number, docId: number): Promise<boolean> {
  const r = await q<{ ok: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM handbook_items hi
         JOIN handbooks h ON h.id = hi.handbook_id
         JOIN documents d ON d.id = hi.document_id
        WHERE hi.document_id = $2 AND h.status = 'published' AND h.require_signature = 1
          AND d.status = 'published' AND d.deleted_at IS NULL
          AND ${handbookAudienceAdmitsSql("h", "$1")}
     ) AS ok`,
    [userId, docId]
  );
  return r[0]?.ok === true;
}

/** The spaces of every document a handbook holds, trashed ones and drafts included (what publishing it would open). */
export async function handbookItemSpaceIds(handbookId: number): Promise<number[]> {
  return (
    await q<{ space_id: number }>(
      `SELECT DISTINCT d.space_id FROM handbook_items hi JOIN documents d ON d.id = hi.document_id
        WHERE hi.handbook_id = $1 ORDER BY d.space_id`,
      [handbookId]
    )
  ).map((r) => r.space_id);
}

/** Per document, the handbooks it is in (title order). */
export async function handbooksForDocumentRows(
  docIds: number[]
): Promise<{ doc_id: number; id: number; title: string; status: "draft" | "published" }[]> {
  if (docIds.length === 0) return [];
  return q(
    `SELECT hi.document_id AS doc_id, h.id, h.title, h.status
       FROM handbook_items hi JOIN handbooks h ON h.id = hi.handbook_id
      WHERE hi.document_id = ANY($1::int[])
      ORDER BY hi.document_id, lower(h.title), h.id`,
    [docIds]
  );
}

/** The group ids a user belongs to. */
export async function groupIdsOfUser(userId: number): Promise<number[]> {
  return (await q<{ group_id: number }>("SELECT group_id FROM group_members WHERE user_id = $1", [userId])).map(
    (r) => r.group_id
  );
}

/** Every group, name order (the audience picker). */
export async function listGroupNames(): Promise<{ id: number; name: string }[]> {
  return q("SELECT id, name FROM groups ORDER BY lower(name), id");
}

/**
 * Whole-handbook progress over the active accounts in the audience: how
 * many there are, and how many hold a handbook confirmation of these
 * contents (`fingerprint`).
 */
export async function handbookProgressCounts(id: number, fingerprint: string): Promise<{ audience: number; confirmed: number }> {
  const r = await q<{ audience: number; confirmed: number }>(
    `SELECT COUNT(*)::int AS audience,
            COUNT(*) FILTER (WHERE EXISTS (
              SELECT 1 FROM handbook_confirmations hc
               WHERE hc.handbook_id = h.id AND hc.user_id = u.id AND hc.fingerprint = $2))::int AS confirmed
       FROM handbooks h JOIN users u ON u.status = 'active'
      WHERE h.id = $1 AND ${handbookAudienceAdmitsSql("h", "u.id")}`,
    [id, fingerprint]
  );
  return r[0] ?? { audience: 0, confirmed: 0 };
}

/** What a whole-handbook confirmation records (handbook_confirmations). */
export interface HandbookConfirmationInput {
  handbook_id: number;
  handbook_title: string;
  user_id: number;
  user_name: string;
  fingerprint: string;
  items: { doc_id: number; version_id: number | null }[];
  policies_confirmed: number;
  signed_name: string | null;
  ip: string;
  user_agent: string;
}

/**
 * Write one whole-handbook confirmation (on `client` when inside a
 * transaction); answers its id and time, or null when this person already
 * holds a record of these contents (idx_handbook_conf_once: a concurrent
 * submit won, and nothing is written twice).
 */
export async function insertHandbookConfirmation(
  client: Queryable | null,
  row: HandbookConfirmationInput
): Promise<{ id: number; at: string } | null> {
  if (!client) await ready();
  const r = await (client ?? pool()).query<{ id: number; at: string }>(
    `INSERT INTO handbook_confirmations
       (handbook_id, handbook_title, user_id, user_name, fingerprint, items, policies_confirmed, signed_name, ip, user_agent)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10)
     ON CONFLICT (handbook_id, user_id, fingerprint) DO NOTHING
     RETURNING id, confirmed_at AS at`,
    [
      row.handbook_id,
      row.handbook_title,
      row.user_id,
      row.user_name,
      row.fingerprint,
      JSON.stringify(row.items),
      row.policies_confirmed,
      row.signed_name,
      row.ip,
      row.user_agent.slice(0, 300),
    ]
  );
  return r.rows[0] ?? null;
}

/** When this person last confirmed the handbook: of these contents when `fingerprint` is given, else of any. */
export async function latestHandbookConfirmation(
  handbookId: number,
  userId: number,
  fingerprint?: string
): Promise<{ at: string; fingerprint: string } | null> {
  const r = await q<{ at: string; fingerprint: string }>(
    `SELECT confirmed_at AS at, fingerprint FROM handbook_confirmations
      WHERE handbook_id = $1 AND user_id = $2 AND ($3::text IS NULL OR fingerprint = $3)
      ORDER BY confirmed_at DESC, id DESC LIMIT 1`,
    [handbookId, userId, fingerprint ?? null]
  );
  return r[0] ?? null;
}
// --- end Handbooks (1.18.0) ------------------------------------------------------------
