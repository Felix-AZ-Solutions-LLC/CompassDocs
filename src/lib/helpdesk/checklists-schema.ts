// Helpdesk 1.19.2: checklists' schema (agent W3). Kept apart from
// lib/helpdesk/checklists (server code) so lib/db's SCHEMA string can append
// it without importing anything. Additive and idempotent; append after
// hd_tickets, hd_teams and hd_request_types (it references them).
//
//   hd_checklist_templates      a reusable list (Desk settings → Checklists):
//                               its name, its items as JSON
//                               ([{ key, title, required, team_id, due_days }],
//                               HdChecklistTemplateItem) and the request types
//                               that add it to every new request. Workflow
//                               tasks name templates in their own definition
//                               (HdTaskStepDefB.checklist_ids).
//   hd_ticket_checklists        one checklist on one ticket, copied from a
//                               template when added (a later template edit
//                               never changes a ticket's copy). source: manual
//                               | request_type | workflow (source_ref: the
//                               workflow step key). A ticket holds several.
//   hd_ticket_checklist_items   its items in order: required, the owner team,
//                               the due date (business days counted in a team
//                               calendar when added), and who ticked it when.
//                               ticket_id is kept on the item too, so the
//                               solve check is one indexed lookup.
// Agents only: requesters, CCs and portal customers never read these.
//
// 1.20.14: drafts from Claude (hd_draft_checklist, Claude in the desk's
// draft_checklist). published = 0 is a new template that is still a draft:
// it is in no picker, adds itself to nothing and a workflow task can't name
// it until a person publishes it in Desk settings → Checklists. On a
// published template, `draft` holds proposed changes ({ name, items,
// request_type_ids }) while the live copy stays as it is. draft_by_name,
// draft_at and draft_via ('mcp' | 'claude_desk') say who asked for the draft
// and where. Existing templates get published = 1 and no draft: unchanged.
//
// 1.43.0: an item can be in a section, be someone's, carry a note and be
// marked "can't be done". Existing items have none of it: unchanged.
//   section                  the part of the list it is in ('' = none)
//   assignee_id, with_owner  whose it is: a person, or (1) whoever owns the
//                            ticket at the time. Neither: anyone's
//   note, note_by_name       one note on the item, and who wrote it
//   cant_at, cant_by(_name), cant_why   it can't be done, who said so and why;
//                            such an item is settled: it no longer holds the
//                            solve (lib/helpdesk/checklists requiredOpenItems)
//   told_at                  when its person was told it is theirs (the same
//                            sweep, so several given together are one notice)
//   due_soon_at, late_at     when the working-day-before and the late notice
//                            were claimed (lib/helpdesk/checklist-chase). Items
//                            already late when the columns came start as
//                            claimed: nobody is told about last month.
// hd_recurring.checklist_ids  the checklists each ticket of a schedule gets.
// hd_checklist_auto_adds      a checklist a rule added to a ticket, so one an
//                             agent takes off again isn't put back by the same
//                             rule on the ticket's next change.

