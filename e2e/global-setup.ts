import { Client } from "pg";

// Before the suite: replies and solves on the desk go out at once (1.29.8,
// lib/helpdesk/undo-send). They wait eight seconds by default, and most
// helpdesk specs send one and look for what it did. The wait itself is
// covered by e2e/helpdesk-working-tickets.spec.ts, which turns it on, and by
// test/helpdesk-undo-send.test.ts.
export default async function setup(): Promise<void> {
  const db = new Client({ connectionString: process.env.DATABASE_URL || "postgresql://postgres@127.0.0.1:5599/compass_e2e" });
  await db.connect();
  try {
    await setUndoSeconds(db, 0);
  } finally {
    await db.end();
  }
}

/** The desk's "Time to undo", written as Desk settings keeps it. */
export async function setUndoSeconds(db: Client, seconds: number): Promise<void> {
  await db.query(
    `INSERT INTO settings (key, value) VALUES ('helpdesk_settings', json_build_object('undo_send_seconds', $1::int)::text)
     ON CONFLICT (key) DO UPDATE SET value = (settings.value::jsonb || jsonb_build_object('undo_send_seconds', $1::int))::text`,
    [seconds]
  );
}
