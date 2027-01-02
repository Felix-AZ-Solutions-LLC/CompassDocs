// What a database holds, in one JSON object: how much there is of everything
// people would miss, and a hash of each main table's content. Taken before
// and after an update, the two must be equal (RELEASE-TESTING.md 3.7).
//
//   npx tsx --tsconfig ./tsconfig.test.json test/sample/counts.ts --db postgresql://… [--uploads <folder>]
//
// The hashes name their columns, and only ones that were there in 1.30.0: a
// column a later version adds does not change them.

import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { Client } from "pg";

/** Table → what makes up a row of it. */
const CONTENT: Readonly<Record<string, string>> = {
  spaces: "id, slug, name, description, icon, color, visibility",
  documents: "id, space_id, title, slug, type, status, content, summary, tags, author, created_at, updated_at, deleted_at, branch_of, parent_id, position, publish_at, archive_at, ack_required, ack_retired_at, category_id",
  doc_versions: "id, document_id, title, content, author, note, created_at, published_by, approved_by",
  attachments: "id, document_id, filename, stored_name, mime_type, size",
  change_requests: "id, document_id, kind, title, content, status, created_by, reviewed_by, review_note",
  doc_comments: "id, document_id, user_id, body, created_at, deleted_at",
  users: "id, username, email, name, password_hash, role, status, timezone",
  directory_people: "id, name, title, department, email, phone, office",
  directory_person_links: "person_id, field_key, target_id",
  groups: "id, name",
  group_members: "group_id, user_id",
  acknowledgements: "id, document_id, user_id, acknowledged_at, version_id, content_sha256, statement_text, signed_name",
  policy_assignments: "id, document_id, user_id, due_at, exempt_at, removed_at",
  handbooks: "id, title, status, audience",
  handbook_items: "id, handbook_id, section_id, document_id, position",
  handbook_confirmations: "id, handbook_id, user_id, confirmed_at, fingerprint",
  training_assignments: "id, deck_id, user_id, due_at, completed_at, quiz_score",
  newsletters: "id, subject, body, status",
  announcements: "id, title, body, state",
  hd_teams: "id, name, description, icon",
  hd_team_members: "team_id, user_id, role",
  hd_tickets: "id, number, subject, requester_id, requester_email, team_id, assignee_id, status, priority, category, subcategory, tags, form_answers, source, parent_ticket_id, first_reply_due, resolve_due, first_replied_at, solved_at, closed_at, csat_score, merged_into, deleted_at, created_at",
  hd_messages: "id, ticket_id, author_id, author_name, kind, body, via, attachments, created_at",
  hd_attachments: "id, ticket_id, message_id, filename, stored_name, mime_type, size",
  hd_portal_contacts: "id, email, name",
  hd_workflows: "id, slug, title, definition, published",
  hd_workflow_runs: "id, workflow_id, ticket_id, state, started_at, finished_at",
  hd_workflow_steps: "id, run_id, step_key, kind, state, task_ticket_id, finished_at",
  hd_approvals: "id, run_id, step_id, approver_user_id, decision, note",
  hd_ticket_checklists: "id, ticket_id, name",
  hd_ticket_checklist_items: "id, checklist_id, position, title, required, done_at, done_by",
  hd_automations: "id, name, event, conditions, actions, active, position",
  hd_recurring: "id, team_id, subject, pattern, enabled",
  hd_request_types: "id, slug, title, form, team_id, active",
  hd_canned_responses: "id, title, body, folder",
  hd_macros: "id, title, body, actions",
  hd_custom_fields: "id, key, label, type, options",
  hd_ticket_custom_values: "ticket_id, field_id, value",
  hd_ticket_events: "ticket_id, starts_at, ends_at, place",
  hd_assets: "id, external_id, tag, name",
};

export interface Counts {
  spaces: number;
  documents: number;
  versions: number;
  files: { rows: number; onDisk: number; bytes: number; missing: number } | { rows: number };
  people: number;
  customers: number;
  tickets: Record<string, number>;
  messages: number;
  confirmations: number;
  handbooks: number;
  handbookConfirmations: number;
  workflowRuns: number;
  workflowSteps: number;
  checklists: number;
  checklistItems: number;
  rules: number;
  hashes: Record<string, string>;
}

/** Every file the database names, wherever it is named. */
const FILES = `SELECT stored_name FROM attachments UNION ALL SELECT stored_name FROM attachment_versions UNION ALL SELECT stored_name FROM hd_attachments
  UNION ALL SELECT stored_name FROM newsletter_assets UNION ALL SELECT stored_name FROM newsletter_files UNION ALL SELECT icon_file FROM links WHERE icon_file <> ''`;

export async function counts(opts: { db: string; uploads?: string }): Promise<Counts> {
  const db = new Client({ connectionString: opts.db });
  await db.connect();
  try {
    await db.query("SET TIME ZONE 'UTC'");
    const n = async (from: string) => Number((await db.query(`SELECT count(*) AS n FROM ${from}`)).rows[0].n);
    const named = (await db.query<{ stored_name: string }>(FILES)).rows.map((r) => r.stored_name);
    let files: Counts["files"] = { rows: named.length };
    if (opts.uploads) {
      const dir = opts.uploads;
      const there = existsSync(dir) ? readdirSync(dir).filter((f) => /^[a-f0-9]{32}(\.[a-z0-9]{1,12})?$/.test(f)) : [];
      const have = new Set(there);
      files = { rows: named.length, onDisk: there.length, bytes: there.reduce((sum, f) => sum + statSync(path.join(dir, f)).size, 0), missing: named.filter((f) => !have.has(f)).length };
    }
    const tickets = Object.fromEntries((await db.query<{ status: string; n: string }>("SELECT status, count(*) AS n FROM hd_tickets GROUP BY 1 ORDER BY 1")).rows.map((r) => [r.status, Number(r.n)]));
    const hashes: Record<string, string> = {};
    for (const [table, columns] of Object.entries(CONTENT)) {
      const { rows } = await db.query<{ h: string }>(`SELECT md5(COALESCE(string_agg(h, '' ORDER BY h), '')) AS h FROM (SELECT md5(ROW(${columns})::text) AS h FROM "${table}") x`);
      hashes[table] = rows[0].h;
    }
    return {
      spaces: await n("spaces"),
      documents: await n("documents"),
      versions: await n("doc_versions"),
      files,
      people: await n("users"),
      customers: await n("hd_portal_contacts"),
      tickets,
      messages: await n("hd_messages"),
      confirmations: await n("acknowledgements"),
      handbooks: await n("handbooks"),
      handbookConfirmations: await n("handbook_confirmations"),
      workflowRuns: await n("hd_workflow_runs"),
      workflowSteps: await n("hd_workflow_steps"),
      checklists: await n("hd_ticket_checklists"),
      checklistItems: await n("hd_ticket_checklist_items"),
      rules: await n("hd_automations"),
      hashes,
    };
  } finally {
    await db.end();
  }
}

if (require.main === module) {
  const { values: v } = parseArgs({ options: { db: { type: "string" }, uploads: { type: "string" } } });
  if (!v.db) throw new Error("Usage: counts.ts --db <postgres url> [--uploads <folder>]");
  counts({ db: v.db, uploads: v.uploads }).then(
    (c) => console.log(JSON.stringify(c)),
    (e) => (console.error((e as Error).message), (process.exitCode = 1))
  );
}