export const HD_CHECKLISTS_SCHEMA = `
CREATE TABLE IF NOT EXISTS hd_checklist_templates (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL,
  items jsonb NOT NULL DEFAULT '[]',
  request_type_ids integer[] NOT NULL DEFAULT '{}',
  created_by integer REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS hd_ticket_checklists (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ticket_id integer NOT NULL REFERENCES hd_tickets(id) ON DELETE CASCADE,
  template_id integer REFERENCES hd_checklist_templates(id) ON DELETE SET NULL,
  name text NOT NULL,
  source text NOT NULL DEFAULT 'manual',
  source_ref text NOT NULL DEFAULT '',
  added_by integer REFERENCES users(id) ON DELETE SET NULL,
  added_by_name text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_hd_ticket_checklists_ticket ON hd_ticket_checklists (ticket_id, id);
CREATE INDEX IF NOT EXISTS idx_hd_ticket_checklists_template ON hd_ticket_checklists (template_id);
CREATE TABLE IF NOT EXISTS hd_ticket_checklist_items (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  checklist_id integer NOT NULL REFERENCES hd_ticket_checklists(id) ON DELETE CASCADE,
  ticket_id integer NOT NULL REFERENCES hd_tickets(id) ON DELETE CASCADE,
  position integer NOT NULL DEFAULT 0,
  title text NOT NULL,
  required integer NOT NULL DEFAULT 0,
  team_id integer REFERENCES hd_teams(id) ON DELETE SET NULL,
  due_date date,
  due_at timestamptz,
  done_at timestamptz,
  done_by integer REFERENCES users(id) ON DELETE SET NULL,
  done_by_name text NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_hd_checklist_items_list ON hd_ticket_checklist_items (checklist_id, position, id);
ALTER TABLE hd_checklist_templates ADD COLUMN IF NOT EXISTS published integer NOT NULL DEFAULT 1;
ALTER TABLE hd_checklist_templates ADD COLUMN IF NOT EXISTS draft jsonb;
ALTER TABLE hd_checklist_templates ADD COLUMN IF NOT EXISTS draft_by integer REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE hd_checklist_templates ADD COLUMN IF NOT EXISTS draft_by_name text NOT NULL DEFAULT '';
ALTER TABLE hd_checklist_templates ADD COLUMN IF NOT EXISTS draft_at timestamptz;
ALTER TABLE hd_checklist_templates ADD COLUMN IF NOT EXISTS draft_via text NOT NULL DEFAULT '';
ALTER TABLE hd_ticket_checklist_items ADD COLUMN IF NOT EXISTS section text NOT NULL DEFAULT '';
ALTER TABLE hd_ticket_checklist_items ADD COLUMN IF NOT EXISTS assignee_id integer REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE hd_ticket_checklist_items ADD COLUMN IF NOT EXISTS with_owner integer NOT NULL DEFAULT 0;
ALTER TABLE hd_ticket_checklist_items ADD COLUMN IF NOT EXISTS note text NOT NULL DEFAULT '';
ALTER TABLE hd_ticket_checklist_items ADD COLUMN IF NOT EXISTS note_by_name text NOT NULL DEFAULT '';
ALTER TABLE hd_ticket_checklist_items ADD COLUMN IF NOT EXISTS cant_at timestamptz;
ALTER TABLE hd_ticket_checklist_items ADD COLUMN IF NOT EXISTS cant_by integer REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE hd_ticket_checklist_items ADD COLUMN IF NOT EXISTS cant_by_name text NOT NULL DEFAULT '';
ALTER TABLE hd_ticket_checklist_items ADD COLUMN IF NOT EXISTS cant_why text NOT NULL DEFAULT '';
ALTER TABLE hd_ticket_checklist_items ADD COLUMN IF NOT EXISTS told_at timestamptz;
ALTER TABLE hd_ticket_checklist_items ADD COLUMN IF NOT EXISTS due_soon_at timestamptz;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass('hd_ticket_checklist_items') AND attname = 'late_at' AND attnum > 0 AND NOT attisdropped) THEN
    ALTER TABLE hd_ticket_checklist_items ADD COLUMN late_at timestamptz;
    UPDATE hd_ticket_checklist_items SET due_soon_at = now(), late_at = now() WHERE done_at IS NULL AND due_at <= now();
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_hd_checklist_items_mine ON hd_ticket_checklist_items (assignee_id) WHERE done_at IS NULL AND cant_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_hd_checklist_items_team ON hd_ticket_checklist_items (team_id) WHERE done_at IS NULL AND cant_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_hd_checklist_items_due ON hd_ticket_checklist_items (due_at) WHERE done_at IS NULL AND cant_at IS NULL AND late_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_hd_checklist_items_ticket ON hd_ticket_checklist_items (ticket_id);
CREATE TABLE IF NOT EXISTS hd_checklist_auto_adds (
  ticket_id integer NOT NULL REFERENCES hd_tickets(id) ON DELETE CASCADE,
  source text NOT NULL,
  source_ref text NOT NULL,
  template_id integer NOT NULL REFERENCES hd_checklist_templates(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (ticket_id, source, source_ref, template_id)
);
CREATE INDEX IF NOT EXISTS idx_hd_checklist_items_required_open ON hd_ticket_checklist_items (ticket_id) WHERE required = 1 AND done_at IS NULL;
`;
